/**
 * Data Migration Utility
 *
 * Optional utilities for migrating old invoice extracted_data to the enhanced structure.
 * These functions are provided for future use if bulk migration is needed.
 *
 * IMPORTANT: These utilities are NOT automatically run on existing data.
 * They are designed for manual migration scripts or one-time batch operations.
 *
 * Usage Example:
 * ```typescript
 * import { migrateExtractedData } from './data-migration';
 *
 * // In a migration script:
 * const oldData = {
 *   invoice_number: 'INV-001',
 *   invoice_date: '2024-01-01',
 *   total_amount: 1000,
 *   currency: 'AUD',
 *   line_items: [...]
 * };
 *
 * const enhancedData = migrateExtractedData(oldData);
 * // enhancedData now has enhanced fields initialized as null
 * ```
 */

import type { EnhancedExtractedData, CurrencyLineItem } from '../schemas/enhanced-extracted-data.schema';

/**
 * Old Invoice Extracted Data Structure
 * Represents the legacy format before enhanced fields were added
 */
interface LegacyExtractedData {
  invoice_number: string;
  invoice_date: string;
  bol_number?: string | null;
  booking_date?: string | null;
  bol_date?: string | null;
  carrier_name?: string | null;
  origin?: string | null;
  destination?: string | null;
  total_amount: number;
  currency: string;
  line_items: Array<{
    description: string;
    quantity: number;
    rate: number;
    amount: number;
  }>;
}

/**
 * Migrate old extracted data to enhanced structure
 *
 * Converts legacy invoice extraction data to the new EnhancedExtractedData format
 * by adding enhanced fields with null default values.
 *
 * @param oldData - Legacy extracted data without enhanced fields
 * @returns EnhancedExtractedData with enhanced fields initialized to null
 *
 * @example
 * ```typescript
 * const legacyData = {
 *   invoice_number: 'INV-2023-001',
 *   invoice_date: '2023-12-01',
 *   total_amount: 5000,
 *   currency: 'AUD',
 *   line_items: [{ description: 'Freight', quantity: 1, rate: 5000, amount: 5000 }]
 * };
 *
 * const migrated = migrateExtractedData(legacyData);
 * // migrated.tax_breakdown === null
 * // migrated.voyage_details === null
 * // ... all enhanced fields are null
 * ```
 */
export function migrateExtractedData(
  oldData: LegacyExtractedData
): EnhancedExtractedData {
  // Convert old line items to enhanced line items format
  const enhancedLineItems: CurrencyLineItem[] = oldData.line_items.map(
    (item) => ({
      description: item.description,
      quantity: item.quantity,
      rate: item.rate,
      amount: item.amount,
      // Enhanced fields initialized to null
      tax_info: null,
      currency_code: null,
      original_amount: null,
      converted_amount: null,
      exchange_rate: null,
      exchange_rate_formula: null,
    })
  );

  // Return enhanced structure with all new fields as null
  return {
    // Preserve existing base fields
    invoice_number: oldData.invoice_number,
    invoice_date: oldData.invoice_date,
    bol_number: oldData.bol_number ?? null,
    booking_date: oldData.booking_date ?? null,
    bol_date: oldData.bol_date ?? null,
    carrier_name: oldData.carrier_name ?? null,
    origin: oldData.origin ?? null,
    destination: oldData.destination ?? null,
    total_amount: oldData.total_amount,
    currency: oldData.currency,
    line_items: enhancedLineItems,

    // Add enhanced fields with null defaults
    tax_breakdown: null,
    voyage_details: null,
    route_information: null,
    purchase_orders: null,
    containers: null,

    // Metadata fields
    confirmation_status: null,
    last_confirmed_at: null,
    last_confirmed_by: null,
    confirmed_at: null,
    confirmed_by: null,
    draft_saved_at: null,
    draft_saved_by: null,
  };
}

/**
 * Batch migrate multiple invoice records
 *
 * Processes an array of legacy invoice data and converts all to enhanced format.
 * Useful for bulk migration scripts.
 *
 * @param invoices - Array of legacy extracted data
 * @returns Array of EnhancedExtractedData
 *
 * @example
 * ```typescript
 * const oldInvoices = await supabase
 *   .from('invoices')
 *   .select('id, extracted_data')
 *   .is('extracted_data->tax_breakdown', null);
 *
 * const migratedData = batchMigrateInvoices(
 *   oldInvoices.map(inv => inv.extracted_data)
 * );
 *
 * // Update database with migrated data
 * for (let i = 0; i < oldInvoices.length; i++) {
 *   await supabase
 *     .from('invoices')
 *     .update({ extracted_data: migratedData[i] })
 *     .eq('id', oldInvoices[i].id);
 * }
 * ```
 */
export function batchMigrateInvoices(
  invoices: LegacyExtractedData[]
): EnhancedExtractedData[] {
  return invoices.map((invoice) => migrateExtractedData(invoice));
}

/**
 * Check if invoice data needs migration
 *
 * Determines if extracted_data is using the old structure and needs migration
 * to the enhanced format.
 *
 * @param data - Unknown invoice data to check
 * @returns True if data appears to be legacy format (missing enhanced fields)
 *
 * @example
 * ```typescript
 * const invoice = await getInvoice(invoiceId);
 *
 * if (needsMigration(invoice.extracted_data)) {
 *   const migrated = migrateExtractedData(invoice.extracted_data);
 *   await updateInvoice(invoiceId, { extracted_data: migrated });
 * }
 * ```
 */
export function needsMigration(data: unknown): data is LegacyExtractedData {
  if (!data || typeof data !== 'object') {
    return false;
  }

  const obj = data as Record<string, unknown>;

  // Has base required fields
  const hasBaseFields =
    typeof obj.invoice_number === 'string' &&
    typeof obj.invoice_date === 'string' &&
    typeof obj.total_amount === 'number' &&
    typeof obj.currency === 'string' &&
    Array.isArray(obj.line_items);

  // Missing enhanced fields (or they're explicitly null/undefined)
  const missingEnhancedFields =
    !obj.tax_breakdown &&
    !obj.voyage_details &&
    !obj.route_information &&
    !obj.purchase_orders &&
    !obj.containers;

  return hasBaseFields && missingEnhancedFields;
}

/**
 * Create migration report for analysis
 *
 * Analyzes a set of invoices and returns statistics about migration needs.
 * Useful for understanding the scope of migration work.
 *
 * @param invoices - Array of invoice data to analyze
 * @returns Migration statistics
 *
 * @example
 * ```typescript
 * const allInvoices = await supabase
 *   .from('invoices')
 *   .select('extracted_data');
 *
 * const report = createMigrationReport(
 *   allInvoices.map(inv => inv.extracted_data)
 * );
 *
 * console.log(`Total invoices: ${report.total}`);
 * console.log(`Need migration: ${report.needsMigration}`);
 * console.log(`Already enhanced: ${report.alreadyEnhanced}`);
 * console.log(`Invalid data: ${report.invalid}`);
 * ```
 */
export function createMigrationReport(invoices: unknown[]): {
  total: number;
  needsMigration: number;
  alreadyEnhanced: number;
  invalid: number;
  percentageNeedingMigration: number;
} {
  let needsMigrationCount = 0;
  let alreadyEnhancedCount = 0;
  let invalidCount = 0;

  for (const invoice of invoices) {
    if (!invoice || typeof invoice !== 'object') {
      invalidCount++;
      continue;
    }

    if (needsMigration(invoice)) {
      needsMigrationCount++;
    } else {
      // Check if it has enhanced fields
      const obj = invoice as Record<string, unknown>;
      const hasEnhanced =
        obj.tax_breakdown ||
        obj.voyage_details ||
        obj.route_information ||
        obj.purchase_orders ||
        obj.containers;

      if (hasEnhanced) {
        alreadyEnhancedCount++;
      } else {
        // Has base structure but something is off
        invalidCount++;
      }
    }
  }

  return {
    total: invoices.length,
    needsMigration: needsMigrationCount,
    alreadyEnhanced: alreadyEnhancedCount,
    invalid: invalidCount,
    percentageNeedingMigration:
      invoices.length > 0
        ? Math.round((needsMigrationCount / invoices.length) * 100)
        : 0,
  };
}

/**
 * Example migration script (for reference only)
 *
 * This is a template showing how to use the migration utilities in a real script.
 * Copy and adapt this code when creating actual migration scripts.
 *
 * DO NOT run this directly - it's a template!
 */
export const EXAMPLE_MIGRATION_SCRIPT = `
import { createClient } from '@supabase/supabase-js';
import {
  batchMigrateInvoices,
  createMigrationReport,
  needsMigration
} from './data-migration';

async function migrateInvoiceData() {
  const supabase = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_KEY!);

  // Step 1: Fetch all invoices that need migration
  const { data: invoices, error } = await supabase
    .from('invoices')
    .select('id, extracted_data');

  if (error) {
    console.error('Error fetching invoices:', error);
    return;
  }

  // Step 2: Create migration report
  const report = createMigrationReport(invoices.map(inv => inv.extracted_data));
  console.log('Migration Report:', report);

  // Step 3: Filter invoices that need migration
  const toMigrate = invoices.filter(inv => needsMigration(inv.extracted_data));

  console.log(\`Migrating \${toMigrate.length} invoices...\`);

  // Step 4: Migrate in batches of 100
  const batchSize = 100;
  for (let i = 0; i < toMigrate.length; i += batchSize) {
    const batch = toMigrate.slice(i, i + batchSize);
    const migratedData = batchMigrateInvoices(
      batch.map(inv => inv.extracted_data)
    );

    // Update database
    for (let j = 0; j < batch.length; j++) {
      const { error: updateError } = await supabase
        .from('invoices')
        .update({ extracted_data: migratedData[j] })
        .eq('id', batch[j].id);

      if (updateError) {
        console.error(\`Error updating invoice \${batch[j].id}:\`, updateError);
      }
    }

    console.log(\`Migrated batch \${i / batchSize + 1}\`);
  }

  console.log('Migration complete!');
}

// Run migration
migrateInvoiceData().catch(console.error);
`;
