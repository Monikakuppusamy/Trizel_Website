/**
 * TRZ-335 · the desk pages' security headers (src/shell/securityHeaders.ts).
 */
import { describe, it, expect } from 'vitest';
import { contentSecurityPolicy, securityHeaders } from '../securityHeaders';

const directives = (csp: string) => Object.fromEntries(csp.split('; ').map((d) => { const [k, ...v] = d.split(' '); return [k, v]; }));

describe('content security policy', () => {
  it('a built page allows no inline script, no eval, no framing, and calls only itself and the Supabase project', () => {
    const d = directives(contentSecurityPolicy({ supabaseUrl: 'https://proj.supabase.co/' }));
    expect(d['script-src']).toEqual(["'self'"]);
    expect(d['connect-src']).toEqual(["'self'", 'https://proj.supabase.co']);
    expect(d['frame-ancestors']).toEqual(["'none'"]);
    expect(d['object-src']).toEqual(["'none'"]);
    expect(d['style-src']).toEqual(["'self'", 'https://fonts.googleapis.com']);
    expect(d['font-src']).toEqual(["'self'", 'https://fonts.gstatic.com']);
    expect(JSON.stringify(d)).not.toMatch(/unsafe-eval|unsafe-inline|\*/);
  });

  it('only the dev server gets the inline script, inline styles and websocket hot reload needs', () => {
    const d = directives(contentSecurityPolicy({ dev: true }));
    expect(d['script-src']).toContain("'unsafe-inline'");
    expect(d['connect-src']).toEqual(["'self'", 'ws:', 'wss:']);
  });

  it('ignores a Supabase URL that is not http(s)', () => {
    expect(directives(contentSecurityPolicy({ supabaseUrl: 'javascript:alert(1)' }))['connect-src']).toEqual(["'self'"]);
  });
});

describe('security headers', () => {
  it('sets the framing, sniffing, referrer, permissions and opener headers, and HSTS only over HTTPS', () => {
    const h = securityHeaders();
    expect(h['X-Frame-Options']).toBe('DENY');
    expect(h['X-Content-Type-Options']).toBe('nosniff');
    expect(h['Referrer-Policy']).toBe('strict-origin-when-cross-origin');
    expect(h['Cross-Origin-Opener-Policy']).toBe('same-origin');
    expect(h['Permissions-Policy']).toContain('camera=()');
    expect(h['Strict-Transport-Security']).toBeUndefined();
    expect(securityHeaders({ https: true })['Strict-Transport-Security']).toMatch(/max-age=31536000/);
  });
});
