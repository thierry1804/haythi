import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ApiError, apiGet, apiPut } from '../api';
import { CompanyTab, ContactTab, SocialTab } from '../settings/OtherTabs';
import SeoTab from '../settings/SeoTab';
import { TABS, tabOf, trimAll, validate, type Errors, type SiteSettings, type TabId } from '../settings/types';
import './Settings.css';

const SITE_ORIGIN = 'https://haythi.mg';
type SaveResult = { ok: true; settings: SiteSettings; site?: { ok: boolean; status?: string } };

/** Page back-office : Réglages du site (SEO, contact, entreprise, réseaux sociaux). */
export default function Settings({ onUnauthorized }: { onUnauthorized: () => void }) {
  const [saved, setSaved] = useState<SiteSettings | null>(null);
  const [draft, setDraft] = useState<SiteSettings | null>(null);
  const [tab, setTab] = useState<TabId>('seo');
  const [serverErrors, setServerErrors] = useState<Errors>({});
  const [loadError, setLoadError] = useState(false);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<{ text: string; error: boolean } | null>(null);
  const timer = useRef<number>();

  const notify = useCallback((text: string, error = false) => {
    window.clearTimeout(timer.current);
    setToast({ text, error });
    timer.current = window.setTimeout(() => setToast(null), error ? 8000 : 5000);
  }, []);

  useEffect(() => {
    let alive = true;
    apiGet<{ settings: SiteSettings }>('/site-settings')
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
    return () => {
      alive = false;
      window.clearTimeout(timer.current);
    };
  }, [onUnauthorized]);

  const dirty = useMemo(() => !!saved && !!draft && JSON.stringify(trimAll(saved)) !== JSON.stringify(trimAll(draft)), [saved, draft]);
  const errors = useMemo<Errors>(() => (draft ? { ...serverErrors, ...validate(draft) } : {}), [draft, serverErrors]);
  const tabErrors = (id: TabId) => Object.keys(errors).filter((p) => tabOf(p) === id).length;

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const change = (next: SiteSettings) => {
    setDraft(next);
    setServerErrors({});
  };

  async function save() {
    if (!draft) return;
    const local = validate(draft);
    const first = Object.keys(local)[0];
    if (first) {
      setTab(tabOf(first));
      notify('Corrigez les champs signalés avant d’enregistrer.', true);
      return;
    }
    setSaving(true);
    try {
      const r = await apiPut<SaveResult>('/site-settings', trimAll(draft));
      setSaved(r.settings);
      setDraft(r.settings);
      setServerErrors({});
      notify(
        r.site && !r.site.ok
          ? 'Réglages enregistrés, mais la page d’accueil n’a pas pu être régénérée.'
          : 'Réglages enregistrés. La page d’accueil est à jour.',
        !!r.site && !r.site.ok,
      );
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) onUnauthorized();
      else if (err instanceof ApiError && err.status === 400) {
        const fields = ((err.body as { fields?: string[] })?.fields ?? []).filter(Boolean);
        setServerErrors(Object.fromEntries(fields.map((f) => [f, 'Valeur refusée par le serveur.'])));
        if (fields[0]) setTab(tabOf(fields[0]));
        notify('Certains champs sont invalides.', true);
      } else notify('Enregistrement impossible. Réessayez.', true);
    } finally {
      setSaving(false);
    }
  }

  if (loadError) {
    return (
      <div className="page settings-page">
        <h1>Réglages du site</h1>
        <p role="alert">Impossible de charger les réglages.</p>
      </div>
    );
  }
  if (!draft || !saved) {
    return (
      <div className="page settings-page">
        <h1>Réglages du site</h1>
        <p>Chargement…</p>
      </div>
    );
  }

  return (
    <div className="page settings-page">
      <div className="page-head settings-head">
        <h1>Réglages du site</h1>
        <div className="settings-actions">
          {dirty && <span className="settings-dirty">Modifications non enregistrées</span>}
          <button type="button" className="btn secondary" disabled={!dirty || saving} onClick={() => change(saved)}>
            Annuler
          </button>
          <button type="button" className="btn" disabled={!dirty || saving} onClick={save}>
            {saving ? 'Enregistrement…' : 'Enregistrer'}
          </button>
        </div>
      </div>

      <div className="settings-tabs" role="tablist" aria-label="Rubriques">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            id={`tab-${t.id}`}
            aria-selected={tab === t.id}
            aria-controls="settings-panel"
            className={tab === t.id ? 'on' : ''}
            onClick={() => setTab(t.id)}
          >
            {t.label}
            {tabErrors(t.id) > 0 && <span className="settings-badge" aria-label={`${tabErrors(t.id)} erreur(s)`}>{tabErrors(t.id)}</span>}
          </button>
        ))}
      </div>

      <section className="panel settings-panel" id="settings-panel" role="tabpanel" aria-labelledby={`tab-${tab}`}>
        {tab === 'seo' && <SeoTab value={draft} onChange={change} errors={errors} origin={SITE_ORIGIN} />}
        {tab === 'contact' && (
          <ContactTab
            value={draft}
            onChange={change}
            errors={errors}
            dirtyEmail={draft.contact.notifyEmail.trim() !== saved.contact.notifyEmail}
            onToast={notify}
            onUnauthorized={onUnauthorized}
          />
        )}
        {tab === 'company' && <CompanyTab value={draft} onChange={change} errors={errors} />}
        {tab === 'social' && <SocialTab value={draft} onChange={change} errors={errors} />}
      </section>

      {toast && (
        <div className={`settings-toast${toast.error ? ' error' : ''}`} role={toast.error ? 'alert' : 'status'}>
          {toast.text}
          <button type="button" aria-label="Fermer le message" onClick={() => setToast(null)}>
            ×
          </button>
        </div>
      )}
    </div>
  );
}
