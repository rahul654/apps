import { describe, expect, it } from 'vitest';
import { ensureSets, iconFor, iconSets, loadSet, searchIcons } from './icons';

describe('icon sets', () => {
  it('loads a set on demand and answers for its names', async () => {
    expect(iconFor('DiReact')).toBeUndefined();
    const set = await loadSet('Di');
    expect(typeof set.DiReact).toBe('function');
    expect(Object.keys(set).every((n) => n.startsWith('Di'))).toBe(true);
    expect(iconFor('DiReact')).toBe(set.DiReact);
    expect(iconFor('DiNotAThing')).toBeNull();
    expect(iconFor('XxReact')).toBeNull();
    expect(await loadSet('Di')).toBe(set);
  });

  it('ensureSets loads only the known prefixes', async () => {
    await ensureSets(['Ai', 'Zz']);
    expect(typeof iconFor('AiFillGithub')).toBe('function');
    expect(iconSets.get().Si).toBeUndefined();
  });

  it('searches names by every word, shortest first, with a limit', () => {
    const fake = { DiReact: () => null, DiReactNative: () => null, DiRuby: () => null, DiGit: () => null } as never;
    expect(searchIcons(fake, 'react', 10)).toEqual({ names: ['DiReact', 'DiReactNative'], total: 2 });
    expect(searchIcons(fake, 'REACT native', 10).names).toEqual(['DiReactNative']);
    expect(searchIcons(fake, '', 2)).toEqual({ names: ['DiGit', 'DiRuby'], total: 4 });
    expect(searchIcons(fake, 'direa', 10).total).toBe(2);
  });
});
