import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

function adminSpaFallbackPlugin() {
  return {
    name: 'admin-spa-fallback',
    configureServer(server) {
      server.middlewares.use((req, _res, next) => {
        const url = req.url || '/';
        const isAsset =
          url.startsWith('/api') ||
          url.startsWith('/src') ||
          url.startsWith('/@') ||
          url.startsWith('/node_modules') ||
          /\.[a-zA-Z0-9]+(\?.*)?$/.test(url);
        if (!isAsset) {
          req.url = '/admin.html';
        }
        next();
      });
    }
  };
}

export default defineConfig({
  plugins: [react(), adminSpaFallbackPlugin()],
  server: {
    port: 5174,
    strictPort: true,
    proxy: {
      '/api': {
        target: 'http://localhost:5000',
        changeOrigin: true
      }
    }
  },
  build: {
    outDir: 'dist-admin',
    emptyOutDir: true,
    rollupOptions: {
      input: 'admin.html'
    }
  }
});
