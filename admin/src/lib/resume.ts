/** The portfolio resume (PROTOCOL.md "Portfolio resume"): PDF checks, base64 and sizes. Pure, so it's tested in Node. */

export const RESUME_MAX_BYTES = 5 * 1024 * 1024;
export const RESUME_NAME_MAX = 120;
/** `%PDF-` */
const PDF_MAGIC = [0x25, 0x50, 0x44, 0x46, 0x2d];
/** Bytes per String.fromCharCode call: well under every engine's argument limit. */
const CHUNK = 0x8000;

export type ResumeInfo = { name: string; size: number; updatedAt: string };

/** "820 bytes", "14 KB", "1.2 MB" (1024-based, like the 5 MB limit). */
export function formatBytes(n: number): string {
  if (!Number.isFinite(n) || n < 0) return '';
  if (n < 1024) return `${n} ${n === 1 ? 'byte' : 'bytes'}`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  const mb = n / (1024 * 1024);
  return `${mb < 10 ? mb.toFixed(1) : Math.round(mb)} MB`;
}

/** Base64 of any number of bytes, encoded in chunks so large files don't overflow the call stack. */
export function bytesToBase64(bytes: Uint8Array): string {
  const parts: string[] = [];
  // Chunks of a multiple of 3 bytes encode to base64 without padding in the middle.
  const step = CHUNK - (CHUNK % 3);
  for (let i = 0; i < bytes.length; i += step) {
    parts.push(btoa(String.fromCharCode.apply(null, bytes.subarray(i, i + step) as unknown as number[])));
  }
  return parts.join('');
}

export function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function startsWithPdfHeader(bytes: Uint8Array): boolean {
  return bytes.length >= PDF_MAGIC.length && PDF_MAGIC.every((b, i) => bytes[i] === b);
}

/** A problem with the file as picked (name, type, size), before reading it; null when it may be a PDF. */
export function checkResumeFile(file: { name: string; type: string; size: number }): string | null {
  const pdfName = /\.pdf$/i.test(file.name);
  const pdfType = file.type === 'application/pdf';
  if (!pdfName && !pdfType) return `${file.name || 'That file'} isn’t a PDF. Pick a .pdf file.`;
  if (file.size === 0) return 'That file is empty.';
  if (file.size > RESUME_MAX_BYTES) return `That PDF is ${formatBytes(file.size)}; the limit is 5 MB.`;
  return null;
}

/** A problem with the file's bytes; null when they look like a PDF. */
export function checkResumeBytes(bytes: Uint8Array): string | null {
  if (bytes.length === 0) return 'That file is empty.';
  if (bytes.length > RESUME_MAX_BYTES) return `That PDF is ${formatBytes(bytes.length)}; the limit is 5 MB.`;
  if (!startsWithPdfHeader(bytes)) return 'That file isn’t a real PDF (it doesn’t start with %PDF-).';
  return null;
}

/** The name sent with the upload: no folders, at most 120 characters, keeping the .pdf ending. */
export function resumeUploadName(name: string): string {
  const base = (name.split(/[\\/]/).pop() ?? '').replace(/[\u0000-\u001f\u007f]/g, '').trim() || 'resume.pdf';
  if (base.length <= RESUME_NAME_MAX) return base;
  const ext = /\.pdf$/i.exec(base)?.[0] ?? '';
  return base.slice(0, RESUME_NAME_MAX - ext.length).trimEnd() + ext;
}

/** The file's bytes: Blob.arrayBuffer where it exists, FileReader otherwise. */
export function readBytes(file: Blob): Promise<Uint8Array> {
  if (typeof file.arrayBuffer === 'function') return file.arrayBuffer().then((b) => new Uint8Array(b));
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer));
    reader.onerror = () => reject(reader.error ?? new Error('Couldn’t read the file.'));
    reader.readAsArrayBuffer(file);
  });
}

/** The reply's resume, or null; throws on a reply that doesn't match the protocol. */
export function parseResumeInfo(value: unknown): ResumeInfo | null {
  if (value === null || value === undefined) return null;
  const v = value as Partial<ResumeInfo>;
  if (typeof v !== 'object' || typeof v.name !== 'string' || typeof v.size !== 'number' || typeof v.updatedAt !== 'string') {
    throw new Error('The admin service sent resume details this page doesn’t understand.');
  }
  return { name: v.name, size: v.size, updatedAt: v.updatedAt };
}
