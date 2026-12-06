/** Formats d'affichage du journal : dates relatives et absolues, tailles, libellés d'actions. */

export function absoluteDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('fr-FR', { dateStyle: 'medium', timeStyle: 'medium' });
}

const rtf = new Intl.RelativeTimeFormat('fr', { numeric: 'auto' });

export function relativeDate(iso: string | null | undefined, now = Date.now()): string {
  if (!iso) return '—';
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return iso;
  const seconds = Math.round((t - now) / 1000);
  const abs = Math.abs(seconds);
  if (abs < 45) return "à l'instant";
  if (abs < 3600) return rtf.format(Math.round(seconds / 60), 'minute');
  if (abs < 86_400) return rtf.format(Math.round(seconds / 3600), 'hour');
  if (abs < 86_400 * 30) return rtf.format(Math.round(seconds / 86_400), 'day');
  return rtf.format(Math.round(seconds / (86_400 * 30)), 'month');
}

export function formatBytes(size: number): string {
  if (!Number.isFinite(size) || size < 0) return '—';
  if (size < 1024) return `${size} o`;
  const units = ['Ko', 'Mo', 'Go'];
  let value = size / 1024;
  let i = 0;
  while (value >= 1024 && i < units.length - 1) {
    value /= 1024;
    i += 1;
  }
  return `${value.toLocaleString('fr-FR', { maximumFractionDigits: 1 })} ${units[i]}`;
}

export type BadgeKind = '' | 'ok' | 'warn' | 'danger' | 'accent';

export const ACTIONS: Record<string, { label: string; kind: BadgeKind }> = {
  login: { label: 'Connexion', kind: 'ok' },
  login_failed: { label: 'Échec de connexion', kind: 'danger' },
  logout: { label: 'Déconnexion', kind: '' },
  draft_save: { label: 'Brouillon enregistré', kind: '' },
  publish: { label: 'Publication', kind: 'accent' },
  version_restore: { label: 'Version restaurée', kind: 'warn' },
  lead_status: { label: 'Statut de message', kind: '' },
  lead_reply: { label: 'Réponse à un message', kind: '' },
  lead_export: { label: 'Export de message', kind: 'warn' },
  lead_anonymize: { label: 'Anonymisation', kind: 'warn' },
  lead_delete: { label: 'Suppression de message', kind: 'danger' },
  media_upload: { label: 'Image téléversée', kind: '' },
  translate_key_set: { label: 'Clé de traduction', kind: 'warn' },
  translate_key_delete: { label: 'Clé de traduction retirée', kind: 'warn' },
  translate_run: { label: 'Traduction automatique', kind: '' },
  backup_run: { label: 'Sauvegarde manuelle', kind: 'accent' },
  journal_export: { label: 'Export du journal', kind: 'warn' },
};

export function actionInfo(action: string): { label: string; kind: BadgeKind } {
  return ACTIONS[action] ?? { label: action, kind: '' };
}
