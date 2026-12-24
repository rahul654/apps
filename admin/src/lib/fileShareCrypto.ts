// End-to-end encryption for My Devices file transfers. The agent on the other laptop and this page
// must agree byte for byte (file-share-drive SPEC "Encryption"):
// - key: 32 random bytes per transfer, made by the hub, sent as base64url;
// - plaintext cut into segments of SEGMENT bytes (4 MiB − 28); the last may be shorter; an empty
//   file is one empty segment;
// - segment i → IV(12) || ciphertext || tag(16), AES-256-GCM, IV = 00 00 00 00 || uint64 BE(i), no AAD.
// So every encrypted segment is exactly 4 MiB except the last, which is also one Drive chunk
// (a multiple of 256 KiB) on upload and one `down` range on download. Google only sees ciphertext.

export const SEGMENT = 4_194_276;
export const IV_BYTES = 12;
export const TAG_BYTES = 16;
export const OVERHEAD = IV_BYTES + TAG_BYTES; // 28
/** One encrypted segment: 4 MiB. */
export const ENC_SEGMENT = SEGMENT + OVERHEAD;

export class CryptoFormatError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CryptoFormatError';
  }
}

/** Number of segments for a file of `size` bytes (an empty file is one empty segment). */
export function segmentCount(size: number): number {
  return Math.max(1, Math.ceil(size / SEGMENT));
}

/** Encrypted size of a `size`-byte file: size + 28 × segments. */
export function encryptedSize(size: number): number {
  return size + OVERHEAD * segmentCount(size);
}

/** The plaintext size behind `encSize` encrypted bytes; throws when no file can have that size. */
export function plainSize(encSize: number): number {
  if (!Number.isSafeInteger(encSize) || encSize < OVERHEAD) throw new CryptoFormatError('Encrypted size is too small.');
  const n = Math.ceil(encSize / ENC_SEGMENT);
  const size = encSize - OVERHEAD * n;
  if (encryptedSize(size) !== encSize) throw new CryptoFormatError('Encrypted size does not match the segment layout.');
  return size;
}

/** IV of segment `index`: four zero bytes, then the index as a big-endian uint64. */
export function segmentIv(index: number): Uint8Array<ArrayBuffer> {
  if (!Number.isSafeInteger(index) || index < 0) throw new RangeError('Bad segment index');
  const iv = new Uint8Array(IV_BYTES);
  new DataView(iv.buffer).setBigUint64(4, BigInt(index), false);
  return iv;
}

// ------------------------------------------------------------------------------- base64 / base64url

const CHUNK = 0x8000;

/** Standard base64 (with padding) of bytes; chunked so 4 MiB doesn't overflow the call stack. */
export function bytesToBase64(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i += CHUNK) bin += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  return btoa(bin);
}

/** Bytes of base64 or base64url text (padding optional, whitespace ignored). */
export function base64ToBytes(text: string): Uint8Array<ArrayBuffer> {
  let s = text.replace(/\s+/g, '').replace(/-/g, '+').replace(/_/g, '/');
  if (/[^A-Za-z0-9+/=]/.test(s)) throw new CryptoFormatError('Not base64.');
  s = s.replace(/=+$/, '');
  if (s.length % 4 === 1) throw new CryptoFormatError('Not base64.');
  s += '='.repeat((4 - (s.length % 4)) % 4);
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function bytesToBase64Url(bytes: Uint8Array): string {
  return bytesToBase64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

// ------------------------------------------------------------------------------- AES-256-GCM

/** The transfer key (base64url, 32 bytes) as a WebCrypto AES-GCM key. */
export async function importTransferKey(keyB64url: string): Promise<CryptoKey> {
  const raw = base64ToBytes(keyB64url);
  if (raw.length !== 32) throw new CryptoFormatError('The transfer key must be 32 bytes.');
  return crypto.subtle.importKey('raw', raw, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
}

/** Encrypts segment `index` → IV || ciphertext || tag. */
export async function encryptSegment(key: CryptoKey, index: number, plain: Uint8Array<ArrayBuffer>): Promise<Uint8Array<ArrayBuffer>> {
  if (plain.length > SEGMENT) throw new CryptoFormatError('Segment too large.');
  const iv = segmentIv(index);
  const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, tagLength: 128 }, key, plain));
  const out = new Uint8Array(IV_BYTES + sealed.length);
  out.set(iv, 0);
  out.set(sealed, IV_BYTES);
  return out;
}

/** Decrypts segment `index`; refuses a segment whose IV isn't that index's (reordered or wrong data). */
export async function decryptSegment(key: CryptoKey, index: number, enc: Uint8Array<ArrayBuffer>): Promise<Uint8Array<ArrayBuffer>> {
  if (enc.length < OVERHEAD || enc.length > ENC_SEGMENT) throw new CryptoFormatError('Encrypted segment has the wrong size.');
  const iv = segmentIv(index);
  for (let i = 0; i < IV_BYTES; i++) if (enc[i] !== iv[i]) throw new CryptoFormatError(`Segment ${index} is out of order.`);
  try {
    return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv, tagLength: 128 }, key, enc.subarray(IV_BYTES)));
  } catch {
    throw new CryptoFormatError(`Segment ${index} failed its integrity check (wrong key or damaged data).`);
  }
}
