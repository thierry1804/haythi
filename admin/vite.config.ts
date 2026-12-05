import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// En dev, l'API Express (server/) tourne sur 8787 par défaut ; on la proxifie
// pour rester same-origin (cookies de session + CSRF).
export default defineConfig({
  plugins: [react()],
  // Les composants du site (../src) doivent partager le React de l'admin.
  resolve: { dedupe: ['react', 'react-dom'] },
  build: { rollupOptions: { input: ['index.html', 'editor.html'] } },
  server: {
    port: 5174,
    fs: { allow: ['..'] },
    proxy: {
      '/api': process.env.VITE_API_PROXY ?? 'http://127.0.0.1:8787',
    },
  },
});
