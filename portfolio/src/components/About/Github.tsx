import { GitHubCalendar } from 'react-github-calendar';
import { usePrefersDark } from '../../hooks/media';

/** The GitHub contributions calendar (lazy-loaded by About when showGithubProfile is on), in the site's colours. */
export default function Github({ username }: { username: string }) {
  const dark = usePrefersDark();
  return (
    <div className="github-calendar">
      <GitHubCalendar
        username={username}
        blockSize={13}
        blockMargin={4}
        colorScheme={dark ? 'dark' : 'light'}
        theme={{ dark: ['#1a1d24', '#6ee7b7'], light: ['#ebece6', '#047857'] }}
        fontSize={13}
      />
    </div>
  );
}
