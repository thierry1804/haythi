import { fileURLToPath } from 'node:url';
import site from '../tailwind.config.js';

// Même thème que le site public, pour un aperçu fidèle dans l'éditeur.
const sources = fileURLToPath(new URL('../src/components/**/*.tsx', import.meta.url));

export default { ...site, content: [sources.replace(/\\/g, '/')] };
