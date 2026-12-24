import { experienceMeta } from '../lib/labels';
import type { ExperienceItem } from '../types';

/** The experience timeline, newest first; empty period/location/summary/points are left out. */
export default function Experience({ items, compact = false }: { items: ExperienceItem[]; compact?: boolean }) {
  return (
    <ol className={`timeline${compact ? ' timeline-compact' : ''}`}>
      {items.map((item, i) => {
        const meta = experienceMeta(item);
        const points = item.points.filter((p) => p.trim() !== '');
        return (
          <li key={i} className="job">
            <div className="job-side">
              <p className="job-company">{item.company}</p>
              {meta && <p className="job-meta">{meta}</p>}
            </div>
            <div className="job-main">
              <h3 className="job-role">{item.role}</h3>
              {item.summary.trim() && <p className="job-summary">{item.summary}</p>}
              {points.length > 0 && (
                <ul className="job-points">
                  {points.map((p, j) => (
                    <li key={j}>{p}</li>
                  ))}
                </ul>
              )}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
