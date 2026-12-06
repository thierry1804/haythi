import {
  AlertTriangle,
  Check,
  Copy,
  Grid3x3,
  List,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent } from 'react';
import { ApiError, apiDelete, apiGet, apiUpload } from '../api';
import Pagination, { usePaged } from '../components/Pagination';
import { prepareImage } from '../media/prepare';
import './Media.css';

type Usage = { lang: string; state: 'draft' | 'published'; section: string; field: string };
type MediaFile = {
  name: string;
  url: string;
  size: number;
  modifiedAt: string;
  type: string;
  width: number | null;
  height: number | null;
  usageCount: number;
};
type Quota = { count: number; maxFiles: number; bytes: number; maxFileBytes: number };
type Sort = 'date' | 'size' | 'name';
type Job = { id: number; name: string; status: 'wait' | 'busy' | 'ok' | 'error'; message?: string };

const ACCEPTED = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_SOURCE_BYTES = 25 * 1024 * 1024;
const fmtDate = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'medium', timeStyle: 'short' });

function fmtSize(n: number): string {
  if (n < 1024) return `${n} o`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} Ko`;
  return `${(n / 1024 / 1024).toFixed(1)} Mo`;
}

function uploadError(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.status === 413) return 'Image trop lourde (4 Mo maximum après compression).';
    if (err.status === 415) return 'Format refusé.';
    if (err.status === 507) return 'Médiathèque pleine.';
    return 'Échec de l’envoi.';
  }
  return 'Image illisible ou envoi impossible.';
}

const stateLabel = (u: Usage) => `${u.lang} · ${u.state === 'published' ? 'publiée' : 'brouillon'}`;

export default function Media({ onUnauthorized }: { onUnauthorized: () => void }) {
  const [files, setFiles] = useState<MediaFile[] | null>(null);
  const [quota, setQuota] = useState<Quota | null>(null);
  const [usage, setUsage] = useState<Record<string, Usage[]>>({});
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<Sort>('date');
  const [view, setView] = useState<'grid' | 'list'>('grid');
  const [jobs, setJobs] = useState<Job[]>([]);
  const [dragging, setDragging] = useState(false);
  const [preview, setPreview] = useState<MediaFile | null>(null);
  const [toDelete, setToDelete] = useState<MediaFile | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');
  const [copied, setCopied] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const previewRef = useRef<HTMLDialogElement>(null);
  const deleteRef = useRef<HTMLDialogElement>(null);

  const guard = useCallback(
    (err: unknown) => {
      if (err instanceof ApiError && err.status === 401) onUnauthorized();
    },
    [onUnauthorized],
  );

  const load = useCallback(async () => {
    try {
      const [list, use] = await Promise.all([
        apiGet<{ files: MediaFile[]; quota: Quota }>('/media'),
        apiGet<{ usage: Record<string, Usage[]> }>('/media/usage'),
      ]);
      setFiles(list.files);
      setQuota(list.quota);
      setUsage(use.usage);
      setError('');
    } catch (err) {
      guard(err);
      setError('Impossible de charger la médiathèque.');
    }
  }, [guard]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const d = previewRef.current;
    if (!d) return;
    if (preview && !d.open) d.showModal();
    if (!preview && d.open) d.close();
  }, [preview]);
  useEffect(() => {
    const d = deleteRef.current;
    if (!d) return;
    if (toDelete && !d.open) d.showModal();
    if (!toDelete && d.open) d.close();
  }, [toDelete]);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = (files ?? []).filter((f) => !q || f.name.toLowerCase().includes(q));
    list.sort((a, b) =>
      sort === 'size'
        ? b.size - a.size
        : sort === 'name'
          ? a.name.localeCompare(b.name)
          : b.modifiedAt.localeCompare(a.modifiedAt),
    );
    return list;
  }, [files, query, sort]);

  const paged = usePaged(shown, 24, `${query}|${sort}`);

  async function upload(list: FileList | File[]) {
    const picked = Array.from(list);
    if (!picked.length) return;
    const base = Date.now();
    const initial: Job[] = picked.map((f, i) => ({ id: base + i, name: f.name, status: 'wait' }));
    setJobs(initial);
    const patch = (id: number, p: Partial<Job>) =>
      setJobs((js) => js.map((j) => (j.id === id ? { ...j, ...p } : j)));
    for (const [i, file] of picked.entries()) {
      const id = initial[i].id;
      if (!ACCEPTED.includes(file.type)) {
        patch(id, { status: 'error', message: 'Format non pris en charge (JPEG, PNG ou WebP).' });
        continue;
      }
      if (file.size > MAX_SOURCE_BYTES) {
        patch(id, { status: 'error', message: 'Fichier de plus de 25 Mo.' });
        continue;
      }
      patch(id, { status: 'busy' });
      try {
        await apiUpload('/media', await prepareImage(file));
        patch(id, { status: 'ok' });
      } catch (err) {
        guard(err);
        patch(id, { status: 'error', message: uploadError(err) });
      }
    }
    await load();
  }

  function onDrop(e: DragEvent) {
    e.preventDefault();
    setDragging(false);
    void upload(e.dataTransfer.files);
  }

  async function copy(f: MediaFile) {
    const full = `${window.location.origin}${f.url}`;
    try {
      await navigator.clipboard.writeText(full);
    } catch {
      const t = document.createElement('textarea');
      t.value = full;
      document.body.appendChild(t);
      t.select();
      document.execCommand('copy');
      t.remove();
    }
    setCopied(f.name);
    window.setTimeout(() => setCopied((c) => (c === f.name ? '' : c)), 1800);
  }

  async function confirmDelete() {
    if (!toDelete) return;
    setDeleting(true);
    setDeleteError('');
    const used = (usage[toDelete.name]?.length ?? 0) > 0;
    try {
      await apiDelete(`/media/${toDelete.name}${used ? '?force=1' : ''}`);
      setToDelete(null);
      setPreview(null);
      await load();
    } catch (err) {
      guard(err);
      setDeleteError(
        err instanceof ApiError && err.status === 404 ? 'Image déjà supprimée.' : 'Suppression impossible.',
      );
    } finally {
      setDeleting(false);
    }
  }

  const doneJobs = jobs.filter((j) => j.status === 'ok' || j.status === 'error').length;
  const uploading = jobs.some((j) => j.status === 'wait' || j.status === 'busy');
  const pct = quota ? Math.min(100, Math.round((quota.count / quota.maxFiles) * 100)) : 0;
  const usesOf = (f: MediaFile) => usage[f.name] ?? [];

  return (
    <div
      className={`page media${dragging ? ' media-dragging' : ''}`}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('Files')) {
          e.preventDefault();
          setDragging(true);
        }
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setDragging(false);
      }}
      onDrop={onDrop}
    >
      <div className="page-head media-head">
        <h1>Médiathèque</h1>
        <button type="button" className="btn" disabled={uploading} onClick={() => input.current?.click()}>
          <Upload size={16} aria-hidden /> {uploading ? 'Envoi…' : 'Téléverser'}
        </button>
        <input
          ref={input}
          type="file"
          multiple
          hidden
          accept={ACCEPTED.join(',')}
          onChange={(e) => {
            const picked = Array.from(e.currentTarget.files ?? []);
            e.currentTarget.value = '';
            void upload(picked);
          }}
        />
      </div>

      {quota && (
        <div className="media-quota panel" aria-label="Quota">
          <div className="media-quota-text">
            <strong>
              {quota.count} / {quota.maxFiles} images
            </strong>
            <span className="muted"> · {fmtSize(quota.bytes)} utilisés</span>
          </div>
          <div
            className="media-meter"
            role="progressbar"
            aria-valuenow={quota.count}
            aria-valuemax={quota.maxFiles}
            aria-label="Images utilisées"
          >
            <span className={pct >= 90 ? 'media-meter-full' : ''} style={{ width: `${pct}%` }} />
          </div>
        </div>
      )}

      {jobs.length > 0 && (
        <div className="media-jobs panel" aria-live="polite">
          <div className="media-meter" role="progressbar" aria-valuenow={doneJobs} aria-valuemax={jobs.length}>
            <span style={{ width: `${(doneJobs / jobs.length) * 100}%` }} />
          </div>
          <p className="muted">
            {doneJobs} / {jobs.length} fichier{jobs.length > 1 ? 's' : ''} traité{doneJobs > 1 ? 's' : ''}
          </p>
          <ul>
            {jobs.map((j) => (
              <li key={j.id} className={`media-job media-job-${j.status}`}>
                <span className="media-job-name">{j.name}</span>
                <span>
                  {j.status === 'wait' && 'En attente'}
                  {j.status === 'busy' && 'Envoi…'}
                  {j.status === 'ok' && 'Envoyée'}
                  {j.status === 'error' && j.message}
                </span>
              </li>
            ))}
          </ul>
          {!uploading && (
            <button type="button" className="btn ghost" onClick={() => setJobs([])}>
              Fermer
            </button>
          )}
        </div>
      )}

      <div className="toolbar media-toolbar">
        <label className="media-search">
          <Search size={16} aria-hidden />
          <input
            type="search"
            placeholder="Rechercher par nom…"
            aria-label="Rechercher une image"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
        <select aria-label="Trier" value={sort} onChange={(e) => setSort(e.target.value as Sort)}>
          <option value="date">Plus récentes</option>
          <option value="size">Plus lourdes</option>
          <option value="name">Nom</option>
        </select>
        <div className="media-views" role="group" aria-label="Affichage">
          <button
            type="button"
            className="btn icon ghost"
            aria-pressed={view === 'grid'}
            aria-label="Grille"
            onClick={() => setView('grid')}
          >
            <Grid3x3 size={16} aria-hidden />
          </button>
          <button
            type="button"
            className="btn icon ghost"
            aria-pressed={view === 'list'}
            aria-label="Liste"
            onClick={() => setView('list')}
          >
            <List size={16} aria-hidden />
          </button>
        </div>
      </div>

      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}

      {files === null && !error && (
        <div className="media-grid" aria-busy="true">
          {Array.from({ length: 8 }, (_, i) => (
            <div key={i} className="skeleton media-skel" />
          ))}
        </div>
      )}

      {files !== null && shown.length === 0 && (
        <div className="empty media-empty">
          <p>{files.length === 0 ? 'Aucune image téléversée.' : 'Aucune image ne correspond.'}</p>
          {files.length === 0 && (
            <p className="muted">Glissez des fichiers ici ou utilisez « Téléverser ».</p>
          )}
        </div>
      )}

      {shown.length > 0 && view === 'grid' && (
        <ul className="media-grid">
          {paged.slice.map((f) => (
            <li key={f.name} className="media-card">
              <button type="button" className="media-thumb" onClick={() => setPreview(f)} aria-label={`Ouvrir ${f.name.slice(0, 8)}`}>
                <img src={f.url} alt="" loading="lazy" decoding="async" />
              </button>
              <div className="media-meta">
                <span className={`badge media-badge ${f.usageCount ? 'media-used' : 'media-unused'}`}>
                  {f.usageCount ? 'Utilisée' : 'Inutilisée'}
                </span>
                <span className="muted">{fmtSize(f.size)}</span>
              </div>
            </li>
          ))}
        </ul>
      )}


      {shown.length > 0 && view === 'list' && (
        <div className="media-table-wrap">
          <table className="table media-table">
            <thead>
              <tr>
                <th />
                <th>Nom</th>
                <th>Dimensions</th>
                <th>Taille</th>
                <th>Date</th>
                <th>Statut</th>
              </tr>
            </thead>
            <tbody>
              {paged.slice.map((f) => (
                <tr key={f.name} onClick={() => setPreview(f)} className="media-row">
                  <td>
                    <img className="media-mini" src={f.url} alt="" loading="lazy" decoding="async" />
                  </td>
                  <td className="media-name">
                    <button type="button" className="media-link" onClick={() => setPreview(f)}>
                      {f.name.slice(0, 12)}…{f.name.slice(-5)}
                    </button>
                  </td>
                  <td>{f.width ? `${f.width} × ${f.height}` : '—'}</td>
                  <td>{fmtSize(f.size)}</td>
                  <td>{fmtDate.format(new Date(f.modifiedAt))}</td>
                  <td>
                    <span className={`badge media-badge ${f.usageCount ? 'media-used' : 'media-unused'}`}>
                      {f.usageCount ? `Utilisée (${f.usageCount})` : 'Inutilisée'}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {shown.length > 0 && <Pagination {...paged.props} />}

      {dragging && <div className="media-drop" aria-hidden>Déposez vos images pour les téléverser</div>}

      <dialog
        ref={previewRef}
        className="media-dialog media-preview"
        aria-label="Aperçu de l’image"
        onClose={() => setPreview(null)}
        onClick={(e) => {
          if (e.target === e.currentTarget) setPreview(null);
        }}
      >
        {preview && (
          <div className="media-preview-body">
            <button type="button" className="btn icon ghost media-close" aria-label="Fermer" onClick={() => setPreview(null)}>
              <X size={18} aria-hidden />
            </button>
            <div className="media-preview-img">
              <img src={preview.url} alt="" />
            </div>
            <div className="media-preview-info">
              <h2>{preview.name.slice(0, 12)}…{preview.name.slice(-5)}</h2>
              <dl>
                <dt>Format</dt>
                <dd>{preview.type.replace('image/', '').toUpperCase()}</dd>
                <dt>Dimensions</dt>
                <dd>{preview.width ? `${preview.width} × ${preview.height} px` : 'Inconnues'}</dd>
                <dt>Poids</dt>
                <dd>{fmtSize(preview.size)}</dd>
                <dt>Ajoutée le</dt>
                <dd>{fmtDate.format(new Date(preview.modifiedAt))}</dd>
                <dt>Adresse</dt>
                <dd className="media-url">{preview.url}</dd>
              </dl>
              <h3>Utilisée dans</h3>
              {usesOf(preview).length === 0 ? (
                <p className="muted">Aucune page n’utilise cette image.</p>
              ) : (
                <ul className="media-uses">
                  {usesOf(preview).map((u, i) => (
                    <li key={i}>
                      <strong>{u.section}</strong> <span className="muted">· {u.field}</span>
                      <br />
                      <span className="muted">{stateLabel(u)}</span>
                    </li>
                  ))}
                </ul>
              )}
              <div className="media-actions">
                <button type="button" className="btn secondary" onClick={() => void copy(preview)}>
                  {copied === preview.name ? <Check size={16} aria-hidden /> : <Copy size={16} aria-hidden />}
                  {copied === preview.name ? 'Adresse copiée' : 'Copier l’adresse'}
                </button>
                <button
                  type="button"
                  className="btn danger"
                  onClick={() => {
                    setDeleteError('');
                    setToDelete(preview);
                  }}
                >
                  <Trash2 size={16} aria-hidden /> Supprimer
                </button>
              </div>
            </div>
          </div>
        )}
      </dialog>

      <dialog
        ref={deleteRef}
        className="media-dialog media-confirm"
        aria-label="Confirmer la suppression"
        onClose={() => setToDelete(null)}
      >
        {toDelete && (
          <div>
            <h2>Supprimer cette image ?</h2>
            <img className="media-confirm-img" src={toDelete.url} alt="" />
            {usesOf(toDelete).length > 0 ? (
              <p className="media-warn" role="alert">
                <AlertTriangle size={16} aria-hidden /> Cette image est utilisée par{' '}
                {usesOf(toDelete).length} emplacement{usesOf(toDelete).length > 1 ? 's' : ''} du contenu
                (publié ou brouillon). La supprimer laissera une image cassée sur le site.
              </p>
            ) : (
              <p className="muted">Cette action est définitive.</p>
            )}
            {deleteError && (
              <p className="error" role="alert">
                {deleteError}
              </p>
            )}
            <div className="media-actions">
              <button type="button" className="btn secondary" onClick={() => setToDelete(null)}>
                Annuler
              </button>
              <button type="button" className="btn danger" disabled={deleting} onClick={() => void confirmDelete()}>
                {deleting ? 'Suppression…' : usesOf(toDelete).length ? 'Supprimer quand même' : 'Supprimer'}
              </button>
            </div>
          </div>
        )}
      </dialog>
    </div>
  );
}
