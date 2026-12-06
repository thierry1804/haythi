import { CheckCircle2, FolderPlus, Plus, Save, Send, TriangleAlert, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ApiError, apiGet, apiPost, apiPut } from '../api';
import { chromeOf, fallback } from '../../../src/content/page';
import { upgradePage } from '../../../src/content/upgrade';
import ConfirmDialog from '../projects/ConfirmDialog';
import ProjectForm from '../projects/ProjectForm';
import ProjectList from '../projects/ProjectList';
import {
  LANGS,
  MAX_PROJECTS,
  addProject,
  cardsOf,
  createSection,
  duplicateProject,
  mirrorProject,
  move,
  orderedIds,
  patch,
  patchProject,
  patchShared,
  read,
  removeProject,
  sectionOf,
  validateAll,
  type Lang,
  type Page,
  type Pages,
  type View,
} from '../projects/model';
import './Projects.css';

type Stored = { page: unknown } | null;
type Toast = { id: number; kind: 'ok' | 'error'; text: string };
type Server = { draft: Record<Lang, boolean>; published: Record<Lang, boolean> };

const BASE = '#/projects';

function selectedFromHash(): string | null {
  const m = /^#\/projects\/([^/?]+)/.exec(window.location.hash);
  if (!m) return null;
  try {
    return decodeURIComponent(m[1]);
  } catch {
    return null;
  }
}

/** Ce que l'API accepte : rien d'autre que root.props et content. */
function payload(page: Page) {
  const { header, contact, footer } = page.root?.props ?? {};
  return { root: { props: { header, contact, footer } }, content: page.content };
}

function describe(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.status === 400) return 'Contenu refusé par le serveur : vérifiez les liens (https://, /, #section, mailto:), les longueurs et le nombre d’éléments.';
    if (err.status === 413) return 'Contenu trop volumineux : réduisez les descriptions ou le nombre de projets.';
    if (err.status === 409) return 'Aucun brouillon à publier.';
    if (err.status === 429) return 'Trop de requêtes : réessayez dans un instant.';
  }
  return 'Échec de la requête. Vérifiez la connexion et réessayez.';
}

export default function Projects({ onUnauthorized }: { onUnauthorized: () => void }) {
  const [pages, setPages] = useState<Pages | null>(null);
  const [saved, setSaved] = useState('');
  const [server, setServer] = useState<Server>({ draft: { FR: false, EN: false }, published: { FR: false, EN: false } });
  const [failure, setFailure] = useState(false);
  const [selected, setSelected] = useState<string | null>(selectedFromHash);
  const [busy, setBusy] = useState<'save' | 'publish' | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [publishing, setPublishing] = useState(false);
  const [leaving, setLeaving] = useState<string | null>(null);
  const toastId = useRef(0);
  const headingRef = useRef<HTMLHeadingElement>(null);

  const toast = useCallback((kind: Toast['kind'], text: string) => {
    const id = ++toastId.current;
    setToasts((t) => [...t.slice(-3), { id, kind, text }]);
    window.setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), kind === 'error' ? 9000 : 5000);
  }, []);

  const fail = useCallback(
    (err: unknown, fallbackText?: string) => {
      if (err instanceof ApiError && err.status === 401) return onUnauthorized();
      toast('error', fallbackText ?? describe(err));
    },
    [onUnauthorized, toast],
  );

  // ------------------------------------------------------------ chargement
  useEffect(() => {
    let stale = false;
    Promise.all(LANGS.map((l) => apiGet<{ draft: Stored; published: Stored }>(`/content/${l}`)))
      .then((res) => {
        if (stale) return;
        const next = {} as Pages;
        const srv: Server = { draft: { FR: false, EN: false }, published: { FR: false, EN: false } };
        LANGS.forEach((lang, i) => {
          const { draft, published } = res[i];
          const stored = ((draft ?? published)?.page ?? fallback[lang]) as Parameters<typeof upgradePage>[0];
          // Contenu enregistré avant l'ajout du menu, du contact et du pied de page.
          const page = upgradePage({ ...stored, root: { props: chromeOf(stored.root?.props, lang) } });
          next[lang] = JSON.parse(JSON.stringify(page)) as Page;
          srv.draft[lang] = Boolean(draft);
          srv.published[lang] = Boolean(published);
        });
        setPages(next);
        setSaved(JSON.stringify(next));
        setServer(srv);
      })
      .catch((err) => {
        if (stale) return;
        if (err instanceof ApiError && err.status === 401) onUnauthorized();
        else setFailure(true);
      });
    return () => {
      stale = true;
    };
  }, [onUnauthorized]);

  const dirty = pages !== null && JSON.stringify(pages) !== saved;
  const problems = useMemo(() => (pages ? validateAll(pages) : {}), [pages]);
  const problemCount = Object.keys(problems).length;

  // ---------------------------------------------------- sélection (hash)
  useEffect(() => {
    const sync = () => setSelected(selectedFromHash());
    window.addEventListener('hashchange', sync);
    return () => window.removeEventListener('hashchange', sync);
  }, []);
  const open = (id: string | null) => {
    window.location.hash = id ? `${BASE}/${encodeURIComponent(id)}` : BASE;
    window.scrollTo({ top: 0 });
  };

  // ------------------------------------------- garde « quitter sans enregistrer »
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    const onClick = (e: MouseEvent) => {
      const a = (e.target as Element | null)?.closest?.('a[href^="#/"]');
      if (!a || e.defaultPrevented) return;
      const href = a.getAttribute('href') ?? '';
      if (href.startsWith(BASE)) return;
      e.preventDefault();
      e.stopPropagation();
      setLeaving(href);
    };
    window.addEventListener('beforeunload', warn);
    document.addEventListener('click', onClick, true);
    return () => {
      window.removeEventListener('beforeunload', warn);
      document.removeEventListener('click', onClick, true);
    };
  }, [dirty]);

  // ----------------------------------------------------------- opérations
  const change = (fn: (p: Pages) => Pages) => setPages((p) => (p ? fn(p) : p));

  function onAdd() {
    if (!pages) return;
    if (orderedIds(pages).length >= MAX_PROJECTS) return toast('error', `Limite de ${MAX_PROJECTS} projets atteinte.`);
    const r = addProject(pages);
    setPages(r.pages);
    open(r.id);
  }
  function onDuplicate(id: string) {
    if (!pages) return;
    if (orderedIds(pages).length >= MAX_PROJECTS) return toast('error', `Limite de ${MAX_PROJECTS} projets atteinte.`);
    const r = duplicateProject(pages, id);
    setPages(r.pages);
    toast('ok', 'Projet dupliqué (copie placée juste après).');
    if (selected) open(r.id);
  }
  function onDeleteConfirmed() {
    if (!pages || !deleting) return;
    change((p) => removeProject(p, deleting));
    if (selected === deleting) open(null);
    setDeleting(null);
    toast('ok', 'Projet supprimé (pas encore enregistré).');
  }
  function onMove(id: string, to: number) {
    change((p) => move(p, id, to));
    const live = document.getElementById('projects-live');
    if (live) live.textContent = `Projet déplacé en position ${to + 1}.`;
  }
  function onCreateSection() {
    change((p) => {
      const out = { ...p };
      for (const lang of LANGS) if (!sectionOf(p[lang])) out[lang] = createSection(p[lang], lang);
      return out;
    });
    toast('ok', 'Section Portfolio créée (pas encore enregistrée).');
  }

  async function save(): Promise<boolean> {
    if (!pages) return false;
    if (problemCount) {
      toast('error', `${problemCount} projet${problemCount > 1 ? 's' : ''} à corriger avant l’enregistrement.`);
      const first = Object.keys(problems)[0];
      if (first && selected && selected !== first && !problems[selected]) open(first);
      return false;
    }
    setBusy('save');
    const done: Lang[] = [];
    try {
      for (const lang of LANGS) {
        await apiPut(`/content/${lang}`, payload(pages[lang]));
        done.push(lang);
      }
      setSaved(JSON.stringify(pages));
      setServer((s) => ({ ...s, draft: { FR: true, EN: true } }));
      toast('ok', 'Brouillon enregistré (FR et EN).');
      return true;
    } catch (err) {
      fail(err, done.length ? `${done.join(', ')} enregistré, mais ${LANGS.find((l) => !done.includes(l))} a échoué : ${describe(err)}` : undefined);
      if (done.length) setServer((s) => ({ ...s, draft: { ...s.draft, ...Object.fromEntries(done.map((l) => [l, true])) } as Server['draft'] }));
      return false;
    } finally {
      setBusy(null);
    }
  }

  async function publish() {
    setPublishing(false);
    if (dirty && !(await save())) return;
    setBusy('publish');
    try {
      let site: { ok?: boolean } | undefined;
      for (const lang of LANGS) {
        const r = await apiPost<{ site?: { ok?: boolean } }>(`/content/${lang}/publish`);
        site = r?.site ?? site;
      }
      setServer({ draft: { FR: false, EN: false }, published: { FR: true, EN: true } });
      if (site && site.ok === false) toast('error', 'Publié, mais la régénération du site a échoué : le public verra la nouveauté après la prochaine génération.');
      else toast('ok', 'Publié : le site affiche les nouveaux projets (FR et EN).');
    } catch (err) {
      fail(err);
    } finally {
      setBusy(null);
    }
  }

  // ----------------------------------------------------------------- rendu
  if (failure) {
    return (
      <div className="page">
        <h1>Projets</h1>
        <p className="error" role="alert">
          Impossible de charger le contenu. Rechargez la page.
        </p>
      </div>
    );
  }
  if (!pages) {
    return (
      <div className="page" role="status" aria-label="Chargement">
        <h1>Projets</h1>
        <div className="projects-skeleton skeleton" />
        <div className="projects-skeleton skeleton" />
      </div>
    );
  }

  const missingSection = LANGS.filter((l) => !sectionOf(pages[l]));
  const ids = orderedIds(pages);
  const hasDraft = server.draft.FR || server.draft.EN;
  const neverSaved = !server.draft.FR && !server.draft.EN && !server.published.FR && !server.published.EN;
  const state = dirty
    ? { cls: 'warn', text: 'Modifications non enregistrées' }
    : hasDraft
      ? { cls: 'info', text: 'Brouillon enregistré, pas encore publié' }
      : neverSaved
        ? { cls: 'muted', text: 'Contenu d’origine du site, jamais modifié' }
        : { cls: 'ok', text: 'À jour : tout est publié' };
  const canPublish = !busy && (dirty || hasDraft) && !(dirty && problemCount > 0);
  const selectedExists = selected !== null && ids.includes(selected);
  const toDelete = deleting ? read((cardsOf(pages.FR).find((c) => c.props.id === deleting) ?? cardsOf(pages.EN).find((c) => c.props.id === deleting))!) : null;

  return (
    <div className="page projects">
      <div className="page-head projects-head">
        <h1 ref={headingRef}>Projets</h1>
        {missingSection.length === 0 && !selectedExists && (
          <button type="button" className="btn" onClick={onAdd} disabled={ids.length >= MAX_PROJECTS}>
            <Plus size={15} aria-hidden="true" /> Ajouter un projet
          </button>
        )}
      </div>

      <div className="projects-bar" role="region" aria-label="Enregistrement et publication">
        <span className={`projects-state ${state.cls}`} role="status">
          {state.cls === 'ok' ? <CheckCircle2 size={15} aria-hidden="true" /> : state.cls === 'warn' ? <TriangleAlert size={15} aria-hidden="true" /> : null}
          {state.text}
        </span>
        <div className="projects-row">
          <button type="button" className="btn secondary" disabled={!dirty || !!busy} onClick={() => void save()}>
            <Save size={15} aria-hidden="true" /> {busy === 'save' ? 'Enregistrement…' : 'Enregistrer le brouillon'}
          </button>
          <button type="button" className="btn" disabled={!canPublish} onClick={() => setPublishing(true)}>
            <Send size={15} aria-hidden="true" /> {busy === 'publish' ? 'Publication…' : 'Publier'}
          </button>
        </div>
      </div>

      {missingSection.length > 0 ? (
        <div className="panel projects-empty">
          <FolderPlus size={28} aria-hidden="true" />
          <h2>La section Portfolio n’existe pas encore</h2>
          <p className="empty">
            La page d’accueil ne contient pas de section Portfolio en {missingSection.join(' et ')}. Créez-la pour pouvoir y
            ajouter des projets.
          </p>
          <button type="button" className="btn" onClick={onCreateSection}>
            Créer la section Portfolio
          </button>
        </div>
      ) : selected !== null ? (
        selectedExists ? (
          <ProjectForm
            pages={pages}
            id={selected}
            canDuplicate={ids.length < MAX_PROJECTS}
            onBack={() => open(null)}
            onShared={(c) => change((p) => patchShared(p, selected, c))}
            onLang={(lang, c: Partial<Omit<View, 'id'>>) => change((p) => patchProject(p, selected, (card, l) => (l === lang ? patch(card, c) : card)))}
            onMirror={(lang) => change((p) => mirrorProject(p, selected, lang))}
            onDuplicate={() => onDuplicate(selected)}
            onDelete={() => setDeleting(selected)}
          />
        ) : (
          <div className="panel">
            <p className="empty">Ce projet n’existe pas (ou plus).</p>
            <button type="button" className="btn secondary" onClick={() => open(null)}>
              Retour à la liste
            </button>
          </div>
        )
      ) : ids.length === 0 ? (
        <div className="panel projects-empty">
          <FolderPlus size={28} aria-hidden="true" />
          <h2>Aucun projet</h2>
          <p className="empty">Le portfolio est vide : la page d’accueil n’affichera aucun projet.</p>
          <button type="button" className="btn" onClick={onAdd}>
            <Plus size={15} aria-hidden="true" /> Ajouter le premier projet
          </button>
        </div>
      ) : (
        <>
          <p className="projects-intro">
            {ids.length} projet{ids.length > 1 ? 's' : ''}, dans l’ordre d’affichage sur la page d’accueil. Glissez une ligne ou utilisez les
            flèches pour la déplacer ; l’ordre et le contenu sont communs au français et à l’anglais.
          </p>
          <ProjectList pages={pages} problems={problems} onOpen={open} onMove={onMove} onDuplicate={onDuplicate} onDelete={setDeleting} />
        </>
      )}

      <div id="projects-live" className="projects-sr" role="status" aria-live="polite" />

      <div className="projects-toasts" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`projects-toast ${t.kind}`} role={t.kind === 'error' ? 'alert' : 'status'}>
            <span>{t.text}</span>
            <button type="button" aria-label="Fermer" onClick={() => setToasts((all) => all.filter((x) => x.id !== t.id))}>
              <X size={14} aria-hidden="true" />
            </button>
          </div>
        ))}
      </div>

      {deleting && toDelete && (
        <ConfirmDialog title="Supprimer ce projet ?" confirmLabel="Supprimer" danger onConfirm={onDeleteConfirmed} onCancel={() => setDeleting(null)}>
          <p>
            « {toDelete.title || 'Sans titre'} » sera retiré des deux langues. Rien n’est définitif tant que vous n’avez pas enregistré, et
            les versions déjà publiées restent restaurables depuis l’éditeur.
          </p>
        </ConfirmDialog>
      )}
      {publishing && (
        <ConfirmDialog title="Publier le portfolio ?" confirmLabel="Publier" onConfirm={() => void publish()} onCancel={() => setPublishing(false)}>
          <p>
            Les pages française et anglaise seront publiées{dirty ? ' après enregistrement' : ''}. Le brouillon complet est publié : les
            changements faits dans l’éditeur visuel et non encore publiés le seront aussi.
          </p>
        </ConfirmDialog>
      )}
      {leaving && (
        <ConfirmDialog
          title="Quitter sans enregistrer ?"
          confirmLabel="Quitter quand même"
          cancelLabel="Rester ici"
          danger
          onConfirm={() => {
            const target = leaving;
            setLeaving(null);
            window.location.hash = target.slice(1);
          }}
          onCancel={() => setLeaving(null)}
        >
          <p>Des modifications n’ont pas été enregistrées. Elles seront perdues.</p>
        </ConfirmDialog>
      )}
    </div>
  );
}
