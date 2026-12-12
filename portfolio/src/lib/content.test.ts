import { describe, expect, it } from 'vitest';
import bundled from '../data/content.json';
import { ContentError, MAX_ITEMS, parseContent } from './content';
import { MAX_EXPERIENCE, MAX_HIGHLIGHTS, MAX_POINTS } from './contentSchema';

type Doc = Record<string, unknown> & typeof bundled;

function doc(): Doc {
  return structuredClone(bundled) as Doc;
}

/** Runs `edit` on a fresh copy and expects parseContent to fail at `path`. */
function rejects(edit: (d: Doc) => void, path: string, problem?: RegExp) {
  const d = doc();
  edit(d);
  let error: unknown;
  try {
    parseContent(d);
  } catch (e) {
    error = e;
  }
  expect(error).toBeInstanceOf(ContentError);
  expect((error as ContentError).path).toBe(path);
  expect((error as ContentError).message).toMatch(/^Portfolio data is invalid at /);
  if (problem) expect((error as ContentError).message).toMatch(problem);
}

describe('parseContent', () => {
  it('accepts the bundled content.json unchanged', () => {
    expect(parseContent(bundled)).toEqual(bundled);
  });

  it('drops unknown keys at every level', () => {
    const d = doc() as Record<string, unknown> & Doc;
    d.imagesLink = { project1: 'x' };
    (d.aboutCard as Record<string, unknown>).nickname = 'x';
    (d.projects[0] as Record<string, unknown>).extra = 1;
    const clean = parseContent(d) as unknown as Record<string, unknown>;
    expect(clean).not.toHaveProperty('imagesLink');
    expect(clean.aboutCard).not.toHaveProperty('nickname');
    expect((clean.projects as object[])[0]).not.toHaveProperty('extra');
  });

  it('accepts empty strings and lists where allowed', () => {
    const d = doc();
    d.githubUserName = '';
    d.githubProfile = '';
    d.aboutCard.hobbieslist = [];
    d.home2.detailsAboutMe = [];
    d.skillsetIconName = [];
    d.footer.footerSocialDetails = [{ socialLink: '', socialIconType: 'FaGithub' }];
    d.projects = [{ title: 'T', description: '', githubLink: '', demoLink: '', image: '' }];
    d.titles = ['', 'One'];
    expect(() => parseContent(d)).not.toThrow();
  });

  it('rejects anything that is not an object', () => {
    expect(() => parseContent(null)).toThrow(ContentError);
    expect(() => parseContent([])).toThrow(/at content: expected an object/);
    expect(() => parseContent('{}')).toThrow(ContentError);
  });

  it('rejects a wrong version', () => {
    rejects((d) => (d.version = 2 as 1), 'content.version', /expected 1/);
    rejects((d) => delete (d as Partial<Doc>).version, 'content.version');
  });

  it('rejects missing or mistyped strings', () => {
    rejects((d) => delete (d as Partial<Doc>).updatedAt, 'content.updatedAt', /missing/);
    rejects((d) => ((d as Record<string, unknown>).githubUserName = 5), 'content.githubUserName', /expected a string/);
    rejects((d) => ((d.aboutCard as Record<string, unknown>).quote = null), 'content.aboutCard.quote');
    rejects((d) => ((d.footer as Record<string, unknown>).footerText = []), 'content.footer.footerText');
    rejects((d) => ((d.projects[1] as Record<string, unknown>).description = 1), 'content.projects[1].description');
  });

  it('rejects an empty documentTitle or project title', () => {
    rejects((d) => (d.documentTitle = '  '), 'content.documentTitle', /must not be empty/);
    rejects((d) => (d.projects[2].title = ''), 'content.projects[2].title', /must not be empty/);
  });

  it('needs at least one non-empty title line', () => {
    rejects((d) => (d.titles = []), 'content.titles', /at least one non-empty/);
    rejects((d) => (d.titles = ['', ' ']), 'content.titles', /at least one non-empty/);
    rejects((d) => ((d.titles as unknown[]) = ['ok', 3]), 'content.titles[1]', /expected a string/);
  });

  it('rejects missing or mistyped objects and lists', () => {
    rejects((d) => ((d as Record<string, unknown>).home2 = []), 'content.home2', /expected an object/);
    rejects((d) => delete (d as Partial<Doc>).aboutCard, 'content.aboutCard');
    rejects((d) => ((d.home2 as Record<string, unknown>).detailsAboutMe = 'text'), 'content.home2.detailsAboutMe', /expected an array/);
    rejects((d) => ((d.aboutCard as Record<string, unknown>).hobbieslist = [1]), 'content.aboutCard.hobbieslist[0]');
    rejects((d) => ((d as Record<string, unknown>).projects = {}), 'content.projects');
    rejects((d) => ((d.projects as unknown[])[0] = 'x'), 'content.projects[0]', /expected an object/);
    rejects((d) => ((d.footer.footerSocialDetails as unknown[])[0] = null), 'content.footer.footerSocialDetails[0]');
  });

  it('needs showGithubProfile to be a boolean', () => {
    rejects((d) => ((d as Record<string, unknown>).showGithubProfile = 'false'), 'content.showGithubProfile', /true or false/);
  });

  it('accepts only empty or http(s) links', () => {
    rejects((d) => (d.githubProfile = 'github.com/rahul654'), 'content.githubProfile', /http:\/\/ or https:\/\//);
    rejects((d) => (d.footer.footerSocialDetails[0].socialLink = 'javascript:alert(1)'), 'content.footer.footerSocialDetails[0].socialLink');
    rejects((d) => (d.projects[0].githubLink = 'ftp://x'), 'content.projects[0].githubLink');
    rejects((d) => (d.projects[0].demoLink = '//x.com'), 'content.projects[0].demoLink');
    rejects((d) => (d.projects[0].image = 'data:image/png;base64,AA'), 'content.projects[0].image');
    const d = doc();
    d.projects[0].image = 'http://example.com/a.png';
    expect(parseContent(d).projects[0].image).toBe('http://example.com/a.png');
  });

  it('checks the icon name patterns', () => {
    rejects((d) => (d.skillsetIconName[0] = 'AiFillGithub'), 'content.skillsetIconName[0]', /di, si or tb/);
    rejects((d) => (d.toolsSkillsetIconName[1] = 'Si'), 'content.toolsSkillsetIconName[1]');
    rejects((d) => (d.toolsSkillsetIconName[0] = 'Si-Postman'), 'content.toolsSkillsetIconName[0]');
    rejects((d) => (d.footer.footerSocialDetails[2].socialIconType = 'SiGithub'), 'content.footer.footerSocialDetails[2].socialIconType', /ai or fa/);
    const d = doc();
    d.skillsetIconName = ['TbBrandGolang', 'DiReact', 'SiNotARealIcon'];
    expect(() => parseContent(d)).not.toThrow();
  });

  it(`allows at most ${MAX_ITEMS} items in a list`, () => {
    rejects((d) => (d.titles = Array.from({ length: MAX_ITEMS + 1 }, () => 'x')), 'content.titles', /at most 50/);
    rejects((d) => (d.projects = Array.from({ length: MAX_ITEMS + 1 }, () => ({ ...d.projects[0] }))), 'content.projects');
    const d = doc();
    d.titles = Array.from({ length: MAX_ITEMS }, () => 'x');
    expect(() => parseContent(d)).not.toThrow();
  });

  it('rejects documents over 1,000,000 characters', () => {
    rejects((d) => (d.projects[0].description = 'x'.repeat(1_000_000)), 'content', /too large/);
  });

  describe('optional keys added later (headline, highlights, experience, email)', () => {
    it('fills in the defaults when they are missing (content saved before they existed)', () => {
      const d = doc() as Partial<Doc>;
      delete d.headline;
      delete d.highlights;
      delete d.experience;
      delete d.email;
      const clean = parseContent(d);
      expect(clean.headline).toBe('');
      expect(clean.highlights).toEqual([]);
      expect(clean.experience).toEqual([]);
      expect(clean.email).toBe('');
      expect(clean.documentTitle).toBe(bundled.documentTitle);
    });

    it('keeps them when present and drops unknown keys inside them', () => {
      const d = doc();
      (d.highlights[0] as Record<string, unknown>).extra = 1;
      (d.experience[0] as Record<string, unknown>).logo = 'x';
      const clean = parseContent(d);
      expect(clean.headline).toBe(bundled.headline);
      expect(clean.highlights[0]).toEqual({ value: '5+', label: 'years shipping production web and mobile software' });
      expect(clean.experience[0]).not.toHaveProperty('logo');
      expect(clean.experience[0].company).toBe('Vernost');
    });

    it('checks headline and email', () => {
      rejects((d) => ((d as Record<string, unknown>).headline = 3), 'content.headline', /expected a string/);
      rejects((d) => ((d as Record<string, unknown>).headline = null), 'content.headline');
      rejects((d) => (d.email = 'not-an-email'), 'content.email', /e-mail address/);
      rejects((d) => (d.email = 'a@b'), 'content.email');
      rejects((d) => (d.email = 'a b@c.de'), 'content.email');
      const d = doc();
      d.email = 'rahul@example.com';
      expect(parseContent(d).email).toBe('rahul@example.com');
    });

    it('checks highlights', () => {
      rejects((d) => ((d as Record<string, unknown>).highlights = {}), 'content.highlights', /expected an array/);
      rejects((d) => ((d.highlights as unknown[])[1] = 'x'), 'content.highlights[1]', /expected an object/);
      rejects((d) => (d.highlights[0].value = ' '), 'content.highlights[0].value', /must not be empty/);
      rejects((d) => (d.highlights[0].label = ''), 'content.highlights[0].label', /must not be empty/);
      rejects((d) => (d.highlights[0].value = 'x'.repeat(17)), 'content.highlights[0].value', /at most 16/);
      rejects((d) => (d.highlights[0].label = 'x'.repeat(81)), 'content.highlights[0].label', /at most 80/);
      rejects((d) => (d.highlights = Array.from({ length: MAX_HIGHLIGHTS + 1 }, () => ({ value: '1', label: 'x' }))), 'content.highlights', /at most 6/);
      const d = doc();
      d.highlights = Array.from({ length: MAX_HIGHLIGHTS }, () => ({ value: 'x'.repeat(16), label: 'y'.repeat(80) }));
      expect(() => parseContent(d)).not.toThrow();
    });

    it('checks experience', () => {
      rejects((d) => ((d as Record<string, unknown>).experience = 'x'), 'content.experience', /expected an array/);
      rejects((d) => (d.experience[0].role = ''), 'content.experience[0].role', /must not be empty/);
      rejects((d) => (d.experience[0].company = '  '), 'content.experience[0].company', /must not be empty/);
      rejects((d) => ((d.experience[0] as Record<string, unknown>).period = undefined), 'content.experience[0].period', /missing/);
      rejects((d) => ((d.experience[0] as Record<string, unknown>).summary = 1), 'content.experience[0].summary');
      rejects((d) => ((d.experience[0].points as unknown[])[2] = 5), 'content.experience[0].points[2]', /expected a string/);
      rejects((d) => (d.experience[0].points = Array.from({ length: MAX_POINTS + 1 }, () => 'p')), 'content.experience[0].points', /at most 12/);
      rejects((d) => (d.experience = Array.from({ length: MAX_EXPERIENCE + 1 }, () => ({ ...d.experience[0] }))), 'content.experience', /at most 20/);
      const d = doc();
      d.experience = [{ role: 'R', company: 'C', period: '', location: '', summary: '', points: [] }];
      expect(parseContent(d).experience).toEqual(d.experience);
    });
  });
});
