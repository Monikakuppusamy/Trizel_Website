/**
 * Tests for Enhanced Extracted Data Type Definitions
 *
 * These tests validate the TypeScript interfaces and Zod schemas for the enhanced
 * invoice extraction feature. They ensure proper type safety, backward compatibility,
 * and correct validation of optional fields.
 */

import { describe, it, expect } from 'vitest';
import {
  TaxBreakdownSchema,
  LineItemTaxSchema,
  CurrencyLineItemSchema,
  VoyageDetailsSchema,
  RouteInformationSchema,
  ContainerDetailSchema,
  EnhancedExtractedDataSchema,
} from '../enhanced-extracted-data.schema';
import type {
  TaxBreakdown,
  LineItemTax,
  CurrencyLineItem,
  VoyageDetails,
  RouteInformation,
  ContainerDetail,
  EnhancedExtractedData,
} from '../enhanced-extracted-data.schema';

describe('Enhanced Extracted Data Type Definitions', () => {
  /**
   * Test 1: Valid JSONB structure parsing
   * Ensures that a complete enhanced data structure can be validated successfully
   */
  it('should validate complete enhanced extracted data structure', () => {
    const validData: EnhancedExtractedData = {
      // Basic invoice fields (existing)
      invoice_number: 'INV-2024-001',
      invoice_date: '2024-01-15',
      bol_number: 'BOL12345',
      booking_date: '2024-01-10',
      bol_date: '2024-01-12',
      carrier_name: 'Global Freight Lines',
      origin: 'Sydney',
      destination: 'Melbourne',
      total_amount: 5000.0,
      currency: 'AUD',
      line_items: [
        {
          description: 'Ocean Freight - 20ft Container',
          quantity: 1,
          rate: 3500.0,
          amount: 3500.0,
          tax_info: {
            tax_rate: 10,
            tax_category: 'GST Sales',
            gst_amount: 350.0,
          },
          currency_code: 'AUD',
        },
      ],
      // Enhanced fields
      tax_breakdown: {
        total_before_tax: 4545.45,
        tax_amount: 454.55,
        taxable_amount: 4545.45,
        non_taxable_amount: 0,
      },
      voyage_details: {
        vessel_name: 'MV Ocean Voyager',
        voyage_number: 'V2024-001',
        hbl: 'HBL123456',
        mbl: 'MBL789012',
      },
      route_information: {
        origin_port: 'Port of Sydney',
        origin_location_code: 'AUSYD',
        destination_port: 'Port of Melbourne',
        destination_location_code: 'AUMEL',
        departure_date: '2024-01-15',
        arrival_date: '2024-01-17',
        service_scope: 'PORT_TO_PORT',
      },
      purchase_orders: ['PO-2024-001', 'PO-2024-002'],
      containers: [
        {
          container_number: 'ABCU1234567',
          seal_number: 'SEAL123456',
          container_type: '20ft',
          container_size: '20',
        },
      ],
    };

    const result = EnhancedExtractedDataSchema.safeParse(validData);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.invoice_number).toBe('INV-2024-001');
      expect(result.data.tax_breakdown?.total_before_tax).toBe(4545.45);
      expect(result.data.voyage_details?.vessel_name).toBe('MV Ocean Voyager');
      expect(result.data.purchase_orders).toHaveLength(2);
    }
  });

  /**
   * Test 2: Backward compatibility with existing invoice data
   * Ensures that old invoices without enhanced fields still validate correctly
   */
  it('should handle legacy invoice data without enhanced fields', () => {
    const legacyData = {
      invoice_number: 'INV-2023-999',
      invoice_date: '2023-12-01',
      bol_number: 'BOL999',
      booking_date: '2023-11-28',
      bol_date: '2023-11-30',
      carrier_name: 'Legacy Carrier',
      origin: 'Brisbane',
      destination: 'Sydney',
      total_amount: 2500.0,
      currency: 'AUD',
      line_items: [
        {
          description: 'Basic Freight Charge',
          quantity: 1,
          rate: 2500.0,
          amount: 2500.0,
        },
      ],
      // No enhanced fields - should still be valid
    };

    const result = EnhancedExtractedDataSchema.safeParse(legacyData);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.invoice_number).toBe('INV-2023-999');
      expect(result.data.tax_breakdown).toBeUndefined();
      expect(result.data.voyage_details).toBeUndefined();
      expect(result.data.route_information).toBeUndefined();
      expect(result.data.purchase_orders).toBeUndefined();
      expect(result.data.containers).toBeUndefined();
    }
  });

  /**
   * Test 3: Optional field handling with null values
   * Verifies that null values are properly handled for optional enhanced fields
   */
  it('should accept null values for optional enhanced fields', () => {
    const dataWithNulls = {
      invoice_number: 'INV-2024-002',
      invoice_date: '2024-01-20',
      total_amount: 1500.0,
      currency: 'USD',
      line_items: [
        {
          description: 'Air Freight',
          quantity: 1,
          rate: 1500.0,
          amount: 1500.0,
        },
      ],
      // Explicit nulls for optional fields
      tax_breakdown: null,
      voyage_details: null,
      route_information: null,
      purchase_orders: null,
      containers: null,
    };

    const result = EnhancedExtractedDataSchema.safeParse(dataWithNulls);
    expect(result.success).toBe(true);
  });

  /**
   * Test 4: Tax breakdown validation
   * Ensures tax breakdown structure is correctly validated
   */
  it('should validate tax breakdown with all fields', () => {
    const taxBreakdown: TaxBreakdown = {
      total_before_tax: 10000.0,
      tax_amount: 1000.0,
      taxable_amount: 10000.0,
      non_taxable_amount: 500.0,
    };

    const result = TaxBreakdownSchema.safeParse(taxBreakdown);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.total_before_tax).toBe(10000.0);
      expect(result.data.tax_amount).toBe(1000.0);
    }
  });

  /**
   * Test 5: Multi-currency line item validation
   * Validates currency line items with exchange rates
   */
  it('should validate multi-currency line items with exchange rates', () => {
    const currencyLineItem: CurrencyLineItem = {
      description: 'International Freight Charge',
      quantity: 1,
      rate: 505.0,
      amount: 455.69,
      currency_code: 'NZD',
      original_amount: 505.0,
      converted_amount: 455.69,
      exchange_rate: 0.90235644,
      exchange_rate_formula: '505 NZD × 0.90235644 = 455.69 AUD',
    };

    const result = CurrencyLineItemSchema.safeParse(currencyLineItem);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.currency_code).toBe('NZD');
      expect(result.data.exchange_rate).toBe(0.90235644);
      expect(result.data.exchange_rate_formula).toContain('NZD');
    }
  });

  /**
   * Test 6: Date format validation
   * Ensures dates are in YYYY-MM-DD format
   */
  it('should validate date formats in YYYY-MM-DD', () => {
    const routeInfo: RouteInformation = {
      origin_port: 'Port of Los Angeles',
      origin_location_code: 'USLAX',
      destination_port: 'Port of Shanghai',
      destination_location_code: 'CNSHA',
      departure_date: '2024-02-01',
      arrival_date: '2024-02-15',
    };

    const result = RouteInformationSchema.safeParse(routeInfo);
    expect(result.success).toBe(true);

    // Invalid date format should fail
    const invalidRoute = {
      ...routeInfo,
      departure_date: '01/02/2024', // Wrong format
    };

    const invalidResult = RouteInformationSchema.safeParse(invalidRoute);
    expect(invalidResult.success).toBe(false);
  });

  /**
   * Test 7: Voyage details with air freight fields
   * Tests HAWB/MAWB for air freight
   */
  it('should validate voyage details with HAWB/MAWB for air freight', () => {
    const airFreightVoyage: VoyageDetails = {
      hawb: 'HAWB123456789',
      mawb: 'MAWB987654321',
    };

    const result = VoyageDetailsSchema.safeParse(airFreightVoyage);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.hawb).toBe('HAWB123456789');
      expect(result.data.mawb).toBe('MAWB987654321');
      expect(result.data.hbl).toBeUndefined();
      expect(result.data.mbl).toBeUndefined();
    }
  });

  /**
   * Test 8: Container details array validation
   * Ensures multiple containers can be validated
   */
  it('should validate array of container details', () => {
    const containers: ContainerDetail[] = [
      {
        container_number: 'ABCU1234567',
        seal_number: 'SEAL001',
        container_type: '20ft',
        container_size: '20',
      },
      {
        container_number: 'DEFG7654321',
        seal_number: 'SEAL002',
        container_type: '40HC',
        container_size: '40',
      },
    ];

    containers.forEach((container) => {
      const result = ContainerDetailSchema.safeParse(container);
      expect(result.success).toBe(true);
    });

    // Validate within enhanced data structure
    const dataWithContainers = {
      invoice_number: 'INV-2024-003',
      invoice_date: '2024-01-25',
      total_amount: 5000.0,
      currency: 'AUD',
      line_items: [
        {
          description: 'Container Freight',
          quantity: 2,
          rate: 2500.0,
          amount: 5000.0,
        },
      ],
      containers,
    };

    const result = EnhancedExtractedDataSchema.safeParse(dataWithContainers);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.containers).toHaveLength(2);
      expect(result.data.containers?.[0]!.container_number).toBe('ABCU1234567');
    }
  });
});
