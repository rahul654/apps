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

vi.mock('./lib/env', () => ({ SCRIPT_URL: 'http://mock/exec' }));

const HUB = 'wss://hub.example/fs/ui';
let hubUrl = HUB;
let calls: Record<string, unknown>[] = [];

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
  send(text: string) {
    this.sent.push(JSON.parse(text) as Record<string, unknown>);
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
  vi.stubGlobal('WebSocket', FakeSocket);
  vi.stubGlobal(
    'fetch',
    vi.fn(async (_url: string, init: RequestInit) => new Response(JSON.stringify(script(JSON.parse(String(init.body)) as Record<string, unknown>)), { status: 200 })),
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

  it('downloads a selection as one zip and bulk-deletes with one delete op per item', async () => {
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
    expect(button('Download folder Photos (.zip)')).toBeTruthy();

    // Select all → Download selected (.zip) sends one zip op with every path; the row shows the phases.
    await r.click(document.querySelector('.fb-select input[type=checkbox]'));
    await r.waitFor(() => text().includes('3 selected'));
    await r.click(button('Download selected (.zip)'));
    const zip = sock.last('req')!;
    expect(zip).toMatchObject({ op: 'zip', device: 'd1', args: { paths: ['C:\\Users\\rahul\\Photos', 'C:\\Users\\rahul\\a.txt', 'C:\\Users\\rahul\\b.txt'] } });
    await r.waitFor(() => text().includes('Zipping on the laptop…'));
    await r.step(() => sock.receive({ t: 'progress', id: zip.id, done: 5, total: 10, phase: 'uploading' }));
    await r.waitFor(() => text().includes('Uploading to Drive'));
    await r.step(() => sock.receive({ t: 'res', id: zip.id, ok: false, error: 'too-large' }));
    await r.waitFor(() => text().includes('Over 2 GB — use Save to Drive.'));

    // Bulk delete with a folder in it: a dialog first, then one delete op at a time, then a summary and a reload.
    await r.click(document.querySelector('.fb-select input[type=checkbox]'));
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
