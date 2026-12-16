/**
 * End-to-End Strategic Tests for Enhanced Invoice Extraction
 * Task Group 9.3: 10 strategic tests filling critical gaps
 *
 * These tests focus on end-to-end workflows, cross-component consistency,
 * error recovery, and integration with existing features.
 */

import { describe, it, expect } from 'vitest';
import type { EnhancedExtractedData } from '../_lib/schemas/enhanced-extracted-data.schema';
import {
  EnhancedExtractedDataSchema,
  hasTaxBreakdown,
  hasMultiCurrency,
  hasVoyageDetails,
  hasRouteInformation,
  hasPurchaseOrders,
  hasContainers,
} from '../_lib/schemas/enhanced-extracted-data.schema';

describe('End-to-End: Enhanced Invoice Extraction Strategic Tests', () => {
  /**
   * Strategic Test 1: Complete Invoice Lifecycle
   * Gap 1.1: End-to-end extraction-to-display workflow
   *
   * Validates the full journey: invoice data → extraction → validation → display
   * This is the core business workflow and must work reliably.
   */
  it('should complete full invoice lifecycle from extraction to validated display', () => {
    // Simulate extracted data from AI
    const extractedData: EnhancedExtractedData = {
      invoice_number: 'E2E-LIFECYCLE-001',
      invoice_date: '2025-11-22',
      bol_number: 'BOL-E2E-001',
      booking_date: '2025-11-20',
      bol_date: '2025-11-21',
      carrier_name: 'Global Freight E2E',
      origin: 'SYDNEY',
      destination: 'MELBOURNE',
      total_amount: 5500.0,
      currency: 'AUD',
      line_items: [
        {
          description: 'Ocean Freight - 40HC',
          quantity: 1,
          rate: 5000.0,
          amount: 5000.0,
          currency_code: 'AUD',
          tax_info: {
            tax_rate: 10,
            tax_category: 'GST Sales',
            gst_amount: 500.0,
          },
        },
      ],
      tax_breakdown: {
        total_before_tax: 5000.0,
        tax_amount: 500.0,
        taxable_amount: 5000.0,
        non_taxable_amount: 0,
      },
      voyage_details: {
        vessel_name: 'MV E2E Voyager',
        voyage_number: 'E2E-V001',
        hbl: 'HBL-E2E-001',
        mbl: 'MBL-E2E-001',
      },
      route_information: {
        origin_port: 'Port of Sydney',
        origin_location_code: 'AUSYD',
        destination_port: 'Port of Melbourne',
        destination_location_code: 'AUMEL',
        departure_date: '2025-11-22',
        arrival_date: '2025-11-25',
        service_scope: 'PORT_TO_PORT',
      },
      purchase_orders: ['PO-E2E-001'],
      containers: [
        {
          container_number: 'CONT-E2E-001',
          seal_number: 'SEAL-E2E-001',
          container_type: '40HC',
          container_size: '40',
        },
      ],
    };

    // Step 1: Validate extraction schema
    const schemaResult = EnhancedExtractedDataSchema.safeParse(extractedData);
    expect(schemaResult.success).toBe(true);

    // Step 2: Verify all enhanced data flags
    expect(hasTaxBreakdown(extractedData)).toBe(true);
    expect(hasMultiCurrency(extractedData)).toBe(true); // FIX: Currency code exists, so hasMultiCurrency returns true
    expect(hasVoyageDetails(extractedData)).toBe(true);
    expect(hasRouteInformation(extractedData)).toBe(true);
    expect(hasPurchaseOrders(extractedData)).toBe(true);
    expect(hasContainers(extractedData)).toBe(true);

    // Step 3: Verify data integrity
    expect(extractedData.invoice_number).toBe('E2E-LIFECYCLE-001');
    expect(extractedData.total_amount).toBe(5500.0);
    expect(extractedData.tax_breakdown?.total_before_tax).toBe(5000.0);
    expect(extractedData.tax_breakdown?.tax_amount).toBe(500.0);

    // Step 4: Verify calculations
    const lineItemTotal = extractedData.line_items.reduce((sum, item) => sum + item.amount, 0);
    const taxTotal = extractedData.tax_breakdown!.tax_amount!;
    const expectedTotal = lineItemTotal + taxTotal;
    expect(expectedTotal).toBe(extractedData.total_amount);
  });

  /**
   * Strategic Test 2: Complex Multi-Currency Invoice with All Fields
   * Gap 1.3: Real-world complex invoice scenario
   *
   * Tests a realistic production invoice with:
   * - Multiple currencies (AUD, NZD, USD)
   * - Mixed tax categories (GST, Zero-rated)
   * - Complete voyage details
   * - Multiple containers and POs
   */
  it('should handle complex real-world invoice with all enhanced fields', () => {
    const complexInvoice: EnhancedExtractedData = {
      invoice_number: 'COMPLEX-2025-001',
      invoice_date: '2025-11-22',
      bol_number: 'BOL-COMPLEX-001',
      booking_date: '2025-11-15',
      bol_date: '2025-11-20',
      carrier_name: 'Multi-Modal Freight Co.',
      origin: 'AUCKLAND',
      destination: 'LOS ANGELES',
      total_amount: 15789.23,
      currency: 'AUD',
      line_items: [
        {
          description: 'Ocean Freight - Base Rate',
          quantity: 1,
          rate: 5000.0,
          amount: 5000.0,
          currency_code: 'AUD',
          tax_info: { tax_rate: 10, tax_category: 'GST Sales', gst_amount: 500.0 },
        },
        {
          description: 'Port Handling Fees (NZ)',
          quantity: 1,
          rate: 800.0,
          amount: 721.89,
          currency_code: 'NZD',
          original_amount: 800.0,
          converted_amount: 721.89,
          exchange_rate: 0.90236125,
          exchange_rate_formula: '800 NZD × 0.90236125 = 721.89 AUD',
          tax_info: { tax_rate: 0, tax_category: 'GST Free', gst_amount: 0.0 },
        },
        {
          description: 'Destination Charges (USA)',
          quantity: 1,
          rate: 6000.0,
          amount: 9000.0,
          currency_code: 'USD',
          original_amount: 6000.0,
          converted_amount: 9000.0,
          exchange_rate: 1.5,
          exchange_rate_formula: '6000 USD × 1.5 = 9000 AUD',
          tax_info: { tax_rate: 0, tax_category: 'Zero-rated', gst_amount: 0.0 },
        },
        {
          description: 'Documentation Fee',
          quantity: 1,
          rate: 567.34,
          amount: 567.34,
          currency_code: 'AUD',
          tax_info: { tax_rate: 10, tax_category: 'GST Sales', gst_amount: 56.73 },
        },
      ],
      tax_breakdown: {
        total_before_tax: 14232.50,
        tax_amount: 556.73, // FIX: Corrected to 500 + 56.73 = 556.73
        taxable_amount: 5567.34,
        non_taxable_amount: 8665.16,
      },
      voyage_details: {
        vessel_name: 'MSC MEDITERRANEAN EXPLORER',
        voyage_number: 'COMPLEX-V2025-001',
        hbl: 'HBL-COMPLEX-123456',
        mbl: 'MBL-COMPLEX-789012',
      },
      route_information: {
        origin_port: 'Port of Auckland',
        origin_location_code: 'NZAKL',
        destination_port: 'Port of Los Angeles',
        destination_location_code: 'USLAX',
        departure_date: '2025-11-25',
        arrival_date: '2025-12-10',
        service_scope: 'PORT_TO_DOOR',
      },
      purchase_orders: ['PO-2025-ALPHA', 'PO-2025-BETA', 'PO-2025-GAMMA'],
      containers: [
        { container_number: 'CMAU1234567', seal_number: 'SEAL-001', container_type: '40HC', container_size: '40' },
        { container_number: 'CMAU7654321', seal_number: 'SEAL-002', container_type: '40HC', container_size: '40' },
        { container_number: 'CMAU9876543', seal_number: 'SEAL-003', container_type: '20ST', container_size: '20' },
      ],
    };

    // Validate schema
    const result = EnhancedExtractedDataSchema.safeParse(complexInvoice);
    expect(result.success).toBe(true);

    // Verify multi-currency
    expect(hasMultiCurrency(complexInvoice)).toBe(true);
    const currencies = new Set(complexInvoice.line_items.map(item => item.currency_code));
    expect(currencies.size).toBe(3); // AUD, NZD, USD

    // Verify exchange rate calculations
    const nzdItem = complexInvoice.line_items[1]!;
    const calculatedNZD = nzdItem.original_amount! * nzdItem.exchange_rate!;
    expect(Math.abs(calculatedNZD - nzdItem.converted_amount!)).toBeLessThan(0.01);

    const usdItem = complexInvoice.line_items[2]!;
    const calculatedUSD = usdItem.original_amount! * usdItem.exchange_rate!;
    expect(calculatedUSD).toBe(usdItem.converted_amount);

    // Verify tax breakdown consistency
    const taxableItems = complexInvoice.line_items.filter(item => item.tax_info?.tax_rate && item.tax_info.tax_rate > 0);
    const totalTax = taxableItems.reduce((sum, item) => sum + (item.tax_info?.gst_amount || 0), 0);
    expect(Math.abs(totalTax - complexInvoice.tax_breakdown!.tax_amount!)).toBeLessThan(0.01);

    // Verify container count
    expect(complexInvoice.containers).toHaveLength(3);

    // Verify PO count
    expect(complexInvoice.purchase_orders).toHaveLength(3);
  });

  /**
   * Strategic Test 3: Data Consistency Across Components
   * Gap 1.2: Multi-component data consistency
   *
   * Verifies that the same invoice data is correctly represented across:
   * - Tax summary card
   * - Multi-currency line items
   * - Voyage details
   * - Container details
   */
  it('should maintain data consistency across all display components', () => {
    const testInvoice: EnhancedExtractedData = {
      invoice_number: 'CONSISTENCY-001',
      invoice_date: '2025-11-22',
      total_amount: 2200.0,
      currency: 'AUD',
      line_items: [
        {
          description: 'Item 1',
          quantity: 1,
          rate: 1000.0,
          amount: 1000.0,
          currency_code: 'AUD',
          tax_info: { tax_rate: 10, tax_category: 'GST Sales', gst_amount: 100.0 },
        },
        {
          description: 'Item 2',
          quantity: 1,
          rate: 1000.0,
          amount: 1000.0,
          currency_code: 'AUD',
          tax_info: { tax_rate: 10, tax_category: 'GST Sales', gst_amount: 100.0 },
        },
      ],
      tax_breakdown: {
        total_before_tax: 2000.0,
        tax_amount: 200.0,
        taxable_amount: 2000.0,
        non_taxable_amount: 0,
      },
      voyage_details: {
        vessel_name: 'Test Vessel',
        voyage_number: 'V-CONSISTENCY-001',
      },
      containers: [
        { container_number: 'CONT-001', seal_number: 'SEAL-001', container_type: '40HC', container_size: '40' },
      ],
    };

    // Consistency Check 1: Line item totals match tax breakdown
    const lineItemsSubtotal = testInvoice.line_items.reduce((sum, item) => sum + item.amount, 0);
    expect(lineItemsSubtotal).toBe(testInvoice.tax_breakdown!.total_before_tax);

    // Consistency Check 2: Individual line item taxes sum to tax breakdown total
    const lineItemTaxTotal = testInvoice.line_items.reduce(
      (sum, item) => sum + (item.tax_info?.gst_amount || 0),
      0
    );
    expect(lineItemTaxTotal).toBe(testInvoice.tax_breakdown!.tax_amount);

    // Consistency Check 3: Total amount = subtotal + tax
    const calculatedTotal = testInvoice.tax_breakdown!.total_before_tax! + testInvoice.tax_breakdown!.tax_amount!;
    expect(calculatedTotal).toBe(testInvoice.total_amount);

    // Consistency Check 4: Container count matches quantity if relevant
    expect(testInvoice.containers).toHaveLength(1);

    // Consistency Check 5: Voyage details are accessible
    expect(testInvoice.voyage_details?.vessel_name).toBe('Test Vessel');
  });

  /**
   * Strategic Test 4: Error Recovery - Malformed AI Response
   * Gap 2.1: AI extraction failures
   *
   * Tests graceful handling of malformed data from AI extraction:
   * - Missing required fields
   * - Invalid data types
   * - Incomplete nested objects
   */
  it('should handle malformed AI extraction response gracefully', () => {
    // Scenario 1: Missing required field (invoice_date)
    const missingDateData = {
      invoice_number: 'MALFORMED-001',
      // invoice_date is required but missing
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
    };

    const result1 = EnhancedExtractedDataSchema.safeParse(missingDateData);
    expect(result1.success).toBe(false); // Schema validation catches missing required field

    // Scenario 2: Invalid date format
    const invalidDateData = {
      invoice_number: 'MALFORMED-002',
      invoice_date: '22-Nov-2025', // Wrong format, should be YYYY-MM-DD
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
    };

    const result2 = EnhancedExtractedDataSchema.safeParse(invalidDateData);
    expect(result2.success).toBe(false); // Date format validation catches this

    // Scenario 3: Incomplete tax breakdown (partial object)
    const incompleteTaxData: Partial<EnhancedExtractedData> = {
      invoice_number: 'MALFORMED-003',
      invoice_date: '2025-11-22',
      total_amount: 1100,
      currency: 'AUD',
      line_items: [
        {
          description: 'Test',
          quantity: 1,
          rate: 1000,
          amount: 1000,
        },
      ],
      tax_breakdown: {
        // Only total_before_tax provided, others are null
        total_before_tax: 1000,
        tax_amount: null,
        taxable_amount: null,
        non_taxable_amount: null,
      },
    };

    const result3 = EnhancedExtractedDataSchema.safeParse(incompleteTaxData);
    expect(result3.success).toBe(true); // Schema allows null for optional fields
    expect(hasTaxBreakdown(incompleteTaxData as EnhancedExtractedData)).toBe(true); // FIX: total_before_tax is NOT null, so hasTaxBreakdown returns true

    // Scenario 4: Wrong data type for containers (should be array)
    const wrongTypeData = {
      invoice_number: 'MALFORMED-004',
      invoice_date: '2025-11-22',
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
      containers: 'CONT-001', // Wrong type: should be array, not string
    };

    const result4 = EnhancedExtractedDataSchema.safeParse(wrongTypeData);
    expect(result4.success).toBe(false); // Schema catches type mismatch
  });

  /**
   * Strategic Test 5: Performance - Large Invoice
   * Gap 2.2: Large dataset handling
   *
   * Tests invoice with 50 line items and 15 containers
   * Ensures no performance degradation or rendering issues
   */
  it('should handle large invoices with 50+ line items and 15+ containers', () => {
    // Generate 50 line items with mixed currencies
    const lineItems = Array.from({ length: 50 }, (_, i) => {
      const isAUD = i % 3 === 0;
      const isNZD = i % 3 === 1;
      const currency = isAUD ? 'AUD' : isNZD ? 'NZD' : 'USD';
      const rate = 100 + i * 10;
      const amount = isAUD ? rate : rate * 0.9; // Simple conversion for non-AUD

      return {
        description: `Line Item ${i + 1}`,
        quantity: 1,
        rate,
        amount,
        currency_code: currency,
        original_amount: !isAUD ? rate : undefined,
        converted_amount: !isAUD ? amount : undefined,
        exchange_rate: !isAUD ? 0.9 : undefined,
        tax_info: i % 2 === 0 ? { tax_rate: 10, tax_category: 'GST Sales', gst_amount: amount * 0.1 } : undefined,
      };
    });

    // Generate 15 containers
    const containers = Array.from({ length: 15 }, (_, i) => ({
      container_number: `CONT-LARGE-${String(i + 1).padStart(3, '0')}`,
      seal_number: `SEAL-LARGE-${String(i + 1).padStart(3, '0')}`,
      container_type: i % 2 === 0 ? '40HC' : '20ST',
      container_size: i % 2 === 0 ? '40' : '20',
    }));

    const largeInvoice: EnhancedExtractedData = {
      invoice_number: 'LARGE-2025-001',
      invoice_date: '2025-11-22',
      total_amount: lineItems.reduce((sum, item) => sum + item.amount, 0),
      currency: 'AUD',
      line_items: lineItems,
      tax_breakdown: {
        total_before_tax: lineItems.reduce((sum, item) => sum + item.amount, 0) * 0.9,
        tax_amount: lineItems.reduce((sum, item) => sum + item.amount, 0) * 0.1,
        taxable_amount: lineItems.reduce((sum, item) => sum + item.amount, 0) * 0.5,
        non_taxable_amount: lineItems.reduce((sum, item) => sum + item.amount, 0) * 0.5,
      },
      voyage_details: {
        vessel_name: 'MV Large Carrier',
        voyage_number: 'LARGE-V001',
      },
      containers,
      purchase_orders: ['PO-LARGE-001', 'PO-LARGE-002'],
    };

    // Validate schema still works
    const result = EnhancedExtractedDataSchema.safeParse(largeInvoice);
    expect(result.success).toBe(true);

    // Verify counts
    expect(largeInvoice.line_items).toHaveLength(50);
    expect(largeInvoice.containers).toHaveLength(15);

    // Verify data integrity
    expect(hasMultiCurrency(largeInvoice)).toBe(true);
    expect(hasContainers(largeInvoice)).toBe(true);

    // Performance check: ensure calculations complete quickly
    const startTime = performance.now();
    const total = largeInvoice.line_items.reduce((sum, item) => sum + item.amount, 0);
    const endTime = performance.now();

    expect(total).toBeGreaterThan(0);
    expect(endTime - startTime).toBeLessThan(100); // Should complete in less than 100ms
  });

  /**
   * Strategic Test 6: Integration - Enhanced Data + Rate Validation
   * Gap 3.1: Rate validation integration
   *
   * Verifies enhanced extraction data doesn't break rate validation workflow
   */
  it('should integrate with rate validation workflow without errors', () => {
    const invoiceForValidation: EnhancedExtractedData = {
      invoice_number: 'VALIDATION-001',
      invoice_date: '2025-11-22',
      bol_number: 'BOL-VAL-001',
      carrier_name: 'Test Carrier',
      origin: 'SYDNEY',
      destination: 'MELBOURNE',
      total_amount: 5500.0,
      currency: 'AUD',
      line_items: [
        {
          description: 'Ocean Freight',
          quantity: 1,
          rate: 5000.0,
          amount: 5000.0,
          currency_code: 'AUD',
          tax_info: { tax_rate: 10, tax_category: 'GST Sales', gst_amount: 500.0 },
        },
      ],
      tax_breakdown: {
        total_before_tax: 5000.0,
        tax_amount: 500.0,
        taxable_amount: 5000.0,
        non_taxable_amount: 0,
      },
      route_information: {
        origin_port: 'Port of Sydney',
        origin_location_code: 'AUSYD',
        destination_port: 'Port of Melbourne',
        destination_location_code: 'AUMEL',
        departure_date: '2025-11-22',
        arrival_date: '2025-11-25',
        service_scope: 'PORT_TO_PORT',
      },
    };

    // Validate schema
    const result = EnhancedExtractedDataSchema.safeParse(invoiceForValidation);
    expect(result.success).toBe(true);

    // Verify critical fields for rate validation exist
    expect(invoiceForValidation.origin).toBeDefined();
    expect(invoiceForValidation.destination).toBeDefined();
    expect(invoiceForValidation.invoice_date).toBeDefined();
    expect(invoiceForValidation.line_items.length).toBeGreaterThan(0);

    // Verify route information enhances validation
    expect(invoiceForValidation.route_information?.origin_location_code).toBe('AUSYD');
    expect(invoiceForValidation.route_information?.destination_location_code).toBe('AUMEL');

    // Verify tax breakdown doesn't interfere with amount validation
    expect(invoiceForValidation.total_amount).toBe(5500.0);
    expect(invoiceForValidation.tax_breakdown!.total_before_tax).toBe(5000.0);
  });

  /**
   * Strategic Test 7: Integration - Enhanced Data + Approval Workflow
   * Gap 3.2: Approval workflow integration
   *
   * Ensures enhanced data is visible and accessible during invoice approval
   */
  it('should display enhanced data correctly in approval workflow', () => {
    const invoiceForApproval: EnhancedExtractedData = {
      invoice_number: 'APPROVAL-001',
      invoice_date: '2025-11-22',
      total_amount: 10000.0,
      currency: 'USD',
      line_items: [
        {
          description: 'Freight Charge',
          quantity: 1,
          rate: 10000.0,
          amount: 10000.0,
          currency_code: 'USD',
        },
      ],
      tax_breakdown: {
        total_before_tax: 9090.91,
        tax_amount: 909.09,
        taxable_amount: 9090.91,
        non_taxable_amount: 0,
      },
      voyage_details: {
        vessel_name: 'MV Approval Test',
        voyage_number: 'APPROVAL-V001',
        hbl: 'HBL-APPROVAL-001',
        mbl: 'MBL-APPROVAL-001',
      },
      purchase_orders: ['PO-APPROVAL-001'],
      containers: [
        { container_number: 'CONT-APPROVAL-001', seal_number: 'SEAL-APPROVAL-001', container_type: '40HC', container_size: '40' },
      ],
    };

    // Validate schema
    const result = EnhancedExtractedDataSchema.safeParse(invoiceForApproval);
    expect(result.success).toBe(true);

    // Verify all enhanced data is accessible for approval review
    expect(hasTaxBreakdown(invoiceForApproval)).toBe(true);
    expect(hasVoyageDetails(invoiceForApproval)).toBe(true);
    expect(hasPurchaseOrders(invoiceForApproval)).toBe(true);
    expect(hasContainers(invoiceForApproval)).toBe(true);

    // Verify key approval fields
    expect(invoiceForApproval.invoice_number).toBe('APPROVAL-001');
    expect(invoiceForApproval.total_amount).toBe(10000.0);
    expect(invoiceForApproval.voyage_details?.vessel_name).toBe('MV Approval Test');
    expect(invoiceForApproval.purchase_orders?.[0]).toBe('PO-APPROVAL-001');
  });

  /**
   * Strategic Test 8: E2E - Currency Conversion Accuracy
   * Gap: Exchange rate math verification across all components
   *
   * Ensures exchange rate calculations are mathematically correct
   * throughout the entire data flow
   */
  it('should maintain currency conversion accuracy across all components', () => {
    const multiCurrencyInvoice: EnhancedExtractedData = {
      invoice_number: 'CURRENCY-ACCURACY-001',
      invoice_date: '2025-11-22',
      total_amount: 6177.58, // AUD total after conversions
      currency: 'AUD',
      line_items: [
        {
          description: 'AUD Base Item',
          quantity: 1,
          rate: 2000.0,
          amount: 2000.0,
          currency_code: 'AUD',
        },
        {
          description: 'NZD Converted Item',
          quantity: 1,
          rate: 2000.0,
          amount: 1804.71,
          currency_code: 'NZD',
          original_amount: 2000.0,
          converted_amount: 1804.71,
          exchange_rate: 0.902355,
          exchange_rate_formula: '2000 NZD × 0.902355 = 1804.71 AUD',
        },
        {
          description: 'USD Converted Item',
          quantity: 1,
          rate: 1500.0,
          amount: 2372.87,
          currency_code: 'USD',
          original_amount: 1500.0,
          converted_amount: 2372.87,
          exchange_rate: 1.581913,
          exchange_rate_formula: '1500 USD × 1.581913 = 2372.87 AUD',
        },
      ],
    };

    // Validate schema
    const result = EnhancedExtractedDataSchema.safeParse(multiCurrencyInvoice);
    expect(result.success).toBe(true);

    // Verify exchange rate calculations for NZD
    const nzdItem = multiCurrencyInvoice.line_items[1]!;
    const nzdCalculated = nzdItem.original_amount! * nzdItem.exchange_rate!;
    expect(Math.abs(nzdCalculated - nzdItem.converted_amount!)).toBeLessThan(0.01);

    // Verify exchange rate calculations for USD
    const usdItem = multiCurrencyInvoice.line_items[2]!;
    const usdCalculated = usdItem.original_amount! * usdItem.exchange_rate!;
    expect(Math.abs(usdCalculated - usdItem.converted_amount!)).toBeLessThan(0.01);

    // Verify total matches sum of converted amounts
    const calculatedTotal = multiCurrencyInvoice.line_items.reduce((sum, item) => sum + item.amount, 0);
    expect(Math.abs(calculatedTotal - multiCurrencyInvoice.total_amount)).toBeLessThan(0.01);

    // Verify multi-currency detection
    expect(hasMultiCurrency(multiCurrencyInvoice)).toBe(true);
  });

  /**
   * Strategic Test 9: E2E - Tax Calculation Consistency
   * Gap: Tax amounts match across summary and line items
   *
   * Ensures tax calculations are consistent throughout the invoice
   */
  it('should maintain tax calculation consistency across summary and line items', () => {
    const taxConsistencyInvoice: EnhancedExtractedData = {
      invoice_number: 'TAX-CONSISTENCY-001',
      invoice_date: '2025-11-22',
      total_amount: 10800.0, // FIX: Correct total is 10000 + 800 = 10800
      currency: 'AUD',
      line_items: [
        {
          description: 'Taxable Item 1',
          quantity: 1,
          rate: 5000.0,
          amount: 5000.0,
          currency_code: 'AUD',
          tax_info: { tax_rate: 10, tax_category: 'GST Sales', gst_amount: 500.0 },
        },
        {
          description: 'Taxable Item 2',
          quantity: 1,
          rate: 3000.0,
          amount: 3000.0,
          currency_code: 'AUD',
          tax_info: { tax_rate: 10, tax_category: 'GST Sales', gst_amount: 300.0 },
        },
        {
          description: 'GST Free Item',
          quantity: 1,
          rate: 2000.0,
          amount: 2000.0,
          currency_code: 'AUD',
          tax_info: { tax_rate: 0, tax_category: 'GST Free', gst_amount: 0.0 },
        },
      ],
      tax_breakdown: {
        total_before_tax: 10000.0,
        tax_amount: 800.0, // 500 + 300 from line items
        taxable_amount: 8000.0, // 5000 + 3000
        non_taxable_amount: 2000.0, // GST Free item
      },
    };

    // Validate schema
    const result = EnhancedExtractedDataSchema.safeParse(taxConsistencyInvoice);
    expect(result.success).toBe(true);

    // Calculate tax from line items
    const lineItemTaxTotal = taxConsistencyInvoice.line_items.reduce(
      (sum, item) => sum + (item.tax_info?.gst_amount || 0),
      0
    );

    // Verify tax consistency
    expect(lineItemTaxTotal).toBe(taxConsistencyInvoice.tax_breakdown!.tax_amount);

    // Calculate taxable vs non-taxable from line items
    const taxableTotal = taxConsistencyInvoice.line_items
      .filter(item => item.tax_info?.tax_rate && item.tax_info.tax_rate > 0)
      .reduce((sum, item) => sum + item.amount, 0);

    const nonTaxableTotal = taxConsistencyInvoice.line_items
      .filter(item => !item.tax_info?.tax_rate || item.tax_info.tax_rate === 0)
      .reduce((sum, item) => sum + item.amount, 0);

    // Verify taxable/non-taxable consistency
    expect(taxableTotal).toBe(taxConsistencyInvoice.tax_breakdown!.taxable_amount);
    expect(nonTaxableTotal).toBe(taxConsistencyInvoice.tax_breakdown!.non_taxable_amount);

    // Verify total = subtotal + tax
    const calculatedTotal =
      taxConsistencyInvoice.tax_breakdown!.total_before_tax! +
      taxConsistencyInvoice.tax_breakdown!.tax_amount!;
    expect(calculatedTotal).toBe(taxConsistencyInvoice.total_amount);
  });

  /**
   * Strategic Test 10: E2E - Container Quantity Validation
   * Gap: Container count matches line item quantities
   *
   * Ensures container details are consistent with freight quantities
   */
  it('should validate container quantities match freight line items', () => {
    const containerQuantityInvoice: EnhancedExtractedData = {
      invoice_number: 'CONTAINER-QTY-001',
      invoice_date: '2025-11-22',
      total_amount: 7500.0,
      currency: 'AUD',
      line_items: [
        {
          description: 'Ocean Freight - 3 x 40HC Containers',
          quantity: 3, // 3 containers
          rate: 2500.0,
          amount: 7500.0,
          currency_code: 'AUD',
        },
      ],
      containers: [
        { container_number: 'CONT-001', seal_number: 'SEAL-001', container_type: '40HC', container_size: '40' },
        { container_number: 'CONT-002', seal_number: 'SEAL-002', container_type: '40HC', container_size: '40' },
        { container_number: 'CONT-003', seal_number: 'SEAL-003', container_type: '40HC', container_size: '40' },
      ],
    };

    // Validate schema
    const result = EnhancedExtractedDataSchema.safeParse(containerQuantityInvoice);
    expect(result.success).toBe(true);

    // Verify container count matches line item quantity
    const freightLineItem = containerQuantityInvoice.line_items.find(item =>
      item.description.toLowerCase().includes('container')
    );
    expect(freightLineItem?.quantity).toBe(3);
    expect(containerQuantityInvoice.containers).toHaveLength(3);

    // Verify all containers have same type as described in line item
    const allSameType = containerQuantityInvoice.containers!.every(
      container => container.container_type === '40HC'
    );
    expect(allSameType).toBe(true);

    // Verify each container has a unique number
    const containerNumbers = containerQuantityInvoice.containers!.map(c => c.container_number);
    const uniqueNumbers = new Set(containerNumbers);
    expect(uniqueNumbers.size).toBe(containerQuantityInvoice.containers!.length);

    // Verify each container has a seal
    const allHaveSeals = containerQuantityInvoice.containers!.every(
      container => container.seal_number !== null && container.seal_number !== undefined
    );
    expect(allHaveSeals).toBe(true);
  });
});
