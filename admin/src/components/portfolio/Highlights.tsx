import { fieldId, MAX_HIGHLIGHT_LABEL, MAX_HIGHLIGHT_VALUE, MAX_HIGHLIGHTS, type Highlight } from '../../lib/portfolio';
import { addHighlight, moveHighlight, pathString, removeHighlight } from '../../lib/portfolioEdit';
import { Icon } from '../Icon';
import { focusSoon, ItemButtons, TextField, type Run } from './fields';

const ADD_ID = 'pf-highlight-add';
const rowId = (i: number) => fieldId(pathString(['highlights', i]));
const valueId = (i: number) => fieldId(pathString(['highlights', i, 'value']));

/**
 * The figures row under the hero: a short value and a label each; add, remove, reorder, at most 6.
 * `labelledBy` is the id of the heading that names the list (the section's).
 */
export function Highlights({ items, run, labelledBy }: { items: readonly Highlight[]; run: Run; labelledBy: string }) {
  const listId = fieldId(pathString(['highlights']));
  const full = items.length >= MAX_HIGHLIGHTS;
  return (
    <div className="pf-list-wrap" id={listId} tabIndex={-1} role="group" aria-labelledby={labelledBy}>
      <div className="row wrap between">
        <p className="small muted">
          A short figure and what it means, e.g. “5+” and “years shipping production software”.{' '}
          <span className="count-pill">
            {items.length} / {MAX_HIGHLIGHTS}
          </span>
        </p>
        <button
          type="button"
          id={ADD_ID}
          className="btn small"
          disabled={full}
          onClick={() => {
            if (run(addHighlight)) focusSoon(valueId(items.length));
          }}
        >
          <Icon name="plus" />
          Add highlight
        </button>
      </div>
      {items.length === 0 ? (
        <p className="small muted">None yet.</p>
      ) : (
        <ol className="pf-list">
          {items.map((h, i) => {
            const label = `highlight ${i + 1}`;
            return (
              <li key={i} className="pf-highlight" id={rowId(i)} tabIndex={-1}>
                <TextField
                  label={
                    <>
                      Value<span className="sr-only"> of {label}</span>
                    </>
                  }
                  path={['highlights', i, 'value']}
                  value={h.value}
                  run={run}
                  required
                  max={MAX_HIGHLIGHT_VALUE}
                  placeholder="5+"
                />
                <TextField
                  label={
                    <>
                      Label<span className="sr-only"> of {label}</span>
                    </>
                  }
                  path={['highlights', i, 'label']}
                  value={h.label}
                  run={run}
                  required
                  max={MAX_HIGHLIGHT_LABEL}
                  placeholder="years shipping production software"
                />
                <ItemButtons
                  idBase={rowId}
                  label={label}
                  index={i}
                  count={items.length}
                  onMove={(d) => run((c) => moveHighlight(c, i, d))}
                  onRemove={() => {
                    if (run((c) => removeHighlight(c, i))) focusSoon(items.length > 1 ? valueId(Math.min(i, items.length - 2)) : ADD_ID);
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
