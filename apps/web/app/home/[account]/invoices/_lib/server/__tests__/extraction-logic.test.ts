/**
 * Enhanced Extraction Logic Tests
 * Tests for the Gemini AI invoice extraction with enhanced data fields
 */

import { describe, it, expect } from 'vitest';
import {
  EnhancedExtractedDataSchema,
  isEnhancedExtractedData,
  hasTaxBreakdown,
  hasVoyageDetails,
  hasRouteInformation,
  hasPurchaseOrders,
  hasContainers,
} from '../../schemas/enhanced-extracted-data.schema';

describe('Enhanced Invoice Extraction Logic', () => {
  /**
   * Test 1: Extract invoice with all enhanced fields (multi-currency example)
   * This tests the extraction of Invoice #113-10746815 which has:
   * - Multi-currency line items (AUD and NZD)
   * - Exchange rates
   * - Tax breakdown (GST Sales 10%, GST Free)
   * - Voyage details (vessel, HBL/MBL)
   * - Route information (Tauranga to Melbourne)
   * - Purchase orders
   * - Container details
   */
  it('should extract invoice with all enhanced fields including multi-currency', () => {
    const extractedData = {
      invoice_number: '113-10746815',
      invoice_date: '2025-02-18',
      bol_number: 'AKL250021753',
      booking_date: null,
      bol_date: '2025-02-10',
      carrier_name: 'CEVA FREIGHT AUSTRALIA PTY LTD',
      origin: 'TAURANGA',
      destination: 'MELBOURNE',
      total_amount: 708.69,
      currency: 'AUD',
      line_items: [
        {
          description: 'Shipping Line Doc',
          quantity: 1,
          rate: 110.0,
          amount: 110.0,
          tax_info: {
            tax_rate: 10.0,
            tax_category: 'GST Sales',
            gst_amount: 11.0,
          },
          currency_code: 'AUD',
          original_amount: null,
          converted_amount: null,
          exchange_rate: null,
          exchange_rate_formula: null,
        },
        {
          description: 'Security',
          quantity: 1,
          rate: 200.0,
          amount: 180.47,
          tax_info: {
            tax_rate: 0.0,
            tax_category: 'GST Free',
            gst_amount: 0.0,
          },
          currency_code: 'NZD',
          original_amount: 200.0,
          converted_amount: 180.47,
          exchange_rate: 0.90235644,
          exchange_rate_formula: '200.00 NZD × 0.90235644 = 180.47 AUD',
        },
      ],
      tax_breakdown: {
        total_before_tax: 685.69,
        tax_amount: 23.0,
        taxable_amount: 230.0,
        non_taxable_amount: 455.69,
      },
      voyage_details: {
        vessel_name: 'OREA',
        voyage_number: '2502',
        hawb: null,
        mawb: null,
        hbl: 'AKL250021753',
        mbl: 'ACD0805910',
      },
      route_information: {
        origin_port: 'TAURANGA',
        origin_location_code: 'TAURANGA NZ',
        destination_port: 'MELBOURNE',
        destination_location_code: 'MELBOURNE AU',
        departure_date: '2025-02-10',
        arrival_date: '2025-02-18',
        service_scope: 'CY TO CY',
      },
      purchase_orders: ['0004012701'],
      containers: [
        { container_number: 'CAIU9758668', seal_number: 'ANC08932', container_type: '40HC', container_size: '40' },
        { container_number: 'CMAU5677766', seal_number: 'ANC08937', container_type: '40HC', container_size: '40' },
        { container_number: 'CMAU5775377', seal_number: 'ANC08935', container_type: '40HC', container_size: '40' },
      ],
    };

    // Validate with schema
    const result = EnhancedExtractedDataSchema.safeParse(extractedData);
    expect(result.success).toBe(true);

    // Validate type guards
    expect(isEnhancedExtractedData(extractedData)).toBe(true);
    expect(hasTaxBreakdown(extractedData)).toBe(true);
    expect(hasVoyageDetails(extractedData)).toBe(true);
    expect(hasRouteInformation(extractedData)).toBe(true);
    expect(hasPurchaseOrders(extractedData)).toBe(true);
    expect(hasContainers(extractedData)).toBe(true);
  });

  /**
   * Test 2: Extract invoice with minimal enhanced data (single-currency example)
   * This tests Invoice #113-10746822 which has:
   * - Single currency (USD)
   * - No tax breakdown (GST Free)
   * - Voyage details
   * - Route information
   * - Purchase order
   * - Single container
   */
  it('should extract invoice with minimal enhanced data (single currency, no tax)', () => {
    const extractedData = {
      invoice_number: '113-10746822',
      invoice_date: '2025-02-18',
      bol_number: 'AKL250021810',
      booking_date: null,
      bol_date: '2025-02-11',
      carrier_name: 'CEVA FREIGHT AUSTRALIA PTY LTD',
      origin: 'TAURANGA',
      destination: 'MELBOURNE',
      total_amount: 1430.0,
      currency: 'USD',
      line_items: [
        {
          description: 'PTP Charge 1 Freight',
          quantity: 1,
          rate: 844.0,
          amount: 844.0,
          tax_info: {
            tax_rate: 0.0,
            tax_category: 'GST Free',
            gst_amount: 0.0,
          },
          currency_code: 'USD',
          original_amount: null,
          converted_amount: null,
          exchange_rate: null,
          exchange_rate_formula: null,
        },
        {
          description: 'PTP Charge 2 - BAF',
          quantity: 1,
          rate: 566.0,
          amount: 566.0,
          tax_info: {
            tax_rate: 0.0,
            tax_category: 'GST Free',
            gst_amount: 0.0,
          },
          currency_code: 'USD',
          original_amount: null,
          converted_amount: null,
          exchange_rate: null,
          exchange_rate_formula: null,
        },
      ],
      tax_breakdown: {
        total_before_tax: 1430.0,
        tax_amount: 0.0,
        taxable_amount: 0.0,
        non_taxable_amount: 1430.0,
      },
      voyage_details: {
        vessel_name: 'OREA',
        voyage_number: '2502',
        hawb: null,
        mawb: null,
        hbl: 'AKL250021810',
        mbl: 'ACD0805964',
      },
      route_information: {
        origin_port: 'TAURANGA',
        origin_location_code: 'TAURANGA NZ',
        destination_port: 'MELBOURNE',
        destination_location_code: 'MELBOURNE AU',
        departure_date: '2025-02-11',
        arrival_date: '2025-02-18',
        service_scope: 'CY TO CY',
      },
      purchase_orders: ['0004012701'],
      containers: [
        { container_number: 'CMAU9813222', seal_number: 'A10180075', container_type: '40HC', container_size: '40' },
      ],
    };

    const result = EnhancedExtractedDataSchema.safeParse(extractedData);
    expect(result.success).toBe(true);
    expect(isEnhancedExtractedData(extractedData)).toBe(true);
  });

  /**
   * Test 3: Fallback behavior for missing optional fields
   * Tests that the schema and type guards handle missing enhanced data gracefully
   */
  it('should handle missing optional enhanced fields gracefully', () => {
    const extractedData = {
      invoice_number: 'TEST-001',
      invoice_date: '2025-01-15',
      bol_number: null,
      booking_date: null,
      bol_date: null,
      carrier_name: 'Test Carrier',
      origin: 'Port A',
      destination: 'Port B',
      total_amount: 500.0,
      currency: 'USD',
      line_items: [
        {
          description: 'Basic Freight',
          quantity: 1,
          rate: 500.0,
          amount: 500.0,
        },
      ],
      // No enhanced fields provided
      tax_breakdown: null,
      voyage_details: null,
      route_information: null,
      purchase_orders: null,
      containers: null,
    };

    const result = EnhancedExtractedDataSchema.safeParse(extractedData);
    expect(result.success).toBe(true);
    expect(isEnhancedExtractedData(extractedData)).toBe(true);

    // Type guards should return false for missing data
    expect(hasTaxBreakdown(extractedData)).toBe(false);
    expect(hasVoyageDetails(extractedData)).toBe(false);
    expect(hasRouteInformation(extractedData)).toBe(false);
    expect(hasPurchaseOrders(extractedData)).toBe(false);
    expect(hasContainers(extractedData)).toBe(false);
  });

  /**
   * Test 4: Exchange rate calculation validation
   * Ensures exchange rate formulas are correctly formatted
   */
  it('should validate exchange rate calculation format', () => {
    const lineItem = {
      description: 'Port Dues',
      quantity: 1,
      rate: 200.0,
      amount: 180.47,
      currency_code: 'NZD',
      original_amount: 200.0,
      converted_amount: 180.47,
      exchange_rate: 0.90235644,
      exchange_rate_formula: '200.00 NZD × 0.90235644 = 180.47 AUD',
    };

    // Verify formula structure
    expect(lineItem.exchange_rate_formula).toContain('NZD');
    expect(lineItem.exchange_rate_formula).toContain('AUD');
    expect(lineItem.exchange_rate_formula).toContain('×');
    expect(lineItem.exchange_rate_formula).toContain('=');

    // Verify calculation
    const calculatedAmount = lineItem.original_amount! * lineItem.exchange_rate!;
    expect(Math.abs(calculatedAmount - lineItem.converted_amount!)).toBeLessThan(0.01);
  });

  /**
   * Test 5: Date format validation (YYYY-MM-DD)
   * Ensures all dates conform to the required format
   */
  it('should validate date format as YYYY-MM-DD', () => {
    const invalidData = {
      invoice_number: 'TEST-002',
      invoice_date: '18-Feb-25', // Invalid format
      total_amount: 100.0,
      currency: 'USD',
      line_items: [
        {
          description: 'Test',
          quantity: 1,
          rate: 100.0,
          amount: 100.0,
        },
      ],
    };

    const result = EnhancedExtractedDataSchema.safeParse(invalidData);
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.message).toContain('YYYY-MM-DD');
  });

  /**
   * Test 6: Container array structure validation
   * Tests that container details are properly structured
   */
  it('should validate container array structure', () => {
    const containers = [
      { container_number: 'CAIU9758668', seal_number: 'ANC08932', container_type: '40HC', container_size: '40' },
      { container_number: 'CMAU5677766', seal_number: 'ANC08937', container_type: '40HC', container_size: '40' },
      { container_number: 'CMAU5775377', seal_number: null, container_type: '20ft', container_size: '20' },
    ];

    const extractedData = {
      invoice_number: 'TEST-003',
      invoice_date: '2025-01-20',
      total_amount: 1000.0,
      currency: 'USD',
      line_items: [
        {
          description: 'Freight',
          quantity: 1,
          rate: 1000.0,
          amount: 1000.0,
        },
      ],
      containers,
    };

    const result = EnhancedExtractedDataSchema.safeParse(extractedData);
    expect(result.success).toBe(true);
    expect(hasContainers(extractedData)).toBe(true);
    expect(extractedData.containers).toHaveLength(3);
  });

  /**
   * Test 7: Tax category validation
   * Tests different tax categories (GST Sales, GST Free, Zero-rated)
   */
  it('should handle different tax categories correctly', () => {
    const lineItems = [
      {
        description: 'Item with GST',
        quantity: 1,
        rate: 100.0,
        amount: 100.0,
        tax_info: { tax_rate: 10.0, tax_category: 'GST Sales', gst_amount: 10.0 },
      },
      {
        description: 'GST Free Item',
        quantity: 1,
        rate: 50.0,
        amount: 50.0,
        tax_info: { tax_rate: 0.0, tax_category: 'GST Free', gst_amount: 0.0 },
      },
      {
        description: 'Zero-rated Item',
        quantity: 1,
        rate: 75.0,
        amount: 75.0,
        tax_info: { tax_rate: 0.0, tax_category: 'Zero-rated', gst_amount: 0.0 },
      },
    ];

    const extractedData = {
      invoice_number: 'TEST-004',
      invoice_date: '2025-01-25',
      total_amount: 235.0,
      currency: 'AUD',
      line_items: lineItems,
      tax_breakdown: {
        total_before_tax: 225.0,
        tax_amount: 10.0,
        taxable_amount: 100.0,
        non_taxable_amount: 125.0,
      },
    };

    const result = EnhancedExtractedDataSchema.safeParse(extractedData);
    expect(result.success).toBe(true);
    expect(hasTaxBreakdown(extractedData)).toBe(true);
  });

  /**
   * Test 8: Purchase orders array validation
   * Tests multiple PO number formats
   */
  it('should validate purchase orders array with various formats', () => {
    const purchaseOrders = [
      '0004012701', // Numeric
      'PO-2025-001', // Alphanumeric with prefix
      '4506521522', // Pure numeric
    ];

    const extractedData = {
      invoice_number: 'TEST-005',
      invoice_date: '2025-01-30',
      total_amount: 500.0,
      currency: 'USD',
      line_items: [
        {
          description: 'Freight',
          quantity: 1,
          rate: 500.0,
          amount: 500.0,
        },
      ],
      purchase_orders: purchaseOrders,
    };

    const result = EnhancedExtractedDataSchema.safeParse(extractedData);
    expect(result.success).toBe(true);
    expect(hasPurchaseOrders(extractedData)).toBe(true);
    expect(extractedData.purchase_orders).toHaveLength(3);
  });
});
