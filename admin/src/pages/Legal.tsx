import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Bold, Heading2, Heading3, Italic, Link2, List, ListOrdered, Minus } from 'lucide-react';
import Markdown from '../../../src/legal/Markdown';
import { resolveVariables } from '../../../src/legal/variables';
import { ApiError, apiGet, apiPost, apiPut } from '../api';
import {
  COMPANY_LABELS,
  STATUS_LABELS,
  TYPE_LABELS,
  type Detail,
  type DocStatus,
  type LegalLang,
  type LegalType,
  type ListResponse,
} from '../legal/types';
import './Legal.css';

type Toast = { id: number; text: string; tone: 'ok' | 'danger' | 'warn' };
const LANGS: LegalLang[] = ['FR', 'EN'];
const SITE_ORIGIN = 'https://haythi.mg';

const fmt = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';

function StatusBadge({ status }: { status: DocStatus }) {
  const s = STATUS_LABELS[status];
  return <span className={`badge ${s.tone}`}>{s.text}</span>;
}

/** Page back-office : mentions légales, conditions d'utilisation, conditions de vente, confidentialité. */
export default function Legal({ onUnauthorized }: { onUnauthorized: () => void }) {
  const [list, setList] = useState<ListResponse | null>(null);
  const [type, setType] = useState<LegalType>('mentions');
  const [lang, setLang] = useState<LegalLang>('FR');
  const [detail, setDetail] = useState<Detail | null>(null);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState<'' | 'save' | 'publish' | 'restore' | 'reset'>('');
  const [loadError, setLoadError] = useState(false);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const area = useRef<HTMLTextAreaElement>(null);
  const seq = useRef(0);

  const dirty = !!detail && (title !== detail.title || body !== detail.body);
  // Un modèle jamais enregistré : « Enregistrer » reste proposé même sans modification.
  const unsavedTemplate = !!detail?.isTemplate;

  const toast = useCallback((text: string, tone: Toast['tone'] = 'ok') => {
    const id = ++seq.current;
    setToasts((t) => [...t, { id, text, tone }]);
    window.setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), tone === 'danger' ? 8000 : 4500);
  }, []);

  const fail = useCallback(
    (err: unknown, fallback: string) => {
      if (err instanceof ApiError && err.status === 401) onUnauthorized();
      else toast(fallback, 'danger');
    },
    [onUnauthorized, toast],
  );

  const refreshList = useCallback(async () => {
    try {
      setList(await apiGet<ListResponse>('/legal'));
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) onUnauthorized();
      else setLoadError(true);
    }
  }, [onUnauthorized]);

  const apply = useCallback((d: Detail) => {
    setDetail(d);
    setTitle(d.title);
    setBody(d.body);
  }, []);

  useEffect(() => {
    void refreshList();
  }, [refreshList]);

  useEffect(() => {
    let alive = true;
    setDetail(null);
    apiGet<Detail>(`/legal/${type}/${lang}`)
      .then((d) => alive && apply(d))
      .catch((err) => alive && (err instanceof ApiError && err.status === 401 ? onUnauthorized() : setLoadError(true)));
    return () => {
      alive = false;
    };
  }, [type, lang, apply, onUnauthorized]);

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const leaveOk = () => !dirty || window.confirm('Des modifications ne sont pas enregistrées. Les abandonner ?');
  const pick = (t: LegalType, l: LegalLang) => {
    if ((t === type && l === lang) || !leaveOk()) return;
    setType(t);
    setLang(l);
  };

  async function save(): Promise<Detail | null> {
    setBusy('save');
    try {
      const d = await apiPut<Detail>(`/legal/${type}/${lang}`, { title: title.trim(), body });
      apply(d);
      await refreshList();
      toast('Brouillon enregistré.');
      return d;
    } catch (err) {
      fail(err, 'Enregistrement impossible. Vérifiez le titre et la longueur du texte.');
      return null;
    } finally {
      setBusy('');
    }
  }

  async function publish() {
    if (!title.trim() || !body.trim()) {
      toast('Le titre et le texte sont requis pour publier.', 'danger');
      return;
    }
    const gaps = list && !list.company.complete ? "\n\nAttention : des informations de l'entreprise sont manquantes, les variables correspondantes seront vides." : '';
    if (!window.confirm(`Publier « ${title.trim()} » (${lang}) sur le site ?${gaps}`)) return;
    setBusy('publish');
    try {
      if (dirty || unsavedTemplate) await apiPut<Detail>(`/legal/${type}/${lang}`, { title: title.trim(), body });
      const d = await apiPost<Detail>(`/legal/${type}/${lang}/publish`, {});
      apply(d);
      await refreshList();
      toast(`Version ${d.version} publiée sur le site.`);
    } catch (err) {
      fail(err, 'Publication impossible.');
    } finally {
      setBusy('');
    }
  }

  async function restore(version: number) {
    if (!window.confirm(`Copier la version ${version} dans le brouillon ? Le brouillon actuel sera remplacé (rien n'est publié).`)) return;
    setBusy('restore');
    try {
      apply(await apiPost<Detail>(`/legal/${type}/${lang}/restore`, { version }));
      await refreshList();
      toast(`Version ${version} copiée dans le brouillon. Publiez-la pour la remettre en ligne.`, 'warn');
    } catch (err) {
      fail(err, 'Restauration impossible.');
    } finally {
      setBusy('');
    }
  }

  async function reset() {
    if (!window.confirm('Remplacer le brouillon par le modèle de départ ?')) return;
    setBusy('reset');
    try {
      apply(await apiPost<Detail>(`/legal/${type}/${lang}/reset`, {}));
      await refreshList();
      toast('Modèle de départ rechargé dans le brouillon.');
    } catch (err) {
      fail(err, 'Réinitialisation impossible.');
    } finally {
      setBusy('');
    }
  }

  /** Entoure la sélection (ou insère `placeholder`) et replace le curseur. */
  function wrap(before: string, after = before, placeholder = 'texte') {
    const el = area.current;
    if (!el) return;
    const { selectionStart: a, selectionEnd: b, value } = el;
    const picked = value.slice(a, b) || placeholder;
    setBody(value.slice(0, a) + before + picked + after + value.slice(b));
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(a + before.length, a + before.length + picked.length);
    });
  }

  /** Préfixe chaque ligne sélectionnée. */
  function prefixLines(prefix: (i: number) => string) {
    const el = area.current;
    if (!el) return;
    const { selectionStart: a, selectionEnd: b, value } = el;
    const start = value.lastIndexOf('\n', a - 1) + 1;
    const endIdx = value.indexOf('\n', b);
    const end = endIdx === -1 ? value.length : endIdx;
    const block = (value.slice(start, end) || 'élément').split('\n').map((l, i) => prefix(i) + l).join('\n');
    setBody(value.slice(0, start) + block + value.slice(end));
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(start, start + block.length);
    });
  }

  function insert(text: string) {
    const el = area.current;
    if (!el) return;
    const { selectionStart: a, selectionEnd: b, value } = el;
    setBody(value.slice(0, a) + text + value.slice(b));
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(a + text.length, a + text.length);
    });
  }

  const preview = useMemo(() => (detail ? resolveVariables(body, detail.values, true) : ''), [body, detail]);

  if (loadError) {
    return (
      <div className="page">
        <h1>Pages légales</h1>
        <p className="error" role="alert">Impossible de charger les pages légales. Rechargez la page.</p>
      </div>
    );
  }

  const company = list?.company;
  const used = detail ? detail.missing : [];
  const published = detail?.status === 'published' || detail?.status === 'modified';

  return (
    <div className="page legal">
      <div className="page-head">
        <div>
          <h1>Pages légales</h1>
          <p className="page-sub">Mentions légales, conditions d'utilisation, conditions de vente et confidentialité, en français et en anglais.</p>
        </div>
      </div>

      <div className="banner warn legal-notice" role="note">
        <span>
          Les modèles de départ sont fournis à titre indicatif : <strong>faites-les relire par un juriste</strong> avant de les publier.
        </span>
      </div>

      {company && !company.complete && (
        <div className="banner warn legal-notice" role="alert">
          <span>
            Informations de l'entreprise incomplètes ({company.missing.map((k) => COMPANY_LABELS[k] ?? k).join(', ')}) : les variables
            correspondantes resteront vides sur le site.
          </span>
          <a className="btn secondary" href="#/settings">
            Compléter dans les réglages
          </a>
        </div>
      )}

      <div className="legal-layout">
        <nav className="panel legal-docs" aria-label="Documents">
          {(list?.documents ?? []).map((d) => (
            <div key={d.type} className={`legal-doc-row${d.type === type ? ' on' : ''}`}>
              <strong>{TYPE_LABELS[d.type].label}</strong>
              <div className="legal-doc-langs">
                {LANGS.map((l) => (
                  <button
                    key={l}
                    type="button"
                    className={`legal-doc-lang${d.type === type && l === lang ? ' on' : ''}`}
                    aria-current={d.type === type && l === lang ? 'true' : undefined}
                    aria-label={`${TYPE_LABELS[d.type].label}, ${l === 'FR' ? 'français' : 'anglais'} : ${STATUS_LABELS[d.langs[l].status].text}`}
                    onClick={() => pick(d.type, l)}
                  >
                    <span>{l}</span>
                    <StatusBadge status={d.langs[l].status} />
                  </button>
                ))}
              </div>
            </div>
          ))}
          {!list && <p className="muted">Chargement…</p>}
        </nav>

        <section className="legal-editor" aria-label="Éditeur">
          {!detail ? (
            <p className="muted">Chargement…</p>
          ) : (
            <>
              <div className="panel legal-head">
                <div className="legal-head-top">
                  <div>
                    <h2>{TYPE_LABELS[type].label}</h2>
                    <p className="muted legal-meta">
                      <StatusBadge status={detail.status} />
                      {detail.version != null && <span>Version en ligne : {detail.version} ({fmt(detail.publishedAt)})</span>}
                      <span>
                        {detail.isTemplate ? 'Modèle de départ, non enregistré' : `Brouillon enregistré le ${fmt(detail.updatedAt)}`}
                      </span>
                    </p>
                  </div>
                  <div className="tabs" role="tablist" aria-label="Langue">
                    {LANGS.map((l) => (
                      <button key={l} type="button" role="tab" aria-selected={l === lang} onClick={() => pick(type, l)}>
                        {l === 'FR' ? 'Français' : 'English'}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="legal-actions">
                  {dirty && <span className="legal-dirty" role="status">Modifications non enregistrées</span>}
                  <button type="button" className="btn ghost" disabled={!!busy} onClick={reset}>
                    Recharger le modèle
                  </button>
                  {published && (
                    <a className="btn ghost" href={`${SITE_ORIGIN}${TYPE_LABELS[type].path}`} target="_blank" rel="noopener noreferrer">
                      Voir en ligne
                    </a>
                  )}
                  <button type="button" className="btn secondary" disabled={!!busy || (!dirty && !unsavedTemplate)} onClick={() => void save()}>
                    {busy === 'save' ? 'Enregistrement…' : 'Enregistrer'}
                  </button>
                  <button type="button" className="btn" disabled={!!busy} onClick={() => void publish()}>
                    {busy === 'publish' ? 'Publication…' : 'Publier'}
                  </button>
                </div>
              </div>

              <div className="panel legal-write">
                <label className="field">
                  <span>Titre</span>
                  <input value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} />
                </label>

                <div className="legal-toolbar" role="toolbar" aria-label="Mise en forme">
                  <button type="button" className="btn ghost icon" title="Titre de section" aria-label="Titre de section" onClick={() => prefixLines(() => '## ')}>
                    <Heading2 size={16} aria-hidden="true" />
                  </button>
                  <button type="button" className="btn ghost icon" title="Sous-titre" aria-label="Sous-titre" onClick={() => prefixLines(() => '### ')}>
                    <Heading3 size={16} aria-hidden="true" />
                  </button>
                  <button type="button" className="btn ghost icon" title="Gras" aria-label="Gras" onClick={() => wrap('**')}>
                    <Bold size={16} aria-hidden="true" />
                  </button>
                  <button type="button" className="btn ghost icon" title="Italique" aria-label="Italique" onClick={() => wrap('*')}>
                    <Italic size={16} aria-hidden="true" />
                  </button>
                  <button type="button" className="btn ghost icon" title="Liste à puces" aria-label="Liste à puces" onClick={() => prefixLines(() => '- ')}>
                    <List size={16} aria-hidden="true" />
                  </button>
                  <button type="button" className="btn ghost icon" title="Liste numérotée" aria-label="Liste numérotée" onClick={() => prefixLines((i) => `${i + 1}. `)}>
                    <ListOrdered size={16} aria-hidden="true" />
                  </button>
                  <button type="button" className="btn ghost icon" title="Lien" aria-label="Lien" onClick={() => wrap('[', '](https://)', 'texte du lien')}>
                    <Link2 size={16} aria-hidden="true" />
                  </button>
                  <button type="button" className="btn ghost icon" title="Séparateur" aria-label="Séparateur" onClick={() => insert('\n\n---\n\n')}>
                    <Minus size={16} aria-hidden="true" />
                  </button>
                  <select
                    aria-label="Insérer une variable"
                    value=""
                    onChange={(e) => e.target.value && insert(`{{${e.target.value}}}`)}
                  >
                    <option value="">Insérer une variable…</option>
                    {(list?.variables ?? []).map((v) => (
                      <option key={v} value={v}>
                        {v}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="legal-split">
                  <label className="field">
                    <span>Texte (Markdown simplifié)</span>
                    <textarea
                      ref={area}
                      className="legal-textarea"
                      value={body}
                      spellCheck
                      lang={lang === 'FR' ? 'fr' : 'en'}
                      onChange={(e) => setBody(e.target.value)}
                    />
                    <span className="field-hint">
                      ## titre, **gras**, *italique*, - liste, [lien](https://…). Les variables {'{{company.name}}'} sont remplacées par les
                      réglages du site.
                    </span>
                  </label>
                  <div>
                    <span className="legal-preview-label">Aperçu</span>
                    <article className="legal-preview" aria-label="Aperçu du document" lang={lang === 'FR' ? 'fr' : 'en'}>
                      <h1>{title || 'Sans titre'}</h1>
                      <Markdown source={preview} />
                    </article>
                    {used.length > 0 && (
                      <p className="field-hint warn">Variables sans valeur dans les réglages : {used.map((k) => COMPANY_LABELS[k] ?? k).join(', ')}.</p>
                    )}
                  </div>
                </div>
              </div>

              <div className="panel legal-history">
                <div className="panel-head">
                  <h2>Historique des versions publiées</h2>
                </div>
                {detail.versions.length === 0 ? (
                  <p className="muted">Aucune version publiée pour le moment.</p>
                ) : (
                  <ul className="legal-versions">
                    {detail.versions.map((v, i) => (
                      <li key={v.version}>
                        <span>
                          <strong>Version {v.version}</strong> {i === 0 && <span className="badge ok">En ligne</span>}
                          <span className="muted"> · {fmt(v.publishedAt)}{v.actor ? ` · ${v.actor}` : ''}</span>
                        </span>
                        <button type="button" className="btn secondary btn-compact" disabled={!!busy} onClick={() => void restore(v.version)}>
                          Restaurer dans le brouillon
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </>
          )}
        </section>
      </div>

      <div className="toasts" role="status" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`toast ${t.tone}`}>
            {t.text}
          </div>
        ))}
      </div>
    </div>
  );
}
