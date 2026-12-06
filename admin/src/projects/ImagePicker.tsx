import { ImageOff, Trash2, Upload } from 'lucide-react';
import { useEffect, useId, useState, type ChangeEvent } from 'react';
import { ApiError, apiUpload } from '../api';
import { PLACEHOLDER_IMAGE } from './model';

const MAX_SIDE = 1920;
const MAX_SOURCE_BYTES = 25 * 1024 * 1024;

/** Redimensionne et réencode dans le navigateur (métadonnées de l'original supprimées). */
async function prepare(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('encode'))), 'image/webp', 0.85);
  });
}

function describe(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.status === 401) return 'Session expirée : reconnectez-vous dans un autre onglet.';
    if (err.status === 413) return 'Image trop lourde.';
    if (err.status === 415) return 'Format refusé (JPEG, PNG ou WebP).';
    if (err.status === 507) return 'Bibliothèque d’images pleine.';
    return 'Échec de l’envoi. Réessayez.';
  }
  return 'Image illisible ou envoi impossible.';
}

type Props = { value: string; onChange: (value: string) => void; error?: string };

export default function ImagePicker({ value, onChange, error }: Props) {
  const id = useId();
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const [broken, setBroken] = useState(false);
  useEffect(() => setBroken(false), [value]);

  async function onFile(e: ChangeEvent<HTMLInputElement>) {
    const input = e.currentTarget;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    setNote('');
    if (file.size > MAX_SOURCE_BYTES) return setNote('Fichier de plus de 25 Mo.');
    setBusy(true);
    try {
      const { url } = await apiUpload<{ url: string }>('/media', await prepare(file));
      onChange(url);
    } catch (err) {
      setNote(describe(err));
    } finally {
      setBusy(false);
    }
  }

  const isPlaceholder = value === PLACEHOLDER_IMAGE;
  return (
    <div className="projects-image">
      <div className="projects-image-preview">
        {value && !broken ? (
          <img src={value} alt="" onError={() => setBroken(true)} />
        ) : (
          <span className="projects-image-empty">
            <ImageOff size={22} aria-hidden="true" />
            {value === PLACEHOLDER_IMAGE ? 'Image provisoire' : broken ? 'Aperçu indisponible' : 'Aucune image'}
          </span>
        )}
      </div>
      <div className="projects-image-side">
        <div className="projects-row">
          <label className="btn secondary projects-file">
            <Upload size={14} aria-hidden="true" /> {busy ? 'Envoi…' : 'Téléverser'}
            <input type="file" accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={onFile} />
          </label>
          <button type="button" className="btn secondary" disabled={isPlaceholder} onClick={() => onChange(PLACEHOLDER_IMAGE)}>
            <Trash2 size={14} aria-hidden="true" /> Retirer
          </button>
        </div>
        <label htmlFor={id} className="projects-sub">
          Adresse de l’image
        </label>
        <input
          id={id}
          type="text"
          placeholder="https://… ou /…"
          value={value}
          aria-invalid={error ? true : undefined}
          onChange={(e) => onChange(e.target.value)}
        />
        {isPlaceholder && <p className="projects-hint">Image provisoire (logo du site) : le site exige une image.</p>}
        {(error || note) && (
          <p className="projects-error" role="alert">
            {error || note}
          </p>
        )}
      </div>
    </div>
  );
}
