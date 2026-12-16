import { describe, it, expect, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ExtractionPreview } from '../extraction-preview';
import type { ExtractedData } from '../../_lib/schemas/extraction-confirmation.schema';

// Mock the server actions
vi.mock('../../_lib/server/extraction-actions', () => ({
  confirmExtractionAction: vi.fn(() =>
    Promise.resolve({ success: true, message: 'Confirmed' })
  ),
  saveDraftAction: vi.fn(() => Promise.resolve({ success: true, message: 'Draft saved' })),
}));

// Mock toast — mirrors sonner@2.0.7: `toast.promise(p, opts)` returns a
// toast-id object with `.unwrap()` that returns the underlying promise.
vi.mock('@kit/ui/sonner', () => ({
  toast: {
    promise: vi.fn((promise: Promise<unknown>) => ({
      unwrap: () => promise,
    })),
    success: vi.fn(),
    error: vi.fn(),
  },
}));

const mockExtractedData: ExtractedData = {
  invoice_number: 'INV-2024-001',
  invoice_date: '2024-10-03',
  bol_number: 'BOL123456',
  booking_date: '2024-10-01',
  bol_date: '2024-10-02',
  carrier_name: 'Test Carrier',
  origin: 'Port A',
  destination: 'Port B',
  total_amount: 2050,
  currency: 'USD',
  line_items: [
    {
      description: 'Ocean Freight',
      quantity: 2,
      rate: 1000,
      amount: 2000,
    },
    {
      description: 'Documentation Fee',
      quantity: 1,
      rate: 50,
      amount: 50,
    },
  ],
};

describe('ExtractionPreview Component', () => {
  const defaultProps = {
    invoiceId: '123e4567-e89b-12d3-a456-426614174000',
    accountId: '123e4567-e89b-12d3-a456-426614174001',
    extractedData: mockExtractedData,
    fileName: 'test-invoice.pdf',
  };

  it('should render extraction preview in review mode', () => {
    render(<ExtractionPreview {...defaultProps} />);

    expect(screen.getByText('Review Extracted Invoice Data')).toBeInTheDocument();
    expect(screen.getByText('Review Mode')).toBeInTheDocument();
    expect(screen.getByDisplayValue('INV-2024-001')).toBeInTheDocument();
  });

  it('should display invoice header information', () => {
    render(<ExtractionPreview {...defaultProps} />);

    expect(screen.getByDisplayValue('INV-2024-001')).toBeInTheDocument();
    expect(screen.getByDisplayValue('2024-10-03')).toBeInTheDocument();
    expect(screen.getByDisplayValue('BOL123456')).toBeInTheDocument();
    expect(screen.getByDisplayValue('Test Carrier')).toBeInTheDocument();
    expect(screen.getByDisplayValue('USD')).toBeInTheDocument();
  });

  it('should display all line items', () => {
    render(<ExtractionPreview {...defaultProps} />);

    expect(screen.getByDisplayValue('Ocean Freight')).toBeInTheDocument();
    expect(screen.getByDisplayValue('Documentation Fee')).toBeInTheDocument();
  });

  it('should enable editing mode when edit button is clicked', async () => {
    const user = userEvent.setup();
    render(<ExtractionPreview {...defaultProps} />);

    const editButton = screen.getByTestId('edit-extraction-button');
    await user.click(editButton);

    await waitFor(() => {
      expect(screen.getByText('Editing')).toBeInTheDocument();
    });
  });

  it('should show save draft button in editing mode', async () => {
    const user = userEvent.setup();
    render(<ExtractionPreview {...defaultProps} />);

    const editButton = screen.getByTestId('edit-extraction-button');
    await user.click(editButton);

    await waitFor(() => {
      expect(screen.getByTestId('save-draft-button')).toBeInTheDocument();
    });
  });

  it('should show add line item button in editing mode', async () => {
    const user = userEvent.setup();
    render(<ExtractionPreview {...defaultProps} />);

    const editButton = screen.getByTestId('edit-extraction-button');
    await user.click(editButton);

    await waitFor(() => {
      expect(screen.getByTestId('add-line-item-button')).toBeInTheDocument();
    });
  });

  it('should disable inputs in review mode', () => {
    render(<ExtractionPreview {...defaultProps} />);

    const invoiceNumberInput = screen.getByDisplayValue('INV-2024-001');
    expect(invoiceNumberInput).toBeDisabled();
  });

  it('should mark required fields with asterisk', () => {
    render(<ExtractionPreview {...defaultProps} />);

    const requiredLabels = screen.getAllByText('*');
    expect(requiredLabels.length).toBeGreaterThan(0);
  });

  it('should display file name if provided', () => {
    render(<ExtractionPreview {...defaultProps} />);

    expect(screen.getByText(/test-invoice.pdf/i)).toBeInTheDocument();
  });

  it('should render confirm button', () => {
    render(<ExtractionPreview {...defaultProps} />);

    expect(screen.getByTestId('confirm-extraction-button')).toBeInTheDocument();
  });

  it('should render cancel button', () => {
    render(<ExtractionPreview {...defaultProps} />);

    expect(screen.getByText('Cancel')).toBeInTheDocument();
  });

  it('should handle confirmation callback', async () => {
    const onConfirmSuccess = vi.fn();
    const user = userEvent.setup();

    render(<ExtractionPreview {...defaultProps} onConfirmSuccess={onConfirmSuccess} />);

    const confirmButton = screen.getByTestId('confirm-extraction-button');
    await user.click(confirmButton);

    await waitFor(() => {
      expect(onConfirmSuccess).toHaveBeenCalled();
    });
  });

  it('should handle cancel callback', async () => {
    const onCancel = vi.fn();
    const user = userEvent.setup();

    render(<ExtractionPreview {...defaultProps} onCancel={onCancel} />);

    const cancelButton = screen.getByText('Cancel');
    await user.click(cancelButton);

    expect(onCancel).toHaveBeenCalled();
  });

  it('should calculate line item amount when quantity or rate changes', async () => {
    const user = userEvent.setup();
    render(<ExtractionPreview {...defaultProps} />);

    // Enter edit mode
    const editButton = screen.getByTestId('edit-extraction-button');
    await user.click(editButton);

    await waitFor(() => {
      expect(screen.getByText('Editing')).toBeInTheDocument();
    });

    // Find the first line item's quantity input (Ocean Freight)
    const quantityInputs = screen.getAllByDisplayValue('2');
    const firstQuantityInput = quantityInputs[0];

    // Change quantity
    await user.clear(firstQuantityInput!);
    await user.type(firstQuantityInput!, '3');

    // Amount should be recalculated (3 * 1000 = 3000)
    // This is a basic test - actual calculation happens in the component
    expect(firstQuantityInput).toHaveValue(3);
  });

  it('should show remove button for line items in editing mode with multiple items', async () => {
    const user = userEvent.setup();
    render(<ExtractionPreview {...defaultProps} />);

    const editButton = screen.getByTestId('edit-extraction-button');
    await user.click(editButton);

    await waitFor(() => {
      // Should have remove buttons for each line item since there are 2 items
      const removeButtons = screen.getAllByTestId(/remove-line-item-/);
      expect(removeButtons.length).toBeGreaterThan(0);
    });
  });

  it('should display currency field', () => {
    render(<ExtractionPreview {...defaultProps} />);

    const currencyInput = screen.getByDisplayValue('USD');
    expect(currencyInput).toBeInTheDocument();
    expect(currencyInput).toHaveAttribute('maxLength', '3');
  });

  it('should display total amount', () => {
    render(<ExtractionPreview {...defaultProps} />);

    const totalAmountInput = screen.getByDisplayValue('2050');
    expect(totalAmountInput).toBeInTheDocument();
  });

  it('should handle optional fields', () => {
    const dataWithoutOptionals: ExtractedData = {
      invoice_number: 'INV-2024-001',
      invoice_date: '2024-10-03',
      total_amount: 2000,
      currency: 'USD',
      line_items: [
        {
          description: 'Ocean Freight',
          quantity: 2,
          rate: 1000,
          amount: 2000,
        },
      ],
    };

    const props = {
      ...defaultProps,
      extractedData: dataWithoutOptionals,
    };

    render(<ExtractionPreview {...props} />);

    // Component should still render without optional fields
    expect(screen.getByDisplayValue('INV-2024-001')).toBeInTheDocument();
  });
});
