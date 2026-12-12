import { useState } from 'react';
import { SKILL_PREFIXES, fieldId } from '../../lib/portfolio';
import { addIcon, moveItem, pathString, removeItem, setAt } from '../../lib/portfolioEdit';
import { focusSoon, ItemButtons, type Run } from './fields';
import { Icon } from '../Icon';
import { Glyph, useIconExists } from './Glyph';
import { IconPicker } from './IconPicker';

type Key = 'skillsetIconName' | 'toolsSkillsetIconName';

function IconItem({
  listKey,
  name,
  index,
  count,
  noun,
  run,
  onChange,
}: {
  listKey: Key;
  name: string;
  index: number;
  count: number;
  noun: string;
  run: Run;
  onChange: () => void;
}) {
  const exists = useIconExists(name);
  const itemId = (i: number) => fieldId(pathString([listKey, i]));
  const id = itemId(index);
  const bad = exists === false;
  return (
    <li className={`pf-icon-item${bad ? ' bad' : ''}`}>
      <button
        type="button"
        id={id}
        className="pf-icon-btn"
        onClick={onChange}
        aria-label={`Change ${noun} ${index + 1}: ${name}`}
        aria-invalid={bad || undefined}
        aria-describedby={bad ? `${id}-err` : undefined}
      >
        <Glyph name={name} />
        <span className="pf-icon-text">
          <span className="small mono ellipsis">{name}</span>
          {bad && (
            <span id={`${id}-err`} className="tiny error-text">
              not a react-icons name
            </span>
          )}
        </span>
      </button>
      <ItemButtons
        idBase={itemId}
        label={`${noun} ${index + 1} (${name})`}
        index={index}
        count={count}
        onMove={(d) => run((c) => moveItem(c, [listKey], index, d))}
        onRemove={() => {
          if (run((c) => removeItem(c, [listKey], index))) focusSoon(count > 1 ? itemId(Math.min(index, count - 2)) : `${fieldId(pathString([listKey]))}-add`);
        }}
      />
    </li>
  );
}

/** Skills or tools: react-icons names with a live preview; add or change through the picker. */
export function IconList({ listKey, title, noun, names, run }: { listKey: Key; title: string; noun: string; names: readonly string[]; run: Run }) {
  const [picker, setPicker] = useState<{ index: number | null } | null>(null);
  const listId = fieldId(pathString([listKey]));
  const titleId = `${listId}-title`;
  const replacing = picker?.index ?? null;
  return (
    <div className="pf-list-wrap" id={listId} tabIndex={-1} role="group" aria-labelledby={titleId}>
      <div className="row wrap between">
        <h3 id={titleId} className="pf-sub">
          {title} <span className="count-pill">{names.length}</span>
        </h3>
        <button type="button" id={`${listId}-add`} className="btn small" onClick={() => setPicker({ index: null })}>
          <Icon name="plus" />
          Add {noun.toLowerCase()}
        </button>
      </div>
      {names.length === 0 ? (
        <p className="small muted">None yet.</p>
      ) : (
        <ul className="pf-icons">
          {names.map((name, i) => (
            <IconItem key={`${name}-${i}`} listKey={listKey} name={name} index={i} count={names.length} noun={noun} run={run} onChange={() => setPicker({ index: i })} />
          ))}
        </ul>
      )}
      {picker && (
        <IconPicker
          title={replacing === null ? `Add a ${noun.toLowerCase()} icon` : `Change ${noun.toLowerCase()} ${replacing + 1}`}
          prefixes={SKILL_PREFIXES}
          current={replacing === null ? undefined : names[replacing]}
          onPick={(name) => {
            if (replacing === null) {
              if (run((c) => addIcon(c, listKey, name))) {
                setPicker(null);
                focusSoon(fieldId(pathString([listKey, names.length])));
              }
            } else if (name === names[replacing] || run((c) => setAt(c, [listKey, replacing], name))) {
              setPicker(null);
            }
          }}
          onClose={() => setPicker(null)}
        />
      )}
    </div>
  );
}
