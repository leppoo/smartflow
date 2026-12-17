import path from 'path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
    server: {
      port: 3000,
      // Force IPv4 explicitly. On Windows, `localhost` can resolve to ::1
      // (IPv6) in the browser while Vite binds 127.0.0.1 (IPv4) — the
      // initial HTTP connect works via fallback but the HMR WebSocket's
      // keepalives fail, which looks like a once-per-second reconnect loop
      // and triggers phantom HMR module reloads in the client.
      host: '127.0.0.1',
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
