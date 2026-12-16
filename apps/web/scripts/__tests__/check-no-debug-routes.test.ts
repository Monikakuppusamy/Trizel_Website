import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, sep } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

import {
  PREVIEW_ALLOWLIST,
  SELF_TEST_ALLOWED,
  SELF_TEST_BLOCKED,
  findDebugRoutes,
  findProblems,
  findUnscannedRouterDirs,
  isForbiddenPath,
  isForbiddenSegment,
  segmentProblem,
  selfTest,
} from '../check-no-debug-routes.mjs';

/**
 * TRZ-315: no debug or test route ships. The same check runs before `next build`, so these tests
 * pin what it catches and what it leaves alone.
 */

const APP_DIR = resolve(__dirname, '..', '..', 'app');

let root: string | undefined;

afterEach(() => {
  if (root) {
    rmSync(root, { recursive: true, force: true });
    root = undefined;
  }
});

function tree(files: string[]) {
  root = mkdtempSync(join(tmpdir(), 'trz-315-'));

  for (const file of files) {
    const path = join(root, file);
    mkdirSync(join(path, '..'), { recursive: true });
    writeFileSync(path, '');
  }

  return root;
}

describe('the shipped app tree (TRZ-315)', () => {
  it('has no debug or test routes', () => {
    expect(findDebugRoutes(APP_DIR)).toEqual([]);
  });
});

describe('isForbiddenSegment', () => {
  it.each([
    'test',
    'tests',
    'debug',
    'test-usage-limits',
    'debug-rate-comparison',
    'debug-vendor-access',
    'test-query',
    'rate_card_debug',
    'Debug-Access',
    'sandbox',
    'playground',
    'mock-data',
    'dev-tools',
    '[test]',
    '(debug)',
    '@debug',
    'debugger-free',
  ])('flags %s', (segment) => {
    expect(isForbiddenSegment(segment)).toBe(true);
  });

  it.each([
    'latest',
    'attestation',
    'contest',
    'devices',
    'developer',
    'demographics',
    'testimonials',
    'demo',
    '@demo',
    '(demo)',
    'rate-cards',
    'trigger-validation',
    '[account]',
    '(marketing)',
    '__tests__',
    '_lib',
  ])('leaves %s alone', (segment) => {
    expect(isForbiddenSegment(segment)).toBe(false);
  });
});

describe('ways of spelling a debug or test segment', () => {
  it.each([
    // camelCase and PascalCase
    'debugVendor',
    'DebugVendor',
    'vendorDebug',
    'testUsage',
    'rateCardTest',
    'DEBUG',
    // stems
    'debugging',
    'debugger',
    'testing',
    'tested',
    'tester',
    'tests',
    'test2',
    'seeded',
    'mocking',
    // dots
    'test.json',
    'debug.json',
    'api.test',
    // percent-encoded separators and letters, including a double encoding
    '%5Fdebug',
    '%5Ftest',
    'rate%2Dtest',
    'rate%5Ftest',
    '%255Fdebug',
    '%64ebug',
    // the added words
    'seed',
    'seed-data',
    'seedData',
    'e2e',
    'E2E',
    'e2e-fixtures',
    'e2eHelpers',
    'dbg',
    'dbg-vendor',
    'dbgVendor',
  ])('flags %s', (segment) => {
    expect(isForbiddenSegment(segment)).toBe(true);
  });

  it('does not treat a percent-encoded leading underscore as a private folder', () => {
    expect(isForbiddenSegment('_debug')).toBe(false);
    expect(isForbiddenSegment('%5Fdebug')).toBe(true);
  });

  it.each([
    'latest',
    'attestation',
    'contest',
    'testimonials',
    'testament',
    'devices',
    'speed',
  ])('still leaves %s alone', (segment) => {
    expect(isForbiddenSegment(segment)).toBe(false);
  });
});

describe('joined words and digits', () => {
  it.each([
    'selftest',
    'unittest',
    'smoketest',
    'e2etest',
    'v2test',
    '2test',
    '1seed',
    'v1seed',
    'reseed',
    'devtools',
    'devmode',
    'scratchpad',
    'testy',
    'mytestpage',
    'pretest',
    'latesttest',
    'dev-tools',
    'devTools',
  ])('flags %s', (segment) => {
    expect(isForbiddenSegment(segment)).toBe(true);
  });

  it.each([
    'latest',
    'contest',
    'protest',
    'attest',
    'detest',
    'greatest',
    'fastest',
    'attestation',
    'contestant',
    'testimonials',
    'testimonial',
    'testament',
    'devices',
    'device',
    'developer',
    'development',
    'speed',
    'feed',
    'interest',
  ])('leaves %s alone', (segment) => {
    expect(isForbiddenSegment(segment)).toBe(false);
  });
});

describe('a name split into fragments (joined from a fragment start)', () => {
  it.each([
    'deBug',
    'de-bug',
    'de_bug',
    'de.bug',
    'de%5Fbug',
    'de bug',
    'te-st',
    'se-ed',
    'TesT',
    'pre-view',
    'DE-BUG',
    'e-2-e',
    'un-it-test',
    'd-e-b-u-g',
    'd-b-g',
    'db-g',
    'de-bugger',
    'te-sting',
    'sa-mple',
    'mo-ck',
    'tm-p',
    'pre-views',
    'updateTest',
    'dEbug',
  ])('flags %s', (segment) => {
    expect(isForbiddenSegment(segment)).toBe(true);
  });

  it('squashes before matching, so the separator is not what saves the name', () => {
    expect(segmentProblem('te-st')).toMatch(/debugging, testing, seeding or sample data/);
    expect(segmentProblem('pre-view')).toMatch(/preview/);
  });
});

describe('two ordinary words are not one word across their boundary', () => {
  it.each([
    'update-status',
    'updateStatus',
    'quote-status',
    'estimate-status',
    'invite-staff',
    'create-step',
    'complete-step',
    'delete-stage',
    'write-stats',
    'route-stats',
    'date-start',
    'close-editor',
    'use-education',
    'house-edits',
    'db-grants',
    'phase-2-estimate',
    'page-2-edit',
    'setup-review',
    'app-review',
    'group-reviews',
    'markup-review',
  ])('allows %s', (segment) => {
    expect(segmentProblem(segment)).toBeNull();
    expect(isForbiddenPath(`api/invoices/[id]/${segment}`)).toBe(false);
  });

  it('allows them in a tree walk', () => {
    const app = tree([
      'api/invoices/[id]/update-status/route.ts',
      'api/estimate-status/route.ts',
      'home/[account]/page-2-edit/page.tsx',
      'home/[account]/markup-review/page.tsx',
    ]);

    expect(findDebugRoutes(app)).toEqual([]);
  });

  it.each(['de%5Fbug', 'de bug', 'de.bug', 'de-bug', 'te-st', 'se-ed', 'pre-view', 'DE-BUG', 'e-2-e', 'TesT'])(
    'still flags the earlier bypass %s',
    (segment) => {
      expect(isForbiddenSegment(segment)).toBe(true);
    },
  );
});

describe('a backslash in a folder name', () => {
  it.skipIf(sep !== '/')('is one segment in the walk and in pathProblem alike', () => {
    const app = tree(['api/de\\bug/route.ts', 'api/invoices/route.ts']);

    expect(findDebugRoutes(app)).toEqual([join('api', 'de\\bug')]);
    expect(isForbiddenPath('api/de\\bug')).toBe(true);
    expect(isForbiddenPath('api/rate\\cards')).toBe(false);
  });
});

describe('ASCII control characters', () => {
  it.each([
    ['NUL inside debug', 'de\x00bug'],
    ['a percent-encoded NUL', 'de%00bug'],
    ['unit separator', 'te\x1fst'],
    ['DEL', 'te\x7fst'],
    ['a tab in a harmless name', 'rate\tcards'],
    ['a newline in a harmless name', 'rate%0Acards'],
  ])('rejects %s', (_label, segment) => {
    expect(segmentProblem(segment)).toMatch(/control character/);
  });
});

describe('malformed and over-nested percent escapes', () => {
  it.each([
    '%64ebug%',
    '%64%65bug%',
    '%64ebug%G',
    '%25252564ebug',
    'rate%',
    'rate%2',
    'rate%zz',
    '%2525',
  ])('rejects %s', (segment) => {
    expect(isForbiddenSegment(segment)).toBe(true);
  });

  it('says a stray percent is a malformed escape', () => {
    expect(segmentProblem('%64ebug%')).toMatch(/malformed percent-escape/);
    expect(segmentProblem('rate%')).toMatch(/malformed percent-escape/);
  });

  it('rejects a value that is still being decoded after the round limit', () => {
    const deep = '%' + '25'.repeat(11) + '64ebug';

    expect(segmentProblem(deep)).toMatch(/too many times/);
  });

  it('decodes each escape on its own when the run is not valid UTF-8', () => {
    expect(isForbiddenSegment('%FFdebug')).toBe(true);
    expect(segmentProblem('%FFdebug')).toMatch(/non-ASCII/);
  });
});

describe('sample-data and throwaway names', () => {
  it.each([
    'sample',
    'samples',
    'sampleData',
    'sample-invoices',
    'fixture',
    'fixtures',
    'dummy',
    'dummy-data',
    'fake',
    'fakeUsers',
    'stub',
    'stubs',
    'tmp',
    'tmp-export',
    'temp',
    'temp-files',
    'tempfile',
    'diag',
    'diagnostic',
    'diagnostics',
    'smoke',
    'smoke-check',
    'mockdata',
    'mockup',
    'mockapi',
    'mockups',
    'devdata',
    'devapi',
    'devreset',
    'devsetup',
    'mysandbox',
    'sandboxes',
    'playgroundx',
    'myplayground',
    'previewpage',
    'landingpreview',
    'e2e',
    'tester',
    'testers',
    'seeded',
    'test-drive',
  ])('flags %s', (segment) => {
    expect(isForbiddenSegment(segment)).toBe(true);
  });

  it.each([
    'e2ee',
    'templates',
    'charge-templates',
    'rate-card-templates',
    'download-template',
    'temperature',
    'temporary',
    'diagram',
    'diagonal',
    'stubborn',
    'example',
    'examples',
    'ample',
  ])('leaves %s alone', (segment) => {
    expect(isForbiddenSegment(segment)).toBe(false);
  });
});

describe('preview is blocked anywhere except the allow-list', () => {
  it.each([
    'preview',
    'preview/option1',
    'Preview',
    '%70review',
    'landing/preview',
    'marketing/preview/option1',
    '(marketing)/preview',
    '(marketing)/landing/preview',
    'previews/option1',
    'p/preview',
    '[slug]/preview',
    '@modal/preview',
    'home/[account]/invoices/[id]/preview',
    '(marketing)/docs/preview',
    'api/admin/documents/[id]/preview/preview',
    'api/other/documents/[id]/preview',
    'invoice-preview',
    'previewPage',
  ])('blocks %s', (path) => {
    expect(isForbiddenPath(path)).toBe(true);
  });

  it('allows the one real preview route, by its exact path', () => {
    expect(PREVIEW_ALLOWLIST).toEqual(['api/admin/documents/[id]/preview']);
    expect(isForbiddenPath('api/admin/documents/[id]/preview')).toBe(false);
  });

  it('allows the legitimate preview route in a tree walk, and not a copy of it elsewhere', () => {
    const app = tree([
      'api/admin/documents/[id]/preview/route.ts',
      'api/admin/other/[id]/preview/route.ts',
    ]);

    expect(findDebugRoutes(app)).toEqual([join('api', 'admin', 'other', '[id]', 'preview')]);
  });
});

describe('demo is not a debug word', () => {
  it('allows the marketing demo page', () => {
    expect(isForbiddenPath('(marketing)/demo')).toBe(false);
    expect(isForbiddenPath('(marketing)/demo/page.tsx')).toBe(false);
  });

  it('allows the demo page and the legitimate preview route in a tree walk', () => {
    const app = tree([
      '(marketing)/demo/page.tsx',
      'api/admin/documents/[id]/preview/route.ts',
    ]);

    expect(findDebugRoutes(app)).toEqual([]);
  });
});

describe('unicode look-alikes and invisible characters', () => {
  const cyrillicE = String.fromCodePoint(0x435);
  const cyrillicS = String.fromCodePoint(0x455);
  const zeroWidthSpace = String.fromCodePoint(0x200b);
  const softHyphen = String.fromCodePoint(0xad);
  const wordJoiner = String.fromCodePoint(0x2060);

  it.each([
    ['a Cyrillic e in debug', `d${cyrillicE}bug`],
    ['a Cyrillic s in test', `te${cyrillicS}t`],
    ['its percent-encoded form', '%D0%B5bug'],
    ['a zero-width space inside debug', `de${zeroWidthSpace}bug`],
    ['a soft hyphen inside test', `te${softHyphen}st`],
    ['a word joiner inside seed', `se${wordJoiner}ed`],
    ['a percent-encoded zero-width space', 'de%E2%80%8Bbug'],
    ['a percent-encoded soft hyphen', 'te%C2%ADst'],
    ['a double-encoded Cyrillic letter', '%25D0%25B5bug'],
    ['a non-ASCII name that matches nothing', `%D0%B5nv`],
    ['a non-ASCII name that matches nothing, raw', `caf${String.fromCodePoint(0xe9)}`],
  ])('rejects %s', (_label, segment) => {
    expect(isForbiddenSegment(segment)).toBe(true);
  });

  it('says why a non-ASCII segment is rejected', () => {
    expect(segmentProblem(`d${cyrillicE}bug`)).toMatch(/non-ASCII/);
  });

  it('removes invisible characters before matching, so the name is still read as debug', () => {
    expect(segmentProblem(`de${zeroWidthSpace}bug`)).toMatch(/debugging, testing, seeding or sample data/);
  });

  it('reads full-width letters as the ASCII they stand for', () => {
    expect(isForbiddenSegment(String.fromCodePoint(0xff44, 0xff45, 0xff42, 0xff55, 0xff47))).toBe(true);
  });
});

describe('symlinks in the app tree', () => {
  it('reports a symlinked folder, which Next would follow and the walk would not', () => {
    const web = tree(['app/api/invoices/route.ts', 'linked/route.ts']);
    const app = join(web, 'app');
    symlinkSync(join(web, 'linked'), join(app, 'api', 'harmless'), 'dir');

    expect(findDebugRoutes(app)).toEqual([join('api', 'harmless')]);
    expect(findProblems(app)[0].reason).toMatch(/symlink/);
  });
});

describe('router directories this check does not scan', () => {
  it.each([['pages'], ['src/pages'], ['src/app']])('reports %s beside app/', (dir) => {
    const web = tree(['app/api/invoices/route.ts', `${dir}/index.tsx`]);

    expect(findUnscannedRouterDirs(join(web, 'app'))).toEqual([dir.split('/').join(sep)]);
  });

  it('reports nothing when only app/ exists', () => {
    const web = tree(['app/api/invoices/route.ts']);

    expect(findUnscannedRouterDirs(join(web, 'app'))).toEqual([]);
  });

  it('finds none beside the real app tree', () => {
    expect(findUnscannedRouterDirs(APP_DIR)).toEqual([]);
  });
});

describe('self-test (run in CI)', () => {
  it('passes', () => {
    expect(selfTest()).toEqual([]);
  });

  it('covers a blocked and an allowed case of each rule', () => {
    expect(SELF_TEST_BLOCKED.every((path) => isForbiddenPath(path))).toBe(true);
    expect(SELF_TEST_ALLOWED.some((path) => isForbiddenPath(path))).toBe(false);
  });
});

describe('findDebugRoutes', () => {
  it('reports each of the routes that were removed', () => {
    const app = tree([
      'api/test/usage-alert/route.ts',
      'api/test-usage-limits/route.ts',
      'api/debug-rate-comparison/route.ts',
      'api/debug-vendor-access/route.ts',
      'home/[account]/rate-cards/test-query/page.tsx',
      'home/[account]/rate-cards/page.tsx',
    ]);

    expect(findDebugRoutes(app)).toEqual([
      'api/debug-rate-comparison',
      'api/debug-vendor-access',
      'api/test',
      'api/test-usage-limits',
      join('home', '[account]', 'rate-cards', 'test-query'),
    ]);
  });

  it('finds a debug route inside a route group or a dynamic segment', () => {
    const app = tree([
      '(marketing)/sandbox/page.tsx',
      'home/[account]/debug/page.tsx',
    ]);

    expect(findDebugRoutes(app)).toEqual([
      join('(marketing)', 'sandbox'),
      join('home', '[account]', 'debug'),
    ]);
  });

  it('skips private folders, where tests and helpers belong', () => {
    const app = tree([
      'api/invoices/__tests__/route.test.ts',
      'home/[account]/_lib/server/test-utils.ts',
      'home/[account]/_debug/page.tsx',
      'api/invoices/route.ts',
    ]);

    expect(findDebugRoutes(app)).toEqual([]);
  });
});
