import { createContext } from 'react';
import type { Lang } from '../i18n';
import type { PageContent } from './types';

/** Contenu publié embarqué dans la page statique régénérée (voir server/src/site.js). */
export type PublishedPages = Partial<Record<Lang, PageContent>>;

export const PublishedContent = createContext<PublishedPages>({});

export function readEmbeddedPages(): PublishedPages {
  try {
    return JSON.parse(document.getElementById('haythi-content')?.textContent || '{}');
  } catch {
    return {};
  }
}
