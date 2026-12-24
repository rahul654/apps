import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { applySeo, buildSeo, loadPrerenderContent, type Seo } from './scripts/prerender';
import bundledContent from './src/data/content.json';
import { DEFAULT_SCRIPT_URL, SEO_ALUMNI_OF, SEO_DESCRIPTION, SITE_URL } from './src/site';

// pdf.js (Resume page) fetches font data, CMaps, ICC profiles and WebAssembly decoders on demand.
// Copy them into dist/pdfjs/ at build time and serve them from node_modules in dev, so lib/pdf.ts
// points at them with a relative URL and nothing loads from a CDN.
const PDFJS_DIRS = ['cmaps', 'standard_fonts', 'iccs', 'wasm'];

function pdfjsAssets(): Plugin {
  const pkg = fileURLToPath(new URL('./node_modules/pdfjs-dist', import.meta.url));
  return {
    name: 'portfolio-pdfjs-assets',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const m = /\/pdfjs\/([a-z_]+)\/([^/?#]+)/.exec(req.url ?? '');
        const file = m && PDFJS_DIRS.includes(m[1]) ? join(pkg, m[1], decodeURIComponent(m[2])) : null;
        if (!file || !existsSync(file)) return next();
        res.setHeader('Content-Type', file.endsWith('.wasm') ? 'application/wasm' : 'application/octet-stream');
        res.end(readFileSync(file));
      });
    },
    generateBundle() {
      for (const dir of PDFJS_DIRS) {
        for (const name of readdirSync(join(pkg, dir))) {
          this.emitFile({ type: 'asset', fileName: `pdfjs/${dir}/${name}`, source: readFileSync(join(pkg, dir, name)) });
        }
      }
    },
  };
}

// Build only: title, meta/Open Graph tags, JSON-LD and a static snapshot of the content in dist/index.html,
// plus dist/sitemap.xml (scripts/prerender.ts). PORTFOLIO_PRERENDER_LIVE=1 uses the script's live content,
// falling back to the bundled content.json on any failure; one line says which was used.
function seoPrerender(): Plugin {
  let seo: Seo | null = null;
  return {
    name: 'portfolio-seo',
    apply: 'build',
    async configResolved(config) {
      const loaded = await loadPrerenderContent({
        live: process.env.PORTFOLIO_PRERENDER_LIVE === '1',
        url: process.env.VITE_PORTFOLIO_CONTENT_URL || DEFAULT_SCRIPT_URL,
        bundled: bundledContent,
      });
      seo = buildSeo(loaded.content, {
        siteUrl: SITE_URL,
        buildDate: new Date().toISOString().slice(0, 10),
        description: SEO_DESCRIPTION,
        alumniOf: SEO_ALUMNI_OF,
      });
      config.logger.info(`portfolio SEO snapshot: ${loaded.source} content (${loaded.note})`);
    },
    transformIndexHtml: {
      order: 'post',
      handler(html) {
        if (!seo) throw new Error('portfolio-seo: content not loaded');
        return applySeo(html, seo);
      },
    },
    generateBundle() {
      if (seo) this.emitFile({ type: 'asset', fileName: 'sitemap.xml', source: seo.sitemapXml });
    },
  };
}

// `base: './'` keeps asset URLs relative so the build works under /apps/portfolio/ or any other path.
// Routing uses HashRouter: GitHub Pages has no SPA fallback.
export default defineConfig({
  base: './',
  plugins: [react(), pdfjsAssets(), seoPrerender()],
  build: {
    // The react-icons set chunks are large by nature (Simple Icons ≈ 4.8 MB) and load only when used.
    chunkSizeWarningLimit: 5000,
    rollupOptions: {
      output: {
        // Name the lazily loaded react-icons sets (lib/icons.ts) "icons-<set>" so they're easy to spot.
        // Only the file name: manualChunks would also pull React into the first icon chunk.
        chunkFileNames(chunk) {
          const set = /node_modules\/react-icons\/(di|si|tb|ai|fa)\//.exec(chunk.facadeModuleId ?? '');
          return set ? `assets/icons-${set[1]}-[hash].js` : 'assets/[name]-[hash].js';
        },
      },
    },
  },
  // 4325–4328 apiclient tests, 4331 drop, 4332 files dev, 4335/4336 mocks, 4337 music, 4339 admin mock.
  server: { port: 4340, strictPort: true },
  preview: { port: 4340, strictPort: true },
  test: { environment: 'node' },
});
