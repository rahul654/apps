/** Progress numbers for a running job, shared by the progress card and the Transcribe button. */
import type { JobState } from '../store/job';
import { modelById } from './models';

/** Share of the overall bar given to loading the model; the rest is the transcription windows. */
export const LOAD_SHARE = 0.15;

type ProgressInput = Pick<JobState, 'status' | 'phase' | 'files' | 'backend' | 'prefs' | 'windowsDone' | 'windowsTotal'>;

/** Bytes of the model downloaded so far and the expected total. */
export function downloadProgress(job: Pick<JobState, 'files' | 'backend' | 'prefs'>): { loaded: number; total: number } {
  const model = modelById(job.prefs?.model ?? '');
  // Compressed JSON files arrive without a length, and files start one after another, so the
  // catalogue size is the floor for the total (the bar would otherwise jump backwards).
  const expected = model && job.backend ? model.mb[job.backend] * 1e6 : 0;
  const loaded = job.files.reduce((s, f) => s + Math.min(f.loaded, f.total), 0);
  const total = Math.max(expected, job.files.reduce((s, f) => s + f.total, 0));
  return { loaded, total };
}

/** The whole run as 0..1 (loading, then transcription), or null while there's nothing to measure. */
export function overallProgress(job: ProgressInput): number | null {
  if (job.status !== 'running') return null;
  if (job.phase === 'loading') {
    const { loaded, total } = downloadProgress(job);
    return total ? LOAD_SHARE * Math.min(1, loaded / total) : null;
  }
  if (job.phase === 'detecting') return LOAD_SHARE;
  if (job.phase === 'transcribing') return job.windowsTotal ? LOAD_SHARE + (1 - LOAD_SHARE) * Math.min(1, job.windowsDone / job.windowsTotal) : LOAD_SHARE;
  return null;
}
