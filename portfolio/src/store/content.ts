import { createContext, useContext } from 'react';
import type { Content } from '../types';

/** The content every component reads (replaces the old Redux store). Provided by App once loaded. */
export const ContentContext = createContext<Content | null>(null);

export function useContent(): Content {
  const content = useContext(ContentContext);
  if (!content) throw new Error('useContent() needs a ContentContext provider');
  return content;
}
