// Client for the file-share transfer Apps Script (file-share-drive SPEC "Transfer Apps Script").
// File bytes go page ⇄ Google Drive through it, encrypted (fileShareCrypto.ts); they never go over the
// hub's WebSocket. Every call is a POST with a JSON text body sent as text/plain (a CORS-simple
// request: Apps Script can't answer OPTIONS); its reply comes through a redirect, which fetch follows.
// Tickets come from the hub and say which transfer (tid) and direction ('up' | 'down') a call may touch.

import { base64ToBytes, bytesToBase64, decryptSegment, ENC_SEGMENT, encryptedSize, encryptSegment, importTransferKey, SEGMENT, segmentCount } from './fileShareCrypto';

export type TransferErrorCode =
  | 'bad-ticket'
  | 'expired-ticket'
  | 'not-found'
  | 'upload-gone'
  | 'bad-request'
  | 'server'
  | 'quota'
  | 'forbidden'
  | 'network'
  | 'timeout'
  | 'bad-data'
  | 'no-url';

export const TRANSFER_MESSAGES: Record<TransferErrorCode, string> = {
  'bad-ticket': 'The transfer script didn’t accept this transfer’s ticket. Start it again.',
  'expired-ticket': 'This transfer’s permission ran out (2 hours). Start it again.',
  'not-found': 'The file is no longer in Drive. Start the transfer again.',
  'upload-gone': 'Google Drive dropped the upload. Start it again.',
  'bad-request': 'The transfer script refused the request.',
  server: 'The transfer script had a problem. Try again.',
  quota: 'Google’s limit for the transfer script was reached (quota). Try again later.',
  forbidden: 'The transfer script refused access (403). Check it is deployed with “Who has access: Anyone”.',
  network: 'Couldn’t reach the transfer script. Check your connection.',
  timeout: 'The transfer script took too long to answer.',
  'bad-data': 'The downloaded data was damaged or didn’t match (decryption failed).',
  'no-url': 'The hub didn’t send the transfer script’s address.',
};

/** Errors worth retrying a chunk for. */
const TRANSIENT: ReadonlySet<TransferErrorCode> = new Set(['network', 'timeout', 'server']);
const RETRY_MS = [2_000, 5_000, 10_000];

export class TransferError extends Error {
  readonly code: TransferErrorCode;
  readonly detail: string;
  constructor(code: TransferErrorCode, detail = '') {
    super(TRANSFER_MESSAGES[code]);
    this.name = 'TransferError';
    this.code = code;
    this.detail = detail;
  }
}

const QUOTA = /quota|rate ?limit|too many|exceeded|userRateLimit|storageQuota/i;

/** A script error code (+ detail) as a TransferErrorCode; Drive's quota / 403 answers get their own. */
export function classifyError(error: unknown, detail = ''): TransferErrorCode {
  const code = String(error || 'server');
  if (code === 'server' && QUOTA.test(detail)) return 'quota';
  if (code === 'server' && /\b403\b|forbidden|insufficient/i.test(detail)) return 'forbidden';
  if (code in TRANSFER_MESSAGES) return code as TransferErrorCode;
  return 'server';
}

export type TransferOptions = {
  url: string;
  signal?: AbortSignal;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  /** Waits between retries; tests pass a short one. */
  sleep?: (ms: number) => Promise<void>;
};

type Reply = { ok: boolean; error?: string; detail?: string; [key: string]: unknown };

const defaultSleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** One POST; resolves with an ok reply, throws TransferError otherwise (or the caller's abort). */
export async function callTransfer<T extends object>(body: Record<string, unknown>, opts: TransferOptions): Promise<T & { ok: true }> {
  const { url, signal, fetchImpl = globalThis.fetch, timeoutMs = 180_000 } = opts;
  if (!url) throw new TransferError('no-url');
  const ctrl = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    ctrl.abort();
  }, timeoutMs);
  const onAbort = () => ctrl.abort();
  if (signal?.aborted) ctrl.abort();
  signal?.addEventListener('abort', onAbort, { once: true });
  let reply: Reply;
  try {
    let res: Response;
    try {
      res = await fetchImpl(url, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(body),
        credentials: 'omit',
        cache: 'no-store',
        redirect: 'follow',
        signal: ctrl.signal,
      });
    } catch {
      if (signal?.aborted) throw signal.reason ?? new DOMException('Aborted', 'AbortError');
      throw new TransferError(timedOut ? 'timeout' : 'network');
    }
    if (res.status === 403) throw new TransferError('forbidden', `HTTP 403`);
    if (res.status === 429) throw new TransferError('quota', `HTTP 429`);
    const text = await res.text().catch(() => '');
    if (!res.ok) throw new TransferError(QUOTA.test(text) ? 'quota' : 'server', `HTTP ${res.status}`);
    try {
      reply = JSON.parse(text) as Reply;
    } catch {
      // Apps Script answers some limits ("Service invoked too many times…") with an HTML page.
      throw new TransferError(QUOTA.test(text) ? 'quota' : 'server', text.slice(0, 200));
    }
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
  }
  if (!reply || typeof reply !== 'object' || typeof reply.ok !== 'boolean') throw new TransferError('server', 'Not a script reply');
  if (!reply.ok) {
    const detail = typeof reply.detail === 'string' ? reply.detail : '';
    throw new TransferError(classifyError(reply.error, detail), detail);
  }
  return reply as T & { ok: true };
}

export type UpState = { received: number; done: boolean; fileId?: string };

export const upStart = (ticket: string, size: number, o: TransferOptions) => callTransfer<object>({ action: 'upStart', ticket, size }, o);
export const upChunk = (ticket: string, offset: number, data: Uint8Array, o: TransferOptions) =>
  callTransfer<UpState>({ action: 'upChunk', ticket, offset, data: bytesToBase64(data) }, o);
export const upStatus = (ticket: string, o: TransferOptions) => callTransfer<UpState>({ action: 'upStatus', ticket }, o);
export async function down(ticket: string, offset: number, length: number, o: TransferOptions): Promise<{ data: Uint8Array<ArrayBuffer>; size: number }> {
  const r = await callTransfer<{ data: string; size: number }>({ action: 'down', ticket, offset, length }, o);
  if (typeof r.data !== 'string' || typeof r.size !== 'number') throw new TransferError('bad-data');
  try {
    return { data: base64ToBytes(r.data), size: r.size };
  } catch {
    throw new TransferError('bad-data');
  }
}
export const remove = (ticket: string, o: TransferOptions) => callTransfer<object>({ action: 'remove', ticket }, o);

/** Runs `fn`, retrying transient failures after 2 s / 5 s / 10 s; `beforeRetry` may settle it instead. */
async function withRetry<T>(fn: () => Promise<T>, o: TransferOptions, beforeRetry?: () => Promise<T | undefined>): Promise<T> {
  const sleep = o.sleep ?? defaultSleep;
  for (let attempt = 0; ; attempt++) {
    try {
      return await fn();
    } catch (err) {
      if (!(err instanceof TransferError) || !TRANSIENT.has(err.code) || attempt >= RETRY_MS.length || o.signal?.aborted) throw err;
      await sleep(RETRY_MS[attempt]);
      if (beforeRetry) {
        let settled: T | undefined;
        try {
          settled = await beforeRetry();
        } catch (e) {
          // A status check that fails on the network just means "send it again".
          if (!(e instanceof TransferError) || !TRANSIENT.has(e.code)) throw e;
        }
        if (settled !== undefined) return settled;
      }
    }
  }
}

export type Progress = (done: number, total: number) => void;

/**
 * Encrypts `file` segment by segment and uploads it to Drive through the script (one 4 MiB chunk per
 * segment). Progress counts plaintext bytes. A chunk that fails on the network is retried after
 * asking the script how much Drive already has.
 */
export async function uploadEncrypted(file: Blob, ticket: string, keyB64url: string, o: TransferOptions & { onProgress?: Progress }): Promise<UpState> {
  const key = await importTransferKey(keyB64url);
  const size = file.size;
  const encSize = encryptedSize(size);
  await withRetry(() => upStart(ticket, encSize, o), o);
  let last: UpState = { received: 0, done: false };
  const n = segmentCount(size);
  o.onProgress?.(0, size);
  for (let i = 0; i < n; i++) {
    const start = i * SEGMENT;
    const plain = new Uint8Array(await file.slice(start, Math.min(start + SEGMENT, size)).arrayBuffer());
    const enc = await encryptSegment(key, i, plain);
    const offset = i * ENC_SEGMENT;
    const end = offset + enc.length;
    last = await withRetry(
      () => upChunk(ticket, offset, enc, o),
      o,
      async () => {
        const st = await upStatus(ticket, o);
        if (st.done || st.received >= end) return st;
        if (st.received !== offset) throw new TransferError('upload-gone', `Drive has ${st.received} bytes, expected ${offset}`);
        return undefined;
      },
    );
    o.onProgress?.(Math.min(size, start + plain.length), size);
  }
  if (!last.done) {
    const st = await withRetry(() => upStatus(ticket, o), o);
    if (!st.done) throw new TransferError('upload-gone', 'Drive did not finish the upload');
    last = st;
  }
  return last;
}

/**
 * Downloads an encrypted file in 4 MiB ranges and hands each decrypted segment to `write`, in order,
 * so a big file never sits in memory whole. `size` is the plaintext size the hub reported; the
 * script's total must match its encrypted size.
 */
export async function streamDecrypted(
  ticket: string,
  keyB64url: string,
  size: number,
  write: (plain: Uint8Array<ArrayBuffer>) => Promise<void> | void,
  o: TransferOptions & { onProgress?: Progress },
): Promise<void> {
  const key = await importTransferKey(keyB64url);
  const encSize = encryptedSize(size);
  const n = segmentCount(size);
  o.onProgress?.(0, size);
  let done = 0;
  for (let i = 0; i < n; i++) {
    const offset = i * ENC_SEGMENT;
    const length = Math.min(ENC_SEGMENT, encSize - offset);
    const got = await withRetry(() => down(ticket, offset, length, o), o);
    if (got.size !== encSize) throw new TransferError('bad-data', `Drive holds ${got.size} bytes, expected ${encSize}`);
    if (got.data.length !== length) throw new TransferError('bad-data', `Range ${offset} had ${got.data.length} bytes, expected ${length}`);
    let plain: Uint8Array<ArrayBuffer>;
    try {
      plain = await decryptSegment(key, i, got.data);
    } catch (err) {
      throw new TransferError('bad-data', err instanceof Error ? err.message : String(err));
    }
    await write(plain);
    done += plain.length;
    o.onProgress?.(done, size);
  }
  if (done !== size) throw new TransferError('bad-data', `Got ${done} bytes, expected ${size}`);
}

/** Like streamDecrypted, collected into one Blob (for a browser download). */
export async function downloadDecrypted(ticket: string, keyB64url: string, size: number, o: TransferOptions & { onProgress?: Progress; type?: string }): Promise<Blob> {
  const parts: Blob[] = [];
  await streamDecrypted(ticket, keyB64url, size, (plain) => void parts.push(new Blob([plain])), o);
  return new Blob(parts, { type: o.type || 'application/octet-stream' });
}

/** Saves a Blob through a temporary <a download> link. */
export function saveBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
