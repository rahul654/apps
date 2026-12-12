/**
 * The portfolio content (apps-script/PROTOCOL.md "Portfolio content format (version 1)") and its
 * client-side validator. The rules and wording match the script's, so the admin page never sends
 * something the script would refuse. Keys keep the old sheet's names because portfolio/ reads them.
 */

export interface SocialLink {
  /** '' or http(s) URL. */
  socialLink: string;
  /** A react-icons name from the ai or fa sets. */
  socialIconType: string;
}

export interface Project {
  /** Non-empty. */
  title: string;
  description: string;
  githubLink: string;
  demoLink: string;
  /** '' = the page's built-in placeholder. */
  image: string;
}

/** One number-and-words item of the Home highlights row, e.g. { value: "5+", label: "years shipping software" }. */
export interface Highlight {
  /** Non-empty, at most 16 characters. */
  value: string;
  /** Non-empty, at most 80 characters. */
  label: string;
}

/** One job on the experience timeline (the list is newest first). */
export interface ExperienceItem {
  /** Non-empty. */
  role: string;
  /** Non-empty. */
  company: string;
  /** e.g. "2021 – present"; '' hides it. */
  period: string;
  location: string;
  summary: string;
  /** At most 12. */
  points: string[];
}

export interface PortfolioContent {
  version: 1;
  /** YYYY-MM-DD of the last save. */
  updatedAt: string;
  documentTitle: string;
  /** One line under the name in the hero; default ''. */
  headline: string;
  /** Typewriter lines on Home; at least one non-empty. */
  titles: string[];
  /** Default []; at most 6. */
  highlights: Highlight[];
  home2: { detailsAboutMe: string[] };
  aboutCard: {
    name: string;
    fullname: string;
    location: string;
    /** Line about the current job on About, e.g. "I am currently working as a SSE at RNLIC". */
    employment: string;
    education: string;
    hobbieslist: string[];
    quote: string;
  };
  /** Default []; at most 20, newest first. */
  experience: ExperienceItem[];
  /** react-icons names from the di, si or tb sets. */
  skillsetIconName: string[];
  toolsSkillsetIconName: string[];
  githubUserName: string;
  showGithubProfile: boolean;
  githubProfile: string;
  /** '' or an e-mail address; shown as a contact link. */
  email: string;
  footer: {
    footerText: string;
    copyrightText: string;
    footerSocialDetails: SocialLink[];
  };
  projects: Project[];
}

export const MAX_ITEMS = 50;
export const MAX_CHARS = 1_000_000;
export const SKILL_ICON = /^(Di|Si|Tb)[A-Za-z0-9]+$/;
export const SOCIAL_ICON = /^(Ai|Fa)[A-Za-z0-9]+$/;
export const MAX_HIGHLIGHTS = 6;
export const MAX_HIGHLIGHT_VALUE = 16;
export const MAX_HIGHLIGHT_LABEL = 80;
export const MAX_EXPERIENCE = 20;
export const MAX_POINTS = 12;
export const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const SKILL_PREFIXES = ['Di', 'Si', 'Tb'] as const;
export const SOCIAL_PREFIXES = ['Ai', 'Fa'] as const;

export class PortfolioError extends Error {
  readonly path: string;
  readonly problem: string;
  constructor(path: string, problem: string) {
    super(`Portfolio data is invalid at ${path}: ${problem}`);
    this.name = 'PortfolioError';
    this.path = path;
    this.problem = problem;
  }
}

/** '' or a link starting with http:// or https://. */
export function isUrlOk(v: string): boolean {
  return v === '' || /^https?:\/\//.test(v);
}

/** '' or something@something.tld. */
export function isEmailOk(v: string): boolean {
  return v === '' || EMAIL.test(v);
}

export const EMAIL_PROBLEM = 'must be empty or an e-mail address like name@example.com';

type Obj = Record<string, unknown>;

function fail(path: string, problem: string): never {
  throw new PortfolioError(path, problem);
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

function str(o: Obj, key: string, path: string, opts: { nonEmpty?: boolean; url?: boolean; email?: boolean; max?: number } = {}): string {
  const v = o[key];
  const p = `${path}.${key}`;
  if (typeof v !== 'string') fail(p, `expected a string, got ${describe(v)}`);
  if (opts.nonEmpty && v.trim() === '') fail(p, 'must not be empty');
  if (opts.url && !isUrlOk(v)) fail(p, 'must be empty or start with http:// or https://');
  if (opts.email && !isEmailOk(v)) fail(p, EMAIL_PROBLEM);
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

/** The object with `defaults` filled in for keys that are missing (undefined), for the optional keys. */
function withDefaults(o: Obj, defaults: Obj): Obj {
  const out = { ...o };
  for (const [k, v] of Object.entries(defaults)) if (out[k] === undefined) out[k] = v;
  return out;
}

function strings(o: Obj, key: string, path: string, max = MAX_ITEMS): string[] {
  return list(o, key, path, max).map((v, i) => {
    if (typeof v !== 'string') fail(`${path}.${key}[${i}]`, `expected a string, got ${describe(v)}`);
    return v;
  });
}

function icons(o: Obj, key: string, path: string, pattern: RegExp, sets: string): string[] {
  return strings(o, key, path).map((v, i) => {
    if (!pattern.test(v)) fail(`${path}.${key}[${i}]`, `expected a react-icons name from the ${sets} sets, got ${describe(v)}`);
    return v;
  });
}

/** Checks the whole document and returns a clean copy (unknown keys dropped); throws PortfolioError at the first bad field. */
export function parsePortfolio(input: unknown): PortfolioContent {
  const P = 'content';
  const o = withDefaults(obj(input, P), { headline: '', highlights: [], experience: [], email: '' });
  if (o.version !== 1) fail(`${P}.version`, `expected 1, got ${describe(o.version)}`);
  const updatedAt = str(o, 'updatedAt', P);
  const documentTitle = str(o, 'documentTitle', P, { nonEmpty: true });
  const headline = str(o, 'headline', P);
  const titles = strings(o, 'titles', P);
  if (!titles.some((t) => t.trim() !== '')) fail(`${P}.titles`, 'must have at least one non-empty line');

  const highlights = list(o, 'highlights', P, MAX_HIGHLIGHTS).map((v, i) => {
    const p = `${P}.highlights[${i}]`;
    const h = obj(v, p);
    return {
      value: str(h, 'value', p, { nonEmpty: true, max: MAX_HIGHLIGHT_VALUE }),
      label: str(h, 'label', p, { nonEmpty: true, max: MAX_HIGHLIGHT_LABEL }),
    };
  });

  const home2Raw = obj(o.home2, `${P}.home2`);
  const home2 = { detailsAboutMe: strings(home2Raw, 'detailsAboutMe', `${P}.home2`) };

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

  const experience = list(o, 'experience', P, MAX_EXPERIENCE).map((v, i) => {
    const p = `${P}.experience[${i}]`;
    const x = obj(v, p);
    return {
      role: str(x, 'role', p, { nonEmpty: true }),
      company: str(x, 'company', p, { nonEmpty: true }),
      period: str(x, 'period', p),
      location: str(x, 'location', p),
      summary: str(x, 'summary', p),
      points: strings(x, 'points', p, MAX_POINTS),
    };
  });

  const skillsetIconName = icons(o, 'skillsetIconName', P, SKILL_ICON, 'di, si or tb');
  const toolsSkillsetIconName = icons(o, 'toolsSkillsetIconName', P, SKILL_ICON, 'di, si or tb');
  const githubUserName = str(o, 'githubUserName', P);
  if (typeof o.showGithubProfile !== 'boolean') fail(`${P}.showGithubProfile`, `expected true or false, got ${describe(o.showGithubProfile)}`);
  const showGithubProfile = o.showGithubProfile;
  const githubProfile = str(o, 'githubProfile', P, { url: true });
  const email = str(o, 'email', P, { email: true });

  const F = `${P}.footer`;
  const f = obj(o.footer, F);
  const footer = {
    footerText: str(f, 'footerText', F),
    copyrightText: str(f, 'copyrightText', F),
    footerSocialDetails: list(f, 'footerSocialDetails', F).map((v, i) => {
      const p = `${F}.footerSocialDetails[${i}]`;
      const s = obj(v, p);
      const socialLink = str(s, 'socialLink', p, { url: true });
      const socialIconType = str(s, 'socialIconType', p);
      if (!SOCIAL_ICON.test(socialIconType)) fail(`${p}.socialIconType`, `expected a react-icons name from the ai or fa sets, got ${describe(socialIconType)}`);
      return { socialLink, socialIconType };
    }),
  };

  const projects = list(o, 'projects', P).map((v, i) => {
    const p = `${P}.projects[${i}]`;
    const x = obj(v, p);
    return {
      title: str(x, 'title', p, { nonEmpty: true }),
      description: str(x, 'description', p),
      githubLink: str(x, 'githubLink', p, { url: true }),
      demoLink: str(x, 'demoLink', p, { url: true }),
      image: str(x, 'image', p, { url: true }),
    };
  });

  const clean: PortfolioContent = {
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
  if (size > MAX_CHARS) fail(P, `is too large (${size.toLocaleString('en-US')} characters, at most ${MAX_CHARS.toLocaleString('en-US')})`);
  return clean;
}

/** Every icon name in the document with its path. */
export function iconEntries(c: PortfolioContent): { path: string; name: string }[] {
  return [
    ...c.skillsetIconName.map((name, i) => ({ path: `content.skillsetIconName[${i}]`, name })),
    ...c.toolsSkillsetIconName.map((name, i) => ({ path: `content.toolsSkillsetIconName[${i}]`, name })),
    ...c.footer.footerSocialDetails.map((s, i) => ({ path: `content.footer.footerSocialDetails[${i}].socialIconType`, name: s.socialIconType })),
  ];
}

/** The icon-set prefixes ("Di", "Fa", …) the document uses. */
export function usedPrefixes(c: PortfolioContent): string[] {
  return [...new Set(iconEntries(c).map((e) => e.name.slice(0, 2)))];
}

/** The first icon name `exists` says isn't real, as a PortfolioError; null when all are known. */
export function findUnknownIcon(c: PortfolioContent, exists: (name: string) => boolean): PortfolioError | null {
  const bad = iconEntries(c).find((e) => !exists(e.name));
  return bad ? new PortfolioError(bad.path, `"${bad.name}" is not a react-icons name`) : null;
}

/** "content.projects[2].demoLink" → "pf-projects-2-demoLink": the id of the field that edits it. */
export function fieldId(path: string): string {
  const rest = path
    .replace(/^content\.?/, '')
    .replace(/\[(\d+)\]/g, '.$1')
    .replace(/\./g, '-');
  return rest ? `pf-${rest}` : 'pf-content';
}

/** The path one level up ("content.titles[0]" → "content.titles"); null at the top. */
export function parentPath(path: string): string | null {
  const m = /^(.*)(\[\d+\]|\.[^.[]+)$/.exec(path);
  return m && m[1] ? m[1] : null;
}

const LABELS: Record<string, string> = {
  content: 'The portfolio data',
  'content.version': 'Version',
  'content.updatedAt': 'Updated date',
  'content.documentTitle': 'Page title',
  'content.titles': 'Home titles',
  'content.titles[]': 'Home title line #',
  'content.headline': 'Headline',
  'content.highlights': 'Highlights',
  'content.highlights[]': 'Highlight #',
  'content.highlights[].value': 'Highlight # value',
  'content.highlights[].label': 'Highlight # label',
  'content.home2': 'Home',
  'content.home2.detailsAboutMe': 'About me paragraphs',
  'content.home2.detailsAboutMe[]': 'About me paragraph #',
  'content.aboutCard': 'About card',
  'content.aboutCard.name': 'Name',
  'content.aboutCard.fullname': 'Full name',
  'content.aboutCard.location': 'Location',
  'content.aboutCard.employment': 'Current job',
  'content.aboutCard.education': 'Education',
  'content.aboutCard.quote': 'Quote',
  'content.aboutCard.hobbieslist': 'Hobbies',
  'content.aboutCard.hobbieslist[]': 'Hobby #',
  'content.experience': 'Experience',
  'content.experience[]': 'Experience #',
  'content.experience[].role': 'Experience # role',
  'content.experience[].company': 'Experience # company',
  'content.experience[].period': 'Experience # period',
  'content.experience[].location': 'Experience # location',
  'content.experience[].summary': 'Experience # summary',
  'content.experience[].points': 'Experience # points',
  'content.experience[].points[]': 'Experience # point #',
  'content.skillsetIconName': 'Skills',
  'content.skillsetIconName[]': 'Skill icon #',
  'content.toolsSkillsetIconName': 'Tools',
  'content.toolsSkillsetIconName[]': 'Tool icon #',
  'content.githubUserName': 'GitHub user name',
  'content.showGithubProfile': 'Show GitHub calendar',
  'content.githubProfile': 'GitHub profile URL',
  'content.email': 'Email',
  'content.footer': 'Footer',
  'content.footer.footerText': 'Footer text',
  'content.footer.copyrightText': 'Copyright text',
  'content.footer.footerSocialDetails': 'Social links',
  'content.footer.footerSocialDetails[]': 'Social link #',
  'content.footer.footerSocialDetails[].socialLink': 'Social link # URL',
  'content.footer.footerSocialDetails[].socialIconType': 'Social link # icon',
  'content.projects': 'Projects',
  'content.projects[]': 'Project #',
  'content.projects[].title': 'Project # title',
  'content.projects[].description': 'Project # description',
  'content.projects[].githubLink': 'Project # GitHub link',
  'content.projects[].demoLink': 'Project # demo link',
  'content.projects[].image': 'Project # image URL',
};

/** A readable name for a path: "content.projects[1].demoLink" → "Project 2 demo link"; each # takes the next index. */
export function pathLabel(path: string): string {
  const indexes = [...path.matchAll(/\[(\d+)\]/g)].map((m) => String(Number(m[1]) + 1));
  const label = LABELS[path.replace(/\[\d+\]/g, '[]')];
  if (!label) return path;
  let n = 0;
  return label.replace(/#/g, () => indexes[n++] ?? '#');
}

/** The message for the page: "Project 2 demo link: must be empty or start with http:// or https://". */
export function friendlyMessage(err: PortfolioError): string {
  return `${pathLabel(err.path)}: ${err.problem}`;
}

/** Reads the path and problem back out of a script message ("Portfolio data is invalid at <path>: <problem>"). */
export function errorFromMessage(message: string): PortfolioError | null {
  const m = /Portfolio data is invalid at (\S+): (.+)$/s.exec(message);
  return m ? new PortfolioError(m[1], m[2]) : null;
}
