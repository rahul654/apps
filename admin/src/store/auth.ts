// The admin login.
// - login: the Apps Script checks the password and returns a signed token (12 hours).
// - Every 15 s (and when the tab comes back) the page checks the token's local expiry, and every
//   2 minutes while visible it asks the script whether the token is still good.
// - Any call answered expired/changed/invalid ends the login: the login screen shows why. Work in
//   progress (the music working copy) lives in its own store and survives logging in again.
// - Shared between tabs through localStorage (`storage` event).
import { ApiError, callScript, MESSAGES, type ErrorCode } from '../lib/api';
import { SCRIPT_URL } from '../lib/env';
import { readSession, SESSION_KEY, sessionFrom, type Session } from '../lib/session';
import { createStore } from './createStore';

export const LOCAL_CHECK_MS = 15_000;
export const SERVER_CHECK_MS = 120_000;

type AuthState = {
  session: Session | null;
  /** Why the login ended, shown on the login screen. */
  notice: string | null;
  /** Ticks with the local check, so "11 h left" stays current. */
  now: number;
};

function stored(): string | null {
  try {
    return localStorage.getItem(SESSION_KEY);
  } catch {
    return null;
  }
}

function store(session: Session | null) {
  try {
    if (session) localStorage.setItem(SESSION_KEY, JSON.stringify(session));
    else localStorage.removeItem(SESSION_KEY);
  } catch {
    /* private mode: the login lasts as long as this page */
  }
}

function storageWorks(): boolean {
  try {
    localStorage.setItem(`${SESSION_KEY}:probe`, '1');
    localStorage.removeItem(`${SESSION_KEY}:probe`);
    return true;
  } catch {
    return false;
  }
}

export const auth = createStore<AuthState>({ session: readSession(stored(), Date.now()), notice: null, now: Date.now() });

/** @throws ApiError ('wrong-password', 'locked', 'not-configured', 'network', …) */
export async function login(password: string): Promise<void> {
  const reply = await callScript<{ token: string; ttl: number }>({ action: 'login', password }, { url: SCRIPT_URL });
  const session = sessionFrom(reply.token, reply.ttl, Date.now());
  if (!session) throw new ApiError('bad-request');
  store(session);
  auth.set((s) => ({ ...s, session, notice: null, now: Date.now() }));
}

export function logout() {
  store(null);
  auth.set((s) => ({ ...s, session: null, notice: null }));
}

/**
 * Ends the login because the script refused it (or it ran out). Only clears storage if it still
 * holds this token (another tab may have logged in again).
 */
export function endSession(code: string) {
  const notice = MESSAGES[code as ErrorCode] ?? MESSAGES.invalid;
  const current = auth.get().session;
  if (current && readSession(stored(), Date.now())?.token === current.token) store(null);
  auth.set((s) => ({ ...s, session: null, notice }));
}

/** The token if the login is still valid locally; ends it otherwise. */
export function currentToken(): string | null {
  const s = auth.get().session;
  if (!s) return null;
  if (s.exp <= Date.now()) {
    endSession('expired');
    return null;
  }
  return s.token;
}

/** A call that needs the login; an auth error ends it. */
export async function authedCall<T extends object>(body: Record<string, unknown>, timeoutMs = 60_000): Promise<T & { ok: true }> {
  const token = currentToken();
  if (!token) throw new ApiError('expired');
  try {
    return await callScript<T>({ ...body, token }, { url: SCRIPT_URL, timeoutMs });
  } catch (err) {
    if (err instanceof ApiError && err.isAuth && auth.get().session?.token === token) endSession(err.code);
    throw err;
  }
}

/** Local check: expiry, and logins/logouts from other tabs. */
export function recheck() {
  const now = Date.now();
  const before = auth.get().session;
  let next = storageWorks() ? readSession(stored(), now) : before;
  if (next && next.exp <= now) next = null;
  const ranOut = before !== null && next === null && before.exp <= now;
  auth.set((st) => ({ ...st, session: next, now, notice: ranOut ? MESSAGES.expired : st.notice }));
}

/** Asks the script whether the token is still good. Offline: keeps the login. */
export async function verify(): Promise<void> {
  const s = auth.get().session;
  if (!s) return;
  try {
    await callScript({ action: 'check', token: s.token }, { url: SCRIPT_URL });
  } catch (err) {
    if (err instanceof ApiError && err.isAuth && auth.get().session?.token === s.token) endSession(err.code);
  }
}

let watching = false;
/** Starts the periodic checks (once per page). */
export function startAuthWatch() {
  if (watching) return;
  watching = true;
  let lastServerCheck = Date.now();
  const serverCheck = () => {
    lastServerCheck = Date.now();
    void verify();
  };
  if (auth.get().session) serverCheck();
  setInterval(() => {
    recheck();
    if (document.visibilityState === 'visible' && Date.now() - lastServerCheck >= SERVER_CHECK_MS) serverCheck();
  }, LOCAL_CHECK_MS);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    recheck();
    if (Date.now() - lastServerCheck >= SERVER_CHECK_MS) serverCheck();
  });
  window.addEventListener('storage', (e) => {
    if (e.key === SESSION_KEY || e.key === null) recheck();
  });
}
