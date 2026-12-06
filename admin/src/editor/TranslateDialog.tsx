import { Languages, Sparkles } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

type Props = {
  lang: 'FR' | 'EN';
  other: 'FR' | 'EN';
  stats: { total: number; same: number; missing: number };
  dirty: boolean;
  /** Service de traduction automatique : null tant qu'on ne sait pas. */
  available: boolean | null;
  count: (all: boolean) => number;
  onAuto: (all: boolean) => Promise<string>;
  onMerge: () => void;
  onClose: () => void;
};

const NAME = { FR: 'français', EN: 'anglais' };

/** Aide à la traduction : avancement, traduction automatique, copie de la structure de l'autre langue. */
export default function TranslateDialog({ lang, other, stats, dirty, available, count, onAuto, onMerge, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [all, setAll] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState('');
  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal();
  }, []);
  const done = stats.total - stats.same;
  const todo = count(all);

  async function auto() {
    setBusy(true);
    setResult('');
    setResult(await onAuto(all));
    setBusy(false);
  }

  return (
    <dialog
      ref={dialog}
      className="versions"
      aria-labelledby="translate-title"
      onCancel={(e) => {
        if (busy) e.preventDefault();
      }}
      onClose={onClose}
    >
      <h2 id="translate-title">
        <Languages size={18} aria-hidden="true" /> Traduction : {NAME[lang]}
      </h2>
      <p>
        Texte source : <strong>{NAME[other]}</strong>. Sélectionnez un élément : son texte source s’affiche
        sous ses réglages, avec un bouton pour le copier ou le traduire.
      </p>
      <p role="status">
        <strong>
          {done} / {stats.total}
        </strong>{' '}
        textes différents de la source
        {stats.same > 0 && ` · ${stats.same} identiques (noms propres, technologies ou pas encore traduits)`}
        {stats.missing > 0 && ` · ${stats.missing} élément${stats.missing > 1 ? 's' : ''} absent${stats.missing > 1 ? 's' : ''} de cette langue`}
      </p>

      <h3>Traduction automatique</h3>
      {available === false ? (
        <p>
          Service non configuré : enregistrez une clé API dans{' '}
          <a href="/#/account" target="_blank" rel="noreferrer">
            Compte › Traduction automatique
          </a>
          , puis rouvrez cette fenêtre après rechargement de l’éditeur.
        </p>
      ) : (
        <>
          <p>
            Les textes concernés sont envoyés au service de traduction d’Anthropic, puis placés dans cette
            langue. Relisez-les avant de publier.
          </p>
          <label className="check">
            <input type="checkbox" checked={all} disabled={busy} onChange={(e) => setAll(e.target.checked)} />
            Retraduire aussi les textes déjà traduits
          </label>
          <div className="versions-actions">
            <button type="button" className="primary" disabled={busy || !available || todo === 0} onClick={() => void auto()}>
              <Sparkles size={16} aria-hidden="true" />
              {busy ? 'Traduction…' : `Traduire ${todo} texte${todo > 1 ? 's' : ''}`}
            </button>
          </div>
          {result && <p role="status">{result}</p>}
        </>
      )}

      <h3>Aligner la structure</h3>
      <p>
        Reprend les sections et éléments du {NAME[other]} (ajouts, suppressions, ordre). Les textes déjà
        traduits sont conservés ; les nouveaux éléments arrivent dans la langue source, à traduire.
        {dirty && ' Vos modifications non enregistrées sont reprises.'} Rien n’est publié avant un clic sur
        Publier.
      </p>
      <div className="versions-actions">
        <button type="button" disabled={busy} onClick={onClose}>
          Fermer
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            onMerge();
            onClose();
          }}
        >
          Aligner sur le {NAME[other]}
        </button>
      </div>
    </dialog>
  );
}
