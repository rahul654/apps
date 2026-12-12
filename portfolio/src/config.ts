import { DEFAULT_SCRIPT_URL } from './site';

// The apps-admin script (see admin/apps-script/PROTOCOL.md "Portfolio document"). The page asks it for the content
// ("portfolioContent", public, no login). Empty means "use the bundled src/data/content.json only".
// VITE_PORTFOLIO_CONTENT_URL overrides it for local tests (the admin mock runs at http://localhost:4339/exec).
export const PORTFOLIO_CONTENT_URL: string = import.meta.env.VITE_PORTFOLIO_CONTENT_URL || DEFAULT_SCRIPT_URL;
