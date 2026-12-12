// The portfolio resume PDF (PROTOCOL.md "Portfolio resume"). Unlike the content, it isn't part of the
// working copy: an upload or delete goes live at once. Reads are public; writes need the login, and an
// expired/changed/invalid login ends it like every other call (authedCall).
import { ApiError, callScript, errorText } from '../lib/api';
import { SCRIPT_URL } from '../lib/env';
import { parseResumeInfo, type ResumeInfo } from '../lib/resume';
import { authedCall } from './auth';

const UPLOAD_TIMEOUT_MS = 180_000;

export async function fetchResumeInfo(): Promise<ResumeInfo | null> {
  const reply = await callScript<{ resume?: unknown }>({ action: 'portfolioResumeInfo' }, { url: SCRIPT_URL });
  return parseResumeInfo(reply.resume);
}

/** The PDF itself (base64), or null when there's none. */
export async function fetchResume(): Promise<(ResumeInfo & { data: string }) | null> {
  const reply = await callScript<{ resume?: { data?: unknown } | null }>({ action: 'portfolioResume' }, { url: SCRIPT_URL, timeoutMs: 120_000 });
  const info = parseResumeInfo(reply.resume);
  if (!info) return null;
  const data = reply.resume?.data;
  if (typeof data !== 'string') throw new Error('The admin service sent the resume without its file.');
  return { ...info, data };
}

export async function uploadResume(name: string, data: string): Promise<ResumeInfo> {
  const reply = await authedCall<{ resume?: unknown }>({ action: 'portfolioResumeUpload', name, data }, UPLOAD_TIMEOUT_MS);
  const info = parseResumeInfo(reply.resume);
  if (!info) throw new Error('The admin service didn’t confirm the upload.');
  return info;
}

export async function deleteResume(): Promise<void> {
  await authedCall({ action: 'portfolioResumeDelete' });
}

/** One line for the card: the resume's own wording for invalid-file and too-large. */
export function resumeErrorText(err: unknown): string {
  if (err instanceof ApiError) {
    const detail = err.reply && typeof err.reply.message === 'string' ? err.reply.message : '';
    if (err.code === 'invalid-file') return detail ? `The script refused the file: ${detail}` : 'The script refused the file: it isn’t a PDF.';
    if (err.code === 'too-large') return 'The PDF is over the 5 MB limit.';
  }
  return errorText(err);
}
