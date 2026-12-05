import { useEffect, useRef, useState } from 'react';
import { ApiError, apiGet, apiPost } from '../api';
import type { PageContent } from '../../../src/content/types';

type Version = { id: string; publishedAt: string };

type Props = {
  lang: 'FR' | 'EN';
  dirty: boolean;
  hasDraft: boolean;
  onRestored: (page: PageContent) => void;
  onClose: () => void;
};

const formatDate = (iso: string) =>
  new Date(iso).toLocaleString('fr-FR', { dateStyle: 'long', timeStyle: 'medium' });

function describe(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.status === 401) return 'Session expirée : reconnectez-vous dans un autre onglet.';
    if (err.status === 404) return 'Version introuvable.';
    if (err.status === 422) return 'Cette version n’est plus compatible avec l’éditeur.';
  }
  return 'Échec. Réessayez.';
}

/** Historique des publications ; la restauration ne touche que le brouillon. */
export default function Versions({ lang, dirty, hasDraft, onRestored, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [versions, setVersions] = useState<Version[] | null>(null);
  const [pending, setPending] = useState<Version | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal();
  }, []);

  useEffect(() => {
    let stale = false;
    apiGet<{ versions: Version[] }>(`/content/${lang}/versions`)
      .then((data) => {
        if (!stale) setVersions(data.versions);
      })
      .catch((err) => {
        if (!stale) setError(describe(err));
      });
    return () => {
      stale = true;
    };
  }, [lang]);

  async function restore(version: Version) {
    setBusy(true);
    setError('');
    try {
      const { page } = await apiPost<{ page: PageContent }>(
        `/content/${lang}/versions/${encodeURIComponent(version.id)}/restore`,
      );
      onRestored(page);
    } catch (err) {
      setError(describe(err));
      setPending(null);
      setBusy(false);
    }
  }

  return (
    <dialog
      ref={dialog}
      className="versions"
      aria-labelledby="versions-title"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) onClose();
      }}
      onClose={onClose}
    >
      <h2 id="versions-title">Versions publiées ({lang === 'FR' ? 'Français' : 'English'})</h2>
      <p>La restauration remplace le brouillon. Le site ne change qu’après un clic sur Publier.</p>
      {error && <p role="alert">{error}</p>}
      {pending ? (
        <>
          <p role="status">
            <strong>Restaurer la version du {formatDate(pending.publishedAt)} ?</strong>
            <br />
            {dirty
              ? 'Vos modifications non enregistrées seront perdues.'
              : 'Le brouillon enregistré sera remplacé.'}
            {dirty && hasDraft && ' Le brouillon enregistré sera aussi remplacé.'}
          </p>
          <div className="versions-actions">
            <button type="button" autoFocus disabled={busy} onClick={() => setPending(null)}>
              Annuler
            </button>
            <button type="button" className="primary" disabled={busy} onClick={() => void restore(pending)}>
              Remplacer et restaurer
            </button>
          </div>
        </>
      ) : (
        <>
          {!versions && !error && <p role="status">Chargement</p>}
          {versions?.length === 0 && <p>Aucune version publiée.</p>}
          {versions && versions.length > 0 && (
            <ul>
              {versions.map((version, index) => (
                <li key={version.id}>
                  <span>
                    {formatDate(version.publishedAt)}
                    {index === 0 && ' (en ligne)'}
                    <br />
                    <small title={version.id}>Réf. {version.id.slice(0, 8)}</small>
                  </span>
                  <button
                    type="button"
                    disabled={busy}
                    aria-label={`Restaurer la version du ${formatDate(version.publishedAt)}`}
                    onClick={() => (dirty || hasDraft ? setPending(version) : void restore(version))}
                  >
                    Restaurer
                  </button>
                </li>
              ))}
            </ul>
          )}
          <div className="versions-actions">
            <button type="button" disabled={busy} onClick={onClose}>
              Fermer
            </button>
          </div>
        </>
      )}
    </dialog>
  );
}
