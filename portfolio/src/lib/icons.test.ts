import { afterEach, describe, expect, it, vi } from 'vitest';
import bundled from '../data/content.json';
import { iconPrefix, resolveIcons } from './icons';

afterEach(() => vi.restoreAllMocks());

describe('iconPrefix', () => {
  it('returns the set of a well-formed name', () => {
    expect(iconPrefix('DiReact')).toBe('Di');
    expect(iconPrefix('SiRedis')).toBe('Si');
    expect(iconPrefix('TbBrandGolang')).toBe('Tb');
    expect(iconPrefix('AiFillGithub')).toBe('Ai');
    expect(iconPrefix('FaLinkedinIn')).toBe('Fa');
  });

  it('returns null for other sets and malformed names', () => {
    for (const name of ['', 'Di', 'CgGitFork', 'diReact', 'Di React', 'Si-Redis', 'constructor', '__proto__']) expect(iconPrefix(name)).toBeNull();
  });
});

describe('resolveIcons', () => {
  it('finds real icons in every set', async () => {
    const icons = await resolveIcons(['DiReact', 'SiRedis', 'TbBrandGolang', 'AiFillGithub', 'FaLinkedinIn']);
    expect([...icons.keys()]).toEqual(['DiReact', 'SiRedis', 'TbBrandGolang', 'AiFillGithub', 'FaLinkedinIn']);
    for (const icon of icons.values()) expect(typeof icon).toBe('function');
  });

  it('skips unknown names silently', async () => {
    const icons = await resolveIcons(['DiNotAnIcon', 'CgGitFork', 'Si', 'SiRedis', 'Ditoken', 'AiOutlineTwitter']);
    expect([...icons.keys()]).toEqual(['SiRedis', 'AiOutlineTwitter']);
  });

  it('loads only the sets the names use', async () => {
    vi.resetModules();
    const fresh = await import('./icons');
    const spies = Object.fromEntries((['Di', 'Si', 'Tb', 'Ai', 'Fa'] as const).map((p) => [p, vi.spyOn(fresh.ICON_SETS, p)]));
    await fresh.resolveIcons(['AiFillGithub', 'FaLinkedinIn', 'AiOutlineTwitter', 'NotAnIcon']);
    expect(spies.Ai).toHaveBeenCalledTimes(1);
    expect(spies.Fa).toHaveBeenCalledTimes(1);
    for (const p of ['Di', 'Si', 'Tb']) expect(spies[p]).not.toHaveBeenCalled();
    expect((await fresh.resolveIcons([])).size).toBe(0);
    await fresh.resolveIcons(['AiFillGithub']);
    expect(spies.Ai).toHaveBeenCalledTimes(1);
  });

  it('treats a set that fails to load as empty and tries it again next time', async () => {
    vi.resetModules();
    const fresh = await import('./icons');
    const tb = vi.spyOn(fresh.ICON_SETS, 'Tb').mockRejectedValueOnce(new Error('chunk failed'));
    const first = await fresh.resolveIcons(['TbBrandGolang', 'DiReact']);
    expect([...first.keys()]).toEqual(['DiReact']);
    const second = await fresh.resolveIcons(['TbBrandGolang']);
    expect([...second.keys()]).toEqual(['TbBrandGolang']);
    expect(tb).toHaveBeenCalledTimes(2);
  });

  it('knows every icon the bundled content uses', async () => {
    const names = [...bundled.skillsetIconName, ...bundled.toolsSkillsetIconName, ...bundled.footer.footerSocialDetails.map((s) => s.socialIconType)];
    const icons = await resolveIcons(names);
    expect(names.filter((n) => !icons.has(n))).toEqual([]);
  });
});
