import { useState, type FormEvent } from 'react';
import { Icon } from '../components/Icon';
import { ApiError } from '../lib/api';
import { auth, login } from '../store/auth';
import { useStore } from '../store/createStore';

/** The password form. Shown for every route while logged out; the route stays, so logging in lands on it. */
export function LoginPage() {
  const { notice } = useStore(auth);
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!password || busy) return;
    setBusy(true);
    setError(null);
    try {
      await login(password);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Something went wrong. Try again.');
      setBusy(false);
    }
  };

  return (
    <main className="login-wrap">
      <form className="login-card" onSubmit={submit} noValidate>
        <div className="login-head">
          <span className="logo lg" aria-hidden="true">
            <Icon name="admin" size={28} />
          </span>
          <div className="stack" style={{ gap: 4 }}>
            <h1>Log in</h1>
            <p className="small muted">Admin for the Music and Portfolio pages.</p>
          </div>
        </div>
        {notice && !error && (
          <p className="notice warn-text" role="status">
            <Icon name="info" size={18} />
            <span>{notice}</span>
          </p>
        )}
        <div className="field">
          <label htmlFor="admin-password">Admin password</label>
          <div className="input-wrap">
            <Icon name="lock" size={18} className="input-icon" />
            <input
              id="admin-password"
              className="input"
              type={show ? 'text' : 'password'}
              autoComplete="current-password"
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                if (error) setError(null);
              }}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? 'login-error' : undefined}
              autoFocus
              required
            />
            <button type="button" className="icon-btn" aria-label={show ? 'Hide password' : 'Show password'} aria-pressed={show} onClick={() => setShow((v) => !v)}>
              <Icon name={show ? 'eyeOff' : 'eye'} size={18} />
            </button>
          </div>
          {error && (
            <span id="login-error" className="error-text login-error" role="alert">
              <Icon name="alert" size={16} />
              {error}
            </span>
          )}
        </div>
        <button type="submit" className="btn primary lg block" disabled={busy || !password}>
          {busy && <span className="spinner" aria-hidden="true" />}
          {busy ? 'Checking…' : 'Log in'}
        </button>
        <p className="login-foot">A login lasts 12 hours on this device.</p>
      </form>
    </main>
  );
}
