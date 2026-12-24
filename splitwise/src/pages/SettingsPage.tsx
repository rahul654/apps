import { useRef, useState } from 'react';
import { PageHeader } from '../components/PageHeader';
import { demoData } from '../lib/demo';
import { CURRENCIES } from '../lib/money';
import { HoldButton } from '../lib/motion/motion';
import { emptyData, parseData } from '../lib/storage';
import { useApp } from '../store/AppStore';
import { ME, type AppData } from '../types';

export function SettingsPage() {
  const { data, dispatch, person } = useApp();
  const me = person(ME);
  const [name, setName] = useState(me?.name ?? '');
  const [email, setEmail] = useState(me?.email ?? '');
  const [message, setMessage] = useState('');
  const [pendingBackup, setPendingBackup] = useState<AppData | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const sizeKb = (new Blob([JSON.stringify(data)]).size / 1024).toFixed(1);

  function saveProfile() {
    dispatch({ type: 'person/update', id: ME, name: name.trim() || 'You', email: email.trim() });
    setMessage('Profile saved.');
  }

  function exportData() {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `splitwise-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function importData(file: File) {
    const parsed = parseData(await file.text());
    if (!parsed) {
      setMessage("That file isn't a valid Splitwise backup.");
      return;
    }
    setMessage('');
    setPendingBackup(parsed);
  }

  function applyBackup() {
    if (!pendingBackup) return;
    dispatch({ type: 'data/replace', data: pendingBackup, message: 'You imported a backup.' });
    setPendingBackup(null);
    setMessage('Backup imported.');
  }

  return (
    <>
      <PageHeader title="Settings" />
      <div className="settings">
        <section className="card">
          <h3>Your profile</h3>
          <label className="field">
            <span>Name</span>
            <input value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          <label className="field">
            <span>Email</span>
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          </label>
          <button type="button" className="btn btn-primary" onClick={saveProfile}>Save profile</button>
        </section>

        <section className="card">
          <h3>Currency</h3>
          <label className="field">
            <span>Shown on all amounts</span>
            <select
              value={data.settings.currency}
              onChange={(e) => dispatch({ type: 'settings/update', settings: { currency: e.target.value } })}
            >
              {CURRENCIES.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </label>
          <p className="muted small">Changing currency relabels amounts; it doesn't convert them.</p>
        </section>

        <section className="card">
          <h3>Your data</h3>
          <p className="muted small">
            Everything is stored in this browser's localStorage ({sizeKb} KB). Clearing site data or switching
            browsers loses it, so export a backup now and then.
          </p>
          <div className="button-row">
            <button type="button" className="btn" onClick={exportData}>Export backup (JSON)</button>
            <button type="button" className="btn" onClick={() => fileRef.current?.click()}>Import backup</button>
            <input
              ref={fileRef}
              type="file"
              accept="application/json,.json"
              hidden
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void importData(f);
                e.target.value = '';
              }}
            />
          </div>
          {pendingBackup && (
            <div className="hold-confirm" role="group" aria-labelledby="backup-note">
              <p id="backup-note" className="small">Replace all current data with this backup?</p>
              <div className="button-row">
                <HoldButton className="btn btn-danger" holdMs={1500} hint="Hold to replace all data" onConfirm={applyBackup}>
                  Replace with backup
                </HoldButton>
                <button type="button" className="btn" onClick={() => setPendingBackup(null)}>Cancel</button>
              </div>
            </div>
          )}
          <div className="button-row">
            <HoldButton
              className="btn"
              holdMs={1500}
              hint="Hold to replace all data with demo data"
              aria-describedby="bulk-note"
              onConfirm={() =>
                dispatch({ type: 'data/replace', data: demoData(data.settings.currency), message: 'You loaded the demo data.' })
              }
            >
              Load demo data
            </HoldButton>
            <HoldButton
              className="btn btn-danger"
              holdMs={1500}
              hint="Hold to delete everything"
              aria-describedby="bulk-note"
              onConfirm={() => {
                dispatch({ type: 'data/replace', data: emptyData(), message: 'You reset all data.' });
                setName('You');
                setEmail('');
              }}
            >
              Reset all data
            </HoldButton>
          </div>
          <p id="bulk-note" className="muted small">
            Demo data replaces everything here; reset deletes all friends, groups and expenses. Neither can be undone, so
            hold the button to confirm.
          </p>
        </section>
        {message && <p className="hint" role="status">{message}</p>}
      </div>
    </>
  );
}
