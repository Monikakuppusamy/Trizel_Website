import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { useBulkSelection } from '../../_lib/hooks/use-bulk-selection';
import { BulkOperationsToolbar } from '../bulk-operations-toolbar';

// Mock the server actions
vi.mock('../../_lib/server/bulk-validation-actions', () => ({
  bulkValidateInvoicesAction: vi.fn(),
}));

// Mock toast
vi.mock('@kit/ui/sonner', () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
    warning: vi.fn(),
  },
}));

describe('useBulkSelection Hook', () => {
  const mockItems = [
    { id: '1', name: 'Invoice 1' },
    { id: '2', name: 'Invoice 2' },
    { id: '3', name: 'Invoice 3' },
  ];

  it('should initialize with no selections', () => {
    const { result } = renderHook(() =>
      useBulkSelection({ items: mockItems })
    );

    expect(result.current.selectedCount).toBe(0);
    expect(result.current.selectedIds).toEqual([]);
    expect(result.current.allSelected).toBe(false);
  });

  it('should toggle individual item selection', () => {
    const { result } = renderHook(() =>
      useBulkSelection({ items: mockItems })
    );

    // Select first item
    act(() => {
      result.current.toggleSelection('1');
    });

    expect(result.current.selectedCount).toBe(1);
    expect(result.current.isSelected('1')).toBe(true);

    // Deselect first item
    act(() => {
      result.current.toggleSelection('1');
    });

    expect(result.current.selectedCount).toBe(0);
    expect(result.current.isSelected('1')).toBe(false);
  });

  it('should select all items', () => {
    const { result } = renderHook(() =>
      useBulkSelection({ items: mockItems })
    );

    act(() => {
      result.current.selectAll();
    });

    expect(result.current.selectedCount).toBe(3);
    expect(result.current.allSelected).toBe(true);
  });

  it('should deselect all items', () => {
    const { result } = renderHook(() =>
      useBulkSelection({ items: mockItems })
    );

    // Select all first
    act(() => {
      result.current.selectAll();
    });

    // Then deselect all
    act(() => {
      result.current.deselectAll();
    });

    expect(result.current.selectedCount).toBe(0);
    expect(result.current.allSelected).toBe(false);
  });

  it('should respect max selection limit', () => {
    const { result } = renderHook(() =>
      useBulkSelection({ items: mockItems, maxSelection: 2 })
    );

    act(() => {
      result.current.toggleSelection('1');
      result.current.toggleSelection('2');
      result.current.toggleSelection('3'); // Should not be added
    });

    expect(result.current.selectedCount).toBe(2);
    expect(result.current.maxReached).toBe(true);
    expect(result.current.isSelected('3')).toBe(false);
  });

  it('should handle someSelected state correctly', () => {
    const { result } = renderHook(() =>
      useBulkSelection({ items: mockItems })
    );

    act(() => {
      result.current.toggleSelection('1');
    });

    expect(result.current.someSelected).toBe(true);
    expect(result.current.allSelected).toBe(false);
  });

  it('should toggle all items correctly', () => {
    const { result } = renderHook(() =>
      useBulkSelection({ items: mockItems })
    );

    // Toggle all (should select all)
    act(() => {
      result.current.toggleAll();
    });
    expect(result.current.allSelected).toBe(true);

    // Toggle all again (should deselect all)
    act(() => {
      result.current.toggleAll();
    });
    expect(result.current.selectedCount).toBe(0);
  });

  it('should select and deselect multiple items', () => {
    const { result } = renderHook(() =>
      useBulkSelection({ items: mockItems })
    );

    act(() => {
      result.current.selectMultiple(['1', '2']);
    });

    expect(result.current.selectedCount).toBe(2);

    act(() => {
      result.current.deselectMultiple(['1']);
    });

    expect(result.current.selectedCount).toBe(1);
    expect(result.current.isSelected('2')).toBe(true);
  });
});

describe('BulkOperationsToolbar Component', () => {
  const defaultProps = {
    selectedCount: 0,
    totalCount: 10,
    onSelectAll: vi.fn(),
    onDeselectAll: vi.fn(),
    allSelected: false,
    someSelected: false,
    selectedInvoiceIds: [],
    accountId: 'account-123',
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('should render with no selections', () => {
    render(<BulkOperationsToolbar {...defaultProps} />);

    expect(screen.getByText('Select invoices')).toBeInTheDocument();
    expect(screen.queryByText('Validate Selected')).not.toBeInTheDocument();
  });

  it('should show selected count when items are selected', () => {
    render(
      <BulkOperationsToolbar
        {...defaultProps}
        selectedCount={5}
        selectedInvoiceIds={['1', '2', '3', '4', '5']}
      />
    );

    expect(screen.getByText('5')).toBeInTheDocument();
    expect(screen.getByText('selected')).toBeInTheDocument();
    expect(screen.getByText('Validate Selected')).toBeInTheDocument();
  });

  it('should call onDeselectAll when clear button is clicked', () => {
    const onDeselectAll = vi.fn();

    render(
      <BulkOperationsToolbar
        {...defaultProps}
        selectedCount={5}
        selectedInvoiceIds={['1', '2', '3', '4', '5']}
        onDeselectAll={onDeselectAll}
      />
    );

    const clearButton = screen.getByRole('button', { name: /clear/i });
    fireEvent.click(clearButton);

    expect(onDeselectAll).toHaveBeenCalledTimes(1);
  });

  it('should toggle select all checkbox', () => {
    const onSelectAll = vi.fn();
    const onDeselectAll = vi.fn();

    const { rerender } = render(
      <BulkOperationsToolbar
        {...defaultProps}
        onSelectAll={onSelectAll}
        onDeselectAll={onDeselectAll}
      />
    );

    const checkbox = screen.getByRole('checkbox', { name: /select all/i });
    fireEvent.click(checkbox);

    expect(onSelectAll).toHaveBeenCalledTimes(1);

    // Simulate all selected state
    rerender(
      <BulkOperationsToolbar
        {...defaultProps}
        allSelected={true}
        selectedCount={10}
        selectedInvoiceIds={Array.from({ length: 10 }, (_, i) => `${i + 1}`)}
        onSelectAll={onSelectAll}
        onDeselectAll={onDeselectAll}
      />
    );

    fireEvent.click(checkbox);
    expect(onDeselectAll).toHaveBeenCalledTimes(1);
  });

  it('should show indeterminate state when some items are selected', () => {
    render(
      <BulkOperationsToolbar
        {...defaultProps}
        someSelected={true}
        selectedCount={3}
        selectedInvoiceIds={['1', '2', '3']}
      />
    );

    const checkbox = screen.getByRole('checkbox', { name: /select all/i });
    expect(checkbox).toHaveAttribute('data-indeterminate', 'true');
  });

  it('should show correct invoice count text', () => {
    render(
      <BulkOperationsToolbar
        {...defaultProps}
        selectedCount={7}
        totalCount={25}
        selectedInvoiceIds={Array.from({ length: 7 }, (_, i) => `${i + 1}`)}
      />
    );

    expect(screen.getByText('7 of 25 invoice(s)')).toBeInTheDocument();
  });
});

// Helper function to render hooks (simplified version for testing)
function renderHook<T>(callback: () => T) {
  const result: { current: T } = { current: undefined as any };

  function TestComponent() {
    result.current = callback();
    return null;
  }

  render(<TestComponent />);

  return { result };
}

function act(callback: () => void) {
  callback();
}
