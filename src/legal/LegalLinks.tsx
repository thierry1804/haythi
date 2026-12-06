import { useEffect, useState } from 'react';
import { useI18n, type Lang } from '../i18n';
import { LEGAL_PATHS, LEGAL_TYPES, type LegalType } from './paths';

type Index = Record<Lang, { type: LegalType; title: string }[]>;

let pending: Promise<Index | null> | null = null;

/** Documents publiés par langue ; une seule requête par chargement de page. */
function loadLegalIndex(): Promise<Index | null> {
  pending ??= fetch('/api/legal')
    .then((res) => (res.ok ? res.json() : null))
    .then((body) => (body?.documents ? (body.documents as Index) : null))
    .catch(() => null);
  return pending;
}

/**
 * Rangée de liens vers les documents légaux publiés. Rien n'est rendu (ni côté serveur,
 * ni tant qu'aucun document n'est publié) : le pied de page reste identique.
 */
export default function LegalLinks({ className = '' }: { className?: string }) {
  const { lang } = useI18n();
  const [index, setIndex] = useState<Index | null>(null);

  useEffect(() => {
    let alive = true;
    void loadLegalIndex().then((i) => alive && setIndex(i));
    return () => {
      alive = false;
    };
  }, []);

  const docs = (index?.[lang] ?? []).filter((d) => LEGAL_TYPES.includes(d.type));
  if (!docs.length) return null;

  return (
    <nav
      className={`max-w-7xl mx-auto mt-8 pt-6 border-t border-outline-variant/10 flex flex-wrap gap-x-6 gap-y-3 ${className}`}
      aria-label={lang === 'FR' ? 'Informations légales' : 'Legal information'}
    >
      {docs.map((d) => (
        <a
          key={d.type}
          href={LEGAL_PATHS[d.type]}
          className="font-label text-[10px] tracking-widest uppercase text-white/40 hover:text-tertiary transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-tertiary"
        >
          {d.title}
        </a>
      ))}
    </nav>
  );
}
