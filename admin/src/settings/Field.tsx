import type { ReactNode } from 'react';

type Props = {
  label: string;
  path: string;
  value: string;
  onChange: (value: string) => void;
  errors: Record<string, string>;
  multiline?: boolean;
  placeholder?: string;
  hint?: ReactNode;
  type?: string;
  maxLength?: number;
};

/** Champ texte avec message d'erreur lié (accessible). */
export default function Field({ label, path, value, onChange, errors, multiline, placeholder, hint, type = 'text', maxLength }: Props) {
  const id = `f-${path}`;
  const error = errors[path];
  const common = {
    id,
    value,
    placeholder,
    maxLength,
    'aria-invalid': error ? true : undefined,
    'aria-describedby': error ? `${id}-err` : undefined,
  } as const;
  return (
    <div className="field settings-field">
      <label htmlFor={id}>{label}</label>
      {multiline ? (
        <textarea {...common} rows={3} onChange={(e) => onChange(e.target.value)} />
      ) : (
        <input {...common} type={type} autoComplete="off" onChange={(e) => onChange(e.target.value)} />
      )}
      {hint && <small className="settings-hint">{hint}</small>}
      {error && (
        <small id={`${id}-err`} className="settings-error" role="alert">
          {error}
        </small>
      )}
    </div>
  );
}
