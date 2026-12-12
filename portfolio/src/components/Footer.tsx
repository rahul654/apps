import { useContent } from '../store/content';
import SocialIcons from './SocialIcons';

export default function Footer() {
  const { footer } = useContent();
  const year = new Date().getFullYear();
  return (
    <footer className="site-footer">
      <div className="container footer-inner">
        <p className="footer-text">{footer.footerText}</p>
        <p className="footer-copy">
          {footer.copyrightText.trim()} {year}
        </p>
        <SocialIcons links={footer.footerSocialDetails} className="footer-socials" />
      </div>
    </footer>
  );
}
