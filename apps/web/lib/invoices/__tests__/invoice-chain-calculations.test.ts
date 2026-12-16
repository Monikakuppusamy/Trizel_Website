import { describe, it, expect } from 'vitest';
import {
  calculateInvoiceChainMarkup,
  buildInvoiceChain,
  calculateTotalMarkupInChain,
  validateInvoiceChain,
  getInvoiceChainDepth,
  type Invoice,
  type InvoiceChainNode
} from '../invoice-chain-calculations';

describe('Invoice Chain Calculations', () => {
  const createMockInvoice = (overrides?: Partial<Invoice>): Invoice => ({
    id: 'invoice-1',
    amount: 1000,
    currency: 'USD',
    parent_invoice_id: null,
    subcontractor_account_id: null,
    markup_percentage: null,
    markup_type: null,
    ...overrides,
  });

  describe('calculateInvoiceChainMarkup', () => {
    it('should calculate single level percentage markup', () => {
      const parentInvoice = createMockInvoice({ amount: 1000 });
      const result = calculateInvoiceChainMarkup(parentInvoice, 20, 'percentage');
      
      expect(result.baseAmount).toBe(1000);
      expect(result.markupAmount).toBe(200);
      expect(result.totalAmount).toBe(1200);
    });

    it('should calculate single level fixed markup', () => {
      const parentInvoice = createMockInvoice({ amount: 1000 });
      const result = calculateInvoiceChainMarkup(parentInvoice, 150, 'fixed');
      
      expect(result.baseAmount).toBe(1000);
      expect(result.markupAmount).toBe(150);
      expect(result.totalAmount).toBe(1150);
    });

    it('should handle zero markup', () => {
      const parentInvoice = createMockInvoice({ amount: 1000 });
      const result = calculateInvoiceChainMarkup(parentInvoice, 0, 'percentage');
      
      expect(result.baseAmount).toBe(1000);
      expect(result.markupAmount).toBe(0);
      expect(result.totalAmount).toBe(1000);
    });

    it('should handle decimal amounts', () => {
      const parentInvoice = createMockInvoice({ amount: 999.99 });
      const result = calculateInvoiceChainMarkup(parentInvoice, 10, 'percentage');
      
      expect(result.baseAmount).toBe(999.99);
      expect(result.markupAmount).toBeCloseTo(100, 2);
      expect(result.totalAmount).toBeCloseTo(1099.99, 2);
    });
  });

  describe('buildInvoiceChain', () => {
    it('should build a simple two-level chain', () => {
      const invoices: Invoice[] = [
        createMockInvoice({ id: 'inv-1', amount: 1000, parent_invoice_id: null }),
        createMockInvoice({ 
          id: 'inv-2', 
          amount: 1200, 
          parent_invoice_id: 'inv-1',
          markup_percentage: 20,
          markup_type: 'percentage'
        }),
      ];

      const chain = buildInvoiceChain(invoices, 'inv-2');
      
      expect(chain).toBeDefined();
      expect(chain!.invoice.id).toBe('inv-2');
      expect(chain!.level).toBe(1);
      expect(chain!.parent).toBeDefined();
      expect(chain!.parent!.invoice.id).toBe('inv-1');
      expect(chain!.parent!.level).toBe(0);
      expect(chain!.parent!.parent).toBeNull();
    });

    it('should build a three-level chain', () => {
      const invoices: Invoice[] = [
        createMockInvoice({ id: 'inv-1', amount: 1000, parent_invoice_id: null }),
        createMockInvoice({ 
          id: 'inv-2', 
          amount: 1200, 
          parent_invoice_id: 'inv-1',
          markup_percentage: 20,
          markup_type: 'percentage'
        }),
        createMockInvoice({ 
          id: 'inv-3', 
          amount: 1350, 
          parent_invoice_id: 'inv-2',
          markup_percentage: 150,
          markup_type: 'fixed'
        }),
      ];

      const chain = buildInvoiceChain(invoices, 'inv-3');
      
      expect(chain).toBeDefined();
      expect(chain!.invoice.id).toBe('inv-3');
      expect(chain!.level).toBe(2);
      expect(chain!.parent!.invoice.id).toBe('inv-2');
      expect(chain!.parent!.level).toBe(1);
      expect(chain!.parent!.parent!.invoice.id).toBe('inv-1');
      expect(chain!.parent!.parent!.level).toBe(0);
    });

    it('should handle missing parent invoice', () => {
      const invoices: Invoice[] = [
        createMockInvoice({ 
          id: 'inv-2', 
          amount: 1200, 
          parent_invoice_id: 'inv-1', // Parent doesn't exist
        }),
      ];

      const chain = buildInvoiceChain(invoices, 'inv-2');
      
      expect(chain).toBeDefined();
      expect(chain!.invoice.id).toBe('inv-2');
      expect(chain!.parent).toBeNull();
    });

    it('should return null for non-existent invoice', () => {
      const invoices: Invoice[] = [
        createMockInvoice({ id: 'inv-1' }),
      ];

      const chain = buildInvoiceChain(invoices, 'non-existent');
      expect(chain).toBeNull();
    });
  });

  describe('calculateTotalMarkupInChain', () => {
    it('should calculate total markup for two-level chain', () => {
      const chain: InvoiceChainNode = {
        invoice: createMockInvoice({ 
          id: 'inv-2', 
          amount: 1200,
          markup_percentage: 20,
          markup_type: 'percentage'
        }),
        level: 1,
        parent: {
          invoice: createMockInvoice({ id: 'inv-1', amount: 1000 }),
          level: 0,
          parent: null,
        },
      };

      const total = calculateTotalMarkupInChain(chain);
      expect(total).toBe(200); // 20% of 1000
    });

    it('should calculate total markup for three-level chain', () => {
      const chain: InvoiceChainNode = {
        invoice: createMockInvoice({ 
          id: 'inv-3', 
          amount: 1350,
          markup_percentage: 150,
          markup_type: 'fixed'
        }),
        level: 2,
        parent: {
          invoice: createMockInvoice({ 
            id: 'inv-2', 
            amount: 1200,
            markup_percentage: 20,
            markup_type: 'percentage'
          }),
          level: 1,
          parent: {
            invoice: createMockInvoice({ id: 'inv-1', amount: 1000 }),
            level: 0,
            parent: null,
          },
        },
      };

      const total = calculateTotalMarkupInChain(chain);
      expect(total).toBe(350); // 200 (20% of 1000) + 150 (fixed)
    });

    it('should handle chain with no markup', () => {
      const chain: InvoiceChainNode = {
        invoice: createMockInvoice({ id: 'inv-1', amount: 1000 }),
        level: 0,
        parent: null,
      };

      const total = calculateTotalMarkupInChain(chain);
      expect(total).toBe(0);
    });
  });

  describe('validateInvoiceChain', () => {
    it('should validate a valid chain', () => {
      const invoices: Invoice[] = [
        createMockInvoice({ id: 'inv-1', amount: 1000 }),
        createMockInvoice({ 
          id: 'inv-2', 
          amount: 1200, 
          parent_invoice_id: 'inv-1',
          markup_percentage: 20,
          markup_type: 'percentage'
        }),
      ];

      const result = validateInvoiceChain(invoices);
      expect(result.isValid).toBe(true);
      expect(result.errors).toHaveLength(0);
    });

    it('should detect circular reference', () => {
      const invoices: Invoice[] = [
        createMockInvoice({ id: 'inv-1', parent_invoice_id: 'inv-2' }),
        createMockInvoice({ id: 'inv-2', parent_invoice_id: 'inv-1' }),
      ];

      const result = validateInvoiceChain(invoices);
      expect(result.isValid).toBe(false);
      expect(result.errors).toContain('Circular reference detected in invoice chain');
    });

    it('should detect missing parent', () => {
      const invoices: Invoice[] = [
        createMockInvoice({ 
          id: 'inv-2', 
          parent_invoice_id: 'inv-1' // Parent doesn't exist
        }),
      ];

      const result = validateInvoiceChain(invoices);
      expect(result.isValid).toBe(false);
      expect(result.errors).toContain('Parent invoice inv-1 not found for invoice inv-2');
    });

    it('should detect amount mismatch', () => {
      const invoices: Invoice[] = [
        createMockInvoice({ id: 'inv-1', amount: 1000 }),
        createMockInvoice({ 
          id: 'inv-2', 
          amount: 1100, // Should be 1200 with 20% markup
          parent_invoice_id: 'inv-1',
          markup_percentage: 20,
          markup_type: 'percentage'
        }),
      ];

      const result = validateInvoiceChain(invoices);
      expect(result.isValid).toBe(false);
      expect(result.errors[0]).toMatch(/Amount mismatch for invoice inv-2/);
    });
  });

  describe('getInvoiceChainDepth', () => {
    it('should return 0 for single invoice', () => {
      const chain: InvoiceChainNode = {
        invoice: createMockInvoice({ id: 'inv-1' }),
        level: 0,
        parent: null,
      };

      expect(getInvoiceChainDepth(chain)).toBe(0);
    });

    it('should return correct depth for multi-level chain', () => {
      const chain: InvoiceChainNode = {
        invoice: createMockInvoice({ id: 'inv-3' }),
        level: 2,
        parent: {
          invoice: createMockInvoice({ id: 'inv-2' }),
          level: 1,
          parent: {
            invoice: createMockInvoice({ id: 'inv-1' }),
            level: 0,
            parent: null,
          },
        },
      };

      expect(getInvoiceChainDepth(chain)).toBe(2);
    });
  });
});