/**
 * TRZ-526 · LSP Web's coming-soon pages are closed, its coming-soon controls are gone, and the partner menu has no
 * dead links.
 *
 * LSP Web showed coming-soon pages (RFQs, services, analytics, banking, certifications) and coming-soon controls, and
 * the partner menu linked to two pages that do not exist (notifications and profile). The placeholder pages are
 * removed, so each address answers 404 like any unknown address; their menu entries and links are removed with them.
 *
 * This test lists the closed addresses, and fails if a page or route comes back for one (directly, through a route
 * group or slot, through a dynamic segment, or as a catch-all), if a menu entry or link to one comes back in the web
 * app or the packages, if a removed unbuilt control comes back, or if a "coming soon" or "not implemented" text
 * appears in the account screens outside the few places listed below with their reason.
 */
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

/** The closed addresses, as `/home/[account]/<path>`. */
const CLOSED_ADDRESSES = ['rfqs', 'services', 'analytics', 'settings/banking', 'settings/certifications'] as const;

/** Partner-menu links to pages that never existed. */
const DEAD_PARTNER_LINKS = ['partners/notifications', 'partners/profile'] as const;

/**
 * "Coming soon" texts that stay, each for a stated reason, with how many each file holds, so a new one added to the
 * same file still fails. Paths are relative to app/home/[account].
 */
const COMING_SOON_KEPT: Record<string, { count: number; reason: string }> = {
  // The billing pages answer 404 while team billing is off (billing/layout.tsx, enableTeamAccountBilling), and
  // billing is a Sai-only area.
  'billing/_components/usage-dashboard.tsx': { count: 1, reason: 'billing flag off; Sai-only' },
  // Inside a commented-out block; never rendered.
  'rate-cards/_components/rate-card-list-with-vendor-client.tsx': { count: 1, reason: 'commented out' },
};

/**
 * Unbuilt controls removed from the LSP and customer screens: invented figures, always-zero cards, a button that only
 * logged to the console, and tabs, filters and links to things that do not exist. Each must stay gone. Paths are
 * relative to app/home/[account].
 */
const REMOVED_CONTROLS: Array<{ file: string; pattern: RegExp; what: string }> = [
  { file: '_components/vendor-dashboard.tsx', pattern: /on_time_delivery|accuracy_rate|dispute_rate/, what: 'invented vendor performance figures' },
  { file: '_components/vendor-dashboard-client.tsx', pattern: /Performance Metrics/, what: 'vendor performance card' },
  { file: '_components/customer-dashboard-client.tsx', pattern: /Cost Savings|Request Quote|View Analytics/, what: 'customer dashboard placeholders' },
  { file: 'customers/[id]/_components/customer-metrics-cards.tsx', pattern: /Average Monthly|Total Shipments/, what: 'always-zero customer cards' },
  { file: 'customers/[id]/_components/customer-details-view.tsx', pattern: /value=["']activity["']/, what: 'customer Activity tab' },
  { file: 'customer-rates/_components/customer-rate-cards-client.tsx', pattern: /Total Spend|Avg\. Usage/, what: 'always-zero customer rate cards' },
  { file: 'rate-cards/_components/rate-card-preview.tsx', pattern: /Export Parsed Data/, what: 'export button that only logged' },
  { file: 'rate-cards/[id]/spot-rates/page.tsx', pattern: /value=["']by-customer["']/, what: 'by-customer spot-rate tab' },
  { file: 'rate-cards/_components/rate-card-filter-section.tsx', pattern: /Effective Date Range/, what: 'disabled date filter' },
  { file: 'my-rate-cards/_components/my-rate-cards-filter-section.tsx', pattern: /Effective Date Range/, what: 'disabled date filter' },
  { file: 'vendors/_components/vendor-lsp-profile-link.tsx', pattern: /View Services/, what: 'link to the closed services page' },
  { file: 'vendor-profile/_components/vendor-lsp-profile-link.tsx', pattern: /View Services/, what: 'link to the closed services page' },
  { file: 'shipments/_components/email-card-placeholder.tsx', pattern: /coming[\s_-]?soon/i, what: 'email card shown as Coming Soon' },
];

/** "Coming soon", "Coming-Soon", "comingSoon" and the like, and "not implemented". */
const PLACEHOLDER_TEXT = /coming[\s_-]?soon|not implemented/gi;

const accountRoutes = resolve(__dirname, '..');
const webRoot = resolve(__dirname, '../../../..');
const packagesRoot = resolve(webRoot, '../../packages');

describe('LSP Web closed addresses (TRZ-526)', () => {
  it('lists exactly the closed addresses', () => {
    expect(CLOSED_ADDRESSES.map((a) => `/home/[account]/${a}`)).toEqual([
      '/home/[account]/rfqs',
      '/home/[account]/services',
      '/home/[account]/analytics',
      '/home/[account]/settings/banking',
      '/home/[account]/settings/certifications',
    ]);
  });

  it.each(CLOSED_ADDRESSES)(
    '/home/[account]/%s has no page or route that serves it (literal, dynamic or catch-all), so it answers 404',
    (address) => {
      const reopened = servedRoutes(accountRoutes).filter((route) => servesAddressOrBelow(route, address));

      expect(reopened).toEqual([]);
    },
  );

  it('the route check sees dynamic segments, catch-alls, route groups and parallel-route slots', () => {
    expect(servesAddressOrBelow('rfqs', 'rfqs')).toBe(true);
    expect(servesAddressOrBelow('rfqs/new', 'rfqs')).toBe(true);
    expect(servesAddressOrBelow('[section]', 'rfqs')).toBe(true);
    expect(servesAddressOrBelow('settings/[tab]', 'settings/banking')).toBe(true);
    expect(servesAddressOrBelow('settings/[...rest]', 'settings/certifications')).toBe(true);
    expect(servesAddressOrBelow('[[...rest]]', 'analytics')).toBe(true);
    expect(servesAddressOrBelow('rate-cards/[id]', 'rfqs')).toBe(false);
    expect(servesAddressOrBelow('settings/profile', 'settings/banking')).toBe(false);
    expect(servesAddressOrBelow('settings', 'settings/banking')).toBe(false);
    expect(servesAddressOrBelow('', 'rfqs')).toBe(false);
    expect(routeSegments(['(group)', '@modal', 'rfqs'])).toEqual(['rfqs']);
  });

  it.each(REMOVED_CONTROLS.map((control) => [control.what, control.file, control]))('%s is gone from %s', (_what, _file, { file, pattern }) => {
    const path = join(accountRoutes, file);

    expect(existsSync(path)).toBe(true); // a moved file must be followed, not silently pass
    expect(readFileSync(path, 'utf8')).not.toMatch(pattern);
  });

  it("an LSP's customer detail page has no Activity tab component left (customer activity is not recorded)", () => {
    expect(existsSync(join(accountRoutes, 'customers/[id]/_components/customer-activity-tab.tsx'))).toBe(false);
  });

  it('no menu entry or link in the web app or the packages points to a closed address or a dead partner page', () => {
    const sources = sourceFiles([
      ...['app', 'config', 'components', 'lib'].map((dir) => join(webRoot, dir)),
      packagesRoot,
    ]);

    const found: string[] = [];
    for (const address of [...CLOSED_ADDRESSES, ...DEAD_PARTNER_LINKS]) {
      // `/home/${account}/rfqs`, `/home/${ slug }/settings/banking?x` and the like. It cannot see a path assembled
      // in pieces (`${base}/rfqs`) or a relative link; a reviewer still has to look for those.
      const link = new RegExp(`/home/(?:\\$\\{[^}]*\\}|[^'"\`\\s/]+)/${address}(?=['"\`/?#]|$)`, 'm');
      for (const file of sources) {
        if (link.test(readFileSync(file, 'utf8'))) found.push(`${address}: ${relative(webRoot, file)}`);
      }
    }

    expect(found).toEqual([]);
  });

  it('no "coming soon" or "not implemented" text is left in the account screens, except the ones kept for a stated reason', () => {
    const found = sourceFiles([accountRoutes])
      .map((file) => ({
        file: relative(accountRoutes, file).replace(/\\/g, '/'),
        count: readFileSync(file, 'utf8').match(PLACEHOLDER_TEXT)?.length ?? 0,
      }))
      .filter(({ file, count }) => count > (COMING_SOON_KEPT[file]?.count ?? 0))
      .map(({ file, count }) => `${file} (${count})`);

    expect(found).toEqual([]);
  });
});

/**
 * The route path (relative to `dir`) of every folder that holds a page, route or default file. Private folders (`_x`)
 * and test folders are skipped; route groups (`(x)`) and parallel-route slots (`@x`) are dropped from the path, as
 * Next.js does.
 */
function servedRoutes(dir: string, folders: string[] = []): string[] {
  if (!existsSync(dir)) return [];
  const names = readdirSync(dir);
  const here = names.some((name) => /^(page|route|default)\.(tsx?|jsx?|mdx?)$/.test(name))
    ? [routeSegments(folders).join('/')]
    : [];
  const below = names.flatMap((name) => {
    const child = join(dir, name);
    if (name.startsWith('_') || !statSync(child).isDirectory()) return [];
    return servedRoutes(child, [...folders, name]);
  });
  return [...here, ...below];
}

/** The URL segments of a folder path: route groups and parallel-route slots take no segment. */
function routeSegments(folders: string[]): string[] {
  return folders.filter((name) => !/^\(.*\)$/.test(name) && !name.startsWith('@'));
}

/**
 * Whether a route (as `servedRoutes` gives it) would answer the address or an address below it. `[x]` matches any one
 * segment, and `[...x]` and `[[...x]]` match whatever follows.
 */
function servesAddressOrBelow(route: string, address: string): boolean {
  const routeParts = route === '' ? [] : route.split('/');
  const wanted = address.split('/');

  for (const [i, part] of routeParts.entries()) {
    if (part.startsWith('[...') || part.startsWith('[[...')) return true;
    if (i >= wanted.length) return true; // a page below the address
    if (!part.startsWith('[') && part !== wanted[i]) return false;
  }
  return routeParts.length >= wanted.length;
}

/** Every .ts/.tsx/.js/.jsx file under the given folders, without tests, node_modules or build output. */
function sourceFiles(dirs: string[]): string[] {
  return dirs.flatMap((dir) => {
    if (!existsSync(dir)) return [];
    return readdirSync(dir).flatMap((name) => {
      if (['node_modules', '.next', 'dist', '__tests__'].includes(name)) return [];
      const path = join(dir, name);
      if (statSync(path).isDirectory()) return sourceFiles([path]);
      return /\.(tsx?|jsx?)$/.test(name) && !/\.test\.|\.spec\./.test(name) ? [path] : [];
    });
  });
}
