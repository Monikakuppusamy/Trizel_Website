/**
 * The PO list keeps its filter, search and page state in the URL, so a filtered
 * view is shareable and the back button works. This module owns that contract:
 * the server component parses the URL with it, the client writes the URL with it.
 *
 * Pure — no server imports — so both sides can use it.
 */

export const PO_LIST_PAGE_SIZE = 50;

export interface PoListFilters {
  page: number; // 1-based
  pageSize: number;
  search: string; // partial match on po_number
  status: string[]; // multi-select; empty = any
  poType: string; // '' = any
  store: string; // partial match on store_name
  country: string; // partial match on country
  dateFrom: string; // created_at >= this date (ISO yyyy-mm-dd)
  dateTo: string; // created_at <= end of this day, UTC (ISO yyyy-mm-dd)
}

export const EMPTY_PO_LIST_FILTERS: PoListFilters = {
  page: 1,
  pageSize: PO_LIST_PAGE_SIZE,
  search: '',
  status: [],
  poType: '',
  store: '',
  country: '',
  dateFrom: '',
  dateTo: '',
};

/** URL param names, kept in one place so the reader and the writer agree. */
export const PO_LIST_PARAMS = {
  page: 'page',
  search: 'q',
  status: 'status',
  poType: 'po_type',
  store: 'store',
  country: 'country',
  dateFrom: 'date_from',
  dateTo: 'date_to',
} as const;

type RawSearchParams =
  | URLSearchParams
  | Record<string, string | string[] | undefined>;

function readParam(params: RawSearchParams, key: string): string {
  const value =
    params instanceof URLSearchParams ? params.get(key) : params[key];

  if (Array.isArray(value)) return value[0] ?? '';
  return value ?? '';
}

/**
 * Parse URL search params into list filters. Anything malformed falls back to
 * its empty value rather than throwing — a hand-edited URL should degrade to a
 * broader list, never a 500.
 */
export function parsePoListParams(params: RawSearchParams): PoListFilters {
  const rawPage = Number.parseInt(readParam(params, PO_LIST_PARAMS.page), 10);

  return {
    page: Number.isFinite(rawPage) && rawPage > 0 ? rawPage : 1,
    pageSize: PO_LIST_PAGE_SIZE,
    search: readParam(params, PO_LIST_PARAMS.search),
    status: readParam(params, PO_LIST_PARAMS.status).split(',').filter(Boolean),
    poType: readParam(params, PO_LIST_PARAMS.poType),
    store: readParam(params, PO_LIST_PARAMS.store),
    country: readParam(params, PO_LIST_PARAMS.country),
    dateFrom: readParam(params, PO_LIST_PARAMS.dateFrom),
    dateTo: readParam(params, PO_LIST_PARAMS.dateTo),
  };
}

/**
 * Serialise filters back into a query string. Empty values are omitted, and
 * page 1 is implicit, so the default view has a clean URL.
 */
export function buildPoListQuery(filters: PoListFilters): string {
  const params = new URLSearchParams();

  if (filters.status.length > 0)
    params.set(PO_LIST_PARAMS.status, filters.status.join(','));
  if (filters.poType) params.set(PO_LIST_PARAMS.poType, filters.poType);
  if (filters.store) params.set(PO_LIST_PARAMS.store, filters.store);
  if (filters.country) params.set(PO_LIST_PARAMS.country, filters.country);
  if (filters.dateFrom) params.set(PO_LIST_PARAMS.dateFrom, filters.dateFrom);
  if (filters.dateTo) params.set(PO_LIST_PARAMS.dateTo, filters.dateTo);
  if (filters.search) params.set(PO_LIST_PARAMS.search, filters.search);
  if (filters.page > 1) params.set(PO_LIST_PARAMS.page, String(filters.page));

  return params.toString();
}

/** True when nothing is filtering the list — used to pick the right empty state. */
export function hasActivePoFilters(filters: PoListFilters): boolean {
  return Boolean(
    filters.status.length > 0 ||
      filters.poType ||
      filters.store ||
      filters.country ||
      filters.dateFrom ||
      filters.dateTo ||
      filters.search,
  );
}
