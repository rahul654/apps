// My Devices: the connection to the file-share hub on laptop A and the file transfers.
// - Nothing happens until the Devices page opens (openDevices). Then: ask the apps-admin script for
//   the hub address (devicesHub, needs the login), open one WebSocket to it and send
//   {t:'hello', token}. The hub checks the token with the admin script and answers hello-ok with the
//   device list and the transfer script's address.
// - Every connect is one ngrok request (free plan budget), so reconnecting is polite: at most 3
//   connects in a row without a hello-ok (waits of 2 s and 5 s between), then the page shows Retry.
// - Leaving the page closes the socket (leaveDevices), unless a transfer still needs it: then it
//   closes when the last transfer ends.
// - File bytes never go over the socket: they go page ⇄ Drive through the transfer script,
//   encrypted (lib/transfer.ts, lib/fileShareCrypto.ts). The socket only carries small control messages.
// - "Keep in Drive" (keepInDrive): the device copies files/folders, unencrypted, into
//   file-share-kept/<device>/<date time> in Drive in the background; {t:'job'} pushes feed `jobs`.
// State lives outside React (like the other stores), so navigating inside the app keeps transfers going.
import { ApiError, errorText } from '../lib/api';
import { SEGMENT } from '../lib/fileShareCrypto';
import { downloadDecrypted, remove, saveBlob, streamDecrypted, TransferError, uploadEncrypted } from '../lib/transfer';
import { authedCall, currentToken, verify } from './auth';
import { createStore } from './createStore';

export type DeviceInfo = { hostname: string; os: string; user: string; sep: string; home: string; version?: string };
export type Device = {
  id: string;
  name: string;
  os: string;
  user: string;
  online: boolean;
  lastSeen: number | string | null;
  joinedAt: number | string | null;
  info: DeviceInfo | null;
};

export type Phase = 'idle' | 'hub' | 'connecting' | 'ready' | 'retrying' | 'failed';
export type ProblemCode = 'not-configured' | 'auth' | 'unreachable' | 'bad-url' | 'hub-script';
export type Problem = { code: ProblemCode; text: string };

export type Batch = {
  /** The picked folder's name on this computer. */
  target: string;
  /** 'listing' while walking the device's folders, then 'files'. */
  step: 'listing' | 'files';
  filesDone: number;
  filesTotal: number;
  /** Relative path of the file being fetched now. */
  current: string;
  /** Bytes of all files so far (known after listing). */
  bytesDone: number;
  bytesTotal: number;
  failed: { path: string; error: string }[];
};

export type TransferStage = 'queued' | 'preparing' | 'to-drive' | 'from-drive' | 'to-device' | 'done' | 'error' | 'cancelled';
export type Transfer = {
  id: number;
  kind: 'upload' | 'download';
  device: string;
  deviceName: string;
  /** Upload: the folder it goes to. Download: the file's path. */
  where: string;
  name: string;
  size: number;
  stage: TransferStage;
  /** A folder-wise download into a folder picked on this computer (several files, one at a time). */
  batch?: Batch;
  /** A remark kept after the transfer, e.g. skipped files. */
  note?: string;
  done: number;
  total: number;
  error?: string;
};

/** A "Keep in Drive" job: the device copies files (plain, not encrypted) into file-share-kept/<dir> in Drive. */
export type DriveJob = {
  device: string;
  jobId: string;
  state: 'queued' | 'running' | 'done' | 'failed';
  files: number;
  filesDone: number;
  bytes: number;
  bytesDone: number;
  current: string;
  errors: { path: string; error: string }[];
  /** "<device name>/<YYYY-MM-DD HH-mm>" under file-share-kept: from the hub when it sends it, else this page's guess. */
  dir: string;
  /** When this page first saw the job (ms), for ordering. */
  seen: number;
};

type State = {
  phase: Phase;
  problem: Problem | null;
  /** Connects since the last hello-ok. */
  tries: number;
  devices: Device[];
  transferUrl: string | null;
  transfers: Transfer[];
  jobs: DriveJob[];
  /** Bumped when an upload lands in a folder, so an open listing of it refreshes. */
  changed: { device: string; dir: string; n: number } | null;
};

export const MAX_TRIES = 3;
export const RETRY_WAIT_MS = [2_000, 5_000];
export const HELLO_TIMEOUT_MS = 15_000;
/** The hub times metadata ops out at 30 s; wait a little longer for its answer. */
export const REQUEST_TIMEOUT_MS = 40_000;

const initial = (): State => ({ phase: 'idle', problem: null, tries: 0, devices: [], transferUrl: null, transfers: [], jobs: [], changed: null });
export const devices = createStore<State>(initial());
const patch = (p: Partial<State>) => devices.set((s) => ({ ...s, ...p }));

// --------------------------------------------------------------------------------- errors

const DEVICE_MESSAGES: Record<string, string> = {
  offline: 'That device is offline.',
  'not-found': 'That file or folder isn’t there any more.',
  exists: 'Something with that name is already there.',
  permission: 'The device doesn’t allow that (permission denied).',
  'not-empty': 'That folder isn’t empty.',
  'bad-path': 'The device didn’t accept that path.',
  'bad-name': 'That name isn’t allowed.',
  timeout: 'The device took too long to answer.',
  disconnected: 'The connection to the hub dropped. Try again once it’s back.',
  closed: 'The page closed the connection.',
  auth: 'The hub didn’t accept your login. Log out and log in again.',
  'bad-reply': 'The hub sent something this page doesn’t understand.',
  'unknown-device': 'That device isn’t joined any more.',
};

export class DeviceError extends Error {
  readonly code: string;
  constructor(code: string) {
    super(deviceErrorText(code));
    this.name = 'DeviceError';
    this.code = code;
  }
}

export function deviceErrorText(code: string): string {
  if (code in DEVICE_MESSAGES) return DEVICE_MESSAGES[code];
  if (code.startsWith('failed:')) return `The device couldn’t do it: ${code.slice(7).trim()}`;
  return `The device couldn’t do it (${code}).`;
}

/** Any error from a device op or transfer as one plain line. */
export function describeError(err: unknown): string {
  if (err instanceof DeviceError || err instanceof TransferError) return err.message;
  if (err instanceof ApiError) return errorText(err);
  return err instanceof Error ? err.message : String(err);
}

const PROBLEMS: Record<ProblemCode, string> = {
  'not-configured': 'The devices hub isn’t set up yet: add DEVICES_HUB_URL (the hub’s wss://…/fs/ui address) to the apps-admin script’s Script properties.',
  auth: 'The hub didn’t accept your login. Log out and log in again.',
  unreachable: `Couldn’t reach the devices hub (${MAX_TRIES} tries). Laptop A may be off, asleep or its tunnel down.`,
  'bad-url': 'DEVICES_HUB_URL in the apps-admin script isn’t a ws:// or wss:// address.',
  'hub-script': 'Couldn’t get the hub address from the admin script.',
};

// --------------------------------------------------------------------------------- parsing

const str = (v: unknown) => (typeof v === 'string' ? v : '');
const time = (v: unknown) => (typeof v === 'number' || typeof v === 'string' ? v : null);

function parseInfo(v: unknown): DeviceInfo | null {
  if (!v || typeof v !== 'object') return null;
  const o = v as Record<string, unknown>;
  return { hostname: str(o.hostname), os: str(o.os), user: str(o.user), sep: str(o.sep), home: str(o.home), version: str(o.version) || undefined };
}

export function parseDevices(v: unknown): Device[] {
  if (!Array.isArray(v)) return [];
  return v
    .filter((d): d is Record<string, unknown> => !!d && typeof d === 'object' && typeof (d as { id?: unknown }).id === 'string')
    .map((d) => ({
      id: d.id as string,
      name: str(d.name) || (d.id as string),
      os: str(d.os),
      user: str(d.user),
      online: d.online === true,
      lastSeen: time(d.lastSeen),
      joinedAt: time(d.joinedAt),
      info: parseInfo(d.info),
    }))
    .sort((a, b) => Number(b.online) - Number(a.online) || a.name.localeCompare(b.name));
}

// --------------------------------------------------------------------------------- connection

type ProgressFn = (done: number, total: number) => void;
type Pending = { resolve: (v: Record<string, unknown>) => void; reject: (e: Error) => void; onProgress?: ProgressFn; timer?: ReturnType<typeof setTimeout> };

let ws: WebSocket | null = null;
let generation = 0;
let users = 0;
let nextId = 1;
let retryTimer: ReturnType<typeof setTimeout> | null = null;
let helloTimer: ReturnType<typeof setTimeout> | null = null;
const pending = new Map<number, Pending>();

function clearTimers() {
  if (retryTimer) clearTimeout(retryTimer);
  if (helloTimer) clearTimeout(helloTimer);
  retryTimer = helloTimer = null;
}

function rejectAll(code: string) {
  for (const [id, p] of pending) {
    if (p.timer) clearTimeout(p.timer);
    pending.delete(id);
    p.reject(new DeviceError(code));
  }
}

function fail(code: ProblemCode, detail = '') {
  clearTimers();
  const text = detail ? `${PROBLEMS[code]} ${detail}` : PROBLEMS[code];
  patch({ phase: 'failed', problem: { code, text } });
}

function busyTransfers(): boolean {
  return devices.get().transfers.some((t) => t.stage !== 'done' && t.stage !== 'error' && t.stage !== 'cancelled');
}

/** The Devices page opened: connect unless already connected or connecting. */
export function openDevices() {
  users++;
  const { phase } = devices.get();
  if (phase === 'idle') void connect();
}

/** The Devices page closed: drop the socket now, or once the running transfers end. */
export function leaveDevices() {
  users = Math.max(0, users - 1);
  if (users === 0 && !busyTransfers()) disconnect();
}

/** The Retry button: a fresh round of tries. */
export function retryDevices() {
  patch({ tries: 0 });
  void connect();
}

/** Closes the socket and forgets the devices (transfers stay listed). */
export function disconnect() {
  clearTimers();
  generation++;
  const sock = ws;
  ws = null;
  if (sock) {
    sock.onopen = sock.onmessage = sock.onclose = sock.onerror = null;
    try {
      sock.close(1000, 'bye');
    } catch {
      /* already closed */
    }
  }
  rejectAll('closed');
  devices.set((s) => ({ ...initial(), transfers: s.transfers, jobs: s.jobs, changed: s.changed }));
}

async function connect() {
  clearTimers();
  const gen = ++generation;
  if (ws) {
    const old = ws;
    ws = null;
    old.onopen = old.onmessage = old.onclose = old.onerror = null;
    try {
      old.close(1000, 'reconnect');
    } catch {
      /* already closed */
    }
  }
  patch({ phase: 'hub', problem: null });
  let url: string;
  try {
    url = (await authedCall<{ url: string }>({ action: 'devicesHub' }, 30_000)).url;
  } catch (err) {
    if (gen !== generation) return;
    if (err instanceof ApiError && err.code === 'not-configured') return fail('not-configured');
    if (err instanceof ApiError && err.isAuth) return fail('auth');
    return fail('hub-script', describeError(err));
  }
  if (gen !== generation) return;
  if (typeof url !== 'string' || !/^wss?:\/\/\S+$/i.test(url)) return fail('bad-url');
  const token = currentToken();
  if (!token) return fail('auth');

  const tries = devices.get().tries + 1;
  patch({ phase: 'connecting', tries });
  let sock: WebSocket;
  try {
    sock = new WebSocket(url);
  } catch {
    return dropped(gen, false);
  }
  ws = sock;
  let greeted = false;
  let authRefused = false;
  helloTimer = setTimeout(() => {
    if (gen !== generation || greeted) return;
    sock.onopen = sock.onmessage = sock.onclose = sock.onerror = null;
    try {
      sock.close(4000, 'hello timeout');
    } catch {
      /* already closed */
    }
    ws = null;
    dropped(gen, false);
  }, HELLO_TIMEOUT_MS);

  sock.onopen = () => {
    if (gen !== generation) return;
    sock.send(JSON.stringify({ t: 'hello', token }));
  };
  sock.onerror = () => {
    /* a close event follows */
  };
  sock.onclose = (e: CloseEvent) => {
    if (gen !== generation) return;
    ws = null;
    if (e.code === 4401 || authRefused) {
      rejectAll('disconnected');
      fail('auth');
      void verify(); // ends the login if the admin script agrees the token is bad
      return;
    }
    dropped(gen, greeted);
  };
  sock.onmessage = (e: MessageEvent) => {
    if (gen !== generation || typeof e.data !== 'string') return;
    let msg: Record<string, unknown>;
    try {
      msg = JSON.parse(e.data) as Record<string, unknown>;
    } catch {
      return;
    }
    if (!msg || typeof msg !== 'object') return;
    switch (msg.t) {
      case 'hello-ok':
        greeted = true;
        if (helloTimer) clearTimeout(helloTimer);
        helloTimer = null;
        patch({ phase: 'ready', problem: null, tries: 0, devices: parseDevices(msg.devices), transferUrl: str(msg.transferUrl) || null });
        if (Array.isArray(msg.jobs)) for (const j of msg.jobs) upsertJob(j);
        return;
      case 'job':
        upsertJob(msg);
        return;
      case 'devices':
        patch({ devices: parseDevices(msg.devices) });
        return;
      case 'res':
      case 'progress': {
        const p = typeof msg.id === 'number' ? pending.get(msg.id) : undefined;
        if (!p) return;
        if (msg.t === 'progress') {
          if (typeof msg.done === 'number' && typeof msg.total === 'number') p.onProgress?.(msg.done, msg.total);
          return;
        }
        pending.delete(msg.id as number);
        if (p.timer) clearTimeout(p.timer);
        if (msg.ok === true) p.resolve(msg.result && typeof msg.result === 'object' ? (msg.result as Record<string, unknown>) : {});
        else p.reject(new DeviceError(str(msg.error) || 'failed: unknown error'));
        return;
      }
      case 'error': {
        const code = str(msg.error) || 'bad-reply';
        if (code === 'auth') authRefused = true;
        const p = typeof msg.id === 'number' ? pending.get(msg.id) : undefined;
        if (p) {
          pending.delete(msg.id as number);
          if (p.timer) clearTimeout(p.timer);
          p.reject(new DeviceError(code));
        }
        return;
      }
    }
  };
}

/** The socket closed or never opened: try again (politely) or give up with Retry. */
function dropped(gen: number, wasReady: boolean) {
  if (gen !== generation) return;
  if (helloTimer) clearTimeout(helloTimer);
  helloTimer = null;
  rejectAll('disconnected');
  if (users === 0 && !busyTransfers()) return disconnect();
  const { tries } = devices.get();
  if (tries >= MAX_TRIES) return fail('unreachable');
  const wait = wasReady ? 1_000 : RETRY_WAIT_MS[Math.min(tries - 1, RETRY_WAIT_MS.length - 1)] ?? 2_000;
  patch({ phase: 'retrying' });
  retryTimer = setTimeout(() => {
    retryTimer = null;
    if (gen === generation) void connect();
  }, wait);
}

function sendJson(msg: Record<string, unknown>): boolean {
  if (!ws || devices.get().phase !== 'ready' || ws.readyState !== 1) return false;
  ws.send(JSON.stringify(msg));
  return true;
}

/** Sends one message that gets a {t:'res', id} answer. timeoutMs 0 = no timeout (transfers). */
function ask(msg: Record<string, unknown>, timeoutMs: number, onProgress?: ProgressFn): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const id = nextId++;
    if (!sendJson({ ...msg, id })) return reject(new DeviceError('disconnected'));
    const p: Pending = { resolve, reject, onProgress };
    if (timeoutMs > 0)
      p.timer = setTimeout(() => {
        pending.delete(id);
        reject(new DeviceError('timeout'));
      }, timeoutMs);
    pending.set(id, p);
  });
}

/** One op on a device (list, roots, mkdir, rename, delete, …) through the hub. */
export function request<T = Record<string, unknown>>(device: string, op: string, args: Record<string, unknown>, opts: { onProgress?: ProgressFn; timeoutMs?: number } = {}): Promise<T> {
  return ask({ t: 'req', device, op, args }, opts.timeoutMs ?? REQUEST_TIMEOUT_MS, opts.onProgress) as Promise<T>;
}

/** Removes the device from the hub; it stops reconnecting (re-join to bring it back). */
export async function kickDevice(device: string): Promise<void> {
  await ask({ t: 'kick', device }, 15_000);
}

/** Disconnects the device until its agent restarts (next log-on) or is resumed there. */
export async function pauseDevice(device: string): Promise<void> {
  await ask({ t: 'pause', device }, 15_000);
}

// --------------------------------------------------------------------------------- Drive jobs

export const KEPT_ROOT = 'file-share-kept';
const guessedDirs = new Map<string, string>();
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : 0);

/** "<device name>/<YYYY-MM-DD HH-mm>", the folder the hub names a keep job after (local time here). */
export function keepDirName(deviceName: string, at = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${deviceName}/${at.getFullYear()}-${p(at.getMonth() + 1)}-${p(at.getDate())} ${p(at.getHours())}-${p(at.getMinutes())}`;
}

/** Merges a job event ({t:'job', device, jobId, …} or a hello-ok jobs entry) into the list. */
function upsertJob(v: unknown) {
  if (!v || typeof v !== 'object') return;
  const o = v as Record<string, unknown>;
  const jobId = str(o.jobId);
  if (!jobId) return;
  devices.set((s) => {
    const old = s.jobs.find((j) => j.jobId === jobId);
    const device = str(o.device) || old?.device || '';
    const deviceName = s.devices.find((d) => d.id === device)?.name || device;
    const state = o.state === 'running' || o.state === 'done' || o.state === 'failed' ? o.state : old?.state ?? 'queued';
    const errors = Array.isArray(o.errors)
      ? o.errors.filter((e): e is Record<string, unknown> => !!e && typeof e === 'object').map((e) => ({ path: str(e.path), error: str(e.error) || 'failed' })).slice(0, 20)
      : old?.errors ?? [];
    const job: DriveJob = {
      device,
      jobId,
      state,
      files: o.files !== undefined ? num(o.files) : old?.files ?? 0,
      filesDone: o.filesDone !== undefined ? num(o.filesDone) : old?.filesDone ?? 0,
      bytes: o.bytes !== undefined ? num(o.bytes) : old?.bytes ?? 0,
      bytesDone: o.bytesDone !== undefined ? num(o.bytesDone) : old?.bytesDone ?? 0,
      current: o.current !== undefined ? str(o.current) : old?.current ?? '',
      errors,
      dir: str(o.dir) || old?.dir || guessedDirs.get(jobId) || `${deviceName}/…`,
      seen: old?.seen ?? Date.now(),
    };
    const jobs = old ? s.jobs.map((j) => (j.jobId === jobId ? job : j)) : [job, ...s.jobs];
    return { ...s, jobs };
  });
}

/**
 * Starts a "Keep in Drive" job: the device copies these files/folders (folders recursively) into
 * file-share-kept/<device>/<date time> in Drive in the background; the page doesn't wait for it.
 * Returns the job's Drive folder (under file-share-kept).
 */
export async function keepInDrive(device: Device, paths: string[]): Promise<string> {
  const guess = keepDirName(device.name);
  const r = await request<{ jobId?: string; accepted?: boolean; dir?: string }>(device.id, 'keep', { paths });
  const jobId = str(r.jobId);
  if (!jobId) throw new DeviceError('bad-reply');
  const dir = str(r.dir) || guess;
  guessedDirs.set(jobId, dir);
  upsertJob({ device: device.id, jobId, dir });
  return dir;
}

/** Hides finished Drive jobs from the panel (the files stay in Drive). */
export function clearFinishedJobs(device?: string) {
  devices.set((s) => ({ ...s, jobs: s.jobs.filter((j) => (device && j.device !== device) || j.state === 'running' || j.state === 'queued') }));
}

export const KEEP_PREF_KEY = 'admin:devices:keepInDrive';

export function readKeepPref(): boolean {
  try {
    return localStorage.getItem(KEEP_PREF_KEY) === '1';
  } catch {
    return false;
  }
}

export function writeKeepPref(on: boolean) {
  try {
    if (on) localStorage.setItem(KEEP_PREF_KEY, '1');
    else localStorage.removeItem(KEEP_PREF_KEY);
  } catch {
    /* private mode: remembered for this page only */
  }
}

// --------------------------------------------------------------------------------- transfers

const aborts = new Map<number, AbortController>();

function addTransfer(t: Omit<Transfer, 'id' | 'done' | 'total'>): number {
  const id = nextId++;
  devices.set((s) => ({ ...s, transfers: [...s.transfers, { ...t, id, done: 0, total: t.size }] }));
  return id;
}

function updateTransfer(id: number, p: Partial<Transfer>) {
  devices.set((s) => ({ ...s, transfers: s.transfers.map((t) => (t.id === id ? { ...t, ...p } : t)) }));
}

function stageOf(id: number): TransferStage | undefined {
  return devices.get().transfers.find((t) => t.id === id)?.stage;
}

/** Progress repaints at most ~8 times a second per transfer. */
function throttled(id: number) {
  let last = 0;
  return (done: number, total: number) => {
    const now = Date.now();
    if (done < total && now - last < 120) return;
    last = now;
    updateTransfer(id, { done, total });
  };
}

function afterTransfer() {
  if (users === 0 && !busyTransfers()) disconnect();
}

/** Removes finished / failed transfers from the list. */
export function clearFinishedTransfers() {
  devices.set((s) => ({ ...s, transfers: s.transfers.filter((t) => t.stage !== 'done' && t.stage !== 'error' && t.stage !== 'cancelled') }));
}

/** Stops a queued transfer, or the Drive part of a running one (the device's part can't be stopped). */
export function cancelTransfer(id: number) {
  const stage = stageOf(id);
  if (stage === 'queued') updateTransfer(id, { stage: 'cancelled' });
  aborts.get(id)?.abort();
}

const isAbort = (err: unknown) => err instanceof DOMException && err.name === 'AbortError';

type SendResult = { tid: string; name: string; size: number; key: string; ticket: string; segment: number };
type PrepareResult = { tid: string; key: string; ticket: string; segment: number };

function checkSegment(segment: unknown) {
  if (segment !== SEGMENT) throw new DeviceError('bad-reply');
}

/** Download: the device uploads the file (encrypted) to Drive, then this page fetches, decrypts and saves it. */
export function downloadFromDevice(device: Device, path: string, name: string, size: number): Promise<void> {
  const id = addTransfer({ kind: 'download', device: device.id, deviceName: device.name, where: path, name, size, stage: 'to-drive' });
  return fetchFromDevice(id, device, 'send', { path }, name);
}

// ---- folder-wise download (File System Access API: Chrome / Edge on a computer)

/** The parts of FileSystemDirectoryHandle this page uses (tests pass an in-memory one). */
export interface DirHandle {
  readonly name: string;
  getDirectoryHandle(name: string, options?: { create?: boolean }): Promise<DirHandle>;
  getFileHandle(name: string, options?: { create?: boolean }): Promise<FileHandleLike>;
}
export interface FileHandleLike {
  createWritable(): Promise<WritableLike>;
}
export interface WritableLike {
  write(data: Uint8Array<ArrayBuffer>): Promise<void>;
  close(): Promise<void>;
  abort?(reason?: unknown): Promise<void>;
}

type PickWindow = { showDirectoryPicker?: (o?: { mode?: 'read' | 'readwrite' }) => Promise<DirHandle> };

/** True when this browser can write into a folder the user picks. */
export function canPickFolder(): boolean {
  return typeof (globalThis as PickWindow).showDirectoryPicker === 'function';
}

/** Asks for a folder on this computer (call straight from the click: it needs the user's gesture). */
export function pickFolder(): Promise<DirHandle> {
  return (globalThis as PickWindow).showDirectoryPicker!({ mode: 'readwrite' });
}

/** Rows per `list` request while walking folders (the agent's maximum). */
export const WALK_PAGE = 500;

type WalkFile = { path: string; rel: string; name: string; size: number; dir: DirHandle };

/** "name (2).ext", "name (3).ext", … until no file or folder of that name is in `dir`. */
async function freeName(dir: DirHandle, name: string): Promise<string> {
  const dot = name.lastIndexOf('.');
  const stem = dot > 0 ? name.slice(0, dot) : name;
  const ext = dot > 0 ? name.slice(dot) : '';
  for (let n = 1; n < 10_000; n++) {
    const candidate = n === 1 ? name : `${stem} (${n})${ext}`;
    try {
      await dir.getFileHandle(candidate);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'TypeMismatchError') continue; // a folder has that name
      return candidate; // NotFoundError: free
    }
  }
  throw new DeviceError('failed: too many files with that name');
}

function updateBatch(id: number, p: Partial<Batch>) {
  devices.set((s) => ({ ...s, transfers: s.transfers.map((t) => (t.id === id && t.batch ? { ...t, batch: { ...t.batch, ...p } } : t)) }));
}

/**
 * Downloads the selected files and folders into `root` (a folder picked on this computer), keeping
 * the device's folder structure. Only `list` (paged) and `send` (one file at a time) are used, so it
 * works with every agent. Each file streams from Drive into its file in 4 MiB decrypted pieces; a
 * name already taken in the target gets " (2)". A file that fails is listed and the rest go on.
 */
export async function downloadToFolder(device: Device, root: DirHandle, items: { path: string; name: string; dir: boolean; size: number }[], sep: string): Promise<void> {
  const label = items.length === 1 ? items[0].name : `${items.length} items`;
  const batch: Batch = { target: root.name || 'the chosen folder', step: 'listing', filesDone: 0, filesTotal: 0, current: '', bytesDone: 0, bytesTotal: 0, failed: [] };
  const id = addTransfer({ kind: 'download', device: device.id, deviceName: device.name, where: items.map((i) => i.path).join('\n'), name: label, size: 0, stage: 'to-drive', batch });
  const failed: Batch['failed'] = [];
  const files: WalkFile[] = [];
  const join = (dir: string, name: string) => (dir.endsWith(sep) ? dir + name : dir + sep + name);
  try {
    // 1. Walk: make the folders here and collect every file (paged lists).
    const walk = async (path: string, rel: string, target: DirHandle) => {
      for (let offset = 0; ; ) {
        const r = await request<{ items?: { name: string; dir: boolean; size: number }[]; total?: number }>(device.id, 'list', { path, offset, limit: WALK_PAGE, sort: 'name', order: 'asc', filter: '' });
        const page = Array.isArray(r.items) ? r.items : [];
        for (const it of page) {
          const childPath = join(path, it.name);
          const childRel = `${rel}/${it.name}`;
          if (it.dir) {
            try {
              await walk(childPath, childRel, await target.getDirectoryHandle(it.name, { create: true }));
            } catch (err) {
              if (err instanceof DeviceError && (err.code === 'disconnected' || err.code === 'closed')) throw err;
              failed.push({ path: childRel, error: describeError(err) });
            }
          } else files.push({ path: childPath, rel: childRel, name: it.name, size: Number(it.size) || 0, dir: target });
        }
        offset += page.length;
        updateBatch(id, { filesTotal: files.length, bytesTotal: files.reduce((n, f) => n + f.size, 0), failed: [...failed] });
        if (!page.length || offset >= (typeof r.total === 'number' ? r.total : offset)) break;
      }
    };
    for (const it of items) {
      if (!it.dir) {
        files.push({ path: it.path, rel: it.name, name: it.name, size: it.size, dir: root });
        continue;
      }
      try {
        await walk(it.path, it.name, await root.getDirectoryHandle(it.name, { create: true }));
      } catch (err) {
        if (err instanceof DeviceError && (err.code === 'disconnected' || err.code === 'closed')) throw err;
        failed.push({ path: it.name, error: describeError(err) });
      }
    }
    const bytesTotal = files.reduce((n, f) => n + f.size, 0);
    updateBatch(id, { step: 'files', filesTotal: files.length, bytesTotal, failed: [...failed] });
    updateTransfer(id, { size: bytesTotal });

    // 2. Files, one at a time.
    const url = devices.get().transferUrl;
    if (!url && files.length) throw new TransferError('no-url');
    let bytesBefore = 0;
    let fileFails = 0;
    for (const [i, f] of files.entries()) {
      updateBatch(id, { current: f.rel, filesDone: i, bytesDone: bytesBefore });
      updateTransfer(id, { stage: 'to-drive', done: 0, total: f.size });
      let ticket = '';
      let out: WritableLike | null = null;
      try {
        const r = await request<SendResult>(device.id, 'send', { path: f.path }, { onProgress: throttled(id), timeoutMs: 0 });
        checkSegment(r.segment);
        ticket = r.ticket;
        updateTransfer(id, { stage: 'from-drive', done: 0, total: r.size });
        const handle = await f.dir.getFileHandle(await freeName(f.dir, f.name), { create: true });
        const writable = await handle.createWritable();
        out = writable;
        await streamDecrypted(r.ticket, r.key, r.size, (plain) => writable.write(plain), { url: url!, onProgress: throttled(id) });
        await writable.close();
        out = null;
      } catch (err) {
        if (out) await out.abort?.().catch(() => undefined);
        failed.push({ path: f.rel, error: describeError(err) });
        fileFails++;
        updateBatch(id, { failed: [...failed] });
        if (err instanceof DeviceError && (err.code === 'disconnected' || err.code === 'closed')) {
          for (const rest of files.slice(i + 1)) failed.push({ path: rest.rel, error: err.message });
          fileFails += files.length - i - 1;
          break;
        }
      } finally {
        if (ticket && url) void remove(ticket, { url }).catch(() => undefined);
      }
      bytesBefore += f.size;
    }
    updateBatch(id, { filesDone: files.length - fileFails, bytesDone: bytesBefore, current: '', failed: [...failed] });
    updateTransfer(id, failed.length ? { stage: 'error', error: `${failed.length} ${failed.length === 1 ? 'item' : 'items'} failed; the rest are in “${root.name || 'the chosen folder'}”.` } : { stage: 'done' });
  } catch (err) {
    updateBatch(id, { failed: [...failed] });
    updateTransfer(id, { stage: 'error', error: describeError(err) });
  } finally {
    afterTransfer();
  }
}

/** Bulk delete: one `delete` at a time (folders recursive); returns what worked and what didn't. */
export async function deleteMany(device: Device, items: { path: string; name: string; dir: boolean }[]): Promise<{ deleted: number; failed: { name: string; error: string }[] }> {
  let deleted = 0;
  const failed: { name: string; error: string }[] = [];
  for (const it of items) {
    try {
      await request(device.id, 'delete', it.dir ? { path: it.path, recursive: true } : { path: it.path });
      deleted++;
    } catch (err) {
      failed.push({ name: it.name, error: describeError(err) });
      if (err instanceof DeviceError && (err.code === 'disconnected' || err.code === 'closed')) {
        for (const rest of items.slice(deleted + failed.length)) failed.push({ name: rest.name, error: err.message });
        break;
      }
    }
  }
  return { deleted, failed };
}

/** The shared download path: the device puts the (encrypted) file in Drive, the page fetches, decrypts and saves it. */
async function fetchFromDevice(id: number, device: Device, op: 'send', args: Record<string, unknown>, fallbackName: string): Promise<void> {
  const url = devices.get().transferUrl;
  const ctrl = new AbortController();
  aborts.set(id, ctrl);
  let ticket = '';
  try {
    if (!url) throw new TransferError('no-url');
    const r = await request<SendResult>(device.id, op, args, { onProgress: throttled(id), timeoutMs: 0 });
    checkSegment(r.segment);
    ticket = r.ticket;
    if (ctrl.signal.aborted) throw new DOMException('Aborted', 'AbortError');
    const name = r.name || fallbackName;
    updateTransfer(id, { stage: 'from-drive', done: 0, total: r.size, size: r.size, name });
    const blob = await downloadDecrypted(r.ticket, r.key, r.size, { url, signal: ctrl.signal, onProgress: throttled(id) });
    saveBlob(blob, name);
    updateTransfer(id, { stage: 'done', done: r.size, total: r.size });
  } catch (err) {
    updateTransfer(id, isAbort(err) ? { stage: 'cancelled' } : { stage: 'error', error: describeError(err) });
  } finally {
    aborts.delete(id);
    if (ticket && url) void remove(ticket, { url }).catch(() => undefined);
    afterTransfer();
  }
}

type Job = { id: number; device: Device; dir: string; file: File; overwrite: boolean };
const queue: Job[] = [];
let uploading = false;

/** Queues uploads into `dir` on the device; they run one at a time. */
export function uploadToDevice(device: Device, dir: string, files: File[], overwrite: (name: string) => boolean) {
  for (const file of files) {
    const id = addTransfer({ kind: 'upload', device: device.id, deviceName: device.name, where: dir, name: file.name, size: file.size, stage: 'queued' });
    queue.push({ id, device, dir, file, overwrite: overwrite(file.name) });
  }
  void runQueue();
}

async function runQueue() {
  if (uploading) return;
  uploading = true;
  try {
    for (let job = queue.shift(); job; job = queue.shift()) {
      if (stageOf(job.id) !== 'queued') continue;
      await uploadOne(job);
    }
  } finally {
    uploading = false;
    afterTransfer();
  }
}

/** Upload: prepareUpload (hub) → encrypt + upload to Drive → receive (the device downloads and decrypts it). */
async function uploadOne({ id, device, dir, file, overwrite }: Job) {
  const url = devices.get().transferUrl;
  const ctrl = new AbortController();
  aborts.set(id, ctrl);
  let ticket = '';
  let delivered = false;
  try {
    if (!url) throw new TransferError('no-url');
    updateTransfer(id, { stage: 'preparing' });
    const prep = await request<PrepareResult>(device.id, 'prepareUpload', { name: file.name, size: file.size });
    checkSegment(prep.segment);
    ticket = prep.ticket;
    updateTransfer(id, { stage: 'to-drive', done: 0, total: file.size });
    await uploadEncrypted(file, prep.ticket, prep.key, { url, signal: ctrl.signal, onProgress: throttled(id) });
    updateTransfer(id, { stage: 'to-device', done: 0, total: file.size });
    aborts.delete(id); // the device's part can't be stopped
    const args: Record<string, unknown> = { tid: prep.tid, dir, name: file.name, size: file.size };
    if (overwrite) args.overwrite = true;
    await request(device.id, 'receive', args, { onProgress: throttled(id), timeoutMs: 0 });
    delivered = true; // the agent removes the Drive copy itself
    updateTransfer(id, { stage: 'done', done: file.size, total: file.size });
    devices.set((s) => ({ ...s, changed: { device: device.id, dir, n: (s.changed?.n ?? 0) + 1 } }));
  } catch (err) {
    updateTransfer(id, isAbort(err) ? { stage: 'cancelled' } : { stage: 'error', error: describeError(err) });
  } finally {
    aborts.delete(id);
    if (ticket && url && !delivered) void remove(ticket, { url }).catch(() => undefined);
  }
}

/** Test hook: back to the start (closes the socket, forgets transfers). */
export function resetDevices() {
  disconnect();
  users = 0;
  queue.length = 0;
  uploading = false;
  for (const c of aborts.values()) c.abort();
  aborts.clear();
  devices.set(initial());
}
