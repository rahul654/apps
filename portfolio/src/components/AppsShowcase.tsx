import { FiArrowUpRight } from 'react-icons/fi';
import { APPS, APPS_URL } from '../lib/apps';

/**
 * "Apps I've built": the suite of apps and a link to their list. `teaser` (Home) shows the names only;
 * the full version (Resume page) lists what each one does.
 */
export default function AppsShowcase({ teaser = false }: { teaser?: boolean }) {
  return (
    <section className={`apps-showcase${teaser ? ' apps-teaser' : ''}`} aria-labelledby="apps-showcase-title">
      <div className="apps-copy">
        <p className="eyebrow">Side projects</p>
        <h2 id="apps-showcase-title" className="section-title apps-showcase-title">
          Apps I’ve built
        </h2>
        <p className="apps-showcase-lead">
          Alongside my day job I design, build and run a suite of {APPS.length - 1}+ apps that I use every day, from music and file sharing
          to API testing, transcription and expense splitting. One admin console runs them all: it edits their content and media live,
          including this portfolio, with no code change and no redeploy.
        </p>
        <a className="button button-primary apps-showcase-cta" href={APPS_URL}>
          Browse all apps <FiArrowUpRight aria-hidden="true" />
        </a>
      </div>
      <ul className={teaser ? 'apps-chips' : 'apps-showcase-list'}>
        {APPS.map((app) => (
          <li key={app.name}>
            <strong>{app.name}</strong>
            {!teaser && <span>{app.what}</span>}
          </li>
        ))}
      </ul>
    </section>
  );
}
