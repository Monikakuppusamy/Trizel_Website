/**
 * TRZ-322 · a build of the desks carries no demo seat and no demo secret unless the dev server asked for them.
 *
 * Every desk's sign-in form used to start filled in with a demo seat (deepa/board, meena/invoice, priya/ops,
 * coastal/portal, ops/control), and the admin desk listed four more pairs, so a production build shipped them in
 * its JavaScript. They are now filled in only when Vite runs with TRIZEL_DEMO_SEATS=1 and in dev mode (demoSeats.ts).
 *
 * Several secrets are ordinary words that the desks also use for other things ('board' is a view name, 'portal' a
 * source), so searching one bundle for them proves nothing. This builds the six pages three times and compares:
 *   * seats on: TRIZEL_DEMO_SEATS=1 with NODE_ENV=development, the only build that may fill the forms in;
 *   * production: NODE_ENV=production, no opt-in;
 *   * forgot NODE_ENV: NODE_ENV=development with no opt-in, the build a misconfigured pipeline would make.
 * Every seat literal must be strictly rarer in the last two than in the first. A seat filled in unconditionally
 * appears equally often in all three, and fails.
 */
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

import { build } from 'vite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const root = resolve(__dirname, '..');
const pages = ['index', 'admin', 'fin', 'ops', 'portal', 'rpt'];
const outDirs: string[] = [];

/** Every username and secret a desk fills in, and the pairs the admin desk lists. */
const SEAT_LITERALS = ['"deepa"', '"board"', '"meena"', '"invoice"', '"priya"', '"ops"', '"coastal"', '"portal"', '"control"'];
const LISTED_PAIRS = ['deepa/board', 'raghav/ledger', 'priya/ops', 'ravi/pickup'];

function readAll(dir: string): string {
  return readdirSync(dir, { withFileTypes: true })
    .map((entry) => (entry.isDirectory() ? readAll(join(dir, entry.name)) : readFileSync(join(dir, entry.name), 'utf8')))
    .join('\n');
}

const count = (text: string, needle: string) => text.split(needle).length - 1;

async function buildDesks(env: { NODE_ENV: string; TRIZEL_DEMO_SEATS?: string }) {
  const outDir = mkdtempSync(join(tmpdir(), 'trz322-ui-harness-'));
  outDirs.push(outDir);
  const saved = { NODE_ENV: process.env.NODE_ENV, TRIZEL_DEMO_SEATS: process.env.TRIZEL_DEMO_SEATS };
  process.env.NODE_ENV = env.NODE_ENV;
  if (env.TRIZEL_DEMO_SEATS === undefined) delete process.env.TRIZEL_DEMO_SEATS;
  else process.env.TRIZEL_DEMO_SEATS = env.TRIZEL_DEMO_SEATS;

  try {
    // The config file is read fresh on every build, so demoSeatsDefine() sees the variables set above.
    await build({
      root,
      configFile: resolve(root, 'vite.config.ts'),
      logLevel: 'silent',
      mode: env.NODE_ENV,
      build: {
        outDir,
        emptyOutDir: true,
        rollupOptions: { input: Object.fromEntries(pages.map((page) => [page, resolve(root, `${page}.html`)])) },
      },
    });
  } finally {
    process.env.NODE_ENV = saved.NODE_ENV;
    if (saved.TRIZEL_DEMO_SEATS === undefined) delete process.env.TRIZEL_DEMO_SEATS;
    else process.env.TRIZEL_DEMO_SEATS = saved.TRIZEL_DEMO_SEATS;
  }

  return { outDir, bundle: readAll(outDir) };
}

let seatsOn = '';
let production = { outDir: '', bundle: '' };
let forgotNodeEnv = '';

beforeAll(async () => {
  seatsOn = (await buildDesks({ NODE_ENV: 'development', TRIZEL_DEMO_SEATS: '1' })).bundle;
  production = await buildDesks({ NODE_ENV: 'production' });
  forgotNodeEnv = (await buildDesks({ NODE_ENV: 'development' })).bundle;
}, 240_000);

afterAll(() => {
  for (const dir of outDirs) rmSync(dir, { recursive: true, force: true });
});

describe('the builds of the desks', () => {
  it('built every page', () => {
    const html = readdirSync(production.outDir).filter((name) => name.endsWith('.html')).sort();
    expect(html).toEqual(pages.map((page) => `${page}.html`).sort());
    expect(production.bundle.length).toBeGreaterThan(10_000);
  });

  it('fills the seats in when the dev server asks for them, so the comparison below can see them', () => {
    for (const literal of SEAT_LITERALS) expect(count(seatsOn, literal), literal).toBeGreaterThan(0);
    for (const pair of LISTED_PAIRS) expect(seatsOn.includes(pair), pair).toBe(true);
  });

  it.each([
    ['production', () => production.bundle],
    ['development without TRIZEL_DEMO_SEATS', () => forgotNodeEnv],
  ])('the %s build drops every seat literal the seats-on build carries', (_label, bundleOf) => {
    const bundle = bundleOf();

    for (const literal of SEAT_LITERALS) {
      expect(count(bundle, literal), `${literal} is not removed`).toBeLessThan(count(seatsOn, literal));
    }
    for (const pair of LISTED_PAIRS) expect(bundle.includes(pair), `"${pair}" is in the bundle`).toBe(false);
    for (const seat of ['deepa', 'meena', 'priya', 'coastal', 'raghav', 'ravi']) {
      expect(new RegExp(`["'\`]${seat}["'\`]`).test(bundle), `"${seat}" is in the bundle`).toBe(false);
    }
  });

  it('carries no fixed one-time code', () => {
    expect(production.bundle.includes('482913'), 'the fixed one-time code is in the production bundle').toBe(false);
  });
});
