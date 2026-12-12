import type { ReactNode } from 'react';

interface Props {
  id: string;
  /** Small label above the title, e.g. "01 · About". */
  eyebrow: string;
  title: ReactNode;
  /** A link shown with the title (e.g. "All work →"). */
  action?: ReactNode;
  className?: string;
  children: ReactNode;
}

/** A page section with a consistent header: eyebrow, title and an optional link. */
export default function Section({ id, eyebrow, title, action, className = '', children }: Props) {
  return (
    <section className={`section ${className}`.trim()} aria-labelledby={`${id}-title`}>
      <div className="container">
        <div className="section-head">
          <div>
            <p className="eyebrow">{eyebrow}</p>
            <h2 id={`${id}-title`} className="section-title">
              {title}
            </h2>
          </div>
          {action && <div className="section-action">{action}</div>}
        </div>
        {children}
      </div>
    </section>
  );
}
