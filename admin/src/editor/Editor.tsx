import { Puck, type Data } from '@puckeditor/core';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError, apiGet, apiPost, apiPut } from '../api';
import type { PageContent } from '../../../src/content/types';
import { config, fallback } from './config';

type Lang = 'FR' | 'EN';
type Saved = { page: PageContent } | null;

/** Ne garde que ce que l'API accepte (Puck ajoute ses propres clés). */
function toPage(data: Data): PageContent {
  const content = data.content.map(({ type, props }) => ({ type, props }));
  return { root: { props: {} }, content } as unknown as PageContent;
}

function describe(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.status === 401) return 'Session expirée : reconnectez-vous dans un autre onglet.';
    if (err.status === 400) return 'Contenu refusé : liens en https:// ou /, textes trop longs ?';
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
  const current = useRef<PageContent | null>(null);
  const saved = useRef('');

  useEffect(() => {
    let stale = false;
    setLoaded(null);
    setMessage('');
    apiGet<{ draft: Saved; published: Saved }>(`/content/${lang}`)
      .then(({ draft, published }) => {
        if (stale) return;
        const page = (draft ?? published)?.page ?? fallback[lang];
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
      if (publish) {
        await apiPost(`/content/${lang}/publish`);
        setHasDraft(false);
      }
      setMessage(publish ? 'Publié sur le site.' : 'Brouillon enregistré.');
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

  return (
    <Puck
      key={loaded.lang}
      config={config}
      data={loaded.page as unknown as Data}
      onChange={onChange}
      headerTitle="Page d’accueil"
      overrides={{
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
  );
}
