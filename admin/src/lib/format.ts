/** Times as m:ss (h:mm:ss past an hour), dates, and guessing a song's name/artist from its YouTube title. */

export function formatTime(seconds: number): string {
  const t = Math.max(0, Math.floor(seconds));
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const s = String(t % 60).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
}

/** "1:23", "1:02:03" or plain seconds "83" → whole seconds; null when it isn't one of those. */
export function parseTime(text: string): number | null {
  const s = text.trim();
  if (/^\d+$/.test(s)) return Number(s);
  const m = /^(?:(\d+):)?(\d+):(\d{1,2})$/.exec(s);
  if (!m) return null;
  const [, h, min, sec] = m;
  if (Number(sec) > 59) return null;
  if (h !== undefined && Number(min) > 59) return null;
  return Number(h ?? 0) * 3600 + Number(min) * 60 + Number(sec);
}

/** Today on this device as YYYY-MM-DD. */
export function today(now = new Date()): string {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(undefined, { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}

const NOISE = /\b(official|video|audio|lyrics?|lyrical|full|song|songs|hd|4k|1080p|music|visuali[sz]er|mv|remaster(?:ed)?|explicit)\b/i;

function clean(s: string): string {
  return s.replace(/\s+/g, ' ').replace(/^[\s\-–—:|,.]+|[\s\-–—:|,.]+$/g, '').trim();
}

/**
 * A first guess at name and artist from a YouTube title ("Artist - Song (Official Video)",
 * "Full Video: Song | Film | Singer"). The channel name is the artist fallback. Always editable.
 */
export function guessNameArtist(title: string, channel = ''): { name: string; artist: string } {
  let t = title;
  t = t.replace(/\(([^)]*)\)|\[([^\]]*)\]|【[^】]*】/g, (whole, a?: string, b?: string) => (NOISE.test(a ?? b ?? whole) ? ' ' : whole));
  t = t.replace(/^\s*[^:|]{0,30}\b(?:video|lyrical|lyrics|audio)\b[^:|]{0,10}:\s*/i, '');
  t = t.replace(/#\S+/g, ' ');
  const pipes = t.split(/\s[|│]\s|\s\/\/\s/).map(clean).filter(Boolean);
  let main = pipes[0] ?? '';
  let artist = '';
  const dash = main.split(/\s[-–—]\s/).map(clean).filter(Boolean);
  if (dash.length >= 2) {
    artist = dash[0];
    main = dash.slice(1).join(' - ');
  } else if (pipes.length >= 2) {
    artist = pipes[pipes.length >= 3 ? 2 : 1];
  }
  const channelName = clean(channel.replace(/\s*-\s*Topic$/i, '').replace(/VEVO$/i, ''));
  const name = clean(main) || clean(title) || 'Untitled';
  return { name, artist: artist || channelName };
}
