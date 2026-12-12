import { describe, expect, it } from 'vitest';
import bundled from '../data/content.json';
import { experienceMeta, hueFor, iconLabel, initials, socialLabel } from './labels';

describe('iconLabel', () => {
  it('names every skill and tool in the bundled content', () => {
    expect(bundled.skillsetIconName.map(iconLabel)).toEqual([
      'Android',
      'JavaScript',
      'React',
      'Node.js',
      'MongoDB',
      'Python',
      'Git',
      'Java',
      'Redis',
      'Firebase',
      'Next.js',
      'PostgreSQL',
      'TypeScript',
      'Docker',
      'Kubernetes',
      'AWS',
      'Kafka',
      'Spring',
      'Django',
      'MySQL',
    ]);
    expect(bundled.toolsSkillsetIconName.map(iconLabel)).toEqual(['VS Code', 'Postman', 'Slack', 'Vercel', 'macOS', 'Jenkins', 'SonarQube']);
  });

  it('derives a name for icons it has no entry for', () => {
    expect(iconLabel('TbBrandGolang')).toBe('Go');
    expect(iconLabel('SiDocker')).toBe('Docker');
    expect(iconLabel('SiKubernetes')).toBe('Kubernetes');
    expect(iconLabel('DiSass')).toBe('Sass');
    expect(iconLabel('SiNuxtdotjs')).toBe('Nuxt');
    expect(iconLabel('SiExpressdotjs')).toBe('Express.js');
  });
});

describe('socialLabel', () => {
  it('names the usual social icons', () => {
    expect(['AiFillGithub', 'AiOutlineTwitter', 'AiFillInstagram', 'FaLinkedinIn', 'FaGithub', 'AiFillYoutube', 'FaMedium'].map(socialLabel)).toEqual([
      'GitHub',
      'Twitter',
      'Instagram',
      'LinkedIn',
      'GitHub',
      'YouTube',
      'Medium',
    ]);
  });
});

describe('initials and hueFor', () => {
  it('takes the first letter of the first two words', () => {
    expect(initials('Personal Apps Suite')).toBe('PA');
    expect(initials('Next.js Showcase')).toBe('NS');
    expect(initials('  sales   assist 3.0')).toBe('SA');
    expect(initials('(Beta) tool')).toBe('BT');
    expect(initials('')).toBe('·');
  });

  it('gives the same hue for the same text', () => {
    expect(hueFor('Sales Assist 3.0')).toBe(hueFor('Sales Assist 3.0'));
    expect(hueFor('a')).not.toBe(hueFor('b'));
    for (const t of ['', 'x', 'Personal Apps Suite']) expect(hueFor(t)).toBeGreaterThanOrEqual(0);
    for (const t of ['', 'x', 'Personal Apps Suite']) expect(hueFor(t)).toBeLessThan(360);
  });
});

describe('experienceMeta', () => {
  it('joins only the parts that are set', () => {
    expect(experienceMeta({ period: '2021 – present', location: 'Mumbai, India' })).toBe('2021 – present · Mumbai, India');
    expect(experienceMeta({ period: '', location: 'Mumbai, India' })).toBe('Mumbai, India');
    expect(experienceMeta({ period: ' ', location: '' })).toBe('');
  });
});
