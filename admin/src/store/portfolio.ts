// The portfolio editor's state, outside React so it survives navigation and logging in again
// (same pattern as store/music.ts). `saved` is what the script last returned (or what we last
// saved); `working` is the copy being edited. Saves send baseRevision; the script answers
// `conflict` when someone else saved in between.
import { ApiError, errorText } from '../lib/api';
import { today } from '../lib/format';
import { ensureSets, iconFor } from '../lib/icons';
import { errorFromMessage, findUnknownIcon, friendlyMessage, parsePortfolio, PortfolioError, usedPrefixes, type PortfolioContent } from '../lib/portfolio';
import { authedCall } from './auth';
import { createStore } from './createStore';

export type PortfolioState = {
  load: 'idle' | 'loading' | 'ready' | 'error';
  loadError: string | null;
  saved: PortfolioContent | null;
  working: PortfolioContent | null;
  revision: number;
  updatedAt: string | null;
  dirty: boolean;
  saving: boolean;
  saveError: string | null;
  /** The script's current revision after a refused save/restore. */
  conflict: number | null;
};

const initial: PortfolioState = {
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

export const portfolio = createStore<PortfolioState>(initial);

let savedJson = 'null';

function isDirty(working: PortfolioContent | null): boolean {
  return JSON.stringify(working) !== savedJson;
}

type ContentReply = { content: unknown; revision: number; updatedAt: string | null };

/** Loads from the script; skipped when already loaded unless `force`. */
export async function loadPortfolio(force = false): Promise<void> {
  const s = portfolio.get();
  if (s.load === 'loading' || (s.load === 'ready' && !force)) return;
  portfolio.set((st) => ({ ...st, load: 'loading', loadError: null }));
  try {
    const reply = await authedCall<ContentReply>({ action: 'portfolioGet' });
    const content = reply.content === null || reply.content === undefined ? null : parsePortfolio(reply.content);
    savedJson = JSON.stringify(content);
    portfolio.set({
      ...initial,
      load: 'ready',
      saved: content,
      working: content,
      revision: Number(reply.revision) || 0,
      updatedAt: typeof reply.updatedAt === 'string' ? reply.updatedAt : null,
    });
  } catch (err) {
    portfolio.set((st) => ({ ...st, load: 'error', loadError: errorText(err) }));
  }
}

/** Applies one editing step to the working copy (errors are the caller's). */
export function edit(fn: (c: PortfolioContent) => PortfolioContent) {
  const s = portfolio.get();
  if (!s.working) return;
  const working = fn(s.working);
  if (working === s.working) return;
  portfolio.set((st) => ({ ...st, working, dirty: isDirty(working), saveError: null }));
}

export function replaceWorking(content: PortfolioContent) {
  portfolio.set((st) => ({ ...st, working: content, dirty: isDirty(content), saveError: null }));
}

export function discard() {
  portfolio.set((st) => ({ ...st, working: st.saved, dirty: false, saveError: null }));
}

export function dismissConflict() {
  portfolio.set((st) => ({ ...st, conflict: null }));
}

/** Forgets everything (explicit log out). */
export function resetPortfolio() {
  savedJson = 'null';
  portfolio.set(initial);
}

export type SaveOutcome = { ok: true } | { ok: false; message: string; path?: string; conflict?: boolean };

function refuse(message: string, path?: string): SaveOutcome {
  portfolio.set((st) => ({ ...st, saving: false, saveError: message }));
  return { ok: false, message, path };
}

/**
 * Validates (shape, then every icon name against the loaded react-icons sets), then saves with
 * updatedAt = today.
 */
export async function save(): Promise<SaveOutcome> {
  const s = portfolio.get();
  if (!s.working) return { ok: false, message: 'Nothing to save.' };
  if (s.saving) return { ok: false, message: 'Already saving.' };
  let clean: PortfolioContent;
  try {
    clean = parsePortfolio({ ...s.working, updatedAt: today() });
  } catch (err) {
    if (err instanceof PortfolioError) return refuse(friendlyMessage(err), err.path);
    return refuse(errorText(err));
  }
  const sent = s.working;
  portfolio.set((st) => ({ ...st, saving: true, saveError: null }));
  try {
    await ensureSets(usedPrefixes(clean));
  } catch {
    return refuse('Couldn’t load the icon lists to check the icon names. Check your connection and try again.');
  }
  const unknown = findUnknownIcon(clean, (name) => !!iconFor(name));
  if (unknown) return refuse(friendlyMessage(unknown), unknown.path);
  try {
    const reply = await authedCall<{ revision: number; updatedAt: string }>({ action: 'portfolioSave', content: clean, baseRevision: s.revision });
    savedJson = JSON.stringify(clean);
    portfolio.set((st) => {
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
      portfolio.set((st) => ({ ...st, saving: false, conflict: Number.isFinite(current) ? current : st.revision + 1 }));
      return { ok: false, message: err.message, conflict: true };
    }
    if (err instanceof ApiError && err.code === 'invalid-content') {
      const parsed = typeof err.reply?.message === 'string' ? errorFromMessage(err.reply.message) : null;
      if (parsed) return refuse(`${err.message} ${friendlyMessage(parsed)}`, parsed.path);
    }
    if (err instanceof ApiError && err.code === 'too-large') return refuse('The portfolio data is too large to save (over 1,000,000 characters).');
    return refuse(errorText(err));
  }
}

export type Backup = { id: string; name: string; revision: number; savedAt: string };

export async function fetchHistory(): Promise<Backup[]> {
  const reply = await authedCall<{ backups: unknown }>({ action: 'portfolioHistory' });
  if (!Array.isArray(reply.backups)) return [];
  return reply.backups
    .filter((b): b is Record<string, unknown> => !!b && typeof b === 'object')
    .map((b) => ({
      id: String(b.id ?? ''),
      name: String(b.name ?? ''),
      revision: Number(b.revision) || 0,
      savedAt: String(b.savedAt ?? ''),
    }))
    .filter((b) => b.id);
}

/** Restores a backup, then reloads. A conflict sets `conflict` and resolves false. */
export async function restore(id: string): Promise<boolean> {
  try {
    await authedCall({ action: 'portfolioRestore', id, baseRevision: portfolio.get().revision });
  } catch (err) {
    if (err instanceof ApiError && err.code === 'conflict') {
      const current = Number(err.reply?.revision);
      portfolio.set((st) => ({ ...st, conflict: Number.isFinite(current) ? current : st.revision + 1 }));
      return false;
    }
    throw err;
  }
  await loadPortfolio(true);
  return true;
}
