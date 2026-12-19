/** Paths, names, sizes and times for the My Devices file browser. Paths are the device's native strings. */

export type Crumb = { label: string; path: string };

/** The device's path separator: from its info, else guessed from its os. */
export function sepFor(os: string, infoSep?: string | null): '\\' | '/' {
  if (infoSep === '\\' || infoSep === '/') return infoSep;
  return os === 'windows' ? '\\' : '/';
}

/** `dir` + `name` with one separator between them. */
export function joinPath(dir: string, name: string, sep: string): string {
  return dir.endsWith(sep) ? dir + name : dir + sep + name;
}

/** The last part of a path ("C:\" for a drive root, "/" for the root). */
export function baseName(path: string, sep: string): string {
  const trimmed = path.length > 1 && path.endsWith(sep) && !/^[A-Za-z]:\\$/.test(path) ? path.slice(0, -1) : path;
  const i = trimmed.lastIndexOf(sep);
  if (i < 0 || trimmed === sep || /^[A-Za-z]:\\?$/.test(trimmed)) return trimmed;
  return trimmed.slice(i + 1);
}

/**
 * Breadcrumbs from the root to `path`: Windows "C:\Users\x" → "C:\", "Users", "x" (paths "C:\",
 * "C:\Users", "C:\Users\x"); POSIX "/home/x" → "/", "home", "x".
 */
export function crumbs(path: string, sep: string): Crumb[] {
  if (!path) return [];
  if (sep === '\\') {
    const m = /^([A-Za-z]:)(\\.*)?$/.exec(path);
    if (!m) return [{ label: path, path }];
    const drive = `${m[1]}\\`;
    const out: Crumb[] = [{ label: drive, path: drive }];
    let cur = drive;
    for (const part of (m[2] ?? '').split('\\').filter(Boolean)) {
      cur = joinPath(cur, part, '\\');
      out.push({ label: part, path: cur });
    }
    return out;
  }
  if (!path.startsWith('/')) return [{ label: path, path }];
  const out: Crumb[] = [{ label: '/', path: '/' }];
  let cur = '/';
  for (const part of path.split('/').filter(Boolean)) {
    cur = joinPath(cur, part, '/');
    out.push({ label: part, path: cur });
  }
  return out;
}

/** Why a new file/folder name can't be used, or null when it's fine (the agent checks again). */
export function nameProblem(name: string): string | null {
  const n = name.trim();
  if (!n) return 'Type a name.';
  if (n === '.' || n === '..' || n.includes('..')) return 'The name can’t contain "..".';
  if (/[\\/]/.test(n)) return 'The name can’t contain / or \\.';
  if (/[\u0000-\u001f<>:"|?*]/.test(n)) return 'The name can’t contain < > : " | ? * or control characters.';
  if (n.length > 255) return 'The name is too long (255 characters at most).';
  return null;
}

export function formatBytes(n: number): string {
  if (!Number.isFinite(n) || n < 0) return '';
  if (n < 1024) return `${n} B`;
  const units = ['KB', 'MB', 'GB', 'TB'];
  let v = n / 1024;
  let u = 0;
  while (v >= 1024 && u < units.length - 1) {
    v /= 1024;
    u++;
  }
  return `${v >= 100 ? Math.round(v) : v.toFixed(1)} ${units[u]}`;
}

/** A time value (ms epoch or ISO text) as ms, or null. */
export function toMs(v: unknown): number | null {
  if (typeof v === 'number' && Number.isFinite(v) && v > 0) return v;
  if (typeof v === 'string' && v) {
    const t = Date.parse(v);
    return Number.isNaN(t) ? null : t;
  }
  return null;
}

/** "just now", "5 min ago", "3 h ago", "2 days ago", else a date. */
export function formatAgo(v: unknown, now = Date.now()): string {
  const t = toMs(v);
  if (t === null) return 'never';
  const s = Math.max(0, Math.round((now - t) / 1000));
  if (s < 60) return 'just now';
  const min = Math.round(s / 60);
  if (min < 60) return `${min} min ago`;
  const h = Math.round(min / 60);
  if (h < 48) return `${h} h ago`;
  const d = Math.round(h / 24);
  if (d < 14) return `${d} days ago`;
  return formatDate(t);
}

export function formatDate(v: unknown): string {
  const t = toMs(v);
  if (t === null) return '';
  return new Date(t).toLocaleString(undefined, { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}

export function osLabel(os: string): string {
  return os === 'windows' ? 'Windows' : os === 'mac' ? 'macOS' : os === 'linux' ? 'Linux' : os === 'android' ? 'Android' : os || 'Unknown OS';
}
