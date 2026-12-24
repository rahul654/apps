import { useState, type FormEvent } from 'react';
import { useGlide } from '../../lib/motion/motion';
import type { Category } from '../../types';
import { Icon } from '../Icon';

/** The categories with song counts, plus the "add category" form. */
export function CategoryList({
  categories,
  selectedId,
  onSelect,
  onAdd,
}: {
  categories: readonly Category[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  onAdd: (title: string) => boolean;
}) {
  const [title, setTitle] = useState('');
  // Re-measure when the selection or a label (width on phones) changes.
  const { rowRef, pillRef } = useGlide<HTMLUListElement>(`${selectedId}|${categories.map((c) => `${c.title}:${c.songs.length}`).join('|')}`);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (onAdd(title)) setTitle('');
  };
  return (
    <nav className="cat-pane card" aria-label="Categories">
      <h2 className="pane-title">Categories</h2>
      {categories.length === 0 ? (
        <p className="small muted">None yet.</p>
      ) : (
        <ul className="cat-list mo-glide" ref={rowRef}>
          <li className="glide-slot" aria-hidden="true">
            <span className="mo-glide-pill" ref={pillRef} />
          </li>
          {categories.map((c) => (
            <li key={c.id}>
              <button
                type="button"
                className={`cat-item${c.id === selectedId ? ' active' : ''}`}
                aria-current={c.id === selectedId ? 'true' : undefined}
                onClick={() => onSelect(c.id)}
              >
                <span className="grow ellipsis">{c.title.trim() || <em className="muted">Untitled</em>}</span>
                <span className="count-pill">{c.songs.length}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <form className="row add-cat" onSubmit={submit}>
        <label className="sr-only" htmlFor="new-category">
          New category title
        </label>
        <input id="new-category" className="input grow" placeholder="New category title" value={title} onChange={(e) => setTitle(e.target.value)} />
        <button type="submit" className="btn icon" disabled={!title.trim()} aria-label="Add category">
          <Icon name="plus" />
        </button>
      </form>
    </nav>
  );
}
