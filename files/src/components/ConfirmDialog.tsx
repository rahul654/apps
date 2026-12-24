import { useState, type ReactNode } from 'react';
import { HoldButton } from '../lib/motion/motion';
import { Modal } from './Modal';

/**
 * "Are you sure?" with a busy state while the action runs. The action's errors stay with the caller.
 * A `danger` action must be held (HoldButton); a quick click only shows `holdHint`.
 */
export function ConfirmDialog({
  title,
  body,
  confirmLabel,
  danger,
  holdHint = 'Hold to confirm',
  onConfirm,
  onClose,
}: {
  title: string;
  body: ReactNode;
  confirmLabel: string;
  danger?: boolean;
  holdHint?: string;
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
        <h2>{title}</h2>
        <div className="muted">{body}</div>
        <div className="row end">
          <button type="button" className="btn ghost" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          {danger ? (
            <HoldButton className="btn danger" onConfirm={() => void run()} holdMs={900} hint={holdHint} title={holdHint} disabled={busy}>
              {busy ? 'Working…' : confirmLabel}
            </HoldButton>
          ) : (
            <button type="button" className="btn primary" onClick={run} disabled={busy}>
              {busy ? 'Working…' : confirmLabel}
            </button>
          )}
        </div>
      </div>
    </Modal>
  );
}
