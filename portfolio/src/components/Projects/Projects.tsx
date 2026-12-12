import { useContent } from '../../store/content';
import PageHead from '../PageHead';
import ProjectCard from './ProjectCard';

export default function Projects() {
  const { projects } = useContent();
  return (
    <div className="page project-section">
      <PageHead eyebrow="Work" title="Selected work" lead="Products I’ve designed, built and shipped, at work and on my own." />
      <div className="container section-tight">
        {projects.length > 0 ? (
          <div className="project-grid">
            {projects.map((project, index) => (
              <ProjectCard key={index} project={project} headingLevel={2} />
            ))}
          </div>
        ) : (
          <p className="muted">Projects are on their way.</p>
        )}
      </div>
    </div>
  );
}
