import { useState, type ReactNode } from 'react';
import { Icon } from './Icon';
import { Modal } from './Modal';

/** "Are you sure?" with a busy state while the action runs. The action's errors stay with the caller. */
export function ConfirmDialog({
  title,
  body,
  confirmLabel,
  danger,
  onConfirm,
  onClose,
}: {
  title: string;
  body: ReactNode;
  confirmLabel: string;
  danger?: boolean;
  onConfirm: () => Promise<void> | void;
  onClose: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const run = async () => {
    setBusy(true);
    try {
      await onConfirm();
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal title={title} onClose={() => !busy && onClose()} initialFocus=".btn.ghost">
      <div className="confirm">
        <span className={`confirm-icon${danger ? ' danger' : ''}`} aria-hidden="true">
          <Icon name={danger ? 'alert' : 'info'} />
        </span>
        <h2>{title}</h2>
        <div className="muted">{body}</div>
        <div className="row end">
          <button type="button" className="btn ghost" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button type="button" className={`btn ${danger ? 'danger solid' : 'primary'}`} onClick={run} disabled={busy}>
            {busy && <span className="spinner" aria-hidden="true" />}
            {busy ? 'Working…' : confirmLabel}
          </button>
        </div>
      </div>
    </Modal>
  );
}
