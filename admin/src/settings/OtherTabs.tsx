import { useState } from 'react';
import { ApiError, apiPost } from '../api';
import Field from './Field';
import { SOCIAL, type Errors, type SiteSettings } from './types';

type Props = { value: SiteSettings; onChange: (s: SiteSettings) => void; errors: Errors };

export function ContactTab({
  value,
  onChange,
  errors,
  dirtyEmail,
  onToast,
  onUnauthorized,
}: Props & { dirtyEmail: boolean; onToast: (m: string, error?: boolean) => void; onUnauthorized: () => void }) {
  const [busy, setBusy] = useState(false);
  const c = value.contact;
  const set = (patch: Partial<typeof c>) => onChange({ ...value, contact: { ...c, ...patch } });

  async function sendTest() {
    setBusy(true);
    try {
      const r = await apiPost<{ to: string }>('/site-settings/test-email');
      onToast(`E-mail de test envoyé à ${r.to}.`);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) onUnauthorized();
      else if (err instanceof ApiError && err.status === 429) onToast('Trop d’envois de test : réessayez dans une heure.', true);
      else if (err instanceof ApiError && err.status === 503) onToast('Envoi d’e-mails non configuré sur ce serveur.', true);
      else onToast('L’envoi de test a échoué.', true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="settings-narrow">
      <Field
        label="Adresse qui reçoit les messages du formulaire"
        path="contact.notifyEmail"
        type="email"
        value={c.notifyEmail}
        onChange={(notifyEmail) => set({ notifyEmail })}
        errors={errors}
        placeholder="Par défaut : adresse configurée sur le serveur"
        hint="Vide : l’adresse du serveur est utilisée."
      />
      <div className="settings-test">
        <button type="button" className="btn secondary" disabled={busy || dirtyEmail} onClick={sendTest}>
          {busy ? 'Envoi…' : 'Envoyer un e-mail de test'}
        </button>
        {dirtyEmail && <small className="settings-hint">Enregistrez d’abord pour tester la nouvelle adresse.</small>}
      </div>
      <Field label="Téléphone" path="contact.phone" type="tel" value={c.phone} onChange={(phone) => set({ phone })} errors={errors} placeholder="+261 …" />
      <Field label="Adresse postale" path="contact.address" value={c.address} onChange={(address) => set({ address })} errors={errors} multiline />
      <p className="settings-note">Le téléphone et l’adresse sont exposés au site public ; les coordonnées affichées dans la page restent éditées dans l’éditeur de page.</p>
    </div>
  );
}

export function CompanyTab({ value, onChange, errors }: Props) {
  const c = value.company;
  const f = (key: keyof typeof c, label: string, extra: { multiline?: boolean; placeholder?: string; type?: string } = {}) => (
    <Field label={label} path={`company.${key}`} value={c[key]} onChange={(v) => onChange({ ...value, company: { ...c, [key]: v } })} errors={errors} {...extra} />
  );
  return (
    <div className="settings-narrow">
      <p className="settings-note">Ces informations alimentent les mentions légales.</p>
      {f('name', 'Raison sociale / nom commercial')}
      {f('legalForm', 'Forme juridique', { placeholder: 'ex. EURL, entreprise individuelle…' })}
      {f('registration', 'Immatriculation (SIRET, NIF, STAT…)')}
      {f('address', 'Adresse du siège', { multiline: true })}
      {f('email', 'E-mail de l’entreprise', { type: 'email' })}
      {f('director', 'Directeur de la publication')}
      <h3 className="settings-sub">Hébergeur</h3>
      {f('hostName', 'Nom de l’hébergeur')}
      {f('hostAddress', 'Adresse de l’hébergeur', { multiline: true })}
    </div>
  );
}

export function SocialTab({ value, onChange, errors }: Props) {
  return (
    <div className="settings-narrow">
      <p className="settings-note">Adresses complètes en https://. Les champs vides ne sont pas publiés.</p>
      {SOCIAL.map(({ key, label, hint }) => (
        <Field
          key={key}
          label={label}
          path={`social.${key}`}
          type="url"
          value={value.social[key]}
          onChange={(v) => onChange({ ...value, social: { ...value.social, [key]: v } })}
          errors={errors}
          placeholder={hint}
        />
      ))}
    </div>
  );
}
