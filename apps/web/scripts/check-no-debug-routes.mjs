#!/usr/bin/env node
/**
 * TRZ-315: debug and test routes must not ship.
 *
 * Walks the routable part of apps/web/app and fails when a route segment is named for debugging,
 * testing or seeding, e.g. `api/debug-vendor-access`, `api/test/...` or `rate-cards/test-query`,
 * or when a `preview` or `previews` segment appears anywhere outside PREVIEW_ALLOWLIST. It runs
 * before every `next build` (see package.json) and in CI
 * (`.github/workflows/no-debug-routes.yml`, built to run on every pull request), so such a route fails the
 * build instead of reaching production.
 *
 * A segment is percent-decoded (each run of escapes, repeatedly until stable, at most 10 rounds, so
 * `%5Fdebug` is read as `_debug`) and rejected if a stray `%` remains or it has an ASCII control
 * character. It is then normalised (NFKC), stripped of invisible format characters (zero-width
 * space, soft hyphen), and rejected outright when any non-ASCII character is left, because
 * look-alike letters can spell a debug name. It is split into words on camelCase boundaries,
 * letter/digit boundaries and every other character, and the whole segment is also squashed
 * (separators removed), so `deBug`, `de-bug`, `de.bug` and `te-st` are read as one word. Each word
 * is matched on its stem, including joined words: `debug`, `debugging`, `selftest`, `unittest`,
 * `e2etest`, `v2test`, `1seed`, `reseed`, `devtools`, `scratchpad`, `sample`, `fixtures`, `dummy`,
 * `fake`, `stub`, `tmp`, `temp`, `diagnostics`, `smoke`, `mockup` and `playground` fail, while
 * `latest`, `attestation`, `contest`, `testimonials`, `e2ee`, `templates`, `diagram` and
 * `stubborn` pass (see ALLOWED_TEST_WORDS). `tester`, `seeded` and `test-drive` stay blocked.
 *
 * Private folders (a raw name starting with `_`: `_lib`, `__tests__`) are not routable in the App
 * Router and are skipped, which is where test helpers belong. `%5F` makes a routable folder, so
 * it is not skipped.
 *
 * Also a finding: a symlink anywhere in the app tree (it would be walked by Next but not by this
 * check), and a Pages Router or `src/app` directory beside `app/` (apps/web/pages,
 * apps/web/src/pages, apps/web/src/app), none of which this check scans.
 *
 * Not covered: static files under `public/`, and the build command Vercel runs.
 *
 * Usage: node scripts/check-no-debug-routes.mjs [appDir]
 *        node scripts/check-no-debug-routes.mjs --self-test
 */
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Real words that contain "test" and must not be flagged. Removed from a word before it is
 * searched for "test", so a joined name (`latesttest`) still fails on what is left.
 */
export const ALLOWED_TEST_WORDS = [
  'latest',
  'contest',
  'protest',
  'attest',
  'detest',
  'greatest',
  'fastest',
  'shortest',
  'smartest',
  'cutest',
  'sweetest',
  'lightest',
  'hottest',
  'wettest',
  'fittest',
  'fattest',
  'flattest',
  'neatest',
  'tightest',
  'straightest',
  'intestin',
  'testimon',
  'testament',
  'testif',
  'testosterone',
];

/**
 * The only `preview` folders that are real features, as paths relative to app/ with `/`
 * separators. Anything else named preview or previews fails.
 */
export const PREVIEW_ALLOWLIST = ['api/admin/documents/[id]/preview'];

const ALLOWED_TEST_WORDS_RE = new RegExp(ALLOWED_TEST_WORDS.join('|'), 'g');

/**
 * Real words that contain a blocked stem and must not be flagged, removed before the stem is
 * searched for. `e2ee` is end-to-end encryption. `tester`, `testers`, `test-drive` and `seeded` stay
 * blocked on purpose: no real route here needs them.
 */
const ALLOWED_E2E_RE = /e2ee/g;

/** Checks on one lower-case word. Each is a stem, so joined words are caught. */
const WORD_CHECKS = [
  (w) => w.includes('debug'),
  (w) => w.includes('dbg'),
  (w) => w.replace(ALLOWED_TEST_WORDS_RE, '').includes('test'),
  (w) => w.includes('seed'),
  (w) => w.replace(ALLOWED_E2E_RE, '').includes('e2e'),
  (w) => w.includes('mock'),
  (w) => w.includes('sandbox') || w.includes('playground') || w.includes('scratch'),
  (w) => w.includes('sample'),
  (w) => w.includes('fixture'),
  (w) => w.includes('dummy'),
  (w) => w.includes('fake'),
  (w) => w.includes('tmp'),
  (w) => w.includes('smoke'),
  // stub, but not stubborn
  (w) => /^stub(?!born)/.test(w),
  // temp as a word of its own or a stem of tempfile and the like; templates and temperature pass
  (w) => /^temps?$/.test(w) || /^temp(file|dir|data|page|route|api|test)/.test(w),
  // diag, diagnostic(s); diagram and diagonal pass
  (w) => /^diag(?!ram|onal)/.test(w),
  // `dev` alone, or as a stem of devtools, devmode, devdata and the like. `developer`, `device` pass.
  (w) =>
    /^devs?$/.test(w) ||
    /^dev(tool|mode|env|only|panel|page|route|helper|util|login|auth|debug|seed|mock|data|api|reset|setup)/.test(w) ||
    /.dev$/.test(w),
];

/**
 * The same stems, anchored at the START of a run of consecutive fragments joined together. This is
 * how a name split across a separator or a case change is read: `de-bug`, `deBug`, `te-st`, `se-ed`,
 * `pre-view`, `d-e-b-u-g`, `TesT`, `e-2-e` (`preview` is checked separately, below). A stem has to begin where a fragment begins, so two
 * ordinary words do not make one across their boundary: `update-status` is not "test" (the match
 * would start inside `update`), `use-education` is not "seed", `app-review` and `markup-review` are
 * not "preview", `page-2-edit` and `phase-2-estimate` are not "e2e".
 */
const START_CHECKS = [
  (s) => s.startsWith('debug'),
  (s) => /^test(?!imon|ament|if|osterone)/.test(s),
  (s) => s.startsWith('seed'),
  (s) => s.startsWith('e2e') && !s.startsWith('e2ee'),
  (s) => /^(mock|sandbox|playground|scratch|sample|fixture|dummy|fake|tmp|smoke)/.test(s),
  (s) => /^stub(?!born)/.test(s),
  (s) => /^temps?$/.test(s) || /^temp(file|dir|data|page|route|api|test)/.test(s),
  (s) => /^diag(?!ram|onal)/.test(s),
  (s) =>
    /^devs?$/.test(s) ||
    /^dev(tool|mode|env|only|panel|page|route|helper|util|login|auth|debug|seed|mock|data|api|reset|setup)/.test(s),
];

/**
 * `dbg` split into fragments that together are exactly `dbg` (`d-b-g`, `db-g`). Not `db-grants`:
 * a match here has to end where a fragment ends as well, because `dbg` is short enough to turn up
 * across the boundary of two ordinary words.
 */
function fragmentsSpellDbg(fragments) {
  for (let i = 0; i < fragments.length; i++) {
    let joined = '';

    for (let j = i; j < fragments.length; j++) {
      joined += fragments[j];

      if (joined === 'dbg') {
        return true;
      }

      if (!'dbg'.startsWith(joined)) {
        break;
      }
    }
  }

  return false;
}

/** Decoded text for one round: each run of %XX escapes as UTF-8, or byte by byte if it is not. */
function decodeRound(value) {
  return value.replace(/(?:%[0-9A-Fa-f]{2})+/g, (run) => {
    try {
      return decodeURIComponent(run);
    } catch {
      return run.replace(/%([0-9A-Fa-f]{2})/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
    }
  });
}

const DECODE_ROUNDS = 10;

/**
 * Percent-decodes until the value stops changing. Returns the value and a problem if the segment
 * is still changing after DECODE_ROUNDS rounds, or a stray `%` is left (a malformed escape).
 */
function decode(segment) {
  let value = segment;

  for (let round = 0; round < DECODE_ROUNDS; round++) {
    const next = decodeRound(value);

    if (next === value) {
      return value.includes('%')
        ? { value, problem: 'has a malformed percent-escape (a stray "%" is left after decoding)' }
        : { value };
    }

    value = next;
  }

  return { value, problem: 'is percent-encoded too many times' };
}

/** The decoded segment as the router will see it, NFKC-normalised, invisible characters removed. */
function normalise(decoded) {
  return decoded.normalize('NFKC').replace(/\p{Cf}/gu, '');
}

/**
 * The pieces of a normalised segment, all lower-case. `words` are the single words (split on
 * camelCase, digits and punctuation, with and without a split at letter/digit boundaries, so `e2e`
 * stays one word and `v2test`, `2test` and `1seed` also come out as v, 2, test). `runs` are what the
 * fragments make when joined from each fragment to the end (`de`, `bug` gives `debug` and `bug`),
 * and `fragments` are the fragments in order.
 */
function segmentParts(value) {
  const camel = value
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .replace(/([0-9])([A-Z][a-z])/g, '$1 $2')
    .toLowerCase();

  const split = (text) => text.split(/[^a-z0-9]+/).filter(Boolean);
  const fragments = split(camel);
  const apart = split(camel.replace(/([a-z])([0-9])/g, '$1 $2').replace(/([0-9])([a-z])/g, '$1 $2'));
  const runs = fragments.map((_, i) => fragments.slice(i).join(''));

  return { words: [...new Set([...fragments, ...apart])], runs, fragments };
}

/**
 * Why one folder name is rejected, or null if it is fine. `previewAllowed` is true when the folder
 * is on PREVIEW_ALLOWLIST.
 */
export function segmentProblem(segment, previewAllowed = false) {
  if (segment.startsWith('_')) {
    return null;
  }

  const decoded = decode(segment);

  if (decoded.problem) {
    return decoded.problem;
  }

  // Compared by code point rather than with a /[\x00-\x1f]/ class, which ESLint's no-control-regex refuses.
  if ([...decoded.value].some((ch) => ch.codePointAt(0) < 0x20 || ch.codePointAt(0) === 0x7f)) {
    return 'has an ASCII control character';
  }

  const value = normalise(decoded.value);

  if ([...value].some((ch) => ch.codePointAt(0) > 0x7f)) {
    return 'has a non-ASCII character (look-alike letters can hide a debug name); use ASCII only';
  }

  const { words, runs, fragments } = segmentParts(value);

  if (
    words.some((word) => WORD_CHECKS.some((check) => check(word))) ||
    runs.some((run) => START_CHECKS.some((check) => check(run))) ||
    fragmentsSpellDbg(fragments)
  ) {
    return 'is named for debugging, testing, seeding or sample data';
  }

  if (!previewAllowed && (words.some((word) => word.includes('preview')) || runs.some((run) => run.startsWith('preview')))) {
    return 'is a preview route (only the allow-listed preview routes may ship)';
  }

  return null;
}

/** Whether one folder name is rejected. A preview segment counts unless `previewAllowed`. */
export function isForbiddenSegment(segment, previewAllowed = false) {
  return segmentProblem(segment, previewAllowed) !== null;
}

/**
 * Why a folder path relative to the app directory (split on `/`, and on `\\` only where that is the
 * platform separator, so a folder named with a backslash on POSIX is one segment, as in the walk) is
 * rejected, or null. The walk stops at a private folder, as the router does.
 */
export function pathProblem(path) {
  const segments = path.split(sep === '\\' ? /[\\/]/ : '/').filter(Boolean);

  for (let i = 0; i < segments.length; i++) {
    if (segments[i].startsWith('_')) {
      return null;
    }

    const prefix = segments.slice(0, i + 1).join('/');
    const problem = segmentProblem(segments[i], PREVIEW_ALLOWLIST.includes(prefix));

    if (problem) {
      return `"${segments[i]}" ${problem}`;
    }
  }

  return null;
}

export function isForbiddenPath(path) {
  return pathProblem(path) !== null;
}

/**
 * Every offending folder under appDir, as { path, reason } with paths relative to appDir. Symlinks
 * are findings in themselves: Next follows them and this walk does not.
 */
export function findProblems(appDir) {
  const found = [];

  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.name.startsWith('_')) {
        continue;
      }

      const path = join(dir, entry.name);
      const rel = relative(appDir, path);

      if (entry.isSymbolicLink()) {
        found.push({ path: rel, reason: 'is a symlink; the app tree must not contain symlinks' });
        continue;
      }

      if (!entry.isDirectory()) {
        continue;
      }

      const problem = segmentProblem(entry.name, PREVIEW_ALLOWLIST.includes(rel.split(sep).join('/')));

      if (problem) {
        found.push({ path: rel, reason: problem });
        // Report the outermost offending folder only.
        continue;
      }

      walk(path);
    }
  };

  walk(appDir);

  return found.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
}

/** Every routable folder under appDir that is rejected, as paths relative to appDir. */
export function findDebugRoutes(appDir) {
  return findProblems(appDir).map((problem) => problem.path);
}

/**
 * Router directories beside app/ that this check does not scan. Returned relative to the web
 * package root (the parent of appDir). The check fails if any exists.
 */
export function findUnscannedRouterDirs(appDir) {
  const webRoot = resolve(appDir, '..');

  return ['pages', join('src', 'pages'), join('src', 'app')].filter((dir) =>
    existsSync(join(webRoot, dir)),
  );
}

/** Folder paths (relative to app/) the check must reject. Used by `--self-test`. */
export const SELF_TEST_BLOCKED = [
  'api/debug-vendor-access',
  'api/test/usage-alert',
  'api/test-usage-limits',
  'home/[account]/rate-cards/test-query',
  'api/debugVendor',
  'api/debugging',
  'api/testing',
  'api/test.json',
  'api/%5Fdebug',
  'api/%255Fdebug',
  'api/seed',
  'api/e2e',
  'api/dbg',
  'api/dev',
  // joined words and digits
  'api/selftest',
  'api/unittest',
  'api/smoketest',
  'api/e2etest',
  'api/v2test',
  'api/2test',
  'api/1seed',
  'api/v1seed',
  'api/reseed',
  'api/devtools',
  'api/devmode',
  'api/scratchpad',
  'api/testy',
  // preview, anywhere
  'preview',
  '(marketing)/preview',
  'preview/option1',
  'landing/preview',
  'marketing/preview/option1',
  '(marketing)/landing/preview',
  'previews/option1',
  'p/preview',
  '[slug]/preview',
  // Unicode: Cyrillic look-alikes, invisible characters, and their percent-encoded forms
  'api/d' + String.fromCodePoint(0x435) + 'bug',
  'api/%D0%B5bug',
  'api/te' + String.fromCodePoint(0x455) + 't',
  'api/de' + String.fromCodePoint(0x200B) + 'bug',
  'api/de%E2%80%8Bbug',
  'api/te' + String.fromCodePoint(0xAD) + 'st',
  'api/te%C2%ADst',
  'api/%D0%B5nv',
  // squashed form: case, separators and escapes that split a word
  'api/deBug',
  'api/de-bug',
  'api/de_bug',
  'api/de.bug',
  'api/de%5Fbug',
  'api/de bug',
  'api/te-st',
  'api/se-ed',
  'api/TesT',
  'api/de\\bug',
  'api/pre-view',
  'api/d-e-b-u-g',
  'api/e-2-e',
  'api/DE-BUG',
  // ASCII control characters
  'api/de\x00bug',
  'api/de%00bug',
  'api/te\x1fst',
  'api/te\x7fst',
  // malformed or over-nested escapes
  'api/%64ebug%',
  'api/%64%65bug%',
  'api/%64ebug%G',
  'api/%25252564ebug',
  'api/' + '%' + '25'.repeat(11) + '64ebug',
  // sample data and other throwaway names
  'api/sample',
  'api/sampleData',
  'api/fixture',
  'api/fixtures',
  'api/dummy',
  'api/fake',
  'api/stub',
  'api/tmp',
  'api/temp',
  'api/diag',
  'api/diagnostics',
  'api/diagnostic',
  'api/smoke',
  'api/mockdata',
  'api/mockup',
  'api/mockapi',
  'api/devdata',
  'api/devapi',
  'api/devreset',
  'api/devsetup',
  'api/mysandbox',
  'api/playgroundx',
  'api/previewpage',
  'api/landingpreview',
];

/** Folder paths (relative to app/) the check must accept. Used by `--self-test`. */
export const SELF_TEST_ALLOWED = [
  '(marketing)/demo',
  'api/admin/documents/[id]/preview',
  '(marketing)/testimonials',
  'api/invoices/__tests__',
  'home/[account]/_lib/_debug',
  'api/latest',
  'api/attestation',
  'api/contest',
  'api/protest',
  'api/devices',
  'api/developer',
  'rate-cards',
  'api/e2ee',
  'api/rate-card-templates',
  'api/download-template',
  'api/temperature',
  'api/diagram',
  'api/diagonal',
  'api/stubborn',
  'api/example',
  // two ordinary words that spell a stem across their boundary
  'api/update-status',
  'api/updateStatus',
  'api/quote-status',
  'api/estimate-status',
  'api/invite-staff',
  'api/create-step',
  'api/complete-step',
  'api/delete-stage',
  'api/write-stats',
  'api/route-stats',
  'api/date-start',
  'api/close-editor',
  'api/use-education',
  'api/house-edits',
  'api/db-grants',
  'api/phase-2-estimate',
  'api/page-2-edit',
  'api/setup-review',
  'api/app-review',
  'api/group-reviews',
  'api/markup-review',
];

/**
 * Proves the check can fire before its silence is trusted: every blocked path is rejected, every
 * allowed path is accepted, and the folder walk reports a debug route, a symlink and a Pages Router
 * directory planted in a scratch tree. Returns the list of failures.
 */
export function selfTest() {
  const failures = [];

  for (const path of SELF_TEST_BLOCKED) {
    if (!isForbiddenPath(path)) {
      failures.push(`should be blocked but passed: ${path}`);
    }
  }

  for (const path of SELF_TEST_ALLOWED) {
    if (isForbiddenPath(path)) {
      failures.push(`should be allowed but was blocked: ${path}`);
    }
  }

  const root = mkdtempSync(join(tmpdir(), 'check-no-debug-routes-'));

  try {
    const appDir = join(root, 'app');

    for (const file of [
      'app/api/%5Fdebug/route.ts',
      'app/preview/option1/page.tsx',
      'app/landing/preview/page.tsx',
      'app/api/invoices/route.ts',
      'app/api/admin/documents/[id]/preview/route.ts',
      'pages/index.tsx',
      'linked-target/route.ts',
    ]) {
      const path = join(root, file);
      mkdirSync(join(path, '..'), { recursive: true });
      writeFileSync(path, '');
    }

    if (sep === '/') {
      // A folder whose name contains a backslash is one segment on POSIX, here and in pathProblem.
      mkdirSync(join(appDir, 'api', 'de\\bug'), { recursive: true });
    }

    symlinkSync(join(root, 'linked-target'), join(appDir, 'api', 'harmless'), 'dir');

    const found = findDebugRoutes(appDir).join(',');
    const expected = [
      join('api', '%5Fdebug'),
      ...(sep === '/' ? [join('api', 'de\\bug')] : []),
      join('api', 'harmless'),
      join('landing', 'preview'),
      'preview',
    ].join(',');

    if (found !== expected) {
      failures.push(`walk found "${found}", expected "${expected}"`);
    }

    if (findUnscannedRouterDirs(appDir).join(',') !== 'pages') {
      failures.push('a pages/ directory beside app/ was not reported');
    }
  } finally {
    rmSync(root, { recursive: true, force: true });
  }

  return failures;
}

function runSelfTest() {
  const failures = selfTest();

  if (failures.length > 0) {
    console.error('check-no-debug-routes: self-test FAILED:');

    for (const failure of failures) {
      console.error(`  - ${failure}`);
    }

    process.exit(1);
  }

  console.log(
    `check-no-debug-routes: self-test passed (${SELF_TEST_BLOCKED.length} blocked, ${SELF_TEST_ALLOWED.length} allowed, 1 walk).`,
  );
}

function main() {
  if (process.argv[2] === '--self-test') {
    runSelfTest();

    return;
  }

  const here = fileURLToPath(new URL('.', import.meta.url));
  const appDir = resolve(process.argv[2] ?? join(here, '..', 'app'));
  const problems = findProblems(appDir);
  const routerDirs = findUnscannedRouterDirs(appDir);

  if (problems.length === 0 && routerDirs.length === 0) {
    console.log(
      'check-no-debug-routes: no debug or test routes in the app tree.',
    );
    return;
  }

  console.error(
    'check-no-debug-routes: debug and test routes must not ship (TRZ-315). Remove these, or move\n' +
      'helpers into a private folder (`_lib`, `__tests__`), which the App Router does not serve:',
  );

  for (const { path, reason } of problems) {
    console.error(`  - app/${path}: ${reason}`);
  }

  for (const dir of routerDirs) {
    console.error(
      `  - ${dir}/: this router directory is not scanned by this check; remove it or extend the check`,
    );
  }

  process.exit(1);
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  main();
}
