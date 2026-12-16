import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import bundled from '../src/data/content.json';
import { parseContent } from '../src/lib/contentSchema';
import type { Content } from '../src/types';
import {
  applySeo,
  buildJsonLd,
  buildSeo,
  DESCRIPTION_MAX,
  escapeHtml,
  jsonForScript,
  loadPrerenderContent,
  metaDescription,
  schoolName,
} from './prerender';
import { SEO_ALUMNI_OF, SEO_DESCRIPTION } from '../src/site';

const SITE = 'https://rahul654.github.io/apps/portfolio/';
const OPTS = { siteUrl: SITE, buildDate: '2026-12-11' };
const content = (): Content => parseContent(structuredClone(bundled));
const template = readFileSync(new URL('../index.html', import.meta.url), 'utf8');

function jsonLdOf(html: string): Record<string, unknown> {
  const m = /<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(html);
  if (!m) throw new Error('no JSON-LD');
  return JSON.parse(m[1]) as Record<string, unknown>;
}

describe('buildSeo with the bundled content', () => {
  const seo = buildSeo(content(), OPTS);
  const html = applySeo(template, seo);

  it('title and description', () => {
    expect(seo.title).toBe('Rahul Gupta – Senior Software Engineer | Ex-Reliance Nippon Life Insurance');
    expect(seo.description.length).toBeLessThanOrEqual(DESCRIPTION_MAX);
    expect(seo.description).toBe(
      "I'm a Senior Software Engineer at Vernost, building payments and flights. Before that I was Technical Manager at Reliance Nippon Life Insurance (RNLIC).",
    );
    expect(html).toContain('<title>Rahul Gupta – Senior Software Engineer | Ex-Reliance Nippon Life Insurance</title>');
    expect(html).toContain(`<meta name="description" content="I&#39;m a Senior Software Engineer at Vernost, building payments and flights. Before that I was Technical Manager at Reliance Nippon Life Insurance (RNLIC).`);
    expect(html.match(/<title>/g)).toHaveLength(1);
  });

  it('canonical, Open Graph and Twitter tags', () => {
    expect(html).toContain(`<link rel="canonical" href="${SITE}" />`);
    expect(html).toContain(`<meta property="og:url" content="${SITE}" />`);
    expect(html).toContain('<meta property="og:title" content="Rahul Gupta – Senior Software Engineer | Ex-Reliance Nippon Life Insurance" />');
    expect(html).toContain('<meta property="og:type" content="profile" />');
    expect(html).toContain('<meta name="twitter:card" content="summary" />');
  });

  it('JSON-LD Person and WebSite', () => {
    const ld = jsonLdOf(html);
    expect(ld).toEqual(seo.jsonLd);
    const [person, site] = ld['@graph'] as Record<string, unknown>[];
    expect(person).toMatchObject({
      '@type': 'Person',
      name: 'Rahul Gupta',
      jobTitle: 'Senior Software Engineer',
      url: SITE,
      worksFor: { '@type': 'Organization', name: 'Vernost' },
      alumniOf: { '@type': 'EducationalOrganization', name: 'Atharva College of Engineering' },
      address: { '@type': 'PostalAddress', addressLocality: 'Mumbai', addressCountry: 'India' },
    });
    expect(person.sameAs).toEqual(['https://github.com/rahul654', 'https://www.linkedin.com/in/rahul-gupta-developer/']);
    expect(person).not.toHaveProperty('email');
    expect(person.knowsAbout).toContain('JavaScript');
    expect(site).toMatchObject({ '@type': 'WebSite', url: SITE, author: { '@id': `${SITE}#person` } });
  });

  it('the search focus (site.ts) replaces the description and adds former employers to alumniOf', () => {
    const focused = buildSeo(content(), { ...OPTS, description: SEO_DESCRIPTION, alumniOf: SEO_ALUMNI_OF });
    expect(focused.description).toBe(SEO_DESCRIPTION);
    expect(focused.description.length).toBeLessThanOrEqual(DESCRIPTION_MAX);
    expect(focused.description).toMatch(/^Rahul Gupta\b.*\bReliance\b/);
    const page = applySeo(template, focused);
    expect(page).toContain(`<meta name="description" content="${escapeHtml(SEO_DESCRIPTION)}" />`);
    expect(page).toContain(`<meta property="og:description" content="${escapeHtml(SEO_DESCRIPTION)}" />`);
    const [person] = jsonLdOf(page)['@graph'] as Record<string, unknown>[];
    expect(person.alumniOf).toEqual([
      { '@type': 'Organization', name: 'Reliance Nippon Life Insurance' },
      { '@type': 'EducationalOrganization', name: 'Atharva College of Engineering' },
    ]);
    expect(buildSeo(content(), { ...OPTS, description: 'x '.repeat(200) }).description.length).toBeLessThanOrEqual(DESCRIPTION_MAX);
    expect(buildSeo(content(), { ...OPTS, description: '  ' }).description).toBe(seo.description);
  });

  it('a readable snapshot inside #root', () => {
    const root = /<div id="root">([\s\S]*)<\/div>\s*<script/.exec(html)![1];
    expect(root).toContain('<h1>Rahul Gupta</h1>');
    expect(root).toContain('I build products end to end');
    expect(root).toContain('<h3>Senior Software Engineer at Vernost</h3>');
    expect(root).toContain('<h3>Technical Manager at Reliance Nippon Life Insurance</h3>');
    expect(root).toContain('<li>Instant KYC and PAN verification through DigiLocker and NSDL; EPFO, ITR and Account Aggregator integrations.</li>');
    expect(root).toContain('JavaScript, React, Node.js');
    expect(root).toContain('<h3>Tools</h3><p>VS Code, Postman, Slack, Vercel, macOS, Jenkins, SonarQube</p>');
    expect(root).toContain('<h3>Personal Apps Suite</h3>');
    expect(root).toContain('<a href="https://rahul654.github.io/apps/" rel="noopener">Live</a>');
    expect(root).not.toContain('>Source</a>');
    expect(root).not.toContain('Next.js Showcase');
    expect(root).toContain('<strong>5+</strong> years shipping production web and mobile software');
    expect(root).toContain('<a href="https://www.linkedin.com/in/rahul-gupta-developer/" rel="me noopener">LinkedIn</a>');
    expect(root).toContain('Copyright © 2026');
    expect(root).not.toContain('style="display:none"');
    expect(html).toContain('<script type="module" src="/src/main.tsx"></script>');
  });

  it('a sitemap with the content date', () => {
    expect(seo.sitemapXml).toContain(`<loc>${SITE}</loc><lastmod>2026-12-11</lastmod>`);
    expect(seo.sitemapXml.startsWith('<?xml version="1.0" encoding="UTF-8"?>')).toBe(true);
  });
});

describe('escaping', () => {
  it('escapes HTML text and attributes', () => {
    expect(escapeHtml(`<a href="x">'&'</a>`)).toBe('&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;');
  });

  it('JSON for a script body cannot close the script', () => {
    const out = jsonForScript({ s: '</script><script>alert(1)</script> <!-- & \u2028' });
    expect(out).not.toMatch(/<|>|&|\u2028/);
    expect(JSON.parse(out)).toEqual({ s: '</script><script>alert(1)</script> <!-- & \u2028' });
  });

  it('hostile content stays text everywhere', () => {
    const c = content();
    c.documentTitle = '</title><script>alert(1)</script>';
    c.headline = '"><img src=x onerror=alert(1)>';
    c.aboutCard.fullname = '<b>Eve</b>';
    c.projects[0].title = '</script><script>alert(2)</script>';
    c.projects[0].demoLink = 'https://x.example/?a="><script>';
    const html = applySeo(template, buildSeo(c, OPTS));
    expect(html).not.toContain('<script>alert');
    expect(html).not.toContain('<img src=x');
    expect(html).not.toContain('<b>Eve</b>');
    expect(html).toContain('<title>&lt;/title&gt;&lt;script&gt;alert(1)&lt;/script&gt;</title>');
    expect(html).toContain('href="https://x.example/?a=&quot;&gt;&lt;script&gt;"');
    expect((jsonLdOf(html)['@graph'] as Record<string, unknown>[])[0].name).toBe('<b>Eve</b>');
  });
});

describe('content without the optional fields (older live content)', () => {
  const old = (): Content => {
    const d = structuredClone(bundled) as Record<string, unknown>;
    delete d.headline;
    delete d.highlights;
    delete d.experience;
    delete d.email;
    return parseContent(d);
  };

  it('still builds a full page: no worksFor, description from the job line', () => {
    const seo = buildSeo(old(), OPTS);
    const person = (seo.jsonLd['@graph'] as Record<string, unknown>[])[0];
    expect(person).not.toHaveProperty('worksFor');
    expect(person).not.toHaveProperty('description');
    expect(seo.description).toMatch(/^I'm a Senior Software Engineer at Vernost/);
    expect(seo.snapshotHtml).not.toContain('<h2>Experience</h2>');
    expect(seo.snapshotHtml).not.toContain('seo-highlights');
  });

  it('description falls back to name and title, and long text is cut at a word', () => {
    const c = old();
    c.aboutCard.employment = '';
    expect(metaDescription(c)).toBe('Rahul Gupta – Senior Software Engineer');
    c.headline = 'word '.repeat(60);
    const d = metaDescription(c);
    expect(d.length).toBeLessThanOrEqual(DESCRIPTION_MAX);
    expect(d.endsWith('word…')).toBe(true);
  });

  it('e-mail goes into JSON-LD and the contact list', () => {
    const c = old();
    c.email = 'rahul@example.com';
    const seo = buildSeo(c, OPTS);
    expect((seo.jsonLd['@graph'] as Record<string, unknown>[])[0].email).toBe('mailto:rahul@example.com');
    expect(seo.snapshotHtml).toContain('<a href="mailto:rahul@example.com">rahul@example.com</a>');
  });

  it('sitemap uses the build date when the content has no date', () => {
    const c = old();
    c.updatedAt = '';
    expect(buildSeo(c, OPTS).sitemapXml).toContain('<lastmod>2026-12-11</lastmod>');
  });
});

describe('helpers', () => {
  it('schoolName reads "… from <school>, …"', () => {
    expect(schoolName('I have completed B.Tech from Atharva College of Engineering, Mumbai, India')).toBe('Atharva College of Engineering');
    expect(schoolName('Self-taught')).toBeNull();
  });

  it('sameAs keeps only http(s) links, each once', () => {
    const c = content();
    c.footer.footerSocialDetails = [
      { socialLink: '', socialIconType: 'AiFillGithub' },
      { socialLink: 'https://a.example/', socialIconType: 'AiFillGithub' },
      { socialLink: 'https://a.example/', socialIconType: 'AiOutlineTwitter' },
    ];
    c.githubProfile = 'https://a.example/';
    expect((buildJsonLd(c, SITE)['@graph'] as Record<string, unknown>[])[0].sameAs).toEqual(['https://a.example/']);
  });

  it('applySeo refuses a template without a title or an empty root', () => {
    const seo = buildSeo(content(), OPTS);
    expect(() => applySeo('<html><head></head><body><div id="root"></div></body></html>', seo)).toThrow(/<title>/);
    expect(() => applySeo('<title>x</title><div id="root">x</div>', seo)).toThrow(/root/);
  });
});

describe('loadPrerenderContent', () => {
  const live = { ...structuredClone(bundled), documentTitle: 'Live title' };
  const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

  it('uses the bundled file unless asked for live content', async () => {
    const fetchImpl = vi.fn();
    const r = await loadPrerenderContent({ live: false, url: 'https://s.example/exec', bundled, fetchImpl });
    expect(r).toMatchObject({ source: 'bundled', note: 'PORTFOLIO_PRERENDER_LIVE is not 1' });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('live: POSTs portfolioContent as text/plain and validates the reply', async () => {
    const fetchImpl = vi.fn(async (_url: string | URL | Request, _init?: RequestInit) => reply({ ok: true, revision: 7, content: live }));
    const r = await loadPrerenderContent({ live: true, url: 'https://s.example/exec', bundled, fetchImpl });
    expect(r.source).toBe('live');
    expect(r.note).toBe('revision 7');
    expect(r.content.documentTitle).toBe('Live title');
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe('https://s.example/exec');
    expect(init).toMatchObject({ method: 'POST', body: '{"action":"portfolioContent"}' });
    expect((init!.headers as Record<string, string>)['Content-Type']).toMatch(/^text\/plain/);
  });

  it('live: falls back to the bundled file on no content, bad content, an error reply, HTTP errors, network errors and timeouts', async () => {
    const cases: [() => Promise<Response>, RegExp][] = [
      [async () => reply({ ok: true, revision: 0, content: null }), /no content yet/],
      [async () => reply({ ok: true, revision: 1, content: { ...live, version: 2 } }), /invalid at content.version/],
      [async () => reply({ ok: false, error: 'server' }), /replied "server"/],
      [async () => reply({}, 500), /HTTP 500/],
      [async () => Promise.reject(new TypeError('fetch failed')), /fetch failed/],
    ];
    for (const [answer, note] of cases) {
      const r = await loadPrerenderContent({ live: true, url: 'https://s.example/exec', bundled, fetchImpl: vi.fn(answer) });
      expect(r.source).toBe('bundled');
      expect(r.note).toMatch(note);
      expect(r.content.documentTitle).toBe(bundled.documentTitle);
    }
    const hang = vi.fn(
      (_url: string | URL | Request, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => init!.signal!.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')))),
    );
    const r = await loadPrerenderContent({ live: true, url: 'https://s.example/exec', bundled, fetchImpl: hang, timeoutMs: 20 });
    expect(r).toMatchObject({ source: 'bundled', note: 'live content failed: no reply within 0.02 s' });
  });
});
