import { Puck, type Data } from '@puckeditor/core';
import { Globe, History, Languages, LayoutDashboard, Save, Send } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ApiError, apiGet, apiPost, apiPut } from '../api';
import { chromeOf, fallback } from '../../../src/content/page';
import type { Chrome, PageContent } from '../../../src/content/types';
import { upgradePage } from '../../../src/content/upgrade';
import { I18nProvider } from '../../../src/i18n';
import Additions from './Additions';
import { config } from './config';
import { paletteOverrides } from './palette';
import SiteStyles from './SiteStyles';
import SourceText from './SourceText';
import TranslateDialog from './TranslateDialog';
import { applyTranslations, chunks, indexById, mergeStructure, pending, progress, resultKey } from './translate';
import Versions from './Versions';

type Lang = 'FR' | 'EN';
type Saved = { page: PageContent } | null;

/** Ne garde que ce que l'API accepte (Puck ajoute ses propres clés). */
function toPage(data: Data): PageContent {
  const content = data.content.map(({ type, props }) => ({ type, props }));
  const { header, contact, footer } = (data.root?.props ?? {}) as Partial<Chrome>;
  return { root: { props: { header, contact, footer } }, content } as unknown as PageContent;
}

function describeTranslation(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.status === 503) return 'Service non configuré : ajoutez une clé API dans Compte › Traduction automatique.';
    if (err.status === 429) return 'Trop de demandes de traduction : réessayez dans une heure.';
    if (err.status === 401) return 'Session expirée : reconnectez-vous dans un autre onglet.';
  }
  return 'Le service de traduction a échoué. Réessayez.';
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
  const [showTranslate, setShowTranslate] = useState(false);
  const [canTranslate, setCanTranslate] = useState<boolean | null>(null);
  const [source, setSource] = useState<{ lang: Lang; page: PageContent } | null>(null);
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

  // Contenu de l'autre langue : texte source de la traduction.
  const other: Lang = lang === 'FR' ? 'EN' : 'FR';
  useEffect(() => {
    let stale = false;
    setSource(null);
    apiGet<{ draft: Saved; published: Saved }>(`/content/${other}`)
      .then(({ draft, published }) => {
        if (stale) return;
        const stored = (draft ?? published)?.page ?? fallback[other];
        setSource({ lang: other, page: upgradePage(stored) });
      })
      .catch(() => {
        if (!stale) setSource(null);
      });
    return () => {
      stale = true;
    };
  }, [other]);
  useEffect(() => {
    apiGet<{ available: boolean }>('/translate')
      .then((res) => setCanTranslate(res.available))
      .catch(() => setCanTranslate(false));
  }, []);

  const sourceIndex = useMemo(() => (source ? indexById(source.page) : null), [source]);

  // Les messages disparaissent seuls.
  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => setMessage(''), 8000);
    return () => clearTimeout(timer);
  }, [message]);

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

  /** Envoie des textes de l'autre langue au service de traduction. */
  async function translateTexts(texts: string[]): Promise<string[]> {
    try {
      const res = await apiPost<{ texts: string[] }>('/translate', { from: other, to: lang, texts });
      return res.texts;
    } catch (err) {
      throw new Error(describeTranslation(err));
    }
  }

  /** Traduit les textes encore identiques à la source (ou tous) et les place dans la page. */
  async function autoTranslate(all: boolean): Promise<string> {
    if (!source || !current.current) return 'Contenu source indisponible.';
    const jobs = pending(source.page, current.current, all);
    if (!jobs.length) return 'Rien à traduire.';
    const results = new Map<string, string>();
    let failure = '';
    for (const batch of chunks(jobs)) {
      try {
        const done = await translateTexts(batch.map((job) => job.text));
        batch.forEach((job, i) => results.set(resultKey(job.id, job.key), done[i]));
      } catch (err) {
        failure = err instanceof Error ? err.message : 'Échec de la traduction.';
        break;
      }
    }
    if (results.size) {
      const page = applyTranslations(current.current, results);
      current.current = page;
      setLoaded({ lang, page });
      setRevision((n) => n + 1);
      setDirty(JSON.stringify(page) !== saved.current);
    }
    const count = `${results.size} texte${results.size > 1 ? 's' : ''} traduit${results.size > 1 ? 's' : ''}`;
    return failure ? `${count} sur ${jobs.length}. ${failure}` : `${count}. Relisez-les puis enregistrez.`;
  }

  /** Reprend la structure de l'autre langue, en gardant les textes déjà traduits. */
  function alignStructure() {
    if (!source || !current.current) return;
    const page = upgradePage(mergeStructure(source.page, current.current));
    current.current = page;
    setLoaded({ lang, page });
    setRevision((n) => n + 1);
    setDirty(JSON.stringify(page) !== saved.current);
    setMessage('Structure alignée. Traduisez les nouveaux textes puis enregistrez.');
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
              {sourceIndex && (
                <SourceText lang={lang} source={sourceIndex} translate={canTranslate ? translateTexts : undefined} />
              )}
              <Additions />
            </>
          ),
          iframe: ({ children, document }) => (
            <SiteStyles target={document}>{children}</SiteStyles>
          ),
          headerActions: () => (
            <div className="editor-bar">
              {dirty && (
                <span className="dirty" title="Modifications non enregistrées">
                  Non enregistré
                </span>
              )}
              <a href="/" className="icon" title="Retour au back-office" aria-label="Retour au back-office">
                <LayoutDashboard size={16} aria-hidden="true" />
              </a>
              <label className="lang" title={dirty ? 'Enregistrez avant de changer de langue' : 'Langue du contenu'}>
                <Globe size={16} aria-hidden="true" />
                <select
                  aria-label="Langue"
                  value={lang}
                  disabled={dirty || busy}
                  onChange={(e) => setLang(e.target.value as Lang)}
                >
                  <option value="FR">Français</option>
                  <option value="EN">English</option>
                </select>
              </label>
              <button
                type="button"
                className="icon"
                title={`Traduction (source : ${other === 'FR' ? 'français' : 'anglais'})`}
                aria-label="Traduction"
                disabled={busy || !source}
                onClick={() => setShowTranslate(true)}
              >
                <Languages size={16} aria-hidden="true" />
              </button>
              <button
                type="button"
                className="icon"
                title="Versions publiées"
                aria-label="Versions publiées"
                disabled={busy}
                onClick={() => setShowVersions(true)}
              >
                <History size={16} aria-hidden="true" />
              </button>
              <button type="button" disabled={busy || !dirty} onClick={() => void save(false)}>
                <Save size={16} aria-hidden="true" />
                <span>Enregistrer</span>
              </button>
              <button
                type="button"
                className="primary"
                disabled={busy || (!dirty && !hasDraft)}
                onClick={() => void save(true)}
              >
                <Send size={16} aria-hidden="true" />
                <span>Publier</span>
              </button>
            </div>
          ),
        }}
      />
      {showTranslate && source && current.current && (
        <TranslateDialog
          lang={lang}
          other={other}
          stats={progress(source.page, current.current)}
          dirty={dirty}
          available={canTranslate}
          count={(all) => (source && current.current ? pending(source.page, current.current, all).length : 0)}
          onAuto={autoTranslate}
          onMerge={alignStructure}
          onClose={() => setShowTranslate(false)}
        />
      )}
      {message && (
        <div className="toast" role="status">
          {message}
          <button type="button" aria-label="Fermer le message" onClick={() => setMessage('')}>
            ×
          </button>
        </div>
      )}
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
