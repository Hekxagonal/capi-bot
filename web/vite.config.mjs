import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const api = 'http://127.0.0.1:3000';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    strictPort: true,
    proxy: Object.fromEntries(
      ['/api', '/auth', '/oauth', '/mcp', '/.well-known'].map((caminho) => [caminho, api]),
    ),
  },
  // antd and the charts are large on purpose; each page loads only what it uses.
  build: { chunkSizeWarningLimit: 2000 },
});
