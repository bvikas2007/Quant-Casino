import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    proxy: {
      // Admin endpoints & socket MUST appear before /api so they route to port 3002
      '/api/organiser': {
        target: 'http://127.0.0.1:3002',
        changeOrigin: true,
      },
      '/organiser-socket': {
        target: 'http://127.0.0.1:3002',
        changeOrigin: true,
        ws: true,
      },
      '/api': {
        target: 'http://127.0.0.1:3001',
        changeOrigin: true,
      },
      '/socket.io': {
        target: 'http://127.0.0.1:3001',
        changeOrigin: true,
        ws: true,
      },
    },
  },
});
