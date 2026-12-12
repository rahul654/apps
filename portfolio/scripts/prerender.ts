/**
 * Build-time SEO for the portfolio (used by the `portfolio-seo` plugin in vite.config.ts). The page itself
 * stays dynamic: it loads its content at run time and React replaces everything inside #root on mount.
 * What this adds to dist/index.html, from one copy of the content:
 * - <title>, meta description, canonical link, Open Graph / Twitter tags and JSON-LD (Person + WebSite);
 * - a readable static snapshot of the content inside <div id="root">, for crawlers and visitors without JS;
 * - dist/sitemap.xml with the page's URL.
 * Every value from the content is escaped here (HTML text, attributes and the JSON-LD script body).
 */
import { parseContent } from '../src/lib/contentSchema';
import { experienceMeta, iconLabel, socialLabel } from '../src/lib/labels';
import type { Content } from '../src/types';

export const DESCRIPTION_MAX = 160;
export const LIVE_TIMEOUT_MS = 15_000;

export interface SeoOptions {
  /** The canonical URL of the page, ending in "/". */
  siteUrl: string;
  /** YYYY-MM-DD; used for the sitemap's lastmod when the content has no date, and the footer year. */
  buildDate: string;
  /** Search-focused meta description; replaces the one built from the content when non-empty (cut to 160 characters). */
  description?: string;
  /** Former employers for JSON-LD `alumniOf` (next to the school), so the page matches searches for name + company. */
  alumniOf?: readonly string[];
}

export interface Seo {
  title: string;
  description: string;
  /** Tags that replace the template's <title>. */
  headHtml: string;
  /** Goes inside <div id="root">. */
  snapshotHtml: string;
  jsonLd: Record<string, unknown>;
  sitemapXml: string;
}

const HTML_ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

/** Safe for HTML text and for double- or single-quoted attribute values. */
export function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (c) => HTML_ESCAPES[c]);
}

/** JSON for a <script> body: no "</script>", "<!--" or line separators can end or confuse it. */
export function jsonForScript(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

function clean(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

function sentence(text: string): string {
  const t = clean(text);
  return t && !/[.!?…]$/.test(t) ? `${t}.` : t;
}

function truncate(text: string, max: number): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max - 1);
  const atWord = cut.slice(0, Math.max(cut.lastIndexOf(' '), 1));
  return `${atWord.replace(/[\s,;:.–—-]+$/, '')}…`;
}

export function fullName(content: Content): string {
  return clean(content.aboutCard.fullname) || clean(content.aboutCard.name) || clean(content.documentTitle);
}

export function firstTitle(content: Content): string {
  return clean(content.titles.find((t) => t.trim() !== '') ?? '');
}

/**
 * The meta description (≤ 160 characters) from the headline and the current-job line: both when they fit,
 * else the job line alone (it names the role and the employer), else the headline, else a cut-down join.
 */
export function metaDescription(content: Content): string {
  const headline = sentence(content.headline);
  const employment = sentence(content.aboutCard.employment);
  const candidates = [[headline, employment].filter(Boolean).join(' '), employment, headline].filter(Boolean);
  const fits = candidates.find((c) => c.length <= DESCRIPTION_MAX);
  if (fits) return fits;
  if (candidates.length > 0) return truncate(candidates[0], DESCRIPTION_MAX);
  return truncate([fullName(content), firstTitle(content)].filter(Boolean).join(' – '), DESCRIPTION_MAX);
}

/** "I have completed B.Tech from Atharva College of Engineering, Mumbai, India" → "Atharva College of Engineering". */
export function schoolName(education: string): string | null {
  const m = /\bfrom\s+([^,.;]+)/i.exec(education);
  const name = m ? clean(m[1]) : '';
  return name.length >= 3 ? name : null;
}

/** Social links and the GitHub profile: http(s) only, each URL once, in content order. */
export function profileLinks(content: Content): { url: string; label: string }[] {
  const seen = new Set<string>();
  const out: { url: string; label: string }[] = [];
  const add = (url: string, label: string) => {
    if (!/^https?:\/\//.test(url) || seen.has(url)) return;
    seen.add(url);
    out.push({ url, label });
  };
  for (const s of content.footer.footerSocialDetails) add(s.socialLink, socialLabel(s.socialIconType));
  add(content.githubProfile, 'GitHub');
  return out;
}

export function buildJsonLd(content: Content, siteUrl: string, formerEmployers: readonly string[] = []): Record<string, unknown> {
  const name = fullName(content);
  const person: Record<string, unknown> = { '@type': 'Person', '@id': `${siteUrl}#person`, name, url: siteUrl };
  const jobTitle = firstTitle(content);
  if (jobTitle) person.jobTitle = jobTitle;
  if (clean(content.headline)) person.description = clean(content.headline);
  const company = content.experience[0]?.company.trim();
  if (company) person.worksFor = { '@type': 'Organization', name: company };
  const alumni: Record<string, unknown>[] = formerEmployers.map(clean).filter(Boolean).map((name) => ({ '@type': 'Organization', name }));
  const school = schoolName(content.aboutCard.education);
  if (school) alumni.push({ '@type': 'EducationalOrganization', name: school });
  if (alumni.length === 1) person.alumniOf = alumni[0];
  else if (alumni.length > 1) person.alumniOf = alumni;
  const [locality, ...rest] = content.aboutCard.location.split(',').map(clean).filter(Boolean);
  if (locality) {
    const address: Record<string, unknown> = { '@type': 'PostalAddress', addressLocality: locality };
    if (rest.length > 0) address.addressCountry = rest[rest.length - 1];
    person.address = address;
  }
  if (content.email) person.email = `mailto:${content.email}`;
  const sameAs = profileLinks(content).map((l) => l.url);
  if (sameAs.length > 0) person.sameAs = sameAs;
  const knowsAbout = [...new Set(content.skillsetIconName.map(iconLabel))];
  if (knowsAbout.length > 0) person.knowsAbout = knowsAbout;
  return {
    '@context': 'https://schema.org',
    '@graph': [
      person,
      { '@type': 'WebSite', '@id': `${siteUrl}#website`, url: siteUrl, name: clean(content.documentTitle) || name, inLanguage: 'en', author: { '@id': `${siteUrl}#person` } },
    ],
  };
}

const e = escapeHtml;

function link(url: string, text: string, rel = 'noopener'): string {
  return `<a href="${e(url)}" rel="${rel}">${e(text)}</a>`;
}

/** The static snapshot: the same content as the app's pages, as plain semantic HTML (styled by .seo-snapshot in the app CSS). */
export function buildSnapshot(content: Content, buildDate: string): string {
  const name = fullName(content);
  const title = firstTitle(content);
  const location = clean(content.aboutCard.location);
  const out: string[] = ['<div class="seo-snapshot">', '<header class="seo-hero">'];
  const eyebrow = [title, location].filter(Boolean).join(' · ');
  if (eyebrow) out.push(`<p class="seo-eyebrow">${e(eyebrow)}</p>`);
  out.push(`<h1>${e(name)}</h1>`);
  if (clean(content.headline)) out.push(`<p class="seo-lead">${e(clean(content.headline))}</p>`);
  const titles = content.titles.map(clean).filter(Boolean);
  if (titles.length > 1) out.push(`<p class="seo-titles">${titles.map(e).join(' · ')}</p>`);
  if (content.highlights.length > 0) {
    out.push('<ul class="seo-highlights">');
    for (const h of content.highlights) out.push(`<li><strong>${e(h.value)}</strong> ${e(h.label)}</li>`);
    out.push('</ul>');
  }
  out.push('</header>');

  out.push('<section><h2>About</h2>');
  for (const p of content.home2.detailsAboutMe.map(clean).filter(Boolean)) out.push(`<p>${e(p)}</p>`);
  for (const p of [content.aboutCard.employment, content.aboutCard.education].map(clean).filter(Boolean)) out.push(`<p>${e(p)}</p>`);
  const hobbies = content.aboutCard.hobbieslist.map(clean).filter(Boolean);
  if (hobbies.length > 0) out.push(`<p>Outside work: ${e(hobbies.join(', '))}.</p>`);
  out.push('</section>');

  if (content.experience.length > 0) {
    out.push('<section><h2>Experience</h2>');
    for (const x of content.experience) {
      out.push('<article>', `<h3>${e(clean(x.role))} · ${e(clean(x.company))}</h3>`);
      const meta = experienceMeta(x);
      if (meta) out.push(`<p class="seo-meta">${e(meta)}</p>`);
      if (clean(x.summary)) out.push(`<p>${e(clean(x.summary))}</p>`);
      const points = x.points.map(clean).filter(Boolean);
      if (points.length > 0) out.push(`<ul>${points.map((p) => `<li>${e(p)}</li>`).join('')}</ul>`);
      out.push('</article>');
    }
    out.push('</section>');
  }

  const skills = [...new Set(content.skillsetIconName.map(iconLabel))];
  const tools = [...new Set(content.toolsSkillsetIconName.map(iconLabel))];
  if (skills.length > 0 || tools.length > 0) {
    out.push('<section><h2>Skills</h2>');
    if (skills.length > 0) out.push(`<p>${e(skills.join(', '))}</p>`);
    if (tools.length > 0) out.push(`<h3>Tools</h3><p>${e(tools.join(', '))}</p>`);
    out.push('</section>');
  }

  if (content.projects.length > 0) {
    out.push('<section><h2>Work</h2>');
    for (const p of content.projects) {
      out.push('<article>', `<h3>${e(clean(p.title))}</h3>`);
      if (clean(p.description)) out.push(`<p>${e(clean(p.description))}</p>`);
      const links = [p.demoLink ? link(p.demoLink, 'Live') : '', p.githubLink ? link(p.githubLink, 'Source') : ''].filter(Boolean);
      if (links.length > 0) out.push(`<p>${links.join(' · ')}</p>`);
      out.push('</article>');
    }
    out.push('</section>');
  }

  const contacts = profileLinks(content).map((l) => `<li>${link(l.url, l.label, 'me noopener')}</li>`);
  if (content.email) contacts.unshift(`<li><a href="mailto:${e(content.email)}">${e(content.email)}</a></li>`);
  out.push('<section><h2>Contact</h2>');
  if (contacts.length > 0) out.push(`<ul>${contacts.join('')}</ul>`);
  out.push(`<p>${link('../', 'Apps I’ve built')}</p>`, '</section>');

  const footer = [clean(content.footer.footerText), `${clean(content.footer.copyrightText)} ${buildDate.slice(0, 4)}`.trim()].filter(Boolean);
  out.push(`<footer>${footer.map((f) => `<p>${e(f)}</p>`).join('')}</footer>`, '</div>');
  return out.join('');
}

export function buildSitemap(siteUrl: string, lastmod: string): string {
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    `  <url><loc>${e(siteUrl)}</loc><lastmod>${e(lastmod)}</lastmod></url>`,
    '</urlset>',
    '',
  ].join('\n');
}

export function buildSeo(content: Content, { siteUrl, buildDate, description: focus = '', alumniOf = [] }: SeoOptions): Seo {
  const title = clean(content.documentTitle) || fullName(content);
  const description = clean(focus) ? truncate(clean(focus), DESCRIPTION_MAX) : metaDescription(content);
  const jsonLd = buildJsonLd(content, siteUrl, alumniOf);
  const name = fullName(content);
  const headHtml = [
    `<title>${e(title)}</title>`,
    `<meta name="description" content="${e(description)}" />`,
    `<meta name="author" content="${e(name)}" />`,
    `<link rel="canonical" href="${e(siteUrl)}" />`,
    `<meta property="og:type" content="profile" />`,
    `<meta property="og:site_name" content="${e(name)}" />`,
    `<meta property="og:title" content="${e(title)}" />`,
    `<meta property="og:description" content="${e(description)}" />`,
    `<meta property="og:url" content="${e(siteUrl)}" />`,
    `<meta name="twitter:card" content="summary" />`,
    `<meta name="twitter:title" content="${e(title)}" />`,
    `<meta name="twitter:description" content="${e(description)}" />`,
    `<script type="application/ld+json">${jsonForScript(jsonLd)}</script>`,
  ].join('\n    ');
  const lastmod = /^\d{4}-\d{2}-\d{2}/.test(content.updatedAt) ? content.updatedAt.slice(0, 10) : buildDate;
  return { title, description, headHtml, snapshotHtml: buildSnapshot(content, buildDate), jsonLd, sitemapXml: buildSitemap(siteUrl, lastmod) };
}

/** Writes the SEO tags and the snapshot into the built index.html; throws if the template changed shape. */
export function applySeo(html: string, seo: Seo): string {
  const titleTag = /<title>[\s\S]*?<\/title>/;
  const root = /<div id="root">\s*<\/div>/;
  if (!titleTag.test(html)) throw new Error('portfolio-seo: index.html has no <title> to replace');
  if (!root.test(html)) throw new Error('portfolio-seo: index.html has no empty <div id="root"></div>');
  return html.replace(titleTag, () => seo.headHtml).replace(root, () => `<div id="root">${seo.snapshotHtml}</div>`);
}

export interface PrerenderContent {
  content: Content;
  source: 'live' | 'bundled';
  /** Why the bundled file was used, or the live revision. */
  note: string;
}

export interface LoadPrerenderOptions {
  live: boolean;
  url: string;
  /** The bundled src/data/content.json. */
  bundled: unknown;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

async function fetchLive(url: string, fetchImpl: typeof fetch, timeoutMs: number): Promise<{ content: Content; revision: unknown }> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetchImpl(url, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action: 'portfolioContent' }),
      signal: ctrl.signal,
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const reply = (await res.json()) as Record<string, unknown> | null;
    if (!reply || reply.ok !== true) throw new Error(`the script replied ${JSON.stringify(reply?.error ?? reply)}`);
    if (reply.content == null) throw new Error('the script has no content yet');
    return { content: parseContent(reply.content), revision: reply.revision };
  } finally {
    clearTimeout(timer);
  }
}

/** The content for the snapshot: the script's (when `live`), else, or when that fails in any way, the bundled file. */
export async function loadPrerenderContent({ live, url, bundled, fetchImpl = globalThis.fetch, timeoutMs = LIVE_TIMEOUT_MS }: LoadPrerenderOptions): Promise<PrerenderContent> {
  if (live && url) {
    try {
      const { content, revision } = await fetchLive(url, fetchImpl, timeoutMs);
      return { content, source: 'live', note: `revision ${String(revision)}` };
    } catch (err) {
      const reason = err instanceof Error ? (err.name === 'AbortError' ? `no reply within ${timeoutMs / 1000} s` : err.message) : String(err);
      return { content: parseContent(bundled), source: 'bundled', note: `live content failed: ${reason}` };
    }
  }
  return { content: parseContent(bundled), source: 'bundled', note: live ? 'no script URL' : 'PORTFOLIO_PRERENDER_LIVE is not 1' };
}
