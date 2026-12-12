/**
 * The portfolio content validator (rules in admin/apps-script/PROTOCOL.md "Portfolio content format" and
 * "Portfolio format additions"). Pure: no browser APIs and no build-time env, so the build's SEO snapshot
 * (scripts/prerender.ts) checks live content with exactly the same rules as the page.
 */
import type { Content, ExperienceItem, Highlight, Project, SocialLink } from '../types';

export class ContentError extends Error {
  readonly path: string;
  constructor(path: string, problem: string) {
    super(`Portfolio data is invalid at ${path}: ${problem}`);
    this.name = 'ContentError';
    this.path = path;
  }
}

export const MAX_ITEMS = 50;
export const MAX_CHARS = 1_000_000;
export const MAX_HIGHLIGHTS = 6;
export const MAX_HIGHLIGHT_VALUE = 16;
export const MAX_HIGHLIGHT_LABEL = 80;
export const MAX_EXPERIENCE = 20;
export const MAX_POINTS = 12;
export const SKILL_ICON = /^(Di|Si|Tb)[A-Za-z0-9]+$/;
export const SOCIAL_ICON = /^(Ai|Fa)[A-Za-z0-9]+$/;
export const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const LINK = /^https?:\/\//;

/** The keys added after the first format; a document without them gets these values. */
const OPTIONAL_DEFAULTS = { headline: '', highlights: [], experience: [], email: '' } as const;

type Obj = Record<string, unknown>;

interface StrOptions {
  nonEmpty?: boolean;
  url?: boolean;
  email?: boolean;
  max?: number;
}

function fail(path: string, problem: string): never {
  throw new ContentError(path, problem);
}

function describe(v: unknown): string {
  if (v === undefined) return 'nothing (missing)';
  if (v === null) return 'null';
  if (Array.isArray(v)) return 'an array';
  if (typeof v === 'string') return `"${v.length > 40 ? `${v.slice(0, 40)}…` : v}"`;
  return typeof v === 'object' ? 'an object' : String(v);
}

function obj(v: unknown, path: string): Obj {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) fail(path, `expected an object, got ${describe(v)}`);
  return v as Obj;
}

function str(o: Obj, key: string, path: string, opts: StrOptions = {}): string {
  const v = o[key];
  const p = `${path}.${key}`;
  if (typeof v !== 'string') fail(p, `expected a string, got ${describe(v)}`);
  if (opts.nonEmpty && v.trim() === '') fail(p, 'must not be empty');
  if (opts.url && v !== '' && !LINK.test(v)) fail(p, 'must be empty or start with http:// or https://');
  if (opts.email && v !== '' && !EMAIL.test(v)) fail(p, 'must be empty or an e-mail address like name@example.com');
  if (opts.max !== undefined && v.length > opts.max) fail(p, `is too long (${v.length} characters, at most ${opts.max})`);
  return v;
}

function list(o: Obj, key: string, path: string, max = MAX_ITEMS): unknown[] {
  const v = o[key];
  const p = `${path}.${key}`;
  if (!Array.isArray(v)) fail(p, `expected an array, got ${describe(v)}`);
  if (v.length > max) fail(p, `has ${v.length} items (at most ${max})`);
  return v;
}

function strings(o: Obj, key: string, path: string, max = MAX_ITEMS): string[] {
  return list(o, key, path, max).map((v, i) => {
    if (typeof v !== 'string') fail(`${path}.${key}[${i}]`, `expected a string, got ${describe(v)}`);
    return v;
  });
}

function icons(o: Obj, key: string, path: string): string[] {
  return strings(o, key, path).map((v, i) => {
    if (!SKILL_ICON.test(v)) fail(`${path}.${key}[${i}]`, `expected a react-icons name from the di, si or tb sets, got ${describe(v)}`);
    return v;
  });
}

function parseSocial(v: unknown, path: string): SocialLink {
  const o = obj(v, path);
  const socialLink = str(o, 'socialLink', path, { url: true });
  const socialIconType = str(o, 'socialIconType', path);
  if (!SOCIAL_ICON.test(socialIconType)) fail(`${path}.socialIconType`, `expected a react-icons name from the ai or fa sets, got ${describe(socialIconType)}`);
  return { socialLink, socialIconType };
}

function parseProject(v: unknown, path: string): Project {
  const o = obj(v, path);
  return {
    title: str(o, 'title', path, { nonEmpty: true }),
    description: str(o, 'description', path),
    githubLink: str(o, 'githubLink', path, { url: true }),
    demoLink: str(o, 'demoLink', path, { url: true }),
    image: str(o, 'image', path, { url: true }),
  };
}

function parseHighlight(v: unknown, path: string): Highlight {
  const o = obj(v, path);
  return {
    value: str(o, 'value', path, { nonEmpty: true, max: MAX_HIGHLIGHT_VALUE }),
    label: str(o, 'label', path, { nonEmpty: true, max: MAX_HIGHLIGHT_LABEL }),
  };
}

function parseExperience(v: unknown, path: string): ExperienceItem {
  const o = obj(v, path);
  return {
    role: str(o, 'role', path, { nonEmpty: true }),
    company: str(o, 'company', path, { nonEmpty: true }),
    period: str(o, 'period', path),
    location: str(o, 'location', path),
    summary: str(o, 'summary', path),
    points: strings(o, 'points', path, MAX_POINTS),
  };
}

/**
 * Checks the whole document and returns a clean copy (unknown keys dropped, missing optional keys
 * filled with their defaults); throws ContentError at the first bad field.
 */
export function parseContent(input: unknown): Content {
  const P = 'content';
  const o: Obj = { ...obj(input, P) };
  for (const [key, value] of Object.entries(OPTIONAL_DEFAULTS)) if (o[key] === undefined) o[key] = value;

  if (o.version !== 1) fail(`${P}.version`, `expected 1, got ${describe(o.version)}`);
  const updatedAt = str(o, 'updatedAt', P);
  const documentTitle = str(o, 'documentTitle', P, { nonEmpty: true });
  const headline = str(o, 'headline', P);
  const titles = strings(o, 'titles', P);
  if (!titles.some((t) => t.trim() !== '')) fail(`${P}.titles`, 'must have at least one non-empty line');
  const highlights = list(o, 'highlights', P, MAX_HIGHLIGHTS).map((v, i) => parseHighlight(v, `${P}.highlights[${i}]`));

  const home2 = { detailsAboutMe: strings(obj(o.home2, `${P}.home2`), 'detailsAboutMe', `${P}.home2`) };

  const A = `${P}.aboutCard`;
  const a = obj(o.aboutCard, A);
  const aboutCard = {
    name: str(a, 'name', A),
    fullname: str(a, 'fullname', A),
    location: str(a, 'location', A),
    employment: str(a, 'employment', A),
    education: str(a, 'education', A),
    hobbieslist: strings(a, 'hobbieslist', A),
    quote: str(a, 'quote', A),
  };

  const experience = list(o, 'experience', P, MAX_EXPERIENCE).map((v, i) => parseExperience(v, `${P}.experience[${i}]`));
  const skillsetIconName = icons(o, 'skillsetIconName', P);
  const toolsSkillsetIconName = icons(o, 'toolsSkillsetIconName', P);
  const githubUserName = str(o, 'githubUserName', P);
  const showGithubProfile = o.showGithubProfile;
  if (typeof showGithubProfile !== 'boolean') fail(`${P}.showGithubProfile`, `expected true or false, got ${describe(showGithubProfile)}`);
  const githubProfile = str(o, 'githubProfile', P, { url: true });
  const email = str(o, 'email', P, { email: true });

  const F = `${P}.footer`;
  const f = obj(o.footer, F);
  const footer = {
    footerText: str(f, 'footerText', F),
    copyrightText: str(f, 'copyrightText', F),
    footerSocialDetails: list(f, 'footerSocialDetails', F).map((v, i) => parseSocial(v, `${F}.footerSocialDetails[${i}]`)),
  };

  const projects = list(o, 'projects', P).map((v, i) => parseProject(v, `${P}.projects[${i}]`));

  const clean: Content = {
    version: 1,
    updatedAt,
    documentTitle,
    headline,
    titles,
    highlights,
    home2,
    aboutCard,
    experience,
    skillsetIconName,
    toolsSkillsetIconName,
    githubUserName,
    showGithubProfile,
    githubProfile,
    email,
    footer,
    projects,
  };
  const size = JSON.stringify(clean).length;
  if (size > MAX_CHARS) fail(P, `is too large (${size} characters, at most ${MAX_CHARS})`);
  return clean;
}
