import { createDecipheriv, createCipheriv, randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { ENC_SEGMENT, encryptedSize, SEGMENT } from './fileShareCrypto';
import { callTransfer, classifyError, downloadDecrypted, TransferError, uploadEncrypted, type TransferOptions } from './transfer';

/** A tiny in-memory stand-in for the transfer script's protocol (one transfer, tickets not checked). */
class FakeTransfer {
  bytes: Buffer | null = null;
  size = 0;
  received = 0;
  calls: Record<string, unknown>[] = [];
  failNext: string[] = [];
  removed = false;
  fetch: typeof fetch = async (_url, init) => {
    const body = JSON.parse(String(init!.body)) as Record<string, unknown>;
    this.calls.push({ ...body, data: typeof body.data === 'string' ? `<${body.data.length}>` : undefined });
    const fail = this.failNext.shift();
    if (fail === 'network') throw new TypeError('Failed to fetch');
    if (fail === 'html') return new Response('<html>Service invoked too many times for one day</html>', { status: 200 });
    if (fail === '403') return new Response('Forbidden', { status: 403 });
    if (fail === 'drop-after-write') {
      this.handle(body);
      throw new TypeError('Failed to fetch');
    }
    return new Response(JSON.stringify(this.handle(body)), { status: 200 });
  };
  handle(b: Record<string, unknown>): Record<string, unknown> {
    switch (b.action) {
      case 'upStart':
        this.size = Number(b.size);
        this.bytes = Buffer.alloc(this.size);
        this.received = 0;
        return { ok: true };
      case 'upChunk': {
        const data = Buffer.from(String(b.data), 'base64');
        if (Number(b.offset) !== this.received) return { ok: false, error: 'bad-request' };
        if (this.received + data.length < this.size && data.length % (256 * 1024) !== 0) return { ok: false, error: 'bad-request' };
        data.copy(this.bytes!, this.received);
        this.received += data.length;
        return { ok: true, received: this.received, done: this.received === this.size, ...(this.received === this.size ? { fileId: 'f1' } : {}) };
      }
      case 'upStatus':
        return { ok: true, received: this.received, done: this.received === this.size };
      case 'down': {
        const off = Number(b.offset);
        const len = Number(b.length);
        if (len > 4194304) return { ok: false, error: 'bad-request' };
        return { ok: true, data: this.bytes!.subarray(off, off + len).toString('base64'), size: this.size };
      }
      case 'remove':
        this.removed = true;
        return { ok: true };
    }
    return { ok: false, error: 'bad-request' };
  }
}

const opts = (f: FakeTransfer): TransferOptions => ({ url: 'http://transfer/exec', fetchImpl: f.fetch, sleep: async () => {} });

function nodeDecryptFile(key: Buffer, enc: Buffer): Buffer {
  const out: Buffer[] = [];
  for (let off = 0; off < enc.length; off += ENC_SEGMENT) {
    const seg = enc.subarray(off, off + ENC_SEGMENT);
    const d = createDecipheriv('aes-256-gcm', key, seg.subarray(0, 12));
    d.setAuthTag(seg.subarray(seg.length - 16));
    out.push(d.update(seg.subarray(12, seg.length - 16)), d.final());
  }
  return Buffer.concat(out);
}

function nodeEncryptFile(key: Buffer, plain: Buffer): Buffer {
  const out: Buffer[] = [];
  const n = Math.max(1, Math.ceil(plain.length / SEGMENT));
  for (let i = 0; i < n; i++) {
    const iv = Buffer.alloc(12);
    iv.writeBigUInt64BE(BigInt(i), 4);
    const c = createCipheriv('aes-256-gcm', key, iv);
    out.push(iv, c.update(plain.subarray(i * SEGMENT, (i + 1) * SEGMENT)), c.final(), c.getAuthTag());
  }
  return Buffer.concat(out);
}

describe('uploadEncrypted', () => {
  it('uploads 4 MiB encrypted chunks that Node decrypts back to the file', async () => {
    const f = new FakeTransfer();
    const key = randomBytes(32);
    const file = randomBytes(SEGMENT + 1000);
    const seen: number[] = [];
    const res = await uploadEncrypted(new Blob([file]), 'T', key.toString('base64url'), { ...opts(f), onProgress: (d) => seen.push(d) });
    expect(res).toMatchObject({ done: true, fileId: 'f1' });
    expect(f.calls[0]).toMatchObject({ action: 'upStart', ticket: 'T', size: encryptedSize(file.length) });
    expect(f.calls.filter((c) => c.action === 'upChunk').map((c) => c.offset)).toEqual([0, ENC_SEGMENT]);
    expect(nodeDecryptFile(key, f.bytes!).equals(file)).toBe(true);
    expect(seen).toEqual([0, SEGMENT, file.length]);
  });

  it('an empty file is one 28-byte chunk', async () => {
    const f = new FakeTransfer();
    const key = randomBytes(32);
    await uploadEncrypted(new Blob([]), 'T', key.toString('base64url'), opts(f));
    expect(f.size).toBe(28);
    expect(nodeDecryptFile(key, f.bytes!).length).toBe(0);
  });

  it('retries a dropped chunk, asking upStatus first so a chunk Drive already has is not sent twice', async () => {
    const f = new FakeTransfer();
    const key = randomBytes(32);
    const file = randomBytes(1000);
    f.failNext = [undefined as never, 'drop-after-write'];
    await uploadEncrypted(new Blob([file]), 'T', key.toString('base64url'), opts(f));
    expect(f.calls.map((c) => c.action)).toEqual(['upStart', 'upChunk', 'upStatus']);
    expect(nodeDecryptFile(key, f.bytes!).equals(file)).toBe(true);
  });

  it('resends after a network failure before Drive got anything', async () => {
    const f = new FakeTransfer();
    const key = randomBytes(32);
    f.failNext = [undefined as never, 'network'];
    await uploadEncrypted(new Blob([randomBytes(10)]), 'T', key.toString('base64url'), opts(f));
    expect(f.calls.map((c) => c.action)).toEqual(['upStart', 'upChunk', 'upStatus', 'upChunk']);
  });
});

describe('downloadDecrypted', () => {
  it('reads 4 MiB ranges, decrypts them and returns the file', async () => {
    const f = new FakeTransfer();
    const key = randomBytes(32);
    const file = randomBytes(2 * SEGMENT + 5);
    f.bytes = nodeEncryptFile(key, file);
    f.size = f.bytes.length;
    const blob = await downloadDecrypted('D', key.toString('base64url'), file.length, opts(f));
    expect(Buffer.from(await blob.arrayBuffer()).equals(file)).toBe(true);
    expect(f.calls.map((c) => [c.offset, c.length])).toEqual([
      [0, ENC_SEGMENT],
      [ENC_SEGMENT, ENC_SEGMENT],
      [2 * ENC_SEGMENT, 5 + 28],
    ]);
  });

  it('refuses data encrypted with another key or of another size', async () => {
    const f = new FakeTransfer();
    const file = randomBytes(100);
    f.bytes = nodeEncryptFile(randomBytes(32), file);
    f.size = f.bytes.length;
    await expect(downloadDecrypted('D', randomBytes(32).toString('base64url'), 100, opts(f))).rejects.toMatchObject({ code: 'bad-data' });
    await expect(downloadDecrypted('D', randomBytes(32).toString('base64url'), 101, opts(f))).rejects.toMatchObject({ code: 'bad-data' });
  });
});

describe('errors', () => {
  it('turns quota pages, 403s and script errors into plain codes', async () => {
    const f = new FakeTransfer();
    f.failNext = ['html'];
    await expect(callTransfer({ action: 'upStatus' }, opts(f))).rejects.toMatchObject({ code: 'quota' });
    f.failNext = ['403'];
    await expect(callTransfer({ action: 'upStatus' }, opts(f))).rejects.toMatchObject({ code: 'forbidden' });
    expect(classifyError('server', 'Drive 403: The user’s Drive storage quota has been exceeded.')).toBe('quota');
    expect(classifyError('server', 'Drive 403: insufficientPermissions')).toBe('forbidden');
    expect(classifyError('expired-ticket')).toBe('expired-ticket');
    expect(classifyError('weird')).toBe('server');
    expect(new TransferError('quota').message).toMatch(/limit/);
  });
});
