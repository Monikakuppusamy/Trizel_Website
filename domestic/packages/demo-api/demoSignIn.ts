/**
 * TRZ-322 · demo sign-in belongs to demo mode, and demo mode is something a launcher asks for.
 *
 * The demo API signs field staff in two ways that exist only for walkthroughs: a username and secret checked against
 * field_personas.demo_secret_hash, and a phone number with a one-time code this server issues itself. On the platform
 * both are Supabase Auth (the one Trizel sign-in, and Supabase phone auth with an India-DLT SMS provider, DEC-19). So:
 *   * demo mode is on only when the launcher sets TRIZEL_DEMO_MODE=1 and NODE_ENV is not production. Anything else,
 *     including NODE_ENV left unset, is off: an inherited or forgotten variable cannot turn demo sign-in on. With demo
 *     mode off, every demo sign-in route, the demo session refresh (/auth/refresh, TRZ-334) and the /debug/net switch
 *     answer 404 and sign nobody in, and a demo bearer token is never looked up (demoSessionFor);
 *   * the one-time code is drawn fresh for every request. There is no fixed code in the source. DEMO_OTP still sets one
 *     for a scripted walkthrough, and only in demo mode.
 * The clean room (scripts/cleanroom-verify.sh) and the evidence recipes set TRIZEL_DEMO_MODE=1 when they start the server.
 */
import { randomInt } from 'node:crypto';

type Env = Record<string, string | undefined>;

/** The routes that sign someone in through field_personas, and the network simulator a walkthrough uses. */
export const DEMO_SIGN_IN_PATHS = ['/auth/login', '/auth/otp/request', '/auth/otp/verify', '/auth/otp/select'] as const;
/** Plus /auth/refresh (TRZ-334): it signs nobody in, but it only ever renews a demo session, so it goes with them. */
export const DEMO_ONLY_PATHS = [...DEMO_SIGN_IN_PATHS, '/auth/refresh', '/debug/net'] as const;

export function demoSignInEnabled(env: Env = process.env): boolean {
  return env.TRIZEL_DEMO_MODE === '1' && env.NODE_ENV !== 'production';
}

export function isDemoSignInPath(pathname: string): boolean {
  return (DEMO_SIGN_IN_PATHS as readonly string[]).includes(pathname);
}

/** True for every path that exists only in demo mode: the sign-in routes, the demo refresh and /debug/net. */
export function isDemoOnlyPath(pathname: string): boolean {
  return (DEMO_ONLY_PATHS as readonly string[]).includes(pathname);
}

/**
 * TRZ-334 · the demo session a bearer token names, looked up ONLY in demo mode. With demo mode off the in-memory store is
 * never consulted, so no demo token can open a session whatever the store holds. server.ts resolves every protected
 * request's bearer through this function (demoSignIn.test.ts checks that it does).
 */
export function demoSessionFor<S>(sessions: ReadonlyMap<string, S>, token: string, demoMode: boolean): S | undefined {
  return demoMode ? sessions.get(token) : undefined;
}

/** A six-digit code, 100000 to 999999, new for every request. */
export function newOtpCode(env: Env = process.env): string {
  if (demoSignInEnabled(env) && env.DEMO_OTP) {
    return env.DEMO_OTP;
  }

  return String(randomInt(100_000, 1_000_000));
}
