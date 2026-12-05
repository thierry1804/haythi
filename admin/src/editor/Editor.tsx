import { Puck, type Data } from '@puckeditor/core';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError, apiGet, apiPost, apiPut } from '../api';
import { chromeOf, fallback } from '../../../src/content/page';
import type { Chrome, PageContent } from '../../../src/content/types';
import { upgradePage } from '../../../src/content/upgrade';
import { I18nProvider } from '../../../src/i18n';
import Additions from './Additions';
import { config } from './config';
import { paletteOverrides } from './palette';
import SiteStyles from './SiteStyles';
import Versions from './Versions';

type Lang = 'FR' | 'EN';
type Saved = { page: PageContent } | null;

/** Ne garde que ce que l'API accepte (Puck ajoute ses propres clés). */
function toPage(data: Data): PageContent {
  const content = data.content.map(({ type, props }) => ({ type, props }));
  const { header, contact, footer } = (data.root?.props ?? {}) as Partial<Chrome>;
  return { root: { props: { header, contact, footer } }, content } as unknown as PageContent;
}

function describe(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.status === 401) return 'Session expirée : reconnectez-vous dans un autre onglet.';
    if (err.status === 400) return 'Contenu refusé : liens (https://, /, #section, mailto:), e-mail, textes trop longs ?';
    if (err.status === 413) return 'Contenu trop volumineux.';
  }
  return 'Échec. Réessayez.';
}

export default function Editor() {
  const [lang, setLang] = useState<Lang>('FR');
  const [loaded, setLoaded] = useState<{ lang: Lang; page: PageContent } | null>(null);
  const [failure, setFailure] = useState<'auth' | 'network' | null>(null);
  const [dirty, setDirty] = useState(false);
  const [hasDraft, setHasDraft] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [showVersions, setShowVersions] = useState(false);
  const [revision, setRevision] = useState(0);
  const current = useRef<PageContent | null>(null);
  const saved = useRef('');

  useEffect(() => {
    let stale = false;
    setLoaded(null);
    setMessage('');
    apiGet<{ draft: Saved; published: Saved }>(`/content/${lang}`)
      .then(({ draft, published }) => {
        if (stale) return;
        const stored = (draft ?? published)?.page ?? fallback[lang];
        // Contenu enregistré avant l'ajout du menu, du contact et du pied de page.
        const page = upgradePage({ ...stored, root: { props: chromeOf(stored.root?.props, lang) } });
        current.current = page;
        saved.current = JSON.stringify(page);
        setDirty(false);
        setHasDraft(Boolean(draft));
        setLoaded({ lang, page });
      })
      .catch((err) => {
        if (!stale) setFailure(err instanceof ApiError && err.status === 401 ? 'auth' : 'network');
      });
    return () => {
      stale = true;
    };
  }, [lang]);

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const onChange = useCallback((data: Data) => {
    current.current = toPage(data);
    setDirty(JSON.stringify(current.current) !== saved.current);
  }, []);

  /** Le serveur a remplacé le brouillon : on remonte Puck avec son contenu. */
  function onRestored(restored: PageContent) {
    const page = upgradePage({ ...restored, root: { props: chromeOf(restored.root?.props, lang) } });
    current.current = page;
    saved.current = JSON.stringify(page);
    setDirty(false);
    setHasDraft(true);
    setLoaded({ lang, page });
    setRevision((n) => n + 1);
    setShowVersions(false);
    setMessage('Version restaurée dans le brouillon. Vérifiez puis publiez.');
  }

  async function save(publish: boolean) {
    if (!current.current) return;
    const page = current.current;
    setBusy(true);
    setMessage('');
    try {
      await apiPut(`/content/${lang}`, page);
      saved.current = JSON.stringify(page);
      setDirty(JSON.stringify(current.current) !== saved.current);
      setHasDraft(true);
      let stale = false;
      if (publish) {
        const res = await apiPost<{ site?: { ok: boolean } }>(`/content/${lang}/publish`);
        stale = res.site?.ok === false;
        setHasDraft(false);
      }
      setMessage(
        stale
          ? 'Publié, mais la page destinée aux moteurs de recherche n’a pas été régénérée.'
          : publish
            ? 'Publié sur le site.'
            : 'Brouillon enregistré.',
      );
    } catch (err) {
      setMessage(describe(err));
    } finally {
      setBusy(false);
    }
  }

  if (failure) {
    return (
      <div className="editor-message">
        <p>{failure === 'auth' ? 'Connexion requise.' : 'Contenu indisponible.'}</p>
        <a href="/">Retour au back-office</a>
      </div>
    );
  }
  if (!loaded || loaded.lang !== lang) {
    return (
      <div className="editor-message" role="status">
        Chargement
      </div>
    );
  }

  // Les composants du site lisent la langue dans ce contexte.
  return (
    <I18nProvider fixedLang={lang}>
      <Puck
        key={`${loaded.lang}-${revision}`}
        config={config}
        data={loaded.page as unknown as Data}
        onChange={onChange}
        headerTitle="Page d’accueil"
        overrides={{
          ...paletteOverrides,
          fields: ({ children }) => (
            <>
              {children}
              <Additions />
            </>
          ),
          iframe: ({ children, document }) => (
            <SiteStyles target={document}>{children}</SiteStyles>
          ),
          headerActions: () => (
            <div className="editor-bar">
              <span role="status">{message || (dirty ? 'Modifications non enregistrées' : '')}</span>
              <a href="/">Back-office</a>
              <select
                aria-label="Langue"
                value={lang}
                disabled={dirty || busy}
                title={dirty ? 'Enregistrez avant de changer de langue' : undefined}
                onChange={(e) => setLang(e.target.value as Lang)}
              >
                <option value="FR">Français</option>
                <option value="EN">English</option>
              </select>
              <button type="button" disabled={busy} onClick={() => setShowVersions(true)}>
                Versions
              </button>
              <button type="button" disabled={busy || !dirty} onClick={() => void save(false)}>
                Enregistrer le brouillon
              </button>
              <button
                type="button"
                className="primary"
                disabled={busy || (!dirty && !hasDraft)}
                onClick={() => void save(true)}
              >
                Publier
              </button>
            </div>
          ),
        }}
      />
      {showVersions && (
        <Versions
          lang={lang}
          dirty={dirty}
          hasDraft={hasDraft}
          onRestored={onRestored}
          onClose={() => setShowVersions(false)}
        />
      )}
    </I18nProvider>
  );
}
