/**
 * The portfolio content, version 1 (admin/apps-script/PROTOCOL.md "Portfolio content format").
 * Keys keep the old Google Sheet's names. `headline`, `highlights`, `experience` and `email` were added
 * later and may be missing from stored documents: the validator fills in their defaults.
 */

export interface SocialLink {
  /** '' or an http(s) URL. */
  socialLink: string;
  /** A react-icons name from the ai or fa sets, e.g. "AiFillGithub". */
  socialIconType: string;
}

export interface Project {
  /** Non-empty. */
  title: string;
  description: string;
  /** '' = no GitHub button. */
  githubLink: string;
  /** '' = no Demo button. */
  demoLink: string;
  /** '' = the built-in placeholder image. */
  image: string;
}

/** One number-and-words item of the Home highlights row, e.g. { value: "5+", label: "years shipping software" }. */
export interface Highlight {
  /** Non-empty, at most 16 characters. */
  value: string;
  /** Non-empty, at most 80 characters. */
  label: string;
}

/** One job on the experience timeline (the list is newest first). */
export interface ExperienceItem {
  /** Non-empty. */
  role: string;
  /** Non-empty. */
  company: string;
  /** e.g. "2021 – present"; '' hides it. */
  period: string;
  /** '' hides it. */
  location: string;
  summary: string;
  /** At most 12. */
  points: string[];
}

export interface Content {
  version: 1;
  /** YYYY-MM-DD of the last save on the admin page. */
  updatedAt: string;
  /** The browser tab title; non-empty. */
  documentTitle: string;
  /** One line under the name in the hero; optional in the stored document (default ''). */
  headline: string;
  /** Rotating title lines in the Home hero; at least one non-empty. */
  titles: string[];
  /** Number-and-words cards under the hero; optional (default []), at most 6. */
  highlights: Highlight[];
  /** Paragraphs of "Let me introduce myself" on Home. */
  home2: { detailsAboutMe: string[] };
  aboutCard: {
    name: string;
    fullname: string;
    location: string;
    /** Line about the current job on About, e.g. "I am currently working as a SSE at RNLIC". */
    employment: string;
    education: string;
    hobbieslist: string[];
    quote: string;
  };
  /** Jobs, newest first; optional (default []), at most 20. */
  experience: ExperienceItem[];
  /** react-icons names from the di, si or tb sets. */
  skillsetIconName: string[];
  toolsSkillsetIconName: string[];
  githubUserName: string;
  /** Show the GitHub contributions calendar on About. */
  showGithubProfile: boolean;
  /** '' or an http(s) URL; the navbar's fork/star button. */
  githubProfile: string;
  /** '' or an e-mail address, shown as a contact link; optional (default ''). */
  email: string;
  footer: {
    footerText: string;
    copyrightText: string;
    footerSocialDetails: SocialLink[];
  };
  projects: Project[];
}
