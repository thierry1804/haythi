import { StrictMode } from 'react';
import { createRoot, hydrateRoot } from 'react-dom/client';
import App from './App.tsx';
import { readEmbeddedPages } from './content/published';
import { legalTypeOfPath } from './legal/paths';
import './index.css';

const root = document.getElementById('root')!;
const app = (
  <StrictMode>
    <App published={readEmbeddedPages()} />
  </StrictMode>
);

const legalType = legalTypeOfPath(window.location.pathname);

if (legalType) {
  // Page légale (/mentions-legales…) : rendu client, jamais d'hydratation de l'accueil pré-rendu.
  root.textContent = '';
  void import('./legal/LegalPage').then(({ default: LegalPage }) => createRoot(root).render(<LegalPage type={legalType} />));
} else if (root.firstElementChild) {
  // Page pré-rendue : on reprend le HTML en place. Sinon rendu client complet.
  hydrateRoot(root, app);
} else createRoot(root).render(app);
