#!/usr/bin/env node
/**
 * TRZ-533 · a staging or production build stops when a setting is missing, instead of reading it from a tracked env file.
 *
 * `next build` loads `.env` and `.env.production` from apps/web and fills every key the real environment does not set.
 * Two of those files are tracked in git, so a Vercel project that forgot a setting does not fail: it builds with the
 * value in the repository. `apps/web/.env.production` carries 16 keys, NEXT_PUBLIC_SUPABASE_URL and
 * NEXT_PUBLIC_SITE_URL among them, and every NEXT_PUBLIC_ value is inlined into the bundle at build time, so a
 * staging project missing one would ship pointing wherever the tracked file points.
 *
 * This runs BEFORE `next build` (package.json `build` and `build:prod`), in a plain node process, so process.env is the
 * real environment and nothing has been read from a file yet. Where it is enforced (on Vercel, in CI, or when
 * TRZ_REQUIRE_ENV=1) every key a tracked env file for the build's mode would fill must be set and non-empty in the
 * real environment, or the build fails naming the keys. It never prints a value. On a developer's machine it is not
 * enforced, so a local `pnpm build` still uses the files as before.
 *
 * The env files themselves are Sai's reserved path and are not touched here.
 *
 *   node scripts/check-required-env.mjs            # the build's mode, production
 *   node scripts/check-required-env.mjs --self-test
 */
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/** The files `next build` loads for each mode, in the order Next.js reads them, less the `.local` ones git ignores. */
export const ENV_FILES_BY_MODE = {
  production: ['.env.production', '.env'],
  test: ['.env.test', '.env'],
  development: ['.env.development', '.env'],
};

/** The key names a dotenv file sets: `KEY=...` or `export KEY=...`, comments and blank lines skipped. Values are never read out. */
export function envKeys(text) {
  const keys = new Set();
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const m = /^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=/.exec(line);
    if (m) keys.add(m[1]);
  }
  return keys;
}

/** Enforced on Vercel, in CI, or on request; never on a developer's machine by default. */
export function isEnforced(env) {
  return env.VERCEL === '1' || env.CI === 'true' || env.CI === '1' || env.TRZ_REQUIRE_ENV === '1';
}

/**
 * { files, required, missing } for the app directory `appDir`: the env files present for `mode`, the keys they would
 * fill, and those the real environment `env` leaves unset or empty. Sorted.
 */
export function missingSettings(appDir, env, mode = 'production') {
  const files = (ENV_FILES_BY_MODE[mode] ?? ENV_FILES_BY_MODE.production).filter((f) => existsSync(join(appDir, f)));
  const required = new Set();
  for (const f of files) {
    for (const k of envKeys(readFileSync(join(appDir, f), 'utf8'))) required.add(k);
  }
  const missing = [...required].filter((k) => env[k] === undefined || env[k] === '').sort();
  return { files, required: [...required].sort(), missing };
}

export function selfTest() {
  const cases = [
    ['KEY=1', ['KEY']],
    ['export KEY=1', ['KEY']],
    ['# KEY=1', []],
    ['  KEY = spaced', ['KEY']],
    ['KEY=a=b\nOTHER=', ['KEY', 'OTHER']],
    ['not a line', []],
  ];
  const bad = cases.filter(([text, want]) => JSON.stringify([...envKeys(text)].sort()) !== JSON.stringify(want));
  const enforced = [
    [{ VERCEL: '1' }, true],
    [{ CI: 'true' }, true],
    [{ TRZ_REQUIRE_ENV: '1' }, true],
    [{}, false],
    [{ VERCEL: '0', CI: 'false' }, false],
  ].filter(([env, want]) => isEnforced(env) !== want);
  return bad.length + enforced.length;
}

function main() {
  if (process.argv[2] === '--self-test') {
    const failed = selfTest();
    console.log(failed ? `check-required-env self-test: ${failed} failed` : 'check-required-env self-test: passed');
    process.exit(failed ? 1 : 0);
  }
  const appDir = resolve(fileURLToPath(new URL('.', import.meta.url)), '..');
  const mode = process.env.NODE_ENV === 'test' ? 'test' : 'production';
  const { files, required, missing } = missingSettings(appDir, process.env, mode);
  if (!isEnforced(process.env)) {
    console.log(`check-required-env: not enforced on this machine (no VERCEL, CI or TRZ_REQUIRE_ENV); ${required.length} keys would be filled from ${files.join(', ') || 'no file'}.`);
    return;
  }
  if (missing.length) {
    console.error(
      `check-required-env (TRZ-533): ${missing.length} setting(s) missing from this build's environment, which ` +
        `${files.join(' and ')} would otherwise fill from the repository:\n  ${missing.join('\n  ')}\n` +
        'Set each one in the environment (the Vercel project settings for this environment) and build again.',
    );
    process.exit(1);
  }
  console.log(`check-required-env: all ${required.length} settings the tracked env files carry are set in the environment.`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
