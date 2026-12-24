// @vitest-environment jsdom
/**
 * The queue across pages: the player plays the loaded songs of a library scope and loads the next
 * page itself when playback would move past the last loaded song of a category that has more.
 * A fake `window.YT` stands in for YouTube and a fake script for the network.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { YTPlayerOptions } from '../lib/youtube';
import { fakeScript, makeSong, type FakeScript } from '../testing/fakeScript';
import type { Catalog } from '../types';
import { getLibrary, getScope, loadMore, resetLibrary, startLibrary } from './library';
import { attachPlayer, canGoNext, currentItem, getPlayerState, nextSongAction, playFrom, resetPlayer, toggleShuffle } from './player';

class FakePlayer {
  loads: string[] = [];
  time = 0;
  constructor(
    _el: HTMLElement,
    public options: YTPlayerOptions,
  ) {
    setTimeout(() => options.events?.onReady?.({ target: this as never, data: null }), 0);
  }
  loadVideoById(o: { videoId: string; startSeconds?: number }) {
    this.loads.push(o.videoId);
    this.time = o.startSeconds ?? 0;
    setTimeout(() => this.options.events?.onStateChange?.({ target: this as never, data: 1 }), 0);
  }
  seekTo(s: number) {
    this.time = s;
  }
  playVideo() {}
  pauseVideo() {}
  getCurrentTime() {
    return this.time;
  }
  getPlayerState() {
    return 1;
  }
  destroy() {}
}

function catalog(prefix = 'Song'): Catalog {
  const songs = (from: number, n: number) => Array.from({ length: n }, (_, i) => makeSong(from + i, { name: `${prefix} ${from + i}` }));
  return {
    version: 1,
    generatedAt: '2026-12-10',
    categories: [
      { id: 'new-hindi', title: 'New Hindi Hits', playlistId: 'PL1', songs: songs(1, 35) },
      { id: 'english-pop', title: 'English Pop', playlistId: 'PL2', songs: songs(100, 3) },
    ],
  };
}

const wait = (ms = 10) => new Promise((r) => setTimeout(r, ms));
const id = (n: number) => makeSong(n).videoId;

let script: FakeScript;
let yt: FakePlayer;
let detach: () => void;

beforeEach(async () => {
  localStorage.clear();
  resetLibrary();
  resetPlayer(() => 0.42);
  script = fakeScript(catalog());
  window.YT = {
    Player: function (el: HTMLElement, options: YTPlayerOptions) {
      yt = new FakePlayer(el, options);
      return yt;
    } as unknown as NonNullable<typeof window.YT>['Player'],
  };
  detach = attachPlayer(document.createElement('div'));
  await startLibrary({ url: 'https://script.test/exec', fetchImpl: script.fetch, timeoutMs: 1000 });
  await wait();
});

afterEach(() => {
  detach();
  resetPlayer();
  resetLibrary();
});

/** Lets the current clip (20–50 s for every test song) run to its end. */
async function finishClip() {
  await wait(300);
  yt.time = 50;
  await wait(300);
}

describe('playing past the loaded songs', () => {
  it('the last loaded song of a category fetches the next page early, and the queue carries on into it', async () => {
    playFrom(getScope('c:new-hindi')!, 29);
    await wait(50);
    expect(yt.loads).toEqual([id(30)]);
    expect(script.pages().at(-1)).toMatchObject({ category: 'new-hindi', offset: 30 });
    expect(getPlayerState().queue).toHaveLength(35);
    expect(currentItem()!.song.name).toBe('Song 30');
    await finishClip();
    expect(yt.loads.at(-1)).toBe(id(31));
    expect(getPlayerState().cursor!.slot).toBe(30);
  });

  it('when the page is still loading at the clip end, playback waits for it instead of stopping', async () => {
    script.holdPages = true;
    playFrom(getScope('c:new-hindi')!, 29);
    expect(canGoNext()).toBe(true);
    await finishClip();
    expect(yt.loads).toEqual([id(30)]);
    expect(getPlayerState().status).not.toBe('ended');
    script.release();
    await wait(50);
    expect(yt.loads.at(-1)).toBe(id(31));
  });

  it('on the All page the next page joins its own category, before the next category', async () => {
    playFrom(getScope('all')!, 29);
    await wait(50);
    const names = getPlayerState().queue.map((q) => q.song.name);
    expect(names.slice(28, 37)).toEqual(['Song 29', 'Song 30', 'Song 31', 'Song 32', 'Song 33', 'Song 34', 'Song 35', 'Song 100', 'Song 101']);
    expect(getPlayerState().cursor!.slot).toBe(29);
    await finishClip();
    expect(yt.loads.at(-1)).toBe(id(31));
  });

  it('"Load more" on the page also grows the queue that is playing', async () => {
    playFrom(getScope('all')!, 0);
    await wait(50);
    expect(getPlayerState().queue).toHaveLength(33);
    await loadMore('new-hindi');
    const { queue, order, cursor } = getPlayerState();
    expect(queue).toHaveLength(38);
    expect(order).toEqual(queue.map((_, i) => i));
    expect(cursor!.slot).toBe(0);
    expect(currentItem()!.song.name).toBe('Song 1');
  });

  it('with shuffle the new page is shuffled in after the loaded songs when the shuffled order runs out', async () => {
    toggleShuffle();
    playFrom(getScope('c:new-hindi')!, 0);
    await wait(50);
    for (let i = 0; i < 29; i++) {
      nextSongAction();
      await wait(5);
    }
    await wait(50);
    const { order, queue, cursor } = getPlayerState();
    expect(cursor!.slot).toBe(29);
    expect(queue).toHaveLength(35);
    expect(new Set(order.slice(0, 30))).toEqual(new Set(Array.from({ length: 30 }, (_, i) => i)));
    expect([...order.slice(30)].sort((a, b) => a - b)).toEqual([30, 31, 32, 33, 34]);
    nextSongAction();
    await wait(20);
    expect(Number(currentItem()!.song.name.split(' ')[1])).toBeGreaterThan(30);
  });

  it('when the next page can’t be loaded, the queue ends as before', async () => {
    script.failing = true;
    playFrom(getScope('c:new-hindi')!, 29);
    await finishClip();
    await wait(50);
    expect(getPlayerState().status).toBe('ended');
    expect(getLibrary().more['new-hindi']).toBe('error');
  });

  it('a new revision never changes the queue that is playing', async () => {
    playFrom(getScope('c:new-hindi')!, 0);
    await wait(50);
    const queue = getPlayerState().queue;
    script.catalog = catalog('New');
    script.revision = 4;
    await loadMore('new-hindi');
    expect(getLibrary().revision).toBe(4);
    expect(getPlayerState().queue).toBe(queue);
    expect(getPlayerState().status).toBe('playing');
    expect(currentItem()!.song.name).toBe('Song 1');
  });
});
