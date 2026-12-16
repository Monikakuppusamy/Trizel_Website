import type { Tables } from '@kit/supabase/database';

export function createMockInvoice(
  overrides?: Partial<Tables<'invoices'>>,
): Tables<'invoices'> {
  return {
    id: 'test-invoice-id',
    account_id: 'test-account-id',
    vendor_account_id: 'test-vendor-id',
    invoice_number: 'INV-2024-001',
    invoice_date: new Date().toISOString(),
    due_date: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
    amount: 10000,
    currency: 'USD',
    status: 'draft',
    payment_status: 'pending',
    metadata: {},
    parent_invoice_id: null,
    subcontractor_account_id: null,
    subcontractor_relationship_id: null,
    markup_percentage: null,
    markup_type: null,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    created_by: 'test-user-id',
    updated_by: 'test-user-id',
    ...overrides,
  };
}

export function createMockInvoiceLineItem(
  overrides?: Partial<Tables<'invoice_line_items'>>,
): Tables<'invoice_line_items'> {
  return {
    id: 'test-line-item-id',
    invoice_id: 'test-invoice-id',
    description: 'Ocean Freight',
    quantity: 1,
    unit_price: 1000,
    amount: 1000,
    metadata: {},
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    ...overrides,
  };
}