import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Eye, FolderKanban, Images, Inbox, Mail, PenLine, RefreshCw, TrendingUp } from 'lucide-react';
import { ApiError, apiGet } from '../api';
import Pagination, { usePaged } from '../components/Pagination';
import { formatDate, formatDay, protocolLabel, statusLabel, statusTone } from '../labels';
import type { LeadSummary } from '../labels';

interface VisitStats {
  days: { day: string; hits: number }[];
  topReferrers: { host: string; hits: number }[];
  directHits: number;
  topPaths: { path: string; hits: number }[];
  langs: { lang: string; hits: number }[];
  countries?: { code: string; hits: number }[];
  recent?: {
    id: number;
    created_at: string;
    ip: string;
    country: string;
    path: string;
    referrer_host: string;
    lang: string;
    user_agent: string;
  }[];
}

interface LeadsResponse {
  leads: LeadSummary[];
  total?: number;
}

const total = (s: VisitStats) => s.days.reduce((n, d) => n + d.hits, 0);
const nf = new Intl.NumberFormat('fr-FR');

function langLabel(lang: string) {
  if (lang === 'FR') return 'Français';
  if (lang === 'EN') return 'Anglais';
  return 'Non précisée';
}

function pathLabel(path: string) {
  return path === '/' ? '/ (accueil)' : path;
}

const regionNames = new Intl.DisplayNames(['fr'], { type: 'region' });

function countryLabel(code: string) {
  if (!code) return 'Inconnu';
  if (code === 'T1') return 'Tor';
  try {
    return regionNames.of(code) || code;
  } catch {
    return code;
  }
}

function browserLabel(ua: string) {
  if (!ua) return '—';
  if (ua.includes('Edg/')) return 'Edge';
  if (ua.includes('Firefox/')) return 'Firefox';
  if (ua.includes('Chrome/') && !ua.includes('Chromium')) return 'Chrome';
  if (ua.includes('Safari/') && !ua.includes('Chrome/')) return 'Safari';
  return ua.slice(0, 40);
}

/** Largeur disponible d'un élément, suivie au redimensionnement. */
function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    setWidth(el.clientWidth);
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, width] as const;
}

/** Courbe de visites en SVG (aucune dépendance). Survol : infobulle ; table équivalente pour les lecteurs d'écran. */
function VisitsChart({ days }: { days: { day: string; hits: number }[] }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const w = Math.max(width, 280);
  const h = w < 480 ? 180 : 240;
  const pad = { t: 14, r: 12, b: 26, l: 34 };
  const iw = w - pad.l - pad.r;
  const ih = h - pad.t - pad.b;

  const max = Math.max(1, ...days.map((d) => d.hits));
  const niceMax = max <= 4 ? 4 : Math.ceil(max / 4) * 4;
  const x = (i: number) => pad.l + (days.length <= 1 ? iw / 2 : (i / (days.length - 1)) * iw);
  const y = (v: number) => pad.t + ih - (v / niceMax) * ih;

  const pts = days.map((d, i) => [x(i), y(d.hits)] as const);
  const line = pts.map(([px, py], i) => `${i ? 'L' : 'M'}${px.toFixed(1)},${py.toFixed(1)}`).join(' ');
  const area = pts.length ? `${line} L${pts[pts.length - 1][0].toFixed(1)},${pad.t + ih} L${pts[0][0].toFixed(1)},${pad.t + ih} Z` : '';
  const ticks = [0, 1, 2, 3, 4].map((k) => (niceMax / 4) * k);
  const labelEvery = days.length > 14 ? Math.ceil(days.length / 7) : 1;

  function onMove(e: React.PointerEvent<SVGSVGElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - rect.left) / rect.width) * w;
    const idx = Math.round(((px - pad.l) / iw) * (days.length - 1));
    setHover(Math.min(days.length - 1, Math.max(0, idx)));
  }

  const sum = days.reduce((n, d) => n + d.hits, 0);
  const hov = hover !== null ? days[hover] : null;

  return (
    <div className="chart" ref={ref}>
      <svg
        width={w}
        height={h}
        viewBox={`0 0 ${w} ${h}`}
        role="img"
        aria-label={`Visites par jour sur ${days.length} jours, ${sum} au total`}
        onPointerMove={onMove}
        onPointerLeave={() => setHover(null)}
      >
        <defs>
          <linearGradient id="visits-fill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--chart-1)" stopOpacity="0.28" />
            <stop offset="100%" stopColor="var(--chart-1)" stopOpacity="0" />
          </linearGradient>
        </defs>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={pad.l} x2={w - pad.r} y1={y(t)} y2={y(t)} stroke="var(--chart-grid)" strokeDasharray={t === 0 ? undefined : '3 4'} />
            <text x={pad.l - 8} y={y(t) + 4} textAnchor="end">
              {Number.isInteger(t) ? t : t.toFixed(1)}
            </text>
          </g>
        ))}
        {days.map((d, i) =>
          i % labelEvery === 0 || i === days.length - 1 ? (
            <text key={d.day} x={x(i)} y={h - 6} textAnchor="middle">
              {formatDay(d.day)}
            </text>
          ) : null,
        )}
        {area && <path d={area} fill="url(#visits-fill)" />}
        {line && <path d={line} fill="none" stroke="var(--chart-1)" strokeWidth="2.25" strokeLinejoin="round" strokeLinecap="round" />}
        {days.length <= 14 &&
          pts.map(([px, py], i) => <circle key={days[i].day} cx={px} cy={py} r="3" fill="var(--surface)" stroke="var(--chart-1)" strokeWidth="2" />)}
        {hover !== null && (
          <g>
            <line x1={x(hover)} x2={x(hover)} y1={pad.t} y2={pad.t + ih} stroke="var(--muted)" strokeDasharray="3 3" />
            <circle cx={x(hover)} cy={y(days[hover].hits)} r="5" fill="var(--chart-1)" stroke="var(--surface)" strokeWidth="2" />
          </g>
        )}
      </svg>
      {hov && hover !== null && (
        <div className="chart-tip" style={{ left: Math.min(Math.max(x(hover), 60), w - 60), top: Math.max(y(hov.hits) - 12, 40) }}>
          {formatDay(hov.day)}
          <strong>{nf.format(hov.hits)}</strong>
        </div>
      )}
      <table className="sr-only">
        <caption>Visites par jour</caption>
        <thead>
          <tr>
            <th>Jour</th>
            <th>Visites</th>
          </tr>
        </thead>
        <tbody>
          {days.map((d) => (
            <tr key={d.day}>
              <td>{formatDay(d.day)}</td>
              <td>{d.hits}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function BarList({ rows }: { rows: { key: string; label: string; hits: number }[] }) {
  const peak = rows.reduce((n, r) => Math.max(n, r.hits), 0);
  return (
    <ul className="bar-list">
      {rows.map((r) => (
        <li key={r.key}>
          <span className="bar-label" title={r.label}>
            {r.label}
          </span>
          <span className="bar-value">{nf.format(r.hits)}</span>
          <span className="bar-track" aria-hidden="true">
            <span className="bar-fill" style={{ width: peak ? `${Math.max(2, (r.hits / peak) * 100)}%` : '0%' }} />
          </span>
        </li>
      ))}
    </ul>
  );
}

function BarPanel({ title, rows, empty, note }: { title: string; rows: { key: string; label: string; hits: number }[]; empty: string; note?: string }) {
  return (
    <section className="panel">
      <h2>{title}</h2>
      {rows.length === 0 ? <p className="muted">{empty}</p> : <BarList rows={rows} />}
      {note && <p className="muted" style={{ marginTop: 12, fontSize: 12 }}>{note}</p>}
    </section>
  );
}

function DashboardSkeleton() {
  return (
    <div className="page" role="status" aria-label="Chargement du tableau de bord">
      <div className="page-head">
        <div>
          <h1>Tableau de bord</h1>
          <p className="page-sub">Chargement…</p>
        </div>
      </div>
      <div className="kpi-grid">
        {[0, 1, 2, 3].map((i) => (
          <div className="kpi" key={i}>
            <div className="skeleton line" style={{ width: '50%' }} />
            <div className="skeleton" style={{ height: 30, width: '40%', marginTop: 6 }} />
          </div>
        ))}
      </div>
      <div className="panel" style={{ marginBottom: 16 }}>
        <div className="skeleton" style={{ height: 240 }} />
      </div>
      <div className="split even">
        <div className="panel">
          <div className="skeleton line" />
          <div className="skeleton line" />
          <div className="skeleton line" />
        </div>
        <div className="panel">
          <div className="skeleton line" />
          <div className="skeleton line" />
          <div className="skeleton line" />
        </div>
      </div>
    </div>
  );
}

export default function Dashboard({ onUnauthorized }: { onUnauthorized: () => void }) {
  const [stats7, setStats7] = useState<VisitStats | null>(null);
  const [stats30, setStats30] = useState<VisitStats | null>(null);
  const [leads, setLeads] = useState<LeadsResponse | null>(null);
  const [newLeads, setNewLeads] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [range, setRange] = useState<7 | 30>(7);
  const [attempt, setAttempt] = useState(0);

  const retry = useCallback(() => {
    setError(null);
    setAttempt((n) => n + 1);
  }, []);

  useEffect(() => {
    let alive = true;
    Promise.all([
      apiGet<VisitStats>('/stats/visits?days=7'),
      apiGet<VisitStats>('/stats/visits?days=30'),
      apiGet<LeadsResponse>('/leads?status=new'),
      apiGet<LeadsResponse>('/leads').catch((err) => {
        if (err instanceof ApiError && err.status === 401) throw err;
        return { leads: [] } as LeadsResponse;
      }),
    ])
      .then(([s7, s30, fresh, all]) => {
        if (!alive) return;
        setStats7(s7);
        setStats30(s30);
        setNewLeads(fresh.total ?? fresh.leads.length);
        setLeads(all);
      })
      .catch((err) => {
        if (!alive) return;
        if (err instanceof ApiError && err.status === 401) onUnauthorized();
        else setError('Impossible de charger les statistiques');
      });
    return () => {
      alive = false;
    };
  }, [onUnauthorized, attempt]);

  const sourceRows = useMemo(() => {
    if (!stats7) return [];
    const rows = stats7.topReferrers.map((r) => ({ key: r.host, label: r.host, hits: r.hits }));
    if ((stats7.directHits ?? 0) > 0) rows.unshift({ key: '__direct', label: 'Accès direct', hits: stats7.directHits });
    return rows;
  }, [stats7]);

  const pagedRecent = usePaged(stats7?.recent ?? [], 10);
  if (error) {
    return (
      <div className="page">
        <div className="page-head">
          <h1>Tableau de bord</h1>
        </div>
        <div className="empty" role="alert">
          <h3>{error}</h3>
          <p>Vérifiez votre connexion puis réessayez.</p>
          <button type="button" className="btn secondary" onClick={retry}>
            <RefreshCw size={16} aria-hidden="true" />
            Réessayer
          </button>
        </div>
      </div>
    );
  }
  if (!stats7 || !stats30 || newLeads === null) return <DashboardSkeleton />;

  const total7 = total(stats7);
  const total30 = total(stats30);
  const avg = stats7.days.length ? total7 / stats7.days.length : 0;
  const topPaths = stats7.topPaths ?? [];
  const langs = stats7.langs ?? [];
  const countries = stats7.countries ?? [];
  const recent = stats7.recent ?? [];
  const detailPending = countries.length === 0 && recent.length === 0 && total7 > 0;
  const allLeads = leads?.leads ?? [];
  const totalLeads = leads?.total ?? allLeads.length;
  const latest = allLeads.slice(0, 5);
  const series = range === 7 ? stats7 : stats30;
  const totalSeries = range === 7 ? total7 : total30;

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Tableau de bord</h1>
          <p className="page-sub">Audience du site et messages reçus.</p>
        </div>
      </div>

      <section className="kpi-grid" aria-label="Indicateurs clés">
        <div className="kpi">
          <div className="kpi-top">
            <span>Visites, 7 jours</span>
            <span className="kpi-icon" aria-hidden="true">
              <Eye size={16} />
            </span>
          </div>
          <span className="kpi-value">{nf.format(total7)}</span>
          <span className="kpi-note">{nf.format(Math.round(avg * 10) / 10)} par jour en moyenne</span>
        </div>
        <div className="kpi">
          <div className="kpi-top">
            <span>Visites, 30 jours</span>
            <span className="kpi-icon" aria-hidden="true">
              <TrendingUp size={16} />
            </span>
          </div>
          <span className="kpi-value">{nf.format(total30)}</span>
          <span className="kpi-note">{total30 > 0 ? `${Math.round((total7 / total30) * 100)} % sur la dernière semaine` : 'Aucune visite'}</span>
        </div>
        <a className="kpi" href="#/leads">
          <div className="kpi-top">
            <span>Messages reçus</span>
            <span className="kpi-icon" aria-hidden="true">
              <Mail size={16} />
            </span>
          </div>
          <span className="kpi-value">{nf.format(totalLeads)}</span>
          <span className="kpi-note">Voir tous les messages</span>
        </a>
        <a className="kpi" href="#/leads" style={newLeads > 0 ? { borderColor: 'var(--accent)' } : undefined}>
          <div className="kpi-top">
            <span>Nouveaux messages</span>
            <span className="kpi-icon" aria-hidden="true">
              <Inbox size={16} />
            </span>
          </div>
          <span className="kpi-value">{nf.format(newLeads)}</span>
          <span className="kpi-note">{newLeads > 0 ? 'À traiter' : 'Rien en attente'}</span>
        </a>
      </section>

      <section className="panel" aria-labelledby="chart-title">
        <div className="panel-head">
          <div>
            <h2 id="chart-title">Visites par jour</h2>
            <span className="muted" style={{ fontSize: 12 }}>
              {nf.format(totalSeries)} visite{totalSeries > 1 ? 's' : ''} sur {range} jours
            </span>
          </div>
          <div className="tabs" role="tablist" aria-label="Période">
            {([7, 30] as const).map((r) => (
              <button key={r} type="button" role="tab" aria-selected={range === r} onClick={() => setRange(r)}>
                {r} jours
              </button>
            ))}
          </div>
        </div>
        <VisitsChart days={series.days} />
      </section>

      <div className="split panel-space">
        <section className="panel">
          <div className="panel-head">
            <h2>Derniers messages</h2>
            <a href="#/leads">Tout voir</a>
          </div>
          {latest.length === 0 ? (
            <p className="muted">Aucun message pour le moment.</p>
          ) : (
            <ul className="msg-list">
              {latest.map((l) => (
                <li key={l.id}>
                  <a href={`#/leads/${encodeURIComponent(l.id)}`}>
                    <span className="msg-name">{l.name || 'Anonymisé'}</span>
                    <span className={`badge dot ${statusTone(l.status)}`}>{statusLabel(l.status)}</span>
                    <span className="msg-meta">
                      {protocolLabel(l.subject)} · {formatDate(l.created_at)}
                    </span>
                  </a>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="panel" aria-labelledby="shortcuts-title">
          <h2 id="shortcuts-title">Raccourcis</h2>
          <div className="shortcuts" style={{ gridTemplateColumns: '1fr' }}>
            <a className="shortcut" href="#/projects">
              <span className="kpi-icon" aria-hidden="true">
                <FolderKanban size={16} />
              </span>
              <span>
                Projets
                <small>Réalisations affichées sur le site</small>
              </span>
            </a>
            <a className="shortcut" href="#/media">
              <span className="kpi-icon" aria-hidden="true">
                <Images size={16} />
              </span>
              <span>
                Médiathèque
                <small>Images et fichiers</small>
              </span>
            </a>
            <a className="shortcut" href="/editor.html">
              <span className="kpi-icon" aria-hidden="true">
                <PenLine size={16} />
              </span>
              <span>
                Éditeur de contenu
                <small>Modifier les pages du site</small>
              </span>
            </a>
          </div>
        </section>
      </div>

      <div className="split even panel-space">
        <BarPanel
          title="Pages les plus vues, 7 jours"
          rows={topPaths.map((p) => ({ key: p.path, label: pathLabel(p.path), hits: p.hits }))}
          empty="Aucune visite"
        />
        <BarPanel
          title="Sources, 7 jours"
          rows={sourceRows}
          empty="Aucune visite"
          note={
            total7 > 0 && stats7.topReferrers.length === 0
              ? 'Aucun site d’origine transmis : adresse saisie, favori, ou referrer masqué par le navigateur.'
              : undefined
          }
        />
      </div>

      <div className="split even panel-space">
        <BarPanel
          title="Pays, 7 jours"
          rows={countries.map((c) => ({ key: c.code || 'unknown', label: countryLabel(c.code), hits: c.hits }))}
          empty={detailPending ? 'Pas encore de pays enregistré' : 'Aucune visite'}
          note={
            detailPending
              ? 'Pays, IP, heure et navigateur sont enregistrés à partir de cette version. Les visites déjà comptées n’ont pas ces données.'
              : undefined
          }
        />
        <BarPanel
          title="Langues, 7 jours"
          rows={langs.map((l) => ({ key: l.lang || 'unknown', label: langLabel(l.lang), hits: l.hits }))}
          empty="Aucune visite"
        />
      </div>

      <section className="panel panel-space">
        <h2>Dernières visites</h2>
        {recent.length === 0 ? (
          <p className="muted">{detailPending ? 'Aucune ligne détaillée' : 'Aucune visite'}</p>
        ) : (
          <>
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Quand</th>
                  <th>Pays</th>
                  <th>IP</th>
                  <th>Page</th>
                  <th>Langue</th>
                  <th>Source</th>
                  <th>Navigateur</th>
                </tr>
              </thead>
              <tbody>
                {pagedRecent.slice.map((v) => (
                  <tr key={v.id}>
                    <td className="nowrap">{formatDate(v.created_at)}</td>
                    <td>{countryLabel(v.country)}</td>
                    <td className="nowrap">{v.ip || '—'}</td>
                    <td>{pathLabel(v.path)}</td>
                    <td>{langLabel(v.lang)}</td>
                    <td>{v.referrer_host || 'Accès direct'}</td>
                    <td className="ua" title={v.user_agent}>
                      {browserLabel(v.user_agent)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
            <Pagination {...pagedRecent.props} />
          </>
        )}
      </section>
    </div>
  );
}
