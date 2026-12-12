// The song-list editor's state, outside React so it survives navigation and logging in again.
// `saved` is what the script last returned (or what we last saved); `working` is the copy being
// edited. Saves send baseRevision, and the script refuses with `conflict` when someone else saved
// in between.
import { ApiError, errorText } from '../lib/api';
import { CatalogError, parseCatalog, type ErrorLocation } from '../lib/catalog';
import { emptyCatalog } from '../lib/edit';
import { today } from '../lib/format';
import type { Catalog } from '../types';
import { authedCall } from './auth';
import { createStore } from './createStore';

export type MusicState = {
  load: 'idle' | 'loading' | 'ready' | 'error';
  loadError: string | null;
  saved: Catalog | null;
  working: Catalog | null;
  revision: number;
  updatedAt: string | null;
  dirty: boolean;
  saving: boolean;
  saveError: string | null;
  /** The script's current revision after a refused save/restore. */
  conflict: number | null;
};

const initial: MusicState = {
  load: 'idle',
  loadError: null,
  saved: null,
  working: null,
  revision: 0,
  updatedAt: null,
  dirty: false,
  saving: false,
  saveError: null,
  conflict: null,
};

export const music = createStore<MusicState>(initial);

let savedJson = 'null';

function isDirty(working: Catalog | null): boolean {
  return JSON.stringify(working) !== savedJson;
}

type CatalogReply = { catalog: unknown; revision: number; updatedAt: string | null };

/** Loads from the script; skipped when already loaded unless `force`. */
export async function loadMusic(force = false): Promise<void> {
  const s = music.get();
  if (s.load === 'loading' || (s.load === 'ready' && !force)) return;
  music.set((st) => ({ ...st, load: 'loading', loadError: null }));
  try {
    const reply = await authedCall<CatalogReply>({ action: 'musicGet' });
    const catalog = reply.catalog === null || reply.catalog === undefined ? null : parseCatalog(reply.catalog);
    savedJson = JSON.stringify(catalog);
    music.set({
      ...initial,
      load: 'ready',
      saved: catalog,
      working: catalog,
      revision: Number(reply.revision) || 0,
      updatedAt: typeof reply.updatedAt === 'string' ? reply.updatedAt : null,
    });
  } catch (err) {
    music.set((st) => ({ ...st, load: 'error', loadError: errorText(err) }));
  }
}

/** Applies one editing step to the working copy (errors are the caller's). */
export function edit(fn: (c: Catalog) => Catalog) {
  const s = music.get();
  if (!s.working) return;
  const working = fn(s.working);
  if (working === s.working) return;
  music.set((st) => ({ ...st, working, dirty: isDirty(working), saveError: null }));
}

export function replaceWorking(catalog: Catalog) {
  music.set((st) => ({ ...st, working: catalog, dirty: isDirty(catalog), saveError: null }));
}

export function startEmpty() {
  replaceWorking(emptyCatalog(today()));
}

export function discard() {
  music.set((st) => ({ ...st, working: st.saved, dirty: false, saveError: null }));
}

export function dismissConflict() {
  music.set((st) => ({ ...st, conflict: null }));
}

export function clearSaveError() {
  music.set((st) => ({ ...st, saveError: null }));
}

/** Forgets everything (explicit log out). */
export function resetMusic() {
  savedJson = 'null';
  music.set(initial);
}

export type SaveOutcome = { ok: true } | { ok: false; message: string; location?: ErrorLocation; conflict?: boolean };

/** Validates, then saves with generatedAt = today. */
export async function save(): Promise<SaveOutcome> {
  const s = music.get();
  if (!s.working) return { ok: false, message: 'Nothing to save.' };
  if (s.saving) return { ok: false, message: 'Already saving.' };
  let clean: Catalog;
  try {
    clean = parseCatalog({ ...s.working, generatedAt: today() });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    music.set((st) => ({ ...st, saveError: message }));
    return { ok: false, message, location: err instanceof CatalogError ? err.location : undefined };
  }
  const sent = s.working;
  music.set((st) => ({ ...st, saving: true, saveError: null }));
  try {
    const reply = await authedCall<{ revision: number; updatedAt: string }>({ action: 'musicSave', catalog: clean, baseRevision: s.revision });
    savedJson = JSON.stringify(clean);
    music.set((st) => {
      const working = st.working === sent ? clean : st.working;
      return {
        ...st,
        saving: false,
        saved: clean,
        working,
        revision: Number(reply.revision) || st.revision,
        updatedAt: typeof reply.updatedAt === 'string' ? reply.updatedAt : st.updatedAt,
        dirty: isDirty(working),
      };
    });
    return { ok: true };
  } catch (err) {
    if (err instanceof ApiError && err.code === 'conflict') {
      const current = Number(err.reply?.revision);
      music.set((st) => ({ ...st, saving: false, conflict: Number.isFinite(current) ? current : st.revision + 1 }));
      return { ok: false, message: err.message, conflict: true };
    }
    const message = errorText(err);
    music.set((st) => ({ ...st, saving: false, saveError: message }));
    return { ok: false, message };
  }
}

export type Backup = { id: string; name: string; revision: number; savedAt: string; songs: number };

export async function fetchHistory(): Promise<Backup[]> {
  const reply = await authedCall<{ backups: unknown }>({ action: 'musicHistory' });
  if (!Array.isArray(reply.backups)) return [];
  return reply.backups
    .filter((b): b is Record<string, unknown> => !!b && typeof b === 'object')
    .map((b) => ({
      id: String(b.id ?? ''),
      name: String(b.name ?? ''),
      revision: Number(b.revision) || 0,
      savedAt: String(b.savedAt ?? ''),
      songs: Number(b.songs) || 0,
    }))
    .filter((b) => b.id);
}

/** Restores a backup, then reloads. A conflict sets `conflict` and resolves false. */
export async function restore(id: string): Promise<boolean> {
  try {
    await authedCall({ action: 'musicRestore', id, baseRevision: music.get().revision });
  } catch (err) {
    if (err instanceof ApiError && err.code === 'conflict') {
      const current = Number(err.reply?.revision);
      music.set((st) => ({ ...st, conflict: Number.isFinite(current) ? current : st.revision + 1 }));
      return false;
    }
    throw err;
  }
  await loadMusic(true);
  return true;
}

export { errorText };
