import { useIcons } from '../lib/icons';
import { socialLabel } from '../lib/labels';
import type { SocialLink } from '../types';

/**
 * The social links (content.footer.footerSocialDetails) as a list: round icon buttons, or icon + name
 * when `labeled`. Links without a URL or whose icon name isn't a real ai/fa icon are left out.
 */
export default function SocialIcons({ links, labeled = false, className = '' }: { links: SocialLink[]; labeled?: boolean; className?: string }) {
  const icons = useIcons(links.map((l) => l.socialIconType));
  return (
    <ul className={`socials${labeled ? ' socials-labeled' : ''} ${className}`.trim()}>
      {links.map((link, index) => {
        const Icon = icons.get(link.socialIconType);
        if (!Icon || !link.socialLink) return null;
        const label = socialLabel(link.socialIconType);
        return (
          <li key={index}>
            <a
              href={link.socialLink}
              target="_blank"
              rel="me noopener noreferrer"
              className={labeled ? 'social-chip' : 'icon-button'}
              aria-label={labeled ? undefined : label}
              title={labeled ? undefined : label}
            >
              <Icon aria-hidden="true" />
              {labeled && <span>{label}</span>}
            </a>
          </li>
        );
      })}
    </ul>
  );
}
