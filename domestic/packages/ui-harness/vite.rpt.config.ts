/**
 * The reports harness · TRZ-RPT (go-live criterion 5).
 *
 * Serves rpt.html and proxies every data call to the lane's demo API on 8794 (nerv/SESSIONS.md
 * rule 4), so the screens run against the REAL schema through real authenticated sessions with RLS
 * in force - no mock, no fixture layer. Separate from vite.ops.config.ts so the other lanes'
 * harnesses are untouched.
 */
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

import { demoSeatsDefine } from './demoSeats';

const API = process.env.TRIZEL_RPT_API ?? 'http://127.0.0.1:8794';

export default defineConfig({
  root: __dirname,
  plugins: [react()],
  define: demoSeatsDefine(),
  server: {
    port: 5275,
    open: '/rpt.html',
    // Regex keys (Vite treats a leading ^ as RegExp): a bare '/rpt' prefix would also swallow
    // /rpt.html, the page itself, and proxy it to the API - which answers 426, not the app.
    proxy: {
      '^/rpt/': API,
      '^/auth/': API,
      '^/version$': API,
    },
  },
  build: { outDir: 'dist-rpt', rollupOptions: { input: `${__dirname}/rpt.html` } },
});
