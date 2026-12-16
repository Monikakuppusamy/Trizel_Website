/**
 * TRZ-527 · Account pages whose address is closed until they are built or retired.
 *
 * Shipper Web still served a coming-soon connections page and a validations page that nothing linked to; both could be
 * reached by typing the address. Their page files are removed, so each address now answers 404 like any unknown
 * address. (A page that calls notFound() under the account layout answers 200 with the not-found screen, because the
 * layout has already started streaming; removing the page gives a real 404.) The validations dashboard components in
 * `validations/_components` are kept, unused, until the page is rebuilt or retired.
 *
 * This test lists the closed addresses, and fails if a page or route file comes back for one of them, or if a menu
 * entry or link to one comes back.
 */
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

/** The closed addresses, as `/home/[account]/<segment>`. */
const CLOSED_ADDRESSES = ['connections', 'validations'] as const;

const accountRoutes = resolve(__dirname, '..');
const webRoot = resolve(__dirname, '../../../..');

describe('closed account addresses (TRZ-527)', () => {
  it('lists exactly the closed addresses', () => {
    expect(CLOSED_ADDRESSES.map((s) => `/home/[account]/${s}`)).toEqual([
      '/home/[account]/connections',
      '/home/[account]/validations',
    ]);
  });

  it.each(CLOSED_ADDRESSES)('/home/[account]/%s has no page or route file, so it answers 404', (segment) => {
    // Every served route under home/[account], with route groups such as `(x)` removed, so a page added through a
    // route group (`(x)/connections/page.tsx`, `connections/(x)/page.tsx`) is caught as well as one added directly.
    const reopened = servedRoutes(accountRoutes).filter(
      (route) => route === segment || route.startsWith(`${segment}/`),
    );

    expect(reopened).toEqual([]);
  });

  it('no catch-all route under home/[account] could serve a closed address', () => {
    const catchAll = servedRoutes(accountRoutes).filter((route) => /^\[\[?\.\.\./.test(route));

    expect(catchAll).toEqual([]);
  });

  it('no menu entry or link in the web app points to a closed address', () => {
    const sources = ['app', 'config', 'components', 'lib']
      .map((dir) => join(webRoot, dir))
      .flatMap((dir) => sourceFiles(dir))
      .filter((file) => !/[\\/]__tests__[\\/]/.test(file));

    const found: string[] = [];
    for (const segment of CLOSED_ADDRESSES) {
      // Catches `/home/${account}/connections`, `/home/acme/validations?x`, `'/connections'` and the like. It cannot
      // see a path assembled in pieces (`${base}/connections`, `[..., 'connections'].join('/')`) or a relative
      // `href="connections"`; a reviewer still has to look for those.
      const link = new RegExp(`/home/[^'"\`\\s]*?/${segment}(?=['"\`/?#]|$)|['"\`]/${segment}['"\`/?#]`, 'm');
      for (const file of sources) {
        if (link.test(readFileSync(file, 'utf8'))) found.push(`${segment}: ${relative(webRoot, file)}`);
      }
    }

    expect(found).toEqual([]);
  });
});

/**
 * The route path (relative to `dir`) of every folder that holds a page, route or default file. Private folders (`_x`)
 * are skipped, as Next.js does; route groups (`(x)`) are dropped from the path, as Next.js does.
 */
function servedRoutes(dir: string, path: string[] = []): string[] {
  if (!existsSync(dir)) return [];
  const names = readdirSync(dir);
  const here = names.some((name) => /^(page|route|default)\.(tsx?|jsx?|mdx?)$/.test(name)) ? [path.join('/')] : [];
  const below = names.flatMap((name) => {
    const child = join(dir, name);
    if (name.startsWith('_') || name === '__tests__' || !statSync(child).isDirectory()) return [];
    return servedRoutes(child, /^\(.*\)$/.test(name) ? path : [...path, name]);
  });
  return [...here, ...below];
}

function sourceFiles(dir: string): string[] {
  let entries: string[];
  try {
    entries = readdirSync(dir);
  } catch {
    return [];
  }
  return entries.flatMap((name) => {
    if (name === 'node_modules' || name === '.next') return [];
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.(tsx?|jsx?)$/.test(name) ? [path] : [];
  });
}
