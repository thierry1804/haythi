import { StrictMode, useEffect, useState } from 'react';
import { I18nProvider, useI18n, type Lang } from '../i18n';
import LegalLinks from './LegalLinks';
import Markdown from './Markdown';
import type { LegalType } from './paths';
import './legal.css';

type Doc = { title: string; body: string; updatedAt: string; lang: Lang };
type State = { status: 'loading' } | { status: 'missing' } | { status: 'ok'; doc: Doc };

const TEXT = {
  FR: { home: "Retour à l'accueil", missing: "Ce document n'est pas disponible pour le moment.", updated: 'Mis à jour le', loading: 'Chargement' },
  EN: { home: 'Back to home', missing: 'This document is not available at the moment.', updated: 'Updated on', loading: 'Loading' },
} as const;

async function fetchDoc(type: LegalType, lang: Lang): Promise<Doc | null> {
  try {
    const res = await fetch(`/api/legal/${type}/${lang}`);
    if (!res.ok) return null;
    const body = await res.json();
    return typeof body?.title === 'string' && typeof body?.body === 'string'
      ? { title: body.title, body: body.body, updatedAt: String(body.updatedAt ?? ''), lang }
      : null;
  } catch {
    return null;
  }
}

function Content({ type }: { type: LegalType }) {
  const { lang, toggleLang } = useI18n();
  const [state, setState] = useState<State>({ status: 'loading' });
  const tx = TEXT[lang];

  useEffect(() => {
    let alive = true;
    setState({ status: 'loading' });
    const other: Lang = lang === 'FR' ? 'EN' : 'FR';
    // Langue demandée, sinon l'autre langue si seule celle-ci est publiée.
    void fetchDoc(type, lang)
      .then((d) => d ?? fetchDoc(type, other))
      .then((d) => alive && setState(d ? { status: 'ok', doc: d } : { status: 'missing' }));
    return () => {
      alive = false;
    };
  }, [type, lang]);

  useEffect(() => {
    if (state.status === 'ok') document.title = `${state.doc.title} — HAYTHI`;
  }, [state]);

  const doc = state.status === 'ok' ? state.doc : null;
  const date = doc?.updatedAt
    ? new Date(doc.updatedAt).toLocaleDateString(doc.lang === 'FR' ? 'fr-FR' : 'en-GB', { day: 'numeric', month: 'long', year: 'numeric' })
    : '';

  return (
    <div className="min-h-screen flex flex-col bg-surface text-on-surface">
      <header className="border-b border-outline-variant/20 bg-surface-container-lowest">
        <div className="px-8 md:px-12 lg:px-24 py-5">
          <div className="max-w-3xl mx-auto flex items-center justify-between gap-6">
            <a href="/" className="flex items-center gap-3">
              <img src="/mark-light.webp?v=2" alt="" className="h-8 w-8 object-contain" />
              <span className="font-headline text-sm font-bold tracking-[0.22em] text-on-surface">HAYTHI</span>
            </a>
            <button
              type="button"
              onClick={toggleLang}
              className="font-label text-[10px] tracking-widest uppercase text-white/50 hover:text-tertiary transition-colors border border-outline-variant/30 px-3 py-1.5"
            >
              {lang === 'FR' ? 'EN' : 'FR'}
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 px-8 md:px-12 lg:px-24 py-16">
        <div className="max-w-3xl mx-auto">
          <a
            href="/"
            className="inline-flex items-center gap-2 font-label text-[10px] tracking-widest uppercase text-tertiary hover:text-primary transition-colors mb-10"
          >
            <span aria-hidden="true">←</span> {tx.home}
          </a>
          {state.status === 'loading' && (
            <p role="status" className="font-label text-[10px] tracking-widest uppercase text-white/40">
              {tx.loading}
            </p>
          )}
          {state.status === 'missing' && <p className="font-body text-sm text-on-surface-variant">{tx.missing}</p>}
          {doc && (
            <article lang={doc.lang === 'FR' ? 'fr' : 'en'}>
              <h1 className="font-headline text-3xl md:text-4xl font-bold uppercase tracking-tighter text-on-surface">{doc.title}</h1>
              {date && (
                <p className="mt-3 font-label text-[10px] tracking-widest uppercase text-white/40">
                  {tx.updated} {date}
                </p>
              )}
              <div className="legal-doc mt-8">
                <Markdown source={doc.body} />
              </div>
            </article>
          )}
        </div>
      </main>

      <footer className="border-t border-outline-variant/10 bg-surface-container-lowest px-8 md:px-12 lg:px-24 pb-10">
        <LegalLinks className="!mt-0 max-w-3xl !border-t-0 pt-8" />
        <p className="max-w-3xl mx-auto font-label text-[10px] tracking-widest text-white/30 uppercase pt-4">
          © {new Date().getFullYear()} HAYTHI
        </p>
      </footer>
    </div>
  );
}

export default function LegalPage({ type }: { type: LegalType }) {
  return (
    <StrictMode>
      <I18nProvider>
        <Content type={type} />
      </I18nProvider>
    </StrictMode>
  );
}
