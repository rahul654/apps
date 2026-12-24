// Talks to the apps-admin Apps Script (apps-script/PROTOCOL.md). Every call is a POST with a JSON
// text body: text/plain makes it a "simple" request, so the browser sends no CORS preflight (Apps
// Script can't answer OPTIONS). Apps Script answers through a redirect, which fetch follows.

export type ErrorCode =
  | 'wrong-password'
  | 'locked'
  | 'not-configured'
  | 'expired'
  | 'changed'
  | 'invalid'
  | 'conflict'
  | 'invalid-catalog'
  | 'invalid-content'
  | 'invalid-file'
  | 'too-large'
  | 'missing'
  | 'bad-request'
  | 'server'
  | 'network'
  | 'timeout'
  | 'no-url';

export const MESSAGES: Record<ErrorCode, string> = {
  'wrong-password': 'That password isn’t right.',
  locked: 'Too many wrong passwords. Try again in 10 minutes.',
  'not-configured': 'The admin password isn’t set up yet (ADMIN_PASSWORD in the Apps Script’s Script properties).',
  expired: 'Your 12 hours are up. Log in again.',
  changed: 'The admin password was changed. Log in with the new one.',
  invalid: 'Please log in again.',
  conflict: 'The songs were changed elsewhere.',
  'invalid-catalog': 'The script refused the song list.',
  'invalid-content': 'The script refused the portfolio data.',
  'invalid-file': 'The script refused the file.',
  'too-large': 'The song list is too large to save (over 5,000,000 characters).',
  missing: 'That backup doesn’t exist any more.',
  'bad-request': 'Something went wrong. Try again.',
  server: 'The admin service had a problem. Try again.',
  network: 'Couldn’t reach the admin service. Check your connection.',
  timeout: 'The admin service took too long to answer.',
  'no-url': 'This page isn’t connected to its Google Apps Script yet (ADMIN_URL in src/config.ts).',
};

/** Errors that mean "log in again". */
export const AUTH_ERRORS: ReadonlySet<string> = new Set(['expired', 'changed', 'invalid']);

export type Reply = { ok: boolean; error?: string; [key: string]: unknown };

export class ApiError extends Error {
  readonly code: ErrorCode;
  readonly reply: Reply | null;
  constructor(code: string, reply: Reply | null = null) {
    const known = (code in MESSAGES ? code : 'server') as ErrorCode;
    super(MESSAGES[known]);
    this.name = 'ApiError';
    this.code = known;
    this.reply = reply;
  }
  get isAuth(): boolean {
    return AUTH_ERRORS.has(this.code);
  }
}

/** An error as one line for the page, with the script's detail message when it sent one. */
export function errorText(err: unknown): string {
  if (err instanceof ApiError) {
    const detail = err.reply && typeof err.reply.message === 'string' ? err.reply.message : '';
    return detail ? `${err.message} ${detail}` : err.message;
  }
  return err instanceof Error ? err.message : String(err);
}

export type CallOptions = {
  url: string;
  timeoutMs?: number;
  signal?: AbortSignal;
  fetchImpl?: typeof fetch;
};

/** POSTs one request; resolves with an ok reply, throws ApiError otherwise (or the caller's abort). */
export async function callScript<T extends object>(
  body: Record<string, unknown>,
  { url, timeoutMs = 30_000, signal, fetchImpl = globalThis.fetch }: CallOptions,
): Promise<T & { ok: true }> {
  if (!url) throw new ApiError('no-url');
  // A timeout plus the caller's signal, without AbortSignal.any (iOS before 17.4 lacks it).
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
    const res = await fetchImpl(url, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(body),
      credentials: 'omit',
      cache: 'no-store',
      redirect: 'follow',
      signal: ctrl.signal,
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    reply = (await res.json()) as Reply;
  } catch (err) {
    if (signal?.aborted) throw err;
    throw new ApiError(timedOut ? 'timeout' : 'network');
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
  }
  if (!reply || typeof reply !== 'object' || typeof reply.ok !== 'boolean') throw new ApiError('network');
  if (!reply.ok) throw new ApiError(String(reply.error || 'server'), reply);
  return reply as T & { ok: true };
}
