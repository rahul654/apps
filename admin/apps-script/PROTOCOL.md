# apps-admin script protocol

Contract between `admin/apps-script/Code.gs` (Google Apps Script web app), the admin page (`admin/src/`) and the
music page (`music/src/lib/catalog.ts`). Change it only together with all three.

## Deployment

- One Apps Script project, **apps-admin**, in the site owner's Google account, deployed as a web app:
  *Execute as: Me*, *Who has access: Anyone*. Its `/exec` URL is a secret of the Cloudflare Worker
  (`ADMIN_BACKEND`), never in this repo. `admin/src/config.ts` (`ADMIN_URL`), `music/src/config.ts`
  (`MUSIC_CATALOG_URL`) and `portfolio/src/site.ts` hold the Worker's address. Empty string = not set up.
- Script properties:
  - `ADMIN_PASSWORD` (required): the admin password. Changing it signs every device out (password version in the token).
  - `PROXY_KEY`: the Worker's key. When set, a request without it in `?k=` gets `bad-request`; `?v=` is the Worker's
    16-hex-digit hash of the visitor, used to count wrong passwords.
  - `SIGNING_SECRET`: made on first login; signs tokens.
  - `FOLDER_ID`: made by `setup()` / first write: a folder **apps-admin** in My Drive, **not shared** (only the owner).
  - `MUSIC_FILE_ID`: made on first save: `music-catalog.json` inside that folder.
  - `MUSIC_REVISION`: integer, +1 on every save/restore. Starts at 0 (no file yet).
  - `BACKUPS_FOLDER_ID`, `MUSIC_UPDATED_AT`, `MUSIC_SONGS`: made by the script (backups folder id, time and song count of the last save).
- Backups: before every overwrite the current file is copied to the subfolder **backups** as
  `music-catalog-<revision>-<yyyyMMdd-HHmmss>.json`; only the newest 20 are kept (older ones trashed).

## Requests

POST, body = JSON sent as `text/plain` (CORS-simple; Apps Script can't answer OPTIONS). GET returns
`{"ok":true,"service":"apps-admin","configured":<ADMIN_PASSWORD set>}`. Every reply has `ok`; failures `{"ok":false,"error":"<code>"}`.

Public (no token):

| action | body | reply |
| --- | --- | --- |
| `ping` | | `{ok:true}` |
| `login` | `password` | `{ok:true, token, ttl}` (ttl ms, 12 h) · `wrong-password` · `locked` (10 wrong in 10 min from one visitor, 300 from everyone) · `not-configured` |
| `check` | `token` | `{ok:true, ttl}` · `expired` · `changed` · `invalid` |
| `musicCatalog` | | `{ok:true, catalog, revision, updatedAt}`; `catalog` and `updatedAt` are `null` (revision 0) until the first save |

With `token` (else `expired` | `changed` | `invalid`):

| action | body | reply |
| --- | --- | --- |
| `musicGet` | | same as `musicCatalog` |
| `musicSave` | `catalog`, `baseRevision` | `{ok:true, revision, updatedAt}` · `conflict` (+ `revision`: current) when `baseRevision` ≠ current · `invalid-catalog` (+ `message`: first bad field, same wording style as the music page's `parseCatalog`) · `too-large` (> 5,000,000 chars) |
| `musicHistory` | | `{ok:true, backups:[{id, name, revision, savedAt, songs}]}` newest first |
| `musicRestore` | `id` (a backup file id), `baseRevision` | like `musicSave` (the current file is backed up first); `missing` if `id` isn't in backups |

Also `bad-request` (bad JSON, unknown action) and `server` (+ `detail`, Drive errors). A missing or non-number
`baseRevision` is a `conflict`. Saves store the cleaned catalog (unknown fields dropped), compact JSON. Reads are cached in
CacheService by revision, so edit the list only through the admin page, never by hand in Drive.
Saves run under `LockService.getScriptLock()`. `updatedAt` is an ISO time. Token format and password checks are the
same as `gate/apps-script.gs` / `files/apps-script/Code.gs` (`<exp>.<password version>.<HMAC>`; 12 h).

## Catalog format

Exactly `music/src/types.ts` (`Catalog` → `Category` → `Song` → `Segment`), validated with the same rules as
`parseCatalog` in `music/src/lib/catalog.ts`, plus one addition:

- `Song.source` may also be `"manual"`: clips set by hand on the admin page (no replay data). Like `"fallback"`,
  its `heatmap` must be `[]`.

Rules recap: `version` 1; `generatedAt` string; category `id` URL-safe (`[A-Za-z0-9_-]+`), unique, `title` non-empty,
`playlistId` string (may be ''); song `videoId` 11 chars `[A-Za-z0-9_-]`, `title` string, `name` non-empty, `artist`
string, `duration` > 0; `heatmap` numbers 0..1; `segments` non-empty, `rank` = 1..n in array order, `start`/`end`
whole seconds, `0 ≤ start < end ≤ duration`, `score` 0..1, optional `edited` boolean.

## Portfolio document (added 2026-12-10)

A second document, stored exactly like the music one (own file, revision, backups), used by `portfolio/` (public
page) and the admin page's **Portfolio** tool.

- Properties: `PORTFOLIO_FILE_ID` (`portfolio-content.json` in the private folder), `PORTFOLIO_REVISION`,
  `PORTFOLIO_UPDATED_AT`.
- Backups: in the same `backups` folder as `portfolio-<revision>-<yyyyMMdd-HHmmss>.json` with
  `appProperties.kind = "portfolio-backup"` (music copies have `kind = "music-backup"`). **History lists and pruning
  are per document**: each keeps its own newest 20; a music backup never shows in the portfolio history or vice versa
  (filter by `kind`, falling back to the name prefix for files without it).

| action | token | body | reply |
| --- | --- | --- | --- |
| `portfolioContent` | no | | `{ok:true, content, revision, updatedAt}`; `content` and `updatedAt` are `null` (revision 0) until the first save |
| `portfolioGet` | yes | | same |
| `portfolioSave` | yes | `content`, `baseRevision` | `{ok:true, revision, updatedAt}` · `conflict` (+ `revision`) · `invalid-content` (+ `message`: `Portfolio data is invalid at <path>: <problem>`) · `too-large` |
| `portfolioHistory` | yes | | `{ok:true, backups:[{id, name, revision, savedAt}]}` newest first |
| `portfolioRestore` | yes | `id`, `baseRevision` | like `portfolioSave`; `missing` if not a portfolio backup |

### Portfolio content format (version 1)

Keys keep the old sheet's names so the ported components read them unchanged. Unknown keys are dropped on save.

```jsonc
{
  "version": 1,
  "updatedAt": "2026-12-10",            // string, set by the admin page on save (YYYY-MM-DD)
  "documentTitle": "Rahul's portfolio",  // non-empty
  "titles": ["Senior Software Engineer"],          // typewriter lines on Home; strings, ≥ 1 non-empty
  "home2": { "detailsAboutMe": ["…"] },            // paragraphs on Home ("Let me introduce myself"); strings
  "aboutCard": {
    "name": "Rahul", "fullname": "Rahul Gupta", "location": "Mumbai, India", "employment": "I am currently working as a SSE at RNLIC", "education": "…",
    "hobbieslist": ["Playing Games"], "quote": "\"Strive to build things that make a difference!\""
  },                                     // all strings; hobbieslist strings
  "skillsetIconName": ["DiReact", "SiRedis"],      // react-icons names from the di, si or tb sets
  "toolsSkillsetIconName": ["SiPostman"],          // same rule
  "githubUserName": "rahulgupta654",     // string (may be '')
  "showGithubProfile": false,            // boolean: show the GitHub contributions calendar on About
  "githubProfile": "https://github.com/rahul654", // URL or ''
  "footer": {
    "footerText": "Designed and Developed by Rahul Gupta",
    "copyrightText": "Copyright © ",
    "footerSocialDetails": [{ "socialLink": "https://…", "socialIconType": "AiFillGithub" }] // icon from ai or fa sets
  },
  "projects": [
    { "title": "…", "description": "…", "githubLink": "https://…" | "", "demoLink": "https://…" | "", "image": "https://…" | "" }
  ]                                      // title non-empty; '' image = the page's built-in placeholder
}
```

Rules: `version` 1; every listed key present with the type shown; strings may be '' unless marked non-empty; URLs
(`githubProfile`, `socialLink`, `githubLink`, `demoLink`, `image`) are '' or start with `http://` or `https://`;
icon names match `^(Di|Si|Tb)[A-Za-z0-9]+$` for skills/tools and `^(Ai|Fa)[A-Za-z0-9]+$` for social icons (the
script checks only the pattern; the admin page also checks the name exists in react-icons); at most 50 items in any
list; total size ≤ 1,000,000 chars. The bundled fallback is `portfolio/src/data/content.json`.

## Music pages (added 2026-12-11)

The music page loads the song list a page at a time instead of whole. Both read the same saved catalog (one
revision) as `musicCatalog`, which stays for the admin page and for old clients.

| action | token | body | reply |
| --- | --- | --- | --- |
| `musicIndex` | no | | `{ok:true, revision, updatedAt, generatedAt, categories:[{id, title, playlistId, count}]}`; `revision` 0 / `categories` [] before the first save |
| `musicPage` | no | `category` (id), `offset` (≥ 0, default 0), `limit` (1–50, default 30), optional `revision` | `{ok:true, revision, category, offset, total, songs:[Song…]}` (songs exactly as in the catalog, in order) · `missing` (no such category) · `bad-request` (bad offset/limit) |

If the request's `revision` is given and is not the current one, the reply is still the page of the **current**
revision (with its `revision`), so the client can notice and start over. Pages are sliced from the same cached text
as `musicCatalog` (no extra Drive read).

## Portfolio resume (added 2026-12-11)

One PDF, kept as `resume.pdf` in the private folder (previous one copied to `backups` as
`resume-<yyyyMMdd-HHmmss>.pdf`, `appProperties.kind = "resume-backup"`, newest 5 kept). Shown on the portfolio at
`#/resume`. Properties: `RESUME_FILE_ID`, `RESUME_NAME`, `RESUME_SIZE`, `RESUME_UPDATED_AT`.

| action | token | body | reply |
| --- | --- | --- | --- |
| `portfolioResumeInfo` | no | | `{ok:true, resume: {name, size, updatedAt} \| null}` |
| `portfolioResume` | no | | `{ok:true, resume: {name, size, updatedAt, data} \| null}`; `data` = base64 of the PDF |
| `portfolioResumeUpload` | yes | `name` (shown file name, ≤ 120 chars), `data` (base64 PDF) | `{ok:true, resume: {name, size, updatedAt}}` · `invalid-file` (+ `message`: not a PDF — must start with `%PDF-` — or empty) · `too-large` (> 5 MB decoded) |
| `portfolioResumeDelete` | yes | | `{ok:true}` (the current file goes to backups first; then `resume` is null) |

The upload is a single request (base64 JSON body, ≤ ~7 MB). `name` is cleaned (no path separators, control chars).

Details as built (2026-12-11): `musicPage` without a string `category`, or with a non-integer/out-of-range
`offset`/`limit` → `bad-request` (missing/null use the defaults 0 and 30); the request's `revision` is only for the
client — the reply always carries the current one. Resume upload: `invalid-file` also for no data, bad base64 or an
empty file (messages "No file data was sent." / "The file data is not valid base64." / "The file is empty." /
"The file is not a PDF (a PDF starts with %PDF-)."); a `data:…;base64,` prefix and line breaks are accepted; the name
keeps only its last path part, drops control/bidi characters and leading dots, ≤ 120 chars, always ends in `.pdf`
(fallback `resume.pdf`). Exactly 5 MB is accepted. `portfolioResume` isn't cached (one Drive read per call).
Deleting when there is no resume is `{ok:true}`.

## Portfolio format additions (added 2026-12-11, still version 1)

Four new **optional** keys; content saved before them stays valid (a missing key = its default). When present they
are checked like the rest and kept on save.

```jsonc
{
  "headline": "I build products end to end, …",   // string, default ''. One line under the name in the hero.
  "highlights": [{ "value": "5+", "label": "years shipping production software" }],
                                                    // default []; ≤ 6 items; value non-empty ≤ 16 chars, label non-empty ≤ 80 chars
  "experience": [{
    "role": "Senior Software Engineer",            // non-empty
    "company": "Reliance Nippon Life Insurance",   // non-empty
    "period": "",                                  // string, may be '' (e.g. "2021 – present"); the page hides it when ''
    "location": "Mumbai, India",                   // string, may be ''
    "summary": "…",                                // string, may be ''
    "points": ["…"]                                // strings, ≤ 12
  }],                                               // default []; ≤ 20 items, newest first
  "email": ""                                       // '' or an e-mail address (something@something.tld); shown as a contact link
}
```

Validators (Code.gs `parsePortfolio_`, `admin/src/lib/portfolio.ts`, `portfolio/src/lib/content.ts`) all accept the
keys missing and return them filled with the defaults, so the three always agree on the clean shape.

## Devices (added 2026-12-19)

The admin page's **My Devices** tool (`#/devices`) talks to the file-share hub on laptop A over one WebSocket. The
hub's address (an ngrok host) is never in the public page's code: the page asks this script for it only when the
Devices tool opens, after login.

- Property: `DEVICES_HUB_URL` (set by hand in Script properties, optional), e.g. `wss://<ngrok host>/fs/ui`.
  Changing it needs no new deployment version.

| action | token | body | reply |
| --- | --- | --- | --- |
| `devicesHub` | yes | | `{ok:true, url}` (the property, trimmed) · `not-configured` (empty or missing) |

The page then opens `new WebSocket(url)` and sends `{t:'hello', token}` with the same admin token; the hub checks it
with this script's `check` action. Socket messages, transfers and encryption are in the file-share-drive project's `SPEC.md` (private repo); the page side is `admin/src/store/devices.ts`, `src/lib/transfer.ts` and `src/lib/fileShareCrypto.ts`.
