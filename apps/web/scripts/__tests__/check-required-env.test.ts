import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

import { envKeys, isEnforced, missingSettings, selfTest } from '../check-required-env.mjs';

/**
 * TRZ-533: a staging or production build stops when a setting is missing, instead of `next build` filling it from a
 * tracked env file. The check runs before `next build`, so these pin what it requires and when.
 */

const APP_DIR = resolve(__dirname, '..', '..');

let dir: string | undefined;

afterEach(() => {
  if (dir) {
    rmSync(dir, { recursive: true, force: true });
    dir = undefined;
  }
});

function app(files: Record<string, string>) {
  dir = mkdtempSync(join(tmpdir(), 'trz-533-env-'));
  for (const [name, text] of Object.entries(files)) writeFileSync(join(dir, name), text);
  return dir;
}

describe('the keys a tracked env file would fill', () => {
  it('reads KEY= and export KEY= lines, never comments', () => {
    expect([...envKeys('A=1\n# B=2\nexport C=3\n\n  D = 4\nnot a line\n')].sort()).toEqual(['A', 'C', 'D']);
  });

  it('reads the production files for a production build and the test files for a test build', () => {
    const d = app({ '.env.production': 'PROD_ONLY=1\n', '.env.test': 'TEST_ONLY=1\n', '.env': 'BOTH=1\n' });
    expect(missingSettings(d, {}, 'production').required).toEqual(['BOTH', 'PROD_ONLY']);
    expect(missingSettings(d, {}, 'test').required).toEqual(['BOTH', 'TEST_ONLY']);
  });
});

describe('a missing setting', () => {
  it('is named when the environment leaves it unset or empty', () => {
    const d = app({ '.env.production': 'NEXT_PUBLIC_SUPABASE_URL=x\nNEXT_PUBLIC_SITE_URL=y\nCMS_CLIENT=z\n' });
    const { missing } = missingSettings(d, { NEXT_PUBLIC_SITE_URL: 'https://staging.example', CMS_CLIENT: '' }, 'production');
    expect(missing).toEqual(['CMS_CLIENT', 'NEXT_PUBLIC_SUPABASE_URL']);
  });

  it('is nothing when the environment sets every key', () => {
    const d = app({ '.env.production': 'A=1\nB=2\n' });
    expect(missingSettings(d, { A: 'a', B: 'b' }, 'production').missing).toEqual([]);
  });

  it('covers every key the repository\'s own .env.production carries, NEXT_PUBLIC_SUPABASE_URL among them', () => {
    const { required, missing } = missingSettings(APP_DIR, {}, 'production');
    expect(required).toContain('NEXT_PUBLIC_SUPABASE_URL');
    expect(required).toContain('NEXT_PUBLIC_SITE_URL');
    expect(missing).toEqual(required);
  });
});

describe('where it is enforced', () => {
  it('on Vercel, in CI and on request', () => {
    expect(isEnforced({ VERCEL: '1' })).toBe(true);
    expect(isEnforced({ CI: 'true' })).toBe(true);
    expect(isEnforced({ CI: '1' })).toBe(true);
    expect(isEnforced({ TRZ_REQUIRE_ENV: '1' })).toBe(true);
  });

  it('not on a developer machine', () => {
    expect(isEnforced({})).toBe(false);
    expect(isEnforced({ VERCEL: '0', CI: 'false' })).toBe(false);
  });
});

it('its self-test passes', () => {
  expect(selfTest()).toBe(0);
});
