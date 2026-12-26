# apps

A single git repo holding several small web apps, published together on GitHub Pages.

| URL | What's served | Source |
| --- | --- | --- |
| https://rahul654.github.io/apps/ | Landing page listing the apps | [index.html](index.html) |
| https://rahul654.github.io/apps/splitwise/ | Splitwise clone (React + TypeScript, data in localStorage) | [splitwise/](splitwise/) |
| https://rahul654.github.io/apps/devtools/ | Developer utilities: JSON, Base64, URL, JWT, timestamp, regex, cron, UUID, hash, diff, converters | [devtools/](devtools/) |
| https://rahul654.github.io/apps/filetools/ | PDF editor and organiser, OCR (image to text, searchable PDFs), image compressor/converter, QR generator/scanner, all processed in the browser | [filetools/](filetools/) |
| https://rahul654.github.io/apps/recorder/ | Screen and webcam recorder with a local library, trim and export, plus annotated screenshots | private (encrypted build in [prebuilt/](prebuilt/)) |
| https://rahul654.github.io/apps/editor/ | Photo and video editor: filters, text, stickers, collages, a multi-track timeline, lyrics and ready-made videos; everything stays in the browser | private (encrypted build in [prebuilt/](prebuilt/)) |
| https://rahul654.github.io/apps/study/ | Programming lessons by subject (languages, frameworks, databases, AWS, system design) with a search through all of them and practice questions | private (encrypted build in [prebuilt/](prebuilt/)) |
| https://rahul654.github.io/apps/whiteboard/ | Excalidraw-based whiteboard and diagrams: boards library with previews, templates, Mermaid to diagram, PNG/SVG/.excalidraw export and backup, stored in IndexedDB | [whiteboard/](whiteboard/) |
| https://rahul654.github.io/apps/apiclient/ | Postman-style API client with optional Google Drive sync | private (encrypted build in [prebuilt/](prebuilt/)) |
| https://rahul654.github.io/apps/drop/ | Phone ⇄ laptop file and text transfer over WebRTC: pair with two QR codes (compact codes, no signalling server), direct encrypted data channel, any file size, progress/cancel, previews | [drop/](drop/) |
| https://rahul654.github.io/apps/files/ | Shared photos, videos, files and text notes stored in a Google Drive folder through a Google Apps Script: anyone with the link views (no login); uploading, adding text and deleting need an upload password (12-hour login). Smallest-first chunked uploads, 1 GB cap, permanent delete | [files/](files/) |
| https://rahul654.github.io/apps/music/ | Music Hooks: plays the most-replayed ("viral") parts of songs from YouTube playlists, grouped into categories, through the YouTube player; peaks come from YouTube's "Most replayed" data and are kept in a JSON file in the repo; any song can be switched to play in full. | [music/](music/) |
| https://rahul654.github.io/apps/admin/ | Admin area behind its own admin password (checked by its own Google Apps Script): edit the Music Hooks song list (categories, songs, clip times, import/export, history and restore) and the portfolio, stored in a private Google Drive folder; **My Devices** (files on joined laptops). **Hidden:** no card on the home page (`HIDDEN_APPS` in `scripts/build-site.mjs`), open it by typing the URL | [admin/](admin/) |
| https://rahul654.github.io/apps/portfolio/ | Rahul Gupta's portfolio (Home, About, Projects), ported from the old `portfolio` repo. Content comes from the Admin page (Drive), with an offline copy and a bundled fallback. https://rahul654.github.io/ and the old /portfolio/ redirect here. | [portfolio/](portfolio/) |

> GitHub Pages serves a repo named `apps` at `https://<user>.github.io/apps/`, so the repo name *is* the `/apps` part of the URL.
> The bare root `https://rahul654.github.io/` is served by a different repo, `rahul654.github.io` (archived). Its `gh-pages` branch only redirects to https://rahul654.github.io/apps/portfolio/; the old `portfolio` repo's `gh-pages` does the same for /portfolio/ links.

---

## Passwords

The home page and most apps are open to everyone. These ask for a password, **each its own**, and stay unlocked for 12 hours in that browser (Study also opens without internet for 30 days after a login):

| App | Where its password is kept |
| --- | --- |
| Drop | Apps Script **apps-gate** → Script property `PASSWORD_DROP` |
| API Client | **apps-gate** → `PASSWORD_APICLIENT` |
| Recorder | **apps-gate** → `PASSWORD_RECORDER` |
| Photo and Video Editor | **apps-gate** → `PASSWORD_EDITOR` |
| Study | **apps-gate** → `PASSWORD_STUDY` |
| Files (only uploading, adding text and deleting) | Apps Script **file-app** → `UPLOAD_PASSWORD` (see [Files](#files)) |
| Admin | Apps Script **apps-admin** → `ADMIN_PASSWORD` (see [Admin](#admin)) |

### Change a password

https://script.google.com → open the script → **Project Settings** (⚙) → **Script properties** → edit the property → **Save script properties**. It works at once, with nothing to deploy, and signs everyone out of that app only.

**What the gate protects.** API Client, Recorder, the Photo and Video Editor and Study are published encrypted (their source is in a private repo), and each has its own key, so their files are unreadable without that app's password. Drop's password only keeps casual visitors out: GitHub Pages serves its files to anyone who asks for them directly.

### Cloudflare

The pages never call the Google scripts directly. They call a **Cloudflare Worker**, `https://apps.rahul654.workers.dev` (`/gate`, `/files` and `/admin`, the last one also for Music and Portfolio), which passes the request on to the right script. It keeps people from using up the scripts' daily Google limits, guessing passwords or locking everyone out:

- **Limits per visitor and minute:** 10 logins, 400 upload steps, 120 other requests.
- **The scripts' addresses are secret.** They and the key the scripts ask for (Script property `PROXY_KEY` in all three) are secrets of the Worker. A script refuses every request without the key. Never put a script address or the key in this repo.
- **Viewing and downloading files** still comes straight from Google Drive.
- The Worker's code and deploy steps are in the private repo, `cloudflare/`.
- **A new script address** (Deploy → **New deployment**) goes into the Worker's secret `GATE_BACKEND`, `FILES_BACKEND` or `ADMIN_BACKEND`, not into this repo. A **New version** of the same deployment keeps the address.
- **A new key:** change `PROXY_KEY` in the Worker and in all three scripts; the apps can't reach a script until both match.

### Set up the Apps Script (once, ~5 minutes)

1. Go to https://script.google.com → **New project**. Name it e.g. `apps-gate`.
2. Delete what's in `Code.gs` and paste the whole of [gate/apps-script.gs](gate/apps-script.gs). Press **Save** (💾).
3. **Project Settings** (⚙ on the left) → **Script properties** → add one property per locked app (the table above), and `BUNDLE_KEY` = the 43-character key the private repo encrypts with (its `BUNDLE_KEY` secret), and `PROXY_KEY` = the Worker's key ([Cloudflare](#cloudflare)) → **Save script properties**.
4. **Deploy → New deployment** → ⚙ next to "Select type" → **Web app**:
   - Execute as: **Me**
   - Who has access: **Anyone** (not "Anyone with Google account")
   - **Deploy**. Google asks to authorise: choose your account → *Advanced* → *Go to apps-gate (unsafe)* → **Allow**. ("Unsafe" only means Google hasn't reviewed your own script.)
5. Copy the **Web app URL** (`https://script.google.com/macros/s/…/exec`) and save it as the Worker's secret `GATE_BACKEND`. [gate/config.js](gate/config.js) holds the Worker's address, never the script's.

### Check that it works

1. Open the `/exec` URL in a browser: `{"ok":false,"error":"bad-request"}` (it wants the key). With `?k=<PROXY_KEY>` at the end it says `{"ok":true,"service":"apps-gate","apps":["apiclient","drop","editor","recorder","study"]}`; a missing app has no password yet. A Google sign-in page means step 4 wasn't "Anyone".
2. From a terminal:
   ```bash
   curl -s -d '{"action":"login","app":"drop","password":"wrong"}' https://apps.rahul654.workers.dev/gate
   # {"ok":false,"error":"wrong"}
   ```
3. Open a locked app in a private window: a wrong password says "That password isn't right", the right one opens it, and the other locked apps still ask for theirs.

### Good to know

- **Locking or opening an app of this repo:** `LOCKED_APPS` in [gate/inject.mjs](gate/inject.mjs), plus a `PASSWORD_<APP>` property.
- **Editing the script's code** (not a password) needs **Deploy → Manage deployments → ✏️ → Version: New version → Deploy**. The URL stays the same.
- **10 wrong passwords within 10 minutes** pause that app's logins for that visitor only, for 10 minutes. 300 wrong ones from everyone together pause them for everyone.
- `SIGNING_SECRET` appears in Script properties after the first login. Leave it alone; deleting it logs everyone out.
- **Trying it locally:** `npm run build`, then `GATE_PASSWORDS=drop=test-1 npm run gate:mock` (a stand-in for the script on port 4335), set `GATE_URL` in `_site/gate/config.js` to `http://localhost:4335/exec`, and `npm run preview`.

---

## Files

https://rahul654.github.io/apps/files/ shows everything in one Google Drive folder to **anyone with the link**. No login. Uploading files, adding text and deleting need the **upload password**, and a login lasts 12 hours.

It needs its own Apps Script, separate from the gate's: [files/apps-script/Code.gs](files/apps-script/Code.gs). It runs as you, so it can write to your Drive while the people using the page never sign in to Google. The page sends it the files in pieces of up to 8 MB. The script passes them on to Google Drive and keeps your upload password. The page never sees the password or the Drive upload links.

### Set up the Apps Script (once, ~5 minutes)

1. Go to https://script.google.com → **New project**. Name it e.g. `files-app`.
2. Delete what's in `Code.gs`, paste the whole of [files/apps-script/Code.gs](files/apps-script/Code.gs), and press **Save** (💾).
3. **Project Settings** (⚙) → **Script properties** → **Add script property**:
   - `UPLOAD_PASSWORD` = the password for uploading and deleting (required)
   - `LIMIT_MB` = `1024` (optional; 1024 is the default, i.e. 1 GB)
   - `PROXY_KEY` = the Worker's key ([Cloudflare](#cloudflare))
   - **Save script properties**.
4. Back in the editor, choose the function **`setup`** in the toolbar and press **Run**. Google asks for permission: your account → *Advanced* → *Go to files-app (unsafe)* → **Allow** ("unsafe" only means Google hasn't reviewed your own script). It creates the folder **My Drive › files-app-uploads**, shared "anyone with the link can view". The log shows its link.
5. **Deploy → New deployment** → ⚙ → **Web app**: Execute as **Me**, Who has access **Anyone** → **Deploy**.
6. Copy the **Web app URL** (`https://script.google.com/macros/s/…/exec`) and save it as the Worker's secret `FILES_BACKEND`. [files/src/config.ts](files/src/config.ts) holds the Worker's address, never the script's.

### Check that it works

1. Open the `/exec` URL with `?k=<PROXY_KEY>` at the end: `{"ok":true,"service":"files","configured":true}`. `configured:false` means `UPLOAD_PASSWORD` is missing.
2. From a terminal:
   ```bash
   curl -s -d '{"action":"list"}' https://apps.rahul654.workers.dev/files
   # {"ok":true,"items":[],"used":0,"limit":1073741824}
   curl -s -d '{"action":"login","password":"<upload password>"}' https://apps.rahul654.workers.dev/files
   # {"ok":true,"token":"…","ttl":43200000}
   ```
3. On the site: **⬆ Upload** → the password → attach a few files with 📎 (they go smallest first) and send a text. Open the page in a private window: everything is there without any login.

### Using it

- **Viewing (anyone):** tap an item to open it: photos full size, videos and PDFs in Google's player, text with **Copy text**. **Copy link** gives a link straight to that item.
- **Uploading:** 📎 (several files at once), paste images into the text box, or drag files onto the page on a computer. Up to 10 files upload at the same time, smallest first; when one finishes, the next starts. **Keep the page open until it finishes.** It keeps the screen on, and a locked phone pauses the upload, which continues when you come back. A dropped connection retries by itself and continues from the last piece.
- **Text:** type or paste in the box at the bottom and press **Send** (Ctrl+Enter). It's saved as a `.txt` named after its first line.
- **Deleting:** tick items (or **Select all**) → **Delete**, or **Delete** inside an item. **It's permanent: it skips the Drive Trash.** The script only deletes files inside its own folder.
- **12-hour login:** checked every 15 s locally and every 2 minutes with the script, without reloading. When it ends, the upload and delete buttons disappear, a running upload pauses, and the password box appears. After logging in, the upload continues from the last piece Drive has, and the text you'd typed is still there.

### Change the password, the limit or the folder

- **Password:** edit `UPLOAD_PASSWORD` in Script properties. It works at once and signs every device out.
- **Limit:** edit `LIMIT_MB` (`2048` = 2 GB). It works on the next request, with no new deployment, and the page shows it within 30 s. The limit counts the files in the folder plus uploads still in progress. It's only this app's cap: the files still use your Google account's storage (15 GB free, shared with Gmail and Photos).
- **Another folder:** set `FOLDER_ID` (the ID in the folder's URL). Files the script creates are each shared "anyone with the link", so the folder's own sharing doesn't matter.
- **Editing the code** needs **Deploy → Manage deployments → ✏️ → Version: New version**. The URL stays the same.

### Good to know

- Files you add to the folder **in Google Drive itself** show up too. They count toward the limit, and the page can delete them.
- Right after an upload, Google may need a minute to make the thumbnail and to process a video. Until then the card shows an icon and the player says it's still processing.
- An unfinished upload holds its space for 24 hours, or until you cancel it with ✕.
- 10 wrong passwords within 10 minutes pause that visitor's logins for 10 minutes; 300 from everyone together pause them for everyone.
- **Trying it locally:** `cd files && FILES_PASSWORD=test-pass npm run mock` (a stand-in for the script on port 4336, with an in-memory Drive), then `VITE_FILES_URL=http://localhost:4336/exec VITE_FILES_MEDIA=http://localhost:4336 npm run dev`.

---

## Music

https://rahul654.github.io/apps/music/ plays the most-replayed part of each song (its "hook") from YouTube playlists, one category per playlist. It's open to everyone: it only shows public YouTube videos.

- **Modes:** *Hooks* plays each song's top clip, *All peaks* plays every peak of a song (up to 3), *Full song* plays songs whole. The **Full song** switch on a song overrides the mode for that song only, and flipping it while the clip plays carries on from the same second. Your choices stay in this browser.
- **Where the song list lives:** in Google Drive, edited on the [Admin](#admin) page; the page keeps an offline copy and falls back to [music/src/data/catalog.json](music/src/data/catalog.json). Clips come from YouTube's "Most replayed" graph, read with `yt-dlp`; the playlists and categories are in [music/scripts/playlists.json](music/scripts/playlists.json).
- **Refreshing or adding songs** (needs `yt-dlp` on your machine; not run by the build): `cd music && npm run extract` (every playable song by default; `--per-category 10`, `--only <categoryId>`, `--dry-run`). If YouTube asks it to "confirm you're not a bot", it stops and keeps the songs it already had; run it again a few hours later. Hand-fixed names and clips marked `"edited": true` are kept. Then load the new `catalog.json` on the Admin page (Import JSON → Save) and commit it as the offline fallback.
- **Limits:** the first play needs a tap (browsers block autoplay); on a phone, YouTube stops when the screen locks or the tab is in the background; the video stays visible, as YouTube's terms require. A video whose owner blocks embedding is skipped.

---

## Admin

https://rahul654.github.io/apps/admin/ is the admin area. It has **its own admin password**, checked by its own Google Apps Script **apps-admin** in the owner's Google account. For now it has one tool, **Music songs**: edit the Music Hooks song list (categories, songs, clip times), import/export JSON, and restore older versions. Saving updates the Music page at once, with no redeploy.

- **Not on the home page:** the Admin card is hidden on purpose (`HIDDEN_APPS` in [scripts/build-site.mjs](scripts/build-site.mjs)); open https://rahul654.github.io/apps/admin/ directly.
- **My Devices** (`#/devices`): lists the laptops joined to the file-share hub on laptop A (online, last seen, Kick, Pause) and browses their files (download, upload, rename, new folder, delete). The hub's address is never in this public code: the page asks the apps-admin script for it (Script property `DEVICES_HUB_URL`, e.g. `wss://<ngrok host>/fs/ui`) only when the tool opens, after login. File bytes go through Google Drive, encrypted (AES-256-GCM), not through the hub. Protocol: [admin/apps-script/PROTOCOL.md](admin/apps-script/PROTOCOL.md) "Devices".

- The list is kept in a **private** Google Drive folder, **apps-admin** (not shared with anyone; only the script, running as the owner, reads and writes it), with a copy of every earlier version in `apps-admin/backups` (the newest 20).
- **Change the admin password:** script.google.com → apps-admin → Project Settings → Script properties → `ADMIN_PASSWORD`. It works at once and signs every device out.
- **Changing the script's code:** paste the new [admin/apps-script/Code.gs](admin/apps-script/Code.gs), then Deploy → Manage deployments → ✏️ → Version: New version → Deploy. The URL stays the same.
- **Its address is secret:** the page calls it through [Cloudflare](#cloudflare) (Worker secret `ADMIN_BACKEND`, Script property `PROXY_KEY`).
- **Trying it locally:** `cd admin && ADMIN_PASSWORD=test-pass npm run mock -- --seed ../music/src/data/catalog.json`, then `VITE_ADMIN_URL=http://localhost:4339/exec npm run dev`.
- Protocol: [admin/apps-script/PROTOCOL.md](admin/apps-script/PROTOCOL.md).

---

## Run locally

```bash
# Work on one app with hot reload
cd splitwise
npm install
npm run dev          # http://localhost:5173
npm test             # unit tests for the split/balance maths

# Build the whole site exactly as GitHub Pages will serve it
cd ..
npm run build        # builds changed apps into _site/ (unchanged ones come from .build-cache/)
npm run preview      # http://localhost:4173/apps/  and  /apps/splitwise/
node scripts/build-site.mjs --no-cache   # rebuild and test every app
```

**Only changed apps are rebuilt.** Each app gets a fingerprint of its files. When it matches the
last build, that build is reused and the app isn't installed, tested or built again. The same
happens on GitHub Actions, where the builds are kept in the Actions cache. Every deploy still
uploads the whole site, because GitHub Pages replaces the site as a whole. To rebuild everything
on GitHub: **Actions → Deploy to GitHub Pages → Run workflow** and tick *Rebuild and test every
app*. The run page shows which apps were built and which were reused.

Requires Node 20.11 or newer.

---

## Host on GitHub Pages (one-time setup)

This repo deploys itself with GitHub Actions ([.github/workflows/deploy.yml](.github/workflows/deploy.yml)) on every push to `main`. You don't need a `gh-pages` branch.

1. **Create the repo on GitHub.** Go to https://github.com/new, name it **`apps`**, make it **Public** (Pages on private repos needs a paid plan), and don't add a README, .gitignore or licence.

2. **Push this folder:**
   ```bash
   cd apps                       # this folder
   git add .
   git commit -m "Initial commit: apps monorepo with Splitwise"
   git remote add origin https://github.com/rahul654/apps.git
   git push -u origin main
   ```

3. **Turn on Pages with Actions as the source.** In the repo, go to **Settings → Pages → Build and deployment → Source** and choose **GitHub Actions**. Don't pick "Deploy from a branch".

4. **Wait for the deploy.** Open the **Actions** tab. The *Deploy to GitHub Pages* run takes about a minute. If the first run started before step 3 and failed, click **Re-run all jobs**.

5. **Open the site:**
   - https://rahul654.github.io/apps/
   - https://rahul654.github.io/apps/splitwise/

After that, every `git push` to `main` rebuilds and redeploys automatically. You can also trigger it by hand from **Actions → Deploy to GitHub Pages → Run workflow**.

### Alternative: the `gh-pages` branch method

You probably used this for `next-stuff`. It works too, but you have to run it by hand each time:

```bash
npm run build                         # creates _site/
npx gh-pages -d _site --dotfiles      # pushes _site/ to the gh-pages branch
```
Then set **Settings → Pages → Source** to **Deploy from a branch**, branch `gh-pages`, folder `/ (root)`.
Use either this or the Actions workflow, not both. If you switch to this method, delete `.github/workflows/deploy.yml`.

### Troubleshooting

| Symptom | Fix |
| --- | --- |
| 404 at `/apps/` | Pages source isn't set to **GitHub Actions**, or the workflow hasn't finished yet. |
| Blank page, 404s for `/assets/...` in the console | The app's build isn't using relative paths. Vite apps need `base: './'` in `vite.config.ts`. |
| Refreshing a deep link 404s | Use hash routing (`/#/groups/123`). GitHub Pages can't serve SPA fallbacks. |
| Workflow fails at `npm ci` | Commit the app's `package-lock.json`. |
| Old version still showing | Hard-refresh. Pages CDN caching can take a minute or two. |

---

## Adding another app

1. Create a folder at the repo root, e.g. `todo/`, with a `package.json` whose `build` script writes to `todo/dist/`.
2. Make it work from a sub-path: use relative assets (Vite: `base: './'`) and hash routing.
3. Add a card for it in [index.html](index.html). It's open to everyone unless you lock it (see [Passwords](#passwords)).
4. Push. `scripts/build-site.mjs` finds the new folder by itself and publishes it at `/apps/todo/`.

See [CLAUDE.md](CLAUDE.md) for the full conventions.
