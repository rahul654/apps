// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  base64ToBytes,
  fetchResume,
  fetchResumeInfo,
  forgetResume,
  getResume,
  INFO_CACHE_KEY,
  looksLikePdf,
  parseResumeInfo,
  peekResume,
  readCachedInfo,
  ResumeError,
  writeCachedInfo,
} from './resume';

const URL_ = 'https://script.example/exec';
const PDF_TEXT = '%PDF-1.4\n%fake\n';
const PDF_B64 = btoa(PDF_TEXT);
const info = { name: 'Rahul Gupta.pdf', size: PDF_TEXT.length, updatedAt: '2026-12-11T10:00:00.000Z' };

function reply(body: unknown, status = 200): typeof fetch {
  return vi.fn(async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;
}

async function kindOf(p: Promise<unknown>): Promise<string> {
  try {
    await p;
  } catch (e) {
    return e instanceof ResumeError ? e.kind : `other:${String(e)}`;
  }
  return 'resolved';
}

beforeEach(() => {
  localStorage.clear();
  forgetResume();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('parseResumeInfo', () => {
  it('accepts null and a full object, drops extra keys', () => {
    expect(parseResumeInfo(null)).toBeNull();
    expect(parseResumeInfo({ ...info, data: 'x', extra: 1 })).toEqual(info);
  });

  it('rejects bad shapes', () => {
    for (const bad of [undefined, 'x', [], { ...info, name: '' }, { ...info, size: -1 }, { ...info, size: 1.5 }, { ...info, updatedAt: 3 }]) {
      expect(() => parseResumeInfo(bad)).toThrow(ResumeError);
    }
  });
});

describe('base64ToBytes', () => {
  it('decodes standard, URL-safe and wrapped base64', () => {
    expect([...base64ToBytes('AAEC/w==')]).toEqual([0, 1, 2, 255]);
    expect([...base64ToBytes('AAEC_w==')]).toEqual([0, 1, 2, 255]);
    expect([...base64ToBytes('AA\nEC /w==')]).toEqual([0, 1, 2, 255]);
    expect(base64ToBytes('')).toHaveLength(0);
    expect(new TextDecoder().decode(base64ToBytes(PDF_B64))).toBe(PDF_TEXT);
  });

  it('rejects text that is not base64', () => {
    expect(() => base64ToBytes('not base64!')).toThrow(ResumeError);
    expect(() => base64ToBytes('A')).toThrow(ResumeError);
  });
});

it('looksLikePdf checks the %PDF- header', () => {
  expect(looksLikePdf(new TextEncoder().encode(PDF_TEXT))).toBe(true);
  expect(looksLikePdf(new TextEncoder().encode('<html>'))).toBe(false);
  expect(looksLikePdf(new Uint8Array())).toBe(false);
});

describe('fetchResumeInfo', () => {
  it('posts the action and returns the info or null', async () => {
    const f = reply({ ok: true, resume: info });
    expect(await fetchResumeInfo({ url: URL_, fetchImpl: f })).toEqual(info);
    const [url, init] = (f as unknown as { mock: { calls: [string, RequestInit][] } }).mock.calls[0];
    expect(url).toBe(URL_);
    expect(JSON.parse(init.body as string)).toEqual({ action: 'portfolioResumeInfo' });
    expect(await fetchResumeInfo({ url: URL_, fetchImpl: reply({ ok: true, resume: null }) })).toBeNull();
  });

  it('throws network errors for failed requests and reply errors for bad answers', async () => {
    const down = vi.fn(async () => {
      throw new TypeError('Failed to fetch');
    }) as unknown as typeof fetch;
    expect(await kindOf(fetchResumeInfo({ url: URL_, fetchImpl: down }))).toBe('network');
    expect(await kindOf(fetchResumeInfo({ url: URL_, fetchImpl: reply({}, 500) }))).toBe('network');
    expect(await kindOf(fetchResumeInfo({ url: '', fetchImpl: reply({ ok: true, resume: null }) }))).toBe('network');
    expect(await kindOf(fetchResumeInfo({ url: URL_, fetchImpl: reply({ ok: false, error: 'busy' }) }))).toBe('reply');
    expect(await kindOf(fetchResumeInfo({ url: URL_, fetchImpl: reply({ ok: true, resume: { name: 'x' } }) }))).toBe('reply');
    const notJson = vi.fn(async () => new Response('<html>', { status: 200 })) as unknown as typeof fetch;
    expect(await kindOf(fetchResumeInfo({ url: URL_, fetchImpl: notJson }))).toBe('reply');
  });

  it('gives up after the timeout', async () => {
    const hang = vi.fn(
      (_url: string, init: RequestInit) =>
        new Promise<Response>((_resolve, reject) => init.signal!.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')))),
    ) as unknown as typeof fetch;
    expect(await kindOf(fetchResumeInfo({ url: URL_, fetchImpl: hang, timeoutMs: 20 }))).toBe('network');
  });
});

describe('fetchResume', () => {
  it('returns the decoded PDF or null', async () => {
    const file = await fetchResume({ url: URL_, fetchImpl: reply({ ok: true, resume: { ...info, data: PDF_B64 } }) });
    expect(file).toMatchObject(info);
    expect(new TextDecoder().decode(file!.data)).toBe(PDF_TEXT);
    expect(await fetchResume({ url: URL_, fetchImpl: reply({ ok: true, resume: null }) })).toBeNull();
  });

  it('rejects missing data, bad base64 and files that are not PDFs', async () => {
    expect(await kindOf(fetchResume({ url: URL_, fetchImpl: reply({ ok: true, resume: info }) }))).toBe('reply');
    expect(await kindOf(fetchResume({ url: URL_, fetchImpl: reply({ ok: true, resume: { ...info, data: '***' } }) }))).toBe('reply');
    expect(await kindOf(fetchResume({ url: URL_, fetchImpl: reply({ ok: true, resume: { ...info, data: btoa('<html>') } }) }))).toBe('pdf');
  });
});

describe('getResume', () => {
  it('keeps the file in memory for the same version and asks again for a new one', async () => {
    const f = reply({ ok: true, resume: { ...info, data: PDF_B64 } });
    const first = await getResume(info.updatedAt, { url: URL_, fetchImpl: f });
    expect(await getResume(info.updatedAt, { url: URL_, fetchImpl: f })).toBe(first);
    expect(await getResume(undefined, { url: URL_, fetchImpl: f })).toBe(first);
    expect(peekResume(info.updatedAt)).toBe(first);
    expect(peekResume('2027-01-01')).toBeNull();
    expect(f).toHaveBeenCalledTimes(1);
    await getResume('2027-01-01', { url: URL_, fetchImpl: f });
    expect(f).toHaveBeenCalledTimes(2);
    forgetResume();
    expect(peekResume()).toBeNull();
  });
});

describe('info cache', () => {
  it('round-trips the info and null; unknown or broken copies read as undefined', () => {
    expect(readCachedInfo()).toBeUndefined();
    writeCachedInfo(info);
    expect(readCachedInfo()).toEqual(info);
    writeCachedInfo(null);
    expect(readCachedInfo()).toBeNull();
    localStorage.setItem(INFO_CACHE_KEY, '{"v":1,"resume":{"name":""}}');
    expect(readCachedInfo()).toBeUndefined();
    expect(localStorage.getItem(INFO_CACHE_KEY)).toBeNull();
    localStorage.setItem(INFO_CACHE_KEY, 'not json');
    expect(readCachedInfo()).toBeUndefined();
  });
});
