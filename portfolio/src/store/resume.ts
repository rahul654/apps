/**
 * Whether a resume exists, shared by the navbar link and the Resume page. Lives outside React
 * (`useSyncExternalStore`). `startResumeInfo` runs once per page load: the saved info at once, then
 * `portfolioResumeInfo` in the background, which replaces it and is saved for next time.
 */
import { useSyncExternalStore } from 'react';
import { fetchResumeInfo, readCachedInfo, writeCachedInfo, type FetchOptions, type ResumeInfo } from '../lib/resume';

/** `loading`: nothing saved and no reply yet; `error`: nothing saved and the request failed. */
export type ResumeInfoState = { status: 'loading' } | { status: 'ready'; resume: ResumeInfo | null } | { status: 'error' };

let state: ResumeInfoState = { status: 'loading' };
let started = false;
const listeners = new Set<() => void>();

function emit() {
  for (const l of listeners) l();
}

export function getResumeInfo(): ResumeInfoState {
  return state;
}

function same(a: ResumeInfo | null, b: ResumeInfo | null): boolean {
  return a === b || (!!a && !!b && a.name === b.name && a.size === b.size && a.updatedAt === b.updatedAt);
}

/** Sets the known info (also from the Resume page when a download reveals a newer or removed file) and saves it. */
export function setResumeInfo(resume: ResumeInfo | null): void {
  writeCachedInfo(resume);
  if (state.status === 'ready' && same(state.resume, resume)) return;
  state = { status: 'ready', resume };
  emit();
}

export function startResumeInfo(options: FetchOptions = {}): void {
  if (started) return;
  started = true;
  const cached = readCachedInfo();
  if (cached !== undefined) {
    state = { status: 'ready', resume: cached };
    emit();
  }
  fetchResumeInfo(options).then(setResumeInfo, () => {
    if (state.status === 'loading') {
      state = { status: 'error' };
      emit();
    }
  });
}

/** Back to the state of a fresh page load (tests). */
export function resetResumeInfo(next: ResumeInfoState = { status: 'loading' }): void {
  started = false;
  state = next;
  emit();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useResumeInfo(): ResumeInfoState {
  return useSyncExternalStore(subscribe, getResumeInfo, getResumeInfo);
}
