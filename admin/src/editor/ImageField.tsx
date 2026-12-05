import { useState, type ChangeEvent } from 'react';
import { ApiError, apiUpload } from '../api';

const MAX_SIDE = 1920;
const MAX_SOURCE_BYTES = 25 * 1024 * 1024;

/**
 * Redimensionne et réencode dans le navigateur : fichier léger, et métadonnées
 * de l'original (position GPS, appareil) supprimées.
 */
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
    if (err.status === 415) return 'Format refusé.';
    if (err.status === 507) return 'Bibliothèque d’images pleine.';
    return 'Échec de l’envoi. Réessayez.';
  }
  return 'Image illisible ou envoi impossible.';
}

type Props = { label: string; value: string; onChange: (value: string) => void };

export default function ImageField({ label, value, onChange }: Props) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function onFile(e: ChangeEvent<HTMLInputElement>) {
    const input = e.currentTarget;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    setError('');
    if (file.size > MAX_SOURCE_BYTES) {
      setError('Fichier de plus de 25 Mo.');
      return;
    }
    setBusy(true);
    try {
      const { url } = await apiUpload<{ url: string }>('/media', await prepare(file));
      onChange(url);
    } catch (err) {
      setError(describe(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="image-field">
      <span className="image-field-label">{label}</span>
      {value && <img src={value} alt="" />}
      <label className="image-field-button">
        {busy ? 'Envoi…' : 'Téléverser une image'}
        <input type="file" accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={onFile} />
      </label>
      <input
        type="text"
        aria-label={`${label} : adresse`}
        placeholder="https://… ou /…"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
