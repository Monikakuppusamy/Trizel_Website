/**
 * TRZ-528 · Admin Web has one account application review screen.
 *
 * Two screens reviewed the same applications: `/admin/account-applications` (the sidebar's "Applications") and an older
 * `/admin/applications` with its own REST routes under `/api/admin/applications`. The older one is removed, so its
 * addresses answer 404 like any unknown address, and every link points at the screen that stays.
 *
 * This test fails if a page or route comes back at a closed address (directly, through a route group or slot, a
 * dynamic segment or a catch-all), if a link to one comes back, or if the screen that stays disappears.
 */
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

const appRoot = resolve(__dirname, '../..');
const webRoot = resolve(appRoot, '..');
const repoRoot = resolve(webRoot, '../..');

/** The closed addresses, relative to `app/`. */
const CLOSED = ['admin/applications', 'api/admin/applications'] as const;

/** The screen that stays. */
const KEPT = 'admin/account-applications';

describe('one application review screen (TRZ-528)', () => {
  it.each(CLOSED)('/%s has no page or route that serves it, so it answers 404', (address) => {
    expect(servedRoutes(appRoot).filter((route) => servesAddressOrBelow(route, address))).toEqual([]);
  });

  it('the screen that stays is served, list and detail', () => {
    const routes = servedRoutes(appRoot);

    expect(routes).toContain(KEPT);
    expect(routes).toContain(`${KEPT}/[type]/[id]`);
  });

  it('no link in the web app, the packages or the e2e tests points at a closed address', () => {
    const sources = sourceFiles([
      ...['app', 'config', 'components', 'lib'].map((dir) => join(webRoot, dir)),
      join(repoRoot, 'packages'),
      join(repoRoot, 'apps/e2e'),
    ]);

    const found = sources.flatMap((file) => {
      const text = readFileSync(file, 'utf8');
      // `/admin/applications` or `/api/admin/applications`, but not `/admin/account-applications`.
      return /\/(?:api\/)?admin\/applications(?=['"`/?#$]|$)/m.test(text) ? [relative(repoRoot, file)] : [];
    });

    expect(found.map((file) => file.replace(/\\/g, '/'))).toEqual([]);
  });
});

/** Route path of every folder holding a page, route or default file; private folders skipped, groups and slots dropped. */
function servedRoutes(dir: string, folders: string[] = []): string[] {
  if (!existsSync(dir)) return [];
  const names = readdirSync(dir);
  const here = names.some((name) => /^(page|route|default)\.(tsx?|jsx?|mdx?)$/.test(name))
    ? [folders.filter((n) => !/^\(.*\)$/.test(n) && !n.startsWith('@')).join('/')]
    : [];
  const below = names.flatMap((name) => {
    const child = join(dir, name);
    if (name.startsWith('_') || name === 'node_modules' || !statSync(child).isDirectory()) return [];
    return servedRoutes(child, [...folders, name]);
  });
  return [...here, ...below];
}

/** Whether a route would answer the address or one below it: `[x]` is any segment, `[...x]`/`[[...x]]` the rest. */
function servesAddressOrBelow(route: string, address: string): boolean {
  const routeParts = route === '' ? [] : route.split('/');
  const wanted = address.split('/');

  for (const [i, part] of routeParts.entries()) {
    if (part.startsWith('[...') || part.startsWith('[[...')) return true;
    if (i >= wanted.length) return true;
    if (!part.startsWith('[') && part !== wanted[i]) return false;
  }
  return routeParts.length >= wanted.length;
}

/** Every .ts/.tsx/.js/.jsx file under the folders, without tests, node_modules or build output. */
function sourceFiles(dirs: string[]): string[] {
  return dirs.flatMap((dir) => {
    if (!existsSync(dir)) return [];
    return readdirSync(dir).flatMap((name) => {
      if (['node_modules', '.next', 'dist', '__tests__', 'test-results', 'playwright-report'].includes(name)) return [];
      const path = join(dir, name);
      if (statSync(path).isDirectory()) return sourceFiles([path]);
      return /\.(tsx?|jsx?)$/.test(name) && !/\.test\.(tsx?|jsx?)$/.test(name) ? [path] : [];
    });
  });
}
