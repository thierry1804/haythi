import { useEffect, useState } from 'react';
import Hero from '../components/Hero';
import Portfolio from '../components/Portfolio';
import Process from '../components/Process';
import Services from '../components/Services';
import Stats from '../components/Stats';
import TechMarquee from '../components/TechMarquee';
import { useI18n, type Lang } from '../i18n';
import defaults from './default.json';
import type { Block, PageContent } from './types';

const fallback = defaults as unknown as Record<Lang, PageContent>;

/** Contenu publié depuis le back-office, sinon contenu livré avec le site. */
function usePageContent(lang: Lang): PageContent {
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

  return published?.lang === lang ? published.page : fallback[lang];
}

function renderBlock(block: Block) {
  const key = block.props.id;
  switch (block.type) {
    case 'Hero':
      return <Hero key={key} {...block.props} />;
    case 'Stats':
      return <Stats key={key} {...block.props} />;
    case 'Services':
      return <Services key={key} {...block.props} />;
    case 'TechMarquee':
      return <TechMarquee key={key} {...block.props} />;
    case 'Process':
      return <Process key={key} {...block.props} />;
    case 'Portfolio':
      return <Portfolio key={key} {...block.props} />;
    default:
      return null;
  }
}

export default function Sections() {
  const { lang } = useI18n();
  return <>{usePageContent(lang).content.map(renderBlock)}</>;
}
