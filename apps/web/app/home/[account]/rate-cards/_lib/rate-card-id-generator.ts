/**
 * Rate Card ID Generation Utilities
 * 
 * Format: {PREFIX}-{ACCOUNT_CODE}-{DATE}-{SEQUENCE}
 * Examples:
 * - LSP-MAERSK-20250113-001
 * - VRC-FEDEX-20250113-001 (Vendor Rate Card)
 * - SRC-NIKE-20250113-001 (Shipper Rate Card)
 */

import { Database } from '~/lib/database.types';
import { SupabaseClient } from '@supabase/supabase-js';

export type RateCardType = 'LSP' | 'VRC' | 'SRC'; // LSP, Vendor Rate Card, Shipper Rate Card

interface GenerateRateCardIdOptions {
  type: RateCardType;
  accountSlug: string;
  accountName?: string;
  date?: Date;
  sequence?: number;
}

/**
 * Generate a meaningful rate card ID
 */
export async function generateRateCardId(
  supabase: SupabaseClient<Database>,
  options: GenerateRateCardIdOptions
): Promise<string> {
  const { type, accountSlug, accountName, date = new Date() } = options;
  
  // Create account code from slug or name
  const accountCode = createAccountCode(accountSlug || accountName || 'UNKNOWN');
  
  // Format date as YYYYMMDD
  const dateStr = formatDateForId(date);
  
  // Get the next sequence number for this prefix
  const sequence = options.sequence || await getNextSequence(supabase, type, accountCode, dateStr);
  
  // Format: PREFIX-ACCOUNT-DATE-SEQUENCE
  return `${type}-${accountCode}-${dateStr}-${String(sequence).padStart(3, '0')}`;
}

/**
 * Create a short account code from account name or slug
 * Examples:
 * - "maersk-line" -> "MAERSK"
 * - "fedex-logistics" -> "FEDEX"
 * - "acme-corp" -> "ACME"
 */
function createAccountCode(input: string): string {
  // Remove common suffixes
  const cleaned = input
    .toLowerCase()
    .replace(/-?(line|lines|logistics|shipping|freight|transport|corp|corporation|ltd|limited|inc|llc)$/i, '')
    .trim();
  
  // Take first part if hyphenated, otherwise take whole string
  const mainPart = cleaned.split('-')[0];
  
  // Convert to uppercase and limit length
  const code = mainPart!.toUpperCase().substring(0, 10);
  
  // If too short, pad with first letters
  return code.length < 3 ? code.padEnd(3, code[0] || 'X') : code;
}

/**
 * Format date for ID (YYYYMMDD)
 */
function formatDateForId(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}${month}${day}`;
}

/**
 * Get the next sequence number for a given prefix
 */
async function getNextSequence(
  supabase: SupabaseClient<Database>,
  type: RateCardType,
  accountCode: string,
  dateStr: string
): Promise<number> {
  const prefix = `${type}-${accountCode}-${dateStr}`;
  
  // Find the highest sequence number for this prefix
  const { data } = await supabase
    .from('rate_cards')
    .select('rate_card_id')
    .like('rate_card_id', `${prefix}-%`)
    .order('rate_card_id', { ascending: false })
    .limit(1);
  
  if (!data || data.length === 0) {
    return 1;
  }
  
  // Extract sequence number from the last ID
  const lastId = data[0]!.rate_card_id;
  const parts = lastId.split('-');
  const lastSequence = parseInt(parts[parts.length - 1]!, 10) || 0;
  
  return lastSequence + 1;
}

/**
 * Generate a rate card ID with customer association (for vendor uploads)
 */
export async function generateVendorRateCardId(
  supabase: SupabaseClient<Database>,
  vendorSlug: string,
  customerSlug: string,
  date?: Date
): Promise<string> {
  const vendorCode = createAccountCode(vendorSlug);
  const customerCode = createAccountCode(customerSlug);
  const dateStr = formatDateForId(date || new Date());
  
  // For vendor rate cards with customer: VRC-VENDOR-CUSTOMER-DATE-SEQUENCE
  const prefix = `VRC-${vendorCode}-${customerCode}-${dateStr}`;
  
  // Find the highest sequence number for this prefix
  const { data } = await supabase
    .from('rate_cards')
    .select('rate_card_id')
    .like('rate_card_id', `${prefix}-%`)
    .order('rate_card_id', { ascending: false })
    .limit(1);
  
  const sequence = data && data.length > 0
    ? (parseInt(data[0]!.rate_card_id.split('-').pop() || '0', 10) + 1)
    : 1;
  
  return `${prefix}-${String(sequence).padStart(3, '0')}`;
}

/**
 * Parse a rate card ID to extract components
 */
export function parseRateCardId(rateCardId: string): {
  type: RateCardType;
  accountCode: string;
  customerCode?: string;
  date: string;
  sequence: number;
} | null {
  const parts = rateCardId.split('-');
  
  if (parts.length < 4) {
    return null;
  }
  
  const type = parts[0] as RateCardType;
  
  // Handle vendor rate cards with customer code
  if (type === 'VRC' && parts.length === 5) {
    return {
      type,
      accountCode: parts[1]!,
      customerCode: parts[2]!,
      date: parts[3]!,
      sequence: parseInt(parts[4]!, 10)
    };
  }

  // Standard format
  return {
    type,
    accountCode: parts[1]!,
    date: parts[2]!,
    sequence: parseInt(parts[3]!, 10)
  };
}

/**
 * Get a human-readable display format for the rate card ID
 */
export function formatRateCardIdDisplay(rateCardId: string): string {
  const parsed = parseRateCardId(rateCardId);
  
  if (!parsed) {
    return rateCardId; // Return as-is if can't parse
  }
  
  const dateStr = `${parsed.date.substring(0, 4)}-${parsed.date.substring(4, 6)}-${parsed.date.substring(6, 8)}`;
  
  if (parsed.customerCode) {
    return `${parsed.type} ${parsed.accountCode} → ${parsed.customerCode} (${dateStr} #${parsed.sequence})`;
  }
  
  return `${parsed.type} ${parsed.accountCode} (${dateStr} #${parsed.sequence})`;
}

/**
 * Generate rate card ID for bulk imports (uses random suffix to avoid collisions)
 */
export async function generateBulkRateCardId(
  options: Omit<GenerateRateCardIdOptions, 'sequence'>
): Promise<string> {
  const { type, accountSlug, accountName, date = new Date() } = options;
  
  // Create account code from slug or name
  const accountCode = createAccountCode(accountSlug || accountName || 'UNKNOWN');
  
  // Format date as YYYYMMDD
  const dateStr = formatDateForId(date);
  
  // Generate random 6-character suffix for bulk imports
  const randomSuffix = Math.random().toString(36).substring(2, 8).toUpperCase();
  
  // Format: PREFIX-ACCOUNT-DATE-RANDOM
  return `${type}-${accountCode}-${dateStr}-${randomSuffix}`;
}