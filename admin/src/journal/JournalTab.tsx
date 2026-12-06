import { Download, RefreshCw, Search } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError, apiDownload, apiGet } from '../api';
import { absoluteDate, ACTIONS, actionInfo, relativeDate } from './format';
import type { AuditEntry, AuditPage } from './types';

const PAGE_SIZE = 50;

function query(params: Record<string, string>): string {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v) sp.set(k, v);
  const s = sp.toString();
  return s ? `?${s}` : '';
}

export default function JournalTab({ onUnauthorized }: { onUnauthorized: () => void }) {
  const [action, setAction] = useState('');
  const [search, setSearch] = useState('');
  const [q, setQ] = useState('');
  const [entries, setEntries] = useState<AuditEntry[] | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [actions, setActions] = useState<string[]>(Object.keys(ACTIONS));
  const [retention, setRetention] = useState(180);
  const [error, setError] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [reload, setReload] = useState(0);
  const seq = useRef(0);

  // Recherche différée : pas une requête par frappe.
  useEffect(() => {
    const t = window.setTimeout(() => setQ(search.trim()), 300);
    return () => window.clearTimeout(t);
  }, [search]);

  const fail = useCallback(
    (err: unknown, fallback: string) => {
      if (err instanceof ApiError && err.status === 401) onUnauthorized();
      else setError(err instanceof ApiError && err.status === 429 ? 'Trop de requêtes, réessayez dans un instant.' : fallback);
    },
    [onUnauthorized],
  );

  useEffect(() => {
    const mine = ++seq.current;
    setEntries(null);
    setError(null);
    apiGet<AuditPage>(`/journal${query({ limit: String(PAGE_SIZE), action, q })}`)
      .then((r) => {
        if (mine !== seq.current) return;
        setEntries(r.entries);
        setCursor(r.nextCursor);
        setRetention(r.retentionDays);
        if (r.actions) setActions([...new Set([...Object.keys(ACTIONS), ...r.actions])]);
      })
      .catch((err) => mine === seq.current && fail(err, 'Impossible de charger le journal.'));
  }, [action, q, reload, fail]);

  const more = async () => {
    if (!cursor || loadingMore) return;
    const mine = seq.current;
    setLoadingMore(true);
    try {
      const r = await apiGet<AuditPage>(`/journal${query({ limit: String(PAGE_SIZE), action, q, cursor })}`);
      if (mine !== seq.current) return;
      setEntries((prev) => [...(prev ?? []), ...r.entries]);
      setCursor(r.nextCursor);
    } catch (err) {
      fail(err, 'Impossible de charger la suite du journal.');
    } finally {
      setLoadingMore(false);
    }
  };

  const exportCsv = async () => {
    setExporting(true);
    try {
      await apiDownload(`/journal/export.csv${query({ action, q })}`, 'journal-haythi.csv');
    } catch (err) {
      fail(err, "L'export a échoué.");
    } finally {
      setExporting(false);
    }
  };

  const filtered = Boolean(action || q);

  return (
    <section aria-labelledby="journal-title">
      <h2 id="journal-title" className="sr-only">
        Journal d'activité
      </h2>
      <div className="toolbar">
        <label className="search">
          <Search size={16} aria-hidden="true" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Rechercher (compte, détail, adresse IP)"
            aria-label="Rechercher dans le journal"
            maxLength={100}
          />
        </label>
        <select value={action} onChange={(e) => setAction(e.target.value)} aria-label="Filtrer par type d'action">
          <option value="">Toutes les actions</option>
          {actions.map((a) => (
            <option key={a} value={a}>
              {actionInfo(a).label}
            </option>
          ))}
        </select>
        <span className="spacer" />
        <button type="button" className="btn secondary" onClick={() => setReload((n) => n + 1)} disabled={entries === null}>
          <RefreshCw size={16} aria-hidden="true" /> Actualiser
        </button>
        <button type="button" className="btn secondary" onClick={exportCsv} disabled={exporting || entries?.length === 0}>
          <Download size={16} aria-hidden="true" /> {exporting ? 'Export…' : 'Exporter en CSV'}
        </button>
      </div>

      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}

      {entries === null && !error && (
        <div className="table-wrap journal-skeleton" aria-busy="true" aria-label="Chargement du journal">
          {Array.from({ length: 8 }, (_, i) => (
            <div key={i} className="skeleton line" style={{ height: 18, margin: '14px' }} />
          ))}
        </div>
      )}

      {entries?.length === 0 && (
        <div className="empty">
          <h3>{filtered ? 'Aucune entrée ne correspond' : 'Le journal est vide'}</h3>
          <p>
            {filtered
              ? 'Modifiez la recherche ou le filtre.'
              : "Les connexions, publications et actions sensibles apparaîtront ici."}
          </p>
        </div>
      )}

      {entries && entries.length > 0 && (
        <div className="table-wrap">
          <table className="table cards">
            <thead>
              <tr>
                <th>Date</th>
                <th>Action</th>
                <th>Compte</th>
                <th>Détail</th>
                <th>Adresse IP</th>
              </tr>
            </thead>
            <tbody>
              {entries.map((e) => {
                const info = actionInfo(e.action);
                return (
                  <tr key={e.id}>
                    <td data-label="Date" className="nowrap">
                      <time dateTime={e.createdAt} title={absoluteDate(e.createdAt)}>
                        {relativeDate(e.createdAt)}
                      </time>
                      <span className="journal-abs">{absoluteDate(e.createdAt)}</span>
                    </td>
                    <td data-label="Action">
                      <span className={`badge ${info.kind}`.trim()}>{info.label}</span>
                    </td>
                    <td data-label="Compte" className="journal-actor">
                      {e.actor || <span className="muted">—</span>}
                    </td>
                    <td data-label="Détail" className="journal-detail">
                      {e.detail || <span className="muted">—</span>}
                    </td>
                    <td data-label="Adresse IP" className="nowrap muted">
                      {e.ip || '—'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <div className="journal-foot">
        <p className="muted">Les entrées sont conservées {retention} jours. Aucun mot de passe, code ni clé n'y figure.</p>
        {cursor && (
          <button type="button" className="btn secondary" onClick={more} disabled={loadingMore}>
            {loadingMore ? 'Chargement…' : 'Charger plus'}
          </button>
        )}
      </div>
    </section>
  );
}
