import { DatabaseBackup, KeyRound, Play, RotateCcw } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError, apiGet, apiPost } from '../api';
import { absoluteDate, formatBytes, relativeDate } from './format';
import type { BackupStatus } from './types';

const DOC_URL = 'https://github.com/thierry1804/haythi/blob/master/docs/sauvegarde-restauration.md';
const POLL_MS = 4000;
const TRACK_MAX_MS = 6 * 60 * 1000;

type Available = Extract<BackupStatus, { available: true }>;
type Notice = { kind: 'ok' | 'warn' | 'error'; text: string };

function errorText(err: unknown): string {
  if (err instanceof ApiError) {
    const body = err.body as { retryAfter?: number } | null;
    if (err.status === 429) {
      const min = Math.max(1, Math.ceil((body?.retryAfter ?? 600) / 60));
      return `Une sauvegarde vient d'être demandée. Réessayez dans ${min} minute${min > 1 ? 's' : ''}.`;
    }
    if (err.status === 409) return 'Une sauvegarde est déjà en attente ou en cours.';
    if (err.status === 503) return 'Les sauvegardes ne sont pas disponibles dans cet environnement.';
  }
  return 'La demande a échoué. Réessayez.';
}

export default function BackupsTab({ onUnauthorized }: { onUnauthorized: () => void }) {
  const [status, setStatus] = useState<BackupStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [tracking, setTracking] = useState<{ since: number } | null>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);

  const load = useCallback(async (): Promise<BackupStatus | null> => {
    try {
      const s = await apiGet<BackupStatus>('/backups');
      setStatus(s);
      setError(null);
      return s;
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) onUnauthorized();
      else setError("Impossible de lire l'état des sauvegardes.");
      return null;
    }
  }, [onUnauthorized]);

  useEffect(() => {
    void load();
  }, [load]);

  // Suivi d'une sauvegarde demandée : lecture régulière jusqu'à son résultat.
  useEffect(() => {
    if (!tracking) return;
    const timer = window.setInterval(async () => {
      const s = await load();
      if (!s || !s.available) return;
      const done = !s.pending && !s.running && s.lastRun?.at && Date.parse(s.lastRun.at) >= tracking.since - 2000;
      if (done) {
        setTracking(null);
        setNotice(
          s.lastRun?.ok
            ? { kind: s.lastRun.warnings ? 'warn' : 'ok', text: 'Sauvegarde terminée.' + (s.lastRun.warnings ? ` ${s.lastRun.warnings} avertissement(s) : voir les journaux du serveur.` : '') }
            : { kind: 'error', text: `La sauvegarde a échoué${s.lastRun?.message ? ` : ${s.lastRun.message}` : '.'}` },
        );
      } else if (Date.now() - tracking.since > TRACK_MAX_MS) {
        setTracking(null);
        setNotice({
          kind: 'warn',
          text: s.pending
            ? "La demande n'a pas été prise en compte par le serveur (unité haythi-backup-trigger.path). Voir la documentation."
            : "Le résultat n'est pas encore connu. Actualisez la page dans quelques minutes.",
        });
      }
    }, POLL_MS);
    return () => window.clearInterval(timer);
  }, [tracking, load]);

  useEffect(() => {
    if (!confirm) return;
    cancelRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && !submitting && setConfirm(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [confirm, submitting]);

  const run = async () => {
    setSubmitting(true);
    setNotice(null);
    try {
      const r = await apiPost<{ requestedAt: string }>('/backups/run');
      setConfirm(false);
      setTracking({ since: Date.parse(r.requestedAt) || Date.now() });
      setNotice({ kind: 'ok', text: 'Sauvegarde demandée. Elle démarre dans quelques secondes.' });
      void load();
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onUnauthorized();
        return;
      }
      setConfirm(false);
      setNotice({ kind: 'error', text: errorText(err) });
    } finally {
      setSubmitting(false);
    }
  };

  if (error && !status) {
    return (
      <p className="error" role="alert">
        {error}
      </p>
    );
  }

  if (!status) {
    return (
      <div className="panel" aria-busy="true" aria-label="Chargement des sauvegardes">
        <div className="skeleton line" style={{ width: '40%', height: 22 }} />
        <div className="skeleton line" style={{ width: '70%', height: 16, marginTop: 14 }} />
        <div className="skeleton line" style={{ width: '55%', height: 16, marginTop: 10 }} />
      </div>
    );
  }

  if (!status.available) {
    return (
      <div className="empty">
        <DatabaseBackup size={28} aria-hidden="true" />
        <h3>Non disponible dans cet environnement</h3>
        <p>
          L'état des sauvegardes n'est lu que sur le serveur de production, où la sauvegarde quotidienne est installée.
        </p>
      </div>
    );
  }

  return <Loaded s={status} notice={notice} tracking={Boolean(tracking)} error={error} onAsk={() => setConfirm(true)} confirm={confirm} submitting={submitting} onCancel={() => setConfirm(false)} onConfirm={run} cancelRef={cancelRef} />;
}

function Loaded({
  s,
  notice,
  tracking,
  error,
  onAsk,
  confirm,
  submitting,
  onCancel,
  onConfirm,
  cancelRef,
}: {
  s: Available;
  notice: Notice | null;
  tracking: boolean;
  error: string | null;
  onAsk: () => void;
  confirm: boolean;
  submitting: boolean;
  onCancel: () => void;
  onConfirm: () => void;
  cancelRef: React.RefObject<HTMLButtonElement>;
}) {
  const failed = s.lastRun ? !s.lastRun.ok : false;
  const alert = s.stale || failed;
  const busy = tracking || Boolean(s.pending) || Boolean(s.running) || submitting;
  const headline = !s.last
    ? 'Aucune sauvegarde trouvée'
    : s.stale
      ? `Dernière sauvegarde ${relativeDate(s.last.at)} : plus de 36 h`
      : failed
        ? 'La dernière exécution a échoué'
        : 'Sauvegardes à jour';

  return (
    <div className="journal-backups">
      {notice && (
        <div className={`banner ${notice.kind === 'ok' ? 'ok' : notice.kind === 'warn' ? 'warn' : ''}`.trim()} role="status">
          {notice.text}
        </div>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}

      <div className="panel">
        <div className="panel-head">
          <h2>État des sauvegardes</h2>
          <button type="button" className="btn" onClick={onAsk} disabled={busy || !s.canTrigger}>
            <Play size={16} aria-hidden="true" /> {busy ? 'Sauvegarde en cours…' : 'Lancer une sauvegarde'}
          </button>
        </div>

        <p className="journal-status">
          <span className={`badge dot ${alert ? 'danger' : 'ok'}`} role="status">
            {alert ? 'Alerte' : 'OK'}
          </span>{' '}
          <strong>{headline}</strong>
        </p>
        {s.running && <p className="muted">Une sauvegarde est en cours depuis {relativeDate(s.running.startedAt)}.</p>}
        {s.pending && !s.running && (
          <p className={s.pending.stuck ? 'error' : 'muted'}>
            {s.pending.stuck
              ? "Une demande attend depuis plus de 3 minutes : l'unité haythi-backup-trigger.path n'est peut-être pas active."
              : 'Une demande de sauvegarde est en attente de prise en charge.'}
          </p>
        )}
        {failed && s.lastRun?.message && (
          <p className="error">
            Dernière exécution ({absoluteDate(s.lastRun.at)}) : {s.lastRun.message}
          </p>
        )}

        <dl className="details journal-details">
          <dt>Dernière archive</dt>
          <dd>
            {s.last ? (
              <>
                {relativeDate(s.last.at)} <span className="muted">({absoluteDate(s.last.at)})</span>
                <br />
                <code>{s.last.name}</code>, {formatBytes(s.last.size)}
              </>
            ) : (
              '—'
            )}
          </dd>
          <dt>Archives conservées</dt>
          <dd>{s.count}</dd>
          <dt>Chiffrement</dt>
          <dd>
            {s.encrypted === null ? (
              '—'
            ) : s.encrypted ? (
              <span className="badge ok">Chiffrée</span>
            ) : (
              <span className="badge warn">Non chiffrée</span>
            )}
          </dd>
          <dt>Conservation</dt>
          <dd>{s.retentionDays ? `${s.retentionDays} jours` : '—'}</dd>
          <dt>Dernière exécution</dt>
          <dd>
            {s.lastRun ? (
              <>
                <span className={`badge ${s.lastRun.ok ? 'ok' : 'danger'}`}>{s.lastRun.ok ? 'Réussie' : 'Échec'}</span>{' '}
                <span className="muted">{absoluteDate(s.lastRun.at)}</span>
                {s.lastRun.ok && s.lastRun.warnings > 0 && <span className="muted"> ({s.lastRun.warnings} avertissement(s))</span>}
              </>
            ) : (
              '—'
            )}
          </dd>
        </dl>
      </div>

      <div className="panel panel-space">
        <div className="panel-head">
          <h2>Archives</h2>
        </div>
        {s.archives.length === 0 ? (
          <p className="muted">Aucune archive.</p>
        ) : (
          <div className="table-wrap">
            <table className="table cards">
              <thead>
                <tr>
                  <th>Archive</th>
                  <th>Date</th>
                  <th className="num">Taille</th>
                  <th>Chiffrement</th>
                </tr>
              </thead>
              <tbody>
                {s.archives.map((a) => (
                  <tr key={a.name}>
                    <td data-label="Archive">
                      <code>{a.name}</code>
                    </td>
                    <td data-label="Date" className="nowrap">
                      {relativeDate(a.at)} <span className="muted">({absoluteDate(a.at)})</span>
                    </td>
                    <td data-label="Taille" className="num nowrap">
                      {formatBytes(a.size)}
                    </td>
                    <td data-label="Chiffrement">
                      <span className={`badge ${a.encrypted ? 'ok' : 'warn'}`}>{a.encrypted ? 'Oui' : 'Non'}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="muted journal-note">
          Les archives ne se téléchargent pas depuis le back-office : elles contiennent des données personnelles. Elles se
          récupèrent sur le serveur, en ligne de commande.
        </p>
      </div>

      <div className="grid-cards panel-space journal-reminders">
        <div className="panel">
          <h2>
            <RotateCcw size={16} aria-hidden="true" /> Restauration
          </h2>
          <p>
            La restauration se fait en ligne de commande, dans un dossier neuf, puis on remplace les données de l'API. Elle ne
            s'effectue jamais depuis cette page.
          </p>
          <a className="btn secondary" href={DOC_URL} target="_blank" rel="noopener noreferrer">
            Lire la procédure (docs/sauvegarde-restauration.md)
          </a>
        </div>
        <div className="panel">
          <h2>
            <KeyRound size={16} aria-hidden="true" /> Clé privée
          </h2>
          <p>
            Les archives chiffrées ne se déchiffrent qu'avec la clé privée et sa phrase secrète, qui ne sont jamais sur le
            serveur. Conservez-les hors du dépôt, dans au moins deux endroits sûrs : sans elles, les sauvegardes sont
            inutilisables.
          </p>
        </div>
      </div>

      {confirm && (
        <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && !submitting && onCancel()}>
          <div className="modal" role="dialog" aria-modal="true" aria-labelledby="journal-confirm-title">
            <div className="modal-head">
              <h2 id="journal-confirm-title">Lancer une sauvegarde maintenant ?</h2>
            </div>
            <div className="modal-body">
              <p>
                Une archive supplémentaire sera créée, vérifiée et {s.encrypted === false ? 'conservée en clair' : 'chiffrée'}. Cela prend
                quelques secondes à quelques minutes. Une seule demande est possible toutes les 10 minutes.
              </p>
            </div>
            <div className="modal-foot">
              <button type="button" className="btn secondary" ref={cancelRef} onClick={onCancel} disabled={submitting}>
                Annuler
              </button>
              <button type="button" className="btn" onClick={onConfirm} disabled={submitting}>
                {submitting ? 'Envoi…' : 'Lancer la sauvegarde'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
