/**
 * TRZ-322 · demo sign-in and the network simulator answer only when the launcher opts in (TRIZEL_DEMO_MODE=1, outside
 * production), and no fixed one-time code is left in the demo API.
 */
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

import { DEMO_ONLY_PATHS, DEMO_SIGN_IN_PATHS, demoSessionFor, demoSignInEnabled, isDemoOnlyPath, isDemoSignInPath, newOtpCode } from './demoSignIn';

describe('demo sign-in', () => {
  it('is off unless the launcher opts in, whatever NODE_ENV says', () => {
    expect(demoSignInEnabled({})).toBe(false);
    expect(demoSignInEnabled({ NODE_ENV: 'development' })).toBe(false);
    expect(demoSignInEnabled({ NODE_ENV: 'test', TRIZEL_DEMO_MODE: 'true' })).toBe(false);
  });

  it('is off in production even when the launcher opts in', () => {
    expect(demoSignInEnabled({ NODE_ENV: 'production', TRIZEL_DEMO_MODE: '1' })).toBe(false);
  });

  it('is on when the clean room or a walkthrough opts in', () => {
    expect(demoSignInEnabled({ TRIZEL_DEMO_MODE: '1' })).toBe(true);
    expect(demoSignInEnabled({ NODE_ENV: 'test', TRIZEL_DEMO_MODE: '1' })).toBe(true);
  });

  it('covers every route that signs someone in through field_personas', () => {
    expect([...DEMO_SIGN_IN_PATHS].sort()).toEqual(['/auth/login', '/auth/otp/request', '/auth/otp/select', '/auth/otp/verify']);
    expect(isDemoSignInPath('/auth/login')).toBe(true);
    expect(isDemoSignInPath('/auth/refresh')).toBe(false);
    expect(isDemoSignInPath('/version')).toBe(false);
  });

  it('treats the network simulator as demo-only too', () => {
    expect(isDemoOnlyPath('/debug/net')).toBe(true);
    expect(isDemoOnlyPath('/auth/otp/request')).toBe(true);
  });

  it('treats the demo session refresh as demo-only (TRZ-334): it renews nothing but a demo session', () => {
    expect(isDemoOnlyPath('/auth/refresh')).toBe(true);
    expect([...DEMO_ONLY_PATHS].sort()).toEqual(['/auth/login', '/auth/otp/request', '/auth/otp/select', '/auth/otp/verify', '/auth/refresh', '/debug/net']);
    expect(isDemoOnlyPath('/auth/logout')).toBe(false);
    expect(isDemoOnlyPath('/auth/me')).toBe(false);
  });
});

describe('the one-time code', () => {
  it('is six digits and drawn fresh, never 000000', () => {
    const codes = new Set(Array.from({ length: 200 }, () => newOtpCode({})));

    for (const code of codes) expect(code).toMatch(/^[1-9]\d{5}$/);
    expect(codes.size).toBeGreaterThan(150);
  });

  it('takes DEMO_OTP for a scripted walkthrough, only in demo mode', () => {
    expect(newOtpCode({ TRIZEL_DEMO_MODE: '1', DEMO_OTP: '135790' })).toBe('135790');
    expect(newOtpCode({ DEMO_OTP: '135790' })).not.toBe('135790');
    expect(newOtpCode({ NODE_ENV: 'production', TRIZEL_DEMO_MODE: '1', DEMO_OTP: '135790' })).not.toBe('135790');
  });

  it('has no fixed value left in the demo API source', () => {
    const server = readFileSync(resolve(__dirname, 'server.ts'), 'utf8');

    expect(server).not.toMatch(/['"]482913['"]/);
    expect(server).not.toMatch(/DEMO_OTP\s*\?\?/);
  });

});

describe('a demo bearer token (TRZ-334)', () => {
  // The demo session store lives in the server's memory, so a server started with demo mode off never holds a demo
  // token and an HTTP test cannot tell whether the lookup is guarded. These two check the guard itself, in process.
  const store = new Map([['at_1_abcd1234', { user_id: 'u1' }]]);

  it('opens a session from the store only in demo mode, even when the store holds the token', () => {
    expect(demoSessionFor(store, 'at_1_abcd1234', true)).toEqual({ user_id: 'u1' });
    expect(demoSessionFor(store, 'at_1_abcd1234', false)).toBeUndefined();
    expect(demoSessionFor(store, 'at_9_unknown00', true)).toBeUndefined();
  });

  it('is how the demo API resolves every protected request, with the demo-mode switch passed in', () => {
    const server = readFileSync(resolve(__dirname, 'server.ts'), 'utf8');

    expect(server).toMatch(/let sess = demoSessionFor\(sessions, at, DEMO_MODE\);/);
    expect(server).toMatch(/^const DEMO_MODE = demoSignInEnabled\(\);$/m);
    // No other read of the store by the request's bearer: sessions.get is only allowed in /auth/logout, which ends
    // sessions and opens none.
    const reads = server.match(/sessions\.get\([^)]*\)/g) ?? [];
    expect(reads).toEqual(['sessions.get(bearer)']);
  });
});

describe('the demo API process', () => {
  // The server is started for real. The refusal comes before any query, so the database it is pointed at does not need
  // to exist: a route that got past the refusal would fail on the connection instead, with a 500, which is how the
  // demo-mode case below proves the route was reached.
  async function startOnce(env: Record<string, string>, port: number) {
    const tsx = resolve(__dirname, '../../node_modules/.bin/tsx');
    const child = spawn(tsx, [resolve(__dirname, 'server.ts')], {
      env: { PATH: process.env.PATH ?? '', PORT: String(port), TRIZEL_TEST_DB: 'trz322_no_such_database', ...env },
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    try {
      await new Promise<void>((ready, failed) => {
        const timer = setTimeout(() => failed(new Error('the demo API did not start')), 20_000);
        child.stdout.on('data', (chunk: Buffer) => {
          if (chunk.toString().includes('demo API on')) { clearTimeout(timer); ready(); }
        });
        child.on('exit', (code) => { clearTimeout(timer); failed(new Error(`the demo API exited with ${code}`)); });
      });
    } catch (error) {
      // Never leave a half-started server holding the worker open.
      child.kill('SIGKILL');
      throw error;
    }

    return { base: `http://127.0.0.1:${port}`, stop: () => child.kill() };
  }

  async function start(env: Record<string, string>) {
    // Far from the clean room's own demo API port (18800-19800), which may be running in the same pass. A port another
    // process took makes the server exit, so try a few before giving up.
    let lastError: unknown;
    for (let attempt = 0; attempt < 4; attempt++) {
      try {
        return await startOnce(env, 38000 + Math.floor(Math.random() * 900));
      } catch (error) {
        lastError = error;
      }
    }
    throw lastError;
  }

  const post = (base: string, path: string, body: object) =>
    fetch(base + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

  const demoOnlyCalls = [
    ['/auth/login', { username: 'priya', password: 'ops' }],
    ['/auth/otp/request', { phone: '+919840012345' }],
    ['/auth/otp/verify', { phone: '+919840012345', code: '123456' }],
    ['/auth/otp/select', { selection_token: 'x', account_id: 'y' }],
    ['/auth/refresh', { refresh_token: 'rt_1_abcd1234' }],
    ['/debug/net', { latencyMs: 60_000, dropRate: 1 }],
  ] as const;

  it.each([
    ['in a production build, even when asked for', { NODE_ENV: 'production', TRIZEL_DEMO_MODE: '1' }],
    ['when NODE_ENV and the opt-in are both left unset', {}],
    ['in development without the opt-in', { NODE_ENV: 'development' }],
  ])('refuses every demo-only route %s', async (_label, env) => {
    const api = await start(env);

    try {
      for (const [path, body] of demoOnlyCalls) {
        const response = await post(api.base, path, body);

        expect(response.status, path).toBe(404);
        expect((await response.json()).error, path).toBe('demo_sign_in_unavailable');
      }
    } finally {
      api.stop();
    }
  });

  it('answers 503 auth_unavailable with a fixed message, and no URL, when the signing keys cannot be fetched (TRZ-334)', async () => {
    // SUPABASE_URL points at a closed local port, so the key set fetch is refused at once and nothing leaves the host.
    const project = 'http://127.0.0.1:1';
    const api = await start({ NODE_ENV: 'test', SUPABASE_URL: project });
    const b64 = (v: object) => Buffer.from(JSON.stringify(v)).toString('base64url');
    const token = `${b64({ alg: 'ES256', typ: 'JWT', kid: 'key-1' })}.${b64({ sub: '11111111-2222-4333-8444-555555555555' })}.c2ln`;

    try {
      const response = await fetch(`${api.base}/changes?cursor=0`, { headers: { 'x-contract-version': '2', authorization: `Bearer ${token}` } });
      const text = await response.text();

      expect(response.status).toBe(503);
      expect(JSON.parse(text)).toEqual({ error: 'auth_unavailable', message: 'Sign-in cannot be checked right now. Try again shortly.' });
      expect(text).not.toContain('127.0.0.1');
      expect(text).not.toContain('jwks');
    } finally {
      api.stop();
    }
  });

  it('reaches the demo sign-in route and the simulator when the launcher opts in', async () => {
    const api = await start({ NODE_ENV: 'test', TRIZEL_DEMO_MODE: '1' });

    try {
      const response = await post(api.base, '/auth/login', { username: 'priya', password: 'ops' });

      expect(response.status).not.toBe(404);

      const net = await post(api.base, '/debug/net', { latencyMs: 0, dropRate: 0 });
      expect(net.status).toBe(200);
    } finally {
      api.stop();
    }
  });
});
