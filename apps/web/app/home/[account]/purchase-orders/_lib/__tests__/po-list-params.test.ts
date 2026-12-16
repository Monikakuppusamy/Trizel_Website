import { describe, expect, it } from 'vitest';

import {
  buildPoListQuery,
  EMPTY_PO_LIST_FILTERS,
  hasActivePoFilters,
  parsePoListParams,
  PO_LIST_PAGE_SIZE,
  type PoListFilters,
} from '../po-list-params';

const filters = (overrides: Partial<PoListFilters> = {}): PoListFilters => ({
  ...EMPTY_PO_LIST_FILTERS,
  ...overrides,
});

describe('parsePoListParams', () => {
  it('returns empty filters for an empty URL', () => {
    expect(parsePoListParams({})).toEqual(EMPTY_PO_LIST_FILTERS);
  });

  it('reads every filter from the URL', () => {
    expect(
      parsePoListParams({
        page: '3',
        q: 'LOV-AU',
        status: 'draft,active',
        po_type: 'ex_china',
        store: 'Sydney',
        country: 'AU',
        date_from: '2026-01-01',
        date_to: '2026-01-31',
      }),
    ).toEqual({
      page: 3,
      pageSize: PO_LIST_PAGE_SIZE,
      search: 'LOV-AU',
      status: ['draft', 'active'],
      poType: 'ex_china',
      store: 'Sydney',
      country: 'AU',
      dateFrom: '2026-01-01',
      dateTo: '2026-01-31',
    });
  });

  it('accepts URLSearchParams as well as a plain object', () => {
    const params = new URLSearchParams({ page: '2', q: 'ABC' });

    expect(parsePoListParams(params)).toEqual(
      filters({ page: 2, search: 'ABC' }),
    );
  });

  it('takes the first value when a param is repeated', () => {
    expect(parsePoListParams({ q: ['first', 'second'] })).toEqual(
      filters({ search: 'first' }),
    );
  });

  // A hand-edited or stale URL must widen the list, never throw — the page is a
  // server component, so a parse error would surface as a 500.
  it.each([
    ['not-a-number', 1],
    ['0', 1],
    ['-4', 1],
    ['', 1],
  ])('falls back to page 1 for page=%s', (raw, expected) => {
    expect(parsePoListParams({ page: raw }).page).toBe(expected);
  });

  it('drops empty segments from a trailing-comma status list', () => {
    expect(parsePoListParams({ status: 'draft,,' }).status).toEqual(['draft']);
  });
});

describe('buildPoListQuery', () => {
  it('produces a clean URL for the default view', () => {
    expect(buildPoListQuery(EMPTY_PO_LIST_FILTERS)).toBe('');
  });

  it('omits page 1 but keeps later pages', () => {
    expect(buildPoListQuery(filters({ page: 1 }))).toBe('');
    expect(buildPoListQuery(filters({ page: 4 }))).toBe('page=4');
  });

  it('round-trips through parse without loss', () => {
    const original = filters({
      page: 7,
      search: 'LOV-UK-01',
      status: ['shipped', 'closed'],
      poType: 'local_pick',
      store: 'Manchester',
      country: 'GB',
      dateFrom: '2026-02-01',
      dateTo: '2026-02-28',
    });

    expect(parsePoListParams(new URLSearchParams(buildPoListQuery(original)))).toEqual(
      original,
    );
  });

  it('encodes values that are unsafe in a query string', () => {
    const qs = buildPoListQuery(filters({ search: 'A&B=C' }));

    expect(qs).toBe('q=A%26B%3DC');
    expect(parsePoListParams(new URLSearchParams(qs)).search).toBe('A&B=C');
  });
});

describe('hasActivePoFilters', () => {
  it('is false for the default view', () => {
    expect(hasActivePoFilters(EMPTY_PO_LIST_FILTERS)).toBe(false);
  });

  // Paging is not filtering: page 3 of an unfiltered list is still unfiltered,
  // and must not trigger the "no rows match your filters" branch.
  it('ignores the page number', () => {
    expect(hasActivePoFilters(filters({ page: 3 }))).toBe(false);
  });

  it.each([
    ['search', filters({ search: 'X' })],
    ['status', filters({ status: ['draft'] })],
    ['poType', filters({ poType: 'ex_china' })],
    ['store', filters({ store: 'Sydney' })],
    ['country', filters({ country: 'AU' })],
    ['dateFrom', filters({ dateFrom: '2026-01-01' })],
    ['dateTo', filters({ dateTo: '2026-01-31' })],
  ])('is true when %s is set', (_label, value) => {
    expect(hasActivePoFilters(value)).toBe(true);
  });
});
