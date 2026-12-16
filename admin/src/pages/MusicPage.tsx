import { useCallback, useEffect, useRef, useState, type ChangeEvent } from 'react';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { Banner, EditorHeader, LoadingPage, SaveBar } from '../components/EditorChrome';
import { Icon } from '../components/Icon';
import { AddSongDialog } from '../components/music/AddSongDialog';
import { CategoryDetails } from '../components/music/CategoryDetails';
import { CategoryList } from '../components/music/CategoryList';
import { HistoryDialog } from '../components/music/HistoryDialog';
import { SongEditor } from '../components/music/SongEditor';
import { SongList, type SongReveal } from '../components/music/SongList';
import { countSongs, parseCatalog } from '../lib/catalog';
import { addCategory as addCategoryStep, addSong as addSongStep, updateSong as updateSongStep } from '../lib/edit';
import { Reveal } from '../lib/motion/motion';
import { useStore } from '../store/createStore';
import { discard, dismissConflict, edit, loadMusic, music, replaceWorking, save, startEmpty } from '../store/music';
import type { Catalog } from '../types';

type Editing = { categoryId: string; index: number; error?: string };
type Notice = { kind: 'ok' | 'error'; text: string } | null;
type PendingImport = { catalog: Catalog; fileName: string } | null;

function downloadJson(catalog: Catalog, name: string) {
  const blob = new Blob([`${JSON.stringify(catalog, null, 2)}\n`], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function MusicPage() {
  const st = useStore(music);
  const { working, dirty, saving, revision, updatedAt, conflict } = st;
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editing, setEditing] = useState<Editing | null>(null);
  const [adding, setAdding] = useState(false);
  const [history, setHistory] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [pendingImport, setPendingImport] = useState<PendingImport>(null);
  const [notice, setNotice] = useState<Notice>(null);
  const [reveal, setReveal] = useState<SongReveal | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    void loadMusic();
  }, []);

  const categories = working?.categories ?? [];
  const selected = categories.find((c) => c.id === selectedId) ?? categories[0] ?? null;

  const flash = useCallback((kind: 'ok' | 'error', text: string) => setNotice({ kind, text }), []);

  /** Runs one editing step; an EditError becomes the notice. */
  const run = useCallback(
    (fn: (c: Catalog) => Catalog): boolean => {
      try {
        edit(fn);
        return true;
      } catch (err) {
        flash('error', err instanceof Error ? err.message : String(err));
        return false;
      }
    },
    [flash],
  );

  const doSave = useCallback(async () => {
    const s = music.get();
    if (!s.working || s.saving) return;
    setNotice(null);
    const result = await save();
    if (result.ok) {
      flash('ok', `Saved. Now revision ${music.get().revision}.`);
      return;
    }
    if (result.conflict) return;
    const loc = result.location;
    const cats = music.get().working?.categories ?? [];
    if (loc?.category !== undefined && cats[loc.category]) {
      const cat = cats[loc.category];
      setSelectedId(cat.id);
      if (loc.song !== undefined && cat.songs[loc.song]) {
        const index = loc.song;
        setReveal((r) => ({ categoryId: cat.id, index, nonce: (r?.nonce ?? 0) + 1 }));
        setEditing({ categoryId: cat.id, index, error: result.message });
      }
      else requestAnimationFrame(() => document.getElementById('category-details')?.scrollIntoView?.({ block: 'nearest' }));
    }
  }, [flash]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 's') {
        e.preventDefault();
        if (music.get().dirty) void doSave();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [doSave]);

  useEffect(() => {
    if (!dirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [dirty]);

  const onFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    let catalog: Catalog;
    try {
      catalog = parseCatalog(JSON.parse(await file.text()));
    } catch (err) {
      flash('error', `Couldn’t import ${file.name}: ${err instanceof SyntaxError ? 'not a JSON file.' : err instanceof Error ? err.message : String(err)}`);
      return;
    }
    const current = music.get().working;
    if (current && (current.categories.length > 0 || music.get().dirty)) setPendingImport({ catalog, fileName: file.name });
    else applyImport(catalog, file.name);
  };

  const applyImport = (catalog: Catalog, fileName: string) => {
    replaceWorking(catalog);
    setSelectedId(catalog.categories[0]?.id ?? null);
    setPendingImport(null);
    flash('ok', `Imported ${fileName}: ${catalog.categories.length} categories, ${countSongs(catalog)} songs. Save to keep it.`);
  };

  const importInput = (
    <input ref={fileRef} type="file" accept="application/json,.json" className="sr-only" tabIndex={-1} aria-hidden="true" onChange={onFile} />
  );

  if (st.load === 'error') {
    return (
      <main className="page narrow">
        <div className="card stack empty-state" role="alert">
          <span className="empty-icon" aria-hidden="true">
            <Icon name="alert" />
          </span>
          <h1>Couldn’t load the songs</h1>
          <p className="break">{st.loadError}</p>
          <button type="button" className="btn primary" onClick={() => void loadMusic(true)}>
            Try again
          </button>
        </div>
      </main>
    );
  }

  const editingSong = editing && working ? working.categories.find((c) => c.id === editing.categoryId)?.songs[editing.index] : undefined;

  return (
    <Reveal loading={st.load === 'idle' || st.load === 'loading'} skeleton={<LoadingPage label="Loading songs…" kind="music" />}>
      <main className={`page wide${dirty ? ' has-savebar' : ''}`}>
        {importInput}
        <EditorHeader
          title="Music songs"
          revision={revision}
          updatedAt={updatedAt}
          dirty={dirty}
          saving={saving}
          canSave={!!working}
          onSave={() => void doSave()}
          onDiscard={() => setConfirmDiscard(true)}
          onImport={() => fileRef.current?.click()}
          onExport={() => working && downloadJson(working, `music-catalog-r${revision}${dirty ? '-edited' : ''}.json`)}
          canExport={!!working}
          onHistory={() => setHistory(true)}
        />

        {notice && (
          <Banner kind={notice.kind} onDismiss={() => setNotice(null)}>
            {notice.text}
          </Banner>
        )}
        {st.saveError && !notice && <Banner kind="error">{st.saveError}</Banner>}
        {conflict !== null && (
          <Banner
            kind="warn"
            actions={
              <span className="row wrap">
                <button type="button" className="btn small" onClick={() => void loadMusic(true)}>
                  Reload and lose your changes
                </button>
                <button type="button" className="btn small ghost" onClick={dismissConflict}>
                  Keep editing
                </button>
              </span>
            }
          >
            Changed elsewhere (now revision {conflict}). Export JSON first if you want a copy of your changes.
          </Banner>
        )}

        {!working ? (
          <div className="card stack empty-state">
            <span className="empty-icon" aria-hidden="true">
              <Icon name="music" />
            </span>
            <h2>No song list saved yet</h2>
            <p className="muted">Import a catalog.json (for example the one the extract script writes), or start with an empty list.</p>
            <div className="row wrap">
              <button type="button" className="btn primary" onClick={() => fileRef.current?.click()}>
                Import JSON file
              </button>
              <button type="button" className="btn" onClick={startEmpty}>
                Start empty
              </button>
            </div>
          </div>
        ) : (
          <div className="music-layout">
            <CategoryList
              categories={categories}
              selectedId={selected?.id ?? null}
              onSelect={setSelectedId}
              onAdd={(title) => {
                const current = music.get().working;
                if (!current) return false;
                try {
                  const r = addCategoryStep(current, title);
                  edit(() => r.catalog);
                  setSelectedId(r.id);
                  return true;
                } catch (err) {
                  flash('error', err instanceof Error ? err.message : String(err));
                  return false;
                }
              }}
            />
            <section className="songs-pane" aria-label="Songs">
              {selected ? (
                <>
                  <CategoryDetails
                    key={selected.id}
                    category={selected}
                    index={categories.indexOf(selected)}
                    count={categories.length}
                    run={run}
                    onDeleted={() => setSelectedId(null)}
                  />
                  <SongList
                    key={`songs-${selected.id}`}
                    category={selected}
                    categories={categories}
                    run={run}
                    onEdit={(index) => setEditing({ categoryId: selected.id, index })}
                    onAdd={() => setAdding(true)}
                    reveal={reveal}
                  />
                </>
              ) : (
                <div className="card stack">
                  <h2>No categories</h2>
                  <p className="muted">Add a category to start adding songs.</p>
                </div>
              )}
            </section>
          </div>
        )}

        {adding && selected && working && (
          <AddSongDialog
            catalog={working}
            category={selected}
            onAdd={(song) => {
              const index = selected.songs.length;
              if (run((c) => addSongStep(c, selected.id, song))) {
                setAdding(false);
                setReveal((r) => ({ categoryId: selected.id, index, nonce: (r?.nonce ?? 0) + 1 }));
                flash('ok', `Added “${song.name}” to ${selected.title}.`);
              }
            }}
            onClose={() => setAdding(false)}
          />
        )}
        {editing && editingSong && (
          <SongEditor
            key={`${editing.categoryId}-${editing.index}`}
            song={editingSong}
            initialError={editing.error}
            onApply={(song) => {
              if (run((c) => updateSongStep(c, editing.categoryId, editing.index, song))) setEditing(null);
            }}
            onClose={() => setEditing(null)}
          />
        )}
        <SaveBar dirty={dirty} saving={saving} onSave={() => void doSave()} onDiscard={() => setConfirmDiscard(true)} />
        {history && <HistoryDialog dirty={dirty} onClose={() => setHistory(false)} onRestored={(rev) => flash('ok', `Restored. Now revision ${rev}.`)} />}
        {confirmDiscard && (
          <ConfirmDialog
            title="Discard changes?"
            body="Every change since the last save is thrown away."
            confirmLabel="Discard"
            danger
            onConfirm={() => {
              discard();
              setConfirmDiscard(false);
              setNotice(null);
            }}
            onClose={() => setConfirmDiscard(false)}
          />
        )}
        {pendingImport && (
          <ConfirmDialog
            title="Replace the working copy?"
            body={`${pendingImport.fileName} has ${pendingImport.catalog.categories.length} categories and ${countSongs(pendingImport.catalog)} songs. It replaces everything in the editor (nothing is saved until you press Save).`}
            confirmLabel="Replace"
            onConfirm={() => applyImport(pendingImport.catalog, pendingImport.fileName)}
            onClose={() => setPendingImport(null)}
          />
        )}
      </main>
    </Reveal>
  );
}
