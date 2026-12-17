import path from 'path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
    server: {
      port: 3000,
      // Bind to all interfaces so http://localhost:3000 AND http://127.0.0.1:3000
      // both work — browser storage is per-origin, so staying on localhost
      // keeps any previously-saved data (receipts, payments, invoices)
      // reachable. HMR below is still pinned to IPv4 explicitly to stop
      // the WebSocket reconnect loop that Windows IPv6-vs-IPv4 flapping
      // causes.
      host: true,
      strictPort: true,
      hmr: {
        host: '127.0.0.1',
        port: 3000,
        protocol: 'ws',
      },
    },
    plugins: [react()],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      }
    }
});
