import type { Lang } from '../i18n';
import defaults from './default.json';
import type { Chrome, PageContent } from './types';

/** Contenu livré avec le site. */
export const fallback = defaults as unknown as Record<Lang, PageContent & { root: { props: Chrome } }>;

/** Menu, contact et pied de page ; ceux du site s'ils manquent (contenu publié avant leur ajout). */
export function chromeOf(props: Partial<Chrome> | undefined, lang: Lang): Chrome {
  const base = fallback[lang].root.props;
  return {
    header: props?.header ?? base.header,
    contact: props?.contact ?? base.contact,
    footer: props?.footer ?? base.footer,
  };
}
