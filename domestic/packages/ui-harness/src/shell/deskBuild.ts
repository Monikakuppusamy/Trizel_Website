/**
 * TRZ-335 · what the operations desk's build refuses, and the header files it writes for its host.
 *
 * Used by vite.ops.config.ts and by its unit test, so kept free of Vite and of Node-only globals.
 *
 *   - The anon key is baked into the bundle, so a SECRET key put there by mistake would ship to every browser. The
 *     build refuses a key whose payload says `role: service_role` and a key in Supabase's newer secret format
 *     (`sb_secret_...`). Checked for every command, the dev server included.
 *   - A production build without both public values used to fall back to the demo sign-in without a word. It now
 *     fails. A demo bundle is still possible, on purpose, with `--mode demo`.
 *   - The security headers are written next to the bundle at build time (`security-headers.json` and a `_headers`
 *     file in the format Netlify and Cloudflare Pages read), from the Supabase URL the bundle was built with. `vite
 *     preview` serves that file, so the policy it shows is the one that was built, not one recomputed at start-up.
 */

export class DeskBuildError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DeskBuildError';
  }
}

/** The `role` claim of a JWT-shaped key, or null when the key is not a JWT or its payload cannot be read. */
function jwtRole(key: string): string | null {
  const parts = key.split('.');
  if (parts.length !== 3) return null;
  try {
    const part = parts[1]!;
    const json = atob(part.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(part.length / 4) * 4, '='));
    const role = (JSON.parse(json) as { role?: unknown }).role;
    return typeof role === 'string' ? role : null;
  } catch {
    return null;
  }
}

/** Why this value must not be the desk's anon key, or null when it may be. */
export function secretKeyReason(anonKey: string | undefined): string | null {
  const key = (anonKey ?? '').trim();
  if (!key) return null;
  if (key.startsWith('sb_secret_')) return 'VITE_SUPABASE_ANON_KEY is a Supabase secret key (sb_secret_...). Use the publishable or anon key.';
  if (jwtRole(key) === 'service_role') return 'VITE_SUPABASE_ANON_KEY is a service-role key. Use the anon key: whatever is set here ships to every browser.';
  return null;
}

export interface DeskBuildEnv {
  /** Vite's mode: 'production' for a plain `vite build`, 'development' for `vite`, or what `--mode` named. */
  mode: string;
  /** 'build' or 'serve' (`vite` and `vite preview`). */
  command: 'build' | 'serve';
  url: string | undefined;
  anonKey: string | undefined;
}

/** Throws a DeskBuildError when this configuration must not be built or served. */
export function checkDeskBuildEnv({ mode, command, url, anonKey }: DeskBuildEnv): void {
  const secret = secretKeyReason(anonKey);
  if (secret) throw new DeskBuildError(secret);
  const missing = [!url?.trim() && 'VITE_SUPABASE_URL', !anonKey?.trim() && 'VITE_SUPABASE_ANON_KEY'].filter(Boolean);
  if (command === 'build' && mode === 'production' && missing.length > 0) {
    throw new DeskBuildError(
      `A production build of the operations desk needs ${missing.join(' and ')}; without them the desk would fall back to `
      + 'the demo sign-in. Set them, or build a demo bundle on purpose with --mode demo.',
    );
  }
}

/** The headers as a `_headers` file (Netlify, Cloudflare Pages): every path of the built desk gets the full set. */
export function headersFile(headers: Record<string, string>): string {
  return ['/*', ...Object.entries(headers).map(([name, value]) => `  ${name}: ${value}`), ''].join('\n');
}
