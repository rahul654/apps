/**
 * Human-readable names for what the content stores as codes: react-icons names of skills/tools and social
 * links, and the initials/colour of a project without an image. Pure, so the build's SEO snapshot
 * (scripts/prerender.ts) writes the same names the page shows.
 */

/** Names whose spelling can't be derived from the icon name ("Nextdotjs" → "Next.js"); keys are lower case. */
const SKILL_NAMES: Record<string, string> = {
  javascript: 'JavaScript',
  typescript: 'TypeScript',
  nodejs: 'Node.js',
  nextdotjs: 'Next.js',
  nuxtdotjs: 'Nuxt',
  vuedotjs: 'Vue.js',
  mongodb: 'MongoDB',
  postgresql: 'PostgreSQL',
  mysql: 'MySQL',
  graphql: 'GraphQL',
  visualstudiocode: 'VS Code',
  vscode: 'VS Code',
  macos: 'macOS',
  sonarqube: 'SonarQube',
  ios: 'iOS',
  github: 'GitHub',
  gitlab: 'GitLab',
  html5: 'HTML5',
  css3: 'CSS3',
  aws: 'AWS',
  amazonaws: 'AWS',
  amazonwebservices: 'AWS',
  googlecloud: 'Google Cloud',
  tailwindcss: 'Tailwind CSS',
  jquery: 'jQuery',
  php: 'PHP',
  cplusplus: 'C++',
  csharp: 'C#',
  dotnet: '.NET',
  springboot: 'Spring Boot',
  intellijidea: 'IntelliJ IDEA',
  androidstudio: 'Android Studio',
  reactquery: 'React Query',
  reactnative: 'React Native',
  golang: 'Go',
  npm: 'npm',
  sql: 'SQL',
  json: 'JSON',
  digitalocean: 'DigitalOcean',
  rabbitmq: 'RabbitMQ',
  apachekafka: 'Kafka',
  elasticsearch: 'Elasticsearch',
};

/** "DiJavascript1" → "JavaScript", "SiNextdotjs" → "Next.js", "TbBrandGolang" → "Go", "SiRedis" → "Redis". */
export function iconLabel(name: string): string {
  const bare = name.replace(/^(Di|Si|Tb)/, '').replace(/^Brand(?=[A-Z])/, '');
  const key = bare.toLowerCase().replace(/\d+$/, '');
  if (SKILL_NAMES[key]) return SKILL_NAMES[key];
  const words = bare.replace(/\d+$/, '').replace(/dotjs$/i, '.js');
  return words.charAt(0).toUpperCase() + words.slice(1);
}

const SOCIAL_NAMES: Record<string, string> = {
  github: 'GitHub',
  gitlab: 'GitLab',
  linkedin: 'LinkedIn',
  twitter: 'Twitter',
  xtwitter: 'X',
  instagram: 'Instagram',
  youtube: 'YouTube',
  facebook: 'Facebook',
  medium: 'Medium',
  dev: 'DEV',
  stackoverflow: 'Stack Overflow',
  mail: 'Email',
  envelope: 'Email',
  whatsapp: 'WhatsApp',
  telegram: 'Telegram',
  discord: 'Discord',
  dribbble: 'Dribbble',
  behance: 'Behance',
  codepen: 'CodePen',
};

/** "AiFillGithub" → "GitHub", "FaLinkedinIn" → "LinkedIn", "AiOutlineTwitter" → "Twitter". */
export function socialLabel(iconName: string): string {
  const bare = iconName
    .replace(/^(Ai|Fa)/, '')
    .replace(/^(Fill|Outline|Square)(?=[A-Z])/, '')
    .replace(/(In|Square|Alt|Circle)$/, '');
  const key = bare.toLowerCase();
  if (SOCIAL_NAMES[key]) return SOCIAL_NAMES[key];
  return bare.charAt(0).toUpperCase() + bare.slice(1) || 'Link';
}

/** Up to two letters for a project without an image: "Personal Apps Suite" → "PA", "Next.js Showcase" → "NS". */
export function initials(title: string): string {
  const letters = title
    .split(/\s+/)
    .map((word) => /[\p{L}\p{N}]/u.exec(word)?.[0] ?? '')
    .filter(Boolean)
    .slice(0, 2)
    .join('');
  return letters.toUpperCase() || '·';
}

/** A stable hue (0–359) per text, so a project's placeholder keeps its colours between visits. */
export function hueFor(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) % 360;
}

/** The parts of an experience item's meta line that are set: "2021 – present · Mumbai, India". */
export function experienceMeta(item: { period: string; location: string }): string {
  return [item.period.trim(), item.location.trim()].filter(Boolean).join(' · ');
}
