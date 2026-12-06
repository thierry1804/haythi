import { ArrowLeft, Copy, Trash2, TriangleAlert } from 'lucide-react';
import { LANGS, LIMITS, MAX_BADGES, MAX_TAGS, cardsOf, read, validate, type Errors, type Lang, type Pages, type View } from './model';
import Chips from './Chips';
import ImagePicker from './ImagePicker';

type Props = {
  pages: Pages;
  id: string;
  onBack: () => void;
  onShared: (change: Partial<Pick<View, 'image' | 'tone' | 'timestamp' | 'href'>>) => void;
  onLang: (lang: Lang, change: Partial<Omit<View, 'id'>>) => void;
  onMirror: (lang: Lang) => void;
  onDuplicate: () => void;
  onDelete: () => void;
  canDuplicate: boolean;
};

const LANG_NAME: Record<Lang, string> = { FR: 'Français', EN: 'English' };

function Field({ label, error, hint, children }: { label: string; error?: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="field projects-field">
      <span>{label}</span>
      {children}
      {hint && <small className="projects-hint">{hint}</small>}
      {error && (
        <small className="projects-error" role="alert">
          {error}
        </small>
      )}
    </label>
  );
}

function LangColumn({ lang, view, errors, onLang }: { lang: Lang; view: View; errors: Errors; onLang: Props['onLang'] }) {
  const set = (change: Partial<Omit<View, 'id'>>) => onLang(lang, change);
  return (
    <section className="panel projects-col" aria-label={LANG_NAME[lang]} lang={lang.toLowerCase()}>
      <h2>
        <span className="badge projects-lang">{lang}</span> {LANG_NAME[lang]}
      </h2>
      <Field label="Titre" error={errors.title}>
        <input
          type="text"
          value={view.title}
          // L'alternative suit le titre tant qu'elle lui est identique.
          onChange={(e) => set({ title: e.target.value, ...(view.alt === view.title && { alt: e.target.value }) })}
        />
      </Field>
      <Field label="Description" error={errors.text} hint={`${view.text.length}/${LIMITS.TEXT} caractères`}>
        <textarea rows={6} value={view.text} onChange={(e) => set({ text: e.target.value })} />
      </Field>
      <Chips
        label="Étiquettes sur l’image"
        values={view.badges}
        max={MAX_BADGES}
        placeholder="Ex. IoT_INTEGRATION"
        error={errors.badges}
        onChange={(badges) => set({ badges })}
      />
      <Chips
        label="Mots-clés"
        values={view.tags}
        max={MAX_TAGS}
        placeholder="Ex. React"
        error={errors.tags}
        onChange={(tags) => set({ tags })}
      />
      <Field label="Statut" error={errors.status}>
        <input type="text" value={view.status} placeholder="ACTIVE_NODE" onChange={(e) => set({ status: e.target.value })} />
      </Field>
      <Field label="Libellé du lien" error={errors.linkLabel}>
        <input type="text" value={view.linkLabel} placeholder="INIT_CONTACT" onChange={(e) => set({ linkLabel: e.target.value })} />
      </Field>
      <Field label="Texte alternatif de l’image" error={errors.alt}>
        <input type="text" value={view.alt} onChange={(e) => set({ alt: e.target.value })} />
      </Field>
    </section>
  );
}

export default function ProjectForm({ pages, id, onBack, onShared, onLang, onMirror, onDuplicate, onDelete, canDuplicate }: Props) {
  const cards = {} as Record<Lang, ReturnType<typeof cardsOf>[number] | undefined>;
  for (const lang of LANGS) cards[lang] = cardsOf(pages[lang]).find((c) => c.props.id === id);
  const lead = cards.FR ?? cards.EN;
  if (!lead) {
    return (
      <div className="panel">
        <p className="empty">Ce projet n’existe plus.</p>
        <button type="button" className="btn secondary" onClick={onBack}>
          Retour à la liste
        </button>
      </div>
    );
  }
  const shared = read(lead);
  const errs = {} as Record<Lang, Errors>;
  for (const lang of LANGS) errs[lang] = cards[lang] ? validate(read(cards[lang]!)) : {};
  const sharedErrors: Errors = { image: errs.FR.image ?? errs.EN.image, href: errs.FR.href ?? errs.EN.href, timestamp: errs.FR.timestamp ?? errs.EN.timestamp };
  const title = read(cards.FR ?? lead).title || read(lead).title || 'Sans titre';

  return (
    <div className="projects-form">
      <div className="projects-formhead">
        <button type="button" className="btn secondary" onClick={onBack}>
          <ArrowLeft size={14} aria-hidden="true" /> Tous les projets
        </button>
        <h2 className="projects-formtitle">{title}</h2>
        <div className="projects-row">
          <button type="button" className="btn secondary" disabled={!canDuplicate} onClick={onDuplicate}>
            <Copy size={14} aria-hidden="true" /> Dupliquer
          </button>
          <button type="button" className="btn danger" onClick={onDelete}>
            <Trash2 size={14} aria-hidden="true" /> Supprimer
          </button>
        </div>
      </div>

      <section className="panel projects-shared" aria-label="Réglages communs aux deux langues">
        <h2>Commun aux deux langues</h2>
        <div className="projects-shared-grid">
          <div>
            <span className="projects-label">Image</span>
            <ImagePicker value={shared.image} error={sharedErrors.image} onChange={(image) => onShared({ image })} />
          </div>
          <div>
            <Field label="Lien du projet" error={sharedErrors.href} hint="https://…, /chemin, #section ou mailto:adresse">
              <input type="text" value={shared.href} placeholder="https://…" onChange={(e) => onShared({ href: e.target.value })} />
            </Field>
            <Field label="Date affichée" error={sharedErrors.timestamp} hint="Texte libre, ex. 2024.03">
              <input type="text" value={shared.timestamp} placeholder="2024.03" onChange={(e) => onShared({ timestamp: e.target.value })} />
            </Field>
            <label className="field projects-field">
              <span>Couleur d’accent</span>
              <select value={shared.tone} onChange={(e) => onShared({ tone: e.target.value as View['tone'] })}>
                <option value="primary">Corail (principal)</option>
                <option value="tertiary">Cyan (tertiaire)</option>
              </select>
            </label>
          </div>
        </div>
      </section>

      <div className="projects-cols">
        {LANGS.map((lang) => {
          const card = cards[lang];
          if (!card) {
            const other: Lang = lang === 'FR' ? 'EN' : 'FR';
            return (
              <section key={lang} className="panel projects-col projects-missing" aria-label={LANG_NAME[lang]}>
                <h2>
                  <span className="badge projects-lang">{lang}</span> {LANG_NAME[lang]}
                </h2>
                <p className="projects-warn">
                  <TriangleAlert size={16} aria-hidden="true" /> Ce projet n’existe pas en {LANG_NAME[lang]} : la page d’accueil ne l’y affichera pas.
                </p>
                <button type="button" className="btn" onClick={() => onMirror(lang)}>
                  Créer à partir de la version {LANG_NAME[other]}
                </button>
              </section>
            );
          }
          return <LangColumn key={lang} lang={lang} view={read(card)} errors={errs[lang]} onLang={onLang} />;
        })}
      </div>
    </div>
  );
}

