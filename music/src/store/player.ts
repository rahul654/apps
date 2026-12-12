/**
 * The one player and its queue, kept outside React so changing pages never interrupts playback.
 * Components read it with `usePlayer()` / `useTime()` (useSyncExternalStore). The playback rules
 * live in `lib/playback.ts`; this file only applies them to the YouTube player.
 *
 * Clip ends are enforced by polling `getCurrentTime()` every 250 ms (no `endSeconds`), so a song
 * switched to "Full song" mid-clip just keeps playing with a new end.
 *
 * The queue is a scope of the library (all songs, or one category) as loaded so far. When the
 * library loads more songs of that scope, they join the queue; and when playback would move past
 * the last loaded song of a category that has more, the next page is loaded first (and fetched
 * ahead of time when the last loaded song starts), so "Play all" runs through every page.
 */
import { useSyncExternalStore } from 'react';
import {
  afterToggle,
  clipsFor,
  effectiveMode,
  firstPlayable,
  nextClip,
  nextSong,
  prevClip,
  prevSong,
  segmentStart,
  shuffleOrder,
  straightOrder,
  type Clip,
  type Cursor,
  type Mode,
  type NavContext,
} from '../lib/playback';
import { readPrefs, writePrefs, type Prefs } from '../lib/prefs';
import { createPlayer, describePlayerError, loadYouTubeApi, PlayerState, type YTPlayer } from '../lib/youtube';
import type { Segment, Song } from '../types';
import { getLibrary, getScope, hasMore, loadMore, subscribeLibrary, type QueueItem, type Scope, type ScopeId } from './library';

export type { QueueItem } from './library';

export type Status = 'idle' | 'loading' | 'playing' | 'paused' | 'ended';

export interface PlayerSnapshot {
  prefs: Prefs;
  fullSet: ReadonlySet<string>;
  /** The songs being played through, in catalog order. */
  queue: readonly QueueItem[];
  /** The library list the queue came from; it grows with the library while the generation matches. */
  queueScope: { id: ScopeId; generation: number } | null;
  /** Play order (slot → index into `queue`); shuffled when shuffle is on. */
  order: readonly number[];
  cursor: Cursor | null;
  /** The stretch whose end is being enforced. */
  clip: Clip | null;
  status: Status;
  /** The YouTube player itself. */
  player: 'loading' | 'ready' | 'error';
  playerError: string | null;
  /** Video id → player error code, for songs that can't be played here. */
  unavailable: Readonly<Record<string, number>>;
  /** The songs of the page being viewed; the play button starts here when nothing is queued. */
  view: Scope | null;
}

export const POLL_MS = 250;
/** "Previous" restarts the clip when more than this far into it. */
export const RESTART_THRESHOLD = 3;

function initialState(): PlayerSnapshot {
  const prefs = readPrefs();
  return {
    prefs,
    fullSet: new Set(prefs.fullSong),
    queue: [],
    queueScope: null,
    order: [],
    cursor: null,
    clip: null,
    status: 'idle',
    player: 'loading',
    playerError: null,
    unavailable: {},
    view: null,
  };
}

let state: PlayerSnapshot = initialState();
const listeners = new Set<() => void>();
let time = 0;
const timeListeners = new Set<() => void>();

let player: YTPlayer | null = null;
let loadedVideoId: string | null = null;
let pending: ((p: YTPlayer) => void) | null = null;
let pollTimer: ReturnType<typeof setInterval> | null = null;
/**
 * Set after a load or seek until the player reports a time inside the new clip. After a load
 * (`load: true`) YouTube may play pre-roll ads first, and getCurrentTime() then reports the ad's
 * time, which can pass the clip's end; so a load waits for as long as the ads take. A seek in the
 * already-loaded video has no ads and gives up waiting after SEEK_WAIT_MS.
 */
let awaiting: { at: number; start: number; load: boolean } | null = null;
const SEEK_WAIT_MS = 4000;
let random: () => number = Math.random;
/** True while playback waits for the next page before moving on. */
let extending = false;
/** Bumped by every move, so a move that waited for a page doesn't run after another one. */
let moveToken = 0;

function set(patch: Partial<PlayerSnapshot>) {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
}

function setTime(t: number) {
  if (Math.abs(t - time) < 0.05) return;
  time = t;
  timeListeners.forEach((l) => l());
}

export function getPlayerState(): PlayerSnapshot {
  return state;
}

export function getTime(): number {
  return time;
}

export function usePlayer(): PlayerSnapshot {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
  );
}

/** Current playback time in seconds; updates about four times a second while playing. */
export function useTime(): number {
  return useSyncExternalStore(
    (l) => {
      timeListeners.add(l);
      return () => timeListeners.delete(l);
    },
    () => time,
  );
}

export function currentItem(s: PlayerSnapshot = state): QueueItem | null {
  return s.cursor ? (s.queue[s.order[s.cursor.slot]] ?? null) : null;
}

export function clipsOf(song: Song, s: PlayerSnapshot = state): Clip[] {
  return clipsFor(song, s.prefs.mode, s.fullSet);
}

export function navContext(s: PlayerSnapshot = state): NavContext<QueueItem> {
  return {
    items: s.queue,
    order: s.order,
    clipCount: (item) => clipsOf(item.song, s).length,
    playable: (item) => !(item.song.videoId in s.unavailable),
    repeat: s.prefs.repeat,
  };
}

/**
 * The categories whose next page must be loaded before moving from `cursor` to `target` (null = the
 * end of the queue): straight order loads the current song's category when the move leaves its
 * loaded songs; shuffle loads every category of the scope with more when the move wraps or ends.
 */
function categoriesToExtend(s: PlayerSnapshot, cursor: Cursor, target: Cursor | null): string[] {
  if (!s.queueScope || getLibrary().generation !== s.queueScope.generation) return [];
  const scope = getScope(s.queueScope.id);
  if (!scope) return [];
  if (s.prefs.shuffle) {
    const leaving = target === null || target.slot <= cursor.slot;
    return leaving ? scope.categoryIds.filter((id) => hasMore(id)) : [];
  }
  const from = s.order[cursor.slot];
  const item = s.queue[from];
  if (!item) return [];
  const to = target ? s.order[target.slot] : null;
  const leaving = to === null || to <= from || s.queue[to].categoryId !== item.categoryId;
  return leaving && hasMore(item.categoryId) ? [item.categoryId] : [];
}

export function canGoNext(s: PlayerSnapshot = state): boolean {
  if (!s.cursor) return false;
  return nextClip(navContext(s), s.cursor) !== null || categoriesToExtend(s, s.cursor, null).length > 0;
}

export function canGoPrev(s: PlayerSnapshot = state): boolean {
  return !!s.cursor;
}

/* ------------------------------ player plumbing ------------------------------ */

function withPlayer(fn: (p: YTPlayer) => void) {
  if (player) fn(player);
  else pending = fn;
}

function startPoll() {
  pollTimer ??= setInterval(tick, POLL_MS);
}

function stopPoll() {
  if (pollTimer) clearInterval(pollTimer);
  pollTimer = null;
}

function readTime(): number | null {
  if (!player) return null;
  const t = player.getCurrentTime();
  return Number.isFinite(t) ? t : null;
}

function tick() {
  const { clip, status } = state;
  if (!player || !clip) return;
  const t = readTime();
  if (t === null) return;
  if (extending) return;
  if (awaiting) {
    const settled = t >= awaiting.start - 1 && t < clip.end;
    if (!settled && (awaiting.load || Date.now() - awaiting.at < SEEK_WAIT_MS)) return;
    awaiting = null;
  }
  setTime(t);
  if ((status === 'playing' || status === 'loading') && t >= clip.end) advance();
}

/** Start `videoId` at `startAt`: a seek when that video is already loaded, else a load. */
function playAt(videoId: string, startAt: number) {
  awaiting = { at: Date.now(), start: startAt, load: loadedVideoId !== videoId };
  setTime(startAt);
  withPlayer((p) => {
    if (loadedVideoId === videoId) {
      p.seekTo(startAt, true);
      p.playVideo();
    } else {
      p.loadVideoById({ videoId, startSeconds: startAt });
      loadedVideoId = videoId;
    }
  });
  startPoll();
}

/** Any new move cancels one that is waiting for a page. */
function newMove() {
  moveToken++;
  extending = false;
}

/** Starts loading the next page early when the song after `cursor` isn't loaded yet. */
function prefetch(cursor: Cursor) {
  for (const id of categoriesToExtend(state, cursor, nextSong(navContext(), cursor))) void loadMore(id);
}

function goTo(cursor: Cursor, opts: { clip?: Clip; startAt?: number } = {}) {
  newMove();
  const item = state.queue[state.order[cursor.slot]];
  const clip = opts.clip ?? clipsOf(item.song)[cursor.clip];
  set({ cursor, clip, status: 'loading' });
  playAt(item.song.videoId, opts.startAt ?? clip.start);
  prefetch(cursor);
}

function stopAtEnd() {
  newMove();
  awaiting = null;
  if (player) player.pauseVideo();
  set({ status: 'ended' });
}

type Pick = (ctx: NavContext<QueueItem>, cursor: Cursor) => Cursor | null;

/**
 * Moves to `pick(cursor)`; when that would leave the loaded songs of a category that has more, the
 * next page is loaded first (it joins the queue through `syncQueue`) and the move is worked out again.
 */
function moveForward(pick: Pick, atEnd: () => void) {
  const { cursor } = state;
  if (!cursor || extending) return;
  const target = pick(navContext(), cursor);
  const ids = categoriesToExtend(state, cursor, target);
  if (ids.length === 0) {
    if (target) goTo(target);
    else atEnd();
    return;
  }
  newMove();
  const token = moveToken;
  extending = true;
  void Promise.all(ids.map((id) => loadMore(id))).then(() => {
    if (token !== moveToken) return;
    extending = false;
    const again = state.cursor ? pick(navContext(), state.cursor) : null;
    if (again) goTo(again);
    else atEnd();
  });
}

/** The current clip finished. */
function advance() {
  moveForward(nextClip, stopAtEnd);
}

/** More songs of the queue's scope were loaded: add them to the queue (shuffled in when shuffle is on). */
function syncQueue() {
  const { queueScope } = state;
  if (!queueScope || getLibrary().generation !== queueScope.generation) return;
  const scope = getScope(queueScope.id);
  if (!scope || scope.items.length <= state.queue.length) return;
  const indexOf = new Map(scope.items.map((item, i) => [item, i]));
  const mapped = state.order.map((i) => indexOf.get(state.queue[i]));
  if (mapped.some((i) => i === undefined)) return;
  const kept = mapped as number[];
  const seen = new Set(kept);
  const added = scope.items.map((_, i) => i).filter((i) => !seen.has(i));
  const order = state.prefs.shuffle ? [...kept, ...shuffleOrder(added.length, null, random).map((i) => added[i])] : straightOrder(scope.items.length);
  const cursor = state.cursor ? { ...state.cursor, slot: state.prefs.shuffle ? state.cursor.slot : kept[state.cursor.slot] } : null;
  set({ queue: scope.items, order, cursor });
}

subscribeLibrary(syncQueue);

function onStateChange(s: number) {
  if (s === PlayerState.PLAYING) {
    if (state.status !== 'ended') set({ status: 'playing' });
  } else if (s === PlayerState.PAUSED) {
    if (state.status === 'playing' || state.status === 'loading') set({ status: 'paused' });
  } else if (s === PlayerState.ENDED) {
    if (!awaiting && state.status !== 'ended') advance();
  }
}

function onError(code: number) {
  const item = currentItem();
  loadedVideoId = null;
  awaiting = null;
  if (!item || !state.cursor) return;
  set({ unavailable: { ...state.unavailable, [item.song.videoId]: code } });
  moveForward(nextSong, stopAtEnd);
}

/**
 * Creates the YouTube player inside `host` (the visible player box). Returns the cleanup.
 * Safe under StrictMode's mount → unmount → mount.
 */
export function attachPlayer(host: HTMLElement): () => void {
  let cancelled = false;
  let created: YTPlayer | null = null;
  set({ player: 'loading', playerError: null });
  loadYouTubeApi().then(
    (api) => {
      if (cancelled) return;
      const p = createPlayer(api, host, {
        onReady: () =>
          queueMicrotask(() => {
            if (cancelled) return;
            player = p;
            set({ player: 'ready' });
            const run = pending;
            pending = null;
            run?.(p);
          }),
        onStateChange: (s) => {
          if (player === p) onStateChange(s);
        },
        onError: (code) => {
          if (player === p) onError(code);
        },
      });
      created = p;
    },
    (err: unknown) => {
      if (!cancelled) set({ player: 'error', playerError: err instanceof Error ? err.message : String(err) });
    },
  );
  return () => {
    cancelled = true;
    if (created && player === created) {
      player = null;
      loadedVideoId = null;
      stopPoll();
      if (state.status === 'playing' || state.status === 'loading') set({ status: 'paused' });
    }
    created?.destroy();
    host.replaceChildren();
  };
}

/* ---------------------------------- actions ---------------------------------- */

function savePrefs(prefs: Prefs) {
  writePrefs(prefs);
  set({ prefs, fullSet: new Set(prefs.fullSong) });
}

/** The current song's effective mode changed: keep going without a restart when possible. */
function applyModeChange(before: Mode) {
  const item = currentItem();
  const { cursor } = state;
  if (!item || !cursor || state.status === 'idle' || state.status === 'ended') return;
  const after = effectiveMode(item.song.videoId, state.prefs.mode, state.fullSet);
  if (after === before) return;
  const loaded = player !== null && loadedVideoId === item.song.videoId;
  const t = (loaded ? readTime() : null) ?? state.clip?.start ?? 0;
  const out = afterToggle(item.song, after, t);
  if (out.action === 'next-song') {
    moveForward(nextSong, stopAtEnd);
    return;
  }
  const nextCursor = { slot: cursor.slot, clip: out.clipIndex };
  if (!loaded) {
    goTo(nextCursor, { clip: out.clip, startAt: out.action === 'continue' ? t : out.clip.start });
    return;
  }
  set({ cursor: nextCursor, clip: out.clip });
  if (out.action === 'seek') {
    awaiting = { at: Date.now(), start: out.clip.start, load: false };
    setTime(out.clip.start);
    player?.seekTo(out.clip.start, true);
  }
}

function currentMode(): Mode | null {
  const item = currentItem();
  return item ? effectiveMode(item.song.videoId, state.prefs.mode, state.fullSet) : null;
}

export function setView(scope: Scope | null) {
  if (scope !== state.view) set({ view: scope });
}

function setQueue(scope: Scope, order: number[]) {
  set({ queue: scope.items, queueScope: { id: scope.id, generation: scope.generation }, order });
}

/** Play `scope.items[index]` (optionally from one of its segments) and queue the rest of the scope. */
export function playFrom(scope: Scope, index: number, segment?: Segment) {
  const { items } = scope;
  const order = state.prefs.shuffle ? shuffleOrder(items.length, index, random) : straightOrder(items.length);
  setQueue(scope, order);
  const slot = order.indexOf(index);
  const song = items[index].song;
  if (segment) {
    const s = segmentStart(song, effectiveMode(song.videoId, state.prefs.mode, state.fullSet), segment);
    goTo({ slot, clip: s.clipIndex }, { clip: s.clip, startAt: s.startAt });
    return;
  }
  const start = firstPlayable(navContext(), slot);
  if (start) goTo(start);
}

/** "Play all": the whole scope from its first song (a random one with shuffle on). */
export function playAll(scope: Scope) {
  if (scope.items.length === 0) return;
  setQueue(scope, state.prefs.shuffle ? shuffleOrder(scope.items.length, null, random) : straightOrder(scope.items.length));
  const start = firstPlayable(navContext(), 0);
  if (start) goTo(start);
}

export function togglePlay() {
  const { status, cursor } = state;
  if (!cursor) {
    if (state.view) playAll(state.view);
    return;
  }
  if (status === 'playing' || status === 'loading') {
    newMove();
    awaiting = null;
    withPlayer((p) => p.pauseVideo());
    set({ status: 'paused' });
  } else if (status === 'paused') {
    const item = currentItem();
    if (item && player && loadedVideoId === item.song.videoId) {
      player.playVideo();
      set({ status: 'loading' });
      startPoll();
    } else {
      goTo(cursor, { clip: state.clip ?? undefined });
    }
  } else {
    const start = firstPlayable(navContext(), status === 'ended' ? 0 : cursor.slot);
    if (start) goTo(start);
  }
}

export function next() {
  moveForward(nextClip, () => {});
}

export function prev() {
  const { cursor, clip } = state;
  if (!cursor || !clip) return;
  const t = readTime() ?? clip.start;
  const c = t - clip.start > RESTART_THRESHOLD ? null : prevClip(navContext(), cursor);
  if (c) goTo(c);
  else goTo(cursor, { clip });
}

export function nextSongAction() {
  moveForward(nextSong, () => {});
}

export function prevSongAction() {
  if (!state.cursor) return;
  const c = prevSong(navContext(), state.cursor);
  if (c) goTo(c);
}

export function setMode(mode: Mode) {
  if (mode === state.prefs.mode) return;
  const before = currentMode();
  savePrefs({ ...state.prefs, mode });
  if (before) applyModeChange(before);
}

export function setFullSong(videoId: string, on: boolean) {
  if (state.fullSet.has(videoId) === on) return;
  const before = currentMode();
  const fullSong = on ? [...state.prefs.fullSong, videoId] : state.prefs.fullSong.filter((id) => id !== videoId);
  savePrefs({ ...state.prefs, fullSong });
  if (before && currentItem()?.song.videoId === videoId) applyModeChange(before);
}

export function toggleShuffle() {
  const shuffle = !state.prefs.shuffle;
  savePrefs({ ...state.prefs, shuffle });
  if (state.queue.length === 0) return;
  const current = state.cursor ? state.order[state.cursor.slot] : null;
  const order = shuffle ? shuffleOrder(state.queue.length, current, random) : straightOrder(state.queue.length);
  const cursor = state.cursor && current !== null ? { ...state.cursor, slot: order.indexOf(current) } : state.cursor;
  set({ order, cursor });
}

export function toggleRepeat() {
  savePrefs({ ...state.prefs, repeat: !state.prefs.repeat });
}

export function errorText(videoId: string, s: PlayerSnapshot = state): string | null {
  const code = s.unavailable[videoId];
  return code === undefined ? null : describePlayerError(code);
}

/** Tests: forget everything (the player itself is owned by the mounted panel). */
export function resetPlayer(rng: () => number = Math.random) {
  stopPoll();
  pending = null;
  loadedVideoId = null;
  awaiting = null;
  newMove();
  random = rng;
  time = 0;
  state = initialState();
  listeners.forEach((l) => l());
}
