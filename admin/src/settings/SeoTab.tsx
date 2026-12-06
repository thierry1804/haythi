import { useState } from 'react';
import ImageField from '../editor/ImageField';
import Field from './Field';
import { LIMITS, type Errors, type SiteSettings } from './types';

type Props = { value: SiteSettings; onChange: (s: SiteSettings) => void; errors: Errors; origin: string };

function Counter({ length, ideal, min, max }: { length: number; ideal: number; min?: number; max: number }) {
  const state = length > max ? 'over' : length > ideal || (min !== undefined && length > 0 && length < min) ? 'warn' : 'ok';
  return (
    <span className={`settings-counter ${state}`} aria-live="polite">
      {length} / {ideal} recommandés
    </span>
  );
}

export default function SeoTab({ value, onChange, errors, origin }: Props) {
  const [lang, setLang] = useState<'FR' | 'EN'>('FR');
  const cur = value.seo[lang];
  const set = (patch: Partial<typeof cur>) => onChange({ ...value, seo: { ...value.seo, [lang]: { ...cur, ...patch } } });
  const host = origin.replace(/^https?:\/\//, '');
  const image = value.seo.ogImage;
  return (
    <div className="settings-split">
      <div>
        <div className="settings-langs" role="group" aria-label="Langue">
          {(['FR', 'EN'] as const).map((l) => (
            <button key={l} type="button" className={`secondary${l === lang ? ' on' : ''}`} aria-pressed={l === lang} onClick={() => setLang(l)}>
              {l === 'FR' ? 'Français' : 'English'}
            </button>
          ))}
        </div>
        <Field
          label="Titre de la page"
          path={`seo.${lang}.title`}
          value={cur.title}
          onChange={(title) => set({ title })}
          errors={errors}
          hint={<Counter length={cur.title.length} ideal={LIMITS.title.ideal} max={LIMITS.title.max} />}
        />
        <Field
          label="Description (balise meta)"
          path={`seo.${lang}.description`}
          value={cur.description}
          onChange={(description) => set({ description })}
          errors={errors}
          multiline
          hint={<Counter length={cur.description.length} ideal={LIMITS.description.ideal} min={LIMITS.description.min} max={LIMITS.description.max} />}
        />
        <div className="settings-og">
          <ImageField label="Image de partage (réseaux sociaux)" value={image} onChange={(ogImage) => onChange({ ...value, seo: { ...value.seo, ogImage } })} />
          <small className="settings-hint">Format conseillé : 1200 × 630 px. Vide : logo par défaut.</small>
          {errors['seo.ogImage'] && (
            <small className="settings-error" role="alert">
              {errors['seo.ogImage']}
            </small>
          )}
        </div>
        <p className="settings-note">
          La page d’accueil est régénérée à l’enregistrement. Le titre et la description sont aussi utilisés dans la langue du visiteur.
        </p>
      </div>
      <aside className="settings-previews" aria-label="Aperçus">
        <h3>Aperçu Google</h3>
        <div className="settings-google">
          <span className="settings-google-url">{host}</span>
          <span className="settings-google-title">{cur.title.slice(0, 65) || 'Titre de la page'}</span>
          <span className="settings-google-desc">{cur.description.slice(0, 160) || 'Description de la page.'}</span>
        </div>
        <h3>Aperçu réseaux sociaux</h3>
        <div className="settings-social-card">
          {image ? <img src={image} alt="" /> : <div className="settings-social-ph">Logo par défaut</div>}
          <div>
            <span className="settings-google-url">{host}</span>
            <strong>{cur.title || 'Titre de la page'}</strong>
            <span>{cur.description.slice(0, 110)}</span>
          </div>
        </div>
      </aside>
    </div>
  );
}
