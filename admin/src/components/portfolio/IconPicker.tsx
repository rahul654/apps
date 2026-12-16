import { useEffect, useMemo, useState } from 'react';
import { iconSets, loadSet, searchIcons, SETS, type Prefix } from '../../lib/icons';
import { useGlide } from '../../lib/motion/motion';
import { useStore } from '../../store/createStore';
import { Icon } from '../Icon';
import { Modal } from '../Modal';

const LIMIT = 150;

/** Search one react-icons set at a time and pick an icon. The set loads when it's chosen. */
export function IconPicker({
  title,
  prefixes,
  current,
  onPick,
  onClose,
}: {
  title: string;
  prefixes: readonly Prefix[];
  /** The icon being replaced, if any: its set is shown first. */
  current?: string;
  onPick: (name: string) => void;
  onClose: () => void;
}) {
  const start = prefixes.find((p) => current?.startsWith(p)) ?? prefixes[0];
  const [prefix, setPrefix] = useState<Prefix>(start);
  const [query, setQuery] = useState('');
  const sets = useStore(iconSets);
  const state = sets[prefix];
  const { rowRef, pillRef } = useGlide<HTMLDivElement>(prefix);

  useEffect(() => {
    if (!state) loadSet(prefix).catch(() => undefined);
  }, [prefix, state]);

  const loaded = state && state !== 'loading' && state !== 'error' ? state : null;
  const result = useMemo(() => (loaded ? searchIcons(loaded, query, LIMIT) : null), [loaded, query]);

  return (
    <Modal title={title} onClose={onClose} size="lg" initialFocus="#icon-search">
      <div className="dialog-head">
        <h2>{title}</h2>
        <button type="button" className="icon-btn" aria-label="Close" onClick={onClose}>
          <Icon name="close" />
        </button>
      </div>
      <div className="dialog-body stack">
        <div className="icon-sets mo-glide" role="group" aria-label="Icon set" ref={rowRef}>
          <span className="mo-glide-pill" ref={pillRef} aria-hidden="true" />
          {prefixes.map((p) => (
            <button key={p} type="button" className="btn small seg-btn" aria-pressed={p === prefix} onClick={() => setPrefix(p)}>
              {SETS[p].title} <span className="tiny muted mono">{p}</span>
            </button>
          ))}
        </div>
        <label className="sr-only" htmlFor="icon-search">
          Search icons
        </label>
        <input
          id="icon-search"
          type="search"
          className="input"
          placeholder="Search, e.g. react, github"
          autoComplete="off"
          spellCheck={false}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        {(!state || state === 'loading') && (
          <p className="status small" role="status">
            <span className="spinner" aria-hidden="true" /> Loading {SETS[prefix].title}…
          </p>
        )}
        {state === 'error' && (
          <p className="error-text small" role="alert">
            Couldn’t load {SETS[prefix].title}.{' '}
            <button type="button" className="btn small" onClick={() => loadSet(prefix).catch(() => undefined)}>
              Try again
            </button>
          </p>
        )}
        {loaded && result && (
          <>
            <p className="tiny muted" role="status">
              {result.total === 0
                ? 'No icons match.'
                : result.total > result.names.length
                  ? `Showing ${result.names.length} of ${result.total.toLocaleString()}. Type more to narrow it down.`
                  : `${result.total} ${result.total === 1 ? 'icon' : 'icons'}`}
            </p>
            <ul className="icon-grid">
              {result.names.map((name) => {
                const Icon = loaded[name];
                return (
                  <li key={name}>
                    <button type="button" className={`icon-choice${name === current ? ' current' : ''}`} title={name} aria-label={name} onClick={() => onPick(name)}>
                      <Icon aria-hidden="true" />
                      <span className="tiny ellipsis">{name.slice(2)}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </div>
    </Modal>
  );
}
