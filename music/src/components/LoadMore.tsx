import { loadMore, useLibrary, type LibraryCategory } from '../store/library';
import { AlertIcon } from './Icons';

/** "Load more (30 of 96)" under a category's songs; a spinner while loading, a retry after a failure. */
export function LoadMore({ category }: { category: LibraryCategory }) {
  const lib = useLibrary();
  const loaded = category.items.length;
  if (loaded >= category.count) return null;
  const state = lib.more[category.id];
  const busy = state === 'loading';
  return (
    <div className="load-more">
      {state === 'error' && (
        <p className="banner warn" role="alert">
          <AlertIcon size={18} /> Couldn’t load more songs. Check your connection and try again.
        </p>
      )}
      <button
        type="button"
        className="btn secondary block"
        aria-busy={busy || undefined}
        disabled={busy}
        onClick={() => void loadMore(category.id)}
      >
        {busy && <span className="spinner" aria-hidden="true" />}
        <span>
          {busy ? 'Loading' : state === 'error' ? 'Try again: load more' : 'Load more'}
          <span className="sr-only"> {category.title} songs</span>
          {busy ? '…' : ` (${loaded} of ${category.count})`}
        </span>
      </button>
    </div>
  );
}
