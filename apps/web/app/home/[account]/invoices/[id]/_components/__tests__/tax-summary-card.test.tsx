/**
 * Tests for TaxSummaryCard Component
 *
 * Focused tests covering:
 * - Rendering with complete tax breakdown data
 * - Rendering with partial tax data (some nulls)
 * - Rendering with no tax data (graceful fallback)
 * - Currency formatting
 */

import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { TaxSummaryCard } from '../tax-summary-card';
import type { TaxBreakdown } from '../../../_lib/schemas/enhanced-extracted-data.schema';

describe('TaxSummaryCard', () => {
  const mockCurrency = 'AUD';

  describe('Complete Tax Breakdown', () => {
    it('should render all tax breakdown fields with correct formatting', () => {
      const taxBreakdown: TaxBreakdown = {
        total_before_tax: 1000.00,
        tax_amount: 100.00,
        taxable_amount: 1000.00,
        non_taxable_amount: 0,
      };

      render(<TaxSummaryCard taxBreakdown={taxBreakdown} currency={mockCurrency} />);

      // Check that all amounts are displayed
      expect(screen.getByText(/Total Before Tax/i)).toBeInTheDocument();
      expect(screen.getByText(/A\$1,000\.00/)).toBeInTheDocument();

      expect(screen.getByText(/Tax Amount/i)).toBeInTheDocument();
      expect(screen.getByText(/A\$100\.00/)).toBeInTheDocument();

      expect(screen.getByText(/Taxable Amount/i)).toBeInTheDocument();
      expect(screen.getByText(/Non-Taxable Amount/i)).toBeInTheDocument();
    });
  });

  describe('Partial Tax Data', () => {
    it('should gracefully handle null tax amounts', () => {
      const taxBreakdown: TaxBreakdown = {
        total_before_tax: 1500.00,
        tax_amount: null,
        taxable_amount: null,
        non_taxable_amount: null,
      };

      render(<TaxSummaryCard taxBreakdown={taxBreakdown} currency={mockCurrency} />);

      // Should still display the component
      expect(screen.getByText(/Total Before Tax/i)).toBeInTheDocument();
      expect(screen.getByText(/A\$1,500\.00/)).toBeInTheDocument();

      // Tax Amount should not be shown when null
      expect(screen.queryByText(/Tax Amount/i)).not.toBeInTheDocument();
    });

    it('should display when only tax_amount is provided', () => {
      const taxBreakdown: TaxBreakdown = {
        total_before_tax: null,
        tax_amount: 150.00,
        taxable_amount: null,
        non_taxable_amount: null,
      };

      render(<TaxSummaryCard taxBreakdown={taxBreakdown} currency={mockCurrency} />);

      expect(screen.getByText(/Tax Amount/i)).toBeInTheDocument();
      expect(screen.getByText(/A\$150\.00/)).toBeInTheDocument();
    });
  });

  describe('No Tax Data', () => {
    it('should not render when taxBreakdown is null', () => {
      const { container } = render(<TaxSummaryCard taxBreakdown={null} currency={mockCurrency} />);

      // Component should not render anything
      expect(container.firstChild).toBeNull();
    });

    it('should not render when taxBreakdown is undefined', () => {
      const { container } = render(<TaxSummaryCard taxBreakdown={undefined as any} currency={mockCurrency} />);

      expect(container.firstChild).toBeNull();
    });

    it('should not render when all tax fields are null', () => {
      const taxBreakdown: TaxBreakdown = {
        total_before_tax: null,
        tax_amount: null,
        taxable_amount: null,
        non_taxable_amount: null,
      };

      const { container } = render(<TaxSummaryCard taxBreakdown={taxBreakdown} currency={mockCurrency} />);

      expect(container.firstChild).toBeNull();
    });
  });

  describe('Currency Formatting', () => {
    it('should format amounts using the provided currency code', () => {
      const taxBreakdown: TaxBreakdown = {
        total_before_tax: 2500.50,
        tax_amount: 250.05,
        taxable_amount: 2500.50,
        non_taxable_amount: 0,
      };

      render(<TaxSummaryCard taxBreakdown={taxBreakdown} currency="USD" />);

      // USD formatting should show $
      expect(screen.getByText(/\$2,500\.50/)).toBeInTheDocument();
      expect(screen.getByText(/\$250\.05/)).toBeInTheDocument();
    });

    it('should handle NZD currency formatting', () => {
      const taxBreakdown: TaxBreakdown = {
        total_before_tax: 1234.56,
        tax_amount: 123.46,
        taxable_amount: 1234.56,
        non_taxable_amount: 0,
      };

      render(<TaxSummaryCard taxBreakdown={taxBreakdown} currency="NZD" />);

      // NZD formatting
      expect(screen.getByText(/NZ\$1,234\.56/)).toBeInTheDocument();
    });
  });

  describe('Mixed Taxable/Non-Taxable Amounts', () => {
    it('should display both taxable and non-taxable amounts correctly', () => {
      const taxBreakdown: TaxBreakdown = {
        total_before_tax: 2000.00,
        tax_amount: 150.00,
        taxable_amount: 1500.00,
        non_taxable_amount: 500.00,
      };

      render(<TaxSummaryCard taxBreakdown={taxBreakdown} currency={mockCurrency} />);

      expect(screen.getByText(/Taxable Amount/i)).toBeInTheDocument();
      expect(screen.getByText(/A\$1,500\.00/)).toBeInTheDocument();

      expect(screen.getByText(/Non-Taxable Amount/i)).toBeInTheDocument();
      expect(screen.getByText(/A\$500\.00/)).toBeInTheDocument();
    });
  });

  describe('Tax Category Badge', () => {
    it('should show GST/VAT badge when tax amount exists', () => {
      const taxBreakdown: TaxBreakdown = {
        total_before_tax: 1000.00,
        tax_amount: 100.00,
        taxable_amount: 1000.00,
        non_taxable_amount: 0,
      };

      render(<TaxSummaryCard taxBreakdown={taxBreakdown} currency={mockCurrency} />);

      expect(screen.getByText(/GST\/VAT/i)).toBeInTheDocument();
    });

    it('should show Zero-rated badge when tax amount is zero', () => {
      const taxBreakdown: TaxBreakdown = {
        total_before_tax: 1000.00,
        tax_amount: 0,
        taxable_amount: 0,
        non_taxable_amount: 1000.00,
      };

      render(<TaxSummaryCard taxBreakdown={taxBreakdown} currency={mockCurrency} />);

      expect(screen.getByText(/Zero-rated/i)).toBeInTheDocument();
    });
  });
});
