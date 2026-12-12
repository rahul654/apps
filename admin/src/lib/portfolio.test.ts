import { describe, expect, it } from 'vitest';
import seedJson from '../data/portfolio-seed.json';
import {
  errorFromMessage,
  fieldId,
  findUnknownIcon,
  friendlyMessage,
  isEmailOk,
  isUrlOk,
  parentPath,
  parsePortfolio,
  pathLabel,
  PortfolioError,
  usedPrefixes,
  type PortfolioContent,
} from './portfolio';

import contentJson from '../../../portfolio/src/data/content.json';

// Read-only: the portfolio page's bundled content.
const siteContent: unknown = JSON.parse(JSON.stringify(contentJson));

function base(): PortfolioContent {
  return {
    version: 1,
    updatedAt: '2026-12-10',
    documentTitle: 'Portfolio',
    headline: 'I build things.',
    titles: ['Engineer'],
    highlights: [{ value: '5+', label: 'years shipping software' }],
    home2: { detailsAboutMe: ['Hello'] },
    aboutCard: { name: 'R', fullname: 'R G', location: 'Mumbai', employment: 'SSE', education: 'B.Tech', hobbieslist: ['Games'], quote: 'q' },
    experience: [{ role: 'SSE', company: 'RNLIC', period: '2021 – present', location: 'Mumbai', summary: 'Sales app.', points: ['Built KYC.'] }],
    skillsetIconName: ['DiReact', 'SiRedis', 'TbApi'],
    toolsSkillsetIconName: ['SiPostman'],
    githubUserName: 'someone',
    showGithubProfile: true,
    githubProfile: 'https://github.com/someone',
    email: 'me@example.com',
    footer: {
      footerText: 'Made by R',
      copyrightText: 'Copyright © ',
      footerSocialDetails: [{ socialLink: 'https://github.com/someone', socialIconType: 'AiFillGithub' }],
    },
    projects: [{ title: 'P', description: 'd', githubLink: '', demoLink: 'http://example.com', image: '' }],
  };
}

function errorAt(input: unknown): PortfolioError {
  try {
    parsePortfolio(input);
  } catch (err) {
    expect(err).toBeInstanceOf(PortfolioError);
    return err as PortfolioError;
  }
  throw new Error('expected a PortfolioError');
}

/** A copy of base() with one change made by `fn`. */
function bad(fn: (c: Record<string, any>) => void): unknown {
  const c = structuredClone(base()) as Record<string, any>;
  fn(c);
  return c;
}

describe('parsePortfolio', () => {
  it('accepts the portfolio page’s content.json unchanged', () => {
    expect(parsePortfolio(siteContent)).toEqual(siteContent);
  });

  it('accepts the bundled seed (the "Start from the current site" copy) with its new keys', () => {
    const out = parsePortfolio(seedJson);
    expect(out).toEqual(seedJson);
    expect(out.headline).not.toBe('');
    expect(out.highlights.length).toBeGreaterThan(0);
    expect(out.experience[0].points.length).toBeGreaterThan(0);
  });

  it('fills in defaults for content saved before headline, highlights, experience and email', () => {
    const old = bad((c) => {
      delete c.headline;
      delete c.highlights;
      delete c.experience;
      delete c.email;
    });
    const out = parsePortfolio(old);
    expect(out).toEqual({ ...base(), headline: '', highlights: [], experience: [], email: '' });
    expect(Object.keys(out)).toEqual(expect.arrayContaining(['headline', 'highlights', 'experience', 'email']));
    expect(old).not.toHaveProperty('headline');
  });

  it('accepts the base document and returns a copy', () => {
    const input = base();
    const out = parsePortfolio(input);
    expect(out).toEqual(input);
    expect(out).not.toBe(input);
    expect(out.footer).not.toBe(input.footer);
  });

  it('drops unknown keys at every level', () => {
    const input = bad((c) => {
      c.extra = 1;
      c.home2.more = 'x';
      c.aboutCard.age = 30;
      c.footer.theme = 'dark';
      c.footer.footerSocialDetails[0].label = 'GitHub';
      c.projects[0].stars = 5;
      c.highlights[0].icon = 'x';
      c.experience[0].logo = 'x';
    });
    expect(parsePortfolio(input)).toEqual(base());
  });

  it('allows empty strings where the format does', () => {
    const c = bad((x) => {
      x.githubUserName = '';
      x.githubProfile = '';
      x.aboutCard.quote = '';
      x.titles = ['', 'Engineer'];
      x.home2.detailsAboutMe = [];
      x.footer.footerSocialDetails[0].socialLink = '';
      x.projects = [];
      x.headline = '';
      x.email = '';
      x.experience[0].period = '';
      x.experience[0].location = '';
      x.experience[0].summary = '';
      x.experience[0].points = [];
    });
    expect(() => parsePortfolio(c)).not.toThrow();
    expect(() => parsePortfolio(bad((x) => ((x.highlights = []), (x.experience = []))))).not.toThrow();
  });

  const cases: [string, (c: Record<string, any>) => void, string, RegExp][] = [
    ['not an object', () => undefined, 'content', /expected an object/],
    ['version', (c) => (c.version = 2), 'content.version', /expected 1, got 2/],
    ['updatedAt type', (c) => (c.updatedAt = 20261210), 'content.updatedAt', /expected a string/],
    ['empty documentTitle', (c) => (c.documentTitle = '  '), 'content.documentTitle', /must not be empty/],
    ['missing documentTitle', (c) => delete c.documentTitle, 'content.documentTitle', /nothing \(missing\)/],
    ['titles not an array', (c) => (c.titles = 'Engineer'), 'content.titles', /expected an array/],
    ['no non-empty title', (c) => (c.titles = ['', ' ']), 'content.titles', /at least one non-empty line/],
    ['title not a string', (c) => (c.titles = ['a', 3]), 'content.titles[1]', /expected a string, got 3/],
    ['home2 missing', (c) => delete c.home2, 'content.home2', /expected an object/],
    ['paragraph type', (c) => (c.home2.detailsAboutMe = [null]), 'content.home2.detailsAboutMe[0]', /got null/],
    ['aboutCard field', (c) => (c.aboutCard.location = 5), 'content.aboutCard.location', /expected a string/],
    ['hobby type', (c) => (c.aboutCard.hobbieslist = [{}]), 'content.aboutCard.hobbieslist[0]', /an object/],
    ['skill set', (c) => (c.skillsetIconName = ['FaReact']), 'content.skillsetIconName[0]', /di, si or tb/],
    ['tool name', (c) => (c.toolsSkillsetIconName = ['Si-Postman']), 'content.toolsSkillsetIconName[0]', /di, si or tb/],
    ['bare prefix', (c) => (c.skillsetIconName = ['Di']), 'content.skillsetIconName[0]', /react-icons name/],
    ['showGithubProfile', (c) => (c.showGithubProfile = 'yes'), 'content.showGithubProfile', /true or false/],
    ['githubProfile URL', (c) => (c.githubProfile = 'github.com/x'), 'content.githubProfile', /start with http/],
    ['footer missing', (c) => (c.footer = []), 'content.footer', /expected an object, got an array/],
    ['social link URL', (c) => (c.footer.footerSocialDetails[0].socialLink = 'ftp://x'), 'content.footer.footerSocialDetails[0].socialLink', /start with http/],
    ['social icon set', (c) => (c.footer.footerSocialDetails[0].socialIconType = 'DiGit'), 'content.footer.footerSocialDetails[0].socialIconType', /ai or fa/],
    ['project title', (c) => (c.projects[0].title = ''), 'content.projects[0].title', /must not be empty/],
    ['project githubLink', (c) => (c.projects[0].githubLink = 'javascript:alert(1)'), 'content.projects[0].githubLink', /start with http/],
    ['project demoLink', (c) => (c.projects[0].demoLink = 'www.example.com'), 'content.projects[0].demoLink', /start with http/],
    ['project image', (c) => (c.projects[0].image = '/img.png'), 'content.projects[0].image', /start with http/],
    ['project not object', (c) => (c.projects = ['x']), 'content.projects[0]', /expected an object/],
    ['too many items', (c) => (c.titles = Array.from({ length: 51 }, () => 'x')), 'content.titles', /51 items \(at most 50\)/],
    ['too many projects', (c) => (c.projects = Array.from({ length: 51 }, () => c.projects[0])), 'content.projects', /at most 50/],
    ['headline type', (c) => (c.headline = 5), 'content.headline', /expected a string, got 5/],
    ['highlights null', (c) => (c.highlights = null), 'content.highlights', /expected an array, got null/],
    ['too many highlights', (c) => (c.highlights = Array.from({ length: 7 }, () => c.highlights[0])), 'content.highlights', /7 items \(at most 6\)/],
    ['highlight not object', (c) => (c.highlights = ['5+']), 'content.highlights[0]', /expected an object/],
    ['empty highlight value', (c) => (c.highlights[0].value = ' '), 'content.highlights[0].value', /must not be empty/],
    ['long highlight value', (c) => (c.highlights[0].value = 'x'.repeat(17)), 'content.highlights[0].value', /too long \(17 characters, at most 16\)/],
    ['empty highlight label', (c) => (c.highlights[0].label = ''), 'content.highlights[0].label', /must not be empty/],
    ['long highlight label', (c) => (c.highlights[0].label = 'x'.repeat(81)), 'content.highlights[0].label', /too long \(81 characters, at most 80\)/],
    ['experience not array', (c) => (c.experience = {}), 'content.experience', /expected an array, got an object/],
    ['too many jobs', (c) => (c.experience = Array.from({ length: 21 }, () => c.experience[0])), 'content.experience', /21 items \(at most 20\)/],
    ['empty role', (c) => (c.experience[0].role = ''), 'content.experience[0].role', /must not be empty/],
    ['empty company', (c) => (c.experience[0].company = '  '), 'content.experience[0].company', /must not be empty/],
    ['missing period', (c) => delete c.experience[0].period, 'content.experience[0].period', /nothing \(missing\)/],
    ['location type', (c) => (c.experience[0].location = null), 'content.experience[0].location', /expected a string, got null/],
    ['summary type', (c) => (c.experience[0].summary = []), 'content.experience[0].summary', /expected a string, got an array/],
    ['too many points', (c) => (c.experience[0].points = Array.from({ length: 13 }, () => 'p')), 'content.experience[0].points', /13 items \(at most 12\)/],
    ['point type', (c) => (c.experience[0].points = ['ok', 2]), 'content.experience[0].points[1]', /expected a string, got 2/],
    ['email without tld', (c) => (c.email = 'me@example'), 'content.email', /e-mail address/],
    ['email with spaces', (c) => (c.email = 'me @example.com'), 'content.email', /e-mail address/],
    ['email type', (c) => (c.email = false), 'content.email', /expected a string, got false/],
    ['too large', (c) => (c.projects[0].description = 'x'.repeat(1_000_001)), 'content', /too large/],
  ];

  it.each(cases)('rejects: %s', (_name, change, path, problem) => {
    const err = errorAt(_name === 'not an object' ? null : bad(change));
    expect(err.path).toBe(path);
    expect(err.message).toMatch(problem);
    expect(err.message.startsWith(`Portfolio data is invalid at ${path}: `)).toBe(true);
  });

  it('accepts exactly the limits of the new lists and fields', () => {
    const c = bad((x) => {
      x.highlights = Array.from({ length: 6 }, () => ({ value: 'x'.repeat(16), label: 'y'.repeat(80) }));
      x.experience = Array.from({ length: 20 }, () => ({ ...x.experience[0], points: Array.from({ length: 12 }, () => 'p') }));
    });
    expect(() => parsePortfolio(c)).not.toThrow();
  });

  it('accepts exactly 50 items', () => {
    expect(() => parsePortfolio(bad((c) => (c.aboutCard.hobbieslist = Array.from({ length: 50 }, () => 'h'))))).not.toThrow();
  });
});

describe('helpers', () => {
  it('isEmailOk', () => {
    expect(isEmailOk('')).toBe(true);
    expect(isEmailOk('rahul@example.co.in')).toBe(true);
    expect(isEmailOk('a+b@c.de')).toBe(true);
    expect(isEmailOk('rahul@example')).toBe(false);
    expect(isEmailOk('@example.com')).toBe(false);
    expect(isEmailOk(' rahul@example.com')).toBe(false);
    expect(isEmailOk('a@b@c.de')).toBe(false);
  });

  it('isUrlOk', () => {
    expect(isUrlOk('')).toBe(true);
    expect(isUrlOk('https://a.b')).toBe(true);
    expect(isUrlOk('http://a.b')).toBe(true);
    expect(isUrlOk('a.b')).toBe(false);
    expect(isUrlOk(' https://a.b')).toBe(false);
  });

  it('fieldId and parentPath', () => {
    expect(fieldId('content.projects[2].demoLink')).toBe('pf-projects-2-demoLink');
    expect(fieldId('content.titles')).toBe('pf-titles');
    expect(fieldId('content')).toBe('pf-content');
    expect(parentPath('content.projects[2].demoLink')).toBe('content.projects[2]');
    expect(parentPath('content.projects[2]')).toBe('content.projects');
    expect(parentPath('content.titles')).toBe('content');
    expect(parentPath('content')).toBeNull();
  });

  it('labels paths for people', () => {
    expect(pathLabel('content.projects[1].demoLink')).toBe('Project 2 demo link');
    expect(pathLabel('content.footer.footerSocialDetails[0].socialIconType')).toBe('Social link 1 icon');
    expect(pathLabel('content.documentTitle')).toBe('Page title');
    expect(pathLabel('content.experience[0].role')).toBe('Experience 1 role');
    expect(pathLabel('content.experience[1].points[2]')).toBe('Experience 2 point 3');
    expect(pathLabel('content.highlights[1].value')).toBe('Highlight 2 value');
    expect(pathLabel('content.email')).toBe('Email');
    expect(pathLabel('content.headline')).toBe('Headline');
    expect(fieldId('content.experience[1].points[2]')).toBe('pf-experience-1-points-2');
    expect(pathLabel('content.whatever')).toBe('content.whatever');
    expect(friendlyMessage(new PortfolioError('content.titles[0]', 'expected a string, got 3'))).toBe('Home title line 1: expected a string, got 3');
  });

  it('reads a script message back into path and problem', () => {
    const e = errorFromMessage('Portfolio data is invalid at content.projects[0].image: must be empty or start with http:// or https://');
    expect(e?.path).toBe('content.projects[0].image');
    expect(e?.problem).toBe('must be empty or start with http:// or https://');
    expect(errorFromMessage('something else')).toBeNull();
  });

  it('lists the icon sets in use and finds unknown names', () => {
    const c = base();
    expect(usedPrefixes(c).sort()).toEqual(['Ai', 'Di', 'Si', 'Tb']);
    const known = new Set(['DiReact', 'SiRedis', 'TbApi', 'SiPostman', 'AiFillGithub']);
    expect(findUnknownIcon(c, (n) => known.has(n))).toBeNull();
    known.delete('SiPostman');
    const err = findUnknownIcon(c, (n) => known.has(n));
    expect(err?.path).toBe('content.toolsSkillsetIconName[0]');
    expect(err?.message).toBe('Portfolio data is invalid at content.toolsSkillsetIconName[0]: "SiPostman" is not a react-icons name');
  });
});
