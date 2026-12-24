import { FiFileText, FiMail, FiMapPin } from 'react-icons/fi';
import { Link } from 'react-router-dom';
import avatar from '../../assets/avatar.webp';
import { APPS_URL } from '../../lib/apps';
import { useContent } from '../../store/content';
import { useResumeInfo } from '../../store/resume';
import AppsShowcase from '../AppsShowcase';
import Experience from '../Experience';
import { MagneticAnchor, MagneticLink } from '../Magnetic';
import ProjectCard from '../Projects/ProjectCard';
import Section from '../Section';
import SocialIcons from '../SocialIcons';

const FEATURED = 3;

/** Beside the hero on wide screens: photo and the current job (first experience item, else the job line). */
function NowCard() {
  const { aboutCard, experience } = useContent();
  const job = experience[0];
  const text = job ? job.summary.trim() : aboutCard.employment.trim();
  if (!job && !text) return null;
  return (
    <aside className="now-card" aria-label="Currently">
      <img className="now-avatar" src={avatar} alt="" width={88} height={88} />
      {job && (
        <p className="now-role">
          {job.role} <span>at {job.company}</span>
        </p>
      )}
      {text && <p className="now-text">{text}</p>}
      {aboutCard.location.trim() && (
        <p className="now-location">
          <FiMapPin aria-hidden="true" /> {aboutCard.location}
        </p>
      )}
    </aside>
  );
}

function MoreLink({ to, children }: { to: string; children: string }) {
  return (
    <Link to={to} className="more-link">
      {children}
    </Link>
  );
}

export default function Home() {
  const { aboutCard, headline, titles, highlights, home2, experience, projects, footer, email } = useContent();
  const resumeInfo = useResumeInfo();
  const hasResume = resumeInfo.status === 'ready' && resumeInfo.resume !== null;
  const about = home2.detailsAboutMe.filter((p) => p.trim() !== '');
  const featured = projects.slice(0, FEATURED);

  return (
    <div className="home">
      <section className="hero" aria-labelledby="hero-title">
        <div className="container hero-grid">
          <div className="hero-main">
            <h1 id="hero-title" className="hero-name">
              {aboutCard.fullname.trim() || aboutCard.name}
            </h1>
            {titles[0]?.trim() && <p className="hero-role">{titles[0]}</p>}
            {headline.trim() && <p className="hero-headline">{headline}</p>}
            {aboutCard.location.trim() && (
              <p className="hero-location">
                <FiMapPin aria-hidden="true" /> {aboutCard.location}
              </p>
            )}
            <div className="hero-actions">
              <MagneticLink to="/project" className="button button-primary button-large">
                View work
              </MagneticLink>
              {hasResume && (
                <MagneticLink to="/resume" className="button button-ghost button-large">
                  <FiFileText aria-hidden="true" /> Resume
                </MagneticLink>
              )}
              <MagneticAnchor href={APPS_URL} className="button button-ghost button-large">
                Apps
              </MagneticAnchor>
            </div>
            <SocialIcons links={footer.footerSocialDetails} className="hero-socials" />
          </div>
          <NowCard />
          {highlights.length > 0 && (
            <ul className="highlights" aria-label="Highlights">
              {highlights.map((h, i) => (
                <li key={i} className="highlight">
                  <span className="highlight-value">{h.value}</span>
                  <span className="highlight-label">{h.label}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      {about.length > 0 && (
        <Section id="home-about" title="A little about me" action={<MoreLink to="/about">More about me</MoreLink>}>
          <div className="prose prose-split">
            {about.slice(0, 2).map((p, i) => (
              <p key={i} className={i === 0 ? 'lead' : undefined}>
                {p}
              </p>
            ))}
          </div>
        </Section>
      )}

      {experience.length > 0 && (
        <Section id="home-experience" title="Where I work" action={<MoreLink to="/about">Full experience</MoreLink>}>
          <Experience items={experience.slice(0, 2)} compact />
        </Section>
      )}

      {featured.length > 0 && (
        <Section id="home-work" title="Selected work" action={<MoreLink to="/project">All work</MoreLink>}>
          <div className="project-grid">
            {featured.map((project, i) => (
              <ProjectCard key={i} project={project} />
            ))}
          </div>
        </Section>
      )}

      <div className="section">
        <div className="container">
          <AppsShowcase teaser />
        </div>
      </div>

      <section className="section contact" aria-labelledby="contact-title">
        <div className="container contact-inner">
          <h2 id="contact-title" className="contact-title">
            Get in touch
          </h2>
          <p className="contact-lead">Questions, ideas or feedback on something I’ve built? Reach out here.</p>
          {email && (
            <a className="contact-email" href={`mailto:${email}`}>
              <FiMail aria-hidden="true" /> {email}
            </a>
          )}
          <SocialIcons links={footer.footerSocialDetails} labeled className="contact-socials" />
        </div>
      </section>
    </div>
  );
}
