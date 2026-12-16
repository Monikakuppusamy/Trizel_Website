/**
 * TRZ-335 · the HTTP security headers every desk page is served with.
 *
 * One definition, used by the Vite dev server and by `vite preview` (vite.ops.config.ts), and the list whoever hosts
 * the built desk must serve too (docs/infra/01-devops.md). Kept free of browser and Vite globals so the config file
 * and the unit test can both import it.
 *
 * The content security policy allows only what the desk actually loads: its own scripts and styles, the brand fonts
 * from Google Fonts (ops.html), and network calls to its own origin (the API, proxied) and to the Supabase project
 * (the platform sign-in). No inline script, no eval, no framing by anyone. The dev server alone needs two
 * relaxations, both Vite's and both gone from a built page: an inline script and inline styles for hot reload, and
 * a websocket for the reload signal.
 */

export interface SecurityHeaderOptions {
  /** The Supabase project URL the desk signs in against (VITE_SUPABASE_URL); its origin is added to connect-src. */
  supabaseUrl?: string | undefined;
  /** The Vite dev server, which injects an inline script and styles and talks over a websocket. */
  dev?: boolean;
  /** Served over HTTPS: adds Strict-Transport-Security (meaningless, and ignored by browsers, over plain HTTP). */
  https?: boolean;
}

function originOf(url: string | undefined): string | null {
  if (!url) return null;
  try {
    const u = new URL(url);
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.origin : null;
  } catch {
    return null;
  }
}

export function contentSecurityPolicy({ supabaseUrl, dev = false }: SecurityHeaderOptions = {}): string {
  const supabase = originOf(supabaseUrl);
  const directives: Array<[string, string[]]> = [
    ['default-src', ["'self'"]],
    ['script-src', ["'self'", ...(dev ? ["'unsafe-inline'"] : [])]],
    ['style-src', ["'self'", ...(dev ? ["'unsafe-inline'"] : []), 'https://fonts.googleapis.com']],
    ['font-src', ["'self'", 'https://fonts.gstatic.com']],
    ['img-src', ["'self'", 'data:']],
    ['connect-src', ["'self'", ...(supabase ? [supabase] : []), ...(dev ? ['ws:', 'wss:'] : [])]],
    ['object-src', ["'none'"]],
    ['frame-src', ["'none'"]],
    ['frame-ancestors', ["'none'"]],
    ['base-uri', ["'self'"]],
    ['form-action', ["'self'"]],
  ];
  return directives.map(([name, values]) => `${name} ${values.join(' ')}`).join('; ');
}

export function securityHeaders(opts: SecurityHeaderOptions = {}): Record<string, string> {
  return {
    'Content-Security-Policy': contentSecurityPolicy(opts),
    'X-Frame-Options': 'DENY',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
    'Cross-Origin-Opener-Policy': 'same-origin',
    ...(opts.https ? { 'Strict-Transport-Security': 'max-age=31536000; includeSubDomains' } : {}),
  };
}
