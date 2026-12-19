# My Devices tool (file sharing with joined laptops)

New admin tool **My Devices** (`#/devices`): the laptops joined to the file-share hub on laptop A, and their files. Control goes over one WebSocket to the hub (through ngrok); file bytes go through Google Drive, encrypted, never through the hub.

## Behaviour

- Nothing ngrok-related happens on other admin pages. When the Devices page opens, `store/devices.ts` calls the apps-admin token action `devicesHub` (Script property `DEVICES_HUB_URL`, e.g. `wss://<ngrok host>/fs/ui`), opens `new WebSocket(url)` and sends `{t:'hello', token}` with the admin token. The hub checks the token with the apps-admin `check` action and answers `hello-ok` with the device list and the transfer script's URL; later `devices` pushes update the list.
- Reconnecting is polite (every connect is one ngrok request on the free plan): at most 3 connects in a row without a `hello-ok` (waits 2 s, 5 s), then "Couldn't reach the devices hub (3 tries)" with a Retry button. A drop of a working socket retries after 1 s with a fresh round of 3. `4401` / `{t:'error', error:'auth'}` stops with "log in again" and runs the auth `verify()` (which logs out if the admin script agrees the token is bad). `not-configured` says to set `DEVICES_HUB_URL`.
- Leaving the page closes the socket (code 1000), unless a transfer is running: then it closes when the last one ends. `beforeunload` warns during transfers.
- Device list: name, OS, user, online dot, "online now" / "last seen …"; **Browse** (online only), **Pause** (hold, `{t:'pause'}`: disconnected until the agent restarts) and **Kick** (1.5 s hold, `{t:'kick'}`: removed, must join again).
- File browser: Drives / Places (op `roots`, plus Home) → folders (op `list`), breadcrumbs (`lib/devicePaths.ts` `crumbs`, Windows and POSIX), folders first then name, size and date. Up, Refresh, **New folder** (`mkdir`), **Rename** (`rename`), **Delete** (files: hold; folders: a dialog that says everything inside goes too, 1.5 s hold, `recursive: true`).
- **Download:** op `send {path}` (the device uploads the file encrypted to Drive; its progress is forwarded) → the page reads 4 MiB ranges with `down`, decrypts each, saves the Blob via `<a download>`, then `remove`s the Drive copy.
- **Upload** (multiple files, one at a time, queued): `prepareUpload {name, size}` (hub) → encrypt segments + `upStart`/`upChunk` → op `receive {tid, dir, name, size, overwrite?}` (the device downloads, decrypts and removes the Drive copy). Names already in the folder ask first: Skip those, or hold to replace (`overwrite: true`). On failure the page `remove`s the Drive copy.
- **Folder pages (v2):** the agent sorts, filters and pages (`list {path, offset, limit: 200, sort: name|size|mtime, order, filter}` → `{items, total, offset, …}`), so a folder with 10,000 files is still one small message per page. Sort select (Name A–Z/Z–A, Newest/Oldest, Largest/Smallest), name filter (400 ms debounce), Previous / Next with "x–y of total", checkboxes per row + "Select all on this page" (selection is per page; changing page, sort, filter or folder clears it). Rows are shown in the agent's order (folders first).
- **Save to Drive (v2):** switch "Save to Drive instead of downloading" (localStorage `admin:devices:keepInDrive`). When on, a file's button and the toolbar's "Save selected to Drive (n)" (files and folders) send op `keep {paths}`; the device answers at once and copies them, unencrypted, into `file-share-kept/<device>/<YYYY-MM-DD HH-mm>` in Drive in the background, even after the page closes. A **Drive jobs** panel (above the file list; all devices on the list page) shows state, the Drive path, files x/y, bytes, the current file and up to 20 errors, from `{t:'job', device, …}` pushes and `hello-ok.jobs`. The Drive path is the hub's `dir` when a job event or the `keep` reply carries it, else this page's guess from the device name and the local time of the request.
- Transfers list with stage text and progress bars; queued uploads and the page's Drive part can be cancelled (the device's part can't). Errors in plain words: offline, permission, exists, not-empty, timeout, dropped connection, quota (Apps Script / Drive limits, HTTP 429 or a quota page), 403, expired ticket.

## Files

- `src/pages/DevicesPage.tsx` (page, device list, file browser, name/replace/delete dialogs, transfers), `src/store/devices.ts` (socket, requests, transfers; state outside React), `src/lib/transfer.ts` (transfer-script client: POST JSON as `text/plain`, `upStart`/`upChunk`/`upStatus`/`down`/`remove`, retries 2/5/10 s with an `upStatus` check before resending a chunk), `src/lib/fileShareCrypto.ts` (WebCrypto AES-256-GCM), `src/lib/devicePaths.ts`; tool entry in `src/tools.ts`, route in `App.tsx`, icons in `components/Icon.tsx`, styles at the end of `index.css`.
- `apps-script/Code.gs` `devicesHub_`, `PROTOCOL.md` "Devices".

## Gotchas

- Encryption must match the agent byte for byte: segments of 4,194,276 bytes (4 MiB − 28), each `IV(12) || ciphertext || tag(16)`, IV = `00 00 00 00 || uint64 BE(index)`, no AAD; an empty file is one empty segment (28 bytes). `decryptSegment` refuses a segment whose IV isn't its index. `fileShareCrypto.test.ts` compares with Node `crypto`; it and `transfer.test.ts` import `node:crypto`, so `tsconfig.app.json` excludes them from `tsc` (no `@types/node` here); vitest still runs them.
- Upload chunks are whole encrypted segments (4 MiB, a multiple of 256 KiB as Drive needs). The hub's `segment` must equal 4,194,276; anything else is refused as a bad reply.
- `not-configured` from `devicesHub` is not the admin-password `not-configured` of `login`: the store maps it to its own message.

## History

- 2026-12-19: first version.
- 2026-12-19: v2: paged/sorted/filtered folder lists, selection, Save to Drive (keep jobs) and the Drive jobs panel.
