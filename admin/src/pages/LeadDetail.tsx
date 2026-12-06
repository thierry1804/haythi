import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { ArrowLeft, Download, EyeOff, Send, Trash2 } from 'lucide-react';
import { ApiError, apiDelete, apiDownload, apiGet, apiPatch, apiPost } from '../api';
import { defaultReplySubject, EVENT_LABELS, formatDate, protocolLabel, STATUSES, statusLabel, statusTone } from '../labels';
import type { Lead, LeadEvent, LeadStatus } from '../labels';
import { navigate } from '../router';

const ERRORS: Record<string, string> = {
  anonymized: 'Ce lead est anonymisé : impossible de répondre',
  upstream_throw: "L'envoi de l'e-mail a échoué",
  upstream_rejected: "L'envoi de l'e-mail a été refusé",
  server_config: "L'envoi d'e-mails n'est pas configuré",
  invalid_payload: 'Objet et message obligatoires',
  not_found: 'Lead introuvable',
};

function describe(err: unknown): string {
  if (err instanceof ApiError) return ERRORS[err.message] ?? 'Action impossible';
  return 'Erreur réseau';
}

function eventDetail(e: LeadEvent): string {
  const p = e.payload;
  if (!p) return '';
  if (e.type === 'status') return `${statusLabel(String(p.from))} → ${statusLabel(String(p.to))}`;
  if (e.type === 'reply') {
    if (p.redacted) return 'Contenu effacé';
    return `${String(p.subject ?? '')} (${String(p.by ?? '')})`;
  }
  return '';
}

export default function LeadDetail({
  id,
  onUnauthorized,
}: {
  id: string;
  onUnauthorized: () => void;
}) {
  const [lead, setLead] = useState<Lead | null>(null);
  const [events, setEvents] = useState<LeadEvent[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [subject, setSubject] = useState('');
  const [text, setText] = useState('');

  const handleError = useCallback(
    (err: unknown) => {
      if (err instanceof ApiError && err.status === 401) onUnauthorized();
      else setActionError(describe(err));
    },
    [onUnauthorized],
  );

  const load = useCallback(async () => {
    try {
      const r = await apiGet<{ lead: Lead; events: LeadEvent[] }>(`/leads/${encodeURIComponent(id)}`);
      setLead(r.lead);
      setEvents(r.events);
      setSubject((s) => s || defaultReplySubject(r.lead.subject));
      setLoadError(null);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) onUnauthorized();
      else setLoadError(describe(err));
    }
  }, [id, onUnauthorized]);

  useEffect(() => {
    setLead(null);
    setNotice(null);
    setActionError(null);
    setSubject('');
    setText('');
    void load();
  }, [load]);

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setActionError(null);
    setNotice(null);
    try {
      await action();
    } catch (err) {
      handleError(err);
    } finally {
      setBusy(false);
    }
  }

  const changeStatus = (status: LeadStatus) =>
    run(async () => {
      await apiPatch(`/leads/${encodeURIComponent(id)}`, { status });
      await load();
      setNotice('Statut mis à jour');
    });

  const sendReply = (e: FormEvent) => {
    e.preventDefault();
    return run(async () => {
      if (!window.confirm(`Envoyer cette réponse à ${lead?.email} ?`)) return;
      await apiPost(`/leads/${encodeURIComponent(id)}/reply`, { subject, text });
      setText('');
      await load();
      setNotice('Réponse envoyée');
    });
  };

  const exportLead = () =>
    run(async () => {
      await apiDownload(`/leads/${encodeURIComponent(id)}/export`, `lead-${id}.json`);
    });

  const anonymize = () =>
    run(async () => {
      if (
        !window.confirm(
          'Anonymiser ce lead ? Nom, e-mail, société et message seront effacés définitivement.',
        )
      ) {
        return;
      }
      await apiPost(`/leads/${encodeURIComponent(id)}/anonymize`);
      await load();
      setNotice('Lead anonymisé');
    });

  const remove = () =>
    run(async () => {
      if (!window.confirm('Supprimer définitivement ce lead et son historique ?')) return;
      await apiDelete(`/leads/${encodeURIComponent(id)}`);
      navigate('/leads');
    });

  if (loadError) {
    return (
      <div className="page">
        <div className="empty" role="alert">
          <h3>{loadError}</h3>
          <a className="btn secondary" href="#/leads">
            <ArrowLeft size={16} aria-hidden="true" />
            Retour aux messages
          </a>
        </div>
      </div>
    );
  }
  if (!lead) {
    return (
      <div className="page" role="status" aria-label="Chargement du message">
        <div className="skeleton" style={{ height: 48, width: 320, marginBottom: 24 }} />
        <div className="lead-grid">
          <div className="panel">
            <div className="skeleton line" />
            <div className="skeleton line" />
            <div className="skeleton" style={{ height: 120, marginTop: 12 }} />
          </div>
          <div className="panel">
            <div className="skeleton line" />
            <div className="skeleton" style={{ height: 160, marginTop: 12 }} />
          </div>
        </div>
      </div>
    );
  }

  const anonymized = !lead.email;
  const displayName = anonymized ? 'Lead anonymisé' : lead.name;

  return (
    <div className="page">
      <div className="page-head">
        <div className="lead-head">
          <a className="btn ghost icon" href="#/leads" aria-label="Retour aux messages" title="Retour aux messages">
            <ArrowLeft size={18} aria-hidden="true" />
          </a>
          <span className="avatar" aria-hidden="true">
            {anonymized ? '?' : displayName.charAt(0).toUpperCase()}
          </span>
          <div>
            <h1>{displayName}</h1>
            <p className="page-sub">
              {[lead.company, lead.email].filter(Boolean).join(' · ') || 'Données effacées'}
              {' · '}
              {formatDate(lead.created_at)}
            </p>
          </div>
        </div>
        <div className="page-actions">
          <span className={`badge dot ${statusTone(lead.status)}`}>{statusLabel(lead.status)}</span>
          <label className="inline-field">
            <span>Statut</span>
            <select value={lead.status} disabled={busy} onChange={(e) => void changeStatus(e.target.value as LeadStatus)}>
              {STATUSES.map((s) => (
                <option key={s} value={s}>
                  {statusLabel(s)}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>

      {lead.status === 'new' && !anonymized && (
        <div className="banner warn" role="note">
          <span>Message nouveau : répondez ci-dessous ou passez le statut à « En cours ».</span>
        </div>
      )}

      {lead.status === 'closed' && (
        <div className="banner" role="status">
          <span>Rétention terminée. Ce lead peut être supprimé.</span>
          <button type="button" className="btn danger" onClick={() => void remove()} disabled={busy}>
            <Trash2 size={16} aria-hidden="true" />
            Supprimer
          </button>
        </div>
      )}

      {actionError && (
        <div className="banner" role="alert">
          <span>{actionError}</span>
        </div>
      )}
      {notice && (
        <div className="banner ok" role="status">
          <span>{notice}</span>
        </div>
      )}

      <div className="lead-grid">
        <div>
          <section className="panel">
            <h2>Demande</h2>
            <dl className="details" style={{ marginBottom: 14 }}>
              <dt>Sujet</dt>
              <dd>{protocolLabel(lead.subject)}</dd>
              <dt>Langue</dt>
              <dd>{lead.lang}</dd>
              <dt>E-mail</dt>
              <dd>{lead.email ? <a href={`mailto:${lead.email}`}>{lead.email}</a> : '—'}</dd>
              <dt>Société</dt>
              <dd>{lead.company || '—'}</dd>
            </dl>
            <h3>Message</h3>
            <p className="message-box">{lead.message || '—'}</p>
          </section>

          <section className="panel panel-space">
            <h2>Répondre</h2>
            {anonymized ? (
              <p className="muted">Réponse impossible : lead anonymisé.</p>
            ) : (
              <form className="reply" onSubmit={(e) => void sendReply(e)}>
                <label className="field">
                  <span>Objet</span>
                  <input type="text" value={subject} maxLength={300} onChange={(e) => setSubject(e.target.value)} required />
                </label>
                <label className="field">
                  <span>Message</span>
                  <textarea rows={8} value={text} maxLength={10000} onChange={(e) => setText(e.target.value)} required />
                  <small className="field-hint">Envoyé à {lead.email}</small>
                </label>
                <button type="submit" className="btn" disabled={busy || !subject.trim() || !text.trim()}>
                  <Send size={16} aria-hidden="true" />
                  Envoyer
                </button>
              </form>
            )}
          </section>
        </div>

        <div>
          <section className="panel">
            <h2>Historique</h2>
            {events.length === 0 ? (
              <p className="muted">Aucun événement</p>
            ) : (
              <ol className="timeline">
                {events.map((e) => (
                  <li key={e.id}>
                    <strong>{EVENT_LABELS[e.type] ?? e.type}</strong>
                    {eventDetail(e) && <div className="muted">{eventDetail(e)}</div>}
                    <time dateTime={e.created_at}>{formatDate(e.created_at)}</time>
                  </li>
                ))}
              </ol>
            )}
          </section>

          <section className="panel panel-space">
            <h2>Données personnelles</h2>
            <p className="muted" style={{ marginTop: 0 }}>
              Exportez, anonymisez ou supprimez ce lead (RGPD).
            </p>
            <div className="actions">
              <button type="button" className="btn secondary" onClick={() => void exportLead()} disabled={busy}>
                <Download size={16} aria-hidden="true" />
                Exporter
              </button>
              <button type="button" className="btn secondary" onClick={() => void anonymize()} disabled={busy || anonymized}>
                <EyeOff size={16} aria-hidden="true" />
                Anonymiser
              </button>
              <button type="button" className="btn danger" onClick={() => void remove()} disabled={busy}>
                <Trash2 size={16} aria-hidden="true" />
                Supprimer
              </button>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
