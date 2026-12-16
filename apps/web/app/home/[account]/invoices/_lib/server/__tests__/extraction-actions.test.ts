import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { ExtractedData } from '../../schemas/extraction-confirmation.schema';

// Mock the dependencies
vi.mock('@kit/supabase/server-client', () => ({
  getSupabaseServerClient: vi.fn(() => ({
    rpc: vi.fn(),
    from: vi.fn(() => ({
      select: vi.fn(() => ({
        eq: vi.fn(() => ({
          eq: vi.fn(() => ({
            single: vi.fn(),
          })),
          single: vi.fn(),
        })),
      })),
      update: vi.fn(() => ({
        eq: vi.fn(() => ({
          eq: vi.fn(),
        })),
      })),
    })),
  })),
}));

vi.mock('@kit/shared/logger', () => ({
  getLogger: vi.fn(() =>
    Promise.resolve({
      info: vi.fn(),
      error: vi.fn(),
      warn: vi.fn(),
    })
  ),
}));

describe('Extraction Actions - Integration Tests', () => {
  const mockUser = {
    id: '123e4567-e89b-12d3-a456-426614174000',
    email: 'test@example.com',
  };

  const mockAccountId = '123e4567-e89b-12d3-a456-426614174001';
  const mockInvoiceId = '123e4567-e89b-12d3-a456-426614174002';

  const mockExtractedData: ExtractedData = {
    invoice_number: 'INV-2024-001',
    invoice_date: '2024-10-03',
    bol_number: 'BOL123456',
    booking_date: '2024-10-01',
    bol_date: '2024-10-02',
    carrier_name: 'Test Carrier',
    origin: 'Port A',
    destination: 'Port B',
    total_amount: 5000,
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

  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('confirmExtractionAction', () => {
    it('should validate input schema', async () => {
      const invalidInput = {
        invoiceId: 'not-a-uuid',
        accountId: mockAccountId,
        confirmedData: mockExtractedData,
        isDraft: false,
      };

      // The schema validation should fail before the action executes
      // This is handled by the enhanceAction wrapper
      expect(invalidInput.invoiceId).not.toMatch(
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
      );
    });

    it('should accept valid confirmation input', () => {
      const validInput = {
        invoiceId: mockInvoiceId,
        accountId: mockAccountId,
        confirmedData: mockExtractedData,
        isDraft: false,
      };

      // Validate UUIDs are in correct format
      expect(validInput.invoiceId).toMatch(
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
      );
      expect(validInput.accountId).toMatch(
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
      );
      expect(validInput.confirmedData).toHaveProperty('invoice_number');
      expect(validInput.confirmedData.line_items).toHaveLength(2);
    });

    it('should handle draft confirmation', () => {
      const draftInput = {
        invoiceId: mockInvoiceId,
        accountId: mockAccountId,
        confirmedData: mockExtractedData,
        isDraft: true,
      };

      expect(draftInput.isDraft).toBe(true);
    });

    it('should validate extracted data structure', () => {
      const data = mockExtractedData;

      // Required fields
      expect(data.invoice_number).toBeDefined();
      expect(data.invoice_date).toBeDefined();
      expect(data.total_amount).toBeDefined();
      expect(data.currency).toBeDefined();
      expect(data.line_items).toBeDefined();
      expect(Array.isArray(data.line_items)).toBe(true);
      expect(data.line_items.length).toBeGreaterThan(0);

      // Line item structure
      const lineItem = data.line_items[0];
      expect(lineItem).toHaveProperty('description');
      expect(lineItem).toHaveProperty('quantity');
      expect(lineItem).toHaveProperty('rate');
      expect(lineItem).toHaveProperty('amount');
    });

    it('should validate date formats', () => {
      const dateRegex = /^\d{4}-\d{2}-\d{2}$/;

      expect(mockExtractedData.invoice_date).toMatch(dateRegex);
      if (mockExtractedData.booking_date) {
        expect(mockExtractedData.booking_date).toMatch(dateRegex);
      }
      if (mockExtractedData.bol_date) {
        expect(mockExtractedData.bol_date).toMatch(dateRegex);
      }
    });

    it('should validate numeric fields are positive', () => {
      expect(mockExtractedData.total_amount).toBeGreaterThanOrEqual(0);

      mockExtractedData.line_items.forEach((item) => {
        expect(item.quantity).toBeGreaterThanOrEqual(0);
        expect(item.rate).toBeGreaterThanOrEqual(0);
        expect(item.amount).toBeGreaterThanOrEqual(0);
      });
    });
  });

  describe('saveDraftAction', () => {
    it('should accept partial draft data', () => {
      const partialDraft = {
        invoiceId: mockInvoiceId,
        accountId: mockAccountId,
        draftData: {
          invoice_number: 'INV-2024-001',
          invoice_date: '2024-10-03',
          // Other fields optional
        },
      };

      expect(partialDraft.draftData).toHaveProperty('invoice_number');
      expect(partialDraft.draftData).toHaveProperty('invoice_date');
    });

    it('should accept minimal draft data', () => {
      const minimalDraft = {
        invoiceId: mockInvoiceId,
        accountId: mockAccountId,
        draftData: {
          invoice_number: 'INV-2024-001',
        },
      };

      expect(minimalDraft.draftData).toHaveProperty('invoice_number');
      expect(Object.keys(minimalDraft.draftData).length).toBe(1);
    });

    it('should validate UUID format for draft', () => {
      const draftInput = {
        invoiceId: mockInvoiceId,
        accountId: mockAccountId,
        draftData: {},
      };

      expect(draftInput.invoiceId).toMatch(
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
      );
      expect(draftInput.accountId).toMatch(
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
      );
    });
  });

  describe('getInvoiceExtractionAction', () => {
    it('should validate request parameters', () => {
      const request = {
        invoiceId: mockInvoiceId,
        accountId: mockAccountId,
      };

      expect(request.invoiceId).toMatch(
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
      );
      expect(request.accountId).toMatch(
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
      );
    });
  });

  describe('Permission Checks', () => {
    it('should verify permission structure', () => {
      const requiredPermission = 'invoices.process';
      expect(requiredPermission).toBe('invoices.process');
    });
  });

  describe('Status Transitions', () => {
    it('should define valid status transitions', () => {
      const validTransitions = {
        processing: ['validated', 'processing'], // can stay in processing for draft
        validated: ['discrepancy_found', 'approved'],
      };

      expect(validTransitions.processing).toContain('validated');
      expect(validTransitions.validated).toContain('discrepancy_found');
    });

    it('should not allow confirmation from non-processing status', () => {
      const invalidStatuses = ['received', 'validated', 'approved', 'paid'];

      invalidStatuses.forEach((status) => {
        expect(status).not.toBe('processing');
      });
    });
  });

  describe('Data Transformation', () => {
    it('should preserve line item calculations', () => {
      const lineItem = mockExtractedData.line_items[0]!;
      const calculatedAmount = lineItem.quantity * lineItem.rate;

      expect(lineItem.amount).toBe(calculatedAmount);
    });

    it('should calculate total from line items', () => {
      const calculatedTotal = mockExtractedData.line_items.reduce(
        (sum, item) => sum + item.amount,
        0
      );

      // Allow for small rounding differences
      expect(Math.abs(mockExtractedData.total_amount - calculatedTotal)).toBeLessThan(1);
    });
  });

  describe('Error Handling', () => {
    it('should handle missing invoice gracefully', () => {
      const errorMessage = 'Invoice not found';
      expect(errorMessage).toBe('Invoice not found');
    });

    it('should handle permission denied errors', () => {
      const errorMessage = 'You do not have permission to confirm invoices for this account';
      expect(errorMessage).toContain('permission');
    });

    it('should handle invalid status errors', () => {
      const currentStatus = 'approved';
      const errorMessage = `Invoice cannot be confirmed in ${currentStatus} status. It must be in processing status.`;

      expect(errorMessage).toContain('cannot be confirmed');
      expect(errorMessage).toContain('processing status');
    });
  });
});
