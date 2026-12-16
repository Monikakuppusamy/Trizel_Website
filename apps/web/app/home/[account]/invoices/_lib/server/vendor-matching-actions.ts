'use server';

import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { revalidatePath } from 'next/cache';

interface RetryVendorMatchingResult {
  success: boolean;
  matched: boolean;
  vendorName?: string;
  vendorAccountId?: string;
  vendorRelationshipId?: string;
  matchType?: string;
  error?: string;
}

/**
 * Options for retryVendorMatchingAction.
 *
 * Phase 50 D-04: callers (specifically `updateInvoiceHeaderAction`) need a
 * way to force a re-match when the user corrects `vendor_name`. The default
 * behavior preserves the early-exit short-circuit so existing callers (the
 * vendor match-retry button, post-extraction hook) keep their semantics.
 */
interface RetryVendorMatchingOptions {
  /**
   * When `true`, clear `invoices.vendor_account_id` to `NULL` before running
   * the matching pipeline. This bypasses the default early-exit that returns
   * the existing vendor when one is already assigned. Used by Phase 50
   * inline-edit flows where the user has just corrected the vendor name and
   * the system needs to re-derive the vendor assignment from the (new) ABN.
   */
  forceRematch?: boolean;
}

/**
 * Retry vendor matching for an invoice using the extracted vendor ABN/tax ID
 * This is useful when:
 * - A vendor was added after the invoice was processed
 * - The vendor's tax ID was updated
 * - The initial matching failed due to data issues
 * - (Phase 50 D-04) The user corrected `vendor_name` on the detail page and
 *   the rate-card rematch must re-derive `vendor_account_id` from scratch
 */
export async function retryVendorMatchingAction(
  invoiceId: string,
  accountId: string,
  options?: RetryVendorMatchingOptions,
): Promise<RetryVendorMatchingResult> {
  const client = getSupabaseServerClient();

  try {
    // 1. Fetch the invoice with extracted_data
    const { data: invoice, error: invoiceError } = await client
      .from('invoices')
      .select('id, extracted_data, vendor_account_id, account_id')
      .eq('id', invoiceId)
      .eq('account_id', accountId)
      .single();

    if (invoiceError || !invoice) {
      console.error('Error fetching invoice:', invoiceError);
      return {
        success: false,
        matched: false,
        error: 'Invoice not found',
      };
    }

    // Default behavior: short-circuit when the invoice is already matched.
    // Phase 50 D-04 callers that want to re-derive the vendor pass
    // `options.forceRematch = true` to bypass this exit.
    if (invoice.vendor_account_id && !options?.forceRematch) {
      return {
        success: true,
        matched: true,
        vendorAccountId: invoice.vendor_account_id,
        error: 'Invoice is already matched to a vendor',
      };
    }

    // Phase 50 D-04 force-rematch: clear the existing vendor_account_id
    // BEFORE the matching pipeline runs so a re-derived match writes to a
    // clean slate. Failure here is fatal (we can't safely re-match without
    // clearing first); we surface the error to the caller, which in the
    // edit-action context is swallowed by the action's try/catch (the
    // user's header save still commits).
    if (invoice.vendor_account_id && options?.forceRematch) {
      const { error: clearErr } = await client
        .from('invoices')
        .update({
          vendor_account_id: null,
          last_modified: new Date().toISOString(),
        })
        .eq('id', invoiceId)
        .eq('account_id', accountId);
      if (clearErr) {
        console.error(
          'Failed to clear vendor_account_id for force rematch:',
          clearErr,
        );
        return {
          success: false,
          matched: false,
          error: `Failed to clear vendor_account_id for force rematch: ${clearErr.message}`,
        };
      }
    }

    // 2. Extract vendor ABN from extracted_data
    const extractedData = invoice.extracted_data as Record<string, unknown> | null;
    const vendorAbn = extractedData?.vendor_abn as string | null;
    const vendorGstNumber = extractedData?.vendor_gst_number as string | null;

    // Try ABN first, then GST number
    const taxIdToMatch = vendorAbn || vendorGstNumber;

    if (!taxIdToMatch) {
      return {
        success: true,
        matched: false,
        error: 'No vendor ABN or tax ID found in extracted data',
      };
    }

    console.log('Attempting vendor matching with tax ID:', taxIdToMatch);

    // 3. Call find_lsp_by_tax_id function
    const { data: matches, error: matchError } = await client.rpc(
      'find_lsp_by_tax_id',
      {
        p_tax_id: taxIdToMatch,
        p_shipper_account_id: accountId,
      }
    );

    if (matchError) {
      console.error('Error calling find_lsp_by_tax_id:', matchError);
      return {
        success: false,
        matched: false,
        error: `Matching function error: ${matchError.message}`,
      };
    }

    if (!matches || matches.length === 0) {
      return {
        success: true,
        matched: false,
        error: 'No matching vendor found for the extracted tax ID',
      };
    }

    // 4. Get the best match (prefer vendor_relationship match)
    interface VendorMatch {
      lsp_account_id: string;
      lsp_name: string;
      match_type: string;
      vendor_relationship_id: string | null;
    }

    const vendorRelMatch = (matches as VendorMatch[]).find(
      (m) => m.match_type === 'vendor_relationship'
    );
    const bestMatch = vendorRelMatch || (matches as VendorMatch[])[0];

    if (!bestMatch) {
      return {
        success: true,
        matched: false,
        error: 'No matching vendor found',
      };
    }

    console.log('Found vendor match:', bestMatch);

    // 5. Update the invoice with the matched vendor
    const { error: updateError } = await client
      .from('invoices')
      .update({
        vendor_account_id: bestMatch.lsp_account_id,
        processing_notes: `Vendor matched via retry: ${bestMatch.lsp_name} (${bestMatch.match_type})`,
        last_modified: new Date().toISOString(),
      })
      .eq('id', invoiceId)
      .eq('account_id', accountId);

    if (updateError) {
      console.error('Error updating invoice with vendor match:', updateError);
      return {
        success: false,
        matched: false,
        error: `Failed to update invoice: ${updateError.message}`,
      };
    }

    // 6. Revalidate the invoice detail page
    revalidatePath(`/home/[account]/invoices/${invoiceId}`);

    return {
      success: true,
      matched: true,
      vendorName: bestMatch.lsp_name,
      vendorAccountId: bestMatch.lsp_account_id,
      vendorRelationshipId: bestMatch.vendor_relationship_id ?? undefined,
      matchType: bestMatch.match_type,
    };
  } catch (error) {
    console.error('Error in retryVendorMatchingAction:', error);
    return {
      success: false,
      matched: false,
      error: error instanceof Error ? error.message : 'An unexpected error occurred',
    };
  }
}
