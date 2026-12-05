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
    style.textContent = css;
    target.head.appendChild(style);
    return () => style.remove();
  }, [target]);
  return <>{children}</>;
}
