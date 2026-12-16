import { deleteCategory, moveCategory, renameCategory, setPlaylistId } from '../../lib/edit';
import { HoldButton } from '../../lib/motion/motion';
import type { Catalog, Category } from '../../types';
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
  const id = category.id;
  const songs = category.songs.length;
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
          <HoldButton
            className="btn small danger"
            holdMs={songs > 0 ? 1500 : 900}
            hint={songs === 0 ? 'Hold to delete' : `Hold to delete (${songs === 1 ? '1 song' : `${songs} songs`})`}
            onConfirm={() => {
              if (run((c) => deleteCategory(c, id))) onDeleted();
            }}
          >
            <Icon name="trash" />
            Delete category
          </HoldButton>
        </span>
      </div>
    </div>
  );
}
