import { describe, expect, it } from 'vitest';
import { baseName, crumbs, formatAgo, formatBytes, joinPath, nameProblem, sepFor } from './devicePaths';

describe('device paths', () => {
  it('picks the separator from info, else from the os', () => {
    expect(sepFor('windows')).toBe('\\');
    expect(sepFor('linux')).toBe('/');
    expect(sepFor('linux', '\\')).toBe('\\');
  });

  it('joins without doubling separators', () => {
    expect(joinPath('C:\\', 'Users', '\\')).toBe('C:\\Users');
    expect(joinPath('C:\\Users', 'x', '\\')).toBe('C:\\Users\\x');
    expect(joinPath('/', 'home', '/')).toBe('/home');
    expect(joinPath('/home', 'x', '/')).toBe('/home/x');
  });

  it('builds breadcrumbs for Windows and POSIX paths', () => {
    expect(crumbs('C:\\Users\\rahul\\Docs', '\\')).toEqual([
      { label: 'C:\\', path: 'C:\\' },
      { label: 'Users', path: 'C:\\Users' },
      { label: 'rahul', path: 'C:\\Users\\rahul' },
      { label: 'Docs', path: 'C:\\Users\\rahul\\Docs' },
    ]);
    expect(crumbs('D:\\', '\\')).toEqual([{ label: 'D:\\', path: 'D:\\' }]);
    expect(crumbs('/home/x', '/')).toEqual([
      { label: '/', path: '/' },
      { label: 'home', path: '/home' },
      { label: 'x', path: '/home/x' },
    ]);
    expect(crumbs('/', '/')).toEqual([{ label: '/', path: '/' }]);
  });

  it('names the last part', () => {
    expect(baseName('C:\\Users\\x', '\\')).toBe('x');
    expect(baseName('C:\\', '\\')).toBe('C:\\');
    expect(baseName('/home/x/', '/')).toBe('x');
    expect(baseName('/', '/')).toBe('/');
  });

  it('checks new names', () => {
    expect(nameProblem('report.pdf')).toBeNull();
    expect(nameProblem('  ')).toMatch(/Type/);
    expect(nameProblem('a/b')).toMatch(/\//);
    expect(nameProblem('a\\b')).toMatch(/\//);
    expect(nameProblem('..')).toMatch(/\.\./);
    expect(nameProblem('a:b')).toMatch(/can’t contain/);
  });

  it('formats sizes and times', () => {
    expect(formatBytes(0)).toBe('0 B');
    expect(formatBytes(2048)).toBe('2.0 KB');
    expect(formatBytes(5 * 1024 * 1024 * 1024)).toBe('5.0 GB');
    const now = 1_700_000_000_000;
    expect(formatAgo(now - 10_000, now)).toBe('just now');
    expect(formatAgo(now - 5 * 60_000, now)).toBe('5 min ago');
    expect(formatAgo(new Date(now - 3 * 3_600_000).toISOString(), now)).toBe('3 h ago');
    expect(formatAgo(null, now)).toBe('never');
  });
});
