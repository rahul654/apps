import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  base64ToBytes,
  bytesToBase64,
  bytesToBase64Url,
  CryptoFormatError,
  decryptSegment,
  ENC_SEGMENT,
  encryptedSize,
  encryptSegment,
  importTransferKey,
  OVERHEAD,
  plainSize,
  SEGMENT,
  segmentCount,
  segmentIv,
} from './fileShareCrypto';

const u8 = (b: Uint8Array | Buffer) => new Uint8Array(b) as Uint8Array<ArrayBuffer>;

/** The agent side, written independently with Node's crypto (what agent.js does). */
function nodeEncrypt(key: Buffer, index: number, plain: Buffer): Buffer {
  const iv = Buffer.alloc(12);
  iv.writeBigUInt64BE(BigInt(index), 4);
  const c = createCipheriv('aes-256-gcm', key, iv);
  return Buffer.concat([iv, c.update(plain), c.final(), c.getAuthTag()]);
}

function nodeDecrypt(key: Buffer, enc: Buffer): Buffer {
  const d = createDecipheriv('aes-256-gcm', key, enc.subarray(0, 12));
  d.setAuthTag(enc.subarray(enc.length - 16));
  return Buffer.concat([d.update(enc.subarray(12, enc.length - 16)), d.final()]);
}

describe('segment layout', () => {
  it('uses 4 MiB − 28 byte segments, so encrypted segments are exactly 4 MiB', () => {
    expect(SEGMENT).toBe(4194276);
    expect(OVERHEAD).toBe(28);
    expect(ENC_SEGMENT).toBe(4 * 1024 * 1024);
    expect(ENC_SEGMENT % (256 * 1024)).toBe(0);
  });

  it('counts segments and encrypted sizes (an empty file is one empty segment)', () => {
    expect(segmentCount(0)).toBe(1);
    expect(encryptedSize(0)).toBe(28);
    expect(segmentCount(1)).toBe(1);
    expect(encryptedSize(SEGMENT)).toBe(ENC_SEGMENT);
    expect(segmentCount(SEGMENT + 1)).toBe(2);
    expect(encryptedSize(SEGMENT + 1)).toBe(ENC_SEGMENT + 29);
    expect(encryptedSize(10 * SEGMENT)).toBe(10 * ENC_SEGMENT);
  });

  it('plainSize undoes encryptedSize and refuses impossible sizes', () => {
    for (const size of [0, 1, 100, SEGMENT - 1, SEGMENT, SEGMENT + 1, 3 * SEGMENT + 12345]) expect(plainSize(encryptedSize(size))).toBe(size);
    expect(() => plainSize(27)).toThrow(CryptoFormatError);
    expect(() => plainSize(ENC_SEGMENT + 10)).toThrow(CryptoFormatError); // a second segment needs ≥ 28 bytes
  });

  it('IV = 4 zero bytes + big-endian uint64 index', () => {
    expect([...segmentIv(0)]).toEqual([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
    expect([...segmentIv(1)]).toEqual([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1]);
    expect([...segmentIv(258)]).toEqual([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 2]);
    expect([...segmentIv(2 ** 32 + 5)]).toEqual([0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 5]);
    expect(() => segmentIv(-1)).toThrow();
  });
});

describe('base64', () => {
  it('round-trips bytes through base64 and base64url, larger than one chunk', () => {
    const bytes = u8(randomBytes(100_003));
    expect(bytesToBase64(bytes)).toBe(Buffer.from(bytes).toString('base64'));
    expect(bytesToBase64Url(bytes)).toBe(Buffer.from(bytes).toString('base64url'));
    expect(base64ToBytes(bytesToBase64(bytes))).toEqual(bytes);
    expect(base64ToBytes(bytesToBase64Url(bytes))).toEqual(bytes);
    expect(() => base64ToBytes('ab$c')).toThrow(CryptoFormatError);
  });
});

describe('AES-256-GCM segments vs Node crypto', () => {
  const rawKey = randomBytes(32);
  const keyText = rawKey.toString('base64url');

  it('refuses a key that is not 32 bytes', async () => {
    await expect(importTransferKey(randomBytes(16).toString('base64url'))).rejects.toThrow(CryptoFormatError);
  });

  it('encrypts byte for byte like the agent (IV || ciphertext || tag)', async () => {
    const key = await importTransferKey(keyText);
    for (const [index, len] of [
      [0, 0],
      [0, 1],
      [3, 1000],
      [7, SEGMENT],
    ] as const) {
      const plain = randomBytes(len);
      const ours = await encryptSegment(key, index, u8(plain));
      const theirs = nodeEncrypt(rawKey, index, plain);
      expect(ours.length).toBe(len + 28);
      expect(Buffer.from(ours).equals(theirs)).toBe(true);
      expect(nodeDecrypt(rawKey, Buffer.from(ours)).equals(plain)).toBe(true);
    }
  });

  it('decrypts what the agent encrypted, and checks the segment index and the tag', async () => {
    const key = await importTransferKey(keyText);
    const plain = randomBytes(5000);
    const enc = u8(nodeEncrypt(rawKey, 2, plain));
    expect(Buffer.from(await decryptSegment(key, 2, enc)).equals(plain)).toBe(true);
    await expect(decryptSegment(key, 3, enc)).rejects.toThrow(/out of order/);
    const damaged = u8(enc);
    damaged[40] ^= 1;
    await expect(decryptSegment(key, 2, damaged)).rejects.toThrow(/integrity/);
    const otherKey = await importTransferKey(randomBytes(32).toString('base64url'));
    await expect(decryptSegment(otherKey, 2, enc)).rejects.toThrow(/integrity/);
    await expect(decryptSegment(key, 0, u8(Buffer.alloc(10)))).rejects.toThrow(/wrong size/);
  });

  it('a whole multi-segment file round-trips in the agent’s layout', async () => {
    const key = await importTransferKey(keyText);
    const size = SEGMENT + 777;
    const file = randomBytes(size);
    const parts: Buffer[] = [];
    for (let i = 0; i < segmentCount(size); i++) parts.push(Buffer.from(await encryptSegment(key, i, u8(file.subarray(i * SEGMENT, (i + 1) * SEGMENT)))));
    const blob = Buffer.concat(parts);
    expect(blob.length).toBe(encryptedSize(size));
    expect(parts[0].length).toBe(ENC_SEGMENT);
    // Node decrypts our segments at 4 MiB boundaries.
    const back = Buffer.concat([nodeDecrypt(rawKey, blob.subarray(0, ENC_SEGMENT)), nodeDecrypt(rawKey, blob.subarray(ENC_SEGMENT))]);
    expect(back.equals(file)).toBe(true);
  });
});
