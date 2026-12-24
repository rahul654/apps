import { useCallback, useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Banner } from '../components/EditorChrome';
import { Icon } from '../components/Icon';
import { Modal } from '../components/Modal';
import { baseName, crumbs, formatAgo, formatBytes, formatDate, joinPath, nameProblem, osLabel, sepFor } from '../lib/devicePaths';
import { HoldButton, ProgressButton } from '../lib/motion/motion';
import { useStore } from '../store/createStore';
import {
  cancelTransfer,
  clearFinishedJobs,
  clearFinishedTransfers,
  describeError,
  deviceErrorText,
  devices,
  deleteMany,
  downloadFromDevice,
  downloadToFolder,
  canPickFolder,
  pickFolder,
  keepInDrive,
  KEPT_ROOT,
  kickDevice,
  leaveDevices,
  openDevices,
  pauseDevice,
  readKeepPref,
  request,
  retryDevices,
  uploadToDevice,
  writeKeepPref,
  type Device,
  type Batch,
  type DriveJob,
  type Transfer,
} from '../store/devices';

type Notice = { kind: 'ok' | 'error'; text: string } | null;
type Item = { name: string; dir: boolean; size: number; mtime: number };
type Listing = { path: string; parent: string | null; items: Item[]; total: number; offset: number };

/** Rows per page of a folder (the agent sorts, filters and pages, so a huge folder costs one small message). */
export const PAGE_SIZE = 200;
const FILTER_DEBOUNCE_MS = 400;
const SORTS = [
  { value: 'name-asc', label: 'Name A–Z', sort: 'name', order: 'asc' },
  { value: 'name-desc', label: 'Name Z–A', sort: 'name', order: 'desc' },
  { value: 'mtime-desc', label: 'Newest first', sort: 'mtime', order: 'desc' },
  { value: 'mtime-asc', label: 'Oldest first', sort: 'mtime', order: 'asc' },
  { value: 'size-desc', label: 'Largest first', sort: 'size', order: 'desc' },
  { value: 'size-asc', label: 'Smallest first', sort: 'size', order: 'asc' },
] as const;
type SortValue = (typeof SORTS)[number]['value'];
type Roots = { home: string; roots: { name: string; path: string }[] };

const sepOf = (d: Device) => sepFor(d.os || d.info?.os || '', d.info?.sep);

export function DevicesPage() {
  const st = useStore(devices);
  const [selected, setSelected] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice>(null);

  useEffect(() => {
    openDevices();
    return () => leaveDevices();
  }, []);

  const running = st.transfers.some((t) => t.stage !== 'done' && t.stage !== 'error' && t.stage !== 'cancelled');
  useEffect(() => {
    if (!running) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [running]);

  const device = st.devices.find((d) => d.id === selected) ?? null;
  // A kicked device disappears from the list: fall back to the list.
  useEffect(() => {
    if (selected && st.phase === 'ready' && !st.devices.some((d) => d.id === selected)) setSelected(null);
  }, [selected, st.devices, st.phase]);

  return (
    <main className="page">
      <div className="page-title">
        <nav className="crumbs" aria-label="Breadcrumb">
          <Link to="/">Admin</Link>
          <Icon name="chevronRight" size={14} />
          {device ? (
            <>
              <button type="button" className="crumb-btn" onClick={() => setSelected(null)}>
                My Devices
              </button>
              <Icon name="chevronRight" size={14} />
              <span>{device.name}</span>
            </>
          ) : (
            <span>My Devices</span>
          )}
        </nav>
        <div className="row wrap between">
          <h1>{device ? device.name : 'My Devices'}</h1>
          <ConnectionPill />
        </div>
      </div>

      {st.problem && (
        <Banner
          kind="error"
          actions={
            <ProgressButton className="btn small" busy={false} onClick={retryDevices}>
              <Icon name="refresh" />
              Retry
            </ProgressButton>
          }
        >
          {st.problem.text}
        </Banner>
      )}
      {notice && (
        <Banner kind={notice.kind} onDismiss={() => setNotice(null)}>
          {notice.text}
        </Banner>
      )}

      {device ? (
        <>
          {/* Above the file list, so a running job stays in sight next to a 200-row page. */}
          <DriveJobs device={device} />
          <FileBrowser key={device.id} device={device} onBack={() => setSelected(null)} flash={setNotice} />
        </>
      ) : (
        <>
          <DeviceList onOpen={(id) => setSelected(id)} flash={setNotice} />
          <DriveJobs device={null} />
        </>
      )}

      <TransferList />
    </main>
  );
}

function ConnectionPill() {
  const { phase, tries } = useStore(devices);
  const label =
    phase === 'ready'
      ? 'Connected'
      : phase === 'hub'
        ? 'Finding the hub…'
        : phase === 'connecting'
          ? `Connecting… (try ${tries} of 3)`
          : phase === 'retrying'
            ? 'Connection lost, retrying…'
            : phase === 'failed'
              ? 'Not connected'
              : 'Idle';
  return (
    <span className={`conn-pill ${phase}`} role="status">
      {phase === 'hub' || phase === 'connecting' || phase === 'retrying' ? <span className="spinner" aria-hidden="true" /> : <span className="dot" aria-hidden="true" />}
      {label}
    </span>
  );
}

// ------------------------------------------------------------------------------- device list

function DeviceList({ onOpen, flash }: { onOpen: (id: string) => void; flash: (n: Notice) => void }) {
  const st = useStore(devices);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);

  const act = async (fn: () => Promise<void>, ok: string) => {
    try {
      await fn();
      flash({ kind: 'ok', text: ok });
    } catch (err) {
      flash({ kind: 'error', text: describeError(err) });
    }
  };

  if (st.phase !== 'ready' && st.devices.length === 0) {
    if (st.phase === 'failed') return null;
    return (
      <div className="card stack" aria-hidden="true">
        {[0, 1].map((i) => (
          <div key={i} className="row">
            <span className="mo-skel" style={{ width: 12, height: 12, borderRadius: 6 }} />
            <div className="stack grow">
              <span className="mo-skel line" />
              <span className="mo-skel line short" />
            </div>
          </div>
        ))}
      </div>
    );
  }

  return (
    <section className="card stack" aria-label="Devices">
      <div className="section-head">
        <div className="section-title">
          <h2>
            Devices <span className="count-pill">{st.devices.length}</span>
          </h2>
          <p className="small muted">Pause disconnects a device until it restarts. Kick removes it; it has to join again.</p>
        </div>
      </div>
      {st.devices.length === 0 ? (
        <p className="muted empty">No devices yet. Run the join line on the other laptop.</p>
      ) : (
        <ul className="dev-list">
          {st.devices.map((d) => (
            <li key={d.id} className="dev-row">
              <span className={`online-dot${d.online ? ' on' : ''}`} role="img" aria-label={d.online ? 'Online' : 'Offline'} />
              <div className="dev-main">
                <span className="dev-name">{d.name}</span>
                <span className="small muted">
                  {osLabel(d.os)}
                  {d.user && ` · ${d.user}`}
                  {' · '}
                  {d.online ? 'online now' : `last seen ${formatAgo(d.lastSeen, now)}`}
                </span>
              </div>
              <div className="dev-actions">
                <button type="button" className="btn small" disabled={!d.online || st.phase !== 'ready'} onClick={() => onOpen(d.id)} aria-label={`Browse ${d.name}`}>
                  <Icon name="folder" />
                  Browse
                </button>
                <HoldButton
                  className="btn small"
                  disabled={!d.online || st.phase !== 'ready'}
                  hint="Hold to pause"
                  aria-label={`Pause ${d.name}`}
                  onConfirm={() => void act(() => pauseDevice(d.id), `${d.name} is paused until it restarts.`)}
                >
                  <Icon name="pause" />
                  Pause
                </HoldButton>
                <HoldButton
                  className="btn small danger"
                  holdMs={1500}
                  disabled={st.phase !== 'ready'}
                  hint="Hold to kick (it must join again)"
                  aria-label={`Kick ${d.name}`}
                  onConfirm={() => void act(() => kickDevice(d.id), `${d.name} was removed.`)}
                >
                  <Icon name="kick" />
                  Kick
                </HoldButton>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

// ------------------------------------------------------------------------------- file browser

function FileBrowser({ device, onBack, flash }: { device: Device; onBack: () => void; flash: (n: Notice) => void }) {
  const st = useStore(devices);
  const sep = sepOf(device);
  const usable = device.online && st.phase === 'ready';
  const [path, setPath] = useState<string | null>(null);
  const [listing, setListing] = useState<Listing | null>(null);
  const [roots, setRoots] = useState<Roots | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dialog, setDialog] = useState<null | { kind: 'mkdir' } | { kind: 'rename'; item: Item } | { kind: 'delete-folder'; item: Item } | { kind: 'delete-many'; items: Item[] } | { kind: 'replace'; files: File[]; existing: string[] }>(null);
  const [sortValue, setSortValue] = useState<SortValue>('name-asc');
  const [filterText, setFilterText] = useState('');
  const [filter, setFilter] = useState('');
  const [offset, setOffset] = useState(0);
  const [picked, setPicked] = useState<ReadonlySet<string>>(() => new Set());
  const [keep, setKeep] = useState(readKeepPref);
  const [keeping, setKeeping] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const loadSeq = useRef(0);
  const sortDef = SORTS.find((x) => x.value === sortValue) ?? SORTS[0];

  const load = useCallback(
    async (target: string | null, from: number) => {
      const seq = ++loadSeq.current;
      setLoading(true);
      setError(null);
      try {
        if (target === null) {
          const r = await request<Roots>(device.id, 'roots', {});
          if (seq !== loadSeq.current) return;
          setRoots({ home: String(r.home || ''), roots: Array.isArray(r.roots) ? r.roots : [] });
          setListing(null);
        } else {
          const r = await request<Partial<Listing> & { items?: Item[] }>(device.id, 'list', {
            path: target,
            offset: from,
            limit: PAGE_SIZE,
            sort: sortDef.sort,
            order: sortDef.order,
            filter,
          });
          if (seq !== loadSeq.current) return;
          const items = Array.isArray(r.items) ? cleanItems(r.items) : [];
          setListing({
            path: r.path || target,
            parent: r.parent ?? null,
            items,
            total: typeof r.total === 'number' && r.total >= 0 ? r.total : from + items.length,
            offset: typeof r.offset === 'number' && r.offset >= 0 ? r.offset : from,
          });
        }
        setPicked(new Set());
      } catch (err) {
        if (seq === loadSeq.current) setError(describeError(err));
      } finally {
        if (seq === loadSeq.current) setLoading(false);
      }
    },
    [device.id, sortDef.sort, sortDef.order, filter],
  );

  useEffect(() => {
    if (usable) void load(path, offset);
  }, [path, offset, usable, load]);

  // The name filter waits until typing stops (each change is one request through ngrok).
  useEffect(() => {
    const next = filterText.trim();
    if (next === filter) return;
    const t = setTimeout(() => {
      setFilter(next);
      setOffset(0);
    }, FILTER_DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [filterText, filter]);

  /** Opens a folder: first page, no filter, nothing selected. */
  const go = (target: string | null) => {
    setPath(target);
    setOffset(0);
    setFilterText('');
    setFilter('');
    setPicked(new Set());
  };

  const startKeep = async (paths: string[]) => {
    if (!paths.length || keeping) return;
    setKeeping(true);
    try {
      const where = await keepInDrive(device, paths);
      flash({ kind: 'ok', text: `Saving ${paths.length === 1 ? '1 item' : `${paths.length} items`} to Drive in ${KEPT_ROOT}/${where}. It carries on in the background; see Drive jobs.` });
      setPicked(new Set());
    } catch (err) {
      flash({ kind: 'error', text: describeError(err) });
    } finally {
      setKeeping(false);
    }
  };

  // An upload that landed in the open folder refreshes it.
  const changed = st.changed;
  const openDir = listing?.path ?? null;
  const seenChange = useRef(changed?.n ?? 0);
  useEffect(() => {
    if (!changed || changed.n === seenChange.current) return;
    seenChange.current = changed.n;
    if (changed.device === device.id && openDir !== null && changed.dir === openDir) void load(openDir, offset);
  }, [changed, device.id, openDir, load, offset]);

  const dir = listing?.path ?? null;
  const uploadsHere = st.transfers.filter((t) => t.kind === 'upload' && t.device === device.id && t.where === dir && (t.stage === 'queued' || t.stage === 'preparing' || t.stage === 'to-drive' || t.stage === 'to-device'));
  // Upload button progress over every upload into this folder: half for page → Drive, half for Drive → device.
  let uploadProgress: number | null = null;
  if (uploadsHere.length) {
    const total = uploadsHere.reduce((n, t) => n + Math.max(1, t.size), 0);
    const done = uploadsHere.reduce((n, t) => n + (t.stage === 'to-drive' ? t.done / 2 : t.stage === 'to-device' ? t.size / 2 + t.done / 2 : 0), 0);
    uploadProgress = Math.min(1, done / total);
  }

  const sameName = (a: string, b: string) => (sep === '\\' ? a.toLowerCase() === b.toLowerCase() : a === b);

  const onFiles = (e: ChangeEvent<HTMLInputElement>) => {
    const files = [...(e.target.files ?? [])];
    e.target.value = '';
    if (!files.length || !dir) return;
    const existing = files.map((f) => f.name).filter((n) => listing?.items.some((i) => !i.dir && sameName(i.name, n)));
    const folderClash = files.map((f) => f.name).filter((n) => listing?.items.some((i) => i.dir && sameName(i.name, n)));
    if (folderClash.length) {
      flash({ kind: 'error', text: `A folder named ${folderClash.join(', ')} is already here; rename it first.` });
      return;
    }
    if (existing.length) setDialog({ kind: 'replace', files, existing });
    else uploadToDevice(device, dir, files, () => false);
  };

  const runOp = async (fn: () => Promise<unknown>, ok: string) => {
    try {
      await fn();
      if (dir) await load(dir, offset);
      flash({ kind: 'ok', text: ok });
      return true;
    } catch (err) {
      flash({ kind: 'error', text: describeError(err) });
      return false;
    }
  };

  const pickedItems = listing ? listing.items.filter((i) => picked.has(i.name)) : [];
  const pickedPaths = () => (listing ? pickedItems.map((i) => joinPath(listing.path, i.name, sep)) : []);
  const [bulkDeleting, setBulkDeleting] = useState(false);
  const folderBusy = (where: string) => st.transfers.some((t) => t.batch && t.device === device.id && t.where === where && (t.stage === 'to-drive' || t.stage === 'from-drive'));

  /**
   * Download several items keeping their folders: into a folder picked on this computer (Chrome / Edge),
   * else files one by one as browser downloads (folders can't be saved that way).
   */
  const downloadItems = (items: Item[]) => {
    if (!listing || !items.length) return;
    const list = items.map((i) => ({ path: joinPath(listing.path, i.name, sep), name: i.name, dir: i.dir, size: i.size }));
    if (canPickFolder()) {
      // Straight from the click: the picker needs the user's gesture.
      pickFolder().then(
        (root) => {
          setPicked(new Set());
          void downloadToFolder(device, root, list, sep);
        },
        (err) => {
          if (!(err instanceof DOMException && err.name === 'AbortError')) flash({ kind: 'error', text: `Couldn’t use that folder: ${describeError(err)}` });
        },
      );
      return;
    }
    const files = list.filter((i) => !i.dir);
    if (files.length < list.length) flash({ kind: 'error', text: 'Folders need Chrome or Edge on a computer — or use Save to Drive.' });
    if (!files.length) return;
    setPicked(new Set());
    void (async () => {
      for (const f of files) await downloadFromDevice(device, f.path, f.name, f.size);
    })();
  };

  /** Deletes the picked items one by one (folders with everything inside), then says how it went and reloads. */
  const deletePicked = async (items: Item[]) => {
    if (!listing || !items.length || bulkDeleting) return;
    setBulkDeleting(true);
    try {
      const { deleted, failed } = await deleteMany(
        device,
        items.map((i) => ({ path: joinPath(listing.path, i.name, sep), name: i.name, dir: i.dir })),
      );
      const failText = failed.length ? `${failed.length} failed: ${failed.slice(0, 3).map((f) => `${f.name} (${f.error})`).join('; ')}${failed.length > 3 ? '; …' : ''}` : '';
      flash({ kind: failed.length ? 'error' : 'ok', text: [`Deleted ${deleted}`, failText].filter(Boolean).join(', ') + '.' });
      setPicked(new Set());
      await load(listing.path, offset);
    } finally {
      setBulkDeleting(false);
    }
  };

  const downloading = (p: string) => st.transfers.some((t) => t.kind === 'download' && t.device === device.id && t.where === p && (t.stage === 'to-drive' || t.stage === 'from-drive'));

  return (
    <section className="card stack fb" aria-label={`Files on ${device.name}`}>
      <div className="fb-head">
        <button type="button" className="btn small ghost" onClick={onBack}>
          <Icon name="chevronRight" className="flip" />
          Devices
        </button>
        <span className="small muted grow ellipsis">
          {osLabel(device.os)}
          {device.user && ` · ${device.user}`}
        </span>
        {!device.online && <span className="tag warn">Offline</span>}
      </div>

      <nav className="fb-crumbs" aria-label="Folder path">
        <button type="button" className={`crumb-btn${path === null ? ' current' : ''}`} onClick={() => go(null)} aria-current={path === null ? 'page' : undefined}>
          <Icon name="home" size={16} />
          {sep === '\\' ? 'Drives' : 'Places'}
        </button>
        {dir &&
          crumbs(dir, sep).map((c, i, all) => (
            <span key={c.path} className="row fb-crumb">
              <Icon name="chevronRight" size={14} />
              <button type="button" className={`crumb-btn${i === all.length - 1 ? ' current' : ''}`} onClick={() => go(c.path)} aria-current={i === all.length - 1 ? 'page' : undefined}>
                {c.label}
              </button>
            </span>
          ))}
      </nav>

      <div className="row wrap fb-tools">
        <button type="button" className="btn small" disabled={!usable || !listing || listing.parent === null} onClick={() => listing?.parent && go(listing.parent)}>
          <Icon name="up" />
          Up
        </button>
        <ProgressButton className="btn small" busy={loading} progress={null} busyLabel="Loading" disabled={!usable} onClick={() => void load(path, offset)}>
          <Icon name="refresh" />
          Refresh
        </ProgressButton>
        <button type="button" className="btn small" disabled={!usable || !dir} onClick={() => setDialog({ kind: 'mkdir' })}>
          <Icon name="folderPlus" />
          New folder
        </button>
        <ProgressButton
          className="btn small primary"
          busy={uploadProgress !== null}
          progress={uploadProgress}
          busyLabel="Uploading"
          disabled={!usable || !dir}
          onClick={() => fileRef.current?.click()}
        >
          <Icon name="upload" />
          Upload
        </ProgressButton>
        <input ref={fileRef} type="file" multiple className="sr-only" tabIndex={-1} aria-hidden="true" onChange={onFiles} />
      </div>

      <label className="switch fb-keep" htmlFor={`keep-${device.id}`}>
        <span className="mo-switch">
          <input
            id={`keep-${device.id}`}
            type="checkbox"
            role="switch"
            checked={keep}
            onChange={(e) => {
              setKeep(e.target.checked);
              writeKeepPref(e.target.checked);
            }}
          />
          <span className="mo-switch-knob" aria-hidden="true" />
        </span>
        <span>
          Save to Drive instead of downloading
          <span className="tiny muted block">Copies go to {KEPT_ROOT}/{device.name}/… in Drive, not encrypted; the device works in the background.</span>
        </span>
      </label>

      {path !== null && (
        <div className="row wrap fb-view">
          <label className="sr-only" htmlFor={`sort-${device.id}`}>
            Sort
          </label>
          <select
            id={`sort-${device.id}`}
            className="input small fb-sort"
            value={sortValue}
            onChange={(e) => {
              setSortValue(e.target.value as SortValue);
              setOffset(0);
            }}
          >
            {SORTS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
          <span className="input-wrap grow fb-filter">
            <Icon name="search" size={16} className="input-icon" />
            <input className="input small" type="search" placeholder="Filter by name" aria-label="Filter by name" value={filterText} onChange={(e) => setFilterText(e.target.value)} />
          </span>
        </div>
      )}

      {!usable && <p className="notice warn-text">{device.online ? 'Not connected to the hub.' : 'This device is offline. Its files show again once it reconnects.'}</p>}
      {error && (
        <Banner kind="error" onDismiss={() => setError(null)}>
          {error}
        </Banner>
      )}

      {path === null ? (
        <ul className="fb-list" aria-busy={loading || undefined}>
          {roots?.home && (
            <li className="fb-row">
              <button type="button" className="fb-name" onClick={() => go(roots.home)}>
                <Icon name="home" />
                <span className="ellipsis">Home</span>
                <span className="tiny muted mono ellipsis">{roots.home}</span>
              </button>
            </li>
          )}
          {roots?.roots.map((r) => (
            <li key={r.path} className="fb-row">
              <button type="button" className="fb-name" onClick={() => go(r.path)}>
                <Icon name="folder" />
                <span className="ellipsis">{r.name || r.path}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : listing && listing.items.length === 0 && !loading ? (
        <p className="muted empty">{filter ? `No names here contain “${filter}”.` : 'This folder is empty.'}</p>
      ) : (
        <>
          {listing && listing.items.length > 0 && (
            <div className="row between fb-select">
              <label className="row small">
                <input
                  type="checkbox"
                  checked={listing.items.every((i) => picked.has(i.name))}
                  ref={(el) => {
                    if (el) el.indeterminate = picked.size > 0 && !listing.items.every((i) => picked.has(i.name));
                  }}
                  onChange={(e) => setPicked(e.target.checked ? new Set(listing.items.map((i) => i.name)) : new Set())}
                />
                Select all on this page{picked.size ? ` · ${picked.size} selected` : ''}
              </label>
              <span className="tiny muted mono">{pageLabel(listing)}</span>
            </div>
          )}
        <ul className="fb-list" aria-busy={loading || undefined}>
          {listing?.items.map((item) => {
            const full = joinPath(listing.path, item.name, sep);
            return (
              <li key={item.name} className="fb-row picker">
                <input
                  type="checkbox"
                  className="fb-check"
                  aria-label={`Select ${item.name}`}
                  checked={picked.has(item.name)}
                  onChange={(e) =>
                    setPicked((prev) => {
                      const next = new Set(prev);
                      if (e.target.checked) next.add(item.name);
                      else next.delete(item.name);
                      return next;
                    })
                  }
                />
                {item.dir ? (
                  <button type="button" className="fb-name" onClick={() => go(full)}>
                    <Icon name="folder" />
                    <span className="ellipsis">{item.name}</span>
                  </button>
                ) : (
                  <span className="fb-name file">
                    <Icon name="file" />
                    <span className="ellipsis">{item.name}</span>
                  </span>
                )}
                <span className="fb-meta tiny muted">
                  {!item.dir && <span>{formatBytes(item.size)}</span>}
                  <span>{formatDate(item.mtime)}</span>
                </span>
                <span className="fb-actions">
                  {!item.dir && keep && (
                    <ProgressButton
                      className="btn small icon"
                      busy={keeping}
                      progress={null}
                      busyLabel="Starting the Drive copy"
                      disabled={!usable}
                      aria-label={`Save ${item.name} to Drive`}
                      title="Save to Drive"
                      onClick={() => void startKeep([full])}
                    >
                      <Icon name="save" />
                    </ProgressButton>
                  )}
                  {!item.dir && !keep && (
                    <ProgressButton
                      className="btn small icon"
                      busy={downloading(full)}
                      progress={null}
                      busyLabel="Downloading"
                      disabled={!usable}
                      aria-label={`Download ${item.name}`}
                      title="Download"
                      onClick={() => void downloadFromDevice(device, full, item.name, item.size)}
                    >
                      <Icon name="download" />
                    </ProgressButton>
                  )}
                  {item.dir && (
                    <ProgressButton
                      className="btn small icon"
                      busy={keep ? keeping : folderBusy(full)}
                      progress={null}
                      busyLabel={keep ? 'Starting the Drive copy' : 'Downloading'}
                      disabled={!usable}
                      aria-label={keep ? `Save folder ${item.name} to Drive` : `Download folder ${item.name}`}
                      title={keep ? 'Save to Drive' : 'Download folder'}
                      onClick={() => (keep ? void startKeep([full]) : downloadItems([item]))}
                    >
                      <Icon name={keep ? 'save' : 'download'} />
                    </ProgressButton>
                  )}
                  <button type="button" className="btn small icon ghost" disabled={!usable} aria-label={`Rename ${item.name}`} title="Rename" onClick={() => setDialog({ kind: 'rename', item })}>
                    <Icon name="pencil" />
                  </button>
                  {item.dir ? (
                    <button type="button" className="btn small icon danger-ghost" disabled={!usable} aria-label={`Delete folder ${item.name}`} title="Delete folder" onClick={() => setDialog({ kind: 'delete-folder', item })}>
                      <Icon name="trash" />
                    </button>
                  ) : (
                    <HoldButton
                      className="btn small icon danger-ghost"
                      disabled={!usable}
                      hint="Hold to delete"
                      aria-label={`Delete ${item.name}`}
                      title="Hold to delete"
                      onConfirm={() => void runOp(() => request(device.id, 'delete', { path: full }), `Deleted ${item.name}.`)}
                    >
                      <Icon name="trash" />
                    </HoldButton>
                  )}
                </span>
              </li>
            );
          })}
        </ul>
          {listing && pickedItems.length > 0 && (
            <div className="sel-bar" role="region" aria-label="Selected items">
              <span className="small sel-count">{pickedItems.length} selected</span>
              {keep ? (
                <ProgressButton
                  className="btn small primary"
                  busy={keeping}
                  progress={null}
                  busyLabel="Starting the Drive copy"
                  disabled={!usable || bulkDeleting}
                  onClick={() => void startKeep(pickedPaths())}
                >
                  <Icon name="save" />
                  Save selected to Drive
                </ProgressButton>
              ) : (
                <ProgressButton
                  className="btn small primary"
                  busy={false}
                  disabled={!usable || bulkDeleting}
                  onClick={() => downloadItems(pickedItems)}
                >
                  <Icon name="download" />
                  Download selected
                </ProgressButton>
              )}
              {pickedItems.some((i) => i.dir) ? (
                <ProgressButton
                  className="btn small danger"
                  busy={bulkDeleting}
                  progress={null}
                  busyLabel="Deleting"
                  disabled={!usable}
                  onClick={() => setDialog({ kind: 'delete-many', items: pickedItems })}
                >
                  <Icon name="trash" />
                  Delete selected
                </ProgressButton>
              ) : (
                <HoldButton className="btn small danger" holdMs={1200} disabled={!usable || bulkDeleting} hint={`Hold to delete ${pickedItems.length === 1 ? 'it' : `all ${pickedItems.length}`}`} onConfirm={() => void deletePicked(pickedItems)}>
                  {bulkDeleting ? <span className="spinner" aria-hidden="true" /> : <Icon name="trash" />}
                  {bulkDeleting ? 'Deleting…' : 'Delete selected'}
                </HoldButton>
              )}
              <button type="button" className="btn small ghost" onClick={() => setPicked(new Set())}>
                Clear
              </button>
            </div>
          )}
          {listing && listing.total > PAGE_SIZE && (
            <div className="row between fb-pager">
              <button type="button" className="btn small" disabled={loading || listing.offset === 0} onClick={() => setOffset(Math.max(0, listing.offset - PAGE_SIZE))}>
                <Icon name="chevronRight" className="flip" />
                Previous
              </button>
              <span className="small muted mono">{pageLabel(listing)}</span>
              <button type="button" className="btn small" disabled={loading || listing.offset + listing.items.length >= listing.total} onClick={() => setOffset(listing.offset + PAGE_SIZE)}>
                Next
                <Icon name="chevronRight" />
              </button>
            </div>
          )}
        </>
      )}

      {dialog?.kind === 'mkdir' && dir && (
        <NameDialog
          title="New folder"
          label={`Folder name (in ${baseName(dir, sep)})`}
          initial=""
          submitLabel="Create"
          onClose={() => setDialog(null)}
          onSubmit={(name) => runOp(() => request(device.id, 'mkdir', { dir, name }), `Created ${name}.`)}
        />
      )}
      {dialog?.kind === 'rename' && listing && (
        <NameDialog
          title={`Rename ${dialog.item.name}`}
          label="New name"
          initial={dialog.item.name}
          submitLabel="Rename"
          onClose={() => setDialog(null)}
          onSubmit={(newName) =>
            newName === dialog.item.name
              ? Promise.resolve(true)
              : runOp(() => request(device.id, 'rename', { path: joinPath(listing.path, dialog.item.name, sep), newName }), `Renamed to ${newName}.`)
          }
        />
      )}
      {dialog?.kind === 'delete-folder' && listing && (
        <Modal title={`Delete folder ${dialog.item.name}`} onClose={() => setDialog(null)} initialFocus=".btn.ghost">
          <div className="confirm">
            <span className="confirm-icon danger" aria-hidden="true">
              <Icon name="alert" />
            </span>
            <h2>Delete “{dialog.item.name}”?</h2>
            <p className="muted">
              The folder <strong>and everything inside it</strong> is deleted on {device.name}. It doesn’t go to the Recycle Bin / Trash and can’t be undone.
            </p>
            <div className="row end">
              <button type="button" className="btn ghost" onClick={() => setDialog(null)}>
                Cancel
              </button>
              <HoldButton
                className="btn danger solid"
                holdMs={1500}
                hint="Hold to delete everything in it"
                onConfirm={() => {
                  const item = dialog.item;
                  setDialog(null);
                  void runOp(() => request(device.id, 'delete', { path: joinPath(listing.path, item.name, sep), recursive: true }), `Deleted the folder ${item.name}.`);
                }}
              >
                <Icon name="trash" />
                Hold to delete all
              </HoldButton>
            </div>
          </div>
        </Modal>
      )}
      {dialog?.kind === 'delete-many' && (
        <Modal title="Delete selected items" onClose={() => setDialog(null)} initialFocus=".btn.ghost">
          <div className="confirm">
            <span className="confirm-icon danger" aria-hidden="true">
              <Icon name="alert" />
            </span>
            <h2>Delete {dialog.items.length === 1 ? '1 item' : `${dialog.items.length} items`}?</h2>
            <p className="muted">
              {(() => {
                const folders = dialog.items.filter((i) => i.dir).length;
                const files = dialog.items.length - folders;
                return (
                  <>
                    {folders === 1 ? '1 folder' : `${folders} folders`}
                    {files ? ` and ${files === 1 ? '1 file' : `${files} files`}` : ''}, <strong>folders with everything inside</strong>, are deleted on {device.name}. They don’t go to the Recycle Bin / Trash and can’t be undone.
                  </>
                );
              })()}
            </p>
            <p className="tiny muted break">{dialog.items.map((i) => i.name).join(', ')}</p>
            <div className="row end">
              <button type="button" className="btn ghost" onClick={() => setDialog(null)}>
                Cancel
              </button>
              <HoldButton
                className="btn danger solid"
                holdMs={1500}
                hint="Hold to delete everything selected"
                onConfirm={() => {
                  const items = dialog.items;
                  setDialog(null);
                  void deletePicked(items);
                }}
              >
                <Icon name="trash" />
                Hold to delete all
              </HoldButton>
            </div>
          </div>
        </Modal>
      )}
      {dialog?.kind === 'replace' && dir && (
        <Modal title="Replace files?" onClose={() => setDialog(null)} initialFocus=".btn.ghost">
          <div className="confirm">
            <span className="confirm-icon danger" aria-hidden="true">
              <Icon name="alert" />
            </span>
            <h2>
              {dialog.existing.length === 1 ? 'A file with this name is already here' : `${dialog.existing.length} files with these names are already here`}
            </h2>
            <p className="muted break">{dialog.existing.join(', ')}</p>
            <div className="row end wrap">
              <button type="button" className="btn ghost" onClick={() => setDialog(null)}>
                Cancel
              </button>
              <button
                type="button"
                className="btn"
                disabled={dialog.files.length === dialog.existing.length}
                onClick={() => {
                  const rest = dialog.files.filter((f) => !dialog.existing.includes(f.name));
                  setDialog(null);
                  uploadToDevice(device, dir, rest, () => false);
                }}
              >
                Skip those
              </button>
              <HoldButton
                className="btn danger solid"
                hint="Hold to replace"
                onConfirm={() => {
                  const { files, existing } = dialog;
                  setDialog(null);
                  uploadToDevice(device, dir, files, (n) => existing.includes(n));
                }}
              >
                Hold to replace
              </HoldButton>
            </div>
          </div>
        </Modal>
      )}
    </section>
  );
}

/** "201–400 of 10,000". */
function pageLabel(l: Listing): string {
  if (!l.items.length) return `0 of ${l.total.toLocaleString()}`;
  return `${(l.offset + 1).toLocaleString()}–${(l.offset + l.items.length).toLocaleString()} of ${l.total.toLocaleString()}`;
}

/** The agent's rows, cleaned; order kept (the agent sorts: folders first, then the chosen sort). */
function cleanItems(items: Item[]): Item[] {
  return items
    .filter((i) => i && typeof i.name === 'string')
    .map((i) => ({ name: i.name, dir: i.dir === true, size: Number(i.size) || 0, mtime: Number(i.mtime) || 0 }));
}

function NameDialog({
  title,
  label,
  initial,
  submitLabel,
  onSubmit,
  onClose,
}: {
  title: string;
  label: string;
  initial: string;
  submitLabel: string;
  onSubmit: (name: string) => Promise<boolean>;
  onClose: () => void;
}) {
  const [value, setValue] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const name = value.trim();
    const problem = nameProblem(name);
    if (problem) return setError(problem);
    setBusy(true);
    const ok = await onSubmit(name);
    setBusy(false);
    if (ok) onClose();
  };
  return (
    <Modal title={title} onClose={() => !busy && onClose()} initialFocus="input">
      <form className="confirm" onSubmit={submit} noValidate>
        <h2>{title}</h2>
        <label className="field">
          {label}
          <input
            className="input"
            value={value}
            onChange={(e) => {
              setValue(e.target.value);
              setError(null);
            }}
            aria-invalid={error ? true : undefined}
            autoComplete="off"
            spellCheck={false}
          />
          {error && <span className="error-text">{error}</span>}
        </label>
        <div className="row end">
          <button type="button" className="btn ghost" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <ProgressButton type="submit" className="btn primary" busy={busy} progress={null} busyLabel={submitLabel}>
            {submitLabel}
          </ProgressButton>
        </div>
      </form>
    </Modal>
  );
}

// ------------------------------------------------------------------------------- Drive jobs

const JOB_STATE: Record<DriveJob['state'], string> = { queued: 'Starting', running: 'Copying', done: 'Done', failed: 'Failed' };

/** "Keep in Drive" jobs: the selected device's, or every device's on the list page. */
function DriveJobs({ device }: { device: Device | null }) {
  const st = useStore(devices);
  const jobs = st.jobs.filter((j) => !device || j.device === device.id).sort((a, b) => b.seen - a.seen);
  if (!jobs.length) return null;
  const finished = jobs.some((j) => j.state === 'done' || j.state === 'failed');
  const nameOf = (id: string) => st.devices.find((d) => d.id === id)?.name || id;
  return (
    <section className="card stack" aria-label="Drive jobs">
      <div className="row between">
        <h2>Drive jobs</h2>
        {finished && (
          <button type="button" className="btn small ghost" onClick={() => clearFinishedJobs(device?.id)}>
            Clear finished
          </button>
        )}
      </div>
      <ul className="tx-list">
        {jobs.map((j) => {
          const p = j.bytes > 0 ? j.bytesDone / j.bytes : j.files > 0 ? j.filesDone / j.files : 0;
          return (
            <li key={j.jobId} className={`tx-row job ${j.state}`}>
              <Icon name="save" />
              <div className="tx-main">
                <span className="row wrap job-head">
                  <span className={`tag${j.state === 'failed' ? ' warn' : j.state === 'done' ? ' ok' : ' accent'}`}>{JOB_STATE[j.state]}</span>
                  {!device && <span className="small">{nameOf(j.device)}</span>}
                </span>
                <span className="tiny mono break">
                  Drive: {KEPT_ROOT}/{j.dir}
                </span>
                <span className="tiny muted">
                  {j.files > 0 ? `Files ${j.filesDone.toLocaleString()}/${j.files.toLocaleString()}` : 'Counting files…'}
                  {j.bytes > 0 && ` · ${formatBytes(j.bytesDone)} of ${formatBytes(j.bytes)}`}
                  {j.state === 'running' && j.bytes > 0 && ` · ${Math.round(p * 100)}%`}
                </span>
                {j.state === 'running' && j.current && <span className="tiny muted ellipsis">Now: {j.current}</span>}
                {(j.state === 'running' || j.state === 'queued') && (
                  <span className="bar" role="progressbar" aria-label="Drive copy progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(p * 100)}>
                    <span style={{ width: `${Math.round(p * 100)}%` }} />
                  </span>
                )}
                {j.errors.length > 0 && (
                  <details className="job-errors">
                    <summary className="tiny error-text">
                      {j.errors.length === 1 ? '1 problem' : `${j.errors.length} problems`}
                      {j.errors.length >= 20 ? ' (first 20)' : ''}
                    </summary>
                    <ul className="tiny">
                      {j.errors.map((e, i) => (
                        <li key={i} className="break">
                          <span className="mono">{e.path || '—'}</span>: {deviceErrorText(e.error)}
                        </li>
                      ))}
                    </ul>
                  </details>
                )}
              </div>
              {j.state === 'done' && <Icon name="check" className="ok-icon" />}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

// ------------------------------------------------------------------------------- transfers

const STAGE_TEXT: Record<Transfer['stage'], string> = {
  queued: 'Waiting',
  preparing: 'Starting',
  'to-drive': 'Encrypting and uploading to Drive',
  'from-drive': 'Downloading from Drive and decrypting',
  'to-device': 'The device is fetching it',
  done: 'Done',
  error: 'Failed',
  cancelled: 'Cancelled',
};

function TransferList() {
  const { transfers } = useStore(devices);
  if (!transfers.length) return null;
  const finished = transfers.some((t) => t.stage === 'done' || t.stage === 'error' || t.stage === 'cancelled');
  return (
    <section className="card stack" aria-label="Transfers">
      <div className="row between">
        <h2>Transfers</h2>
        {finished && (
          <button type="button" className="btn small ghost" onClick={clearFinishedTransfers}>
            Clear finished
          </button>
        )}
      </div>
      <ul className="tx-list">
        {transfers.map((t) => {
          const download = t.kind === 'download';
          if (t.batch) return <BatchRow key={t.id} t={t} b={t.batch} />;
          const stageText = download && t.stage === 'to-drive' ? 'The device is uploading it to Drive (encrypted)' : STAGE_TEXT[t.stage];
          const p = t.total > 0 ? t.done / t.total : t.stage === 'done' ? 1 : 0;
          const active = t.stage === 'to-drive' || t.stage === 'from-drive' || t.stage === 'to-device';
          const cancellable = t.stage === 'queued' || (t.stage === 'to-drive' && !download) || t.stage === 'from-drive';
          return (
            <li key={t.id} className={`tx-row ${t.stage}`}>
              <Icon name={download ? 'download' : 'upload'} />
              <div className="tx-main">
                <span className="ellipsis tx-name">{t.name}</span>
                <span className="tiny muted">
                  {download ? 'from' : 'to'} {t.deviceName}
                  {t.size > 0 && ` · ${formatBytes(t.size)}`} · {stageText}
                  {active && t.total > 0 && ` · ${Math.round(p * 100)}%`}
                </span>
                {active && (
                  <span className="bar" role="progressbar" aria-label={`${t.name} progress`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(p * 100)}>
                    <span style={{ width: `${Math.round(p * 100)}%` }} />
                  </span>
                )}
                {t.error && <span className="tiny error-text">{t.error}</span>}
              </div>
              {cancellable && (
                <button type="button" className="icon-btn sm" aria-label={`Cancel ${t.name}`} onClick={() => cancelTransfer(t.id)}>
                  <Icon name="close" size={18} />
                </button>
              )}
              {t.stage === 'done' && <Icon name="check" className="ok-icon" />}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** One row for a folder-wise download: file x of y, the current file, bytes, then what failed. */
function BatchRow({ t, b }: { t: Transfer; b: Batch }) {
  const active = t.stage === 'to-drive' || t.stage === 'from-drive';
  const current = t.stage === 'from-drive' ? t.done : 0;
  const p = b.bytesTotal > 0 ? Math.min(1, (b.bytesDone + current) / b.bytesTotal) : b.filesTotal > 0 ? b.filesDone / b.filesTotal : 0;
  return (
    <li className={`tx-row ${t.stage}`}>
      <Icon name="download" />
      <div className="tx-main">
        <span className="ellipsis tx-name">
          {t.name} → {b.target}
        </span>
        <span className="tiny muted">
          from {t.deviceName} ·{' '}
          {active && b.step === 'listing'
            ? `Listing folders… ${b.filesTotal.toLocaleString()} files found`
            : active
              ? `File ${Math.min(b.filesDone + 1, b.filesTotal).toLocaleString()} of ${b.filesTotal.toLocaleString()} · ${formatBytes(b.bytesDone + current)} of ${formatBytes(b.bytesTotal)}`
              : t.stage === 'done'
                ? `${b.filesTotal.toLocaleString()} ${b.filesTotal === 1 ? 'file' : 'files'} · ${formatBytes(b.bytesTotal)} · Done`
                : `${b.filesDone.toLocaleString()} of ${b.filesTotal.toLocaleString()} files saved`}
        </span>
        {active && b.current && <span className="tiny muted ellipsis">Now: {b.current}</span>}
        {active && (
          <span className="bar" role="progressbar" aria-label={`${t.name} progress`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(p * 100)}>
            <span style={{ width: `${Math.round(p * 100)}%` }} />
          </span>
        )}
        {t.error && <span className="tiny error-text">{t.error}</span>}
        {b.failed.length > 0 && (
          <details className="job-errors">
            <summary className="tiny error-text">{b.failed.length === 1 ? '1 failed' : `${b.failed.length} failed`}</summary>
            <ul className="tiny">
              {b.failed.map((f, i) => (
                <li key={i} className="break">
                  <span className="mono">{f.path}</span>: {f.error}
                </li>
              ))}
            </ul>
          </details>
        )}
      </div>
      {t.stage === 'done' && <Icon name="check" className="ok-icon" />}
    </li>
  );
}
