// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import ProjectCard, { IMAGE_TIMEOUT_MS } from './ProjectCard';

let root: Root | null = null;
let el: HTMLDivElement;

beforeAll(() => {
  (globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = '';
  vi.useRealTimers();
});

function render(image = 'https://slow.example/1.jpg') {
  el = document.createElement('div');
  document.body.appendChild(el);
  root = createRoot(el);
  act(() => root!.render(<ProjectCard project={{ title: 'Slow Image', description: 'D', githubLink: '', demoLink: '', image }} />));
  return el.querySelector('img');
}

const placeholder = () => el.querySelector('.project-placeholder');

describe('ProjectCard image', () => {
  it('without an image shows the generated cover with the initials', () => {
    expect(render('')).toBeNull();
    expect(placeholder()!.textContent).toBe('SI');
    expect(placeholder()!.getAttribute('aria-label')).toBe('Slow Image cover');
  });

  it('shows the cover while the image loads, then only the image', () => {
    const img = render()!;
    expect(placeholder()).not.toBeNull();
    expect(img.classList.contains('is-loaded')).toBe(false);
    act(() => {
      img.dispatchEvent(new Event('load'));
    });
    expect(placeholder()).toBeNull();
    expect(el.querySelector('img')!.classList.contains('is-loaded')).toBe(true);
  });

  it('keeps the generated cover when the remote image fails', () => {
    const img = render()!;
    expect(img.getAttribute('src')).toBe('https://slow.example/1.jpg');
    expect(placeholder()).not.toBeNull();
    act(() => {
      img.dispatchEvent(new Event('error'));
    });
    expect(el.querySelector('img')).toBeNull();
    expect(placeholder()).not.toBeNull();
  });

  it('switches to the cover when the remote image is too slow, but not once it has loaded', () => {
    vi.useFakeTimers();
    render();
    act(() => {
      vi.advanceTimersByTime(IMAGE_TIMEOUT_MS);
    });
    expect(el.querySelector('img')).toBeNull();
    expect(placeholder()).not.toBeNull();

    act(() => root?.unmount());
    document.body.innerHTML = '';
    const fast = render()!;
    act(() => {
      fast.dispatchEvent(new Event('load'));
    });
    act(() => {
      vi.advanceTimersByTime(IMAGE_TIMEOUT_MS);
    });
    expect(el.querySelector('img')!.getAttribute('src')).toBe('https://slow.example/1.jpg');
    expect(placeholder()).toBeNull();
  });
});
