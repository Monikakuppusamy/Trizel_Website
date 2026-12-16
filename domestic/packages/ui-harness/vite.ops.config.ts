/**
 * The ops desktop harness · TRZ-WEB-OPS.
 *
 * Serves ops.html and proxies every data call to the lane's demo API on 8790, so the screens run
 * against the REAL schema through real authenticated sessions with RLS in force — no mock, no
 * fixture layer. Separate from vite.config.ts so the FIN lane's PORegister harness is untouched.
 *
 * TRZ-335 · the operations desk as product:
 *   - platform sign-in when VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY are set (an .env.local beside this file, or
 *     the environment); without them the desk keeps the demo sign-in;
 *   - the security headers in src/shell/securityHeaders.ts on every page, from `vite` and from `vite preview`
 *     (port 5274, which serves the built dist-ops/ exactly as a host would, with the strict policy);
 *   - a build writes the same headers next to the bundle (dist-ops/security-headers.json and dist-ops/_headers) from
 *     the values it was built with, and preview serves that file, so the host and preview send the policy that was
 *     built (src/shell/deskBuild.ts);
 *   - the build refuses a secret key in VITE_SUPABASE_ANON_KEY, and a production build without both public values
 *     (a demo bundle is built on purpose with --mode demo).
 */
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

import { demoSeatsDefine } from './demoSeats';
import { checkDeskBuildEnv, headersFile } from './src/shell/deskBuild';
import { securityHeaders } from './src/shell/securityHeaders';

const OUT_DIR = 'dist-ops';
const BUILT_HEADERS = resolve(__dirname, OUT_DIR, 'security-headers.json');

/**
 * Writes the headers the host must send next to the bundle, from the Supabase URL this build was given:
 * `security-headers.json` (read back by `vite preview`, and by any host config that wants the exact values) and
 * `_headers` (read as-is by Netlify and Cloudflare Pages). Over HTTPS, so Strict-Transport-Security is included.
 */
function hostHeaders(headers: Record<string, string>): Plugin {
  return {
    name: 'trizel-desk-host-headers',
    apply: 'build',
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'security-headers.json', source: `${JSON.stringify(headers, null, 2)}\n` });
      this.emitFile({ type: 'asset', fileName: '_headers', source: headersFile(headers) });
    },
  };
}

/** What the last build wrote, so preview serves the policy that was built; computed afresh only if there is none. */
function builtHeaders(fallback: Record<string, string>): Record<string, string> {
  if (!existsSync(BUILT_HEADERS)) return fallback;
  return JSON.parse(readFileSync(BUILT_HEADERS, 'utf8')) as Record<string, string>;
}

const API = process.env.TRIZEL_OPS_API ?? 'http://127.0.0.1:8790';

// Regex keys (Vite treats a leading ^ as RegExp): a bare '/ops' prefix would also swallow
// /ops.html, the page itself, and proxy it to the API — which answers 426, not the app.
const proxy = {
  '^/ops/': API,
  '^/svc/': API,          // TRZ-OPS10 · AT-DECA-003, the pre-alert reader
  '^/com/': API,          // TRZ-MONEY · AT-FIN-023 / AT-DECA-004, the money panel
  '^/auth/': API,
  '^/changes(\\?.*)?$': API,
  '^/version$': API,
};

export default defineConfig(({ mode, command }) => {
  const env = { ...loadEnv(mode, __dirname, 'VITE_'), ...process.env };
  const supabaseUrl = env.VITE_SUPABASE_URL;
  // Refuses a secret key in the anon slot (any command) and a production build without both public values.
  checkDeskBuildEnv({ mode, command, url: supabaseUrl, anonKey: env.VITE_SUPABASE_ANON_KEY });
  const forHost = securityHeaders({ supabaseUrl, https: true });
  return {
    root: __dirname,
    plugins: [react(), hostHeaders(forHost)],
    define: demoSeatsDefine(),
    server: {
      port: 5273,
      open: '/ops.html',
      headers: securityHeaders({ supabaseUrl, dev: true }),
      proxy,
    },
    preview: {
      port: 5274,
      open: '/ops.html',
      headers: builtHeaders(securityHeaders({ supabaseUrl })),
      proxy,
    },
    build: { outDir: OUT_DIR, rollupOptions: { input: `${__dirname}/ops.html` } },
  };
});
