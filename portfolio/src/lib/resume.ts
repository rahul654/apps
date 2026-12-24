/**
 * The resume PDF from the apps-admin script (PROTOCOL.md "Portfolio resume"): `portfolioResumeInfo`
 * says whether there is one (name, size, updatedAt), `portfolioResume` sends it as base64. The info
 * is cached in localStorage so the navbar link shows at once; the PDF bytes are kept in memory for the
 * session and in IndexedDB keyed by `updatedAt` (lib/resumeStore.ts), so a later visit opens at once.
 */
import { PORTFOLIO_CONTENT_URL } from '../config';
import { clearStoredResume, readStoredResume, storeResume } from './resumeStore';

export interface ResumeInfo {
  /** File name shown and used for Download. */
  name: string;
  /** Bytes. */
  size: number;
  /** ISO time of the upload; identifies the file version. */
  updatedAt: string;
}

export interface ResumeFile extends ResumeInfo {
  data: Uint8Array;
}

/** `network`: no reply or a failed request; `reply`: the script answered with something unexpected; `pdf`: the file isn't a PDF. */
export type ResumeErrorKind = 'network' | 'reply' | 'pdf';

export class ResumeError extends Error {
  readonly kind: ResumeErrorKind;
  constructor(kind: ResumeErrorKind, message: string) {
    super(message);
    this.name = 'ResumeError';
    this.kind = kind;
  }
}

export const INFO_CACHE_KEY = 'portfolio:resume-info:v1';
export const INFO_TIMEOUT_MS = 8000;
export const FILE_TIMEOUT_MS = 30000;

export interface FetchOptions {
  url?: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

type Obj = Record<string, unknown>;

function isObj(v: unknown): v is Obj {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/** Checks a `resume` value from the script: null, or an object with name, size and updatedAt. */
export function parseResumeInfo(v: unknown): ResumeInfo | null {
  if (v === null) return null;
  if (!isObj(v)) throw new ResumeError('reply', 'resume: expected an object or null');
  const { name, size, updatedAt } = v;
  if (typeof name !== 'string' || name.trim() === '') throw new ResumeError('reply', 'resume.name: expected a non-empty string');
  if (typeof size !== 'number' || !Number.isInteger(size) || size < 0) throw new ResumeError('reply', 'resume.size: expected a whole number');
  if (typeof updatedAt !== 'string' || updatedAt === '') throw new ResumeError('reply', 'resume.updatedAt: expected a string');
  return { name, size, updatedAt };
}

/** Decodes base64 (standard or URL-safe, whitespace ignored) into bytes; throws ResumeError('reply') on bad input. */
export function base64ToBytes(b64: string): Uint8Array {
  const clean = b64.replace(/\s+/g, '').replace(/-/g, '+').replace(/_/g, '/');
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(clean) || clean.length % 4 === 1) throw new ResumeError('reply', 'resume.data: not valid base64');
  let bin: string;
  try {
    bin = atob(clean);
  } catch {
    throw new ResumeError('reply', 'resume.data: not valid base64');
  }
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** True when the bytes start with the PDF header `%PDF-`. */
export function looksLikePdf(bytes: Uint8Array): boolean {
  const head = [0x25, 0x50, 0x44, 0x46, 0x2d];
  return bytes.length > head.length && head.every((b, i) => bytes[i] === b);
}

async function callScript(action: string, options: FetchOptions, defaultTimeout: number): Promise<Obj> {
  const { url = PORTFOLIO_CONTENT_URL, timeoutMs = defaultTimeout, fetchImpl = globalThis.fetch } = options;
  if (!url) throw new ResumeError('network', 'No script URL is configured');
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  let reply: unknown;
  try {
    const res = await fetchImpl(url, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action }),
      signal: ctrl.signal,
    });
    if (!res.ok) throw new ResumeError('network', `The server answered ${res.status}`);
    try {
      reply = await res.json();
    } catch {
      throw new ResumeError('reply', 'The server sent something that isn’t JSON');
    }
  } catch (e) {
    if (e instanceof ResumeError) throw e;
    throw new ResumeError('network', 'Couldn’t reach the server');
  } finally {
    clearTimeout(timer);
  }
  if (!isObj(reply) || reply.ok !== true) {
    const error = isObj(reply) && typeof reply.error === 'string' ? reply.error : 'unknown';
    throw new ResumeError('reply', `The server refused the request (${error})`);
  }
  return reply;
}

/** Asks the script whether a resume exists. Resolves with its info or null; throws ResumeError. */
export async function fetchResumeInfo(options: FetchOptions = {}): Promise<ResumeInfo | null> {
  const reply = await callScript('portfolioResumeInfo', options, INFO_TIMEOUT_MS);
  return parseResumeInfo(reply.resume ?? null);
}

/** Downloads the resume. Resolves with the file or null when there is none; throws ResumeError. */
export async function fetchResume(options: FetchOptions = {}): Promise<ResumeFile | null> {
  const reply = await callScript('portfolioResume', options, FILE_TIMEOUT_MS);
  const raw = reply.resume ?? null;
  const info = parseResumeInfo(raw);
  if (!info) return null;
  const data = (raw as Obj).data;
  if (typeof data !== 'string') throw new ResumeError('reply', 'resume.data: expected a base64 string');
  const bytes = base64ToBytes(data);
  if (!looksLikePdf(bytes)) throw new ResumeError('pdf', 'The resume file isn’t a PDF');
  return { ...info, data: bytes };
}

function storage(): Storage | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

/** The last known info: `undefined` when nothing was saved (or the copy is unreadable), else the resume or null. */
export function readCachedInfo(): ResumeInfo | null | undefined {
  const store = storage();
  if (!store) return undefined;
  try {
    const raw = store.getItem(INFO_CACHE_KEY);
    if (!raw) return undefined;
    const o = JSON.parse(raw) as unknown;
    if (!isObj(o) || o.v !== 1) throw new Error('bad cache');
    return parseResumeInfo(o.resume ?? null);
  } catch {
    try {
      store.removeItem(INFO_CACHE_KEY);
    } catch {
      /* storage blocked: nothing to clean up */
    }
    return undefined;
  }
}

export function writeCachedInfo(resume: ResumeInfo | null): void {
  try {
    storage()?.setItem(INFO_CACHE_KEY, JSON.stringify({ v: 1, resume, savedAt: new Date().toISOString() }));
  } catch {
    /* quota full or storage blocked: the link just appears after the reply next time */
  }
}

let memo: ResumeFile | null = null;

/** The in-memory copy when it matches `expected` (undefined = any), without waiting. */
export function peekResume(expected?: string): ResumeFile | null {
  return memo && (expected === undefined || memo.updatedAt === expected) ? memo : null;
}

/** Drops the in-memory copy, so the next `getResume` asks again (used by Retry). */
export function forgetResume(): void {
  memo = null;
}

/**
 * The resume for the page: the in-memory copy when it matches `expected` (the `updatedAt` the info
 * reported; undefined = any), else the IndexedDB copy for that version, else the script's reply,
 * which then replaces both copies. Resolves null when there is no resume; throws ResumeError.
 */
export async function getResume(expected?: string, options: FetchOptions = {}): Promise<ResumeFile | null> {
  const hit = peekResume(expected);
  if (hit) return hit;
  if (expected !== undefined) {
    const stored = await readStoredResume(expected);
    if (stored && looksLikePdf(stored.data)) {
      memo = stored;
      return stored;
    }
  }
  const live = await fetchResume(options);
  memo = live;
  if (live) void storeResume(live);
  else void clearStoredResume();
  return live;
}
