/** Entrée du bundle de pré-rendu, exécuté par l'API (voir server/src/site.js). */
import { StrictMode } from 'react';
import { renderToString } from 'react-dom/server';
import App from './App.tsx';
import type { PublishedPages } from './content/published';

// Gabarit du même build : les noms d'assets et le rendu restent cohérents.
export { default as template } from '../dist/index.html?raw';

export function render(published: PublishedPages): string {
  return renderToString(
    <StrictMode>
      <App published={published} />
    </StrictMode>,
  );
}
