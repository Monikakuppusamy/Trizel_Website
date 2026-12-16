/**
 * Enhanced Extracted Data Schema
 *
 * TypeScript interfaces and Zod schemas for the enhanced invoice extraction feature.
 * This extends the existing extracted_data structure with additional fields for:
 * - Tax breakdowns (GST/VAT/non-taxable amounts)
 * - Multi-currency line items with exchange rates
 * - Voyage and vessel details (HAWB/MAWB/HBL/MBL)
 * - Route information (origin/destination ports with dates)
 * - Purchase order tracking
 * - Container details (numbers, seals, types)
 *
 * All enhanced fields are optional to maintain backward compatibility with existing invoices.
 */

import { z } from 'zod';

/**
 * Tax Breakdown Interface
 * Captures the overall tax summary from invoice footer/summary sections
 */
export interface TaxBreakdown {
  /** Total amount before tax is applied */
  total_before_tax?: number | null;
  /** Total tax amount (GST/VAT) */
  tax_amount?: number | null;
  /** Amount subject to tax */
  taxable_amount?: number | null;
  /** Amount not subject to tax (GST-free, zero-rated) */
  non_taxable_amount?: number | null;
}

/**
 * Zod Schema for Tax Breakdown
 */
export const TaxBreakdownSchema = z.object({
  total_before_tax: z.number().min(0).optional().nullable(),
  tax_amount: z.number().min(0).optional().nullable(),
  taxable_amount: z.number().min(0).optional().nullable(),
  non_taxable_amount: z.number().min(0).optional().nullable(),
});

/**
 * Line Item Tax Information
 * Per-line-item tax details
 */
export interface LineItemTax {
  /** Tax rate percentage (e.g., 10 for 10% GST) */
  tax_rate?: number | null;
  /** Tax category (e.g., 'GST Sales', 'GST Free', 'Zero-rated') */
  tax_category?: string | null;
  /** Calculated GST/VAT amount for this line item */
  gst_amount?: number | null;
}

/**
 * Zod Schema for Line Item Tax
 */
export const LineItemTaxSchema = z.object({
  tax_rate: z.number().min(0).max(100).optional().nullable(),
  tax_category: z.string().optional().nullable(),
  gst_amount: z.number().min(0).optional().nullable(),
});

/**
 * Currency Line Item Interface
 * Extends base line item with multi-currency support
 */
export interface CurrencyLineItem {
  /**
   * Relational invoice_line_items.id; null/undefined for rows that have never
   * been persisted to the table. Plan 50-13 added this field so the UI can
   * round-trip the canonical row id when saving back to the server (without
   * it, every save degrades to a destructive DELETE+INSERT of the entire
   * invoice's line items — UAT Gap D regression).
   */
  id?: string | null;
  /** Line item description */
  description: string;
  /** Quantity */
  quantity: number;
  /** Rate per unit */
  rate: number;
  /** Total amount for this line */
  amount: number;
  /** Tax information for this line item */
  tax_info?: LineItemTax | null;
  /** Currency code for this line item (ISO 4217: AUD, USD, NZD, etc.) */
  currency_code?: string | null;
  /** Original amount in the line item's currency */
  original_amount?: number | null;
  /** Converted amount in base currency */
  converted_amount?: number | null;
  /** Exchange rate used for conversion */
  exchange_rate?: number | null;
  /** Exchange rate formula (e.g., '505 NZD × 0.90235644 = 455.69 AUD') */
  exchange_rate_formula?: string | null;
}

/**
 * Zod Schema for Currency Line Item
 */
export const CurrencyLineItemSchema = z.object({
  // Plan 50-13: propagate invoice_line_items.id so the UI can match rows on
  // save and the server does not degrade to DELETE+INSERT for every row.
  id: z.string().uuid().optional().nullable(),
  description: z.string().min(1, 'Description is required'),
  quantity: z.number().min(0, 'Quantity must be positive'),
  rate: z.number().min(0, 'Rate must be positive'),
  amount: z.number().min(0, 'Amount must be positive'),
  tax_info: LineItemTaxSchema.optional().nullable(),
  currency_code: z.string().length(3).optional().nullable(),
  original_amount: z.number().min(0).optional().nullable(),
  converted_amount: z.number().min(0).optional().nullable(),
  exchange_rate: z.number().positive().optional().nullable(),
  exchange_rate_formula: z.string().optional().nullable(),
});

/**
 * Voyage Details Interface
 * Captures vessel/voyage information for sea and air freight
 */
export interface VoyageDetails {
  /** Vessel name for sea freight */
  vessel_name?: string | null;
  /** Voyage number/reference */
  voyage_number?: string | null;
  /** House Air Waybill number (air freight) */
  hawb?: string | null;
  /** Master Air Waybill number (air freight) */
  mawb?: string | null;
  /** House Bill of Lading (sea freight) */
  hbl?: string | null;
  /** Master Bill of Lading (sea freight) */
  mbl?: string | null;
}

/**
 * Zod Schema for Voyage Details
 */
export const VoyageDetailsSchema = z.object({
  vessel_name: z.string().optional().nullable(),
  voyage_number: z.string().optional().nullable(),
  hawb: z.string().optional().nullable(),
  mawb: z.string().optional().nullable(),
  hbl: z.string().optional().nullable(),
  mbl: z.string().optional().nullable(),
});

/**
 * Route Information Interface
 * Captures origin, destination, and timeline details
 */
export interface RouteInformation {
  /** Origin port/location name */
  origin_port?: string | null;
  /** Origin location code (e.g., 'AUSYD' for Sydney) */
  origin_location_code?: string | null;
  /** Destination port/location name */
  destination_port?: string | null;
  /** Destination location code */
  destination_location_code?: string | null;
  /** Departure date in YYYY-MM-DD format */
  departure_date?: string | null;
  /** Arrival date/ETA in YYYY-MM-DD format */
  arrival_date?: string | null;
  /** Service scope (e.g., 'PORT_TO_PORT', 'DOOR_TO_DOOR') */
  service_scope?: string | null;
}

/**
 * Zod Schema for Route Information
 * Validates date format as YYYY-MM-DD
 */
export const RouteInformationSchema = z.object({
  origin_port: z.string().optional().nullable(),
  origin_location_code: z.string().optional().nullable(),
  destination_port: z.string().optional().nullable(),
  destination_location_code: z.string().optional().nullable(),
  departure_date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be in YYYY-MM-DD format')
    .optional()
    .nullable(),
  arrival_date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be in YYYY-MM-DD format')
    .optional()
    .nullable(),
  service_scope: z.string().optional().nullable(),
});

/**
 * Container Detail Interface
 * Captures container-specific information
 */
export interface ContainerDetail {
  /** Container number (e.g., 'ABCU1234567') */
  container_number?: string | null;
  /** Seal number associated with the container */
  seal_number?: string | null;
  /** Container type (e.g., '20ft', '40ft', '40HC') */
  container_type?: string | null;
  /** Container size (e.g., '20', '40') */
  container_size?: string | null;
}

/**
 * Zod Schema for Container Detail
 */
export const ContainerDetailSchema = z.object({
  container_number: z.string().optional().nullable(),
  seal_number: z.string().optional().nullable(),
  container_type: z.string().optional().nullable(),
  container_size: z.string().optional().nullable(),
});

/**
 * Enhanced Extracted Data Interface
 * Extends the existing extracted_data structure with all enhanced fields
 * Maintains backward compatibility by making all enhanced fields optional
 */
export interface EnhancedExtractedData {
  // ===== Existing Base Fields (Required for compatibility) =====
  /** Invoice number */
  invoice_number: string;
  /** Invoice date in YYYY-MM-DD format */
  invoice_date: string;
  /** Bill of Lading number */
  bol_number?: string | null;
  /** Booking date in YYYY-MM-DD format */
  booking_date?: string | null;
  /** BOL date in YYYY-MM-DD format */
  bol_date?: string | null;
  /** Carrier name */
  carrier_name?: string | null;
  /** Origin location */
  origin?: string | null;
  /** Destination location */
  destination?: string | null;
  /** Total invoice amount */
  total_amount: number;
  /** Currency code (ISO 4217) */
  currency: string;
  /** Line items (now supports enhanced currency fields) */
  line_items: CurrencyLineItem[];

  // ===== Vendor Details (Extracted from invoice) =====
  /** Vendor/LSP company name as shown on invoice */
  vendor_name?: string | null;
  /** Australian Business Number (11-digit) */
  vendor_abn?: string | null;
  /** GST registration number if different from ABN */
  vendor_gst_number?: string | null;
  /** Vendor address as shown on invoice */
  vendor_address?: string | null;

  // ===== Enhanced Fields (All Optional) =====
  /** Tax breakdown summary */
  tax_breakdown?: TaxBreakdown | null;
  /** Voyage and vessel details */
  voyage_details?: VoyageDetails | null;
  /** Route information with ports and dates */
  route_information?: RouteInformation | null;
  /** Array of purchase order numbers */
  purchase_orders?: string[] | null;
  /** Array of container details */
  containers?: ContainerDetail[] | null;

  // ===== Metadata Fields (Optional) =====
  /** Confirmation status */
  confirmation_status?: 'draft' | 'confirmed' | null;
  /** When the data was last confirmed */
  last_confirmed_at?: string | null;
  /** User ID who last confirmed */
  last_confirmed_by?: string | null;
  /** When confirmed data was finalized */
  confirmed_at?: string | null;
  /** User ID who confirmed */
  confirmed_by?: string | null;
  /** When draft was saved */
  draft_saved_at?: string | null;
  /** User ID who saved draft */
  draft_saved_by?: string | null;
}

/**
 * Zod Schema for Enhanced Extracted Data
 * Validates the complete enhanced invoice extraction structure
 */
export const EnhancedExtractedDataSchema = z.object({
  // Base fields (required)
  invoice_number: z.string().min(1, 'Invoice number is required'),
  invoice_date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be in YYYY-MM-DD format'),
  bol_number: z.string().optional().nullable(),
  booking_date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be in YYYY-MM-DD format')
    .optional()
    .nullable(),
  bol_date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be in YYYY-MM-DD format')
    .optional()
    .nullable(),
  carrier_name: z.string().optional().nullable(),
  origin: z.string().optional().nullable(),
  destination: z.string().optional().nullable(),
  total_amount: z.number().min(0, 'Total amount must be positive'),
  currency: z.string().min(1, 'Currency is required'),
  line_items: z
    .array(CurrencyLineItemSchema)
    .min(1, 'At least one line item is required'),

  // Vendor details (extracted from invoice)
  vendor_name: z.string().optional().nullable(),
  vendor_abn: z.string().optional().nullable(),
  vendor_gst_number: z.string().optional().nullable(),
  vendor_address: z.string().optional().nullable(),

  // Enhanced fields (all optional)
  tax_breakdown: TaxBreakdownSchema.optional().nullable(),
  voyage_details: VoyageDetailsSchema.optional().nullable(),
  route_information: RouteInformationSchema.optional().nullable(),
  purchase_orders: z.array(z.string()).optional().nullable(),
  containers: z.array(ContainerDetailSchema).optional().nullable(),

  // Metadata fields
  confirmation_status: z.enum(['draft', 'confirmed']).optional().nullable(),
  last_confirmed_at: z.string().optional().nullable(),
  last_confirmed_by: z.string().optional().nullable(),
  confirmed_at: z.string().optional().nullable(),
  confirmed_by: z.string().optional().nullable(),
  draft_saved_at: z.string().optional().nullable(),
  draft_saved_by: z.string().optional().nullable(),
});

/**
 * Type guard to check if data is enhanced extracted data
 * @param data - Unknown data to check
 * @returns True if data matches EnhancedExtractedData structure
 */
export function isEnhancedExtractedData(
  data: unknown
): data is EnhancedExtractedData {
  if (!data || typeof data !== 'object') {
    return false;
  }

  const result = EnhancedExtractedDataSchema.safeParse(data);
  return result.success;
}

/**
 * Type guard to check if extracted data has tax breakdown
 * @param data - Enhanced extracted data
 * @returns True if tax breakdown exists and is valid
 */
export function hasTaxBreakdown(
  data: EnhancedExtractedData | null | undefined
): data is EnhancedExtractedData & { tax_breakdown: TaxBreakdown } {
  return !!(
    data?.tax_breakdown &&
    typeof data.tax_breakdown === 'object' &&
    (data.tax_breakdown.total_before_tax !== null ||
      data.tax_breakdown.tax_amount !== null)
  );
}

/**
 * Type guard to check if extracted data has voyage details
 * @param data - Enhanced extracted data
 * @returns True if voyage details exist
 */
export function hasVoyageDetails(
  data: EnhancedExtractedData | null | undefined
): data is EnhancedExtractedData & { voyage_details: VoyageDetails } {
  return !!(
    data?.voyage_details &&
    typeof data.voyage_details === 'object' &&
    (data.voyage_details.vessel_name ||
      data.voyage_details.voyage_number ||
      data.voyage_details.hawb ||
      data.voyage_details.mawb ||
      data.voyage_details.hbl ||
      data.voyage_details.mbl)
  );
}

/**
 * Type guard to check if extracted data has route information
 * @param data - Enhanced extracted data
 * @returns True if route information exists
 */
export function hasRouteInformation(
  data: EnhancedExtractedData | null | undefined
): data is EnhancedExtractedData & { route_information: RouteInformation } {
  return !!(
    data?.route_information &&
    typeof data.route_information === 'object' &&
    (data.route_information.origin_port ||
      data.route_information.destination_port)
  );
}

/**
 * Type guard to check if extracted data has purchase orders
 * @param data - Enhanced extracted data
 * @returns True if purchase orders exist and array is not empty
 */
export function hasPurchaseOrders(
  data: EnhancedExtractedData | null | undefined
): data is EnhancedExtractedData & { purchase_orders: string[] } {
  return !!(
    data?.purchase_orders &&
    Array.isArray(data.purchase_orders) &&
    data.purchase_orders.length > 0
  );
}

/**
 * Type guard to check if extracted data has containers
 * @param data - Enhanced extracted data
 * @returns True if containers exist and array is not empty
 */
export function hasContainers(
  data: EnhancedExtractedData | null | undefined
): data is EnhancedExtractedData & { containers: ContainerDetail[] } {
  return !!(
    data?.containers &&
    Array.isArray(data.containers) &&
    data.containers.length > 0
  );
}

/**
 * Type guard to check if line items contain multi-currency data
 * @param data - Enhanced extracted data
 * @param baseCurrency - Base currency code to compare against
 * @returns True if invoice contains multiple currencies
 */
export function hasMultiCurrency(
  data: EnhancedExtractedData | null | undefined,
  baseCurrency?: string
): boolean {
  if (!data?.line_items || data.line_items.length === 0) {
    return false;
  }

  const base = baseCurrency || data.currency;

  // Check if any line item has a different currency or has exchange rate data
  return data.line_items.some(
    (item) =>
      (item.currency_code && item.currency_code !== base) ||
      item.exchange_rate !== null ||
      item.exchange_rate_formula !== null
  );
}

/**
 * Type guard to check if data has any enhanced fields at all
 * Useful for determining whether to show the "Enhanced Data" section
 * @param data - Enhanced extracted data
 * @returns True if any enhanced field is present
 */
export function hasAnyEnhancedData(
  data: EnhancedExtractedData | null | undefined
): boolean {
  if (!data) {
    return false;
  }

  return (
    hasTaxBreakdown(data) ||
    hasVoyageDetails(data) ||
    hasRouteInformation(data) ||
    hasPurchaseOrders(data) ||
    hasContainers(data) ||
    hasMultiCurrency(data)
  );
}

/**
 * Safe accessor for extracted data with runtime validation
 * Returns null if data is invalid, ensuring components never crash
 * @param data - Unknown data to validate
 * @returns Validated EnhancedExtractedData or null
 */
export function safeGetExtractedData(
  data: unknown
): EnhancedExtractedData | null {
  if (!isEnhancedExtractedData(data)) {
    return null;
  }
  return data;
}
