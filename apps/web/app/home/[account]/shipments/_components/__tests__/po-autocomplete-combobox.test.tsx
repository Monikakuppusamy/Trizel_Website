import React from 'react';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

vi.mock('../../../purchase-orders/_lib/server/po-actions', () => ({
  searchPurchaseOrdersAction: vi.fn().mockResolvedValue([]),
}));

import { searchPurchaseOrdersAction } from '../../../purchase-orders/_lib/server/po-actions';
import { toast } from '@kit/ui/sonner';

vi.mock('@kit/ui/sonner', () => ({
  toast: { error: vi.fn(), success: vi.fn() },
}));

// Stub Popover so the popover content is always visible (no Radix portal in jsdom).
vi.mock('@kit/ui/popover', () => ({
  Popover: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  PopoverTrigger: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  PopoverContent: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

// Minimal Command stubs that always render their children (no cmdk filtering).
vi.mock('@kit/ui/command', () => ({
  Command: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  CommandInput: ({ value, onValueChange, placeholder }: {
    value: string;
    onValueChange: (v: string) => void;
    placeholder?: string;
  }) => (
    <input
      placeholder={placeholder}
      value={value}
      onChange={(e) => onValueChange(e.target.value)}
    />
  ),
  CommandList: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  CommandEmpty: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  CommandGroup: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  CommandItem: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

vi.mock('@kit/ui/use-debounce', () => ({
  useDebounce: <T,>(value: T) => value,
}));

import { PoAutocompleteCombobox } from '../po-autocomplete-combobox';

async function typeQuery(query: string) {
  const user = userEvent.setup();
  const input = screen.getByPlaceholderText('Search PO number...');
  await user.type(input, query);
}

describe('PoAutocompleteCombobox mappingMode', () => {
  it('hides the free-text fallback button when mappingMode={true} and no results', async () => {
    render(
      <PoAutocompleteCombobox
        accountId="acc-1"
        value=""
        selectedPoId={null}
        onValueChange={() => {}}
        mappingMode={true}
      />,
    );

    await typeQuery('LOV-999');

    await waitFor(() => {
      expect(screen.queryByText(/No active POs found/i)).not.toBeNull();
    }, { timeout: 2000 });

    expect(screen.queryByText(/use .* as free text/i)).toBeNull();
  });

  it('renders the free-text fallback button when mappingMode is omitted (default) and no results', async () => {
    render(
      <PoAutocompleteCombobox
        accountId="acc-1"
        value=""
        selectedPoId={null}
        onValueChange={() => {}}
      />,
    );

    await typeQuery('LOV-999');

    await waitFor(() => {
      expect(screen.queryByText(/use .* as free text/i)).not.toBeNull();
    }, { timeout: 2000 });
  });
});

describe('PoAutocompleteCombobox — error handling (UAT Test 5 / 46-09)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // Restore default mock behavior cleared by vi.clearAllMocks()
    (searchPurchaseOrdersAction as unknown as ReturnType<typeof vi.fn>).mockResolvedValue([]);
  });

  it('mappingMode=true: action throws → no toast, results cleared (silent empty state)', async () => {
    (searchPurchaseOrdersAction as unknown as ReturnType<typeof vi.fn>).mockRejectedValueOnce(
      new Error('RLS denied'),
    );

    render(
      <PoAutocompleteCombobox
        accountId="acc-1"
        value=""
        selectedPoId={null}
        onValueChange={() => {}}
        mappingMode
      />,
    );

    await typeQuery('ZZZZZZ');

    await waitFor(() => {
      expect(searchPurchaseOrdersAction).toHaveBeenCalled();
    }, { timeout: 2000 });

    await waitFor(() => {
      expect(screen.queryByText(/No active POs found/i)).not.toBeNull();
    }, { timeout: 2000 });

    expect(toast.error).not.toHaveBeenCalled();
  });

  it('mappingMode omitted (default false): action throws → toast.error fires (create-shipment-dialog path unchanged)', async () => {
    (searchPurchaseOrdersAction as unknown as ReturnType<typeof vi.fn>).mockRejectedValueOnce(
      new Error('network blip'),
    );

    render(
      <PoAutocompleteCombobox
        accountId="acc-1"
        value=""
        selectedPoId={null}
        onValueChange={() => {}}
      />,
    );

    await typeQuery('ABCDEF');

    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledTimes(1);
    }, { timeout: 2000 });

    expect(toast.error).toHaveBeenCalledWith(
      expect.stringContaining('Could not load POs'),
    );
  });

  it('mappingMode=true: action resolves with [] → no toast (empty success path)', async () => {
    (searchPurchaseOrdersAction as unknown as ReturnType<typeof vi.fn>).mockResolvedValueOnce([]);

    render(
      <PoAutocompleteCombobox
        accountId="acc-1"
        value=""
        selectedPoId={null}
        onValueChange={() => {}}
        mappingMode
      />,
    );

    await typeQuery('XYZ123');

    await waitFor(() => {
      expect(searchPurchaseOrdersAction).toHaveBeenCalled();
    }, { timeout: 2000 });

    expect(toast.error).not.toHaveBeenCalled();
  });
});
