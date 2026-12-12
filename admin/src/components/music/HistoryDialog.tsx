import { useEffect, useState } from 'react';
import { formatDateTime } from '../../lib/format';
import { errorText, fetchHistory, music, restore, type Backup } from '../../store/music';
import { ConfirmDialog } from '../ConfirmDialog';
import { Icon } from '../Icon';
import { Modal } from '../Modal';

/** The script's backups (newest first) with Restore. */
export function HistoryDialog({ dirty, onClose, onRestored }: { dirty: boolean; onClose: () => void; onRestored: (revision: number) => void }) {
  const [list, setList] = useState<Backup[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pick, setPick] = useState<Backup | null>(null);

  useEffect(() => {
    let live = true;
    fetchHistory().then(
      (b) => live && setList(b),
      (err: unknown) => live && setError(errorText(err)),
    );
    return () => {
      live = false;
    };
  }, []);

  const doRestore = async (b: Backup) => {
    try {
      const ok = await restore(b.id);
      setPick(null);
      if (ok) onRestored(music.get().revision);
      onClose();
    } catch (err) {
      setPick(null);
      setError(errorText(err));
    }
  };

  return (
    <Modal title="History" onClose={onClose} size="lg">
      <div className="dialog-head">
        <h2>History</h2>
        <button type="button" className="icon-btn" aria-label="Close" onClick={onClose}>
          <Icon name="close" />
        </button>
      </div>
      <div className="dialog-body stack">
        <p className="small muted">A copy is kept before every save (the newest 20). Restoring one makes it the current list as a new revision.</p>
        {error && (
          <p className="error-text" role="alert">
            {error}
          </p>
        )}
        {!list && !error && (
          <p className="status" role="status">
            <span className="spinner" aria-hidden="true" /> Loading…
          </p>
        )}
        {list && list.length === 0 && <p className="muted">No backups yet. One is made before each save.</p>}
        {list && list.length > 0 && (
          <ul className="history-list">
            {list.map((b) => (
              <li key={b.id} className="history-row">
                <span className="grow">
                  <strong>Revision {b.revision}</strong>
                  <span className="small muted"> · {formatDateTime(b.savedAt)} · {b.songs} songs</span>
                </span>
                <button type="button" className="btn small" onClick={() => setPick(b)}>
                  Restore
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      {pick && (
        <ConfirmDialog
          title={`Restore revision ${pick.revision}?`}
          body={`The current list is backed up first, then revision ${pick.revision} (${pick.songs} songs) becomes current.${dirty ? ' Your unsaved changes are thrown away.' : ''}`}
          confirmLabel="Restore"
          onConfirm={() => doRestore(pick)}
          onClose={() => setPick(null)}
        />
      )}
    </Modal>
  );
}
