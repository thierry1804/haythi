import { X } from 'lucide-react';
import { useId, useState } from 'react';

type Props = {
  label: string;
  hint?: string;
  items: string[];
  onChange: (items: string[]) => void;
  placeholder?: string;
  /** Retourne un message d'erreur, ou null si la valeur est valide. */
  check?: (value: string) => string | null;
  transform?: (value: string) => string;
  max?: number;
};

/** Liste à puces éditable : ajout par Entrée ou bouton, suppression par la croix. */
export default function ListEditor({ label, hint, items, onChange, placeholder, check, transform, max = 100 }: Props) {
  const id = useId();
  const [value, setValue] = useState('');
  const [error, setError] = useState('');

  function add() {
    const raw = (transform ? transform(value) : value).trim();
    if (!raw) return;
    const problem = check?.(raw) ?? null;
    if (problem) return setError(problem);
    if (items.includes(raw)) return setError('Déjà dans la liste.');
    if (items.length >= max) return setError(`${max} entrées au maximum.`);
    onChange([...items, raw]);
    setValue('');
    setError('');
  }

  return (
    <div className="field antispam-list">
      <label htmlFor={id}>{label}</label>
      <div className="antispam-list-add">
        <input
          id={id}
          value={value}
          placeholder={placeholder}
          aria-invalid={error ? true : undefined}
          aria-describedby={`${id}-help`}
          onChange={(e) => {
            setValue(e.target.value);
            setError('');
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              add();
            }
          }}
        />
        <button type="button" className="btn secondary" onClick={add} disabled={!value.trim()}>
          Ajouter
        </button>
      </div>
      <small id={`${id}-help`} className={error ? 'field-error' : 'field-hint'} role={error ? 'alert' : undefined}>
        {error || hint}
      </small>
      {items.length > 0 ? (
        <ul className="antispam-chips" aria-label={label}>
          {items.map((it) => (
            <li key={it}>
              <span>{it}</span>
              <button type="button" aria-label={`Retirer ${it}`} onClick={() => onChange(items.filter((x) => x !== it))}>
                <X size={14} aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="muted antispam-none">Aucune entrée.</p>
      )}
    </div>
  );
}
