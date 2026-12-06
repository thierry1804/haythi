import { useEffect, useState } from 'react';
import { useI18n } from '../i18n';

function setMeta(attr: 'name' | 'property', key: string, content: string) {
  let el = document.head.querySelector(`meta[${attr}="${key}"]`);
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

type SeoSettings = Partial<Record<'FR' | 'EN', { title?: string; description?: string }>>;

/** Titres et descriptions réglés dans le back-office (repli : textes du code). */
function useSeoSettings(): SeoSettings {
  const [seo, setSeo] = useState<SeoSettings>({});
  useEffect(() => {
    const abort = new AbortController();
    fetch('/api/site-settings', { signal: abort.signal, credentials: 'omit' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data && typeof data.seo === 'object' && data.seo) setSeo(data.seo);
      })
      .catch(() => {});
    return () => abort.abort();
  }, []);
  return seo;
}

export default function SeoHead() {
  const { lang, t } = useI18n();
  const seo = useSeoSettings();

  useEffect(() => {
    const custom = seo[lang];
    const title = (typeof custom?.title === 'string' && custom.title) || t('seoTitle');
    const description =
      (typeof custom?.description === 'string' && custom.description) || t('seoDescription');
    const locale = lang === 'FR' ? 'fr_FR' : 'en_US';

    document.title = title;
    setMeta('name', 'description', description);
    setMeta('property', 'og:title', title);
    setMeta('property', 'og:description', description);
    setMeta('property', 'og:locale', locale);
    setMeta('name', 'twitter:title', title);
    setMeta('name', 'twitter:description', description);
  }, [lang, t, seo]);

  return null;
}
