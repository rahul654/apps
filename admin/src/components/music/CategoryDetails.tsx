import { useState } from 'react';
import { deleteCategory, moveCategory, renameCategory, setPlaylistId } from '../../lib/edit';
import type { Catalog, Category } from '../../types';
import { ConfirmDialog } from '../ConfirmDialog';
import { Icon } from '../Icon';

/** Title, playlist id, order and delete for the selected category. Edits go straight into the working copy. */
export function CategoryDetails({
  category,
  index,
  count,
  run,
  onDeleted,
}: {
  category: Category;
  index: number;
  count: number;
  run: (fn: (c: Catalog) => Catalog) => boolean;
  onDeleted: () => void;
}) {
  const [confirm, setConfirm] = useState(false);
  const id = category.id;
  return (
    <div className="card cat-details" id="category-details">
      <div className="cat-fields">
        <label className="field">
          Title
          <input className="input" value={category.title} onChange={(e) => run((c) => renameCategory(c, id, e.target.value))} />
          {!category.title.trim() && <span className="error-text small">The title can’t be empty.</span>}
        </label>
        <label className="field">
          YouTube playlist id
          <input
            className="input mono"
            value={category.playlistId}
            placeholder="PL… (optional)"
            spellCheck={false}
            onChange={(e) => run((c) => setPlaylistId(c, id, e.target.value))}
          />
        </label>
      </div>
      <div className="row wrap between">
        <span className="tiny muted">
          id <code>{id}</code> (used in the page link)
        </span>
        <span className="row">
          <button type="button" className="btn small icon ghost" aria-label="Move category up" disabled={index <= 0} onClick={() => run((c) => moveCategory(c, id, -1))}>
            <Icon name="up" />
          </button>
          <button type="button" className="btn small icon ghost" aria-label="Move category down" disabled={index >= count - 1} onClick={() => run((c) => moveCategory(c, id, 1))}>
            <Icon name="down" />
          </button>
          <button type="button" className="btn small danger" onClick={() => setConfirm(true)}>
            <Icon name="trash" />
            Delete category
          </button>
        </span>
      </div>
      {confirm && (
        <ConfirmDialog
          title={`Delete “${category.title || id}”?`}
          body={category.songs.length === 1 ? 'Its 1 song is deleted too.' : `Its ${category.songs.length} songs are deleted too.`}
          confirmLabel="Delete"
          danger
          onConfirm={() => {
            setConfirm(false);
            if (run((c) => deleteCategory(c, id))) onDeleted();
          }}
          onClose={() => setConfirm(false)}
        />
      )}
    </div>
  );
}
