import { useEffect, useState, type CSSProperties } from 'react';
import { FiArrowUpRight, FiGithub } from 'react-icons/fi';
import { hueFor, initials } from '../../lib/labels';
import type { Project } from '../../types';

/** A remote image that hasn't loaded by then is replaced by the placeholder (slow hosts hang ~30 s). */
export const IMAGE_TIMEOUT_MS = 8000;

/** The generated cover for a project without a (working) image, also shown while its image loads: initials on a gradient of its own hue. */
function Placeholder({ title }: { title: string }) {
  return (
    <div className="project-placeholder" style={{ '--h': hueFor(title) } as CSSProperties} role="img" aria-label={`${title} cover`}>
      <span aria-hidden="true">{initials(title)}</span>
    </div>
  );
}

export default function ProjectCard({ project, headingLevel = 3 }: { project: Project; headingLevel?: 2 | 3 }) {
  const { title, description, image, githubLink, demoLink } = project;
  const [failed, setFailed] = useState<string | null>(null);
  const [loaded, setLoaded] = useState<string | null>(null);
  const showImage = image !== '' && failed !== image;

  useEffect(() => {
    if (!image || loaded === image || failed === image) return;
    const timer = setTimeout(() => setFailed(image), IMAGE_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [image, loaded, failed]);

  const Heading = headingLevel === 2 ? 'h2' : 'h3';
  return (
    <article className="project-card">
      <div className="project-media">
        {!(showImage && loaded === image) && <Placeholder title={title} />}
        {showImage && (
          <img
            src={image}
            alt={`${title} preview`}
            loading="lazy"
            decoding="async"
            className={loaded === image ? 'is-loaded' : undefined}
            onLoad={() => setLoaded(image)}
            onError={() => setFailed(image)}
          />
        )}
      </div>
      <div className="project-body">
        <Heading className="project-title">{title}</Heading>
        {description && <p className="project-text">{description}</p>}
        {(demoLink || githubLink) && (
          <div className="project-links">
            {demoLink && (
              <a className="button button-small button-primary" href={demoLink} target="_blank" rel="noopener noreferrer">
                Live <FiArrowUpRight aria-hidden="true" />
              </a>
            )}
            {githubLink && (
              <a className="button button-small button-ghost" href={githubLink} target="_blank" rel="noopener noreferrer">
                <FiGithub aria-hidden="true" /> Source
              </a>
            )}
          </div>
        )}
      </div>
    </article>
  );
}
