import { useEffect } from 'react';
import { Link, useParams } from 'react-router-dom';
import { LoadMore } from '../components/LoadMore';
import { PlayIcon } from '../components/Icons';
import { SongList } from '../components/SongList';
import { findLibraryCategory, getScope, type LibraryState } from '../store/library';
import { playAll, setView } from '../store/player';

export function CategoryPage({ lib }: { lib: LibraryState }) {
  const { categoryId } = useParams();
  const category = findLibraryCategory(categoryId, lib);
  const scope = category ? getScope(`c:${category.id}`, lib) : null;
  useEffect(() => setView(scope), [scope]);
  if (!category || !scope) {
    return (
      <div className="notfound card">
        <h1>Category not found</h1>
        <p className="subtitle">There’s no category called “{categoryId}”. It may have been renamed.</p>
        <Link className="btn primary" to="/">
          Show all songs
        </Link>
      </div>
    );
  }
  return (
    <section className="section" aria-labelledby="cat-title">
      <div className="page-head">
        <div className="grow">
          <h1 id="cat-title">{category.title}</h1>
          <p className="subtitle">
            {category.count} {category.count === 1 ? 'song' : 'songs'}
          </p>
        </div>
        {scope.items.length > 0 && (
          <button type="button" className="btn primary" onClick={() => playAll(scope)}>
            <PlayIcon size={16} /> Play all
          </button>
        )}
      </div>
      <SongList scope={scope} />
      <LoadMore category={category} />
    </section>
  );
}
