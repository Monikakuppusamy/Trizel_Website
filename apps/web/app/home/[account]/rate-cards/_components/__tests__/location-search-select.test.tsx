/**
 * TRZ-524 · the rate-card location picker searches every location on the server and never hides matches silently.
 *
 * A search shows up to 50 matches. Before, when more matched, the rest were simply not shown and nothing said so, so a
 * user who typed a broad word could not tell that the location they wanted existed. The picker now says how many match
 * in total and asks for more letters. The server side (every location is searchable and counted) is covered by
 * `_lib/server/__tests__/picker-full-lists.test.ts`.
 */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import '@testing-library/jest-dom/vitest';

const { searchLocations } = vi.hoisted(() => ({ searchLocations: vi.fn() }));

vi.mock('../../_lib/server/location-search-actions', () => ({
  searchLocations,
  getAccountPreferredLocations: vi.fn().mockResolvedValue([]),
  getLocationByCode: vi.fn().mockResolvedValue(null),
}));

const { LocationSearchSelect } = await import('../location-search-select');

beforeAll(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
  Element.prototype.scrollIntoView ??= vi.fn();
});

function page(count: number) {
  return Array.from({ length: count }, (_, n) => ({
    id: `loc-${n}`,
    location_code: `PORT${String(n).padStart(3, '0')}`,
    city_name: `City ${n}`,
    location_type: 'PORT',
    country: { country_code: 'IN' },
  }));
}

async function typeInPicker(text: string) {
  fireEvent.click(screen.getByRole('combobox'));
  fireEvent.change(await screen.findByPlaceholderText('Type to search locations...'), { target: { value: text } });
}

beforeEach(() => searchLocations.mockReset());

describe('LocationSearchSelect · TRZ-524', () => {
  it('says how many match when a search finds more than it shows', async () => {
    searchLocations.mockResolvedValue({ locations: page(50), totalCount: 312 });
    render(<LocationSearchSelect onChange={vi.fn()} />);

    await typeInPicker('port');

    // The picker waits 300 ms after typing before it searches; allow for a slow machine.
    expect(
      await screen.findByText('Showing 50 of 312 matches. Type more to narrow the search.', {}, { timeout: 3000 }),
    ).toBeInTheDocument();
    expect(searchLocations).toHaveBeenLastCalledWith(expect.objectContaining({ search: 'port', limit: 50 }));
  });

  it('shows no such line when every match is listed', async () => {
    searchLocations.mockResolvedValue({ locations: page(3), totalCount: 3 });
    render(<LocationSearchSelect onChange={vi.fn()} />);

    await typeInPicker('port00');

    await waitFor(() => expect(screen.getAllByRole('option')).toHaveLength(3), { timeout: 3000 });
    expect(screen.queryByText(/Type more to narrow/)).not.toBeInTheDocument();
  });
});
