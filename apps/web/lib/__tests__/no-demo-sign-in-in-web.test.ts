import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative, sep } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * The web app signs people in through Supabase Auth and nothing else. The demo sign-in (the
 * persona table, its usernames and secret hashes, the fixed one-time code, the demo sessions and
 * tokens the demo API issues) belongs to the domestic demo API and its harness, and this census
 * fails if any of it is referenced from the web app's source or the shared packages, or if either
 * imports from the domestic demo packages.
 *
 * It is a census, not a sample: every source file under the roots below is read. The self-tests at
 * the bottom plant samples of each forbidden name in a scratch tree laid out like these roots and
 * prove the same walker and the same patterns find them, so a silent scan cannot pass as a clean
 * one.
 */

const WEB = join(__dirname, '../..');
const REPO = join(WEB, '../..');

/** Directories and single files, relative to the repository root. */
const ROOTS = [
  'apps/web/app',
  'apps/web/lib',
  'apps/web/components',
  'apps/web/config',
  'apps/web/packages',
  'apps/web/supabase/functions',
  'apps/web/scripts',
  'apps/web/proxy.ts',
  'apps/web/instrumentation.ts',
  'packages',
];

const SOURCE = /\.(?:ts|tsx|js|jsx|mjs|cjs)$/;
const SKIP_DIRS = new Set([
  'node_modules',
  '.next',
  'dist',
  'build',
  'coverage',
  '.turbo',
]);

/**
 * Case-insensitive, and tolerant of `_` or `-` between the words, so `demoSignIn`,
 * `DEMO_SIGN_IN`, `demo_sign_in` and `demo-sign-in` are all the same name here. The sign-in
 * pattern therefore also covers the demo API's `DEMO_SIGN_IN_PATHS` and `demo_sign_in_unavailable`.
 */
const FORBIDDEN: ReadonlyArray<{ name: string; pattern: RegExp }> = [
  { name: 'the field_personas table', pattern: /field_personas/i },
  { name: 'demo username', pattern: /demo[_-]?username/i },
  { name: 'demo secret hash', pattern: /demo[_-]?secret[_-]?hash/i },
  { name: 'demo one-time code', pattern: /demo[_-]?otp/i },
  { name: 'demo sign-in', pattern: /demo[_-]?sign[_-]?in/i },
  { name: 'demo code', pattern: /demo[_-]?code/i },
  { name: 'demo session lookup', pattern: /demo[_-]?session[_-]?for/i },
  { name: 'demo token', pattern: /demo[_-]?token/i },
  { name: 'demo auto-login', pattern: /demo[_-]?auto[_-]?login/i },
  {
    name: 'an import from the domestic demo packages',
    pattern:
      /(?:\bfrom\s*|\bimport\s*\(?\s*|\brequire\s*\(\s*)['"`][^'"`]*(?:domestic\/packages|demo-api|ui-harness)/i,
  },
];

/**
 * Exact (file, pattern) pairs that are allowed, never a whole file. The generated types mirror the
 * database, which has the persona table; domestic-roles.ts mirrors the persona enum as
 * FIELD_PERSONAS, which the case-insensitive table pattern matches by name only.
 */
const ALLOWED: ReadonlyArray<{ file: RegExp; name: string }> = [
  { file: /(?:^|\/)database\.types\.ts$/, name: 'the field_personas table' },
  {
    file: /^apps\/web\/lib\/domestic-roles\.ts$/,
    name: 'the field_personas table',
  },
];

const SELF = relative(REPO, __filename).split(sep).join('/');

function walk(dir: string, out: string[] = []): string[] {
  let entries: string[];
  try {
    if (statSync(dir).isFile()) {
      if (SOURCE.test(dir)) out.push(dir);
      return out;
    }
    entries = readdirSync(dir);
  } catch {
    return out;
  }
  for (const entry of entries) {
    if (SKIP_DIRS.has(entry)) continue;
    const full = join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) walk(full, out);
    else if (SOURCE.test(entry)) out.push(full);
  }
  return out;
}

type Hit = { file: string; line: number; name: string; text: string };

function namesIn(text: string): string[] {
  return FORBIDDEN.filter((f) => f.pattern.test(text)).map((f) => f.name);
}

function scan(
  base: string,
  roots: string[] = ROOTS,
): { files: string[]; hits: Hit[] } {
  const files = roots
    .flatMap((r) => walk(join(base, r)))
    .map((f) => relative(base, f).split(sep).join('/'));
  const hits: Hit[] = [];
  for (const file of files) {
    if (file === SELF) continue;
    const lines = readFileSync(join(base, file), 'utf8').split('\n');
    lines.forEach((text, i) => {
      for (const name of namesIn(text)) {
        if (ALLOWED.some((a) => a.name === name && a.file.test(file))) continue;
        hits.push({ file, line: i + 1, name, text: text.trim().slice(0, 160) });
      }
    });
  }
  return { files, hits };
}

describe('no demo sign-in in the web app or the shared packages', () => {
  const result = scan(REPO);

  it('reads a real tree, so an empty scan cannot pass as a clean one', () => {
    expect(result.files.length).toBeGreaterThan(300);
    for (const known of [
      'apps/web/lib/permissions.ts',
      'apps/web/lib/domestic-roles.ts',
      'packages/next/src/routes/index.ts',
      'packages/supabase/src/database.types.ts',
      'apps/web/proxy.ts',
      'apps/web/instrumentation.ts',
    ]) {
      expect(result.files, `${known} was not scanned`).toContain(known);
    }
  });

  it('finds no reference to the demo sign-in or the domestic demo packages', () => {
    expect(
      result.hits.map((h) => `${h.file}:${h.line} ${h.name}: ${h.text}`),
      'the web app must sign in through Supabase Auth only',
    ).toEqual([]);
  });
});

describe('the census bites (planted strings)', () => {
  /** Samples per pattern, in the spellings code actually uses, including the demo API's own names. */
  const planted: Record<string, string[]> = {
    'the field_personas table': [
      `await client.from('field_personas').select('*');`,
    ],
    'demo username': [
      `const u = row.demo_username;`,
      `const { demoUsername } = x;`,
    ],
    'demo secret hash': [
      `select demo_secret_hash from x`,
      `const h = demoSecretHash;`,
    ],
    'demo one-time code': [
      `const code = process.env.DEMO_OTP;`,
      `const c = demoOtp;`,
    ],
    'demo sign-in': [
      `export async function demoSignIn() {}`,
      `if (process.env.DEMO_SIGN_IN) {}`,
      `const on = demo_sign_in;`,
      `const paths = DEMO_SIGN_IN_PATHS;`,
      `return { error: 'demo_sign_in_unavailable' };`,
      `fetch('/api/demo-sign-in');`,
    ],
    'demo code': [`const { demo_code } = await r.json();`, `setDemoCode(x);`],
    'demo session lookup': [`const s = demoSessionFor(token);`],
    'demo token': [
      `const demoToken = r.access_token;`,
      `process.env.DEMO_TOKEN`,
    ],
    'demo auto-login': [
      `if (process.env.DEMO_AUTOLOGIN) {}`,
      `demoAutoLogin();`,
      `demo_auto_login`,
    ],
    'an import from the domestic demo packages': [
      `import { x } from '../../../domestic/packages/demo-api/server';`,
    ],
  };

  it('has planted samples for every forbidden pattern', () => {
    expect(Object.keys(planted).sort()).toEqual(
      FORBIDDEN.map((f) => f.name).sort(),
    );
  });

  it('matches each sample to exactly its own pattern', () => {
    for (const [name, samples] of Object.entries(planted)) {
      for (const text of samples) {
        expect(namesIn(text), text).toEqual([name]);
      }
    }
  });

  it('finds every sample through the same walker', () => {
    const dir = mkdtempSync(join(tmpdir(), 'no-demo-sign-in-'));
    try {
      const root = join(dir, 'apps/web/app/somewhere');
      mkdirSync(root, { recursive: true });
      const all = Object.entries(planted).flatMap(([name, samples]) =>
        samples.map((text) => ({ name, text })),
      );
      all.forEach(({ text }, i) => {
        writeFileSync(join(root, `planted-${i}.ts`), `// planted\n${text}\n`);
      });
      // a skipped directory is skipped, so the count below is exact
      mkdirSync(join(root, 'node_modules'), { recursive: true });
      writeFileSync(join(root, 'node_modules', 'ignored.ts'), 'demoSignIn();');

      const { files, hits } = scan(dir);
      expect(files).toHaveLength(all.length);
      expect(hits.map((h) => h.name).sort()).toEqual(
        all.map((a) => a.name).sort(),
      );
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('reaches every root, the single files included', () => {
    const dir = mkdtempSync(join(tmpdir(), 'no-demo-sign-in-'));
    try {
      for (const root of ROOTS) {
        const target = SOURCE.test(root)
          ? join(dir, root)
          : join(dir, root, 'deep/planted.ts');
        mkdirSync(join(target, '..'), { recursive: true });
        writeFileSync(target, `export const x = demoSignIn;\n`);
      }
      const { hits } = scan(dir);
      const expected = ROOTS.map((r) =>
        SOURCE.test(r) ? r : `${r}/deep/planted.ts`,
      );
      expect(hits.map((h) => h.file).sort()).toEqual(expected.sort());
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('catches the import forms people actually write', () => {
    const imp = FORBIDDEN.find((f) => f.name.startsWith('an import'))!.pattern;
    for (const text of [
      `import x from '@domestic/demo-api';`,
      `const m = await import("../domestic/packages/ui-harness/x");`,
      `const m = require('demo-api/server');`,
      `export { a } from '../../domestic/packages/actions';`,
      `import '../domestic/packages/ui-harness/styles.css';`,
    ]) {
      expect(imp.test(text), text).toBe(true);
    }
    // prose that names a domestic path is not an import
    expect(imp.test(`// see domestic/scripts/verify-slice-pattern.py`)).toBe(
      false,
    );
  });

  it('allows the persona mirror only for the table name, never for anything else in that file', () => {
    const dir = mkdtempSync(join(tmpdir(), 'no-demo-sign-in-'));
    try {
      mkdirSync(join(dir, 'apps/web/lib'), { recursive: true });
      writeFileSync(
        join(dir, 'apps/web/lib/domestic-roles.ts'),
        `export const FIELD_PERSONAS = [];\nexport const demoSignIn = 1;\n`,
      );
      const { hits } = scan(dir);
      expect(hits.map((h) => h.name)).toEqual(['demo sign-in']);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
