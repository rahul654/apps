import { lazy, Suspense } from 'react';
import { useContent } from '../../store/content';
import Experience from '../Experience';
import IconGrid from '../IconGrid';
import PageHead from '../PageHead';
import Section from '../Section';
import AboutCard from './AboutCard';

const Github = lazy(() => import('./Github'));

export default function About() {
  const { home2, headline, experience, skillsetIconName, toolsSkillsetIconName, showGithubProfile, githubUserName } = useContent();
  const about = home2.detailsAboutMe.filter((p) => p.trim() !== '');
  const github = showGithubProfile && githubUserName.trim() !== '';
  return (
    <div className="page about-section">
      <PageHead eyebrow="About" title="About me" lead={headline.trim() || undefined} />
      <div className="container section-tight about-layout">
        <div className="prose">
          {about.map((p, i) => (
            <p key={i} className={i === 0 ? 'lead' : undefined}>
              {p}
            </p>
          ))}
        </div>
        <AboutCard />
      </div>

      {experience.length > 0 && (
        <Section id="about-experience" eyebrow="Experience" title="Where I’ve worked">
          <Experience items={experience} />
        </Section>
      )}

      {(skillsetIconName.length > 0 || toolsSkillsetIconName.length > 0) && (
        <Section id="about-skills" eyebrow="Skills" title="What I work with">
          {skillsetIconName.length > 0 && (
            <>
              <h3 className="subhead">Languages, frameworks and platforms</h3>
              <IconGrid names={skillsetIconName} label="Skills" />
            </>
          )}
          {toolsSkillsetIconName.length > 0 && (
            <>
              <h3 className="subhead">Tools</h3>
              <IconGrid names={toolsSkillsetIconName} label="Tools" />
            </>
          )}
        </Section>
      )}

      {github && (
        <Section id="about-github" eyebrow="GitHub" title="Days I code">
          <Suspense fallback={null}>
            <Github username={githubUserName.trim()} />
          </Suspense>
        </Section>
      )}
    </div>
  );
}
