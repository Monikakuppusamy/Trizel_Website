/**
 * The administration harness · TRZ-PLT (AT-PLTX-005, AT-WEBQ-013, AT-SVC-010, AT-COM-006).
 *
 * Serves admin.html and proxies every data call to the lane's demo API on 8797 (nerv/SESSIONS.md
 * wave-5 port allocation), so the screens run against the REAL schema through real authenticated
 * sessions with RLS in force - including migration 064's permission-gated policies. No mock, no
 * fixture layer: a screen that says "only an admin may change this" is being told so by the
 * database, not by itself.
 */
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

import { demoSeatsDefine } from './demoSeats';

const API = process.env.TRIZEL_PLT_API ?? 'http://127.0.0.1:8797';

export default defineConfig({
  root: __dirname,
  plugins: [react()],
  define: demoSeatsDefine(),
  server: {
    port: 5276,
    open: '/admin.html',
    // Regex keys (Vite treats a leading ^ as RegExp): a bare '/plt' prefix would also swallow
    // /admin.html's own assets under some paths, and would proxy the page itself to the API.
    proxy: {
      '^/plt/': API,
      '^/cfg/': API,
      '^/rol/': API,          // TRZ-ROL · AT-PLT-013 (one line, the shared-file rule)
      '^/flt/': API,          // TRZ-FLT · AT-OPS-015 (one line, the shared-file rule)
      '^/cus/': API,          // TRZ-CUS · AT-COM-002 / AT-COM-003 (one line, the shared-file rule)
      '^/rpt/': API,
      '^/auth/': API,
      '^/version$': API,
    },
  },
  build: { outDir: 'dist-admin', rollupOptions: { input: `${__dirname}/admin.html` } },
});
