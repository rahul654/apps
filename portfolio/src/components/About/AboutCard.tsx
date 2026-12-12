import { FiBookOpen, FiBriefcase, FiMapPin } from 'react-icons/fi';
import avatar from '../../assets/avatar.webp';
import { useContent } from '../../store/content';

/** The profile card on About: who, where, current job, education, interests and a quote. Empty fields are left out. */
export default function AboutCard() {
  const { aboutCard, titles } = useContent();
  const title = titles.find((t) => t.trim() !== '')?.trim() ?? '';
  const rows = [
    { icon: FiMapPin, text: aboutCard.location, label: 'Location' },
    { icon: FiBriefcase, text: aboutCard.employment, label: 'Current role' },
    { icon: FiBookOpen, text: aboutCard.education, label: 'Education' },
  ].filter((r) => r.text.trim() !== '');
  const hobbies = aboutCard.hobbieslist.filter((h) => h.trim() !== '');
  return (
    <aside className="about-card" aria-label="Profile">
      <div className="about-card-head">
        <img className="about-avatar" src={avatar} alt="" width={72} height={72} />
        <div>
          <p className="about-card-name">{aboutCard.fullname.trim() || aboutCard.name}</p>
          {title && <p className="about-card-sub">{title}</p>}
        </div>
      </div>
      <dl className="about-facts">
        {rows.map(({ icon: Icon, text, label }) => (
          <div key={label} className="about-fact">
            <dt>
              <Icon aria-hidden="true" />
              <span className="sr-only">{label}</span>
            </dt>
            <dd>{text}</dd>
          </div>
        ))}
      </dl>
      {hobbies.length > 0 && (
        <div className="about-hobbies">
          <p className="about-hobbies-title">Outside work</p>
          <ul className="chips">
            {hobbies.map((hobby, i) => (
              <li key={i} className="about-activity">
                {hobby}
              </li>
            ))}
          </ul>
        </div>
      )}
      {aboutCard.quote.trim() && (
        <figure className="about-quote">
          <blockquote>{aboutCard.quote}</blockquote>
          {aboutCard.name.trim() && <figcaption className="blockquote-footer">{aboutCard.name}</figcaption>}
        </figure>
      )}
    </aside>
  );
}
