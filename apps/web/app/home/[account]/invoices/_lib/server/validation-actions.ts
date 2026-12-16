'use server';

import { z } from 'zod';

import { enhanceAction } from '@kit/next/actions';
import { getLogger } from '@kit/shared/logger';
import { getSupabaseServerClient } from '@kit/supabase/server-client';

import { createRateValidationService } from '@kit/team-accounts/server/services';

import { TERMINAL_STATUSES } from '../invoice-status';
import { sendValidationNotification } from './validation-notification.service';
import { assertInvoiceAccess } from '~/lib/server/assert-access';

// Schema for validation request -- supports optional rate card override (TG9.2)
const ValidateInvoiceSchema = z.object({
  invoiceId: z.string().uuid(),
  accountId: z.string().uuid(),
  rateCardId: z.string().uuid().optional(),
});

// Schema for getting validation results
const GetValidationResultSchema = z.object({
  invoiceId: z.string().uuid(),
});

// Schema for manual validation override
const OverrideValidationSchema = z.object({
  validationResultId: z.string().uuid(),
  lineItemId: z.string().uuid(),
  overrideData: z.object({
    validationStatus: z.enum(['matched', 'discrepancy', 'unmatched', 'manual_review']),
    notes: z.string().optional(),
  }),
});

// Schema for getting available rate cards (TG9.4)
const GetAvailableRateCardsSchema = z.object({
  invoiceId: z.string().uuid(),
  accountId: z.string().uuid(),
});

/**
 * @name validateInvoiceAction
 * @description Server action to validate an invoice against rate cards.
 * Supports an optional rateCardId to override auto-selection (FR1, FR6).
 * Sends in-app notification on completion (TG13.3).
 */
export const validateInvoiceAction = enhanceAction(
  async function (data) {
    // TRZ-314: the caller's own session reads the invoice in that account, so the notification the service-role client
    // writes goes to the invoice's own account.
    try {
      await assertInvoiceAccess(data.invoiceId, data.accountId);
    } catch (error) {
      return { success: false, error: error instanceof Error ? error.message : 'Not permitted' };
    }

    const client = getSupabaseServerClient();
    const validationService = createRateValidationService(client);

    try {
      // Force refresh validation by deleting existing results first
      // This ensures we always get fresh rate card data
      await client.rpc('force_refresh_validation', {
        p_invoice_id: data.invoiceId,
      });

      const result = await validationService.validateInvoice(
        data.invoiceId,
        data.accountId,
        data.rateCardId,
      );

      // Promote invoices.status to reflect the fresh verdict.
      //
      // Without this, a user who fixes a bad invoice (e.g. adding the
      // charge code on a line that previously couldn't match) and
      // re-runs validation sees the line items go to 'matched' but the
      // invoice still reads 'discrepancy_found' from the prior failed
      // run. The cron only promotes from 'extracted' — it intentionally
      // skips invoices in any other state to avoid clobbering disputes,
      // which leaves user-driven re-validation without a status update.
      //
      // Precondition: never overwrite a terminal accounting state
      // (approved / paid / disputed). Anything else flips to
      // 'validated' (0 discrepancies) or 'discrepancy_found'.
      if (result) {
        try {
          const discrepancyCount = result.total_discrepancies ?? 0;
          const targetStatus: 'validated' | 'discrepancy_found' =
            discrepancyCount === 0 ? 'validated' : 'discrepancy_found';

          // Precondition: never overwrite a terminal accounting state.
          // Chained .neq() is equivalent to NOT IN here — TERMINAL_STATUSES
          // is the source of truth for the three values to exclude.
          let promoteQuery = client
            .from('invoices')
            .update({
              status: targetStatus,
              last_modified: new Date().toISOString(),
            })
            .eq('id', data.invoiceId);

          for (const terminal of TERMINAL_STATUSES) {
            promoteQuery = promoteQuery.neq('status', terminal);
          }

          const { error: promoteError } = await promoteQuery;

          if (promoteError) {
            const logger = await getLogger();
            logger.error(
              {
                name: 'validateInvoiceAction.promoteStatus',
                invoiceId: data.invoiceId,
                accountId: data.accountId,
                targetStatus,
                error: promoteError,
              },
              'Failed to promote invoice status post-validation',
            );
          }
        } catch (promotionError) {
          const logger = await getLogger();
          logger.error(
            {
              name: 'validateInvoiceAction.promoteStatus',
              invoiceId: data.invoiceId,
              accountId: data.accountId,
              error: promotionError,
            },
            'Unexpected error during status promotion',
          );
        }
      }

      // Send in-app notification (fire and forget -- don't block on notification errors)
      if (result) {
        sendValidationNotification({
          accountId: data.accountId,
          invoiceId: data.invoiceId,
          validationResult: {
            id: result.id,
            invoice_id: result.invoice_id,
            validation_status: result.validation_status || 'completed',
            total_discrepancies: result.total_discrepancies || 0,
            total_overcharge_amount: result.total_overcharge_amount || 0,
            total_line_items: result.total_line_items || 0,
            matched_line_items: result.matched_line_items || 0,
          },
        }).catch((error) => {
          console.error('Failed to send validation notification:', error);
        });
      }

      return {
        success: true,
        data: result,
      };
    } catch (error) {
      console.error('Invoice validation failed:', error);

      return {
        success: false,
        error: 'Failed to validate invoice',
      };
    }
  },
  {
    schema: ValidateInvoiceSchema,
    auth: true,
  },
);

/**
 * @name getValidationResultAction
 * @description Get detailed validation results for an invoice including line item validations
 */
export const getValidationResultAction = enhanceAction(
  async function (data, user) {
    const client = getSupabaseServerClient();

    // Get the latest validation result with line item details
    const { data: validationResult, error } = await client
      .from('invoice_validation_results')
      .select(`
        *,
        line_item_validations (
          *,
          line_item:invoice_line_items (*),
          matched_rate_card:rate_cards (
            id, rate_card_name, rate_card_id, carrier_id,
            carrier:carriers (carrier_name)
          )
        )
      `)
      .eq('invoice_id', data.invoiceId)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (error) {
      console.error('Failed to get validation result:', error);
      return {
        success: false,
        error: 'Failed to get validation result',
      };
    }

    if (!validationResult) {
      return {
        success: true,
        data: null,
      };
    }

    return {
      success: true,
      data: {
        ...validationResult,
        has_paid_access: true,
      },
    };
  },
  {
    schema: GetValidationResultSchema,
    auth: true,
  },
);

/**
 * @name getValidationSummaryAction
 * @description Get validation summary for an invoice
 */
export const getValidationSummaryAction = enhanceAction(
  async function (data, user) {
    const client = getSupabaseServerClient();

    // Get the latest validation result summary
    const { data: summary, error } = await client
      .from('invoice_validation_results')
      .select(`
        validation_status,
        total_discrepancies,
        total_savings_amount,
        overall_confidence_score,
        validation_completed_at,
        total_line_items,
        matched_line_items,
        unmatched_line_items,
        line_item_validations (
          id, line_item_id, validation_status, discrepancy_type,
          invoiced_rate, expected_rate, invoiced_amount, expected_amount,
          amount_difference, rate_difference, match_confidence,
          matched_rate_card_id, matched_lane_pair_id, match_criteria
        )
      `)
      .eq('invoice_id', data.invoiceId)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (error) {
      console.error('Failed to get validation summary:', error);
      return {
        success: false,
        error: 'Failed to get validation summary',
      };
    }

    // If no summary exists, return a default "not validated" state
    const summaryData = summary ? {
      validation_status: summary.validation_status,
      total_discrepancies: summary.total_discrepancies,
      total_savings: summary.total_savings_amount,
      confidence_score: summary.overall_confidence_score,
      last_validated: summary.validation_completed_at,
      total_line_items: summary.total_line_items,
      matched_line_items: summary.matched_line_items,
      unmatched_line_items: summary.unmatched_line_items,
      line_item_validations: summary.line_item_validations || [],
      has_paid_access: true,
    } : {
      validation_status: null,
      total_discrepancies: 0,
      total_savings: 0,
      confidence_score: 0,
      last_validated: null,
      total_line_items: 0,
      matched_line_items: 0,
      unmatched_line_items: 0,
      line_item_validations: [],
      has_paid_access: true,
    };

    return {
      success: true,
      data: summaryData,
    };
  },
  {
    schema: GetValidationResultSchema,
    auth: true,
  },
);

/**
 * @name overrideValidationAction
 * @description Manually override a validation result
 */
export const overrideValidationAction = enhanceAction(
  async function (data, user) {
    const client = getSupabaseServerClient();

    // Update the line item validation
    const { error: updateError } = await client
      .from('line_item_validations')
      .update({
        validation_status: data.overrideData.validationStatus,
        match_notes: data.overrideData.notes,
      })
      .eq('id', data.lineItemId)
      .eq('validation_result_id', data.validationResultId);

    if (updateError) {
      console.error('Failed to update validation:', updateError);

      return {
        success: false,
        error: 'Failed to update validation',
      };
    }

    // Log the override action
    const { error: auditError } = await client
      .from('validation_audit_log')
      .insert({
        validation_result_id: data.validationResultId,
        action: 'manual_override',
        action_data: {
          line_item_id: data.lineItemId,
          override_data: data.overrideData,
        },
        performed_by: user.id,
      });

    if (auditError) {
      console.error('Failed to log audit action:', auditError);
    }

    return {
      success: true,
    };
  },
  {
    schema: OverrideValidationSchema,
    auth: true,
  },
);

/**
 * @name checkInvoiceNeedsValidationAction
 * @description Check if an invoice needs validation
 */
export const checkInvoiceNeedsValidationAction = enhanceAction(
  async function (data) {
    const client = getSupabaseServerClient();

    const { data: needsValidation, error } = await client
      .rpc('invoice_needs_validation', {
        p_invoice_id: data.invoiceId,
      });

    if (error) {
      console.error('Failed to check validation status:', error);

      return {
        success: false,
        error: 'Failed to check validation status',
      };
    }

    return {
      success: true,
      data: { needsValidation },
    };
  },
  {
    schema: GetValidationResultSchema,
    auth: true,
  },
);

/**
 * @name getAvailableRateCardsAction
 * @description Returns all approved rate cards for the vendor associated with an invoice.
 * Used by the UI to populate the rate card selection dropdown during manual re-validation (TG9.4).
 */
export const getAvailableRateCardsAction = enhanceAction(
  async function (data) {
    const client = getSupabaseServerClient();

    // Get the invoice to determine the vendor and reference date
    const { data: invoice, error: invoiceError } = await client
      .from('invoices')
      .select('vendor_account_id, account_id, carrier_id, bol_date, invoice_date')
      .eq('id', data.invoiceId)
      .single();

    if (invoiceError || !invoice) {
      return {
        success: false,
        error: 'Invoice not found',
      };
    }

    if (!invoice.vendor_account_id) {
      return {
        success: true,
        data: [],
      };
    }

    // Use bol_date (shipping date) or invoice_date as reference for rate card validity
    const referenceDate = invoice.bol_date || invoice.invoice_date || null;

    // Fetch approved rate cards for this vendor + account, filtered by date range
    let query = client
      .from('rate_cards')
      .select(`
        id,
        rate_card_name,
        effective_from,
        effective_to,
        approval_status,
        base_currency,
        lane_pairs:rate_card_lane_pairs(count)
      `)
      .eq('account_id', data.accountId)
      .eq('vendor_account_id', invoice.vendor_account_id)
      .eq('approval_status', 'approved')
      .eq('is_active', true)
      .order('effective_from', { ascending: false });

    // Filter by date range: rate card must cover the invoice reference date
    if (referenceDate) {
      query = query
        .lte('effective_from', referenceDate)
        .gte('effective_to', referenceDate);
    }

    const { data: rateCards, error: rateCardsError } = await query;

    if (rateCardsError) {
      console.error('Failed to fetch available rate cards:', rateCardsError);
      return {
        success: false,
        error: 'Failed to fetch available rate cards',
      };
    }

    // Map to the expected format
    const mapped = (rateCards || []).map((rc: any) => ({
      id: rc.id,
      rate_card_name: rc.rate_card_name,
      effective_from: rc.effective_from,
      effective_to: rc.effective_to,
      lane_pair_count: rc.lane_pairs?.[0]?.count ?? 0,
      approval_status: rc.approval_status,
      base_currency: rc.base_currency,
    }));

    return {
      success: true,
      data: mapped,
    };
  },
  {
    schema: GetAvailableRateCardsSchema,
    auth: true,
  },
);
