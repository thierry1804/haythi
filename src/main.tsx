import { StrictMode } from 'react';
import { createRoot, hydrateRoot } from 'react-dom/client';
import App from './App.tsx';
import { readEmbeddedPages } from './content/published';
import './index.css';

const root = document.getElementById('root')!;
const app = (
  <StrictMode>
    <App published={readEmbeddedPages()} />
  </StrictMode>
);

// Page pré-rendue : on reprend le HTML en place. Sinon rendu client complet.
if (root.firstElementChild) hydrateRoot(root, app);
else createRoot(root).render(app);
