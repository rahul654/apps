# Home page open without the site password; portfolio points to the apps

- **Before:** `/apps/` (the list of apps) showed the site-password lock screen like every gated app.
- **After:** `scripts/build-site.mjs` adds the gate only to app pages outside `PUBLIC_APPS`. The home page and 404.html are never gated; each locked app still asks for the password when it's opened, and the home page's cards say which ones do ("Site password" badge).
- **Why:** the list itself shows nothing private, and the portfolio now sends visitors there (Resume page section "Apps I've built" and the "Apps" project card).
- **Portfolio side:** `portfolio/src/components/Resume/AppsShowcase.tsx` (static list of the apps + "Browse all apps" → `../`, relative so a repo rename keeps working); the "Apps" project was added first in the portfolio content (live revision 6, the bundled `portfolio/src/data/content.json` and `admin/src/data/portfolio-seed.json`).

## History

- 2026-12-11: Home page ungated; Apps section on the portfolio's Resume page; Apps project card.
