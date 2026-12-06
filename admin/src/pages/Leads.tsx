import { useEffect, useMemo, useState, type KeyboardEvent, type MouseEvent } from 'react';
import { ChevronRight, Inbox, RefreshCw, Search } from 'lucide-react';
import { ApiError, apiGet } from '../api';
import Pagination, { usePaged } from '../components/Pagination';
import { formatDate, protocolLabel, STATUSES, statusLabel, statusTone } from '../labels';
import type { LeadSummary } from '../labels';
import { navigate } from '../router';

function openLead(id: string) {
  navigate(`/leads/${encodeURIComponent(id)}`);
}

const norm = (s: string) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();

export default function Leads({ onUnauthorized }: { onUnauthorized: () => void }) {
  const [status, setStatus] = useState('');
  const [query, setQuery] = useState('');
  const [leads, setLeads] = useState<LeadSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let alive = true;
    setError(null);
    apiGet<{ leads: LeadSummary[] }>('/leads')
      .then((r) => alive && setLeads(r.leads))
      .catch((err) => {
        if (!alive) return;
        if (err instanceof ApiError && err.status === 401) onUnauthorized();
        else setError('Impossible de charger les messages');
      });
    return () => {
      alive = false;
    };
  }, [onUnauthorized, attempt]);

  const counts = useMemo(() => {
    const c: Record<string, number> = {};
    for (const l of leads ?? []) c[l.status] = (c[l.status] ?? 0) + 1;
    return c;
  }, [leads]);

  const shown = useMemo(() => {
    const q = norm(query.trim());
    return (leads ?? []).filter((l) => {
      if (status && l.status !== status) return false;
      if (!q) return true;
      return norm([l.name, l.company, l.email, protocolLabel(l.subject)].join(' ')).includes(q);
    });
  }, [leads, status, query]);

  const paged = usePaged(shown, 20, `${status}|${query}`);

  const onRowClick = (e: MouseEvent<HTMLTableRowElement>, id: string) => {
    const target = e.target as HTMLElement;
    if (target.closest('a, button, select, input, textarea, label')) return;
    openLead(id);
  };

  const onRowKey = (e: KeyboardEvent<HTMLTableRowElement>, id: string) => {
    if (e.target !== e.currentTarget) return;
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      openLead(id);
    }
  };

  const total = leads?.length ?? 0;

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Messages</h1>
          <p className="page-sub">
            {leads ? `${total} message${total > 1 ? 's' : ''} reçu${total > 1 ? 's' : ''} via le formulaire de contact.` : 'Demandes reçues via le formulaire de contact.'}
          </p>
        </div>
      </div>

      <div className="toolbar">
        <label className="search">
          <Search size={16} aria-hidden="true" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Rechercher un nom, une société, un e-mail…"
            aria-label="Rechercher dans les messages"
          />
        </label>
        <div className="filter-chips" role="group" aria-label="Filtrer par statut">
          <button type="button" className="chip" aria-pressed={status === ''} onClick={() => setStatus('')}>
            Tous <span className="count">{total}</span>
          </button>
          {STATUSES.map((s) => (
            <button key={s} type="button" className="chip" aria-pressed={status === s} onClick={() => setStatus(status === s ? '' : s)}>
              {statusLabel(s)} <span className="count">{counts[s] ?? 0}</span>
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div className="empty" role="alert">
          <h3>{error}</h3>
          <button type="button" className="btn secondary" onClick={() => setAttempt((n) => n + 1)}>
            <RefreshCw size={16} aria-hidden="true" />
            Réessayer
          </button>
        </div>
      )}

      {!error && leads === null && (
        <div className="table-wrap" role="status" aria-label="Chargement des messages">
          <div style={{ padding: 16 }}>
            {[0, 1, 2, 3, 4].map((i) => (
              <div key={i} className="skeleton" style={{ height: 40, marginBottom: 10 }} />
            ))}
          </div>
        </div>
      )}

      {leads && shown.length === 0 && (
        <div className="empty">
          <Inbox size={32} aria-hidden="true" />
          <h3>{total === 0 ? 'Aucun message pour le moment' : 'Aucun résultat'}</h3>
          <p>
            {total === 0
              ? 'Les demandes envoyées depuis le site apparaîtront ici.'
              : 'Essayez un autre terme de recherche ou retirez le filtre de statut.'}
          </p>
          {total > 0 && (
            <button
              type="button"
              className="btn secondary"
              onClick={() => {
                setQuery('');
                setStatus('');
              }}
            >
              Réinitialiser les filtres
            </button>
          )}
        </div>
      )}

      {leads && shown.length > 0 && (
        <>
        <div className="table-wrap">
          <table className="table clickable cards">
            <thead>
              <tr>
                <th>Contact</th>
                <th>Sujet</th>
                <th>Reçu le</th>
                <th>Statut</th>
                <th>
                  <span className="sr-only">Ouvrir</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {paged.slice.map((l) => (
                <tr
                  key={l.id}
                  tabIndex={0}
                  onClick={(e) => onRowClick(e, l.id)}
                  onKeyDown={(e) => onRowKey(e, l.id)}
                >
                  <td>
                    <div className="lead-name">
                      <a href={`#/leads/${encodeURIComponent(l.id)}`}>{l.name || <em className="muted">Anonymisé</em>}</a>
                    </div>
                    {(l.company || l.email) && <div className="muted">{[l.company, l.email].filter(Boolean).join(' · ')}</div>}
                  </td>
                  <td data-label="Sujet">{protocolLabel(l.subject)}</td>
                  <td className="nowrap" data-label="Reçu le">
                    {formatDate(l.created_at)}
                  </td>
                  <td data-label="Statut">
                    <span className={`badge dot ${statusTone(l.status)}`}>{statusLabel(l.status)}</span>
                  </td>
                  <td className="num chev">
                    <ChevronRight size={18} aria-hidden="true" style={{ color: 'var(--muted)', verticalAlign: 'middle' }} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
          <Pagination {...paged.props} />
        </>
      )}
    </div>
  );
}
