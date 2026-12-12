# Music Hooks: play the most-replayed parts of YouTube playlists

New app `music/` (https://rahul654.github.io/apps/music/). It plays the most-replayed ("viral") part of each song from three YouTube playlists, one category per playlist, and any song can be switched to play in full. Every playable song of each playlist (174: New Hindi Hits 96, English Pop 53, Retro Classics 25).

## Behaviour

- **Categories** (`scripts/playlists.json`): New Hindi Hits, English Pop, Retro Classics. Routes: `#/` shows all categories; `#/c/<id>` shows one. An unknown id shows a not-found message with a link home.
- **Modes:**
  - Hooks: each song's rank-1 clip.
  - All peaks: every clip of a song, in time order, then the next song.
  - Full song: whole songs.
- **Per-song "Full song" switch:** on each card and in the player. It overrides the mode for that song. Switching it during a clip keeps playing from the same second; switching back ends at the current clip, or jumps to the next one.
- **Clip chips:** a chip plays that clip, then playback continues in the song's mode.
- **Replay graph:** each card shows YouTube's replay curve with the clips shaded and a playhead.
- **Controls:** shuffle, repeat all, previous/next clip and song. Space plays/pauses; ←/→ move to the previous/next clip.
- **Public:** not behind the site password (`PUBLIC_APPS` in `gate/inject.mjs`).
- **Pages of 30:** the list loads a page at a time. `#/` shows each category's first 30 songs and `#/c/<id>` that category's, each with a "Load more (30 of 96)" button (spinner while loading, "Try again" after a failure). Tab counts are the full totals from the index. "Play all" (page header, and per section on `#/`) plays the whole category/page.
- **Queue across pages:** the queue is the loaded songs of the page's list (all songs, or one category). When the last loaded song of a category that has more starts, its next page is fetched ahead; if playback reaches the end of it first, it waits for the page and then carries on into it. On `#/` a category's new page joins right after its own songs, before the next category. With shuffle, the new page is shuffled in after the loaded songs when the shuffled order runs out. "Load more" on the page grows a queue that is playing, too.
- **Look:** the apps design system (`docs/design-system.md`, "Nova"): tokens, Inter (`@fontsource-variable/inter`, self-hosted), blurred sticky top bar with the gradient brand tile, pill tabs with counts, cards that lift on hover, inline SVG icons (1.75 px stroke), `--ring` focus rings, dark and light, motion off under `prefers-reduced-motion`.
- **Layout:** ≥ 1024 px: list + sticky player (380 px). Below: the player card sits above the list (641–1023 px: video beside the controls), and once it scrolls away a mini player bar appears at the bottom (thumbnail, title, play/pause, next clip; tapping it scrolls back to the player). The YouTube player itself is never shrunk or hidden: its box stays ≥ 200 px high in the page (YouTube's 200×200 minimum), so the mini bar is extra controls, not a collapsed player.

## Data

- **Where songs come from** (`src/lib/musicSource.ts`, the only place that knows; contract in `admin/apps-script/PROTOCOL.md` "Music pages"):
  - The apps-admin Apps Script (`MUSIC_CATALOG_URL` in `src/config.ts`; `VITE_MUSIC_CATALOG_URL` overrides it for local tests), POST as `text/plain`, 8 s timeout: `{"action":"musicIndex"}` (categories + full counts + `revision`), then `{"action":"musicPage","category","offset","limit":30,"revision"}`. The list is edited on the admin page and stored in Drive.
  - The bundled `src/data/catalog.json` (its own chunk) through the **same paging interface** (`bundledSource`, sliced locally), so the page code and "Load more" are identical with either source.
- **Loading** (`src/store/library.ts`, state outside React):
  - Saved pages → shown at once (source "cache"), and the index is asked in the background: same revision → "live"; newer revision → index + first pages again, swapped in.
  - Otherwise the index, then the first page of every category (all from one revision; if a page reply has another revision it starts over once).
  - The script unreachable, revision 0 (nothing saved on the admin page yet) or any invalid reply → the bundled file. The error screen shows only if the bundled file is broken too.
  - A "Load more" reply with a different revision starts over cleanly (index + first pages, `generation` + 1). The player keeps the queue it has, so the song playing finishes; the next play uses the new list.
  - One request per category at a time; a failed or invalid page only fails that request.
- **Saved copy:** localStorage `music:pages-cache:v1` = `{v, revision, updatedAt, generatedAt, savedAt, categories:[{id, title, playlistId, count, songs}]}`, rewritten after every loaded page; only script data. Quota full → only the first page per category, else the key is removed. The old whole-catalog key `music:catalog-cache:v1` is removed on start.
- **Validation:** `parseIndex` / `parsePage` in `src/lib/catalog.ts` (the page must match the requested category and offset, fit `limit` and `total`; every song goes through `parseSong`, the same rules as `parseCatalog`). The saved copy is checked the same way and dropped when broken.
- Footer: "Updated <date> · live" (script), "· offline copy" (saved copy), or the extract date alone (bundled).
- Every source goes through the same song rules. `source: "manual"` (clips set by hand on the admin page) is allowed; like `"fallback"`, its `heatmap` must be `[]`. Such songs show "Clips chosen by hand" instead of a replay graph.
- `src/data/catalog.json` shape is in `src/types.ts`. A song has 1–3 ranked segments (more only if hand-edited ones are kept) and its compact heatmap.
- `npm run extract` (`scripts/extract-segments.mjs`, needs `yt-dlp`, local only) regenerates it from the playlists. It skips private, non-embeddable and live videos.
  - It keeps hand-fixed `name`/`artist` and any segment marked `"edited": true`.
  - Flags: `--per-category N|all`, `--only <id>`, `--cookies-from-browser <spec>`, `--dry-run`.
- Peak finder: `scripts/lib/segments.mjs`. Constants are in `DEFAULTS`; the reasons are in `CLAUDE.md` "Music".
  - The play-button spike at 0–2 s and its falling tail are ignored.
  - Clips are 20–45 s. A clip grows while the curve stays at 85% or more of its peak; the curves are flat, so 60% made every clip 45 s.
  - Songs without replay data get one guessed 30 s clip (`source: "fallback"`).
- `perCategory` in `scripts/playlists.json` is `"all"`. Song names and artists were cleaned by hand; the script keeps them on re-runs.
- YouTube's bot check ("confirm you're not a bot") starts after ~100 quick requests. The script fetches 2 at a time with a 1.5 s pause, stops at the first bot check and keeps songs it couldn't fetch from the existing catalog. `--cookies-from-browser` passes a logged-in browser's cookies to yt-dlp (use only with the account owner's OK).

## Code

- `src/lib/playback.ts` (pure): `clipsFor`, the queue/navigation logic, and `afterToggle` (`continue` / `seek` / `next-song`).
- `src/lib/youtube.ts`: loads the IFrame API once. `loadVideoById` gets no `endSeconds`; clip ends come from a 250 ms time poll, which is what lets a song switch to full mid-clip. The next clip in the same video uses `seekTo`.
- `src/store/player.ts`: player state outside React, so changing pages doesn't stop playback. The queue is a library `Scope` (`all` or `c:<id>`, `getScope` in `store/library.ts`); `syncQueue` adds songs the library loads for that scope (matched by object identity, so straight order stays catalog order and shuffle appends), `moveForward` loads the next page before leaving a category's loaded songs, `prefetch` asks for it when the last loaded song starts.
- `src/components/MiniPlayer.tsx`: the bottom bar on narrow screens (IntersectionObserver on the player card, `matchMedia('(max-width: 1023.98px)')`).
- Tests never touch the network: `src/testing/fakeScript.ts` is an in-memory `musicIndex`/`musicPage` used as `fetch` (library, queue-across-pages and smoke tests).
- `src/lib/prefs.ts`: `music:prefs:v1` stores the mode, full-song ids, shuffle and repeat.

## Gotchas

- **Skipped:** 11 Retro songs block embedding (e.g. Lag Jaa Gale, Kora Kagaz, Yeh Shaam Mastani), 2 New Hindi songs block embedding, and 5 entries are private, deleted or unavailable.
- Some songs are in a playlist twice as different uploads (e.g. Chand Sifarish full + lyrical); both are kept, with "(Lyrical)" / "(Video)" in the name.
- Pehla Nasha has no replay data on YouTube, so it uses a fallback clip.
- On phones, YouTube stops when the screen locks or the tab goes to the background. This is a limit of the embed.
- The first play needs a tap, because browsers block autoplay.
- `google.com/pagead/…` CORS errors in the console come from YouTube's iframe.

## History

- 2026-11-26: First version: 3 categories × 5 songs, Hooks / All peaks / Full song modes, per-song Full song switch, replay graphs, public app.
- 2026-11-30: All songs of the three playlists (174), names cleaned by hand; extraction keeps known songs on a YouTube bot check, `"all"` per category, `--cookies-from-browser`.
- 2026-12-10: song list loads from the apps-admin script (Drive), with cached and bundled fallbacks; source "manual".
- 2026-12-10: A new video's clip-end check waits until playback reaches the clip, so a pre-roll ad longer than the clip no longer skips the song.
- 2026-12-11: Song list loads in pages of 30 (`musicIndex` / `musicPage`, bundled file through the same paging), "Load more" per category, queue continues across pages, saved pages per revision; redesign on the apps design system with a mini player on narrow screens.
