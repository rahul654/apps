import { useState } from 'react';
import { Link, NavLink, Route, Routes, useLocation } from 'react-router-dom';
import { ConfirmDialog } from './components/ConfirmDialog';
import { Icon } from './components/Icon';
import { SCRIPT_URL } from './lib/env';
import { useGlide } from './lib/motion/motion';
import { DevicesPage } from './pages/DevicesPage';
import { HomePage } from './pages/HomePage';
import { LoginPage } from './pages/LoginPage';
import { MusicPage } from './pages/MusicPage';
import { PortfolioPage } from './pages/PortfolioPage';
import { auth, logout } from './store/auth';
import { useStore } from './store/createStore';
import { music, resetMusic } from './store/music';
import { portfolio, resetPortfolio } from './store/portfolio';
import { TOOLS } from './tools';

function hoursLeft(exp: number, now: number): string {
  const min = Math.max(0, Math.round((exp - now) / 60_000));
  return min >= 60 ? `${Math.floor(min / 60)} h left` : `${min} min left`;
}

function Header() {
  const { session, now } = useStore(auth);
  const musicDirty = useStore(music).dirty;
  const portfolioDirty = useStore(portfolio).dirty;
  const dirty = musicDirty || portfolioDirty;
  const unsaved = [musicDirty && 'the songs', portfolioDirty && 'the portfolio'].filter(Boolean).join(' and ');
  const [confirm, setConfirm] = useState(false);
  const { pathname } = useLocation();
  const { rowRef, pillRef } = useGlide<HTMLElement>(`${pathname}|${session ? 1 : 0}`);
  const doLogout = () => {
    resetMusic();
    resetPortfolio();
    logout();
  };
  return (
    <header className="topbar">
      <Link to="/" className="brand">
        <span className="logo" aria-hidden="true">
          <Icon name="admin" />
        </span>
        Admin
      </Link>
      {session && (
        <nav className="topnav mo-glide" aria-label="Tools" ref={rowRef}>
          <span className="mo-glide-pill" ref={pillRef} aria-hidden="true" />
          {TOOLS.map((t) => (
            <NavLink key={t.path} to={t.path} className={({ isActive }) => `navpill${isActive ? ' active' : ''}`}>
              <Icon name={t.icon} />
              {t.short}
            </NavLink>
          ))}
        </nav>
      )}
      {session && (
        <div className="topbar-end">
          <span className="session-left" title="Time left in this login">
            {hoursLeft(session.exp, now)}
          </span>
          <button type="button" className="btn small" onClick={() => (dirty ? setConfirm(true) : doLogout())}>
            <Icon name="logout" />
            Log out
          </button>
        </div>
      )}
      {confirm && (
        <ConfirmDialog
          title="Log out?"
          body={`You have unsaved changes to ${unsaved}. Logging out throws them away.`}
          confirmLabel="Log out"
          danger
          onConfirm={() => {
            setConfirm(false);
            doLogout();
          }}
          onClose={() => setConfirm(false)}
        />
      )}
    </header>
  );
}

function NotConnected() {
  return (
    <main className="page narrow">
      <div className="card stack">
        <span className="empty-icon" aria-hidden="true">
          <Icon name="alert" />
        </span>
        <h1>Not connected yet</h1>
        <p className="muted">
          This page needs its Google Apps Script. Deploy <code>admin/apps-script/Code.gs</code> as a web app and put its
          <code> /exec</code> URL in <code>ADMIN_URL</code> (<code>admin/src/config.ts</code>).
        </p>
      </div>
    </main>
  );
}

export default function App() {
  const { session } = useStore(auth);
  if (!SCRIPT_URL) {
    return (
      <div className="app">
        <Header />
        <NotConnected />
      </div>
    );
  }
  return (
    <div className="app">
      {session && <Header />}
      {!session ? (
        <LoginPage />
      ) : (
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/music" element={<MusicPage />} />
          <Route path="/portfolio" element={<PortfolioPage />} />
          <Route path="/devices" element={<DevicesPage />} />
          <Route
            path="*"
            element={
              <main className="page narrow">
                <div className="card stack empty-state">
                  <span className="empty-icon" aria-hidden="true">
                    <Icon name="info" />
                  </span>
                  <h1>Page not found</h1>
                  <p className="muted">There’s no admin tool at this address.</p>
                  <Link className="btn primary" to="/">
                    Back to the tools
                  </Link>
                </div>
              </main>
            }
          />
        </Routes>
      )}
    </div>
  );
}
