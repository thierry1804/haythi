import { Plus, X } from 'lucide-react';
import { useId, useState, type KeyboardEvent } from 'react';

type Props = {
  label: string;
  values: string[];
  onChange: (values: string[]) => void;
  max: number;
  placeholder?: string;
  error?: string;
};

/** Liste d'étiquettes : ajout (Entrée ou bouton) et suppression (bouton × de chaque étiquette). */
export default function Chips({ label, values, onChange, max, placeholder, error }: Props) {
  const id = useId();
  const [draft, setDraft] = useState('');
  const full = values.length >= max;

  function add() {
    const value = draft.trim();
    if (!value || full) return;
    onChange([...values, value]);
    setDraft('');
  }
  function onKey(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Enter') {
      e.preventDefault();
      add();
    }
  }

  return (
    <div className="projects-chips">
      <label htmlFor={id} className="projects-label">
        {label} <span className="projects-count">{values.length}/{max}</span>
      </label>
      {values.length > 0 ? (
        <ul className="projects-chiplist">
          {values.map((v, i) => (
            <li key={i} className="projects-chip">
              <span>{v || '(vide)'}</span>
              <button
                type="button"
                className="projects-chip-x"
                aria-label={`Retirer « ${v} »`}
                onClick={() => onChange(values.filter((_, k) => k !== i))}
              >
                <X size={12} aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="projects-hint">Aucune pour l’instant.</p>
      )}
      <div className="projects-row">
        <input
          id={id}
          type="text"
          value={draft}
          placeholder={full ? `Maximum atteint (${max})` : placeholder}
          disabled={full}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={onKey}
        />
        <button type="button" className="btn secondary" disabled={full || !draft.trim()} onClick={add}>
          <Plus size={14} aria-hidden="true" /> Ajouter
        </button>
      </div>
      {error && (
        <p className="projects-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
