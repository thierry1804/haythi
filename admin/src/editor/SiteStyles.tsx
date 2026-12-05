import { useEffect, type ReactNode } from 'react';
import css from '../../../src/index.css?inline';

/**
 * Styles du site injectés dans le seul aperçu : chargés dans la page de
 * l'éditeur, ils rendaient son interface illisible.
 */
export default function SiteStyles({ target, children }: { target?: Document; children: ReactNode }) {
  useEffect(() => {
    if (!target) return;
    const style = target.createElement('style');
    // Un premier clic sélectionne ou saisit l'élément pour le déplacer ; le texte
    // ne se modifie qu'une fois l'élément sélectionné.
    style.textContent = `${css}
[data-part] [contenteditable] { pointer-events: none !important; }
[data-part][data-selected] [contenteditable] { pointer-events: auto !important; }`;
    target.head.appendChild(style);
    // Dans l'aperçu, un clic sélectionne : il ne suit pas les liens.
    const stay = (e: Event) => {
      if ((e.target as Element).closest?.('a')) e.preventDefault();
    };
    target.addEventListener('click', stay, true);
    return () => {
      style.remove();
      target.removeEventListener('click', stay, true);
    };
  }, [target]);
  return <>{children}</>;
}
