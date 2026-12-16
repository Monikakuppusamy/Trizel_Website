/**
 * TRZ-335 · what the operations desk's build refuses, and the host header file it writes (src/shell/deskBuild.ts,
 * used by vite.ops.config.ts). Review of 7790336, points 3, 5 and 6.
 */
import { describe, it, expect } from 'vitest';
import { checkDeskBuildEnv, headersFile, secretKeyReason } from '../deskBuild';
import { securityHeaders } from '../securityHeaders';

const b64url = (s: string) => btoa(s).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
/** A key shaped like Supabase's legacy JWT keys. The signature is not checked, so any text will do. */
const jwtKey = (role: string) => `${b64url('{"alg":"HS256","typ":"JWT"}')}.${b64url(JSON.stringify({ iss: 'supabase', role }))}.sig`;
const URL_ = 'https://proj.supabase.co';

describe('the anon key slot refuses a secret key (point 5)', () => {
  it('refuses a service-role JWT and a sb_secret_ key, by name', () => {
    expect(secretKeyReason(jwtKey('service_role'))).toMatch(/service-role key/);
    expect(secretKeyReason('sb_secret_abc123')).toMatch(/secret key/);
  });

  it('accepts the anon JWT, a publishable key, and an empty value', () => {
    expect(secretKeyReason(jwtKey('anon'))).toBeNull();
    expect(secretKeyReason('sb_publishable_abc123')).toBeNull();
    expect(secretKeyReason(undefined)).toBeNull();
    expect(secretKeyReason('not-a-jwt')).toBeNull();
  });

  it('a secret key stops the dev server too, not only the build', () => {
    for (const command of ['serve', 'build'] as const) {
      expect(() => checkDeskBuildEnv({ mode: 'development', command, url: URL_, anonKey: jwtKey('service_role') })).toThrow(/service-role/);
    }
  });
});

describe('a production build needs both public values (point 6)', () => {
  it('fails, naming what is missing, instead of falling back to the demo sign-in', () => {
    expect(() => checkDeskBuildEnv({ mode: 'production', command: 'build', url: undefined, anonKey: undefined }))
      .toThrow(/VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY/);
    expect(() => checkDeskBuildEnv({ mode: 'production', command: 'build', url: URL_, anonKey: ' ' }))
      .toThrow(/needs VITE_SUPABASE_ANON_KEY;/);
  });

  it('builds with both set, and a demo bundle builds on purpose with --mode demo', () => {
    expect(() => checkDeskBuildEnv({ mode: 'production', command: 'build', url: URL_, anonKey: jwtKey('anon') })).not.toThrow();
    expect(() => checkDeskBuildEnv({ mode: 'demo', command: 'build', url: undefined, anonKey: undefined })).not.toThrow();
  });

  it('the dev server and preview still start without them (the demo sign-in)', () => {
    expect(() => checkDeskBuildEnv({ mode: 'development', command: 'serve', url: undefined, anonKey: undefined })).not.toThrow();
    expect(() => checkDeskBuildEnv({ mode: 'production', command: 'serve', url: undefined, anonKey: undefined })).not.toThrow();
  });
});

describe('the host header file (point 3)', () => {
  it('puts every header on every path, with the Supabase origin the bundle was built with', () => {
    const headers = securityHeaders({ supabaseUrl: URL_, https: true });
    const file = headersFile(headers);
    const lines = file.trim().split('\n');
    expect(lines[0]).toBe('/*');
    expect(lines).toHaveLength(Object.keys(headers).length + 1);
    expect(file).toContain(`  Content-Security-Policy: ${headers['Content-Security-Policy']}`);
    expect(file).toMatch(/connect-src 'self' https:\/\/proj\.supabase\.co;/);
    expect(file).toContain('  Strict-Transport-Security: max-age=31536000; includeSubDomains');
    expect(file).not.toMatch(/unsafe-inline|ws:/);
  });
});
