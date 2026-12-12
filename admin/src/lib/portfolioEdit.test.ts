import { describe, expect, it } from 'vitest';
import seedJson from '../data/portfolio-seed.json';
import { parsePortfolio, type PortfolioContent } from './portfolio';
import {
  addExperience,
  addHighlight,
  addIcon,
  addItem,
  addPoint,
  EditError,
  getAt,
  moveExperience,
  moveHighlight,
  moveIn,
  moveItem,
  movePoint,
  newExperience,
  newHighlight,
  newProject,
  newSocial,
  pathString,
  removeExperience,
  removeHighlight,
  removeItem,
  removePoint,
  setAt,
} from './portfolioEdit';

const seed = (): PortfolioContent => parsePortfolio(seedJson);

describe('setAt / getAt', () => {
  it('sets a nested value and copies only the path', () => {
    const c = seed();
    const out = setAt(c, ['projects', 1, 'title'], 'Builder');
    expect(out.projects[1].title).toBe('Builder');
    expect(c.projects[1].title).not.toBe('Builder');
    expect(out.projects).not.toBe(c.projects);
    expect(out.projects[0]).toBe(c.projects[0]);
    expect(out.footer).toBe(c.footer);
    expect(getAt(out, ['projects', 1, 'title'])).toBe('Builder');
  });

  it('returns the same object when the value doesn’t change', () => {
    const c = seed();
    expect(setAt(c, ['documentTitle'], c.documentTitle)).toBe(c);
  });

  it('refuses paths that aren’t there', () => {
    expect(() => setAt(seed(), ['projects', 99, 'title'], 'x')).toThrow(EditError);
    expect(() => setAt(seed(), ['documentTitle', 'x'], 'x')).toThrow(EditError);
  });

  it('formats paths like the validator', () => {
    expect(pathString(['footer', 'footerSocialDetails', 2, 'socialLink'])).toBe('content.footer.footerSocialDetails[2].socialLink');
    expect(pathString([])).toBe('content');
  });
});

describe('list steps', () => {
  it('moves items and ignores moves past the ends', () => {
    expect(moveIn(['a', 'b', 'c'], 0, 1)).toEqual(['b', 'a', 'c']);
    expect(moveIn(['a', 'b', 'c'], 2, -2)).toEqual(['c', 'a', 'b']);
    expect(moveIn(['a', 'b'], 0, -1)).toEqual(['a', 'b']);
    const c = seed();
    const out = moveItem(c, ['titles'], 0, 1);
    expect(out.titles).toEqual([c.titles[1], c.titles[0], ...c.titles.slice(2)]);
  });

  it('adds and removes', () => {
    const c = seed();
    const added = addItem(c, ['aboutCard', 'hobbieslist'], 'Chess');
    expect(added.aboutCard.hobbieslist.at(-1)).toBe('Chess');
    expect(added.aboutCard.hobbieslist).toHaveLength(c.aboutCard.hobbieslist.length + 1);
    const removed = removeItem(added, ['aboutCard', 'hobbieslist'], 0);
    expect(removed.aboutCard.hobbieslist).toEqual([...c.aboutCard.hobbieslist.slice(1), 'Chess']);
    expect(() => removeItem(c, ['titles'], 10)).toThrow(EditError);
    expect(() => addItem(c, ['documentTitle'], 'x')).toThrow(EditError);
  });

  it('stops at 50 items', () => {
    const c = { ...seed(), titles: Array.from({ length: 50 }, (_, i) => `t${i}`) };
    expect(() => addItem(c, ['titles'], 'one more')).toThrow(/at most 50/);
  });

  it('adds skill icons once, from the right sets only', () => {
    const c = seed();
    const out = addIcon(c, 'skillsetIconName', 'TbBrandTypescript');
    expect(out.skillsetIconName.at(-1)).toBe('TbBrandTypescript');
    expect(() => addIcon(out, 'skillsetIconName', 'TbBrandTypescript')).toThrow(/already in the list/);
    expect(() => addIcon(c, 'toolsSkillsetIconName', 'FaReact')).toThrow(/di, si or tb/);
  });

  it('makes new items that pass the validator once filled in', () => {
    expect(newSocial('FaGithub')).toEqual({ socialLink: '', socialIconType: 'FaGithub' });
    expect(() => newSocial('DiGit')).toThrow(EditError);
    const c = addItem(addItem(seed(), ['projects'], newProject()), ['footer', 'footerSocialDetails'], newSocial('AiFillGithub'));
    expect(() => parsePortfolio(c)).not.toThrow();
  });
});

describe('highlights, experience and points', () => {
  it('adds at a given place and refuses past a custom limit', () => {
    const c = seed();
    const out = addItem(c, ['titles'], 'First', { at: 0 });
    expect(out.titles).toEqual(['First', ...c.titles]);
    expect(() => addItem(out, ['titles'], 'x', { max: out.titles.length, full: 'Full.' })).toThrow('Full.');
  });

  it('adds, moves and removes highlights, at most 6', () => {
    let c: PortfolioContent = { ...seed(), highlights: [] };
    for (let i = 0; i < 6; i++) c = addHighlight(c);
    expect(c.highlights).toHaveLength(6);
    expect(c.highlights[5]).toEqual(newHighlight());
    expect(() => addHighlight(c)).toThrow(/at most 6 highlights/);
    c = setAt(c, ['highlights', 0], { value: '5+', label: 'years' });
    const moved = moveHighlight(c, 0, 2);
    expect(moved.highlights[2]).toEqual({ value: '5+', label: 'years' });
    expect(moveHighlight(c, 0, -1).highlights).toEqual(c.highlights);
    const removed = removeHighlight(moved, 2);
    expect(removed.highlights).toHaveLength(5);
    expect(removed.highlights.some((h) => h.value === '5+')).toBe(false);
    expect(() => removeHighlight(removed, 9)).toThrow(EditError);
  });

  it('adds jobs at the top (newest first), moves and removes them, at most 20', () => {
    const c = seed();
    const added = addExperience(c);
    expect(added.experience[0]).toEqual(newExperience());
    expect(added.experience.slice(1)).toEqual(c.experience);
    const moved = moveExperience(added, 0, 1);
    expect(moved.experience[1]).toEqual(newExperience());
    expect(moved.experience[0]).toEqual(c.experience[0]);
    expect(removeExperience(moved, 1).experience).toEqual(c.experience);
    const full = { ...c, experience: Array.from({ length: 20 }, () => c.experience[0]) };
    expect(() => addExperience(full)).toThrow(/at most 20 jobs/);
  });

  it('adds, moves and removes the points of one job, at most 12', () => {
    const c = seed();
    const points = c.experience[0].points;
    const added = addPoint(c, 0, 'Shipped it.');
    expect(added.experience[0].points).toEqual([...points, 'Shipped it.']);
    expect(added.experience[0]).not.toBe(c.experience[0]);
    const moved = movePoint(added, 0, points.length, -points.length);
    expect(moved.experience[0].points[0]).toBe('Shipped it.');
    expect(removePoint(moved, 0, 0).experience[0].points).toEqual(points);
    const full = setAt(c, ['experience', 0, 'points'], Array.from({ length: 12 }, () => 'p'));
    expect(() => addPoint(full, 0)).toThrow(/at most 12 points/);
    expect(() => addPoint(c, 5)).toThrow(EditError);
  });

  it('new highlights and jobs pass the validator once filled in', () => {
    let c = addExperience(addHighlight(seed()));
    const h = c.highlights.length - 1;
    expect(() => parsePortfolio(c)).toThrow(/highlights\[\d+\]\.value: must not be empty/);
    c = setAt(c, ['highlights', h], { value: '3', label: 'cities' });
    expect(() => parsePortfolio(c)).toThrow(/experience\[0\]\.role: must not be empty/);
    c = setAt(setAt(c, ['experience', 0, 'role'], 'Engineer'), ['experience', 0, 'company'], 'Acme');
    expect(() => parsePortfolio(c)).not.toThrow();
  });
});
