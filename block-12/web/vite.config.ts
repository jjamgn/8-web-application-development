import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';

export default defineConfig({
  plugins: [react()],
  server: {
    fs: { allow: [fileURLToPath(new URL('.', import.meta.url)), fileURLToPath(new URL('../contracts', import.meta.url))] },
    watch: { ignored: ['**/test-results/**', '**/playwright-report/**'] },
    proxy: {
      '/api': { target: process.env.BLOCK12_TEST_API_TARGET || 'http://127.0.0.1:3002', changeOrigin: false },
      '/media': { target: process.env.BLOCK12_TEST_API_TARGET || 'http://127.0.0.1:3002', changeOrigin: false },
      '/ws': { target: process.env.BLOCK12_TEST_API_TARGET || 'ws://127.0.0.1:3002', ws: true, changeOrigin: false },
    },
  },
});
