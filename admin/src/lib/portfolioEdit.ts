/**
 * Pure editing steps for the portfolio working copy. Each returns new objects (nothing is mutated);
 * steps that can't be done throw EditError with a message for the page.
 */
import { EditError } from './edit';
import {
  MAX_EXPERIENCE,
  MAX_HIGHLIGHTS,
  MAX_ITEMS,
  MAX_POINTS,
  SKILL_ICON,
  SOCIAL_ICON,
  type ExperienceItem,
  type Highlight,
  type PortfolioContent,
  type Project,
  type SocialLink,
} from './portfolio';

export { EditError };

/** A key or index path into the document, e.g. ['projects', 2, 'title']. */
export type Path = readonly (string | number)[];

/** ['projects', 2, 'title'] → "content.projects[2].title" (the validator's path style). */
export function pathString(path: Path): string {
  return path.reduce<string>((out, k) => (typeof k === 'number' ? `${out}[${k}]` : `${out}.${k}`), 'content');
}

/** Sets the value at `path`, copying every object/array on the way. Returns `c` itself when nothing changes. */
export function setAt<T>(c: T, path: Path, value: unknown): T {
  if (path.length === 0) return value as T;
  const [head, ...rest] = path;
  if (Array.isArray(c)) {
    if (typeof head !== 'number' || head < 0 || head >= c.length) throw new EditError('That item doesn’t exist any more.');
    const next = setAt(c[head], rest, value);
    if (next === c[head]) return c;
    const out = c.slice();
    out[head] = next;
    return out as T;
  }
  if (typeof c !== 'object' || c === null || typeof head !== 'string') throw new EditError('That item doesn’t exist any more.');
  const o = c as Record<string, unknown>;
  const next = setAt(o[head], rest, value);
  if (next === o[head]) return c;
  return { ...o, [head]: next } as T;
}

/** Reads the value at `path` (undefined when it isn't there). */
export function getAt(c: unknown, path: Path): unknown {
  let v = c;
  for (const k of path) {
    if (v === null || typeof v !== 'object') return undefined;
    v = (v as Record<string | number, unknown>)[k];
  }
  return v;
}

function listAt<T>(c: PortfolioContent, path: Path): T[] {
  const v = getAt(c, path);
  if (!Array.isArray(v)) throw new EditError('That list doesn’t exist.');
  return v as T[];
}

/** Moves item `from` by `delta` places; out-of-range moves leave the list as it is. */
export function moveIn<T>(list: readonly T[], from: number, delta: number): T[] {
  const to = from + delta;
  if (from < 0 || from >= list.length || to < 0 || to >= list.length) return list.slice();
  const out = list.slice();
  const [item] = out.splice(from, 1);
  out.splice(to, 0, item);
  return out;
}

/** Adds `item` at the end (or at `at`); refuses when the list already has `max` items, with `full` as the message. */
export function addItem<T>(
  c: PortfolioContent,
  path: Path,
  item: T,
  { max = MAX_ITEMS, full = `A list can have at most ${MAX_ITEMS} items.`, at }: { max?: number; full?: string; at?: number } = {},
): PortfolioContent {
  const list = listAt<T>(c, path);
  if (list.length >= max) throw new EditError(full);
  const index = at === undefined ? list.length : Math.max(0, Math.min(at, list.length));
  return setAt(c, path, [...list.slice(0, index), item, ...list.slice(index)]);
}

export function removeItem(c: PortfolioContent, path: Path, index: number): PortfolioContent {
  const list = listAt(c, path);
  if (index < 0 || index >= list.length) throw new EditError('That item doesn’t exist any more.');
  return setAt(c, path, list.filter((_, i) => i !== index));
}

export function moveItem(c: PortfolioContent, path: Path, index: number, delta: number): PortfolioContent {
  return setAt(c, path, moveIn(listAt(c, path), index, delta));
}

/** Adds an icon to a skills/tools list; refuses names that don't fit the list or are already in it. */
export function addIcon(c: PortfolioContent, key: 'skillsetIconName' | 'toolsSkillsetIconName', name: string): PortfolioContent {
  if (!SKILL_ICON.test(name)) throw new EditError(`${name} isn’t from the di, si or tb sets.`);
  if (c[key].includes(name)) throw new EditError(`${name} is already in the list.`);
  return addItem(c, [key], name);
}

export function newSocial(icon: string): SocialLink {
  if (!SOCIAL_ICON.test(icon)) throw new EditError(`${icon} isn’t from the ai or fa sets.`);
  return { socialLink: '', socialIconType: icon };
}

export function newProject(): Project {
  return { title: 'New project', description: '', githubLink: '', demoLink: '', image: '' };
}

const HIGHLIGHTS: Path = ['highlights'];
const EXPERIENCE: Path = ['experience'];
const pointsOf = (job: number): Path => ['experience', job, 'points'];

export function newHighlight(): Highlight {
  return { value: '', label: '' };
}

export function newExperience(): ExperienceItem {
  return { role: '', company: '', period: '', location: '', summary: '', points: [] };
}

export function addHighlight(c: PortfolioContent): PortfolioContent {
  return addItem(c, HIGHLIGHTS, newHighlight(), { max: MAX_HIGHLIGHTS, full: `There can be at most ${MAX_HIGHLIGHTS} highlights.` });
}

export function removeHighlight(c: PortfolioContent, index: number): PortfolioContent {
  return removeItem(c, HIGHLIGHTS, index);
}

export function moveHighlight(c: PortfolioContent, index: number, delta: number): PortfolioContent {
  return moveItem(c, HIGHLIGHTS, index, delta);
}

/** Adds an empty job at the top: the list is newest first. */
export function addExperience(c: PortfolioContent): PortfolioContent {
  return addItem(c, EXPERIENCE, newExperience(), { max: MAX_EXPERIENCE, full: `There can be at most ${MAX_EXPERIENCE} jobs.`, at: 0 });
}

export function removeExperience(c: PortfolioContent, index: number): PortfolioContent {
  return removeItem(c, EXPERIENCE, index);
}

export function moveExperience(c: PortfolioContent, index: number, delta: number): PortfolioContent {
  return moveItem(c, EXPERIENCE, index, delta);
}

export function addPoint(c: PortfolioContent, job: number, text = ''): PortfolioContent {
  return addItem(c, pointsOf(job), text, { max: MAX_POINTS, full: `A job can have at most ${MAX_POINTS} points.` });
}

export function removePoint(c: PortfolioContent, job: number, index: number): PortfolioContent {
  return removeItem(c, pointsOf(job), index);
}

export function movePoint(c: PortfolioContent, job: number, index: number, delta: number): PortfolioContent {
  return moveItem(c, pointsOf(job), index, delta);
}
