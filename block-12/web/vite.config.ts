import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    watch: { ignored: ['**/test-results/**', '**/playwright-report/**'] },
    proxy: {
      '/api': { target: 'http://127.0.0.1:3002', changeOrigin: false },
      '/media': { target: 'http://127.0.0.1:3002', changeOrigin: false },
      '/ws': { target: 'ws://127.0.0.1:3002', ws: true, changeOrigin: false },
    },
  },
});
