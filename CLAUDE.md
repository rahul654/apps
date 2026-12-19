# CLAUDE.md

Guidance for working in this repo.

## What this is

A **multi-app repo** published to GitHub Pages at `https://rahul654.github.io/apps/`.
Each top-level folder with a buildable `package.json` is a separate app, served at `/apps/<folder>/`.
The repo root itself is not an npm workspace. Every app has its own `node_modules` and lockfile.

```
apps/                          ← git root; repo name "apps" = the /apps URL prefix
├── index.html                 ← landing page at /apps/ (plain HTML, no build step)
├── 404.html                   ← GitHub Pages not-found page
├── package.json               ← root scripts only: build / preview
├── scripts/
│   ├── build-site.mjs         ← discovers apps, installs/tests/builds only changed ones, assembles _site/, adds the password gate
│   └── preview.mjs            ← serves _site/ under /apps/ to mirror Pages locally
├── prebuilt/                  ← apiclient/, recorder/: encrypted builds pushed by the private apps repo (see "Prebuilt apps")
├── gate/                      ← password gate for every app page except PUBLIC_APPS; the home page is open (not an app: no package.json)
├── docs/changelog/            ← one file per feature that isn't inside an app
├── docs/design-system.md      ← shared look for the home page, music/ and admin/ (tokens + components)
├── docs/motion-kit/           ← master copy of the motion kit (micro-interactions); every app keeps a copy in src/lib/motion/
├── .github/workflows/deploy.yml  ← on push to main: build-site (with .build-cache restored) → deploy to Pages
├── README.md                  ← how to run + host on GitHub Pages
├── splitwise/                 ← expense splitting (Vite + React 19 + TypeScript)
├── devtools/                  ← developer utilities, one route per tool
├── filetools/                 ← PDF / image / QR tools, all client-side
├── transcribe/                ← speech to text, Whisper in a worker
├── whiteboard/                ← Excalidraw whiteboard + diagrams, boards in IndexedDB
├── drop/                      ← phone ⇄ laptop file transfer over WebRTC, paired with QR codes
├── files/                     ← public file/text sharing stored in Google Drive via its own Apps Script (not gated)
├── music/                     ← most-replayed song clips from YouTube playlists via the IFrame Player API (not gated)
├── admin/                     ← admin area (own password, own Apps Script): Music and Portfolio editors, My Devices; data in a private Drive folder (not gated; hidden: no home-page card)
└── portfolio/                 ← Rahul's portfolio (Home/About/Work/Resume); content from the admin script, build-time SEO snapshot; rahul654.github.io redirects here (not gated)
```

`_site/`, `dist/`, `node_modules/` and `.build-cache/` are build output and are git-ignored.

**Incremental builds:** `build-site.mjs` fingerprints each app (sha256 of every file `git ls-files --cached --others --exclude-standard` lists in its folder, plus the Node major version and the script's own hash) and keeps the finished `dist/` in `.build-cache/<app>/<fingerprint>/`. A matching fingerprint means the cached copy goes into `_site/` and the app is **not installed, tested or built**. Otherwise it is built normally and cached (written to a temp dir, then renamed). Older entries are pruned, so there's one build per app. CI restores and saves `.build-cache` with `actions/cache` (key per commit, `restore-keys` prefix) and caches npm downloads via `setup-node`. `--no-cache` or `FORCE_REBUILD=1` rebuilds everything; the workflow's manual run has a "rebuild_all" box for it. `REBUILD_APPS=a,b` rebuilds only those apps (the daily scheduled run uses `REBUILD_APPS=portfolio`). Anything outside an app folder that affects its build must be part of the fingerprint; editing `build-site.mjs` already invalidates every app. Pages always gets the whole `_site/`.

**CI workflow (`deploy.yml`):** runs on pushes to `main`, daily at 03:00 IST (portfolio only, see Portfolio) and on manual runs. Actions are on their Node 24 majors (checkout v7, setup-node v7, cache v6, configure-pages v6, upload-pages-artifact v5, deploy-pages v5); Node 20 actions log a deprecation warning. upload-pages-artifact v4+ skips dotfiles unless `include-hidden-files: true`, which keeps `_site/.nojekyll`. To reproduce CI locally: `CI=true node scripts/build-site.mjs --no-cache` (clean `npm ci` per app, then test and build); it should print no `npm warn` lines and `found 0 vulnerabilities` for every app.

## Rules every app must follow

1. **Build to `<app>/dist/`** via `npm run build`. `build-site.mjs` copies it to `_site/<app>/`.
2. **Relative asset URLs.** For Vite use `base: './'`. Never hard-code `/apps/<app>/`, so the app keeps working if the repo or folder is renamed.
3. **Hash routing** (`HashRouter`). GitHub Pages has no SPA fallback, so `BrowserRouter` deep links would 404 on refresh.
4. **No backend.** Everything is static. Persist data client-side (localStorage) and namespace keys per app, e.g. `splitwise:data:v1`. Exceptions that talk to a Google Apps Script you deploy yourself (still no server of our own): the password gate, `files/` (its data lives in Google Drive), and `admin/` + `music/` + `portfolio/` (the apps-admin script; data in a private Drive folder).
5. **Motion:** interactions come from the motion kit (`docs/motion-kit/`, copied into each app's `src/lib/motion/`): hold-to-confirm instead of `window.confirm` for deletes, `useGlide` for tab rows, `ProgressButton` for waits, etc. Change the master and every copy together.
6. **Adding or removing an app** (a top-level folder with a buildable `package.json`): in the same change, update
   - the card list in the root `index.html` (one `<li>` with `href="./<folder>/"` per app, none for removed ones; none for the apps in `HIDDEN_APPS` in `build-site.mjs`, currently `admin`, which are opened by typing the URL),
   - the app table in `README.md`,
   - this file: the tree above, the Commands table and the app's own section (add one for a new app, delete it for a removed one).
   `scripts/build-site.mjs` fails the build (locally and in CI) when the `index.html` cards don't match the app folders (minus `HIDDEN_APPS`, which must have no card), so a deleted app can't stay on the home page.
7. An optional `test` script runs automatically before the build in CI. A failing test blocks the deploy.

## Commands

| Where | Command | Purpose |
| --- | --- | --- |
| root | `npm run build` | Build changed apps into `_site/` (`node scripts/build-site.mjs --no-cache` rebuilds all) |
| root | `npm run preview` | Serve `_site/` at http://localhost:4173/apps/ |
| root | `npm test` | Password gate tests (`gate/*.test.mjs`, also run by the build) |
| root | `npm run gate:mock` | Local stand-in for the gate's Apps Script on port 4335 (`GATE_PASSWORD=…`) |
| `splitwise/` | `npm run dev` | Vite dev server with HMR |
| `splitwise/` | `npm test` | Vitest unit tests (split + balance maths) |
| `splitwise/` | `npm run build` | Type-check (`tsc -b`) and build to `dist/` |
| `devtools/`, `filetools/`, `transcribe/`, `whiteboard/`, `drop/`, `files/`, `music/`, `admin/`, `portfolio/` | same `dev` / `test` / `build` scripts | Each app is self-contained |
| `music/` | `npm run extract` | Refresh `src/data/catalog.json` from the YouTube playlists with `yt-dlp` (local only; `--per-category N\|all`, `--only <id>`, `--cookies-from-browser <spec>`, `--dry-run`) |
| `admin/` | `npm run mock` | Local stand-in for the apps-admin Apps Script on port 4339 (`ADMIN_PASSWORD=…`, `--seed <catalog.json>`, `--seed-portfolio <content.json>`, `PORT=…`); run the page with `VITE_ADMIN_URL=http://localhost:4339/exec npm run dev` (port 4338) |
| `files/` | `npm run mock` | Local stand-in for the files Apps Script on port 4336 (`FILES_PASSWORD=…`, `LIMIT_MB=…`) |

## Prebuilt apps (`prebuilt/`)

API Client and Recorder are developed in the private repo **rahul654/apps-private** (its own README and CLAUDE.md). Its GitHub Action tests and builds them, encrypts every built file (AES-256-GCM) and pushes the result to `prebuilt/<app>/` here with a deploy key; that push runs this repo's deploy. Never edit `prebuilt/` by hand: the next publish replaces it.

- `build-site.mjs` copies each `prebuilt/<app>/` (a folder with an `index.html`) to `_site/<app>/` as it is and adds the gate like any other app; its home-page card is required too. A name can't be both an app folder and a prebuilt app.
- An encrypted app's `index.html` loads `boot.js` (a module, so the gate holds it back until unlock). It gets the key with `window.appsGate.key()`, registers the app's `sw.js`, which decrypts every other file as it loads, then imports the real entry. A few files stay plain (e.g. scripts people fetch with curl).
- The key is the gate script's `BUNDLE_KEY` Script property, returned with a successful `login` or `check` (see Password gate). The same key is the private repo's `BUNDLE_KEY` secret; changing it means setting both and publishing again.

## Password gate (`gate/`)

One shared password for the locked apps (the home page `/apps/` and the `PUBLIC_APPS` are open), checked by a Google Apps Script web app (`gate/apps-script.gs`, password in its Script properties `PASSWORD`); a login lasts 12 hours. It keeps casual visitors out; it is **not** access control (Pages serves every file to anyone). Setup steps: README "Password". Full notes: `docs/changelog/2026-11-22-password-gate.md`.

- **Added at build time, never in app source.** `build-site.mjs` runs `gate/*.test.mjs`, copies `GATE_FILES` (`auth-gate.js`, `core.js`, `config.js`) to `_site/gate/` and calls `injectGate` (`gate/inject.mjs`) on every `_site/<app>/index.html` except the apps in `PUBLIC_APPS` (`files`, `music`, `admin`, `portfolio`: public by design or behind their own password): a hiding `<style data-apps-gate>` plus `<script type="module" src="<rel>/gate/auth-gate.js">` at the start of `<head>`, and every other `<script type="module">` renamed to `type="text/x-gated-module"`. `auth-gate.js` turns them back on after unlocking, so app code doesn't run while locked. Cached app builds don't contain the gate; dev servers aren't gated. A new app's `dist/index.html` needs a `<head>`.
- **Script protocol** (`apps-script.gs` header): POST, JSON body sent as `text/plain` (a CORS-simple request: Apps Script can't answer OPTIONS), actions `login`/`check`/`ping`; a successful `login`/`check` also returns `key` when the `BUNDLE_KEY` property is set; GET shows `configured`. Token = `<exp>.<password version>.<HMAC>` signed with `SIGNING_SECRET` (made on first login, kept in Script properties). Changing `PASSWORD` → `changed`; edited token → `invalid`. 30 wrong passwords within 10 min block every login for 10 min (no client IP in Apps Script). Changing the `.gs` code needs a new deployment version; changing `PASSWORD` doesn't.
- **Testing the script:** `gate/gas-runtime.mjs` runs the real `.gs` in `node:vm` with stand-ins for PropertiesService, CacheService, LockService, Utilities (Java signed bytes) and ContentService. Used by `apps-script.test.mjs`, `core.test.mjs` and `gate/mock-server.mjs` (`npm run gate:mock`). Only use Apps Script APIs the runtime stubs; add a stub when using another.
- **Session (`core.js`):** localStorage `apps:gate:v2` = `{v:2, token, exp, key?}` (`key` = `BUNDLE_KEY` from the script, for the prebuilt apps; a `check` adds it to an older session); `exp` = this device's now + the `ttl` the script returned (capped at 12 h), so clock skew can't extend it. A page with a valid session opens at once, then POSTs `check`; a failed check locks it (offline: keeps working). Rechecked locally every 15 s, on `visibilitychange`, `storage` and `pageshow`. The old `apps:gate:v1` key is deleted.
- **Lock screen:** `<apps-gate>` with an open shadow root, appended to `<html>` (not `<body>`, which is `inert` + hidden while locked). Key and clipboard events are stopped at the host so app shortcuts underneath don't fire. Locking mid-session never reloads the page, so recordings/transfers keep going. Each lock sends a `ping` to wake the script (cold starts take 1–2 s).
- Browser check: build, `GATE_PASSWORD=… npm run gate:mock`, set `GATE_URL` in `_site/gate/config.js` (built copy only) to `http://localhost:4335/exec`, `npm run preview`. `kill -USR2` on the mock sets the password to `GATE_PASSWORD_NEXT`.

## Dev Tools (`devtools/`)

Developer utilities, one route per tool (`#/json`, `#/regex`, `#/converters/color`, …). `src/tools/registry.ts` is the single list driving the sidebar, home grid and routes; every tool is `React.lazy`.

- **Privacy rule:** tool *inputs* are never written to localStorage (people paste tokens and secrets). They live in memory only (`hooks/memoryState.ts`). Only preferences are persisted, under `devtools:prefs:v1`.
- Heavy work (JSON parse/diff, regex, hashing, text diff) runs in one module worker (`src/workers/`). `ComputeClient` is "latest wins": a new request on a busy worker terminates it and starts a fresh one. That is what keeps a catastrophic regex from blocking the next one. The regex tool also has a 1.5 s timeout.
- MD5, cron parser/next-run, Myers diff, UUID v7 and colour maths are self-written in `src/lib/` and tested against published vectors. No runtime deps beyond React/router.

## File Tools (`filetools/`)

PDF, image and QR tools; all processing happens in the browser. `src/tools/registry.ts` drives home + routes; every tool is `React.lazy` so the home page doesn't load pdf.js/pdf-lib.

- **Libraries:** `pdf-lib` writes PDFs, `pdfjs-dist` 4.x (legacy build) renders them, `fflate` zips, `qrcode` generates, `jsqr` is the scanner fallback when `BarcodeDetector` is missing.
- **pdf.js worker** is emitted as `assets/pdf.worker.min-*.mjs`. Hosts must serve `.mjs` as JavaScript or PDFs won't open (GitHub Pages does; `scripts/preview.mjs` maps it too). A Vite plugin copies pdf.js CMaps/standard fonts to `dist/pdfjs/`.
- **PDF editor (`tools/pdf/editor/`, `lib/pdf/editorSave.ts`):** objects are stored in PDF user-space points. Screen ⇄ PDF mapping lives in `lib/coords.ts` and is tested against pdf.js's own viewport for rotations 0/90/180/270; change it only with those tests.
  - "Cover"/"White-out" only paint over content, and the UI says so.
  - "Redact" is real: affected pages are re-rendered to 200-dpi images with the box burned in, and the original content streams are dropped. This flattens forms on those pages.
  - **Rich text boxes** (`lib/text/`, `tools/pdf/editor/richtext/`): ProseMirror editor, model = box → paragraphs → styled runs (font, size, B/I/U/S, colour, highlight; paragraph align + line height).
    - `lib/text/layout.ts` is the single layout engine used for both on-screen display and the PDF writer, so line breaks match. Change it only with its tests.
    - Save strategy per box (`lib/text/strategy.ts`): WinAnsi in Helvetica/Times/Courier → standard fonts. Other scripts the bundled Noto fonts cover (Cyrillic, Greek, Vietnamese…) → embedded font, real text. Complex scripts (Indic, Arabic/Hebrew, Thai, CJK) and emoji → the whole box is rasterised to a 300-dpi image with a "not selectable" badge. Saving is never blocked.
    - Fonts: OFL families in `src/assets/fonts/<family>/` with their `OFL.txt`, registered in `lib/fonts/registry.ts` and loaded on demand. Noto and Caveat must be embedded in full: pdf-lib's subsetter drops their glyphs, and a test guards this.
- **OCR** (`lib/ocr/`, `tools/ocr/`, `tools/pdf/PdfOcrTool.tsx`): tesseract.js 7 in a small worker pool.
  - The worker, WASM cores and the English/Hindi `tessdata_fast` files are self-hosted under `dist/ocr/`; never point tesseract.js at a CDN for code.
  - Other languages and "Best" models download on demand from jsDelivr and are cached in IndexedDB.
  - `tesseract.node.test.ts` draws its sample text with the bundled Noto Sans (registered via `GlobalFonts.registerFromPath`), never a generic `sans-serif`: GitHub's runner has no system font `@napi-rs/canvas` finds, so a generic font renders a blank image and OCR reads `""`. Reproduce a font-less machine with `bwrap --dev-bind / / --tmpfs /usr/share/fonts --tmpfs /usr/local/share/fonts --tmpfs ~/.local/share/fonts --tmpfs ~/.fonts npx vitest run <file>`.
  - Searchable PDFs get an invisible text layer (render mode 3) on the original page, using Tesseract's tiny "GlyphLessFont" with a Unicode mapping, so copy and search work for any script without downloading fonts.
  - Each word's angle, size and horizontal scale must be derived by mapping the box points through the same pixel→PDF transform as its position, including any OCR-time rotation. Taking the angle from `/Rotate` alone breaks pages whose content is upright but displayed sideways.
  - tesseract.js 7 can't take language data passed straight to `createWorker`; write it into its IndexedDB cache first.
- Image encoding runs in an OffscreenCanvas worker pool with a main-thread fallback. Output formats are feature-detected (`canvas.toBlob`), and EXIF orientation is applied before metadata is stripped.
- `DropZone` keeps its hidden `<input type=file>` *outside* the clickable zone. A programmatic `click()` inside it would bubble back to the zone's `onClick`.

## Speech to Text (`transcribe/`)

Whisper (`Xenova/whisper-tiny|base|small`, Apache-2.0) via transformers.js 3 in a module worker (`src/workers/whisper.worker.ts`). Nothing is uploaded, except in Live dictation (Web Speech API), which the UI labels as sending audio to the browser vendor.

- **ORT WASM is self-hosted** in `dist/ort/<ort-version>/` (vite.config.ts), and the worker sets `env.backends.onnx.wasm.wasmPaths` to it; otherwise transformers.js loads it from jsDelivr. ORT's bundle also has `new URL("ort-wasm-simd-threaded.jsep.wasm", import.meta.url)`, which makes Vite emit a second 21 MB copy. A `transform` plugin hides it, and it must also be in `worker.plugins` because the worker is a separate Rollup build.
- **Single-threaded WASM** (`numThreads = 1`): Pages can't send COOP/COEP. WebGPU is used when `navigator.gpu.requestAdapter()` succeeds (dtype fp32 encoder + q4 decoder); WASM uses q8 for both. Sizes per backend are in `lib/models.ts`.
- **Model cache:** a custom Cache Storage `transcribe:models` (`env.useCustomCache`), not transformers' default `transformers-cache`, because the origin is shared with other apps. `media/modelCache.ts` lists and deletes by parsing the Hugging Face URLs used as keys.
- **Language detection is ours:** transformers.js v3 defaults to English. One decoder step after `<|startoftranscript|>`, argmax over `lang_to_id`.
- **Long audio** (`lib/merge.ts`): 30 s windows, 5 s stride. Merge by **word alignment**, not time. Whisper's timestamps near a window edge drift by seconds, and merging by time dropped whole sentences. Matched words must be within 10 s of each other (refrains otherwise match the wrong verse). If there's no match, fall back to cutting at the middle of the overlap. The two fixtures in `lib/__fixtures__/` are real per-window output; add one (`?debug=1` logs `transcribe:window` JSON) when changing the merge.
- **Repetition loops:** word-timestamp mode decodes without timestamp tokens and Tiny loops. A looping window is decoded again at segment level (word times interpolated), then `collapseLoops` removes what's left. Silent windows (RMS < −60 dBFS) are skipped.
- **Cancel = `worker.terminate()`**; the next run reloads the model from the cache. The current job lives in `store/job.ts` (outside React), so it survives navigation.
- **Decoding** uses a 16 kHz `OfflineAudioContext` (it resamples); `lib/audio.ts` has a windowed-sinc resampler as fallback. Audio files are stored as-is; video and mic recordings are stored as 16 kHz WAV (MediaRecorder WebM can't seek).
- **IndexedDB** `transcribe` (`transcripts`, `audio`); records go through `parseTranscript` on read and on JSON import. Prefs are in `transcribe:prefs:v1`.
- **`onnxruntime-node` and `sharp` are stubbed** via `overrides` → `stubs/` (the browser build never loads them; saves ~560 MB per install).
- **Testing:** jsdom's Blob survives neither fake-indexeddb nor `.text()`, so the smoke test mocks `getAudio` and reads blobs with FileReader. For the mic, use `--use-fake-device-for-media-stream --use-file-for-fake-audio-capture=<wav>`; `?fake=1` swaps in a tone. Playwright downloads failed in a reused persistent profile but work in a fresh context. A SwiftShader WebGPU adapter (`--enable-unsafe-webgpu --use-webgpu-adapter=swiftshader`) runs the WebGPU path, very slowly.

## Whiteboard (`whiteboard/`)

Excalidraw-based whiteboard (`@excalidraw/excalidraw` 0.18, MIT). `#/` is the boards library; `#/b/:id` lazy-loads `components/BoardEditor.tsx`, so the list never downloads Excalidraw (~1.1 MB).

- **Fonts are self-hosted.** A Vite plugin copies `node_modules/@excalidraw/excalidraw/dist/prod/fonts` to `dist/fonts/` (and serves it in dev). `main.tsx` sets `window.EXCALIDRAW_ASSET_PATH` to the *absolute* URL of the page folder (`lib/assetPath.ts`): Excalidraw resolves a relative path against the origin, not the page, and silently falls back to esm.sh.
- **Worker chunk:** `vite.config.ts` puts Excalidraw's two small shared modules (`chunk-ZUYEQ4TG`, `chunk-SRAX5OIU`) in an `excalidraw-shared` chunk. Otherwise Rollup lets the font-subsetting worker import the editor chunk and the app entry, which crash in a worker. Those names are Excalidraw build hashes: after upgrading, check that `dist/assets/subset-worker.chunk-*.js` imports only `subset-shared` and `excalidraw-shared`.
- **No backend:** `aiEnabled={false}` (Text-to-diagram shows only the Mermaid tab), no collab or share-link, and CSS hides the library's "Browse libraries" button (that site returns items via an `#addLibrary=` hash, which would hit our router).
- **Storage:** IndexedDB `whiteboard` with stores `boards` (summaries), `scenes`, `files` (key `[boardId, id]`, pruned when no image uses them), `thumbs` (PNG data URL + revision) and `kv` (Excalidraw library). Store layout changes go in `db.ts`; record shape changes bump `SCHEMA_VERSION` (`lib/types.ts`) and add `MIGRATIONS[old]` in `lib/schema.ts`. Every record is validated on load; bad ones are hidden and counted, never deleted.
- **Autosave** (debounced, plus flush on `pagehide`/hidden tab/leaving the board): `lib/sceneSignature.ts` ignores `version`/`versionNonce`/`updated`, so opening a board or a font reflow isn't an edit. Scroll, zoom and tool styles are saved only on flush, with `touch: false`, which doesn't change `updatedAt`. Never save while `appState.isLoading`.
- **Templates** (`lib/templates.ts`) are built in code by `lib/elements.ts` with fractional indices, bound labels and two-way arrow bindings; `templates.test.ts` checks ids, indices and bindings.
- **Backup** is one JSON file (`whiteboard-backup`); re-importing skips identical boards and imports conflicting ids as copies.
- **Dependency overrides (`package.json`):** Excalidraw 0.18.1 pins old packages, so `overrides` force patched ones: its `nanoid` (3.3.3 → ^3.3.20, and mermaid-to-excalidraw's 4.0.2 → ^5.1.16), `lodash-es` ^4.18.1 (fixes the chevrotain/langium/@mermaid-js/parser chain), `katex` ^0.19.1 (mermaid asks for ^0.16; its `renderToString` options are unchanged), and `@radix-ui/react-tabs` ^1.1.22 (1.0.2 only allows React ≤18 and makes `npm ci` print ERESOLVE warnings). `npm audit fix --force` would *downgrade* Excalidraw to 0.17.6; don't.
- **`stubs/sliced`** replaces the deprecated `sliced@1.0.1` (used by `png-chunks-encode` for PNG "Embed scene"). It's a root dependency (`file:./stubs/sliced`) and the override is `"sliced": "$sliced"`: a plain `file:` override resolves relative to the dependent package and breaks `npm ci`. Because it resolves outside `node_modules`, `build.commonjsOptions.include` lists `stubs/`, or its `module.exports` reaches the bundle unconverted ("module is not defined" when opening a board).
- **Browser tests:** Chromium exports through the File System Access API (native save dialog), so delete `window.showSaveFilePicker`, `showOpenFilePicker` and `showDirectoryPicker` in an init script (Excalidraw detects support via `showOpenFilePicker`) and use a fresh browser context to observe downloads. The jsdom smoke test mocks `components/BoardEditor` (Excalidraw needs a canvas).

## Files (`files/`)

Shared photos, videos, files and text notes kept in one Google Drive folder. **Anyone with the link views** (no login; the app is in `PUBLIC_APPS`, so the site gate skips it). Uploading, adding text and deleting need the upload password. The backend is its own Google Apps Script, `apps-script/Code.gs`, deployed "Execute as: Me, Who has access: Anyone"; `FILES_URL` in `src/config.ts` is its `/exec` URL ('' = the page shows "Not connected yet"). Setup steps: README "Files". Full notes: `docs/changelog/2026-11-22-files-app.md`.

- **Script protocol** (`Code.gs` header): POST with a JSON body sent as `text/plain` (CORS-simple). Public actions: `list`, `text`, `login`, `check`, `ping`. With a token: `start`, `chunk`, `status`, `cancel`, `addText`, `delete`. Script properties: `UPLOAD_PASSWORD` (required), `LIMIT_MB` (default 1024), `FOLDER_ID` (made by `setup()` / the first write: `files-app-uploads`, shared anyone-with-link), `SIGNING_SECRET`, and `upload:<id>` entries for uploads in progress. Tokens use the gate's scheme (`<exp>.<password version>.<HMAC>`, 12 h, 30 wrong tries per 10 min). The password check code is duplicated from `gate/apps-script.gs` on purpose: each `.gs` is pasted into its own project.
- **Drive access** goes through the REST API with `UrlFetchApp` + `ScriptApp.getOAuthToken()` (`drive_()`); `DriveApp` is used only to create and share the folder, which also gives the script its Drive scope. Never return a Drive upload session URL to the browser: anyone holding it can write to that upload.
- **Uploads:** `start` checks the space under the script lock (folder files + unexpired `upload:*` reservations ≤ limit), opens a Drive resumable upload and keeps its URL in `upload:<id>` (24 h). `chunk` = base64 bytes at `offset`; every chunk but the last must be a multiple of 256 KiB, at most 8 MiB. Drive's 308 `Range` gives `received`; 200/201 = done (the file is then shared anyone-reader). `status` asks Drive where it is (`bytes */size`). 404/410 → `upload-gone`. Size 0 → created at once. Names are cleaned and de-duplicated case-insensitively (`a (2).jpg`), counting uploads in progress.
- **Text items** are `text/plain` files with `appProperties.kind = 'text'` and the first 300 characters in `description` (the list's `preview`); `text` returns the full content (only for text items in the folder). Max 200,000 characters.
- **Delete** is permanent (`DELETE /files/<id>`, no Trash) and only for files whose `parents` include the folder; returns `deleted`/`missing`/`refused`.
- **Queue (`store/uploads.ts`)**, outside React: up to `MAX_PARALLEL` (10) files at once, each file's chunks strictly in order (Drive needs that); `kick()` fills free slots with interrupted (`paused`) jobs first, then queued jobs by `bySizeAscending` (size, then the order added). `MAX_INFLIGHT_BYTES` (32 MiB) caps raw chunk bytes read and in flight across all uploads (`reserveBytes`/`releaseBytes`), so 10 big videos don't hold ~300 MB on a phone. The client space check adds the sizes of the other running uploads. A pause (login or gave up retrying) stops every running upload at its next step; `resume()` restarts them all. Speed = bytes acknowledged over the last 10 s, all uploads together. Transient errors (`network`, `timeout`, `drive`, `server`) retry after 2/5/10/20 s with a `status` call before resending, then pause with Retry. Auth errors end the session, pause with `pause: 'login'` and open the password dialog; logging in resumes on its own (an `auth.subscribe` in `uploads.ts`). `full` → `skipped` (the page also checks the space before `start`). `upload-gone` restarts the file (twice at most). A Screen Wake Lock is held while the queue runs; `beforeunload` warns.
- **Login (`store/auth.ts`, `lib/session.ts`):** localStorage `files:session:v1` = `{v:1, token, exp}`, exp from this device's clock + the returned ttl (≤ 12 h). Checked locally every 15 s and with the script (`check`) every 2 min while visible, plus on `visibilitychange` (30 s apart) and `storage`. Ending never reloads the page. The composer's draft lives in a store (`Composer.tsx`), because the composer unmounts when the login ends and the text must survive the re-login.
- **Viewing URLs (`lib/items.ts` `mediaUrls`):** grid thumbnails and the image viewer use `drive.google.com/thumbnail?id=…&sz=w480|w2000`; video, audio, PDF and image fallback use the `drive.google.com/file/d/<id>/preview` iframe; Download is `uc?export=download`. They need the file shared anyone-with-link. A missing thumbnail falls back to an icon (Drive needs a minute after upload). `VITE_FILES_MEDIA` points them at the mock instead.
- **`lib/api.ts` `callScript`** builds its own timeout + caller abort (no `AbortSignal.any`, which iOS < 17.4 lacks). Chunk requests get 180 s.
- **Testing:** `apps-script/runtime.mjs` runs the real `Code.gs` in `node:vm` with stand-ins for the Apps Script services plus `FakeDrive`, an in-memory Drive REST API (list/get/media/delete/permissions, multipart and resumable uploads with 256 KiB checks, `failNext` for injected failures). Using a new Apps Script API or Drive endpoint in `Code.gs` means faking it there. `code.test.mjs` tests the script; `src/store/uploads.test.ts` and `src/App.smoke.test.tsx` route `fetch` in-process to it (jsdom; Node's `File` from `node:buffer` because jsdom's Blob can't `arrayBuffer`). `runtime.mjs` finds `Code.gs` via `import.meta.dirname`: in the jsdom environment `import.meta.url` isn't a `file:` URL.
- **Browser check:** `FILES_PASSWORD=test-pass npm run mock` (port 4336; `kill -USR2` switches the password to `FILES_PASSWORD_NEXT`), then `VITE_FILES_URL=http://localhost:4336/exec VITE_FILES_MEDIA=http://localhost:4336 npm run dev` (port 4332). The mock serves `/thumb|/preview|/media/<id>`; its thumbnails exist for images only, so video/PDF cards log a 404 and show an icon. Stop the dev server by exact PID: `pkill -f 'vite --port 4332'` also matches the shell running it.

## Drop (`drop/`)

Phone ⇄ laptop file and text transfer. Two devices pair by scanning each other's QR codes, then talk over one WebRTC data channel. No signalling server, no TURN relay, no storage: received files are Blobs in memory until the page closes.

- **Pairing (`lib/signal.ts`):** device A's offer goes in a link (`…/drop/#/j/<code>`, fragment never reaches the server); B opens it, shows its answer as a QR (or text code) and A scans it with its camera. Only what a data-channel SDP needs is encoded: ICE ufrag/pwd, SHA-256 DTLS fingerprint, DTLS role, SCTP max-message-size and up to 8 UDP candidates (IPv4 / IPv6 / mDNS `<uuid>.local`, host/srflx/prflx/relay). That's ~85–100 bytes (offer link ~135–155 chars, reply ~115). `buildSdp` rebuilds a full SDP the browser accepts. Change the binary layout only with a `SIGNAL_VERSION` bump and its tests (they use real Chrome output).
- **Connection (`lib/peer.ts`):** one `negotiated: true, id: 0` channel (no in-band setup). STUN (Google + Cloudflare) only. `waitForCandidates` doesn't wait for gathering to complete (Chrome often takes 6 s+): it stops ~400 ms after the first srflx candidate, or after 4 s.
  - **Real local IPs need a granted camera/mic permission** (a running camera isn't required: tested). Without one, Chrome/Safari put a random `<uuid>.local` name in the candidates. The start page starts the camera before creating the offer; the guest page (`#/j/…`) asks once ("One quick step") when the permission state is `prompt`, opens and immediately stops the camera, then creates the reply. Skipped when already `granted` or `denied`.
  - Why it matters: a laptop firewall that drops incoming traffic (Ubuntu `ufw` default `DROP`, seen on the dev laptop) blocks the phone's checks. The laptop's own outgoing checks would open the way, but only if it knows the phone's real IP: Chrome on that laptop failed to resolve the phone's `.local` name, and home routers usually don't hairpin srflx↔srflx. Symptom: "Couldn't connect" on the same Wi-Fi.
  - On failure, `iceReport` (`analyseIce`) summarises candidates and per-pair counters (requestsSent / requestsReceived / responsesReceived) into a hint + "Technical details". Chrome drops an unresolvable remote `.local` candidate from stats entirely (no pairs), so remote candidates are also read from `pc.remoteDescription`.
  - Same-machine tests look different from real devices: the answerer reaches the offerer's host candidate instantly and Chrome then stops gathering, so the reply has **no srflx** candidate. With an unreachable offer (real firewall/other network) srflx is gathered. Don't "fix" that.
  - The guest starts connectivity checks as soon as it has the offer; the host can enter the reply 40 s later and it still connects (tested). The host's `connectionState` can read `connecting` before the reply is applied, so only the guest's phase follows it.
  - `describeRoute` labels the selected candidate pair. Chrome hides addresses in stats for mDNS-derived candidates, so an empty address gives "Direct", never a guess.
- **Protocol (`lib/protocol.ts`):** JSON control messages (`hello/file/end/cancel/ack/text/bye`, validated by `parseCtl`) + raw binary chunks for the current file, one file at a time over the ordered reliable channel. Chunk = min(256 KiB, `pc.sctp.maxMessageSize`); sending pauses above 8 MiB buffered and resumes on `bufferedamountlow` (1 MiB). A closed channel never fires that event, so `waitForDrain` checks `readyState` first. The receiver turns every 16 MiB into a Blob (Chrome pages blobs to disk) and checks the byte count; `ack` marks a sent file "Sent ✓".
- **State (`store/session.ts`):** one session outside React (`useSyncExternalStore`), so page changes keep the connection; a `generation` counter drops events from replaced sessions. Progress repaints are throttled (~8/s). Wake Lock while connected (re-taken on visibility); `beforeunload` warns during transfers.
- **Received files** are previewed only via `<img>/<video>/<audio>` (no iframes), saved via `<a download>`, and shared via `navigator.share` on mobile.
- **Browser test (manual, Playwright):** two browser contexts on `vite preview` (port 4331): copy the link from A (clipboard permission), open it in B, paste B's code into A. Don't grant `camera` in tests on a machine with a real webcam: the fake-device flag isn't set in the MCP browser, so it opens the real camera. Playwright can't pass >50 MB buffers to `setInputFiles`; write big test files to disk and pass the path. Same-machine throughput was ~59 MB/s.

## Music (`music/`)

Music Hooks: plays the most-replayed ("viral") parts of songs from YouTube playlists through the YouTube IFrame Player API, one category per playlist. **Public** (in `PUBLIC_APPS`, no site gate): it only shows public YouTube videos. Full notes: `music/docs/changelog/2026-11-26-music-hooks.md`.

- **Live data = the apps-admin script, a page at a time** (`src/config.ts` `MUSIC_CATALOG_URL`; public `musicIndex` + `musicPage {category, offset, limit: 30, revision}`, see `admin/apps-script/PROTOCOL.md` "Music pages"). `src/lib/musicSource.ts` is the one paging interface with two sources: the live script and the bundled `src/data/catalog.json` sliced locally the same way, so the UI path is identical. `src/store/library.ts` (outside React) loads the index + first page of every category from one revision, "Load more" fetches the next page, a reply from another revision restarts cleanly without stopping playback; saved copy `music:pages-cache:v1` (one revision; trimmed to first pages if storage is full) shows at once and the index is rechecked in the background. Footer says `· live` / `· offline copy`. Validation: `parseIndex`/`parsePage` in `src/lib/catalog.ts` with the song rules (`parseSong`). Tests use `src/testing/fakeScript.ts` as `fetch`: never hit the real script. `source: "manual"` = clips set on the admin page (heatmap `[]`).
- **Bundled fallback = `src/data/catalog.json`**, shape in `src/types.ts` (Catalog → Category → Song → Segment; whole seconds, end exclusive, segments sorted by rank). Written by `scripts/extract-segments.mjs` (`npm run extract`, local only: needs `yt-dlp`, never runs in the build) from `scripts/playlists.json` (categories + `perCategory`, a number or `"all"`). YouTube shows a bot check ("confirm you're not a bot") after ~100 quick requests from one IP: the script fetches 2 at a time with a 1.5 s pause, stops at the first bot check and keeps every song it couldn't fetch from the existing catalog, so a blocked run never drops songs. Re-run later, or pass `--cookies-from-browser chrome:<profile dir>` (sends that account's cookies; ask first). Videos whose owner blocks embedding are skipped; cookies don't change that. It reads each video's `heatmap` ("Most replayed", ~100 buckets) with `yt-dlp -j`, skips private / non-embeddable / live entries, and keeps hand-edited `name`/`artist` and segments marked `"edited": true` (`mergeWithExisting`). Commit the regenerated file. Phase 2 swaps the source for an Apps Script / Sheet: only `loadCatalog()` in `src/lib/catalog.ts` knows where data comes from; `parseCatalog` is strict, so a bad hand edit shows "Couldn't load the songs" (and `scripts/segments.test.mjs` fails CI on it).
- **Peak finder** (`scripts/lib/segments.mjs`, pure, tuned on real curves in `scripts/__fixtures__/`): ignore the first 8 s and the still-falling tail of the play-button spike (always the max at 0–2 s), the last 5 s; 3-bucket smoothing; peaks ≥ 55% of the post-intro max with ≥ 5% prominence; grow while ≥ 85% of the peak (60% made every clip hit the cap: the curves are flat); clips 20–45 s; overlapping windows keep the stronger one (merging made > 45 s clips); top 3, score = peak / post-intro max. No heatmap → one 30 s `fallback` clip at 30%. Change constants (`DEFAULTS`) only with the fixture tests.
- **Modes** (`src/lib/playback.ts`, pure + tested): global `hooks` (rank 1) / `peaks` (all, chronological, overlaps merged) / `full`; a per-song "Full song" override beats the global mode. `afterToggle(song, mode, currentTime)` decides a mid-play switch: `continue` (only the end changes, no seek), `seek` (next clip after now) or `next-song`.
- **Player** (`src/lib/youtube.ts`, `src/store/player.ts`): state lives outside React (like drop's session), so navigating never stops playback; time is a separate store so only the progress bar and playhead re-render. `loadVideoById({videoId, startSeconds})` **without** `endSeconds`; clip ends are enforced by a 250 ms `getCurrentTime()` poll (that's what makes the mid-play toggle work). Next clip in the same video = `seekTo`. After a load the end check waits until the time is inside the new clip, however long it takes: YouTube may play pre-roll ads first and `getCurrentTime()` then reports the ad's time, which can pass the clip's end. A seek in the loaded video (no ads) waits ≤ 4 s. The shown time stays at the clip start meanwhile. Headless Chromium can't play the main video after the ads (YouTube reports an error and the song is skipped), so real playback needs a headed browser or a phone. Player errors 2/5/100/101/150 mark the song unavailable and every move skips it. Nothing plays before a tap (autoplay rules); the iframe stays visible (≥ 200×200, YouTube's terms).
- **Queue across pages** (`src/store/player.ts`): the queue is a library scope (all songs or one category); newly loaded songs join it (on the All page right after their own category), the next page is fetched ahead when the last loaded song of a category starts, and playback waits for it if the clip ends first.
- **Design:** `docs/design-system.md` (tokens, Inter via `@fontsource-variable/inter`). The YouTube player never shrinks below 200 px tall: ≥ 1024 px a sticky side column; below, a card above the list plus a bottom mini bar (`components/MiniPlayer.tsx`) once it scrolls away (tap scrolls back).
- **Prefs** `music:prefs:v1` = `{mode, fullSong: videoId[], shuffle, repeat}`, validated, every access in try/catch. No song data in storage.
- **Limits:** a phone stops YouTube when the screen locks or the tab is hidden (embed limit, no workaround). Console errors from `google.com/pagead/…` come from YouTube's own iframe, not this app.
- **Tests:** `App.smoke.test.tsx` installs a fake `window.YT` and mocks `loadCatalog` with a fixture (the real catalog changes). Browser check: `npm run build && npm run preview` (port 4337), or the root preview; card/clip chips are nested `<li>`s, so select cards with `li.song`.

## Admin (`admin/`)

Admin area at `#/` (login, tool cards from `src/tools.ts`), `#/music` (song-list editor, songs shown 30 at a time per category with "Load more"; the whole list is still loaded and saved as one revision), `#/portfolio` (portfolio content editor + resume upload) and `#/devices` (My Devices). **Hidden from the home page** (`HIDDEN_APPS` in `build-site.mjs`): opened by typing its URL. Design: `docs/design-system.md`. **Its own password** (`ADMIN_PASSWORD` in the apps-admin script, currently set by the owner), not the site gate (`admin` is in `PUBLIC_APPS`). Backend: Google Apps Script **apps-admin** in the owner's account (rahulgupta6542), `apps-script/Code.gs`, deployed "Execute as: Me, Who has access: Anyone"; URL in `src/config.ts` `ADMIN_URL` and `music/src/config.ts`. Contract: `apps-script/PROTOCOL.md` (change it together with Code.gs, the admin page and music's `catalog.ts`). Notes: `docs/changelog/2026-12-10-admin-music-editor.md`.

- **Data:** `music-catalog.json` in the private Drive folder **apps-admin** (never shared; the script reads/writes it as the owner), revision counter + `baseRevision` conflict check, backups of every overwrite in `apps-admin/backups` (newest 20). Edit only through the admin page: replies are cached by revision.
- **Auth:** same token scheme as the gate/files (`<exp>.<password version>.<HMAC>`, 12 h; 30 wrong passwords in 10 min lock logins). Session `admin:session:v1`; `expired`/`changed`/`invalid` log out, the unsaved working copy survives a re-login (store outside React).
- **Editor** (`src/store/music.ts`, pure edits in `src/lib/edit.ts`, validator `src/lib/catalog.ts` = music's rules + `manual`): categories, songs (add by YouTube URL: the IFrame player gives duration and title; embedding-blocked videos are refused), clips (m:ss inputs, "Set start/end = now", re-ranked 1..n on save, `edited: true`), import/export JSON, history + restore, Ctrl/⌘+S. Client-side validation runs before every save; the script validates again.
- **Portfolio editor** (`src/store/portfolio.ts`, `pages/PortfolioPage.tsx`, `components/portfolio/*`, validator `src/lib/portfolio.ts`, edits `src/lib/portfolioEdit.ts`): a form for every field of the portfolio content (PROTOCOL.md "Portfolio content format"), icon pickers over the react-icons sets loaded lazily (`src/lib/icons.ts`; skills/tools di/si/tb, socials ai/fa), project image previews. Save also checks every icon name exists. `src/data/portfolio-seed.json` is a copy of `portfolio/src/data/content.json` ("Start from the current site"): keep them identical (apps don't import each other's files). react-icons is pinned to 4.x like `portfolio/` (see its changelog).
- **Script documents:** `Code.gs` `DOCUMENTS` lists the stored JSON documents (`music`, `portfolio`), each with its own file, revision, cache keys and backups (history/pruning per document by `appProperties.kind`). Actions `<key>Get|Save|History|Restore` + a public read.
- **My Devices** (`pages/DevicesPage.tsx`, `store/devices.ts`, `lib/transfer.ts`, `lib/fileShareCrypto.ts`, `lib/devicePaths.ts`): only when the page opens, `devicesHub` (token action, Script property `DEVICES_HUB_URL`) gives the file-share hub's `wss://…/fs/ui` address (never in public code); one WebSocket, `{t:'hello', token}` with the admin token → `hello-ok` (devices + transfer-script URL), `devices` pushes, `req`/`res`/`progress`, `kick`/`pause`. Every connect is one ngrok request: at most 3 connects without a `hello-ok`, then a Retry button; the socket closes when leaving the page (or when the last transfer ends). File bytes go page ⇄ Drive through the transfer Apps Script, AES-256-GCM in 4,194,276-byte segments (4 MiB encrypted, IV = 4 zero bytes + uint64 BE index), never over the socket; `fileShareCrypto.test.ts` checks the layout against Node `crypto` (it and `transfer.test.ts` use `node:` imports, so `tsconfig.app.json` excludes them from `tsc`). Spec: the file-share-drive project's `SPEC.md`.
- **Adding a tool:** one entry in `src/tools.ts` + route in `App.tsx`; a new stored document is one `DOCUMENTS` entry + validator in `Code.gs` + `PROTOCOL.md` + tests, then Deploy → Manage deployments → edit → New version (same URL; currently version 5).
- **Tests:** `apps-script/code.test.mjs` runs the real Code.gs in `apps-script/runtime.mjs` (node:vm + `FakeDrive`; add a stub when using a new Apps Script/Drive API). `App.smoke.test.tsx` fakes the protocol in `fetch` and fakes `window.YT`; `Devices.smoke.test.tsx` fakes `fetch` (`devicesHub`) and `WebSocket`.

## Portfolio (`portfolio/`)

Rahul Gupta's portfolio, ported from the old `rahul654/portfolio` CRA repo and redesigned on 2026-12-11. **https://rahul654.github.io/ and /portfolio/ redirect here**: the archived repos `rahul654.github.io` and `portfolio` keep only a redirect page on their `gh-pages` branches (old `/project`, `/about` paths map to `#/project`, `#/about`). Public (`PUBLIC_APPS`). Notes: `docs/changelog/2026-12-10-portfolio-move.md`; old sources in `sources/`.

- **Content** comes from the apps-admin script (`portfolioContent`, `src/config.ts`), edited on the admin page's Portfolio tool; format in `admin/apps-script/PROTOCOL.md`. `src/lib/content.ts` = strict validator + `loadContent` (cache `portfolio:content-cache:v1` → live → bundled `src/data/content.json`, same pattern as music). Tests must pass `url: ''` or mock fetch.
- **Icons by name** (`src/lib/icons.ts`): whole react-icons sets loaded lazily as `icons-<set>` chunks; unknown names skipped. react-icons is pinned to 4.x (5.4+ dropped `SiVisualstudiocode`/`SiSlack`, which the content uses); upgrade together with `admin/`.
- **Design (2026-12-11 redesign):** its own look (not the apps design system): dark by default + light via `prefers-color-scheme`, one emerald accent, self-hosted Bricolage Grotesque / Inter / JetBrains Mono (`@fontsource-variable/*`), styles in `src/styles.css`, no Bootstrap or particles. Visible copy never names the site's own stack (React, TypeScript, GitHub Pages, Google Drive/Apps Script); `AppsShowcase` has a test for that. Sections with empty data are hidden, so older live content (without `headline`/`highlights`/`experience`/`email`) still renders.
- **Build-time SEO snapshot** (`scripts/prerender.ts`, Vite plugin `portfolio-seo` in `vite.config.ts`): the built `index.html` gets the title, description, canonical, Open Graph/Twitter tags, JSON-LD `Person` + `WebSite`, and a readable snapshot of the content inside `#root` (React's `createRoot` replaces it on mount, so the app stays dynamic); also `dist/sitemap.xml`. With `PORTFOLIO_PRERENDER_LIVE=1` (always set in CI) it uses the live `portfolioContent`, else/falling back to `src/data/content.json`. CI runs daily (`schedule` in `deploy.yml`, `REBUILD_APPS=portfolio` in `build-site.mjs`) so admin edits reach the snapshot within a day. Site constants (URL, canonical) in `src/site.ts`, plus the search focus: `SEO_DESCRIPTION` replaces the content-built meta description and `SEO_ALUMNI_OF` adds former employers to JSON-LD `alumniOf` (priority search "Rahul Gupta Reliance"; the page title is the content's `documentTitle`, which the app also sets at run time).
- **Resume page** `#/resume` (`components/Resume/*`, `src/lib/resume.ts`, `src/lib/pdf.ts`): `portfolioResumeInfo` on start (cached `portfolio:resume-info:v1`; the navbar's Resume link shows only when a resume exists), `portfolioResume` (base64 PDF) drawn with pdf.js (`pdfjs-dist` 6, **legacy build**: the modern one needs `Map.prototype.getOrInsertComputed`), one canvas per page ≤ 900 px, HiDPI, redrawn on resize; Download/Open via Blob URLs; bytes kept in memory and IndexedDB `portfolio-resume` (by `updatedAt`). The worker is self-hosted (`?url`), and `vite.config.ts` copies pdf.js fonts/CMaps/ICC/wasm to `dist/pdfjs/` (never a CDN). Uploaded on the admin page's Portfolio tool.
- Dev/preview port 4340.

## Splitwise app (`splitwise/`)

React 19 + TypeScript + Vite 6 + react-router-dom 7 (HashRouter). No UI library: plain CSS in `src/index.css` with CSS variables and a dark-mode media query.

```
src/
├── types.ts              ← data model (Person, Group, Expense, Transfer, AppData). ME = 'me'
├── lib/
│   ├── money.ts          ← parse/format; all money is INTEGER minor units (paise/cents)
│   ├── split.ts          ← equal / exact / percent / shares → Share[] (exact-sum rounding)
│   ├── balances.ts       ← net balances, per-expense transfers, ledger, simplifyDebts, allTransfers
│   ├── storage.ts        ← localStorage load/save/validate (key: splitwise:data:v1)
│   ├── demo.ts           ← sample data for "Load demo data"
│   ├── categories.ts     ← expense categories + group types
│   ├── date.ts, id.ts
│   └── *.test.ts         ← Vitest
├── store/AppStore.tsx    ← React context + useReducer; every mutation goes through an Action;
│                            reducer also appends to the activity log; persisted on every change;
│                            syncs across tabs via the `storage` event
├── components/           ← Layout (top bar + sidebar), Modal, ExpenseForm, SettleUpForm,
│                            GroupForm, FriendForm, ExpenseList, Avatar, PageHeader/EmptyState
└── pages/                ← Dashboard, GroupPage, FriendPage, AllExpensesPage, ActivityPage, SettingsPage
```

### Domain model: things to know before you change anything

- **Money is integer minor units.** Use `parseAmount` / `formatMoney`. Never store floats.
- **Payments are expenses** with `kind: 'payment'`. A payment from A to B is `paidBy: [A]`, `owedBy: [B]`, so the balance maths needs no special case.
- **Every split must sum exactly to `amount`.** `splitEqually` and `splitByWeights` hand out leftover minor units deterministically. Keep that invariant.
- `splitInputs` keeps the raw form input (percent/shares/exact/included) only so an expense can be re-edited. Balances come from `paidBy` / `owedBy`.
- **Single source of balances:** `allTransfers(groups, expenses)` returns outstanding debts tagged with `groupId`. Groups with `simplifyDebts` use the greedy minimiser; non-group expenses and other groups use pairwise who-paid-for-whom. `ledgerFromTransfers` turns that into `balanceBetween(ledger, a, b)`, where a positive value means b owes a. The dashboard, friend pages, group pages and settle-up hints all read from this, so they always agree.
- A non-group payment settles the **overall** friend balance but not per-group balances. This matches real Splitwise.
- Members with expenses in a group can't be removed from it. Friends with any expenses can't be deleted. This keeps the stored data consistent.
- **Schema changes:** bump `version` in `AppData` and the storage key, and add a migration in `storage.ts`. Users' data lives only in their browser, so never break old data silently.

### Conventions

- TypeScript `strict` with `noUnusedLocals`/`noUnusedParameters`. `verbatimModuleSyntax` is on, so use `import type` for type-only imports.
- State changes go through `dispatch(action)` in `AppStore.tsx`. Components don't write to localStorage.
- Pronouns in UI copy: `nameOf(ME)` gives "You" (subject) and `nameOf(ME, true)` gives "you" (object). Pick the right verb form too ("You owe" vs "Priya owes").
- Colours: `.lent` (teal-green) means money coming to the current user, `.borrowed` (orange) means money they owe, `.neutral`/`.muted` means everything else.
- Run `npm test && npm run build` in `splitwise/` before committing. Add or extend tests in `lib/*.test.ts` when touching split or balance logic.
