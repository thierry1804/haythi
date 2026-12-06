import { useEffect, useRef } from 'react';
import { Languages } from 'lucide-react';

type Props = {
  lang: 'FR' | 'EN';
  other: 'FR' | 'EN';
  stats: { total: number; same: number; missing: number };
  dirty: boolean;
  onMerge: () => void;
  onClose: () => void;
};

const NAME = { FR: 'français', EN: 'anglais' };

/** Aide à la traduction : avancement et copie de la structure de l'autre langue. */
export default function Translate({ lang, other, stats, dirty, onMerge, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal();
  }, []);
  const done = stats.total - stats.same;

  return (
    <dialog ref={dialog} className="versions" aria-labelledby="translate-title" onClose={onClose}>
      <h2 id="translate-title">
        <Languages size={18} aria-hidden="true" /> Traduction : {NAME[lang]}
      </h2>
      <p>
        Texte source : <strong>{NAME[other]}</strong>. Sélectionnez un élément : son texte source s’affiche
        sous ses réglages, avec un bouton pour le copier avant de le traduire.
      </p>
      <p role="status">
        <strong>
          {done} / {stats.total}
        </strong>{' '}
        textes différents de la source
        {stats.same > 0 && ` · ${stats.same} identiques (noms propres, technologies ou pas encore traduits)`}
        {stats.missing > 0 && ` · ${stats.missing} élément${stats.missing > 1 ? 's' : ''} absent${stats.missing > 1 ? 's' : ''} de cette langue`}
      </p>
      <h3>Aligner la structure</h3>
      <p>
        Reprend les sections et éléments du {NAME[other]} (ajouts, suppressions, ordre). Les textes déjà
        traduits sont conservés ; les nouveaux éléments arrivent dans la langue source, à traduire.
        {dirty && ' Vos modifications non enregistrées sont reprises.'} Rien n’est publié avant un clic sur
        Publier.
      </p>
      <div className="versions-actions">
        <button type="button" onClick={onClose}>
          Fermer
        </button>
        <button
          type="button"
          className="primary"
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
