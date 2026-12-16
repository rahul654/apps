import { useEffect, useState } from 'react';
import { errorText } from '../../lib/api';
import { formatDateTime } from '../../lib/format';
import { HoldButton } from '../../lib/motion/motion';
import { fetchHistory, portfolio, restore, type Backup } from '../../store/portfolio';
import { Icon } from '../Icon';
import { Modal } from '../Modal';

/** The script's portfolio backups (newest first) with Restore. */
export function HistoryDialog({ dirty, onClose, onRestored }: { dirty: boolean; onClose: () => void; onRestored: (revision: number) => void }) {
  const [list, setList] = useState<Backup[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [restoring, setRestoring] = useState<Backup | null>(null);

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
    if (restoring) return;
    setError(null);
    setRestoring(b);
    try {
      const ok = await restore(b.id);
      setRestoring(null);
      if (ok) onRestored(portfolio.get().revision);
      onClose();
    } catch (err) {
      setRestoring(null);
      setError(errorText(err));
    }
  };

  return (
    <Modal title="Portfolio history" onClose={onClose} size="lg">
      <div className="dialog-head">
        <h2>History</h2>
        <button type="button" className="icon-btn" aria-label="Close" onClick={onClose}>
          <Icon name="close" />
        </button>
      </div>
      <div className="dialog-body stack">
        <p className="small muted">
          A copy is kept before every save (the newest 20). Restoring one makes it the current portfolio as a new revision.
          {dirty && ' Your unsaved changes are thrown away.'}
        </p>
        {restoring && (
          <p className="status" role="status">
            <span className="spinner" aria-hidden="true" /> Restoring revision {restoring.revision}…
          </p>
        )}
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
                  <span className="small muted"> · {formatDateTime(b.savedAt)}</span>
                </span>
                <HoldButton
                  className="btn small"
                  aria-label={`Restore revision ${b.revision}`}
                  holdMs={1500}
                  hint="Hold to restore"
                  disabled={restoring !== null}
                  onConfirm={() => void doRestore(b)}
                >
                  Restore
                </HoldButton>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Modal>
  );
}
