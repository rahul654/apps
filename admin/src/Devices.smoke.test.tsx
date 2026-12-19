// @vitest-environment jsdom
/**
 * Smoke test for the My Devices tool: the hub address comes from devicesHub only when the page opens,
 * the socket says hello with the admin token, the device list renders, Kick needs a hold and sends
 * {t:'kick'}, the file browser lists folders first, and leaving the page closes the socket.
 * fetch is a tiny fake of the apps-admin script; WebSocket is a fake class.
 */
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { bytesToBase64, bytesToBase64Url, encryptSegment, importTransferKey, SEGMENT } from './lib/fileShareCrypto';

vi.mock('./lib/env', () => ({ SCRIPT_URL: 'http://mock/exec' }));

const HUB = 'wss://hub.example/fs/ui';
let hubUrl = HUB;
let calls: Record<string, unknown>[] = [];
/** The fake transfer script: encrypted file per down ticket, and the tickets removed. */
const transferFiles = new Map<string, Uint8Array<ArrayBuffer>>();
let transferRemoved: string[] = [];

function transferScript(body: Record<string, unknown>): Record<string, unknown> {
  const data = transferFiles.get(String(body.ticket));
  if (body.action === 'remove') {
    transferRemoved.push(String(body.ticket));
    return { ok: true };
  }
  if (body.action === 'down' && data) {
    const off = Number(body.offset);
    return { ok: true, data: bytesToBase64(data.subarray(off, off + Number(body.length))), size: data.length };
  }
  return { ok: false, error: 'not-found' };
}

/** An in-memory stand-in for a FileSystemDirectoryHandle. */
class MemDir {
  dirs = new Map<string, MemDir>();
  files = new Map<string, Uint8Array>();
  constructor(readonly name: string) {}
  async getDirectoryHandle(n: string, o: { create?: boolean } = {}): Promise<MemDir> {
    if (this.files.has(n)) throw new DOMException('file', 'TypeMismatchError');
    let d = this.dirs.get(n);
    if (!d) {
      if (!o.create) throw new DOMException('missing', 'NotFoundError');
      d = new MemDir(n);
      this.dirs.set(n, d);
    }
    return d;
  }
  async getFileHandle(n: string, o: { create?: boolean } = {}) {
    if (this.dirs.has(n)) throw new DOMException('folder', 'TypeMismatchError');
    if (!this.files.has(n) && !o.create) throw new DOMException('missing', 'NotFoundError');
    return {
      createWritable: async () => {
        const parts: Uint8Array[] = [];
        return {
          write: async (d: Uint8Array) => void parts.push(new Uint8Array(d)),
          close: async () => {
            const out = new Uint8Array(parts.reduce((k, p) => k + p.length, 0));
            let at = 0;
            for (const p of parts) {
              out.set(p, at);
              at += p.length;
            }
            this.files.set(n, out);
          },
          abort: async () => {},
        };
      },
    };
  }
}

function script(body: Record<string, unknown>): Record<string, unknown> {
  calls.push(body);
  switch (body.action) {
    case 'login':
      return body.password === 'pw' ? { ok: true, token: 'tok-1', ttl: 43_200_000 } : { ok: false, error: 'wrong-password' };
    case 'check':
      return { ok: true, ttl: 1000 };
    case 'devicesHub':
      if (body.token !== 'tok-1') return { ok: false, error: 'invalid' };
      return hubUrl ? { ok: true, url: hubUrl } : { ok: false, error: 'not-configured' };
  }
  return { ok: false, error: 'bad-request' };
}

class FakeSocket {
  static instances: FakeSocket[] = [];
  url: string;
  readyState = 0;
  sent: Record<string, unknown>[] = [];
  closed: { code?: number } | null = null;
  onopen: (() => void) | null = null;
  onmessage: ((e: { data: string }) => void) | null = null;
  onclose: ((e: { code: number }) => void) | null = null;
  onerror: (() => void) | null = null;
  constructor(url: string) {
    this.url = url;
    FakeSocket.instances.push(this);
  }
  onSend: ((m: Record<string, unknown>) => void) | null = null;
  send(text: string) {
    const m = JSON.parse(text) as Record<string, unknown>;
    this.sent.push(m);
    this.onSend?.(m);
  }
  close(code?: number) {
    this.closed = { code };
    this.readyState = 3;
  }
  open() {
    this.readyState = 1;
    this.onopen?.();
  }
  receive(msg: Record<string, unknown>) {
    this.onmessage?.({ data: JSON.stringify(msg) });
  }
  last(t: string) {
    return [...this.sent].reverse().find((m) => m.t === t);
  }
}

const now = Date.now();
const DEVICES = [
  { id: 'd1', name: 'laptop-b-win', os: 'windows', user: 'rahul', online: true, lastSeen: now, joinedAt: now - 86_400_000, info: { hostname: 'B', os: 'windows', user: 'rahul', sep: '\\', home: 'C:\\Users\\rahul' } },
  { id: 'd2', name: 'old-mac', os: 'mac', user: 'r', online: false, lastSeen: now - 3 * 3_600_000, joinedAt: now - 2 * 86_400_000, info: null },
];

beforeAll(() => {
  (globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});

beforeEach(() => {
  vi.resetModules();
  localStorage.clear();
  calls = [];
  hubUrl = HUB;
  FakeSocket.instances = [];
  transferFiles.clear();
  transferRemoved = [];
  vi.stubGlobal('WebSocket', FakeSocket);
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: RequestInit) => {
      const body = JSON.parse(String(init.body)) as Record<string, unknown>;
      return new Response(JSON.stringify(String(url).includes('transfer.example') ? transferScript(body) : script(body)), { status: 200 });
    }),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
  document.body.innerHTML = '';
});

const text = () => document.body.textContent ?? '';
const button = (label: string) =>
  [...document.querySelectorAll('button')].find((b) => b.getAttribute('aria-label') === label || b.textContent?.trim() === label) as HTMLButtonElement | undefined;

async function render(path: string) {
  const errors: unknown[] = [];
  const spy = vi.spyOn(console, 'error').mockImplementation((...args) => errors.push(args));
  const { default: App } = await import('./App');
  const el = document.createElement('div');
  document.body.appendChild(el);
  const root = createRoot(el);
  await act(async () => {
    root.render(
      <MemoryRouter initialEntries={[path]}>
        <App />
      </MemoryRouter>,
    );
  });
  const waitFor = async (check: () => boolean) => {
    for (let i = 0; i < 200 && !check(); i++) {
      await act(async () => {
        await new Promise((r) => setTimeout(r, 10));
      });
    }
    expect(check()).toBe(true);
  };
  const click = async (target: Element | null | undefined) => {
    expect(target).toBeTruthy();
    await act(async () => {
      (target as HTMLElement).click();
    });
  };
  const hold = async (target: Element | null | undefined, ms: number) => {
    expect(target).toBeTruthy();
    await act(async () => {
      target!.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, pointerId: 1 }));
      await new Promise((r) => setTimeout(r, ms));
      target!.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, button: 0, pointerId: 1 }));
      await new Promise((r) => setTimeout(r, 450));
    });
  };
  const login = async () => {
    const input = document.querySelector('input[type=password]') as HTMLInputElement;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, 'pw');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await click(button('Log in'));
    await waitFor(() => !document.querySelector('input[type=password]'));
  };
  const step = (fn: () => void) => act(async () => fn());
  return {
    errors,
    waitFor,
    click,
    hold,
    login,
    step,
    done: async () => {
      await act(async () => root.unmount());
      spy.mockRestore();
    },
  };
}

describe('My Devices', () => {
  it('asks for the hub only on the Devices page; the home page shows the tool card', async () => {
    const r = await render('/');
    await r.login();
    expect(text()).toContain('My Devices');
    await act(async () => {
      await new Promise((res) => setTimeout(res, 30));
    });
    expect(calls.some((c) => c.action === 'devicesHub')).toBe(false);
    expect(FakeSocket.instances).toHaveLength(0);
    await r.done();
  });

  it('connects, lists devices, kicks after a hold and closes the socket on leaving', async () => {
    const r = await render('/devices');
    await r.login();
    await r.waitFor(() => FakeSocket.instances.length === 1);
    const sock = FakeSocket.instances[0];
    expect(sock.url).toBe(HUB);
    expect(calls.find((c) => c.action === 'devicesHub')).toMatchObject({ token: 'tok-1' });

    await r.step(() => sock.open());
    expect(sock.sent[0]).toEqual({ t: 'hello', token: 'tok-1' });
    await r.step(() => sock.receive({ t: 'hello-ok', devices: DEVICES, transferUrl: 'https://transfer.example/exec' }));
    await r.waitFor(() => text().includes('laptop-b-win'));
    expect(text()).toContain('Connected');
    expect(text()).toContain('old-mac');
    expect(text()).toContain('online now');
    expect(text()).toContain('last seen 3 h ago');
    expect(button('Browse old-mac')!.disabled).toBe(true);

    // A plain click only shows the hint; a long hold sends the kick.
    await r.click(button('Kick laptop-b-win'));
    expect(sock.last('kick')).toBeUndefined();
    await r.hold(button('Kick laptop-b-win'), 1600);
    const kick = sock.last('kick');
    expect(kick).toMatchObject({ t: 'kick', device: 'd1' });
    await r.step(() => sock.receive({ t: 'res', id: kick!.id, ok: true }));
    await r.step(() => sock.receive({ t: 'devices', devices: [DEVICES[1]] }));
    await r.waitFor(() => text().includes('laptop-b-win was removed.'));
    expect(button('Kick laptop-b-win')).toBeUndefined();

    expect(r.errors).toEqual([]);
    await r.done();
    expect(sock.closed).toEqual({ code: 1000 });
  });

  it('browses a device: drives, then a folder with folders first; errors in plain words', async () => {
    const r = await render('/devices');
    await r.login();
    await r.waitFor(() => FakeSocket.instances.length === 1);
    const sock = FakeSocket.instances[0];
    await r.step(() => sock.open());
    await r.step(() => sock.receive({ t: 'hello-ok', devices: DEVICES, transferUrl: 'https://transfer.example/exec' }));
    await r.waitFor(() => !!button('Browse laptop-b-win'));
    await r.click(button('Browse laptop-b-win'));

    const roots = sock.last('req')!;
    expect(roots).toMatchObject({ device: 'd1', op: 'roots', args: {} });
    await r.step(() => sock.receive({ t: 'res', id: roots.id, ok: true, result: { home: 'C:\\Users\\rahul', roots: [{ name: 'C:', path: 'C:\\' }] } }));
    await r.waitFor(() => text().includes('Drives') && text().includes('C:'));

    await r.click([...document.querySelectorAll('.fb-name')].find((b) => b.textContent?.includes('Home')));
    const list = sock.last('req')!;
    expect(list).toMatchObject({ op: 'list', args: { path: 'C:\\Users\\rahul', offset: 0, limit: 200, sort: 'name', order: 'asc', filter: '' } });
    await r.step(() =>
      sock.receive({
        t: 'res',
        id: list.id,
        ok: true,
        result: {
          path: 'C:\\Users\\rahul',
          parent: 'C:\\Users',
          items: [
            { name: 'Documents', dir: true, size: 0, mtime: now },
            { name: 'notes.txt', dir: false, size: 2048, mtime: now },
          ],
          total: 2,
          offset: 0,
          limit: 200,
        },
      }),
    );
    await r.waitFor(() => text().includes('notes.txt'));
    expect([...document.querySelectorAll('.fb-row .fb-name')].map((e) => e.textContent)).toEqual(['Documents', 'notes.txt']);
    expect(text()).toContain('2.0 KB');
    expect(button('Rename notes.txt')).toBeTruthy();

    // Deleting a file needs a hold and sends delete; the agent's error shows in plain words.
    await r.hold(button('Delete notes.txt'), 1000);
    const del = sock.last('req')!;
    expect(del).toMatchObject({ op: 'delete', args: { path: 'C:\\Users\\rahul\\notes.txt' } });
    await r.step(() => sock.receive({ t: 'res', id: del.id, ok: false, error: 'permission' }));
    await r.waitFor(() => text().includes('permission denied'));

    // A folder delete asks first and says everything inside goes too.
    await r.click(button('Delete folder Documents'));
    expect(text()).toContain('and everything inside it');
    await r.hold(button('Hold to delete all'), 1600);
    expect(sock.last('req')).toMatchObject({ op: 'delete', args: { path: 'C:\\Users\\rahul\\Documents', recursive: true } });

    await r.done();
  });

  it('sorts, filters and pages through the agent; saves to Drive as a background job', async () => {
    const r = await render('/devices');
    await r.login();
    await r.waitFor(() => FakeSocket.instances.length === 1);
    const sock = FakeSocket.instances[0];
    await r.step(() => sock.open());
    await r.step(() => sock.receive({ t: 'hello-ok', devices: DEVICES, transferUrl: 'https://transfer.example/exec', jobs: [] }));
    await r.waitFor(() => !!button('Browse laptop-b-win'));
    await r.click(button('Browse laptop-b-win'));
    const roots = sock.last('req')!;
    await r.step(() => sock.receive({ t: 'res', id: roots.id, ok: true, result: { home: 'C:\\Users\\rahul', roots: [] } }));
    await r.waitFor(() => text().includes('Home'));
    await r.click([...document.querySelectorAll('.fb-name')].find((b) => b.textContent?.includes('Home')));

    const page = (offset: number, n: number) =>
      Array.from({ length: n }, (_, i) => ({ name: `file-${String(offset + i).padStart(5, '0')}.jpg`, dir: false, size: 1000, mtime: now }));
    const answer = async (items: unknown[], total: number, offset: number) => {
      const req = sock.last('req')!;
      await r.step(() => sock.receive({ t: 'res', id: req.id, ok: true, result: { path: 'C:\\Users\\rahul', parent: 'C:\\Users', items, total, offset, limit: 200 } }));
      return req;
    };
    await answer(page(0, 200), 10_000, 0);
    await r.waitFor(() => text().includes('1–200 of 10,000'));
    expect(document.querySelectorAll('.fb-row')).toHaveLength(200);

    // Next page → offset 200, same sort.
    await r.click(button('Next'));
    expect(sock.last('req')).toMatchObject({ op: 'list', args: { offset: 200, limit: 200, sort: 'name', order: 'asc' } });
    await answer(page(200, 200), 10_000, 200);
    await r.waitFor(() => text().includes('201–400 of 10,000'));

    // A sort change goes back to the first page and asks the agent.
    const select = document.querySelector('select.fb-sort') as HTMLSelectElement;
    await act(async () => {
      select.value = 'mtime-desc';
      select.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await r.waitFor(() => sock.last('req')!.args !== undefined && (sock.last('req')!.args as { sort: string }).sort === 'mtime');
    expect(sock.last('req')).toMatchObject({ args: { offset: 0, sort: 'mtime', order: 'desc' } });
    await answer(page(0, 3), 3, 0);
    await r.waitFor(() => text().includes('file-00002.jpg'));

    // The name filter waits for typing to stop.
    const before = sock.sent.length;
    const box = document.querySelector('input[type=search]') as HTMLInputElement;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(box, 'IMG');
      box.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(sock.sent.length).toBe(before);
    await r.waitFor(() => sock.sent.length > before);
    expect(sock.last('req')).toMatchObject({ op: 'list', args: { filter: 'IMG', offset: 0, sort: 'mtime' } });
    await answer([{ name: 'IMG_1.jpg', dir: false, size: 5, mtime: now }, { name: 'IMG_2.jpg', dir: false, size: 6, mtime: now }], 2, 0);
    await r.waitFor(() => text().includes('IMG_2.jpg'));

    // Turn on "Save to Drive", select both, start a keep job.
    await r.click(document.querySelector('input[role=switch]'));
    expect(localStorage.getItem('admin:devices:keepInDrive')).toBe('1');
    expect(button('Download IMG_1.jpg')).toBeUndefined();
    expect(button('Save IMG_1.jpg to Drive')).toBeTruthy();
    await r.click(document.querySelector('.fb-select input[type=checkbox]'));
    await r.click([...document.querySelectorAll('button')].find((b) => b.textContent?.includes('Save selected to Drive')));
    const keep = sock.last('req')!;
    expect(keep).toMatchObject({ t: 'req', device: 'd1', op: 'keep', args: { paths: ['C:\\Users\\rahul\\IMG_1.jpg', 'C:\\Users\\rahul\\IMG_2.jpg'] } });
    await r.step(() => sock.receive({ t: 'res', id: keep.id, ok: true, result: { jobId: 'job-1', accepted: true } }));
    await r.waitFor(() => text().includes('Drive jobs'));
    expect(text()).toMatch(/file-share-kept\/laptop-b-win\/\d{4}-\d{2}-\d{2} \d{2}-\d{2}/);

    // Job pushes update the panel.
    await r.step(() =>
      sock.receive({ t: 'job', device: 'd1', jobId: 'job-1', dir: 'laptop-b-win/2026-12-19 18-05', state: 'running', files: 2, filesDone: 1, bytes: 11, bytesDone: 5, current: 'IMG_2.jpg', errors: [] }),
    );
    await r.waitFor(() => text().includes('Files 1/2'));
    expect(text()).toContain('Drive: file-share-kept/laptop-b-win/2026-12-19 18-05');
    expect(text()).toContain('Now: IMG_2.jpg');
    await r.step(() =>
      sock.receive({ t: 'job', device: 'd1', jobId: 'job-1', state: 'failed', files: 2, filesDone: 1, bytes: 11, bytesDone: 5, current: '', errors: [{ path: 'C:\\Users\\rahul\\IMG_2.jpg', error: 'permission' }] }),
    );
    await r.waitFor(() => text().includes('Failed') && text().includes('1 problem'));
    expect(r.errors).toEqual([]);
    await r.done();
  });

  it('bulk-deletes with one delete op per item, then sums up and reloads', async () => {
    const r = await render('/devices');
    await r.login();
    await r.waitFor(() => FakeSocket.instances.length === 1);
    const sock = FakeSocket.instances[0];
    await r.step(() => sock.open());
    await r.step(() => sock.receive({ t: 'hello-ok', devices: DEVICES, transferUrl: 'https://transfer.example/exec', jobs: [] }));
    await r.waitFor(() => !!button('Browse laptop-b-win'));
    await r.click(button('Browse laptop-b-win'));
    const roots = sock.last('req')!;
    await r.step(() => sock.receive({ t: 'res', id: roots.id, ok: true, result: { home: 'C:\\Users\\rahul', roots: [] } }));
    await r.waitFor(() => text().includes('Home'));
    await r.click([...document.querySelectorAll('.fb-name')].find((b) => b.textContent?.includes('Home')));
    const items = [
      { name: 'Photos', dir: true, size: 0, mtime: now },
      { name: 'a.txt', dir: false, size: 10, mtime: now },
      { name: 'b.txt', dir: false, size: 20, mtime: now },
    ];
    const list = sock.last('req')!;
    await r.step(() => sock.receive({ t: 'res', id: list.id, ok: true, result: { path: 'C:\\Users\\rahul', parent: 'C:\\Users', items, total: 3, offset: 0, limit: 200 } }));
    await r.waitFor(() => text().includes('b.txt'));
    expect(button('Download folder Photos')).toBeTruthy();

    // Bulk delete with a folder in it: a dialog first, then one delete op at a time, then a summary and a reload.
    await r.click(document.querySelector('.fb-select input[type=checkbox]'));
    await r.waitFor(() => text().includes('3 selected'));
    expect(button('Download selected')).toBeTruthy();
    await r.click(button('Delete selected'));
    expect(text()).toContain('folders with everything inside');
    await r.hold(button('Hold to delete all'), 1600);
    const deletes: Record<string, unknown>[] = [];
    for (const [i, it] of items.entries()) {
      await r.waitFor(() => sock.sent.filter((m) => m.op === 'delete').length === i + 1);
      const del = sock.last('req')!;
      deletes.push(del);
      await r.step(() => sock.receive({ t: 'res', id: del.id, ok: i !== 2, ...(i === 2 ? { error: 'permission' } : {}) }));
      expect(del.args).toEqual(it.dir ? { path: `C:\\Users\\rahul\\${it.name}`, recursive: true } : { path: `C:\\Users\\rahul\\${it.name}` });
    }
    expect(deletes).toHaveLength(3);
    await r.waitFor(() => sock.last('req')!.op === 'list');
    const reload = sock.last('req')!;
    await r.step(() => sock.receive({ t: 'res', id: reload.id, ok: true, result: { path: 'C:\\Users\\rahul', parent: 'C:\\Users', items: [items[2]], total: 1, offset: 0, limit: 200 } }));
    await r.waitFor(() => text().includes('Deleted 2, 1 failed: b.txt'));
    expect(r.errors).toEqual([]);
    await r.done();
  });


  /** Opens laptop-b-win's Home folder with an agent that answers list/send by itself from `tree`. */
  async function openHomeWithAgent(r: Awaited<ReturnType<typeof render>>, tree: Record<string, { name: string; dir: boolean; size: number; mtime: number }[]>, contents: Record<string, string>, pageSize = 500) {
    await r.login();
    await r.waitFor(() => FakeSocket.instances.length === 1);
    const sock = FakeSocket.instances[0];
    await r.step(() => sock.open());
    await r.step(() => sock.receive({ t: 'hello-ok', devices: DEVICES, transferUrl: 'https://transfer.example/exec', jobs: [] }));
    const key = new Uint8Array(32).map((_, i) => i + 1);
    const keyText = bytesToBase64Url(key);
    const cryptoKey = await importTransferKey(keyText);
    let n = 0;
    sock.onSend = (m) => {
      if (m.t !== 'req') return;
      const args = m.args as Record<string, unknown>;
      setTimeout(async () => {
        if (m.op === 'roots') return sock.receive({ t: 'res', id: m.id, ok: true, result: { home: 'C:\\Users\\rahul', roots: [] } });
        if (m.op === 'list') {
          const all = tree[String(args.path)] ?? [];
          const off = Number(args.offset) || 0;
          const lim = Number(args.limit) === 500 ? Math.min(500, pageSize) : Number(args.limit) || 200; // pageSize only for the folder walk
          return sock.receive({ t: 'res', id: m.id, ok: true, result: { path: args.path, parent: null, items: all.slice(off, off + lim), total: all.length, offset: off, limit: lim } });
        }
        if (m.op === 'send') {
          const path = String(args.path);
          const plain = new TextEncoder().encode(contents[path] ?? '');
          const enc = await encryptSegment(cryptoKey, 0, plain);
          const ticket = `down-${++n}`;
          transferFiles.set(ticket, enc);
          return sock.receive({ t: 'res', id: m.id, ok: true, result: { tid: `t${n}`, name: path.split('\\').pop(), size: plain.length, key: keyText, ticket, segment: SEGMENT } });
        }
      }, 0);
    };
    await r.waitFor(() => !!button('Browse laptop-b-win'));
    await r.click(button('Browse laptop-b-win'));
    await r.waitFor(() => text().includes('Home'));
    await r.click([...document.querySelectorAll('.fb-name')].find((b) => b.textContent?.includes('Home')));
    await r.waitFor(() => document.querySelectorAll('.fb-row.picker').length === (tree['C:\\Users\\rahul'] ?? []).length);
    return sock;
  }

  const TREE = {
    'C:\\Users\\rahul': [
      { name: 'Photos', dir: true, size: 0, mtime: now },
      { name: 'a.txt', dir: false, size: 5, mtime: now },
      { name: 'b.txt', dir: false, size: 5, mtime: now },
    ],
    'C:\\Users\\rahul\\Photos': [
      { name: '2026', dir: true, size: 0, mtime: now },
      { name: 'p1.jpg', dir: false, size: 7, mtime: now },
    ],
    'C:\\Users\\rahul\\Photos\\2026': [
      { name: 'p2.jpg', dir: false, size: 7, mtime: now },
      { name: 'p3.jpg', dir: false, size: 7, mtime: now },
    ],
  };
  const CONTENTS = {
    'C:\\Users\\rahul\\a.txt': 'hello',
    'C:\\Users\\rahul\\Photos\\p1.jpg': 'photo-1',
    'C:\\Users\\rahul\\Photos\\2026\\p2.jpg': 'photo-2',
    'C:\\Users\\rahul\\Photos\\2026\\p3.jpg': 'photo-3',
  };

  it('downloads a file and a nested folder into a picked folder, folder by folder', async () => {
    const root = new MemDir('Downloads-here');
    root.files.set('a.txt', new TextEncoder().encode('older file'));
    const picker = vi.fn(async () => root);
    vi.stubGlobal('showDirectoryPicker', picker);
    const r = await render('/devices');
    // pageSize 1: the 2026 folder takes two list pages.
    const sock = await openHomeWithAgent(r, TREE, CONTENTS, 1);
    sock.sent.length = 0;
    await r.click(document.querySelector('input[aria-label="Select Photos"]'));
    await r.click(document.querySelector('input[aria-label="Select a.txt"]'));
    await r.click(button('Download selected'));
    expect(picker).toHaveBeenCalledWith({ mode: 'readwrite' });
    await r.waitFor(() => [...document.querySelectorAll('.tx-row')].some((li) => li.classList.contains('done')));

    const lists = sock.sent.filter((m) => m.op === 'list').map((m) => m.args as Record<string, unknown>);
    expect(lists).toContainEqual(expect.objectContaining({ path: 'C:\\Users\\rahul\\Photos', offset: 0, limit: 500 }));
    expect(lists).toContainEqual(expect.objectContaining({ path: 'C:\\Users\\rahul\\Photos\\2026', offset: 0, limit: 500 }));
    expect(lists).toContainEqual(expect.objectContaining({ path: 'C:\\Users\\rahul\\Photos\\2026', offset: 1, limit: 500 }));
    const sends = sock.sent.filter((m) => m.op === 'send').map((m) => (m.args as { path: string }).path);
    expect(sends.sort()).toEqual(Object.keys(CONTENTS).sort());
    expect(sock.sent.some((m) => m.op === 'zip')).toBe(false);

    const read = (d: MemDir, name: string) => new TextDecoder().decode(d.files.get(name));
    expect(read(root, 'a.txt')).toBe('older file'); // never overwritten…
    expect(read(root, 'a (2).txt')).toBe('hello'); // …the new one gets " (2)"
    const photos = root.dirs.get('Photos')!;
    expect(read(photos, 'p1.jpg')).toBe('photo-1');
    expect(read(photos.dirs.get('2026')!, 'p2.jpg')).toBe('photo-2');
    expect(read(photos.dirs.get('2026')!, 'p3.jpg')).toBe('photo-3');
    expect(text()).toContain('2 items → Downloads-here');
    expect(text()).toContain('4 files');
    expect(transferRemoved).toHaveLength(4);
    await r.done();
  });

  it('without a folder picker, downloads selected files one by one and says folders need Chrome or Edge', async () => {
    const saved: string[] = [];
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => 'blob:x', revokeObjectURL: () => {} }));
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      saved.push(this.download);
    });
    const r = await render('/devices');
    const sock = await openHomeWithAgent(r, TREE, { ...CONTENTS, 'C:\\Users\\rahul\\b.txt': 'bee' });
    sock.sent.length = 0;
    await r.click(document.querySelector('input[aria-label="Select Photos"]'));
    await r.click(document.querySelector('input[aria-label="Select a.txt"]'));
    await r.click(document.querySelector('input[aria-label="Select b.txt"]'));
    await r.click(button('Download selected'));
    await r.waitFor(() => text().includes('Folders need Chrome or Edge on a computer — or use Save to Drive.'));
    await r.waitFor(() => saved.length === 2);
    expect(saved).toEqual(['a.txt', 'b.txt']);
    expect(sock.sent.filter((m) => m.op === 'send').map((m) => (m.args as { path: string }).path)).toEqual(['C:\\Users\\rahul\\a.txt', 'C:\\Users\\rahul\\b.txt']);
    expect(sock.sent.some((m) => m.op === 'list' && String((m.args as { path: string }).path).endsWith('Photos'))).toBe(false);
    click.mockRestore();
    await r.done();
  });

  it('shows Drive jobs from hello-ok on the device list', async () => {
    localStorage.setItem('admin:devices:keepInDrive', '1');
    const r = await render('/devices');
    await r.login();
    await r.waitFor(() => FakeSocket.instances.length === 1);
    const sock = FakeSocket.instances[0];
    await r.step(() => sock.open());
    await r.step(() =>
      sock.receive({
        t: 'hello-ok',
        devices: DEVICES,
        transferUrl: 'https://transfer.example/exec',
        jobs: [{ device: 'd1', jobId: 'j9', dir: 'laptop-b-win/2026-12-19 09-00', state: 'done', files: 40, filesDone: 40, bytes: 2048, bytesDone: 2048, current: '', errors: [] }],
      }),
    );
    await r.waitFor(() => text().includes('Files 40/40'));
    expect(text()).toContain('file-share-kept/laptop-b-win/2026-12-19 09-00');
    await r.done();
  });

  it('says plainly when the hub address is not set up, without opening a socket', async () => {
    hubUrl = '';
    const r = await render('/devices');
    await r.login();
    await r.waitFor(() => text().includes('DEVICES_HUB_URL'));
    expect(text()).toContain('Not connected');
    expect(FakeSocket.instances).toHaveLength(0);
    await r.done();
  });

  it('retries a dead hub at most 3 times, then offers Retry', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const r = await render('/devices');
      await r.login();
      for (let n = 1; n <= 3; n++) {
        await r.waitFor(() => FakeSocket.instances.length === n);
        await r.step(() => FakeSocket.instances[n - 1].onclose?.({ code: 1006 }));
        await act(async () => {
          vi.advanceTimersByTime(6_000);
        });
      }
      await r.waitFor(() => text().includes('3 tries'));
      expect(FakeSocket.instances).toHaveLength(3);
      await r.click(button('Retry'));
      await r.waitFor(() => FakeSocket.instances.length === 4);
      await r.done();
    } finally {
      vi.useRealTimers();
    }
  });
});
