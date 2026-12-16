/**
 * Backward Compatibility Tests
 *
 * Ensures that old invoices without enhanced extraction data continue to work correctly.
 * Tests graceful handling of missing/null enhanced fields and mixed data scenarios.
 */

import { describe, it, expect } from 'vitest';
import {
  isEnhancedExtractedData,
  hasTaxBreakdown,
  hasVoyageDetails,
  hasRouteInformation,
  hasPurchaseOrders,
  hasContainers,
  type EnhancedExtractedData,
} from '../enhanced-extracted-data.schema';

describe('Backward Compatibility - Old Invoice Data', () => {
  /**
   * Test 1: Invoice with no extracted_data field
   * Old invoices might not have extracted_data at all
   */
  it('should handle invoices with no extracted_data field', () => {
    const oldInvoice = {
      id: 'test-invoice-1',
      invoice_number: 'INV-001',
      total_amount: 1000,
      // No extracted_data field
    };

    // Type guards should return false for null/undefined
    expect(hasTaxBreakdown(null)).toBe(false);
    expect(hasTaxBreakdown(undefined)).toBe(false);
    expect(hasVoyageDetails(null)).toBe(false);
    expect(hasRouteInformation(null)).toBe(false);
    expect(hasPurchaseOrders(null)).toBe(false);
    expect(hasContainers(null)).toBe(false);
  });

  /**
   * Test 2: Invoice with old extracted_data structure (no enhanced fields)
   * Older invoices only have basic extraction fields
   */
  it('should handle invoices with old extracted_data structure', () => {
    const oldExtractedData = {
      invoice_number: 'INV-2024-001',
      invoice_date: '2024-01-15',
      bol_number: 'BOL123456',
      carrier_name: 'Test Carrier',
      origin: 'Sydney',
      destination: 'Melbourne',
      total_amount: 5000,
      currency: 'AUD',
      line_items: [
        {
          description: 'Freight Charge',
          quantity: 1,
          rate: 5000,
          amount: 5000,
        },
      ],
      // No enhanced fields (tax_breakdown, voyage_details, etc.)
    };

    // Should fail enhanced data validation due to missing enhanced fields structure
    // but basic data should be parseable
    expect(oldExtractedData.invoice_number).toBe('INV-2024-001');
    expect(oldExtractedData.line_items).toHaveLength(1);

    // Type guards should return false for missing enhanced fields
    expect(hasTaxBreakdown(oldExtractedData as any)).toBe(false);
    expect(hasVoyageDetails(oldExtractedData as any)).toBe(false);
    expect(hasRouteInformation(oldExtractedData as any)).toBe(false);
    expect(hasPurchaseOrders(oldExtractedData as any)).toBe(false);
    expect(hasContainers(oldExtractedData as any)).toBe(false);
  });

  /**
   * Test 3: Mixed data scenario - some enhanced fields present, others missing
   * Invoices during migration period might have partial enhanced data
   */
  it('should handle mixed data with some enhanced fields present', () => {
    const mixedData: Partial<EnhancedExtractedData> = {
      invoice_number: 'INV-2024-002',
      invoice_date: '2024-02-20',
      total_amount: 3000,
      currency: 'AUD',
      line_items: [
        {
          description: 'Freight',
          quantity: 1,
          rate: 3000,
          amount: 3000,
        },
      ],
      // Only tax_breakdown present, other enhanced fields missing
      tax_breakdown: {
        total_before_tax: 2727.27,
        tax_amount: 272.73,
        taxable_amount: 2727.27,
        non_taxable_amount: 0,
      },
      // voyage_details: null (missing)
      // route_information: null (missing)
      // purchase_orders: null (missing)
      // containers: null (missing)
    };

    // Should have tax breakdown
    expect(hasTaxBreakdown(mixedData as EnhancedExtractedData)).toBe(true);

    // Should not have other enhanced fields
    expect(hasVoyageDetails(mixedData as EnhancedExtractedData)).toBe(false);
    expect(hasRouteInformation(mixedData as EnhancedExtractedData)).toBe(false);
    expect(hasPurchaseOrders(mixedData as EnhancedExtractedData)).toBe(false);
    expect(hasContainers(mixedData as EnhancedExtractedData)).toBe(false);
  });

  /**
   * Test 4: Empty enhanced field objects (all properties null)
   * AI might return empty objects when data cannot be extracted
   */
  it('should handle enhanced fields with all null properties', () => {
    const dataWithEmptyFields: Partial<EnhancedExtractedData> = {
      invoice_number: 'INV-2024-003',
      invoice_date: '2024-03-10',
      total_amount: 1500,
      currency: 'AUD',
      line_items: [
        {
          description: 'Charge',
          quantity: 1,
          rate: 1500,
          amount: 1500,
        },
      ],
      // Enhanced fields exist but all properties are null
      tax_breakdown: {
        total_before_tax: null,
        tax_amount: null,
        taxable_amount: null,
        non_taxable_amount: null,
      },
      voyage_details: {
        vessel_name: null,
        voyage_number: null,
        hawb: null,
        mawb: null,
        hbl: null,
        mbl: null,
      },
    };

    // Type guards should return false for empty objects
    expect(hasTaxBreakdown(dataWithEmptyFields as EnhancedExtractedData)).toBe(false);
    expect(hasVoyageDetails(dataWithEmptyFields as EnhancedExtractedData)).toBe(false);
  });

  /**
   * Test 5: Empty arrays for purchase orders and containers
   * AI might return empty arrays when no data is found
   */
  it('should handle empty arrays for purchase orders and containers', () => {
    const dataWithEmptyArrays: Partial<EnhancedExtractedData> = {
      invoice_number: 'INV-2024-004',
      invoice_date: '2024-04-05',
      total_amount: 2000,
      currency: 'AUD',
      line_items: [
        {
          description: 'Service',
          quantity: 1,
          rate: 2000,
          amount: 2000,
        },
      ],
      purchase_orders: [], // Empty array
      containers: [], // Empty array
    };

    // Type guards should return false for empty arrays
    expect(hasPurchaseOrders(dataWithEmptyArrays as EnhancedExtractedData)).toBe(false);
    expect(hasContainers(dataWithEmptyArrays as EnhancedExtractedData)).toBe(false);
  });

  /**
   * Test 6: Invalid/malformed enhanced data should not crash
   * Handle data corruption or unexpected structures gracefully
   */
  it('should handle invalid/malformed enhanced data without crashing', () => {
    const malformedData = {
      invoice_number: 'INV-2024-005',
      invoice_date: '2024-05-15',
      total_amount: 1000,
      currency: 'AUD',
      line_items: [
        {
          description: 'Test',
          quantity: 1,
          rate: 1000,
          amount: 1000,
        },
      ],
      tax_breakdown: 'invalid-string-instead-of-object', // Malformed
      voyage_details: 12345, // Wrong type
      purchase_orders: 'PO-001', // Should be array
    };

    // Type guards should safely return false
    expect(() => hasTaxBreakdown(malformedData as any)).not.toThrow();
    expect(() => hasVoyageDetails(malformedData as any)).not.toThrow();
    expect(() => hasPurchaseOrders(malformedData as any)).not.toThrow();

    expect(hasTaxBreakdown(malformedData as any)).toBe(false);
    expect(hasVoyageDetails(malformedData as any)).toBe(false);
    expect(hasPurchaseOrders(malformedData as any)).toBe(false);
  });

  /**
   * Test 7: Type guard for isEnhancedExtractedData with old data
   * Verify the main type guard handles backward compatibility
   */
  it('should correctly identify enhanced vs old data with isEnhancedExtractedData', () => {
    const oldData = {
      invoice_number: 'INV-OLD-001',
      invoice_date: '2023-12-01',
      total_amount: 1000,
      currency: 'AUD',
      line_items: [
        {
          description: 'Old Charge',
          quantity: 1,
          rate: 1000,
          amount: 1000,
        },
      ],
    };

    const enhancedData = {
      invoice_number: 'INV-NEW-001',
      invoice_date: '2024-06-01',
      total_amount: 2000,
      currency: 'AUD',
      line_items: [
        {
          description: 'New Charge',
          quantity: 1,
          rate: 2000,
          amount: 2000,
        },
      ],
      tax_breakdown: {
        total_before_tax: 1818.18,
        tax_amount: 181.82,
        taxable_amount: 1818.18,
        non_taxable_amount: 0,
      },
    };

    // Old data should still pass basic validation
    expect(isEnhancedExtractedData(oldData)).toBe(true);

    // Enhanced data should also pass
    expect(isEnhancedExtractedData(enhancedData)).toBe(true);

    // Invalid data should fail
    expect(isEnhancedExtractedData(null)).toBe(false);
    expect(isEnhancedExtractedData(undefined)).toBe(false);
    expect(isEnhancedExtractedData({})).toBe(false);
    expect(isEnhancedExtractedData('invalid')).toBe(false);
  });

  /**
   * Test 8: Partial route information with missing dates
   * Route data might be extracted partially
   */
  it('should handle partial route information gracefully', () => {
    const partialRouteData: Partial<EnhancedExtractedData> = {
      invoice_number: 'INV-2024-006',
      invoice_date: '2024-07-10',
      total_amount: 3500,
      currency: 'AUD',
      line_items: [
        {
          description: 'Freight',
          quantity: 1,
          rate: 3500,
          amount: 3500,
        },
      ],
      route_information: {
        origin_port: 'Sydney',
        destination_port: 'Melbourne',
        // Missing dates and location codes
        origin_location_code: null,
        destination_location_code: null,
        departure_date: null,
        arrival_date: null,
        service_scope: null,
      },
    };

    // Should still recognize route information exists (has origin and destination)
    expect(hasRouteInformation(partialRouteData as EnhancedExtractedData)).toBe(true);

    // Verify the partial data is accessible
    expect(partialRouteData.route_information?.origin_port).toBe('Sydney');
    expect(partialRouteData.route_information?.destination_port).toBe('Melbourne');
    expect(partialRouteData.route_information?.departure_date).toBeNull();
  });
});
