import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';

/** A page change starts at the top, like a normal link. */
export default function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return null;
}
