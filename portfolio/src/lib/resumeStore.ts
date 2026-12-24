/**
 * One copy of the resume PDF in IndexedDB (`portfolio-resume` → `files`, key `current`), so a second
 * visit opens without downloading it again. Only a copy whose `updatedAt` matches is used. Every call
 * swallows its errors (private mode, blocked storage, no IndexedDB): the page then just downloads.
 */
import type { ResumeFile } from './resume';

const DB_NAME = 'portfolio-resume';
const STORE = 'files';
const KEY = 'current';

interface Stored {
  name: string;
  size: number;
  updatedAt: string;
  data: ArrayBuffer;
}

function open(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    try {
      if (typeof indexedDB === 'undefined') return resolve(null);
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE);
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function run<T>(mode: IDBTransactionMode, op: (store: IDBObjectStore) => IDBRequest | null): Promise<T | null> {
  const db = await open();
  if (!db) return null;
  try {
    return await new Promise<T | null>((resolve) => {
      const tx = db.transaction(STORE, mode);
      const req = op(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(req ? (req.result as T) : null);
      tx.onerror = () => resolve(null);
      tx.onabort = () => resolve(null);
    });
  } catch {
    return null;
  } finally {
    db.close();
  }
}

export async function readStoredResume(updatedAt: string): Promise<ResumeFile | null> {
  const v = await run<Stored | undefined>('readonly', (s) => s.get(KEY));
  if (!v || v.updatedAt !== updatedAt || !(v.data instanceof ArrayBuffer) || typeof v.name !== 'string' || typeof v.size !== 'number') return null;
  return { name: v.name, size: v.size, updatedAt: v.updatedAt, data: new Uint8Array(v.data) };
}

export async function storeResume(file: ResumeFile): Promise<void> {
  const value: Stored = { name: file.name, size: file.size, updatedAt: file.updatedAt, data: file.data.slice().buffer };
  await run('readwrite', (s) => s.put(value, KEY));
}

export async function clearStoredResume(): Promise<void> {
  await run('readwrite', (s) => s.delete(KEY));
}
