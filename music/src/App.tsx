import { useEffect, useRef, useState } from 'react';
import { NavLink, Route, Routes, useLocation } from 'react-router-dom';
import { AlertIcon, MusicIcon, RefreshIcon } from './components/Icons';
import { MiniPlayer } from './components/MiniPlayer';
import { PlayerPanel } from './components/PlayerPanel';
import { Reveal, useGlide } from './lib/motion/motion';
import { useSlow } from './lib/reveal';
import { CategoryPage } from './pages/CategoryPage';
import { HomePage } from './pages/HomePage';
import { retryLibrary, startLibrary, useLibrary, type CatalogSource, type LibraryState } from './store/library';
import { next, prev, togglePlay } from './store/player';

const SOURCE_LABEL: Record<CatalogSource, string> = { live: 'live', cache: 'offline copy', bundled: '' };

/** "Updated 2026-12-10 · live": the admin's save date for script data, the extract date for the bundled file. */
function updatedLine(lib: LibraryState): string {
  const date = lib.updatedAt ? lib.updatedAt.slice(0, 10) : lib.generatedAt;
  const label = SOURCE_LABEL[lib.source];
  if (!date || date === 'stub') return '';
  return ` Updated ${date}${label ? ` · ${label}` : ''}.`;
}

/** Space = play/pause, ←/→ = previous/next clip, unless typing or on a control that uses the key. */
function useKeyboard() {
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      const el = e.target instanceof Element ? e.target : null;
      if (el?.closest('input, textarea, select, button, a[href], [contenteditable=""], [contenteditable="true"], [role="slider"]')) return;
      if (e.key === ' ' || e.code === 'Space') {
        e.preventDefault();
        togglePlay();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        next();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        prev();
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}

/** The category tabs; the active pill glides to the tab that was picked. */
function CategoryTabs({ lib, total }: { lib: LibraryState; total: number }) {
  const { pathname } = useLocation();
  const glide = useGlide<HTMLElement>(`${pathname}|${total}|${lib.categories.length}`);
  return (
    <nav className="tabs mo-glide" aria-label="Categories" ref={glide.rowRef}>
      <span className="mo-glide-pill" ref={glide.pillRef} aria-hidden="true" />
      <NavLink to="/" end className="tab">
        All <span className="tab-count">{total}</span>
      </NavLink>
      {lib.categories.map((c) => (
        <NavLink key={c.id} to={`/c/${c.id}`} className="tab">
          {c.title} <span className="tab-count">{c.count}</span>
        </NavLink>
      ))}
    </nav>
  );
}

function Skeleton() {
  return (
    <div className="skeleton-list" role="status" aria-label="Loading songs">
      <div className="sk mo-skel sk-title" />
      <div className="sk mo-skel sk-sub" />
      {[0, 1, 2, 3].map((i) => (
        <div key={i} className="song sk-card" aria-hidden="true">
          <div className="sk mo-skel sk-thumb" />
          <div className="sk-lines">
            <div className="sk mo-skel sk-line w60" />
            <div className="sk mo-skel sk-line w40" />
            <div className="sk mo-skel sk-graph" />
          </div>
        </div>
      ))}
      <span className="sr-only">Loading songs…</span>
    </div>
  );
}

export default function App() {
  const lib = useLibrary();
  const sideRef = useRef<HTMLElement>(null);
  const [miniShown, setMiniShown] = useState(false);
  useEffect(() => void startLibrary(), []);
  useKeyboard();
  const slowLoad = useSlow(lib.status === 'loading');
  const ready = lib.status === 'ready';
  const total = lib.categories.reduce((n, c) => n + c.count, 0);

  return (
    <div className={`app${miniShown ? ' has-mini' : ''}`}>
      <header className="topbar">
        <div className="topbar-inner">
          <NavLink to="/" className="brand" end aria-label="Music Hooks, all songs">
            <span className="brand-tile" aria-hidden="true">
              <MusicIcon size={18} />
            </span>
            <span className="brand-name">Music Hooks</span>
          </NavLink>
          {ready && <CategoryTabs lib={lib} total={total} />}
        </div>
      </header>
      <div className="layout">
        <aside className="side" ref={sideRef}>
          <PlayerPanel />
        </aside>
        <main className="content">
          <Reveal loading={slowLoad} skeleton={<Skeleton />}>
            {lib.status === 'error' && (
              <div className="banner danger error-card" role="alert">
                <AlertIcon size={20} />
                <div className="grow">
                  <h1>Couldn’t load the songs</h1>
                  <p className="break">{lib.error}</p>
                </div>
                <button type="button" className="btn secondary" onClick={retryLibrary}>
                  <RefreshIcon size={16} /> Try again
                </button>
              </div>
            )}
            {ready && (
              <Routes>
                <Route path="/" element={<HomePage lib={lib} />} />
                <Route path="/c/:categoryId" element={<CategoryPage lib={lib} />} />
                <Route
                  path="*"
                  element={
                    <div className="notfound card">
                      <h1>Page not found</h1>
                      <NavLink className="btn primary" to="/">
                        Show all songs
                      </NavLink>
                    </div>
                  }
                />
              </Routes>
            )}
          </Reveal>
        </main>
      </div>
      <footer className="footer">
        Clips are YouTube’s “Most replayed” parts, played in YouTube’s own player.
        {ready && updatedLine(lib)}
      </footer>
      <MiniPlayer playerRef={sideRef} onShownChange={setMiniShown} />
    </div>
  );
}
