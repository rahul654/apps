# Admin area with Music and Portfolio editors

New app `admin/` (https://rahul654.github.io/apps/admin/): an admin area behind its own admin password, with two tools: **Music songs** (the Music Hooks song list) and **Portfolio** (all content of https://rahul654.github.io/apps/portfolio/). Before this the song list was only `music/src/data/catalog.json`, so every change needed a commit and deploy; now it lives in Google Drive and a save shows up on the Music page at once.

## Behaviour

- `#/`: login (admin password), then tool cards (`src/tools.ts`, which also feeds the top bar's tool pills). `#/music`: the editor.
- Editor: categories (add, rename, playlist id, delete, reorder), songs (add by YouTube URL or id, edit name/artist, move, delete, reorder, search), clips (start/end as m:ss, add/delete/reorder, preview player with "Set start/end = now"), Import/Export JSON, History with Restore, unsaved marker, Discard, Ctrl/⌘+S.
- New songs get `source: "manual"`, `heatmap: []` and one 30 s clip at 30% of the song; the YouTube player supplies duration and title, and videos that block embedding are refused.
- Songs are shown 30 at a time per category (`SONG_PAGE` in `components/music/SongList.tsx`) with "Load more (30 of 96)"; the whole list is still loaded and saved in one piece (needed for the revision check). Search looks through every song of the category and pages its matches. Moving a song past the last shown row extends the list so it stays in view, and focus stays on its move button. A save error that points at a song (even one not shown yet, or hidden by the search) clears that search, extends the list to it and focuses its Edit button behind the song editor, so closing the editor lands on the row (`SongReveal`, applied during render so it's in place before the dialog takes focus).
- Save validates the whole list in the browser (music's `parseCatalog` rules + `manual`), then sends it with `baseRevision`. A newer revision on the server gives "Changed elsewhere" instead of overwriting.
- Not behind the site password (`admin` is in `PUBLIC_APPS`); only the admin password protects it.

## Portfolio tool

- `#/portfolio`: one form for every field (title, home lines and about-me paragraphs, about card incl. current job, skill/tool icons, GitHub, footer and social links, projects with image previews), Import/Export JSON, History + Restore, conflict handling like Music. Icon pickers search the react-icons sets (di/si/tb for skills and tools, ai/fa for socials), loaded lazily; save checks every icon name exists.
- Sections in page order: General, Hero (headline + typewriter titles), Highlights, Home (about-me paragraphs), About card, Experience, Skills and tools, GitHub, Contact (email), Footer, Projects.
- **Hero / Highlights / Experience / Contact** (the four optional keys in PROTOCOL.md "Portfolio format additions"): `headline` (one line under the name), `highlights` (value ≤ 16 + label ≤ 80 characters, both required, at most 6: rows with add/remove/reorder, Add disabled at 6), `experience` (job cards newest first: role and company required, period/location/summary optional, up to 12 points edited as a list; Add job puts the new card at the top; Delete asks first; at most 20) and `email` ('' or name@domain.tld). Fields show their problem inline (required, too long, bad e-mail) and a refused save focuses the field, labelled e.g. "Experience 1 role", "Highlight 2 value", "Experience 1 point 3", "Email".
- `parsePortfolio` fills in the defaults (`''`, `[]`) when one of the four keys is missing, so content saved before them still loads, and the clean copy (and every save) always has all four. Edit helpers: `addHighlight`/`removeHighlight`/`moveHighlight`, `addExperience`/`removeExperience`/`moveExperience`, `addPoint`/`removePoint`/`movePoint` in `lib/portfolioEdit.ts` (`addItem` takes `{max, full, at}`); components `components/portfolio/Highlights.tsx` and `Experience.tsx`; `TextField` gained `email` and `max`, `TextList` gained `max`. `pathLabel` fills every `#` in a label with the next index.
- "Start from the current site" uses `src/data/portfolio-seed.json`, a copy of `portfolio/src/data/content.json`.
- **Resume card** (`components/portfolio/ResumeCard.tsx`, `store/resume.ts`, pure helpers `lib/resume.ts`; protocol: PROTOCOL.md "Portfolio resume"): shows the current PDF (name, size, updated time) or "No resume yet"; Upload PDF / Replace, Preview, View on site (`portfolio/#/resume`) and Delete (asks first). Uploads and deletes go to the script at once and are not part of the content's Save/unsaved state (the card says so). The browser checks name or type, the `%PDF-` header, empty files and the 5 MB limit before sending; base64 is built in 32 KB chunks (`bytesToBase64`) so large files don't overflow the stack. The script's `invalid-file` and `too-large` answers get their own wording; expired/changed/invalid logins end the session like every other call (`authedCall`). Preview opens a blank tab during the click (so popup blockers allow it), fetches `portfolioResume` and points the tab at a Blob URL; if the tab was blocked, an "Open the PDF" link appears.
- react-icons is pinned to 4.x to match the portfolio (5.4+ dropped two icons the content uses).

## Design

- Follows the apps design system (`docs/design-system.md`, "Nova"): its tokens are copied at the top of `src/index.css` (keep them identical to the doc), Inter from `@fontsource-variable/inter` (imported in `main.tsx`), light and dark via `prefers-color-scheme`.
- Top bar: sticky, blurred, gradient brand tile, tool pills (a scrollable row under the brand on ≤ 640 px), time left and Log out; it's hidden on the login screen, which is a centred card with a show/hide password button and inline error.
- Editor pages share `components/EditorChrome.tsx`: `EditorHeader` (breadcrumb, revision line, "Unsaved changes" chip, toolbar), `SaveBar` (fixed bottom bar with Discard/Save on ≤ 760 px while there are unsaved changes; the header's Save/Discard are hidden there), `Banner` and the loading skeleton.
- Icons are inline SVG (`components/Icon.tsx`, 1.75 px stroke); no emoji or text glyphs as UI icons. Dialogs become full-screen sheets on ≤ 640 px; confirm dialogs use a solid danger button.

## Backend

- Google Apps Script **apps-admin** (`apps-script/Code.gs`) in the owner's Google account, deployed as a web app (Execute as: Me, Who has access: Anyone). Contract: `apps-script/PROTOCOL.md`.
- `ADMIN_PASSWORD` in Script properties; tokens like the gate's (`<exp>.<password version>.<HMAC>`, 12 h; 30 wrong passwords in 10 min lock logins).
- Data: `music-catalog.json` in the private Drive folder `apps-admin` (never shared), revision counter, backups of every overwrite in `apps-admin/backups` (newest 20, older ones trashed). Reads are cached in CacheService by revision.
- Public actions `musicCatalog` and `portfolioContent` are what the Music and Portfolio pages read; every write needs a token.
- Stored documents are listed in `DOCUMENTS` in Code.gs (music, portfolio); each has its own file, revision, cache keys and backups (history and pruning per document).

## Code

- `src/lib/api.ts` (script calls with own timeout), `src/store/auth.ts` + `src/lib/session.ts` (session `admin:session:v1`), `src/store/music.ts` (working copy outside React, survives a re-login), `src/lib/edit.ts` (pure edit operations), `src/lib/catalog.ts` (validator), `src/lib/youtubeId.ts`, `src/components/music/*`.
- `apps-script/runtime.mjs` runs the real Code.gs in node:vm with `FakeDrive`; `apps-script/mock-server.mjs` is the local stand-in (port 4339).

## Gotchas

- Edit the list only through the admin page: the script caches replies by revision, so a hand edit of the Drive file isn't seen until the next save.
- Code changes to the script need a new deployment version (Deploy → Manage deployments → edit → New version); the URL stays the same. Changing `ADMIN_PASSWORD` needs no redeploy.
- Songs added here have no replay data. For "Most replayed" clips run `music`'s `npm run extract` locally and use Import JSON.
- `admin`'s tests read `music/src/data/catalog.json` to prove the validators agree.

## History

- 2026-12-10: First version: login, Music songs editor, apps-admin script with private Drive storage, backups, history and restore.
- 2026-12-10: Portfolio tool; the script stores a second document (portfolio) with per-document history and pruning.
- 2026-12-11: Songs shown 30 at a time with Load more (search and save errors reach every song); Resume card on the Portfolio page; redesign on the apps design system (Inter, top bar with tool pills, new login, cards, SVG icons, mobile save bar).
- 2026-12-11: Portfolio editor: headline (Hero section), highlights, experience timeline and contact email, all optional in the stored content (missing = default).
