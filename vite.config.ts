import path from 'path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
    server: {
      port: 3000,
      host: true,
      strictPort: true,
      // HMR WebSocket flapped every ~1s on the target Windows setup —
      // likely OneDrive touching files, antivirus, a stale service worker,
      // or an extension killing the connection. Disabled so the app runs
      // stable; use F5 to reload after code edits. Re-enable once the
      // underlying cause is identified.
      hmr: false,
    },
    plugins: [react()],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      }
    }
});
