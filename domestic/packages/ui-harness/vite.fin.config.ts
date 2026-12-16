/**
 * The finance harness · TRZ-FIN / TRZ-FIN2 (go-live criteria 3 and 4).
 *
 * Serves fin.html and proxies every data call to the lane's demo API on 8794 (nerv/SESSIONS.md
 * rule 4), so the screens run against the REAL schema through real authenticated sessions with RLS
 * in force - no mock, no fixture layer. Its own port (5277) and its own config, so the ops (5273),
 * portal (5274), reports (5275) and admin (5276) harnesses are untouched.
 */
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

import { demoSeatsDefine } from './demoSeats';

// 8792, not 8794: 8794 is TRZ-RPT's. One port per lane (nerv/SESSIONS.md rule 4) — the reason
// being that lanes kill each other's servers, and a shared default is how that happens.
// One demo API process serves every lane's routes, so pointing this at another lane's port
// with TRIZEL_FIN_API works; the DEFAULT is what must not collide.
const API = process.env.TRIZEL_FIN_API ?? 'http://127.0.0.1:8792';

export default defineConfig({
  root: __dirname,
  plugins: [react()],
  define: demoSeatsDefine(),
  server: {
    port: 5277,
    open: '/fin.html',
    // Regex keys (Vite treats a leading ^ as RegExp): a bare '/fin' prefix would also swallow
    // /fin.html, the page itself, and proxy it to the API - which answers 426, not the app.
    proxy: {
      '^/fin/': API,
      '^/cfg/': API,
      '^/auth/': API,
      '^/version$': API,
      // spec/finance-desk-invoice-document.md: the finance UI's client now calls the existing
      // GET /doc/lr/:lrId/documents and GET /doc/documents/:id/file routes — unproxied, they
      // silently fell through to this harness's own SPA fallback (200, index.html) instead of
      // reaching the demo API, which is a materially different failure than "the API refused."
      '^/doc/': API,
      // The raise-invoice form picks a customer from the same reference list the ops desk uses. Anchored
      // so that ONLY this one read crosses over: the ops harness's other routes stay unreachable from here.
      '^/ops/reference$': API,
    },
  },
  build: { outDir: 'dist-fin', rollupOptions: { input: `${__dirname}/fin.html` } },
});
