import { useEffect, useRef, type ReactNode } from 'react';

type Props = {
  title: string;
  children: ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  danger?: boolean;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
};

/** Boîte de confirmation modale (<dialog> natif : focus piégé, Échap pour annuler). */
export default function ConfirmDialog({ title, children, confirmLabel, cancelLabel = 'Annuler', danger, busy, onConfirm, onCancel }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dlg = ref.current;
    if (dlg && !dlg.open) dlg.showModal();
    return () => dlg?.close();
  }, []);
  return (
    <dialog ref={ref} className="projects-dialog" aria-labelledby="projects-dialog-title" onCancel={(e) => { e.preventDefault(); if (!busy) onCancel(); }}>
      <h2 id="projects-dialog-title">{title}</h2>
      <div className="projects-dialog-body">{children}</div>
      <div className="projects-dialog-actions">
        <button type="button" className="btn secondary" autoFocus disabled={busy} onClick={onCancel}>
          {cancelLabel}
        </button>
        <button type="button" className={`btn${danger ? ' danger' : ''}`} disabled={busy} onClick={onConfirm}>
          {busy ? 'Patientez…' : confirmLabel}
        </button>
      </div>
    </dialog>
  );
}
