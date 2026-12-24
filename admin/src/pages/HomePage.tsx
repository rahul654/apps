import { Link } from 'react-router-dom';
import { Icon } from '../components/Icon';
import { TOOLS } from '../tools';

export function HomePage() {
  return (
    <main className="page">
      <div className="page-title">
        <h1>Admin tools</h1>
        <p className="page-sub">Changes you save here show up on the public pages straight away.</p>
      </div>
      <ul className="tool-grid">
        {TOOLS.map((t) => (
          <li key={t.path}>
            <Link to={t.path} className="tool-card">
              <span className="tool-icon" aria-hidden="true">
                <Icon name={t.icon} />
              </span>
              <span className="tool-text">
                <span className="tool-title">{t.title}</span>
                <span className="tool-desc">{t.description}</span>
                <span className="tag mono tool-page">{t.page}</span>
              </span>
              <Icon name="chevronRight" className="tool-go" />
            </Link>
          </li>
        ))}
      </ul>
    </main>
  );
}
