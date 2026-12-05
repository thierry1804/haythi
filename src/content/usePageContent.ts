import { useContext, useEffect, useState } from 'react';
import type { Lang } from '../i18n';
import { fallback } from './page';
import { PublishedContent } from './published';
import type { PageContent } from './types';

/**
 * Contenu publié depuis le back-office, sinon contenu livré avec le site.
 * La page statique régénérée embarque le contenu publié : pas de passage par le défaut.
 */
export function usePageContent(lang: Lang): PageContent {
  const embedded = useContext(PublishedContent);
  const [published, setPublished] = useState<{ lang: Lang; page: PageContent } | null>(null);

  useEffect(() => {
    const abort = new AbortController();
    fetch(`/api/content/${lang}`, { signal: abort.signal })
      .then((res) => (res.ok ? res.json() : null))
      .then((body) => {
        if (Array.isArray(body?.page?.content)) setPublished({ lang, page: body.page });
      })
      .catch(() => {});
    return () => abort.abort();
  }, [lang]);

  return published?.lang === lang ? published.page : (embedded[lang] ?? fallback[lang]);
}
