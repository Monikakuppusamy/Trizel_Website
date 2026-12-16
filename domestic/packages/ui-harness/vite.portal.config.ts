/**
 * The customer portal harness · TRZ-PORTAL (go-live criterion 4).
 *
 * Serves portal.html and proxies every data call to the lane's demo API on 8791, so the screens run
 * against the REAL schema through real authenticated CUSTOMER sessions with RLS in force. Separate
 * from vite.ops.config.ts (8790) and vite.config.ts so the three harnesses never share a port.
 */
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

import { demoSeatsDefine } from './demoSeats';

const API = process.env.TRIZEL_PORTAL_API ?? 'http://127.0.0.1:8791';

export default defineConfig({
  root: __dirname,
  plugins: [react()],
  define: demoSeatsDefine(),
  server: {
    port: 5274,
    open: '/portal.html',
    // Regex keys (Vite reads a leading ^ as RegExp): a bare '/portal' prefix would swallow
    // /portal.html, the page itself, and proxy it to the API - which answers 426, not the app.
    proxy: {
      '^/portal/': API,
      '^/auth/': API,
      '^/version$': API,
    },
  },
  build: { outDir: 'dist-portal', rollupOptions: { input: `${__dirname}/portal.html` } },
});
