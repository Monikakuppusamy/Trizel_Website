/**
 * TRZ-524 · the carrier picker (rate-card form) and the carrier filter (rate-card lists) offer every carrier and find
 * any of them by name or code.
 *
 * Before: the picker showed the first 50 carriers and, once two characters were typed, at most 20 server matches; the
 * filter was a plain select of the first 50. With 120 carriers, carriers 51 to 120 could not be chosen. These tests
 * fail if a fixed cap returns to either component.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

import { fireEvent, render, screen, within } from '@testing-library/react';
import { beforeAll, describe, expect, it, vi } from 'vitest';

import '@testing-library/jest-dom/vitest';

import type { Carrier } from '../../_lib/types';
import { CarrierFilterSelect } from '../carrier-filter-select';
import { CarrierSearchSelect } from '../carrier-search-select';

beforeAll(() => {
  // cmdk and Radix need these in jsdom.
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
  Element.prototype.scrollIntoView ??= vi.fn();
});

const CARRIERS = Array.from({ length: 120 }, (_, n) => ({
  id: `carrier-${n}`,
  carrier_name: `Carrier ${String(n).padStart(3, '0')}`,
  carrier_code: `CC${n}`,
})) as unknown as Carrier[];

const optionTexts = () => screen.getAllByRole('option').map((option) => option.textContent ?? '');

describe('CarrierSearchSelect (rate-card form) · TRZ-524', () => {
  it('lists every carrier, not the first 50', () => {
    render(<CarrierSearchSelect initialCarriers={CARRIERS} selectedCarrierIds={[]} onSelectionChange={vi.fn()} />);

    fireEvent.click(screen.getByRole('combobox'));

    expect(screen.getAllByRole('option')).toHaveLength(120);
  });

  it('finds the 120th carrier by name and by code, and selects it', () => {
    const onSelectionChange = vi.fn();
    render(
      <CarrierSearchSelect initialCarriers={CARRIERS} selectedCarrierIds={[]} onSelectionChange={onSelectionChange} />,
    );
    fireEvent.click(screen.getByRole('combobox'));
    const search = screen.getByLabelText('Search carriers');

    fireEvent.change(search, { target: { value: 'carrier 119' } });
    expect(optionTexts()).toEqual(['CC119Carrier 119']);

    fireEvent.change(search, { target: { value: 'cc11' } });
    expect(optionTexts()).toHaveLength(11); // CC11 and CC110 to CC119

    fireEvent.change(search, { target: { value: 'Carrier 119' } });
    fireEvent.click(screen.getByRole('option'));
    expect(onSelectionChange).toHaveBeenCalledWith(['carrier-119']);
  });

  it('Enter after typing selects the first match', () => {
    const onSelectionChange = vi.fn();
    render(
      <CarrierSearchSelect initialCarriers={CARRIERS} selectedCarrierIds={[]} onSelectionChange={onSelectionChange} />,
    );
    fireEvent.click(screen.getByRole('combobox'));
    const search = screen.getByLabelText('Search carriers');

    fireEvent.change(search, { target: { value: 'carrier 119' } });
    fireEvent.keyDown(search, { key: 'Enter' });

    expect(onSelectionChange).toHaveBeenCalledWith(['carrier-119']);
  });

  it('shows every match for a broad search, with no 20-result limit', () => {
    render(<CarrierSearchSelect initialCarriers={CARRIERS} selectedCarrierIds={[]} onSelectionChange={vi.fn()} />);
    fireEvent.click(screen.getByRole('combobox'));

    fireEvent.change(screen.getByLabelText('Search carriers'), { target: { value: 'carrier' } });

    expect(screen.getAllByRole('option')).toHaveLength(120);
  });
});

describe('carrier filters in the web app · TRZ-524', () => {
  it('no plain, unsearchable "All Carriers" select remains: every carrier filter is CarrierFilterSelect', () => {
    const appDir = resolve(__dirname, '../../../../..');
    const plain = sourceFiles(appDir).filter((file) =>
      /<SelectItem[^>]*value="all"[^>]*>\s*All Carriers\s*<\/SelectItem>/.test(readFileSync(file, 'utf8')),
    );

    expect(plain.map((file) => relative(appDir, file))).toEqual([]);
  });
});

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    if (name === 'node_modules' || name === '.next' || name === '__tests__') return [];
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return name.endsWith('.tsx') ? [path] : [];
  });
}

describe('CarrierFilterSelect (rate-card lists) · TRZ-524', () => {
  it('lists every carrier after "All Carriers", not the first 50', () => {
    render(<CarrierFilterSelect carriers={CARRIERS} value="" onValueChange={vi.fn()} />);

    fireEvent.click(screen.getByRole('combobox', { name: 'Filter by carrier' }));

    expect(screen.getAllByRole('option')).toHaveLength(121);
  });

  it('finds the 120th carrier by typing and filters by it', () => {
    const onValueChange = vi.fn();
    render(<CarrierFilterSelect carriers={CARRIERS} value="" onValueChange={onValueChange} />);
    fireEvent.click(screen.getByRole('combobox', { name: 'Filter by carrier' }));

    fireEvent.change(screen.getByLabelText('Search carriers'), { target: { value: '119' } });
    const options = screen.getAllByRole('option');
    fireEvent.click(within(options.at(-1)!).getByText('Carrier 119'));

    expect(onValueChange).toHaveBeenCalledWith('carrier-119');
  });

  it('Enter after typing chooses the first match, not "All Carriers"', () => {
    const onValueChange = vi.fn();
    render(<CarrierFilterSelect carriers={CARRIERS} value="" onValueChange={onValueChange} />);
    fireEvent.click(screen.getByRole('combobox', { name: 'Filter by carrier' }));
    const search = screen.getByLabelText('Search carriers');

    fireEvent.change(search, { target: { value: 'carrier 119' } });
    expect(screen.queryByRole('option', { name: /All Carriers/ })).not.toBeInTheDocument();
    fireEvent.keyDown(search, { key: 'Enter' });

    expect(onValueChange).toHaveBeenCalledWith('carrier-119');
    expect(onValueChange).not.toHaveBeenCalledWith('all');
  });

  it('shows the chosen carrier on the button, and clears with "All Carriers"', () => {
    const onValueChange = vi.fn();
    render(<CarrierFilterSelect carriers={CARRIERS} value="carrier-119" onValueChange={onValueChange} />);

    const trigger = screen.getByRole('combobox', { name: 'Filter by carrier' });
    expect(trigger).toHaveTextContent('Carrier 119');

    fireEvent.click(trigger);
    fireEvent.click(screen.getByText('All Carriers'));
    expect(onValueChange).toHaveBeenCalledWith('all');
  });

  it('says "Unknown carrier" for a filter id that is not in the list, not "All Carriers" (review follow-up 5)', () => {
    render(<CarrierFilterSelect carriers={CARRIERS} value="carrier-not-listed" onValueChange={vi.fn()} />);

    const trigger = screen.getByRole('combobox', { name: 'Filter by carrier' });
    expect(trigger).toHaveTextContent('Unknown carrier');
    expect(trigger).not.toHaveTextContent('All Carriers');
  });

  it('says "All Carriers" when no carrier is filtered, for an empty value and for "all"', () => {
    const { unmount } = render(<CarrierFilterSelect carriers={CARRIERS} value="" onValueChange={vi.fn()} />);
    expect(screen.getByRole('combobox', { name: 'Filter by carrier' })).toHaveTextContent('All Carriers');
    unmount();

    render(<CarrierFilterSelect carriers={CARRIERS} value="all" onValueChange={vi.fn()} />);
    expect(screen.getByRole('combobox', { name: 'Filter by carrier' })).toHaveTextContent('All Carriers');
  });
});
