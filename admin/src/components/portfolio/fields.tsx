import type { ReactNode } from 'react';
import { fieldId, isEmailOk, isUrlOk, MAX_ITEMS, type PortfolioContent } from '../../lib/portfolio';
import { HoldButton } from '../../lib/motion/motion';
import { addItem, moveItem, pathString, removeItem, setAt, type Path } from '../../lib/portfolioEdit';
import { Icon } from '../Icon';

/** Runs one editing step on the working copy; false (and a notice) when it can't be done. */
export type Run = (fn: (c: PortfolioContent) => PortfolioContent) => boolean;

/** Focuses an element by id once React has rendered it. */
export function focusSoon(id: string) {
  requestAnimationFrame(() => document.getElementById(id)?.focus());
}

export const URL_PROBLEM = 'Must be empty or start with http:// or https://';
export const EMAIL_FIELD_PROBLEM = 'Must be empty or an e-mail address like name@example.com';

/** The problem the field shows under itself (the validator's rules), or null. */
export function fieldProblem(value: string, rules: { required?: boolean; url?: boolean; email?: boolean; max?: number }): string | null {
  if (rules.required && !value.trim()) return 'Can’t be empty.';
  if (rules.url && !isUrlOk(value)) return URL_PROBLEM;
  if (rules.email && !isEmailOk(value)) return EMAIL_FIELD_PROBLEM;
  if (rules.max !== undefined && value.length > rules.max) return `Too long: ${value.length} characters (at most ${rules.max}).`;
  return null;
}

/** One text, URL or multi-line field. Its id comes from the path, so save errors can focus it. */
export function TextField({
  label,
  path,
  value,
  run,
  required,
  url,
  email,
  max,
  multiline,
  rows = 3,
  placeholder,
  hint,
}: {
  label: ReactNode;
  path: Path;
  value: string;
  run: Run;
  required?: boolean;
  url?: boolean;
  email?: boolean;
  /** Most characters allowed. */
  max?: number;
  multiline?: boolean;
  rows?: number;
  placeholder?: string;
  hint?: ReactNode;
}) {
  const id = fieldId(pathString(path));
  const problem = fieldProblem(value, { required, url, email, max });
  const trims = url || email;
  const note = problem ? `${id}-err` : hint ? `${id}-hint` : undefined;
  const common = {
    id,
    className: `input${trims ? ' mono' : ''}`,
    value,
    placeholder,
    'aria-invalid': problem ? true : undefined,
    'aria-describedby': note,
  };
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {multiline ? (
        <textarea {...common} rows={rows} onChange={(e) => run((c) => setAt(c, path, e.target.value))} />
      ) : (
        <input
          {...common}
          type={url ? 'url' : email ? 'email' : 'text'}
          inputMode={url ? 'url' : email ? 'email' : undefined}
          autoComplete={email ? 'email' : undefined}
          spellCheck={trims ? false : undefined}
          onChange={(e) => run((c) => setAt(c, path, trims ? e.target.value.trim() : e.target.value))}
        />
      )}
      {problem ? (
        <span id={`${id}-err`} className="error-text small">
          {problem}
        </span>
      ) : (
        hint && (
          <span id={`${id}-hint`} className="tiny muted">
            {hint}
          </span>
        )
      )}
    </div>
  );
}

/** ↑ ↓ × for one item of a list (× is held to confirm). Moving keeps focus on the same button at the item's new place. */
export function ItemButtons({
  idBase,
  label,
  index,
  count,
  onMove,
  onRemove,
  removeLabel = 'Remove',
}: {
  /** The id of the item at an index; its buttons get `-up`, `-down` and `-remove` added. */
  idBase: (index: number) => string;
  label: string;
  index: number;
  count: number;
  onMove: (delta: number) => boolean;
  onRemove: () => void;
  removeLabel?: string;
}) {
  const move = (delta: number) => {
    const to = index + delta;
    if (!onMove(delta)) return;
    const same = delta < 0 ? 'up' : 'down';
    const other = delta < 0 ? 'down' : 'up';
    const atEdge = delta < 0 ? to === 0 : to === count - 1;
    focusSoon(`${idBase(to)}-${atEdge ? other : same}`);
  };
  return (
    <span className="pf-row-actions">
      <button type="button" id={`${idBase(index)}-up`} className="btn small icon ghost" aria-label={`Move ${label} up`} disabled={index <= 0} onClick={() => move(-1)}>
        <Icon name="up" />
      </button>
      <button type="button" id={`${idBase(index)}-down`} className="btn small icon ghost" aria-label={`Move ${label} down`} disabled={index >= count - 1} onClick={() => move(1)}>
        <Icon name="down" />
      </button>
      <HoldButton id={`${idBase(index)}-remove`} className="btn small icon danger-ghost" aria-label={`${removeLabel} ${label}`} hint="Hold to remove" onConfirm={onRemove}>
        <Icon name="close" />
      </HoldButton>
    </span>
  );
}

/** A list of lines or paragraphs: edit, add, remove, reorder. */
export function TextList({
  title,
  path,
  items,
  run,
  itemLabel,
  addLabel,
  multiline,
  hint,
  problem,
  max = MAX_ITEMS,
}: {
  title: string;
  path: Path;
  items: readonly string[];
  run: Run;
  itemLabel: (index: number) => string;
  addLabel: string;
  multiline?: boolean;
  hint?: ReactNode;
  /** A problem with the list as a whole (e.g. "needs one non-empty line"). */
  problem?: string | null;
  /** Most items allowed; the Add button is disabled at the limit. */
  max?: number;
}) {
  const listId = fieldId(pathString(path));
  const itemId = (i: number) => fieldId(pathString([...path, i]));
  const titleId = `${listId}-title`;
  return (
    <div className="pf-list-wrap" id={listId} tabIndex={-1} role="group" aria-labelledby={titleId}>
      <div className="row wrap between">
        <h3 id={titleId} className="pf-sub">
          {title} <span className="count-pill">{items.length}</span>
        </h3>
        <button
          type="button"
          id={`${listId}-add`}
          className="btn small"
          disabled={items.length >= max}
          onClick={() => {
            if (run((c) => addItem(c, path, '', { max, full: `${title} can have at most ${max} items.` }))) focusSoon(itemId(items.length));
          }}
        >
          <Icon name="plus" />
          {addLabel}
        </button>
      </div>
      {hint && <p className="tiny muted">{hint}</p>}
      {problem && <p className="error-text small">{problem}</p>}
      {items.length === 0 ? (
        <p className="small muted">None yet.</p>
      ) : (
        <ol className="pf-list">
          {items.map((value, i) => {
            const id = itemId(i);
            const label = itemLabel(i);
            return (
              <li key={i} className={`pf-row${multiline ? ' multi' : ''}`}>
                {multiline ? (
                  <textarea id={id} className="input" rows={3} aria-label={label} value={value} onChange={(e) => run((c) => setAt(c, [...path, i], e.target.value))} />
                ) : (
                  <input id={id} className="input" aria-label={label} value={value} onChange={(e) => run((c) => setAt(c, [...path, i], e.target.value))} />
                )}
                <ItemButtons
                  idBase={itemId}
                  label={label}
                  index={i}
                  count={items.length}
                  onMove={(d) => run((c) => moveItem(c, path, i, d))}
                  onRemove={() => {
                    if (run((c) => removeItem(c, path, i))) focusSoon(items.length > 1 ? `${itemId(Math.min(i, items.length - 2))}` : listId);
                  }}
                />
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}
