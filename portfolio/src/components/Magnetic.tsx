import type { AnchorHTMLAttributes, ReactNode } from 'react';
import { Link, type LinkProps } from 'react-router-dom';
import { useMagnetic } from '../lib/motion/motion';

const magnetic = (className?: string) => (className ? `${className} mo-magnetic` : 'mo-magnetic');

/** A hero link-button that leans toward the mouse, its label a little further (motion kit #3; mouse only). */
export function MagneticLink({ className, children, ...rest }: LinkProps & { children: ReactNode }) {
  const ref = useMagnetic<HTMLAnchorElement>();
  return (
    <Link ref={ref} className={magnetic(className)} {...rest}>
      <span data-mo-label="">{children}</span>
    </Link>
  );
}

/** The same for a plain link (another page of the site, outside the router). */
export function MagneticAnchor({ className, children, ...rest }: AnchorHTMLAttributes<HTMLAnchorElement> & { children: ReactNode }) {
  const ref = useMagnetic<HTMLAnchorElement>();
  return (
    <a ref={ref} className={magnetic(className)} {...rest}>
      <span data-mo-label="">{children}</span>
    </a>
  );
}
