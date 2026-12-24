import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { LoadMore } from '../components/LoadMore';
import { PlayIcon } from '../components/Icons';
import { SongList } from '../components/SongList';
import { getScope, type LibraryState } from '../store/library';
import { playAll, setView } from '../store/player';

const songs = (n: number) => `${n} ${n === 1 ? 'song' : 'songs'}`;

export function HomePage({ lib }: { lib: LibraryState }) {
  const scope = getScope('all', lib)!;
  useEffect(() => setView(scope), [scope]);
  const n = lib.categories.length;
  return (
    <>
      <div className="page-head">
        <div className="grow">
          <h1>All songs</h1>
          <p className="subtitle">
            {songs(scope.total)} in {n} {n === 1 ? 'playlist' : 'playlists'}
          </p>
        </div>
        {scope.items.length > 0 && (
          <button type="button" className="btn primary" onClick={() => playAll(scope)}>
            <PlayIcon size={16} /> Play all
          </button>
        )}
      </div>
      {n === 0 ? (
        <p className="empty">No songs yet.</p>
      ) : (
        <div className="sections">
          {lib.categories.map((c) => {
            const from = scope.starts.get(c.id) ?? 0;
            const categoryScope = getScope(`c:${c.id}`, lib)!;
            return (
              <section key={c.id} className="section" aria-labelledby={`cat-${c.id}`}>
                <div className="section-head">
                  <div className="grow">
                    <h2 id={`cat-${c.id}`}>
                      <Link to={`/c/${c.id}`}>{c.title}</Link>
                    </h2>
                    <p className="subtitle">{songs(c.count)}</p>
                  </div>
                  {c.items.length > 0 && (
                    <button type="button" className="btn secondary sm" aria-label={`Play all ${c.title}`} onClick={() => playAll(categoryScope)}>
                      <PlayIcon size={14} /> Play all
                    </button>
                  )}
                </div>
                <SongList scope={scope} from={from} to={from + c.items.length} />
                <LoadMore category={c} />
              </section>
            );
          })}
        </div>
      )}
    </>
  );
}
