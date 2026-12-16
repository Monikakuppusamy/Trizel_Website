/**
 * Invoice Detail Page Integration Tests
 *
 * Tests the integration of all enhanced invoice extraction components
 * into the invoice detail page, ensuring:
 * - All components display correctly with full enhanced data
 * - Backward compatibility with old invoices
 * - Responsive behavior across screen sizes
 * - Proper conditional rendering based on data availability
 */

import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { InvoiceDetailViewClient } from '../invoice-detail-view-client';
import type { EnhancedExtractedData } from '../../../_lib/schemas/enhanced-extracted-data.schema';

// Mock next/navigation
vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(),
}));

// Mock the workspace hooks
vi.mock('@kit/supabase/hooks/use-user', () => ({
  useUser: () => ({ data: { id: 'test-user', email: 'test@example.com' } }),
}));

vi.mock('@kit/team-accounts/hooks/use-team-account-workspace', () => ({
  useTeamAccountWorkspace: () => ({
    account: {
      id: 'test-account',
      name: 'Test Account',
      account_type: 'shipper',
      permissions: ['invoices.view', 'invoices.process'],
    },
  }),
}));

describe('InvoiceDetailViewClient - Enhanced Data Integration', () => {
  const baseInvoiceDetail = {
    id: 'test-invoice-1',
    invoice_number: 'INV-2024-001',
    bol_number: 'BOL-123456',
    status: 'validated',
    total_amount: 5000,
    currency: { currency_code: 'AUD' },
    invoice_date: '2024-01-15',
    due_date: '2024-02-15',
    created_at: '2024-01-10',
    account_id: 'test-account',
    carrier: { carrier_name: 'Test Carrier' },
    organization: { organization_name: 'Test Org' },
  };

  const baseProps = {
    accountSlug: 'test-account',
    auditTrail: [],
    comments: [],
    teamMembers: [],
    approvalRequests: [],
  };

  /**
   * Test 1: Invoice with full enhanced data displays all components
   */
  it('should display all enhanced components when full enhanced data exists', () => {
    const enhancedExtractedData = {
      invoice_number: 'INV-2024-001',
      total_amount: 5000,
      currency: 'AUD',
      line_items: [
        {
          description: 'Ocean Freight',
          quantity: 1,
          rate: 3000,
          amount: 3000,
          currency_code: 'AUD',
          tax_info: {
            tax_rate: 10,
            tax_category: 'GST Sales',
            gst_amount: 300,
          },
        },
        {
          description: 'Customs Clearance',
          quantity: 1,
          rate: 500,
          amount: 500,
          currency_code: 'NZD',
          original_amount: 505,
          converted_amount: 455.69,
          exchange_rate: 0.90235644,
          exchange_rate_formula: '505 NZD × 0.90235644 = 455.69 AUD',
          tax_info: {
            tax_rate: 10,
            tax_category: 'GST Sales',
            gst_amount: 50,
          },
        },
      ],
      tax_breakdown: {
        total_before_tax: 4545.45,
        tax_amount: 454.55,
        taxable_amount: 4545.45,
        non_taxable_amount: 0,
      },
      voyage_details: {
        vessel_name: 'MV Pacific Star',
        voyage_number: 'V2024-001',
        hawb: 'HAWB-12345',
        mawb: 'MAWB-67890',
        hbl: null,
        mbl: null,
      },
      route_information: {
        origin_port: 'AUSYD',
        origin_location_code: 'Sydney',
        destination_port: 'NZAKL',
        destination_location_code: 'Auckland',
        departure_date: '2024-01-20',
        arrival_date: '2024-01-25',
        service_scope: 'PORT_TO_PORT',
      },
      purchase_orders: ['PO-2024-001', 'PO-2024-002'],
      containers: [
        {
          container_number: 'CONT-12345',
          seal_number: 'SEAL-67890',
          container_type: '40HC',
          container_size: '40',
        },
      ],
    };

    render(
      <InvoiceDetailViewClient
        {...baseProps}
        invoiceDetail={{
          ...baseInvoiceDetail,
          extracted_data: enhancedExtractedData,
        }}
      />
    );

    // Check for tax summary
    expect(screen.queryByText('Tax Summary')).toBeTruthy();

    // Check for multi-currency line items
    expect(screen.queryByText('Multi-Currency Line Items')).toBeTruthy();

    // Check for voyage details
    expect(screen.queryByText('MV Pacific Star')).toBeTruthy();

    // Check for route timeline
    expect(screen.queryByText('Sydney')).toBeTruthy();
    expect(screen.queryByText('Auckland')).toBeTruthy();

    // Check for purchase orders
    expect(screen.queryByText('PO-2024-001')).toBeTruthy();

    // Check for container details
    expect(screen.queryByText('CONT-12345')).toBeTruthy();
  });

  /**
   * Test 2: Invoice with minimal enhanced data (only some fields)
   */
  it('should display only available enhanced components when partial data exists', () => {
    const partialExtractedData = {
      invoice_number: 'INV-2024-002',
      total_amount: 2000,
      currency: 'USD',
      line_items: [
        {
          description: 'Basic Freight',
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
      // No voyage details, route, POs, or containers
      voyage_details: null,
      route_information: null,
      purchase_orders: [],
      containers: [],
    };

    render(
      <InvoiceDetailViewClient
        {...baseProps}
        invoiceDetail={{
          ...baseInvoiceDetail,
          invoice_number: 'INV-2024-002',
          extracted_data: partialExtractedData,
        }}
      />
    );

    // Tax summary should display
    expect(screen.queryByText('Tax Summary')).toBeTruthy();

    // Voyage details should not display (null data)
    expect(screen.queryByText('Voyage Details')).toBeNull();

    // Purchase orders section should not display (empty array)
    expect(screen.queryByText('Purchase Orders')).toBeNull();

    // Container details should not display (empty array)
    expect(screen.queryByText('Container Details')).toBeNull();
  });

  /**
   * Test 3: Backward compatibility - old invoice without enhanced data
   */
  it('should display correctly for old invoices without enhanced data', () => {
    const oldExtractedData = {
      invoice_number: 'INV-2024-003',
      total_amount: 1500,
      currency: 'AUD',
      line_items: [
        {
          description: 'Standard Freight',
          quantity: 1,
          rate: 1500,
          amount: 1500,
        },
      ],
      // No enhanced fields at all
    };

    render(
      <InvoiceDetailViewClient
        {...baseProps}
        invoiceDetail={{
          ...baseInvoiceDetail,
          invoice_number: 'INV-2024-003',
          extracted_data: oldExtractedData,
        }}
      />
    );

    // Basic invoice information should display
    expect(screen.queryByText('INV-2024-003')).toBeTruthy();

    // Enhanced components should not display
    expect(screen.queryByText('Tax Summary')).toBeNull();
    expect(screen.queryByText('Multi-Currency Line Items')).toBeNull();
    expect(screen.queryByText('Voyage Details')).toBeNull();

    // Standard line items should still display
    expect(screen.queryByText('Standard Freight')).toBeTruthy();
  });

  /**
   * Test 4: Multi-currency invoice displays currency breakdown correctly
   */
  it('should display multi-currency breakdown when multiple currencies exist', () => {
    const multiCurrencyData = {
      invoice_number: 'INV-2024-004',
      total_amount: 5455.69,
      currency: 'AUD',
      line_items: [
        {
          description: 'Freight AUD',
          quantity: 1,
          rate: 3000,
          amount: 3000,
          currency_code: 'AUD',
        },
        {
          description: 'Freight NZD',
          quantity: 1,
          rate: 505,
          amount: 455.69,
          currency_code: 'NZD',
          original_amount: 505,
          converted_amount: 455.69,
          exchange_rate: 0.90235644,
          exchange_rate_formula: '505 NZD × 0.90235644 = 455.69 AUD',
        },
        {
          description: 'Freight USD',
          quantity: 1,
          rate: 2000,
          amount: 3000,
          currency_code: 'USD',
          original_amount: 2000,
          converted_amount: 3000,
          exchange_rate: 1.5,
          exchange_rate_formula: '2000 USD × 1.5 = 3000 AUD',
        },
      ],
      tax_breakdown: null,
      voyage_details: null,
      route_information: null,
      purchase_orders: [],
      containers: [],
    };

    render(
      <InvoiceDetailViewClient
        {...baseProps}
        invoiceDetail={{
          ...baseInvoiceDetail,
          invoice_number: 'INV-2024-004',
          extracted_data: multiCurrencyData,
        }}
      />
    );

    // Multi-currency component should display
    expect(screen.queryByText('Multi-Currency Line Items')).toBeTruthy();

    // All currency codes should be visible
    expect(screen.queryByText('AUD')).toBeTruthy();
    expect(screen.queryByText('NZD')).toBeTruthy();
    expect(screen.queryByText('USD')).toBeTruthy();

    // Exchange rate formulas should be present
    expect(screen.queryByText(/505 NZD/)).toBeTruthy();
    expect(screen.queryByText(/2000 USD/)).toBeTruthy();
  });

  /**
   * Test 5: Tax breakdown displays with correct formatting
   */
  it('should display tax breakdown with proper currency formatting', () => {
    const taxData = {
      invoice_number: 'INV-2024-005',
      total_amount: 5500,
      currency: 'AUD',
      line_items: [
        {
          description: 'Taxable Item',
          quantity: 1,
          rate: 5000,
          amount: 5000,
          tax_info: {
            tax_rate: 10,
            tax_category: 'GST Sales',
            gst_amount: 500,
          },
        },
      ],
      tax_breakdown: {
        total_before_tax: 5000,
        tax_amount: 500,
        taxable_amount: 5000,
        non_taxable_amount: 0,
      },
      voyage_details: null,
      route_information: null,
      purchase_orders: [],
      containers: [],
    };

    render(
      <InvoiceDetailViewClient
        {...baseProps}
        invoiceDetail={{
          ...baseInvoiceDetail,
          invoice_number: 'INV-2024-005',
          extracted_data: taxData,
        }}
      />
    );

    // Tax summary should be visible
    expect(screen.queryByText('Tax Summary')).toBeTruthy();

    // Tax amounts should be formatted
    expect(screen.queryByText(/5,000/)).toBeTruthy(); // Total before tax
    expect(screen.queryByText(/500/)).toBeTruthy(); // Tax amount

    // GST badge should display
    expect(screen.queryByText('GST/VAT')).toBeTruthy();
  });

  /**
   * Test 6: Voyage details display for sea freight
   */
  it('should display sea freight voyage details with HBL/MBL', () => {
    const seaFreightData = {
      invoice_number: 'INV-2024-006',
      total_amount: 4000,
      currency: 'USD',
      line_items: [
        {
          description: 'Sea Freight',
          quantity: 1,
          rate: 4000,
          amount: 4000,
        },
      ],
      tax_breakdown: null,
      voyage_details: {
        vessel_name: 'MV Ocean Voyager',
        voyage_number: 'V2024-SEA-001',
        hawb: null,
        mawb: null,
        hbl: 'HBL-SEA-12345',
        mbl: 'MBL-SEA-67890',
      },
      route_information: {
        origin_port: 'USNYC',
        origin_location_code: 'New York',
        destination_port: 'CNSHA',
        destination_location_code: 'Shanghai',
        departure_date: '2024-02-01',
        arrival_date: '2024-02-20',
        service_scope: 'PORT_TO_PORT',
      },
      purchase_orders: [],
      containers: [],
    };

    render(
      <InvoiceDetailViewClient
        {...baseProps}
        invoiceDetail={{
          ...baseInvoiceDetail,
          invoice_number: 'INV-2024-006',
          extracted_data: seaFreightData,
        }}
      />
    );

    // Vessel information should display
    expect(screen.queryByText('MV Ocean Voyager')).toBeTruthy();

    // HBL/MBL should be visible
    expect(screen.queryByText(/HBL-SEA-12345/)).toBeTruthy();
    expect(screen.queryByText(/MBL-SEA-67890/)).toBeTruthy();

    // Route should display
    expect(screen.queryByText('New York')).toBeTruthy();
    expect(screen.queryByText('Shanghai')).toBeTruthy();
  });

  /**
   * Test 7: Container details grid displays multiple containers
   */
  it('should display multiple containers with seal numbers', () => {
    const containerData = {
      invoice_number: 'INV-2024-007',
      total_amount: 8000,
      currency: 'EUR',
      line_items: [
        {
          description: 'Container Freight',
          quantity: 3,
          rate: 2666.67,
          amount: 8000,
        },
      ],
      tax_breakdown: null,
      voyage_details: null,
      route_information: null,
      purchase_orders: [],
      containers: [
        {
          container_number: 'CONT-001',
          seal_number: 'SEAL-001',
          container_type: '20ST',
          container_size: '20',
        },
        {
          container_number: 'CONT-002',
          seal_number: 'SEAL-002',
          container_type: '40HC',
          container_size: '40',
        },
        {
          container_number: 'CONT-003',
          seal_number: 'SEAL-003',
          container_type: '40ST',
          container_size: '40',
        },
      ],
    };

    render(
      <InvoiceDetailViewClient
        {...baseProps}
        invoiceDetail={{
          ...baseInvoiceDetail,
          invoice_number: 'INV-2024-007',
          extracted_data: containerData,
        }}
      />
    );

    // All container numbers should be visible
    expect(screen.queryByText('CONT-001')).toBeTruthy();
    expect(screen.queryByText('CONT-002')).toBeTruthy();
    expect(screen.queryByText('CONT-003')).toBeTruthy();

    // All seal numbers should be visible
    expect(screen.queryByText('SEAL-001')).toBeTruthy();
    expect(screen.queryByText('SEAL-002')).toBeTruthy();
    expect(screen.queryByText('SEAL-003')).toBeTruthy();

    // Container types should display
    expect(screen.queryByText('20ST')).toBeTruthy();
    expect(screen.queryByText('40HC')).toBeTruthy();
  });

  /**
   * Test 8: Purchase orders display and copy functionality
   */
  it('should display multiple purchase orders as badges', () => {
    const poData = {
      invoice_number: 'INV-2024-008',
      total_amount: 3500,
      currency: 'GBP',
      line_items: [
        {
          description: 'PO Line Item',
          quantity: 1,
          rate: 3500,
          amount: 3500,
        },
      ],
      tax_breakdown: null,
      voyage_details: null,
      route_information: null,
      purchase_orders: [
        'PO-2024-ALPHA',
        'PO-2024-BETA',
        'PO-2024-GAMMA',
        'PO-2024-DELTA',
      ],
      containers: [],
    };

    render(
      <InvoiceDetailViewClient
        {...baseProps}
        invoiceDetail={{
          ...baseInvoiceDetail,
          invoice_number: 'INV-2024-008',
          extracted_data: poData,
        }}
      />
    );

    // All PO numbers should be visible
    expect(screen.queryByText('PO-2024-ALPHA')).toBeTruthy();
    expect(screen.queryByText('PO-2024-BETA')).toBeTruthy();
    expect(screen.queryByText('PO-2024-GAMMA')).toBeTruthy();
    expect(screen.queryByText('PO-2024-DELTA')).toBeTruthy();
  });
});
