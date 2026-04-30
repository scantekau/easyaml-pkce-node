import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      '/auth': 'http://localhost:3003',
      '/api': 'http://localhost:3003',
      '/settings': 'http://localhost:3003',
      '/webhooks': 'http://localhost:3003',
    },
  },
});
