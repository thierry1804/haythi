import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';

/**
 * Pagination côté client. `resetKey` ramène à la page 1 quand le filtre ou le tri change.
 * Retourne les éléments de la page courante et les props à passer à <Pagination />.
 */
export function usePaged<T>(items: T[], size: number, resetKey = '') {
  const [page, setPage] = useState(1);
  useEffect(() => setPage(1), [resetKey]);
  const pages = Math.max(1, Math.ceil(items.length / size));
  const current = Math.min(page, pages);
  const slice = useMemo(() => items.slice((current - 1) * size, current * size), [items, current, size]);
  return { slice, props: { page: current, pages, total: items.length, size, onPage: setPage } };
}

type Props = { page: number; pages: number; total: number; size: number; onPage: (page: number) => void };

/** Numéros affichés : première, dernière, et deux voisines de la page courante. */
function numbers(page: number, pages: number): (number | '…')[] {
  const keep = new Set([1, pages, page - 1, page, page + 1]);
  const out: (number | '…')[] = [];
  let last = 0;
  for (let n = 1; n <= pages; n++) {
    if (!keep.has(n)) continue;
    if (n - last > 1) out.push('…');
    out.push(n);
    last = n;
  }
  return out;
}

/** Barre de pagination ; n'affiche rien s'il n'y a qu'une page. */
export default function Pagination({ page, pages, total, size, onPage }: Props) {
  if (pages <= 1) return null;
  const from = (page - 1) * size + 1;
  const to = Math.min(page * size, total);
  return (
    <nav className="pagination" aria-label="Pagination">
      <span className="pagination-info" role="status">
        {from}–{to} sur {total}
      </span>
      <div className="pagination-pages">
        <button type="button" className="btn secondary btn-compact" disabled={page <= 1} onClick={() => onPage(page - 1)}>
          <ChevronLeft size={16} aria-hidden="true" />
          <span className="pagination-label">Précédent</span>
        </button>
        {numbers(page, pages).map((n, i) =>
          n === '…' ? (
            <span key={`gap-${i}`} className="pagination-gap" aria-hidden="true">
              …
            </span>
          ) : (
            <button
              key={n}
              type="button"
              className={`btn btn-compact${n === page ? '' : ' secondary'}`}
              aria-label={`Page ${n}`}
              aria-current={n === page ? 'page' : undefined}
              onClick={() => onPage(n)}
            >
              {n}
            </button>
          ),
        )}
        <button type="button" className="btn secondary btn-compact" disabled={page >= pages} onClick={() => onPage(page + 1)}>
          <span className="pagination-label">Suivant</span>
          <ChevronRight size={16} aria-hidden="true" />
        </button>
      </div>
    </nav>
  );
}
