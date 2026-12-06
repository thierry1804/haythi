import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ApiError, apiGet, apiPost, apiPut } from '../api';
import ListEditor from '../antispam/ListEditor';
import {
  REASON_LABELS,
  isDomain,
  isEmail,
  isIp,
  validate,
  type Errors,
  type Settings,
  type Stats,
  type TestResult,
} from '../antispam/types';
import './Antispam.css';

const reasonLabel = (stats: Stats | null, r: string) => stats?.reasons[r] ?? REASON_LABELS[r] ?? r;

function Defense({
  title,
  description,
  enabled,
  onToggle,
  children,
}: {
  title: string;
  description: string;
  enabled: boolean;
  onToggle: (v: boolean) => void;
  children?: ReactNode;
}) {
  return (
    <section className={`panel antispam-defense${enabled ? ' on' : ''}`}>
      <div className="antispam-defense-head">
        <div>
          <h2>{title}</h2>
          <p className="muted">{description}</p>
        </div>
        <label className="antispam-switch">
          <input type="checkbox" role="switch" checked={enabled} onChange={(e) => onToggle(e.target.checked)} />
          <span className="antispam-track" aria-hidden="true" />
          <span className="antispam-switch-text">{enabled ? 'Activé' : 'Désactivé'}</span>
        </label>
      </div>
      {children && <div className={`antispam-defense-body${enabled ? '' : ' off'}`}>{children}</div>}
    </section>
  );
}

function NumberField({
  label,
  hint,
  value,
  onChange,
  error,
  unit,
}: {
  label: string;
  hint?: string;
  value: number;
  onChange: (n: number) => void;
  error?: string;
  unit?: string;
}) {
  return (
    <label className="field antispam-number">
      <span>{label}</span>
      <div className="antispam-number-row">
        <input
          type="number"
          inputMode="numeric"
          value={Number.isFinite(value) ? value : ''}
          aria-invalid={error ? true : undefined}
          onChange={(e) => onChange(e.target.value === '' ? NaN : Number(e.target.value))}
        />
        {unit && <span className="muted">{unit}</span>}
      </div>
      {error ? <small className="field-error">{error}</small> : hint && <small className="field-hint">{hint}</small>}
    </label>
  );
}

function Check({ label, hint, checked, onChange }: { label: string; hint?: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="antispam-check">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>
        {label}
        {hint && <small className="field-hint">{hint}</small>}
      </span>
    </label>
  );
}

const fmt = (iso: string) =>
  new Date(iso).toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

/** Page back-office : Anti-spam du formulaire de contact. */
export default function Antispam({ onUnauthorized }: { onUnauthorized: () => void }) {
  const [saved, setSaved] = useState<Settings | null>(null);
  const [draft, setDraft] = useState<Settings | null>(null);
  const [stats, setStats] = useState<Stats | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<{ text: string; error: boolean } | null>(null);
  const timer = useRef<number>();
  const [sample, setSample] = useState({ message: '', name: '', email: '', ip: '' });
  const [testing, setTesting] = useState(false);
  const [result, setResult] = useState<TestResult | null>(null);

  const notify = useCallback((text: string, error = false) => {
    window.clearTimeout(timer.current);
    setToast({ text, error });
    timer.current = window.setTimeout(() => setToast(null), error ? 8000 : 4500);
  }, []);

  const fail = useCallback(
    (err: unknown, fallback: string) => {
      if (err instanceof ApiError && err.status === 401) onUnauthorized();
      else notify(fallback, true);
    },
    [notify, onUnauthorized],
  );

  const loadStats = useCallback(() => {
    apiGet<Stats>('/antispam/stats')
      .then(setStats)
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    let alive = true;
    apiGet<{ settings: Settings }>('/antispam/settings')
      .then((r) => {
        if (!alive) return;
        setSaved(r.settings);
        setDraft(r.settings);
      })
      .catch((err) => {
        if (!alive) return;
        if (err instanceof ApiError && err.status === 401) onUnauthorized();
        else setLoadError(true);
      });
    loadStats();
    return () => {
      alive = false;
      window.clearTimeout(timer.current);
    };
  }, [onUnauthorized, loadStats]);

  const dirty = useMemo(() => !!saved && !!draft && JSON.stringify(saved) !== JSON.stringify(draft), [saved, draft]);
  const errors = useMemo<Errors>(() => (draft ? validate(draft) : {}), [draft]);
  const errorCount = Object.keys(errors).length;

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  async function save() {
    if (!draft) return;
    if (errorCount) return notify('Corrigez les champs signalés avant d’enregistrer.', true);
    setSaving(true);
    try {
      const r = await apiPut<{ settings: Settings }>('/antispam/settings', draft);
      setSaved(r.settings);
      setDraft(r.settings);
      notify('Réglages anti-spam enregistrés.');
    } catch (err) {
      if (err instanceof ApiError && err.status === 400) {
        const issues = (err.body as { issues?: { message: string }[] })?.issues ?? [];
        notify(issues[0]?.message ?? 'Certains réglages sont invalides.', true);
      } else fail(err, 'Enregistrement impossible. Réessayez.');
    } finally {
      setSaving(false);
    }
  }

  async function runTest() {
    setTesting(true);
    setResult(null);
    try {
      setResult(await apiPost<TestResult>('/antispam/test', sample));
    } catch (err) {
      fail(err, 'Test impossible. Réessayez.');
    } finally {
      setTesting(false);
    }
  }

  if (loadError) {
    return (
      <div className="page">
        <h1>Anti-spam</h1>
        <p className="error" role="alert">Impossible de charger les réglages.</p>
      </div>
    );
  }
  if (!draft || !saved) {
    return (
      <div className="page">
        <h1>Anti-spam</h1>
        <p className="muted">Chargement…</p>
      </div>
    );
  }

  const set = <K extends keyof Settings>(key: K, patch: Partial<Settings[K]>) =>
    setDraft({ ...draft, [key]: { ...draft[key], ...patch } });
  const maxCount = Math.max(1, ...(stats?.days30.byReason.map((r) => r.n) ?? [1]));

  return (
    <div className="page antispam-page">
      <div className="page-head">
        <div>
          <h1>Anti-spam</h1>
          <p className="page-sub">
            Protège le formulaire de contact des robots, sans CAPTCHA ni service tiers. Chaque protection s’active séparément.
          </p>
        </div>
        <div className="page-actions antispam-actions">
          {dirty && <span className="antispam-dirty">Modifications non enregistrées</span>}
          <button type="button" className="btn secondary" disabled={!dirty || saving} onClick={() => setDraft(saved)}>
            Annuler
          </button>
          <button type="button" className="btn" disabled={!dirty || saving} onClick={save}>
            {saving ? 'Enregistrement…' : 'Enregistrer'}
          </button>
        </div>
      </div>

      <section className="panel" aria-labelledby="as-stats">
        <div className="panel-head">
          <h2 id="as-stats">Messages bloqués</h2>
          <button type="button" className="btn ghost btn-compact" onClick={loadStats}>Actualiser</button>
        </div>
        {!stats ? (
          <p className="muted">Chargement…</p>
        ) : (
          <>
            <div className="kpi-grid antispam-kpis">
              <div className="kpi"><div className="kpi-top">7 derniers jours</div><div className="kpi-value">{stats.days7.total}</div></div>
              <div className="kpi"><div className="kpi-top">30 derniers jours</div><div className="kpi-value">{stats.days30.total}</div></div>
              <div className="kpi"><div className="kpi-top">en quarantaine (30 j)</div><div className="kpi-value">{stats.days30.quarantined}</div></div>
            </div>
            {stats.days30.byReason.length === 0 ? (
              <p className="muted">Aucun message bloqué sur les 30 derniers jours.</p>
            ) : (
              <div className="antispam-stats-grid">
                <div>
                  <h3>Par raison (30 jours)</h3>
                  <ul className="antispam-bars">
                    {stats.days30.byReason.map((r) => (
                      <li key={r.reason}>
                        <span className="antispam-bar-label">{reasonLabel(stats, r.reason)}</span>
                        <span className="antispam-bar-track" aria-hidden="true">
                          <span style={{ width: `${(r.n / maxCount) * 100}%` }} />
                        </span>
                        <span className="num">{r.n}</span>
                      </li>
                    ))}
                  </ul>
                </div>
                <div>
                  <h3>Derniers événements</h3>
                  <div className="table-wrap">
                    <table className="table">
                      <thead>
                        <tr><th>Date</th><th>Raison</th><th>IP (empreinte)</th></tr>
                      </thead>
                      <tbody>
                        {stats.recent.slice(0, 8).map((e, i) => (
                          <tr key={i}>
                            <td className="nowrap">{fmt(e.at)}</td>
                            <td>
                              {reasonLabel(stats, e.reason)}
                              {e.quarantined && <span className="badge warn antispam-q">quarantaine</span>}
                            </td>
                            <td className="muted nowrap">{e.ip || '—'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}
            <p className="muted antispam-note">
              Aucun contenu de message ni adresse IP complète n’est conservé dans ce journal ; il est purgé au bout de 30 jours.
            </p>
          </>
        )}
      </section>

      <Defense
        title="Champ piège (honeypot)"
        description="Un champ invisible que seuls les robots remplissent. Le robot reçoit un faux succès et le message n’est pas envoyé."
        enabled={draft.honeypot.enabled}
        onToggle={(v) => set('honeypot', { enabled: v })}
      />

      <Defense
        title="Délai minimal de remplissage"
        description="Un jeton signé est remis au chargement du formulaire. Un envoi plus rapide que le délai, ou avec un jeton falsifié, expiré ou déjà utilisé, est refusé."
        enabled={draft.minDelay.enabled}
        onToggle={(v) => set('minDelay', { enabled: v })}
      >
        <div className="field-row">
          <NumberField
            label="Délai minimal"
            unit="secondes"
            value={draft.minDelay.seconds}
            error={errors['minDelay.seconds']}
            onChange={(n) => set('minDelay', { seconds: n })}
            hint="Un humain met rarement moins de 3 secondes."
          />
          <NumberField
            label="Validité du jeton"
            unit="minutes"
            value={draft.minDelay.maxAgeMinutes}
            error={errors['minDelay.maxAgeMinutes']}
            onChange={(n) => set('minDelay', { maxAgeMinutes: n })}
            hint="Au-delà, la page doit être rechargée."
          />
        </div>
        <Check
          label="Exiger le jeton signé"
          hint="Sinon, les anciennes pages encore ouvertes sont acceptées sur l’horloge du navigateur (non signée)."
          checked={draft.minDelay.requireToken}
          onChange={(v) => set('minDelay', { requireToken: v })}
        />
      </Defense>

      <Defense
        title="Limite de débit par adresse IP"
        description="Au-delà du seuil, les envois suivants d’une même adresse sont refusés jusqu’à la fin de la fenêtre."
        enabled={draft.rateLimit.enabled}
        onToggle={(v) => set('rateLimit', { enabled: v })}
      >
        <div className="field-row">
          <NumberField
            label="Envois maximum"
            value={draft.rateLimit.max}
            error={errors['rateLimit.max']}
            onChange={(n) => set('rateLimit', { max: n })}
          />
          <NumberField
            label="Fenêtre"
            unit="minutes"
            value={draft.rateLimit.windowMinutes}
            error={errors['rateLimit.windowMinutes']}
            onChange={(n) => set('rateLimit', { windowMinutes: n })}
          />
        </div>
      </Defense>

      <Defense
        title="Analyse du contenu"
        description="Repère les liens en excès, les mots interdits, les textes répétés, les caractères ou liens suspects et les tentatives d’injection d’en-têtes."
        enabled={draft.content.enabled}
        onToggle={(v) => set('content', { enabled: v })}
      >
        <NumberField
          label="Liens autorisés dans le message"
          value={draft.content.maxLinks}
          error={errors['content.maxLinks']}
          onChange={(n) => set('content', { maxLinks: n })}
          hint="0 refuse tout message contenant un lien."
        />
        <ListEditor
          label="Mots ou expressions interdits"
          hint="Insensible à la casse et aux accents, mots entiers uniquement."
          items={draft.content.blockedWords}
          onChange={(blockedWords) => set('content', { blockedWords })}
          transform={(v) => v.trim().toLowerCase()}
          placeholder="ex. casino"
          check={(v) => (v.length > 50 ? '50 caractères au maximum.' : null)}
        />
        <Check label="Texte répété" hint="Mêmes caractères ou phrases en boucle, message identique reçu plusieurs fois." checked={draft.content.detectRepeats} onChange={(v) => set('content', { detectRepeats: v })} />
        <Check label="Caractères et liens suspects" hint="Caractères invisibles, liens raccourcis, adresses IP, balises de code." checked={draft.content.detectSuspicious} onChange={(v) => set('content', { detectSuspicious: v })} />
        <Check label="Injection d’en-têtes" hint="Retours à la ligne dans le nom ou l’e-mail, lignes « Bcc: » dans le message." checked={draft.content.detectHeaderInjection} onChange={(v) => set('content', { detectHeaderInjection: v })} />
      </Defense>

      <Defense
        title="Listes de blocage"
        description="Adresses e-mail, domaines et adresses IP refusés. Les messages correspondants sont ignorés en silence."
        enabled={draft.blocklist.enabled}
        onToggle={(v) => set('blocklist', { enabled: v })}
      >
        <ListEditor
          label="Adresses e-mail"
          items={draft.blocklist.emails}
          onChange={(emails) => set('blocklist', { emails })}
          transform={(v) => v.trim().toLowerCase()}
          check={(v) => (isEmail(v) ? null : 'Adresse e-mail invalide.')}
          placeholder="nom@exemple.com"
        />
        <ListEditor
          label="Domaines"
          hint="Les sous-domaines sont inclus (exemple.com bloque aussi mail.exemple.com)."
          items={draft.blocklist.domains}
          onChange={(domains) => set('blocklist', { domains })}
          transform={(v) => v.trim().toLowerCase().replace(/^@/, '')}
          check={(v) => (isDomain(v) ? null : 'Domaine invalide (ex. exemple.com).')}
          placeholder="exemple.com"
        />
        <ListEditor
          label="Adresses IP"
          hint="IPv4, IPv6 ou plage IPv4 (203.0.113.0/24)."
          items={draft.blocklist.ips}
          onChange={(ips) => set('blocklist', { ips })}
          check={(v) => (isIp(v) ? null : 'Adresse IP invalide.')}
          placeholder="203.0.113.7"
        />
      </Defense>

      <Defense
        title="E-mails jetables"
        description="Refuse les adresses des services d’e-mail temporaires courants (Mailinator, Yopmail, Guerrilla Mail…). Liste courte embarquée."
        enabled={draft.disposable.enabled}
        onToggle={(v) => set('disposable', { enabled: v })}
      />

      <Defense
        title="Quarantaine"
        description="Au lieu d’ignorer un message suspect, l’enregistre dans les demandes avec le statut « spam » : aucun e-mail n’est envoyé et le quota d’envoi n’est pas consommé. Les robots certains (champ piège, jeton falsifié, listes de blocage) restent ignorés."
        enabled={draft.quarantine.enabled}
        onToggle={(v) => set('quarantine', { enabled: v })}
      />

      <section className="panel" aria-labelledby="as-test">
        <h2 id="as-test">Tester un message</h2>
        <p className="muted">
          Vérifie un texte contre les règles de contenu, les listes et les e-mails jetables, avec les réglages enregistrés. Rien n’est envoyé ni enregistré.
        </p>
        <label className="field">
          <span>Message</span>
          <textarea
            rows={5}
            maxLength={4000}
            value={sample.message}
            onChange={(e) => setSample({ ...sample, message: e.target.value })}
          />
        </label>
        <div className="field-row">
          <label className="field"><span>Nom (facultatif)</span><input value={sample.name} maxLength={120} onChange={(e) => setSample({ ...sample, name: e.target.value })} /></label>
          <label className="field"><span>E-mail (facultatif)</span><input value={sample.email} maxLength={160} onChange={(e) => setSample({ ...sample, email: e.target.value })} /></label>
          <label className="field"><span>Adresse IP (facultatif)</span><input value={sample.ip} maxLength={64} onChange={(e) => setSample({ ...sample, ip: e.target.value })} /></label>
        </div>
        <div className="actions">
          <button type="button" className="btn" onClick={runTest} disabled={testing || !(sample.message.trim() || sample.email.trim() || sample.ip.trim())}>
            {testing ? 'Analyse…' : 'Tester'}
          </button>
        </div>
        {result && (
          <div className={`banner ${result.spam ? 'warn' : 'ok'} antispam-result`} role="status">
            {result.spam ? (
              <>
                <strong>Ce message serait {result.quarantine ? 'mis en quarantaine' : 'ignoré'}.</strong>
                <ul>
                  {result.hits.map((h, i) => (
                    <li key={i}>
                      {reasonLabel(stats, h.reason)}
                      {h.detail && <span className="muted"> — {h.detail}</span>}
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <strong>Ce message serait accepté.</strong>
            )}
          </div>
        )}
      </section>

      {toast && (
        <div className="toasts" role="status">
          <div className={`toast ${toast.error ? 'danger' : 'ok'}`}>{toast.text}</div>
        </div>
      )}
    </div>
  );
}
