import { describe, expect, it } from 'vitest';
import {
  base64ToBytes,
  bytesToBase64,
  checkResumeBytes,
  checkResumeFile,
  formatBytes,
  parseResumeInfo,
  readBytes,
  RESUME_MAX_BYTES,
  resumeUploadName,
  startsWithPdfHeader,
} from './resume';

const enc = (s: string) => new TextEncoder().encode(s);
/** Reference: one character at a time, no chunks. */
function refBase64(bytes: Uint8Array): string {
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}

describe('bytesToBase64', () => {
  it('matches the reference for small and empty inputs', () => {
    for (const s of ['', 'a', 'ab', 'abc', 'abcd', '%PDF-1.7\n%âãÏÓ']) {
      const bytes = enc(s);
      expect(bytesToBase64(bytes)).toBe(refBase64(bytes));
    }
  });

  it('encodes large inputs in chunks without padding in the middle and round-trips', () => {
    const bytes = new Uint8Array(3 * 1024 * 1024 + 7);
    for (let i = 0; i < bytes.length; i++) bytes[i] = (i * 31 + (i >> 8)) & 0xff;
    const b64 = bytesToBase64(bytes);
    expect(b64).toBe(refBase64(bytes));
    expect(b64.slice(0, -4)).not.toContain('=');
    expect(base64ToBytes(b64)).toEqual(bytes);
  });

  it('handles every byte value', () => {
    const bytes = Uint8Array.from({ length: 256 }, (_, i) => i);
    expect(base64ToBytes(bytesToBase64(bytes))).toEqual(bytes);
  });
});

describe('PDF checks', () => {
  it('recognises the %PDF- header', () => {
    expect(startsWithPdfHeader(enc('%PDF-1.4 rest'))).toBe(true);
    expect(startsWithPdfHeader(enc('%PDF'))).toBe(false);
    expect(startsWithPdfHeader(enc(' %PDF-1.4'))).toBe(false);
    expect(startsWithPdfHeader(enc('<html>'))).toBe(false);
  });

  it('checks the picked file by name/type and size before reading it', () => {
    expect(checkResumeFile({ name: 'cv.pdf', type: 'application/pdf', size: 1000 })).toBeNull();
    expect(checkResumeFile({ name: 'CV.PDF', type: '', size: 1000 })).toBeNull();
    expect(checkResumeFile({ name: 'download', type: 'application/pdf', size: 1000 })).toBeNull();
    expect(checkResumeFile({ name: 'notes.txt', type: 'text/plain', size: 10 })).toMatch(/isn’t a PDF/);
    expect(checkResumeFile({ name: 'cv.pdf', type: 'application/pdf', size: 0 })).toMatch(/empty/);
    expect(checkResumeFile({ name: 'cv.pdf', type: 'application/pdf', size: RESUME_MAX_BYTES })).toBeNull();
    expect(checkResumeFile({ name: 'cv.pdf', type: 'application/pdf', size: RESUME_MAX_BYTES + 1 })).toMatch(/limit is 5 MB/);
  });

  it('checks the bytes', () => {
    expect(checkResumeBytes(enc('%PDF-1.7\n'))).toBeNull();
    expect(checkResumeBytes(new Uint8Array(0))).toMatch(/empty/);
    expect(checkResumeBytes(enc('PK\u0003\u0004'))).toMatch(/%PDF-/);
    const big = new Uint8Array(RESUME_MAX_BYTES + 1);
    big.set(enc('%PDF-'));
    expect(checkResumeBytes(big)).toMatch(/limit is 5 MB/);
  });
});

describe('formatBytes', () => {
  it('uses bytes, KB and MB', () => {
    expect(formatBytes(0)).toBe('0 bytes');
    expect(formatBytes(1)).toBe('1 byte');
    expect(formatBytes(1023)).toBe('1023 bytes');
    expect(formatBytes(1024)).toBe('1 KB');
    expect(formatBytes(250_000)).toBe('244 KB');
    expect(formatBytes(1_258_291)).toBe('1.2 MB');
    expect(formatBytes(RESUME_MAX_BYTES)).toBe('5.0 MB');
    expect(formatBytes(12 * 1024 * 1024)).toBe('12 MB');
    expect(formatBytes(-1)).toBe('');
  });
});

describe('resumeUploadName', () => {
  it('drops folders and control characters, keeps .pdf within 120 characters', () => {
    expect(resumeUploadName('C:\\Users\\me\\Rahul CV.pdf')).toBe('Rahul CV.pdf');
    expect(resumeUploadName('a/b/cv\u0007.pdf')).toBe('cv.pdf');
    expect(resumeUploadName('   ')).toBe('resume.pdf');
    const long = `${'x'.repeat(200)}.pdf`;
    const out = resumeUploadName(long);
    expect(out).toHaveLength(120);
    expect(out.endsWith('.pdf')).toBe(true);
  });
});

describe('readBytes', () => {
  it('reads a Blob', async () => {
    expect(await readBytes(new Blob([enc('%PDF-1')]))).toEqual(enc('%PDF-1'));
  });
});

describe('parseResumeInfo', () => {
  it('accepts null and the protocol shape, refuses anything else', () => {
    expect(parseResumeInfo(null)).toBeNull();
    expect(parseResumeInfo({ name: 'cv.pdf', size: 5, updatedAt: '2026-12-11T10:00:00.000Z', data: 'x' })).toEqual({ name: 'cv.pdf', size: 5, updatedAt: '2026-12-11T10:00:00.000Z' });
    expect(() => parseResumeInfo({ name: 'cv.pdf' })).toThrow();
    expect(() => parseResumeInfo('cv.pdf')).toThrow();
  });
});
