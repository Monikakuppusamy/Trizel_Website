import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';

import { describe, expect, it } from 'vitest';

/**
 * TRZ-530 / TRZ-531: every page under /home/[account] says which kind of account it is for, and a page for one kind
 * refuses every other kind on the server (`requireAccountType`, which answers 404).
 *
 * Every page.tsx is listed here. A new page fails this test until it is added with its kind; an LSP or shipper page
 * fails until it calls `requireAccountType` with that kind. A page that is a client component cannot run a server
 * check, so for it a layout.tsx between [account] and the page must make the call instead.
 *
 * Where a page belongs comes from the team menu (config/team-account-navigation-enhanced.config.tsx): a page that only
 * the LSP menus link to is 'lsp', one that only the shipper menus (the shipper's own and the vendor portal on a
 * shipper) link to is 'shipper', and one that both reach is 'shared'. A shared page decides what it shows inside.
 */
type PageKind = 'lsp' | 'shipper' | 'shared';

const PAGES: Record<string, PageKind> = {
  // LSP Web (TRZ-530)
  'assigned-pos': 'lsp',
  'charge-templates': 'lsp',
  'charge-templates/new': 'lsp',
  'charge-templates/[templateId]/edit': 'lsp',
  customers: 'lsp',
  'customers/[id]': 'lsp',
  partners: 'lsp',
  'partners/[id]': 'lsp',
  'partners/rate-cards': 'lsp', // the partner portal on an LSP
  'partners/rate-cards/new': 'lsp',
  'settings/charge-code-mappings': 'lsp',

  // Shipper Web (TRZ-531)
  vendors: 'shipper',
  'vendor-profile': 'shipper', // the vendor portal on a shipper
  'vendor-onboarding': 'shipper',
  'purchase-orders': 'shipper',
  'purchase-orders/[id]': 'shipper',
  'purchase-orders/[id]/assign-vendor': 'shipper',
  'purchase-orders/upload': 'shipper',
  'shipments/unmatched-pos': 'shipper',
  'my-rate-cards/[rateCardId]': 'shipper',
  'customer-rates': 'shipper', // the shipper's view of its vendors' cards; no menu entry
  'charge-codes': 'shipper', // the shipper menu and the vendor portal; an LSP maps codes in settings/charge-code-mappings
  'units-of-measurement': 'shipper', // the shipper menu and the vendor portal

  // Both kinds of account
  '': 'shared', // the dashboard picks its own variant
  billing: 'shared',
  'billing/return': 'shared',
  'pending-activation': 'shared',
  'subscription-status': 'shared',
  usage: 'shared',
  members: 'shared',
  tasks: 'shared',
  settings: 'shared',
  'settings/profile': 'shared',
  'settings/roles': 'shared',
  'settings/dashboard': 'shared',
  'settings/tax-rates': 'shared',
  'settings/exchange-rates': 'shared', // an LSP, or a shipper member who manages rate cards
  invoices: 'shared',
  'invoices/[id]': 'shared',
  'invoices/upload': 'shared',
  'my-rate-cards': 'shared', // redirects to rate-cards
  'rate-cards': 'shared',
  'rate-cards/new': 'shared',
  'rate-cards/upload': 'shared',
  'rate-cards/approve': 'shared',
  'rate-cards/compare': 'shared', // a shipper, and the customer portal on an LSP
  'rate-cards/compare/dashboard': 'shared',
  'rate-cards/[id]': 'shared',
  'rate-cards/[id]/edit': 'shared',
  'rate-cards/[id]/approve': 'shared',
  'rate-cards/[id]/spot-rates': 'shared',
  shipments: 'shared',
  'shipments/[shipmentId]': 'shared',
  'shipments/container/[containerId]': 'shared',
  'shipments/mbl/[mblId]': 'shared',
  'shipments/hierarchy': 'shared',
  'shipments/upload': 'shared', // "visible for both account types" (shipment-dashboard.tsx)
  'shipments/upload-target-dates': 'shared',
};

const ACCOUNT_DIR = join(__dirname, '..');

/** Every page.tsx under [account], as its route below [account]; private folders (_x, __tests__) are not routes. */
function listPages(dir = ACCOUNT_DIR): string[] {
  const routes: string[] = [];

  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);

    if (statSync(full).isDirectory()) {
      if (!entry.startsWith('_')) routes.push(...listPages(full));
    } else if (entry === 'page.tsx') {
      routes.push(relative(ACCOUNT_DIR, dir).split(sep).join('/'));
    }
  }

  return routes.sort();
}

const read = (route: string, file: string) => {
  try {
    return readFileSync(join(ACCOUNT_DIR, route, file), 'utf8');
  } catch {
    return null;
  }
};

const isClientComponent = (source: string) => /^\s*['"]use client['"]/.test(source);

const callsCheck = (source: string | null, kind: 'lsp' | 'shipper') =>
  source !== null && new RegExp(`requireAccountType\\(\\s*[\\w.]+\\s*,\\s*'${kind}'\\s*\\)`).test(source);

/** The layout.tsx files from the page's own folder up to, but not including, [account] itself. */
function layoutsAbove(route: string): string[] {
  const sources: string[] = [];

  for (let r = route; r !== '' && r !== '.'; r = dirname(r) === '.' ? '' : dirname(r)) {
    const source = read(r, 'layout.tsx');
    if (source !== null) sources.push(source);
  }

  return sources;
}

describe('pages under /home/[account] and the account type they are for (TRZ-530, TRZ-531)', () => {
  const pages = listPages();

  it('lists every page, and lists no page that does not exist', () => {
    expect(pages.filter((route) => !(route in PAGES))).toEqual([]);
    expect(Object.keys(PAGES).filter((route) => !pages.includes(route))).toEqual([]);
  });

  it.each(pages.filter((route) => PAGES[route] === 'lsp' || PAGES[route] === 'shipper'))(
    '%s refuses any other kind of account on the server',
    (route) => {
      const kind = PAGES[route] as 'lsp' | 'shipper';
      const page = read(route, 'page.tsx') ?? '';

      if (isClientComponent(page)) {
        // A client page cannot call a server check; a layout above it, below [account], does.
        expect(layoutsAbove(route).some((layout) => callsCheck(layout, kind))).toBe(true);
      } else {
        expect(callsCheck(page, kind)).toBe(true);
      }
    },
  );

  it.each(pages.filter((route) => PAGES[route] === 'shared'))('%s is listed as shared and makes no such check', (route) => {
    expect(read(route, 'page.tsx')).not.toMatch(/requireAccountType\(/);
  });
});
