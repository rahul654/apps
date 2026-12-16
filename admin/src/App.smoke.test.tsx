// @vitest-environment jsdom
/**
 * Smoke test: log in, open the song editor, rename a song, save (with baseRevision), the conflict
 * path, a server-side logout, and starting from an empty catalog. fetch goes to a small in-memory
 * fake of apps-script/PROTOCOL.md; window.YT is a fake so the real player API never loads.
 */
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { parseCatalog } from './lib/catalog';
import { today } from './lib/format';
import { parsePortfolio, type PortfolioContent } from './lib/portfolio';
import type { YTPlayerOptions } from './lib/youtube';
import type { Catalog } from './types';

vi.mock('./lib/env', () => ({ SCRIPT_URL: 'http://mock/exec' }));

const fixture: Catalog = {
  version: 1,
  generatedAt: '2026-11-30',
  categories: [
    {
      id: 'new-hindi',
      title: 'New Hindi Hits',
      playlistId: 'PL1',
      songs: [
        {
          videoId: 'i96UO8-GFvw',
          title: 'The Local Train - Aaoge Tum Kabhi (Official)',
          name: 'Aaoge Tum Kabhi',
          artist: 'The Local Train',
          duration: 265,
          source: 'heatmap',
          heatmap: [1, 0.6, 0.8, 0.4],
          segments: [
            { rank: 1, start: 38, end: 68, score: 0.93 },
            { rank: 2, start: 150, end: 178, score: 0.8 },
          ],
        },
        {
          videoId: 'abcdefghijk',
          title: 'Second',
          name: 'Second Song',
          artist: '',
          duration: 200,
          source: 'manual',
          heatmap: [],
          segments: [{ rank: 1, start: 60, end: 90, score: 1, edited: true }],
        },
      ],
    },
    { id: 'english-pop', title: 'English Pop', playlistId: '', songs: [] },
  ],
};

const portfolioFixture: PortfolioContent = {
  version: 1,
  updatedAt: '2026-12-01',
  documentTitle: 'Rahul’s portfolio',
  headline: 'I build products end to end.',
  titles: ['Senior Software Engineer', 'Freelancer'],
  highlights: [
    { value: '5+', label: 'years shipping software' },
    { value: '10+', label: 'apps built' },
  ],
  home2: { detailsAboutMe: ['I like building things.'] },
  aboutCard: { name: 'Rahul', fullname: 'Rahul Gupta', location: 'Mumbai, India', employment: 'SSE', education: 'B.Tech', hobbieslist: ['Games'], quote: 'Build things.' },
  experience: [
    { role: 'Senior Software Engineer', company: 'RNLIC', period: '', location: 'Mumbai, India', summary: 'Sales app.', points: ['Paperless login.', 'DigiLocker KYC.'] },
  ],
  skillsetIconName: ['DiReact', 'SiRedis'],
  toolsSkillsetIconName: ['SiPostman'],
  githubUserName: 'someone',
  showGithubProfile: false,
  githubProfile: 'https://github.com/someone',
  email: '',
  footer: {
    footerText: 'Designed by Rahul',
    copyrightText: 'Copyright © ',
    footerSocialDetails: [{ socialLink: 'https://github.com/someone', socialIconType: 'AiFillGithub' }],
  },
  projects: [{ title: 'Sales Assist', description: 'An app.', githubLink: '', demoLink: 'https://example.com/app', image: '' }],
};

type Body = Record<string, unknown>;

/** The protocol, in memory: one password, one token, revision + conflict. */
class FakeScript {
  password = 'pw';
  token = 'tok-1';
  catalog: Catalog | null;
  revision: number;
  updatedAt: string | null;
  calls: Body[] = [];
  expireNext = false;
  portfolio: PortfolioContent | null = structuredClone(portfolioFixture);
  portfolioRevision = 2;
  portfolioUpdatedAt: string | null = '2026-12-02T10:00:00.000Z';
  resume: { name: string; size: number; updatedAt: string; data: string } | null = null;
  /** The next resume upload answers this error instead (to test the script's own refusals). */
  resumeErrorNext: { error: string; message?: string } | null = null;
  constructor(catalog: Catalog | null, revision: number) {
    this.catalog = catalog ? structuredClone(catalog) : null;
    this.revision = revision;
    this.updatedAt = catalog ? '2026-12-01T10:00:00.000Z' : null;
  }
  post(body: Body): Body {
    this.calls.push(body);
    const authed = () => {
      if (this.expireNext) {
        this.expireNext = false;
        return { ok: false, error: 'expired' };
      }
      return body.token === this.token ? null : { ok: false, error: 'invalid' };
    };
    switch (body.action) {
      case 'login':
        return body.password === this.password ? { ok: true, token: this.token, ttl: 12 * 3600_000 } : { ok: false, error: 'wrong-password' };
      case 'check':
        return authed() ?? { ok: true, ttl: 3600_000 };
      case 'musicGet':
        return authed() ?? { ok: true, catalog: this.catalog, revision: this.revision, updatedAt: this.updatedAt };
      case 'musicSave': {
        const bad = authed();
        if (bad) return bad;
        if (body.baseRevision !== this.revision) return { ok: false, error: 'conflict', revision: this.revision };
        this.catalog = parseCatalog(body.catalog);
        this.revision += 1;
        this.updatedAt = '2026-12-10T09:00:00.000Z';
        return { ok: true, revision: this.revision, updatedAt: this.updatedAt };
      }
      case 'musicHistory':
        return authed() ?? { ok: true, backups: [] };
      case 'portfolioGet':
        return authed() ?? { ok: true, content: this.portfolio, revision: this.portfolioRevision, updatedAt: this.portfolioUpdatedAt };
      case 'portfolioSave': {
        const bad = authed();
        if (bad) return bad;
        if (body.baseRevision !== this.portfolioRevision) return { ok: false, error: 'conflict', revision: this.portfolioRevision };
        try {
          this.portfolio = parsePortfolio(body.content);
        } catch (err) {
          return { ok: false, error: 'invalid-content', message: (err as Error).message };
        }
        this.portfolioRevision += 1;
        this.portfolioUpdatedAt = '2026-12-10T09:00:00.000Z';
        return { ok: true, revision: this.portfolioRevision, updatedAt: this.portfolioUpdatedAt };
      }
      case 'portfolioHistory':
        return authed() ?? { ok: true, backups: [] };
      case 'portfolioResumeInfo':
        return { ok: true, resume: this.resume && { name: this.resume.name, size: this.resume.size, updatedAt: this.resume.updatedAt } };
      case 'portfolioResume':
        return { ok: true, resume: this.resume };
      case 'portfolioResumeUpload': {
        const bad = authed();
        if (bad) return bad;
        if (this.resumeErrorNext) {
          const e = this.resumeErrorNext;
          this.resumeErrorNext = null;
          return { ok: false, ...e };
        }
        const data = String(body.data ?? '');
        const bin = atob(data);
        if (!bin.startsWith('%PDF-')) return { ok: false, error: 'invalid-file', message: 'Not a PDF.' };
        if (bin.length > 5 * 1024 * 1024) return { ok: false, error: 'too-large' };
        this.resume = { name: String(body.name), size: bin.length, updatedAt: '2026-12-11T08:30:00.000Z', data };
        return { ok: true, resume: { name: this.resume.name, size: this.resume.size, updatedAt: this.resume.updatedAt } };
      }
      case 'portfolioResumeDelete':
        return authed() ?? ((this.resume = null), { ok: true });
      default:
        return { ok: false, error: 'bad-request' };
    }
  }
  saves() {
    return this.calls.filter((c) => c.action === 'musicSave');
  }
  portfolioSaves() {
    return this.calls.filter((c) => c.action === 'portfolioSave');
  }
  uploads() {
    return this.calls.filter((c) => c.action === 'portfolioResumeUpload');
  }
}

class FakePlayer {
  constructor(el: HTMLElement, options: YTPlayerOptions) {
    const iframe = document.createElement('iframe');
    el.replaceWith(iframe);
    setTimeout(() => options.events?.onReady?.({ target: this as never, data: null }), 0);
  }
  seekTo() {}
  playVideo() {}
  pauseVideo() {}
  mute() {}
  unMute() {}
  getCurrentTime() {
    return 42;
  }
  getDuration() {
    return 265;
  }
  getVideoData() {
    return { title: 'The Local Train - Aaoge Tum Kabhi (Official)', author: 'The Local Train' };
  }
  getPlayerState() {
    return 2;
  }
  destroy() {}
}

let fake: FakeScript;

beforeAll(() => {
  (globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});

beforeEach(() => {
  vi.resetModules();
  localStorage.clear();
  window.YT = { Player: FakePlayer as never };
  fake = new FakeScript(fixture, 3);
  vi.stubGlobal(
    'fetch',
    vi.fn(async (_url: string, init: RequestInit) => new Response(JSON.stringify(fake.post(JSON.parse(String(init.body)) as Body)), { status: 200 })),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
  delete window.YT;
  document.body.innerHTML = '';
});

const text = () => document.body.textContent ?? '';
const button = (label: string) =>
  [...document.querySelectorAll('button')].find((b) => b.getAttribute('aria-label') === label || b.textContent?.trim() === label) as HTMLButtonElement | undefined;

function type(input: HTMLInputElement, value: string) {
  const proto = input instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, 'value')!.set!;
  setter.call(input, value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

async function render(path = '/') {
  const errors: unknown[] = [];
  const spy = vi.spyOn(console, 'error').mockImplementation((...args) => errors.push(args));
  const { default: App } = await import('./App');
  const el = document.createElement('div');
  document.body.appendChild(el);
  const root = createRoot(el);
  await act(async () => {
    root.render(
      <MemoryRouter initialEntries={[path]}>
        <App />
      </MemoryRouter>,
    );
  });
  const waitFor = async (check: () => boolean) => {
    for (let i = 0; i < 200 && !check(); i++) {
      await act(async () => {
        await new Promise((r) => setTimeout(r, 10));
      });
    }
    expect(check()).toBe(true);
  };
  const click = async (el: Element | null | undefined) => {
    expect(el).toBeTruthy();
    await act(async () => {
      (el as HTMLElement).click();
    });
  };
  /** Presses a HoldButton for `ms` (real time), then lets go and waits out its "done" flash. */
  const hold = async (el: Element | null | undefined, ms: number) => {
    expect(el).toBeTruthy();
    await act(async () => {
      el!.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, pointerId: 1 }));
      await new Promise((r) => setTimeout(r, ms));
      el!.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, button: 0, pointerId: 1 }));
      await new Promise((r) => setTimeout(r, 450));
    });
  };
  const fill = async (el: Element | null, value: string) => {
    expect(el).toBeTruthy();
    await act(async () => type(el as HTMLInputElement, value));
  };
  const login = async () => {
    await fill(document.querySelector('input[type=password]'), 'pw');
    await click(button('Log in'));
    await waitFor(() => !document.querySelector('input[type=password]'));
  };
  return {
    errors,
    waitFor,
    click,
    hold,
    fill,
    login,
    done: async () => {
      await act(async () => root.unmount());
      spy.mockRestore();
    },
  };
}

describe('admin app', () => {
  it('logs in, renames a song and saves with baseRevision', async () => {
    const r = await render('/');
    expect(text()).toContain('Admin password');
    await r.fill(document.querySelector('input[type=password]'), 'nope');
    await r.click(button('Log in'));
    await r.waitFor(() => text().includes('That password isn’t right.'));
    await r.login();
    expect(JSON.parse(localStorage.getItem('admin:session:v1')!)).toMatchObject({ v: 1, token: 'tok-1' });

    await r.click([...document.querySelectorAll('a')].find((a) => a.textContent?.includes('Music songs')));
    await r.waitFor(() => text().includes('Revision 3'));
    expect(text()).toContain('Aaoge Tum Kabhi');
    expect(text()).toContain('0:38–1:08');

    await r.click(button('Edit Aaoge Tum Kabhi'));
    await r.fill(document.querySelector('#song-name'), 'Aaoge');
    await r.waitFor(() => !button('Play clip 1')!.disabled);
    await r.click(button('Apply'));
    await r.waitFor(() => text().includes('Unsaved changes'));

    await r.click(button('Save'));
    await r.waitFor(() => text().includes('Saved. Now revision 4.'));
    const [saved] = fake.saves();
    expect(saved.baseRevision).toBe(3);
    const sent = parseCatalog(saved.catalog);
    expect(sent.generatedAt).toBe(today());
    expect(sent.categories[0].songs[0].name).toBe('Aaoge');
    expect(sent.categories[0].songs[0].heatmap).toEqual(fixture.categories[0].songs[0].heatmap);
    expect(sent.categories[0].songs[0].segments).toEqual(fixture.categories[0].songs[0].segments);
    expect(text()).not.toContain('Unsaved changes');
    expect(r.errors).toEqual([]);
    await r.done();
  });

  it('shows the conflict and reloads on request', async () => {
    const r = await render('/music');
    await r.login();
    await r.waitFor(() => text().includes('Revision 3'));
    fake.revision = 7;
    await r.fill(document.querySelector('.cat-details input'), 'Hindi');
    await r.click(button('Save'));
    await r.waitFor(() => text().includes('Changed elsewhere (now revision 7)'));
    expect(fake.saves()[0].baseRevision).toBe(3);
    await r.click(button('Reload and lose your changes'));
    await r.waitFor(() => text().includes('Revision 7'));
    expect(text()).not.toContain('Unsaved changes');
    expect((document.querySelector('.cat-details input') as HTMLInputElement).value).toBe('New Hindi Hits');
    expect(r.errors).toEqual([]);
    await r.done();
  });

  it('refuses to save an invalid list and jumps to the bad song', async () => {
    const r = await render('/music');
    await r.login();
    await r.waitFor(() => text().includes('Revision 3'));
    const { music } = await import('./store/music');
    const { updateSong } = await import('./lib/edit');
    const { edit } = await import('./store/music');
    const bad = { ...fixture.categories[0].songs[1], segments: [{ rank: 1, start: 90, end: 60, score: 1 }] };
    await act(async () => edit((c) => updateSong(c, 'new-hindi', 1, bad)));
    expect(music.get().dirty).toBe(true);
    await r.click(button('Save'));
    await r.waitFor(() => text().includes('Clip 1 end: must be after start'));
    expect(document.querySelector('#song-name')).toBeTruthy();
    expect(fake.saves()).toHaveLength(0);
    expect(r.errors).toEqual([]);
    await r.done();
  });

  it('goes back to the login screen when the script says the login expired, keeping the edits', async () => {
    const r = await render('/music');
    await r.login();
    await r.waitFor(() => text().includes('Revision 3'));
    await r.fill(document.querySelector('.cat-details input'), 'Hindi');
    fake.expireNext = true;
    await r.click(button('Save'));
    await r.waitFor(() => text().includes('Your 12 hours are up.'));
    expect(localStorage.getItem('admin:session:v1')).toBeNull();
    await r.fill(document.querySelector('input[type=password]'), 'pw');
    await r.click(button('Log in'));
    await r.waitFor(() => text().includes('Unsaved changes'));
    expect((document.querySelector('.cat-details input') as HTMLInputElement).value).toBe('Hindi');
    expect(r.errors).toEqual([]);
    await r.done();
  });

  it('starts empty when nothing is saved, adds a category and saves revision 1', async () => {
    fake = new FakeScript(null, 0);
    const r = await render('/music');
    await r.login();
    await r.waitFor(() => text().includes('No song list saved yet'));
    await r.click(button('Start empty'));
    await r.fill(document.querySelector('#new-category'), 'Retro Classics');
    await r.click(button('Add category'));
    await r.waitFor(() => text().includes('No songs in this category yet.'));
    await r.click(button('Save'));
    await r.waitFor(() => text().includes('Saved. Now revision 1.'));
    expect(fake.saves()[0].baseRevision).toBe(0);
    expect(parseCatalog(fake.saves()[0].catalog).categories).toEqual([{ id: 'retro-classics', title: 'Retro Classics', playlistId: '', songs: [] }]);
    expect(r.errors).toEqual([]);
    await r.done();
  });
});

describe('hold to confirm', () => {
  const songNames = () => [...document.querySelectorAll('.song-row .song-name')].map((e) => e.textContent);

  it('deletes a song only after a hold; a click just shows the hint', async () => {
    const r = await render('/music');
    await r.login();
    await r.waitFor(() => text().includes('Revision 3'));
    await r.click(button('Delete Second Song'));
    expect(songNames()).toEqual(['Aaoge Tum Kabhi', 'Second Song']);
    await r.hold(button('Delete Second Song'), 100);
    expect(songNames()).toEqual(['Aaoge Tum Kabhi', 'Second Song']);
    expect(text()).toContain('Hold to delete');
    await r.hold(button('Delete Second Song'), 950);
    expect(songNames()).toEqual(['Aaoge Tum Kabhi']);
    expect(text()).toContain('Unsaved changes');
    expect(r.errors).toEqual([]);
    await r.done();
  });

  it('needs a longer hold for a category that has songs', async () => {
    const r = await render('/music');
    await r.login();
    await r.waitFor(() => text().includes('Revision 3'));
    await r.hold(button('Delete category'), 950);
    expect((document.querySelector('.cat-details input') as HTMLInputElement).value).toBe('New Hindi Hits');
    await r.hold(button('Delete category'), 1550);
    await r.waitFor(() => (document.querySelector('.cat-details input') as HTMLInputElement | null)?.value === 'English Pop');
    expect([...document.querySelectorAll('.cat-item')].map((b) => b.textContent)).toEqual(['English Pop0']);
    expect(r.errors).toEqual([]);
    await r.done();
  });

  it('removes a portfolio list item after a hold', async () => {
    const r = await render('/portfolio');
    await r.login();
    await r.waitFor(() => text().includes('Revision 2'));
    await r.hold(button('Remove Title line 2'), 950);
    await r.waitFor(() => !document.getElementById('pf-titles-1'));
    expect((document.getElementById('pf-titles-0') as HTMLInputElement).value).toBe('Senior Software Engineer');
    expect(text()).toContain('Unsaved changes');
    expect(r.errors).toEqual([]);
    await r.done();
  });
});

describe('portfolio tool', () => {
  const field = (id: string) => document.getElementById(id) as HTMLInputElement | null;

  it('opens from the home page, edits a title, adds a skill and saves with baseRevision', async () => {
    const r = await render('/');
    await r.login();
    await r.click([...document.querySelectorAll('a')].find((a) => a.textContent?.includes('Portfolio')));
    await r.waitFor(() => text().includes('Revision 2'));
    expect(field('pf-titles-0')?.value).toBe('Senior Software Engineer');
    expect(document.querySelector('a[href="https://rahul654.github.io/apps/portfolio/"]')).toBeTruthy();

    await r.fill(field('pf-titles-0'), 'Staff Engineer');
    await r.waitFor(() => text().includes('Unsaved changes'));

    await r.click(button('Add skill'));
    const pick = (name: string) => document.querySelector(`.icon-grid button[aria-label="${name}"]`);
    await r.waitFor(() => !!document.querySelector('#icon-search') && !!pick('DiReact'));
    await r.fill(document.querySelector('#icon-search'), 'ruby');
    await r.waitFor(() => !!pick('DiRuby') && !pick('DiReact'));
    await r.click(pick('DiRuby'));
    await r.waitFor(() => !document.querySelector('#icon-search'));
    expect(text()).toContain('DiRuby');

    await r.click(button('Save'));
    await r.waitFor(() => text().includes('Saved. Now revision 3.'));
    const [saved] = fake.portfolioSaves();
    expect(saved.baseRevision).toBe(2);
    const sent = parsePortfolio(saved.content);
    expect(sent).toEqual({ ...portfolioFixture, updatedAt: today(), titles: ['Staff Engineer', 'Freelancer'], skillsetIconName: ['DiReact', 'SiRedis', 'DiRuby'] });
    expect(text()).not.toContain('Unsaved changes');
    expect(r.errors).toEqual([]);
    await r.done();
  });

  it('shows the conflict and reloads on request', async () => {
    const r = await render('/portfolio');
    await r.login();
    await r.waitFor(() => text().includes('Revision 2'));
    fake.portfolioRevision = 9;
    await r.fill(field('pf-documentTitle'), 'Portfolio');
    await r.click(button('Save'));
    await r.waitFor(() => text().includes('Changed elsewhere (now revision 9)'));
    expect(fake.portfolioSaves()[0].baseRevision).toBe(2);
    await r.click(button('Reload and lose your changes'));
    await r.waitFor(() => text().includes('Revision 9'));
    expect(field('pf-documentTitle')?.value).toBe('Rahul’s portfolio');
    expect(text()).not.toContain('Unsaved changes');
    expect(r.errors).toEqual([]);
    await r.done();
  });

  it('blocks the save on an invalid URL and focuses the field', async () => {
    const r = await render('/portfolio');
    await r.login();
    await r.waitFor(() => text().includes('Revision 2'));
    await r.fill(field('pf-projects-0-demoLink'), 'example.com/app');
    await r.waitFor(() => text().includes('Must be empty or start with http:// or https://'));
    expect(field('pf-projects-0-demoLink')?.getAttribute('aria-invalid')).toBe('true');
    field('pf-documentTitle')?.focus();
    await r.click(button('Save'));
    await r.waitFor(() => text().includes('Project 1 demo link: must be empty or start with http:// or https://'));
    expect(document.activeElement?.id).toBe('pf-projects-0-demoLink');
    expect(fake.portfolioSaves()).toHaveLength(0);
    expect(r.errors).toEqual([]);
    await r.done();
  });

  it('edits the headline, a highlight, experience points and the email, and saves them', async () => {
    const r = await render('/portfolio');
    await r.login();
    await r.waitFor(() => text().includes('Revision 2'));
    expect(field('pf-headline')?.value).toBe('I build products end to end.');
    expect(field('pf-experience-0-points-1')?.value).toBe('DigiLocker KYC.');

    await r.fill(field('pf-headline'), 'I ship apps.');
    await r.fill(field('pf-highlights-1-label'), 'apps shipped');
    await r.click(button('Move highlight 2 up'));
    await r.fill(field('pf-experience-0-points-1'), 'DigiLocker and NSDL KYC.');
    await r.click(button('Add point'));
    await r.waitFor(() => !!field('pf-experience-0-points-2'));
    await r.fill(field('pf-experience-0-points-2'), 'Push notifications.');
    await r.fill(field('pf-email'), 'rahul@example.com');
    await r.waitFor(() => text().includes('Unsaved changes'));

    await r.click(button('Save'));
    await r.waitFor(() => text().includes('Saved. Now revision 3.'));
    const [saved] = fake.portfolioSaves();
    expect(saved.baseRevision).toBe(2);
    const expected = {
      ...portfolioFixture,
      updatedAt: today(),
      headline: 'I ship apps.',
      highlights: [
        { value: '10+', label: 'apps shipped' },
        { value: '5+', label: 'years shipping software' },
      ],
      experience: [{ ...portfolioFixture.experience[0], points: ['Paperless login.', 'DigiLocker and NSDL KYC.', 'Push notifications.'] }],
      email: 'rahul@example.com',
    };
    expect(saved.content).toEqual(expected);
    expect(parsePortfolio(saved.content)).toEqual(expected);
    expect(text()).not.toContain('Unsaved changes');
    expect(r.errors).toEqual([]);
    await r.done();
  });

  it('blocks the save on an invalid email and focuses the field', async () => {
    const r = await render('/portfolio');
    await r.login();
    await r.waitFor(() => text().includes('Revision 2'));
    await r.fill(field('pf-email'), 'rahul@example');
    await r.waitFor(() => text().includes('Must be empty or an e-mail address like name@example.com'));
    expect(field('pf-email')?.getAttribute('aria-invalid')).toBe('true');
    field('pf-documentTitle')?.focus();
    await r.click(button('Save'));
    await r.waitFor(() => text().includes('Email: must be empty or an e-mail address like name@example.com'));
    expect(document.activeElement?.id).toBe('pf-email');
    expect(fake.portfolioSaves()).toHaveLength(0);
    expect(r.errors).toEqual([]);
    await r.done();
  });

  it('adds a job at the top and asks for its role before saving', async () => {
    const r = await render('/portfolio');
    await r.login();
    await r.waitFor(() => text().includes('Revision 2'));
    await r.click(button('Add job'));
    await r.waitFor(() => !!field('pf-experience-1-role'));
    expect(field('pf-experience-0-role')?.value).toBe('');
    expect(field('pf-experience-1-role')?.value).toBe('Senior Software Engineer');
    await r.click(button('Save'));
    await r.waitFor(() => text().includes('Experience 1 role: must not be empty'));
    expect(document.activeElement?.id).toBe('pf-experience-0-role');
    expect(fake.portfolioSaves()).toHaveLength(0);
    expect(r.errors).toEqual([]);
    await r.done();
  });

  it('refuses an icon name react-icons doesn’t have, before asking the script', async () => {
    fake.portfolio = { ...structuredClone(portfolioFixture), toolsSkillsetIconName: ['SiPostman', 'SiNoSuchIcon'] };
    const r = await render('/portfolio');
    await r.login();
    await r.waitFor(() => text().includes('not a react-icons name'));
    await r.fill(field('pf-titles-1'), 'Open source');
    await r.click(button('Save'));
    await r.waitFor(() => text().includes('Tool icon 2: "SiNoSuchIcon" is not a react-icons name'));
    expect(document.activeElement?.id).toBe('pf-toolsSkillsetIconName-1');
    expect(fake.portfolioSaves()).toHaveLength(0);
    expect(r.errors).toEqual([]);
    await r.done();
  });

  it('starts from the bundled copy when nothing is saved yet', async () => {
    fake.portfolio = null;
    fake.portfolioRevision = 0;
    fake.portfolioUpdatedAt = null;
    const r = await render('/portfolio');
    await r.login();
    await r.waitFor(() => text().includes('No portfolio saved yet'));
    await r.click(button('Start from the current site'));
    await r.waitFor(() => !!field('pf-documentTitle'));
    expect(text()).toContain('Unsaved changes');
    expect(field('pf-projects-0-title')?.value).toBeTruthy();
    expect(r.errors).toEqual([]);
    await r.done();
  });
});

describe('song paging', () => {
  const bigCatalog = (n: number): Catalog => ({
    ...fixture,
    categories: [
      {
        id: 'big',
        title: 'Big',
        playlistId: '',
        songs: Array.from({ length: n }, (_, i) => ({
          videoId: `v${String(i).padStart(10, '0')}`,
          title: `Title ${i}`,
          name: `Song ${i}`,
          artist: i === 65 ? 'Needle Artist' : 'Someone',
          duration: 200,
          source: 'manual' as const,
          heatmap: [],
          segments: [{ rank: 1, start: 60, end: 90, score: 1, edited: true }],
        })),
      },
      fixture.categories[1],
    ],
  });
  const rows = () => document.querySelectorAll('.song-row').length;
  const names = () => [...document.querySelectorAll('.song-row .song-name')].map((e) => e.textContent);
  const loadMore = () => [...document.querySelectorAll('button')].find((b) => b.textContent?.startsWith('Load more'));

  it('shows 30 songs at a time and searches across all of them', async () => {
    fake = new FakeScript(bigCatalog(70), 3);
    const r = await render('/music');
    await r.login();
    await r.waitFor(() => text().includes('Revision 3'));
    expect(rows()).toBe(30);
    expect(loadMore()?.textContent).toBe('Load more (30 of 70)');
    await r.click(loadMore());
    expect(rows()).toBe(60);
    await r.waitFor(() => document.activeElement?.id === 'song-big-30-edit');
    await r.click(button('Load more (60 of 70)'));
    expect(rows()).toBe(70);
    expect(loadMore()).toBeUndefined();

    const search = document.querySelector('#song-search');
    await r.fill(search, 'needle');
    expect(names()).toEqual(['Song 65']);
    await r.fill(search, 'song');
    expect(rows()).toBe(30);
    expect(loadMore()?.textContent).toBe('Load more (30 of 70)');
    expect(text()).toContain('70 matches');
    await r.fill(search, '');
    expect(rows()).toBe(30);
    expect(r.errors).toEqual([]);
    await r.done();
  });

  it('keeps a song in view when it moves past the last shown row', async () => {
    fake = new FakeScript(bigCatalog(70), 3);
    const r = await render('/music');
    await r.login();
    await r.waitFor(() => text().includes('Revision 3'));
    await r.click(button('Move Song 29 down'));
    expect(rows()).toBe(31);
    expect(names().slice(28)).toEqual(['Song 28', 'Song 30', 'Song 29']);
    await r.waitFor(() => document.activeElement?.id === 'song-big-30-down');
    expect(text()).toContain('Unsaved changes');
    expect(r.errors).toEqual([]);
    await r.done();
  });

  it('reveals a bad song beyond the shown ones (clearing a search that hides it) and focuses it', async () => {
    fake = new FakeScript(bigCatalog(70), 3);
    const r = await render('/music');
    await r.login();
    await r.waitFor(() => text().includes('Revision 3'));
    await r.fill(document.querySelector('#song-search'), 'needle');
    expect(rows()).toBe(1);
    const { edit } = await import('./store/music');
    const { updateSong } = await import('./lib/edit');
    const song = bigCatalog(70).categories[0].songs[50];
    await act(async () => edit((c) => updateSong(c, 'big', 50, { ...song, segments: [{ rank: 1, start: 90, end: 60, score: 1 }] })));
    await r.click(button('Save'));
    await r.waitFor(() => text().includes('Clip 1 end: must be after start'));
    expect((document.querySelector('#song-search') as HTMLInputElement).value).toBe('');
    expect(rows()).toBe(60);
    expect(document.getElementById('song-big-50-edit')).toBeTruthy();
    await r.click(document.querySelector('[role=dialog] button[aria-label="Close"]'));
    expect(document.querySelector('#song-name')).toBeNull();
    expect(document.activeElement?.id).toBe('song-big-50-edit');
    expect(fake.saves()).toHaveLength(0);
    expect(r.errors).toEqual([]);
    await r.done();
  });
});

describe('portfolio resume', () => {
  const PDF_TEXT = '%PDF-1.7\n1 0 obj << >> endobj\n';
  const file = (body: string, name: string, type = 'application/pdf') => new File([body], name, { type });
  const pick = async (f: File) => {
    const input = document.querySelector('#pf-resume-file') as HTMLInputElement;
    expect(input).toBeTruthy();
    Object.defineProperty(input, 'files', { value: [f], configurable: true });
    await act(async () => {
      input.dispatchEvent(new Event('change', { bubbles: true }));
    });
  };
  const card = () => document.getElementById('pf-resume')?.textContent ?? '';

  it('uploads a PDF at once, outside the content Save', async () => {
    const r = await render('/portfolio');
    await r.login();
    await r.waitFor(() => card().includes('No resume yet'));
    await pick(file(PDF_TEXT, 'Rahul CV.pdf'));
    await r.waitFor(() => card().includes('Uploaded Rahul CV.pdf. The portfolio shows it now.'));
    const [up] = fake.uploads();
    expect(up.name).toBe('Rahul CV.pdf');
    expect(atob(String(up.data))).toBe(PDF_TEXT);
    expect(up.token).toBe('tok-1');
    expect(card()).toContain(`${PDF_TEXT.length} bytes · updated`);
    expect(button('Replace')).toBeTruthy();
    expect(document.querySelector('#pf-resume a[href="https://rahul654.github.io/apps/portfolio/#/resume"]')).toBeTruthy();
    expect(text()).not.toContain('Unsaved changes');
    expect(fake.portfolioSaves()).toHaveLength(0);
    expect(r.errors).toEqual([]);
    await r.done();
  });

  it('refuses files that aren’t PDFs before uploading, and shows the script’s invalid-file and too-large answers', async () => {
    const r = await render('/portfolio');
    await r.login();
    await r.waitFor(() => card().includes('No resume yet'));
    await pick(file('hello', 'notes.txt', 'text/plain'));
    await r.waitFor(() => card().includes('notes.txt isn’t a PDF'));
    await pick(file('<html></html>', 'fake.pdf'));
    await r.waitFor(() => card().includes('doesn’t start with %PDF-'));
    expect(fake.uploads()).toHaveLength(0);

    fake.resumeErrorNext = { error: 'invalid-file', message: 'Not a PDF: it must start with %PDF-.' };
    await pick(file(PDF_TEXT, 'cv.pdf'));
    await r.waitFor(() => card().includes('Couldn’t upload cv.pdf: The script refused the file: Not a PDF: it must start with %PDF-.'));
    fake.resumeErrorNext = { error: 'too-large' };
    await pick(file(PDF_TEXT, 'cv.pdf'));
    await r.waitFor(() => card().includes('Couldn’t upload cv.pdf: The PDF is over the 5 MB limit.'));
    expect(card()).toContain('No resume yet');
    expect(fake.uploads()).toHaveLength(2);
    expect(r.errors).toEqual([]);
    await r.done();
  });

  it('previews the PDF in a new tab and deletes it after a long hold', async () => {
    fake.resume = { name: 'cv.pdf', size: 2_400_000, updatedAt: '2026-12-11T08:00:00.000Z', data: btoa(PDF_TEXT) };
    const tab = { closed: false, close: vi.fn(), location: { href: '' }, document: { title: '', body: { textContent: '' } } };
    const open = vi.fn(() => tab);
    vi.stubGlobal('open', open);
    const blobs: Blob[] = [];
    const createObjectURL = vi.fn((b: Blob) => (blobs.push(b), 'blob:resume-1'));
    const revokeObjectURL = vi.fn();
    const saved = { createObjectURL: URL.createObjectURL, revokeObjectURL: URL.revokeObjectURL };
    Object.assign(URL, { createObjectURL, revokeObjectURL });
    const r = await render('/portfolio');
    await r.login();
    await r.waitFor(() => card().includes('cv.pdf'));
    expect(card()).toContain('2.3 MB · updated');

    await r.click(button('Preview'));
    await r.waitFor(() => tab.location.href === 'blob:resume-1');
    expect(open).toHaveBeenCalledWith('', '_blank');
    expect(blobs[0].type).toBe('application/pdf');
    expect(blobs[0].size).toBe(PDF_TEXT.length);

    await r.hold(button('Delete'), 900);
    expect(fake.resume).not.toBeNull();
    await r.hold(button('Delete'), 1550);
    await r.waitFor(() => card().includes('No resume yet'));
    expect(card()).toContain('Deleted. The portfolio no longer shows a resume.');
    expect(fake.resume).toBeNull();
    expect(fake.calls.some((c) => c.action === 'portfolioResumeDelete' && c.token === 'tok-1')).toBe(true);
    expect(r.errors).toEqual([]);
    await r.done();
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:resume-1');
    Object.assign(URL, saved);
  });

  it('logs out when the script says the login expired during an upload', async () => {
    const r = await render('/portfolio');
    await r.login();
    await r.waitFor(() => card().includes('No resume yet'));
    fake.expireNext = true;
    await pick(file(PDF_TEXT, 'cv.pdf'));
    await r.waitFor(() => text().includes('Your 12 hours are up.'));
    expect(localStorage.getItem('admin:session:v1')).toBeNull();
    expect(fake.resume).toBeNull();
    expect(r.errors).toEqual([]);
    await r.done();
  });
});
