import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { formatDateTime } from '../lib/format';
import { Icon } from './Icon';

/** Title, revision line and the Save / Discard / Import / Export / History toolbar of an editor page. */
export function EditorHeader({
  title,
  revision,
  updatedAt,
  dirty,
  saving,
  canSave,
  onSave,
  onDiscard,
  onImport,
  onExport,
  canExport,
  onHistory,
  extra,
}: {
  title: string;
  revision: number;
  updatedAt: string | null;
  dirty: boolean;
  saving: boolean;
  canSave: boolean;
  onSave: () => void;
  onDiscard: () => void;
  onImport: () => void;
  onExport: () => void;
  canExport: boolean;
  onHistory: () => void;
  extra?: ReactNode;
}) {
  return (
    <div className="music-head">
      <div className="grow page-title">
        <nav className="crumbs" aria-label="Breadcrumb">
          <Link to="/">Admin</Link>
          <Icon name="chevronRight" size={14} />
          <span>{title}</span>
        </nav>
        <h1>{title}</h1>
        <p className="head-meta">
          <span>
            {revision > 0 ? (
              <>
                Revision {revision}
                {updatedAt && ` · saved ${formatDateTime(updatedAt)}`}
              </>
            ) : (
              'Nothing saved yet'
            )}
          </span>
          {dirty && <span className="dirty">Unsaved changes</span>}
        </p>
      </div>
      <div className="row wrap toolbar">
        <button type="button" className="btn ghost" onClick={onHistory}>
          <Icon name="history" />
          History
        </button>
        <button type="button" className="btn" onClick={onImport}>
          <Icon name="upload" />
          Import JSON
        </button>
        <button type="button" className="btn" disabled={!canExport} onClick={onExport}>
          <Icon name="download" />
          Export JSON
        </button>
        {extra}
        <button type="button" className="btn tb-discard" onClick={onDiscard} disabled={!dirty || saving}>
          <Icon name="undo" />
          Discard changes
        </button>
        <button type="button" className="btn primary tb-save" onClick={onSave} disabled={!canSave || !dirty || saving} aria-keyshortcuts="Control+S Meta+S">
          {saving ? <span className="spinner" aria-hidden="true" /> : <Icon name="save" />}
          {saving ? 'Saving…' : 'Save'}
        </button>
      </div>
    </div>
  );
}

/** The bottom save bar on phones while there are unsaved changes (hidden by CSS on wider screens). */
export function SaveBar({ dirty, saving, onSave, onDiscard }: { dirty: boolean; saving: boolean; onSave: () => void; onDiscard: () => void }) {
  if (!dirty) return null;
  return (
    <div className="savebar" role="region" aria-label="Unsaved changes bar">
      <span className="dirty">Unsaved changes</span>
      <button type="button" className="btn ghost" onClick={onDiscard} disabled={saving}>
        Discard
      </button>
      <button type="button" className="btn primary" onClick={onSave} disabled={saving}>
        {saving ? <span className="spinner" aria-hidden="true" /> : <Icon name="save" />}
        {saving ? 'Saving…' : 'Save'}
      </button>
    </div>
  );
}

/** A coloured notice line with an icon and an optional dismiss button. */
export function Banner({ kind, children, onDismiss, actions }: { kind: 'ok' | 'error' | 'warn'; children: ReactNode; onDismiss?: () => void; actions?: ReactNode }) {
  return (
    <div className={`banner ${kind}`} role={kind === 'ok' ? 'status' : 'alert'}>
      <Icon name={kind === 'ok' ? 'check' : 'alert'} />
      <span className="grow break">{children}</span>
      {actions}
      {onDismiss && (
        <button type="button" className="icon-btn" aria-label="Dismiss" onClick={onDismiss}>
          <Icon name="close" size={18} />
        </button>
      )}
    </div>
  );
}

/** The skeleton shown while an editor loads; the text is for screen readers. */
export function LoadingPage({ label }: { label: string }) {
  return (
    <main className="page">
      <p className="sr-only" role="status">
        {label}
      </p>
      <div className="stack" aria-hidden="true">
        <span className="skeleton" style={{ width: 120, height: 12 }} />
        <span className="skeleton" style={{ width: 240, height: 28 }} />
        <span className="skeleton" style={{ width: '100%', height: 140, borderRadius: 18 }} />
        <span className="skeleton" style={{ width: '100%', height: 320, borderRadius: 18 }} />
      </div>
    </main>
  );
}
