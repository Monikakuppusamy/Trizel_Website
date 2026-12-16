/**
 * TRZ-326 · the Lovisa pages to time. The list is the proposal to agree with Sai (the issue's first step,
 * "Pick the pages"); see docs/application/05-page-timing.md.
 *
 * `{slug}` is the shipper account's slug (PERF_ACCOUNT_SLUG). A detail page has no fixed id: the run opens its
 * list page and follows the first link whose path matches `detailFrom.linkPattern`, and records the page as
 * skipped when the list is empty.
 */
export type TimedPage = {
  id: string;
  name: string;
  path: string;
  /** For a detail page: the list page to find a row on, and the pattern of the row's link. */
  detailFrom?: { listPath: string; linkPattern: RegExp };
};

export const LOVISA_PAGES: readonly TimedPage[] = [
  { id: 'dashboard', name: 'Dashboard', path: '/home/{slug}' },
  { id: 'po-list', name: 'Purchase orders', path: '/home/{slug}/purchase-orders' },
  {
    id: 'po-detail', name: 'Purchase order detail', path: '',
    detailFrom: { listPath: '/home/{slug}/purchase-orders', linkPattern: /\/purchase-orders\/[0-9a-f-]{36}$/ },
  },
  { id: 'shipments', name: 'Shipments', path: '/home/{slug}/shipments' },
  {
    id: 'shipment-detail', name: 'Shipment detail', path: '',
    detailFrom: { listPath: '/home/{slug}/shipments', linkPattern: /\/shipments\/[0-9a-f-]{36}$/ },
  },
  { id: 'unmatched-pos', name: 'Unmatched POs', path: '/home/{slug}/shipments/unmatched-pos' },
  { id: 'rate-cards', name: 'Rate cards', path: '/home/{slug}/rate-cards' },
  { id: 'rate-compare', name: 'Rate card comparison', path: '/home/{slug}/rate-cards/compare' },
  { id: 'invoices', name: 'Invoices', path: '/home/{slug}/invoices' },
  {
    id: 'invoice-detail', name: 'Invoice detail', path: '',
    detailFrom: { listPath: '/home/{slug}/invoices', linkPattern: /\/invoices\/[0-9a-f-]{36}$/ },
  },
  { id: 'vendors', name: 'Vendors', path: '/home/{slug}/vendors' },
];
