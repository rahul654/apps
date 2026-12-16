import { useEffect, useState } from 'react';
import { FiGithub, FiMenu, FiX } from 'react-icons/fi';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { initials } from '../lib/labels';
import { useGlide } from '../lib/motion/motion';
import { useContent } from '../store/content';
import { useResumeInfo } from '../store/resume';

const FALLBACK_PROFILE = 'https://github.com/rahul654';

/** Sticky top bar: monogram, page links (Resume only when one exists), the apps list and GitHub; a menu panel on phones. */
export default function NavBar() {
  const { aboutCard, githubProfile } = useContent();
  const resumeInfo = useResumeInfo();
  const hasResume = resumeInfo.status === 'ready' && resumeInfo.resume !== null;
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const { pathname } = useLocation();
  const name = aboutCard.fullname.trim() || aboutCard.name.trim();
  const glide = useGlide<HTMLDivElement>(`${pathname}|${hasResume}`, '[aria-current="page"]');

  // Close the mobile menu whenever the page changes, also via Back/Forward (not only via its own links).
  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  const close = () => setOpen(false);
  const links: { to: string; label: string }[] = [
    { to: '/', label: 'Home' },
    { to: '/about', label: 'About' },
    { to: '/project', label: 'Work' },
    ...(hasResume ? [{ to: '/resume', label: 'Resume' }] : []),
  ];

  return (
    <header className={`site-header${scrolled || open ? ' is-raised' : ''}`}>
      <nav className="container nav" aria-label="Main">
        <Link to="/" className="brand" onClick={close} aria-label={`${name}, home`}>
          <span className="brand-mark" aria-hidden="true">
            {initials(name)}
          </span>
          <span className="brand-name">{name}</span>
        </Link>
        <button
          type="button"
          className="nav-toggle"
          aria-expanded={open}
          aria-controls="nav-menu"
          aria-label={open ? 'Close menu' : 'Open menu'}
          onClick={() => setOpen((o) => !o)}
        >
          {open ? <FiX aria-hidden="true" /> : <FiMenu aria-hidden="true" />}
        </button>
        <div id="nav-menu" className={`nav-menu mo-glide${open ? ' is-open' : ''}`} ref={glide.rowRef}>
          <span className="mo-glide-pill" ref={glide.pillRef} aria-hidden="true" />
          <ul className="nav-links">
            {links.map((link) => (
              <li key={link.to}>
                <NavLink to={link.to} end className="nav-link" onClick={close}>
                  {link.label}
                </NavLink>
              </li>
            ))}
            <li>
              <a href="../" className="nav-link">
                Apps
              </a>
            </li>
          </ul>
          <a className="icon-button nav-github" href={githubProfile || FALLBACK_PROFILE} target="_blank" rel="noopener noreferrer" aria-label="GitHub profile">
            <FiGithub aria-hidden="true" />
          </a>
        </div>
      </nav>
    </header>
  );
}
