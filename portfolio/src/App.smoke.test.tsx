// @vitest-environment jsdom
/**
 * Smoke test: every route renders from fixture content without React errors, the preloader stays
 * until the content is ready, and a background update replaces the content. The GitHub calendar is a
 * light stand-in (jsdom has no network).
 * The resume script is a fake `fetch` (`server`), pdf.js a fake `openPdf` that returns blank canvases.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import App from './App';
import type { LoadedContent } from './lib/content';
import { forgetResume, INFO_CACHE_KEY } from './lib/resume';
import { resetResumeInfo, setResumeInfo } from './store/resume';
import type { Content } from './types';

const fixture: Content = {
  version: 1,
  updatedAt: '2026-12-10',
  documentTitle: 'Fixture portfolio',
  headline: 'I build fixtures that last.',
  titles: ['Fixture Engineer', ''],
  highlights: [
    { value: '7+', label: 'years of fixtures' },
    { value: '12', label: 'mocks shipped' },
  ],
  home2: { detailsAboutMe: ['First paragraph.', 'Second paragraph.'] },
  aboutCard: {
    name: 'Fix',
    fullname: 'Fix Ture ',
    location: 'Testville',
    employment: 'Testing things',
    education: 'Studied fixtures.',
    hobbieslist: ['Testing', 'Mocking'],
    quote: '"Quote here"',
  },
  experience: [
    { role: 'Lead Fixture', company: 'Fixture Co', period: '2020 – present', location: 'Testville', summary: 'Builds fixtures.', points: ['Point one', ''] },
    { role: 'Junior Fixture', company: 'Old Co', period: '', location: '', summary: '', points: [] },
  ],
  skillsetIconName: ['DiReact', 'SiRedis', 'TbBrandGolang', 'DiNotAnIcon'],
  toolsSkillsetIconName: ['SiPostman'],
  githubUserName: 'fixture-user',
  showGithubProfile: true,
  githubProfile: 'https://github.com/fixture',
  email: 'fix@example.com',
  footer: {
    footerText: 'Made by Fix',
    copyrightText: 'Copyright © ',
    footerSocialDetails: [
      { socialLink: 'https://github.com/fixture', socialIconType: 'AiFillGithub' },
      { socialLink: 'https://www.linkedin.com/in/fixture/', socialIconType: 'FaLinkedinIn' },
      { socialLink: 'https://example.com/', socialIconType: 'AiNotAnIcon' },
    ],
  },
  projects: [
    { title: 'Project One', description: 'With its own image.', githubLink: 'https://github.com/fixture/one', demoLink: '', image: 'https://img.example/one.png' },
    { title: 'Project Two', description: 'Placeholder image.', githubLink: '', demoLink: 'https://demo.example/', image: '' },
    { title: 'Project Three', description: 'Third.', githubLink: '', demoLink: '', image: '' },
    { title: 'Project Four', description: 'Fourth, not on Home.', githubLink: '', demoLink: '', image: '' },
  ],
};

const loader = vi.hoisted(() => ({
  onUpdate: null as ((loaded: LoadedContent) => void) | null,
  result: null as Promise<LoadedContent> | null,
}));

vi.mock('./lib/content', () => ({
  loadContent: (options: { onUpdate?: (loaded: LoadedContent) => void } = {}) => {
    loader.onUpdate = options.onUpdate ?? null;
    return loader.result ?? Promise.resolve({ content: fixture, source: 'live', revision: 3, updatedAt: '2026-12-10T08:00:00.000Z' });
  },
}));

const resumeInfo = { name: 'Fix Resume.pdf', size: 16, updatedAt: '2026-12-11T10:00:00.000Z' };
const PDF_B64 = btoa('%PDF-1.4\n%fixture\n');

/** The fake script: answers portfolioResumeInfo / portfolioResume from these fields; `hold` keeps requests pending. */
const server = vi.hoisted(() => ({
  resume: null as null | { name: string; size: number; updatedAt: string },
  down: false,
  hold: false,
  calls: [] as string[],
}));

async function fakeFetch(_url: unknown, init?: RequestInit): Promise<Response> {
  const { action } = JSON.parse(String(init?.body)) as { action: string };
  server.calls.push(action);
  if (server.hold) return new Promise<Response>(() => {});
  if (server.down) throw new TypeError('Failed to fetch');
  const resume = server.resume && action === 'portfolioResume' ? { ...server.resume, data: PDF_B64 } : server.resume;
  return new Response(JSON.stringify({ ok: true, resume }), { status: 200 });
}

const pdf = vi.hoisted(() => ({ broken: false }));

vi.mock('./lib/pdf', () => ({
  openPdf: async () => {
    if (pdf.broken) {
      const e = new Error('The resume file couldn’t be opened.');
      e.name = 'PdfOpenError';
      throw e;
    }
    return { numPages: 2, renderPage: async () => document.createElement('canvas'), destroy: () => {} };
  },
}));

vi.mock('react-github-calendar', () => ({
  GitHubCalendar: ({ username }: { username: string }) => <div data-testid="calendar">{username}</div>,
}));

let container: HTMLDivElement;
let root: Root;
let errors: unknown[][];

async function waitFor(check: () => boolean, what: string) {
  for (let i = 0; i < 200; i++) {
    if (check()) return;
    await act(async () => {
      await new Promise((r) => setTimeout(r, 10));
    });
  }
  throw new Error(`timed out waiting for ${what}`);
}

async function render(path: string) {
  await act(async () => {
    root.render(
      <MemoryRouter initialEntries={[path]}>
        <App />
      </MemoryRouter>,
    );
  });
}

const text = () => container.textContent ?? '';

beforeAll(() => {
  (globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});

beforeEach(() => {
  errors = [];
  vi.spyOn(console, 'error').mockImplementation((...args: unknown[]) => void errors.push(args));
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
  loader.result = null;
  loader.onUpdate = null;
  server.resume = null;
  server.down = false;
  server.hold = false;
  server.calls = [];
  pdf.broken = false;
  localStorage.clear();
  forgetResume();
  resetResumeInfo();
  vi.stubGlobal('fetch', vi.fn(fakeFetch));
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => 'blob:fixture', revokeObjectURL: () => {} }));
  document.title = '';
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  expect(errors).toEqual([]);
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('App', () => {
  it('Home: hero, highlights, about, experience, featured work, apps, contact, title', async () => {
    await render('/');
    await waitFor(() => container.querySelectorAll('.hero-socials a').length === 2, 'social icons');
    expect(container.querySelector('h1')!.textContent).toBe('Fix Ture');
    expect(container.querySelector('.hero-headline')!.textContent).toBe('I build fixtures that last.');
    expect(container.querySelector('.rotating-item.is-current')!.textContent).toBe('Fixture Engineer');
    expect(container.querySelectorAll('.rotating-item')).toHaveLength(1);
    expect([...container.querySelectorAll('.highlight')].map((h) => h.textContent)).toEqual(['7+years of fixtures', '12mocks shipped']);
    expect(text()).toContain('First paragraph.');
    expect(text()).toContain('Second paragraph.');
    expect([...container.querySelectorAll('.job-role')].map((r) => r.textContent)).toEqual(['Lead Fixture', 'Junior Fixture']);
    expect(container.querySelector('.job-meta')!.textContent).toBe('2020 – present · Testville');
    expect(container.querySelectorAll('.job-meta')).toHaveLength(1);
    expect([...container.querySelectorAll('.job-points li')].map((li) => li.textContent)).toEqual(['Point one']);
    expect([...container.querySelectorAll('.project-title')].map((t) => t.textContent)).toEqual(['Project One', 'Project Two', 'Project Three']);
    expect(container.querySelector<HTMLAnchorElement>('.apps-showcase-cta')!.getAttribute('href')).toBe('../');
    expect(container.querySelector<HTMLAnchorElement>('.contact-email')!.getAttribute('href')).toBe('mailto:fix@example.com');
    const socials = [...container.querySelectorAll<HTMLAnchorElement>('.hero-socials a')].map((a) => [a.href, a.getAttribute('aria-label')]);
    expect(socials).toEqual([
      ['https://github.com/fixture', 'GitHub'],
      ['https://www.linkedin.com/in/fixture/', 'LinkedIn'],
    ]);
    expect(container.querySelector('.preloader')).toBeNull();
    expect(document.title).toBe('Fixture portfolio');
    expect(container.querySelector<HTMLAnchorElement>('.nav-github')!.href).toBe('https://github.com/fixture');
    expect(container.querySelector('nav a[href="/"][aria-current="page"]')!.textContent).toBe('Home');
    expect(text()).toContain('Made by Fix');
    expect(text()).toMatch(new RegExp(`Copyright ©\\s+${new Date().getFullYear()}`));
    await waitFor(() => container.querySelectorAll('.footer-socials a').length === 2, 'footer icons');
  });

  it('Home without the optional fields: no headline, highlights, experience or e-mail, still renders', async () => {
    loader.result = Promise.resolve({
      content: { ...fixture, headline: '', highlights: [], experience: [], email: '', titles: ['One', 'Two'] },
      source: 'live',
      revision: 1,
      updatedAt: null,
    });
    await render('/');
    await waitFor(() => container.querySelector('.hero') !== null, 'home');
    expect(container.querySelector('.hero-headline')).toBeNull();
    expect(container.querySelector('.highlights')).toBeNull();
    expect(container.querySelector('.timeline')).toBeNull();
    expect(container.querySelector('.contact-email')).toBeNull();
    expect(container.querySelectorAll('.rotating-item')).toHaveLength(2);
    expect(container.querySelector('.rotating .sr-only')!.textContent).toBe('One, Two');
  });

  it('Work: one card per project, own image or a generated cover, buttons only for links', async () => {
    await render('/project');
    await waitFor(() => container.querySelectorAll('.project-card').length === 4, 'project cards');
    const cards = [...container.querySelectorAll('.project-card')];
    expect(cards.map((c) => c.querySelector('.project-title')!.textContent)).toEqual(['Project One', 'Project Two', 'Project Three', 'Project Four']);
    expect(cards[0].querySelector('img')!.getAttribute('src')).toBe('https://img.example/one.png');
    expect(cards[1].querySelector('img')).toBeNull();
    expect(cards[1].querySelector('.project-placeholder')!.textContent).toBe('PT');
    expect(cards[0].querySelectorAll('a')).toHaveLength(1);
    expect(cards[0].querySelector('a')!.textContent).toContain('Source');
    expect(cards[1].querySelectorAll('a')).toHaveLength(1);
    expect(cards[1].querySelector('a')!.textContent).toContain('Live');
    expect(cards[2].querySelectorAll('a')).toHaveLength(0);
    expect(container.querySelector('nav a[href="/project"]')!.getAttribute('aria-current')).toBe('page');
  });

  it('About: text, card, hobbies, experience, icon grids with names, GitHub calendar when enabled', async () => {
    await render('/about');
    await waitFor(() => container.querySelectorAll('.tech-icons').length === 4, 'skill and tool icons');
    expect(container.querySelector('h1')!.textContent).toBe('About me');
    expect(text()).toContain('First paragraph.');
    expect(container.querySelector('.about-card-name')!.textContent).toBe('Fix Ture');
    expect(text()).toContain('Testville');
    expect(text()).toContain('Testing things');
    expect(text()).toContain('Studied fixtures.');
    expect([...container.querySelectorAll('.about-activity')].map((li) => li.textContent!.trim())).toEqual(['Testing', 'Mocking']);
    expect(text()).toContain('"Quote here"');
    expect(container.querySelector('.blockquote-footer')!.textContent).toBe('Fix');
    expect(container.querySelectorAll('.job')).toHaveLength(2);
    expect([...container.querySelectorAll('.tech-icons')].map((c) => c.textContent)).toEqual(['React', 'Redis', 'Go', 'Postman']);
    await waitFor(() => container.querySelector('[data-testid="calendar"]') !== null, 'GitHub calendar');
    expect(container.querySelector('[data-testid="calendar"]')!.textContent).toBe('fixture-user');
  });

  it('an unknown route goes to Home', async () => {
    await render('/nope/really');
    await waitFor(() => container.querySelector('.hero') !== null, 'home');
  });

  it('the mobile menu opens with the toggle and closes on navigation', async () => {
    await render('/');
    await waitFor(() => container.querySelector('.nav-toggle') !== null, 'navbar');
    const toggle = container.querySelector<HTMLButtonElement>('.nav-toggle')!;
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    await act(async () => toggle.click());
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(container.querySelector('.nav-menu.is-open')).not.toBeNull();
    await act(async () => container.querySelector<HTMLAnchorElement>('nav a[href="/about"]')!.click());
    await waitFor(() => container.querySelector('.about-card') !== null, 'about');
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(container.querySelector('.nav-menu.is-open')).toBeNull();
  });

  it('keeps the preloader until the content is ready, then applies background updates', async () => {
    let resolve: (l: LoadedContent) => void = () => {};
    loader.result = new Promise((r) => (resolve = r));
    await render('/about');
    expect(container.querySelector('.preloader')).not.toBeNull();
    expect(container.querySelector('nav')).toBeNull();

    await act(async () => resolve({ content: { ...fixture, showGithubProfile: false }, source: 'cache', revision: 2, updatedAt: null }));
    expect(container.querySelector('.preloader')).toBeNull();
    expect(container.querySelector('nav')).not.toBeNull();
    expect(container.querySelector('[data-testid="calendar"]')).toBeNull();

    await act(async () =>
      loader.onUpdate!({ content: { ...fixture, documentTitle: 'Updated', aboutCard: { ...fixture.aboutCard, location: 'Newtown' } }, source: 'live', revision: 4, updatedAt: null }),
    );
    expect(text()).toContain('Newtown');
    expect(document.title).toBe('Updated');
  });

  it('shows a short message if even the bundled content is broken', async () => {
    loader.result = Promise.reject(new Error('broken'));
    await render('/');
    await waitFor(() => container.querySelector('[role="alert"]') !== null, 'error message');
    expect(container.querySelector('.preloader')).toBeNull();
  });

  describe('Resume', () => {
    const resumeLink = () => container.querySelector('nav a[href="/resume"]');

    it('the navbar shows the Resume link only when the script reports a resume', async () => {
      await render('/');
      await waitFor(() => server.calls.includes('portfolioResumeInfo'), 'info request');
      await act(async () => {});
      expect(container.querySelector('nav')).not.toBeNull();
      expect(resumeLink()).toBeNull();
      await act(async () => setResumeInfo(resumeInfo));
      expect(resumeLink()!.textContent).toContain('Resume');
      expect(JSON.parse(localStorage.getItem(INFO_CACHE_KEY)!).resume).toEqual(resumeInfo);
      await act(async () => setResumeInfo(null));
      expect(resumeLink()).toBeNull();
    });

    it('asks for the info once and shows the link from the reply', async () => {
      server.resume = resumeInfo;
      await render('/');
      await waitFor(() => resumeLink() !== null, 'resume link');
      expect(server.calls).toEqual(['portfolioResumeInfo']);
    });

    it('shows the link at once from the saved info while the script is slow', async () => {
      localStorage.setItem(INFO_CACHE_KEY, JSON.stringify({ v: 1, resume: resumeInfo }));
      server.hold = true;
      await render('/');
      await waitFor(() => resumeLink() !== null, 'resume link');
    });

    it('#/resume without a resume: a friendly message and a link home', async () => {
      await render('/resume');
      await waitFor(() => text().includes('No resume yet'), 'no-resume message');
      const home = container.querySelector<HTMLAnchorElement>('.resume-message a')!;
      expect(home.getAttribute('href')).toBe('/');
      expect(container.querySelector('.resume-actions')).toBeNull();
      expect(server.calls).not.toContain('portfolioResume');
    });

    it('#/resume always shows "Apps I\'ve built" with a link to the apps list', async () => {
      await render('/resume');
      await waitFor(() => text().includes('No resume yet'), 'no-resume message');
      const section = container.querySelector('.apps-showcase')!;
      expect(section.textContent).toContain('Music Hooks');
      expect(section.textContent).toContain('10+ apps');
      expect(section.textContent).not.toMatch(/React|TypeScript|GitHub Pages|Google|Apps Script|Drive|WebRTC|Whisper|Excalidraw/);
      const cta = section.querySelector<HTMLAnchorElement>('a.apps-showcase-cta')!;
      expect(cta.getAttribute('href')).toBe('../');
      expect(cta.textContent).toContain('Browse all apps');
    });

    it('#/resume shows the spinner while loading', async () => {
      server.hold = true;
      await render('/resume');
      await waitFor(() => container.querySelector('.resume-section') !== null, 'resume page');
      await waitFor(() => container.querySelector('.resume-loading[role="status"]') !== null, 'spinner');
      expect(text()).not.toContain('No resume yet');
    });

    it('#/resume: network error with Try again, then the pages, Download and Open', async () => {
      server.down = true;
      await render('/resume');
      await waitFor(() => container.querySelector('[role="alert"]') !== null, 'error message');
      expect(text()).toContain('Check your connection');
      expect(server.calls).toEqual(['portfolioResumeInfo', 'portfolioResume']);

      server.down = false;
      server.resume = resumeInfo;
      const retry = [...container.querySelectorAll('button')].find((b) => b.textContent === 'Try again')!;
      await act(async () => retry.click());
      await waitFor(() => container.querySelectorAll('canvas.resume-page').length === 2, 'two pages');
      const pages = [...container.querySelectorAll('canvas.resume-page')];
      expect(pages.map((c) => c.getAttribute('aria-label'))).toEqual(['Resume page 1 of 2', 'Resume page 2 of 2']);
      const [download, open] = [...container.querySelectorAll<HTMLAnchorElement>('.resume-actions a')];
      expect(download.getAttribute('download')).toBe('Fix Resume.pdf');
      expect(download.getAttribute('href')).toBe('blob:fixture');
      expect(open.getAttribute('target')).toBe('_blank');
      expect(open.getAttribute('href')).toBe('blob:fixture');
      expect(container.querySelector('.resume-loading')).toBeNull();
      expect(resumeLink()).not.toBeNull();
    });

    it('#/resume keeps the PDF in memory: coming back does not download it again', async () => {
      server.resume = resumeInfo;
      await render('/resume');
      await waitFor(() => container.querySelectorAll('canvas.resume-page').length === 2, 'two pages');
      const homeLink = [...container.querySelectorAll<HTMLAnchorElement>('nav a[href="/"]')].find((a) => a.textContent!.includes('Home'))!;
      await act(async () => homeLink.click());
      await waitFor(() => container.querySelector('.hero') !== null, 'home');
      expect(container.querySelector('canvas.resume-page')).toBeNull();
      await act(async () => (resumeLink() as HTMLAnchorElement).click());
      expect(container.querySelector('.resume-section .resume-loading')).toBeNull();
      await waitFor(() => container.querySelectorAll('canvas.resume-page').length === 2, 'two pages again');
      expect(server.calls.filter((a) => a === 'portfolioResume')).toHaveLength(1);
    });

    it('#/resume: a PDF that pdf.js cannot open shows the error', async () => {
      server.resume = resumeInfo;
      pdf.broken = true;
      await render('/resume');
      await waitFor(() => container.querySelector('[role="alert"]') !== null, 'error message');
      expect(text()).toContain('couldn’t be opened');
    });
  });
});
