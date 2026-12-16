import 'server-only';

import { SupabaseClient } from '@supabase/supabase-js';

import { getLogger } from '@kit/shared/logger';
import { Database } from '@kit/supabase/database';

import {
  selectLaneByPrecedence,
  explainLaneSelection,
  type LanePairForPrecedence,
} from './lane-precedence.service';

import {
  evaluateTolerance,
  DEFAULT_TOLERANCE,
  type ToleranceConfig,
  type ToleranceStrategy,
} from './tolerance.utils';

type Tables = Database['public']['Tables'];
type InvoiceLineItem = Tables['invoice_line_items']['Row'];
type RateCard = Tables['rate_cards']['Row'];
type RateCardCharge = Tables['rate_card_charges']['Row'];
type ValidationResult = Tables['invoice_validation_results']['Insert'];
type LineItemValidation = Tables['line_item_validations']['Insert'];

interface ValidationConfig {
  tolerancePercent?: number;
  toleranceFixed?: number;
  autoApproveThreshold?: number;
}

interface MatchResult {
  rateCardId: string | null;
  lanePairId: string | null;
  chargeId: string | null;
  // The rate displayed to the user (charge.charge_amount, in the charge's
  // own currency). Comparison against `extractedItem.rate` is apples-to-
  // apples in charge currency.
  expectedRate: number | null;
  // The rate used for the UOM-aware expected-amount math
  // (`charge.base_currency_amount ?? charge.charge_amount`). Aligns with the
  // pre-UOM-refactor calculateExpectedAmount path so cross-currency charges
  // don't regress to charge-currency amounts. Populated only on the
  // extracted-line-item matching path; falls back to expectedRate when null.
  effectiveExpectedRate?: number | null;
  // Naive expected amount (rate × line.quantity). For matched results, the
  // caller (validateExtractedLineItem) overrides this with a UOM-aware
  // calculation via deriveQuantityForUom — see commit message for context.
  expectedAmount: number | null;
  // The UOM of the matched rate_card_charges row (e.g. 'CNTR', 'BL',
  // 'SHPT', 'EA', 'UNIT', 'CBM', 'PCT'). Populated only on the
  // extracted-line-item matching path. Used by deriveQuantityForUom to
  // pick the right source of N.
  matchedChargeUom?: string | null;
  confidence: number;
  matchCriteria: Record<string, any>;
  discrepancyType?: string;
  // Structured reason when matching failed. Populated by
  // matchAgainstRateCardWithChargeCode and aggregated in
  // findBestRateMatchForExtracted so buildMatchNotes can emit the
  // correct unmatched_* reason instead of always falling through to
  // unapproved_charge.
  failureReason?:
    | 'no_valid_card_for_date'
    | 'no_matching_lane_or_charge'
    | null;
}

/**
 * Structure of line items from invoice extraction (stored in invoices.extracted_data.line_items)
 */
interface ExtractedLineItem {
  charge_code: string | null;
  description: string | null;
  quantity: number | null;
  rate: number | null;
  amount: number | null;
  unit_of_measurement?: string | null;
  tax_info?: {
    tax_rate?: number;
    tax_category?: string;
    gst_amount?: number;
  } | null;
  // Route information that may be extracted
  origin?: string | null;
  destination?: string | null;
  // Charge segment from extraction or inference
  charge_segment?: 'ORG' | 'PTP' | 'DEST' | 'MGMT' | null;
  // Line-item level exchange rate (overrides invoice-level)
  exchange_rate?: number | string | null;
}

/**
 * Result of charge code translation
 */
interface ChargeCodeTranslation {
  chargeCodeId: string | null;
  source: 'mapping' | 'direct' | null;
}

/**
 * Result of exchange rate comparison
 */
interface ExchangeRateComparison {
  hasMarkup: boolean;
  invoiceRate: number;
  rateCardRate: number;
  difference: number;
  source: 'invoice' | 'account_exchange_rates' | 'exchange_rates_table';
}

/**
 * Pre-fetched data cache to avoid N+1 query patterns during validation.
 * Built once before the line item loop and passed through to matching methods.
 */
interface ValidationCache {
  /** vendorChargeCode → trizel_charge_code_id */
  vendorMappings: Map<string, string>;
  /** chargeCodeNumber → charge_code id */
  directChargeCodes: Map<number, string>;
  /** rateCardId → lane pairs array */
  lanePairsByRateCard: Map<string, any[]>;
  /** lanePairId → charges array */
  chargesByLanePair: Map<string, RateCardCharge[]>;
  /** chargeCodeId → segment string */
  segmentsByChargeCodeId: Map<string, string>;
}

/**
 * Read-boundary normalizer for `invoices.extracted_data.line_items` — the
 * package-local mirror of `apps/web/.../invoices/_lib/normalizers/extracted-data.ts`
 * (Plan 50-16). Keep both in sync: any field alias added there must be
 * added here, since rate-validation cannot import from the app layer.
 *
 * Maps legacy aliases to canonical fields, preserving every other key on
 * the row so charge_code / charge_segment / tax_info / exchange_rate
 * survive the pass. Canonical wins when both are present.
 *
 *   unit_rate (legacy)  → rate (canonical)
 *   currency  (legacy)  → currency_code (canonical, accessed via cast)
 */
function normalizeExtractedLineItem(raw: unknown): ExtractedLineItem {
  const r = (raw ?? {}) as Record<string, unknown>;
  const out: Record<string, unknown> = { ...r };

  if (typeof r.rate !== 'number') {
    const alias = r.unit_rate;
    if (typeof alias === 'number' && !Number.isNaN(alias)) {
      out.rate = alias;
    } else if (typeof alias === 'string') {
      const parsed = Number(alias);
      if (!Number.isNaN(parsed)) {
        out.rate = parsed;
      }
    }
  }
  delete out.unit_rate;

  if (typeof r.currency_code !== 'string' && typeof r.currency === 'string') {
    out.currency_code = r.currency;
  }
  delete out.currency;

  return out as unknown as ExtractedLineItem;
}

export function createRateValidationService(
  client: SupabaseClient<Database>,
) {
  return new RateValidationService(client);
}

/**
 * @name RateValidationService
 * @description Service for validating invoices against rate cards
 *
 * Uses precedence-based lane selection to ensure accurate validation:
 * 1. Spot rates take priority over regular rates
 * 2. Shorter validity periods are preferred (more specific rates)
 * 3. Most recent creation dates win on ties
 */
class RateValidationService {
  private readonly namespace = 'rate-validation';

  constructor(private readonly client: SupabaseClient<Database>) {}

  /**
   * @name buildValidationCache
   * @description Pre-fetch all data needed for validation into in-memory caches.
   * This eliminates N+1 query patterns by batching all DB reads upfront.
   */
  private async buildValidationCache(
    extractedLineItems: ExtractedLineItem[],
    rateCards: RateCard[],
    vendorAccountId?: string,
  ): Promise<ValidationCache> {
    const logger = await getLogger();
    const startTime = Date.now();

    // 1. Pre-fetch charge code translations
    const uniqueVendorCodes = [
      ...new Set(
        extractedLineItems
          .map(item => item.charge_code)
          .filter((code): code is string => !!code),
      ),
    ];

    const vendorMappings = new Map<string, string>();
    const directChargeCodes = new Map<number, string>();

    // Batch-fetch vendor charge code mappings
    if (vendorAccountId && uniqueVendorCodes.length > 0) {
      const { data: mappings } = await this.client
        .from('vendor_charge_code_mappings')
        .select('vendor_charge_code, trizel_charge_code_id')
        .eq('vendor_account_id', vendorAccountId)
        .in('vendor_charge_code', uniqueVendorCodes);

      if (mappings) {
        for (const m of mappings) {
          if (m.trizel_charge_code_id) {
            vendorMappings.set(m.vendor_charge_code, m.trizel_charge_code_id);
          }
        }
      }
    }

    // Batch-fetch direct charge code matches for numeric codes not already mapped
    const numericCodes = uniqueVendorCodes
      .filter(code => !vendorMappings.has(code))
      .map(code => parseInt(code, 10))
      .filter(num => !isNaN(num));

    if (numericCodes.length > 0) {
      const { data: directMatches } = await this.client
        .from('charge_codes')
        .select('id, charge_code')
        .eq('is_active', true)
        .in('charge_code', numericCodes);

      if (directMatches) {
        for (const match of directMatches) {
          if (match.charge_code !== null) {
            directChargeCodes.set(match.charge_code, match.id);
          }
        }
      }
    }

    // 2. Pre-fetch rate card lane pairs and charges
    const rateCardIds = rateCards.map(rc => rc.id);
    const lanePairsByRateCard = new Map<string, any[]>();
    const chargesByLanePair = new Map<string, RateCardCharge[]>();

    if (rateCardIds.length > 0) {
      // Batch-fetch all lane pairs for all rate cards
      const { data: allLanePairs } = await this.client
        .from('rate_card_lane_pairs')
        .select('*')
        .in('rate_card_id', rateCardIds);

      if (allLanePairs) {
        // Group lane pairs by rate card
        for (const lp of allLanePairs) {
          const existing = lanePairsByRateCard.get(lp.rate_card_id) || [];
          existing.push(lp);
          lanePairsByRateCard.set(lp.rate_card_id, existing);
        }

        // Batch-fetch all charges for all active lane pairs
        const activeLanePairIds = allLanePairs
          .filter(lp => lp.is_active)
          .map(lp => lp.id);

        if (activeLanePairIds.length > 0) {
          // Supabase .in() has a practical limit, batch if needed
          const BATCH_SIZE = 500;
          const allCharges: RateCardCharge[] = [];

          for (let i = 0; i < activeLanePairIds.length; i += BATCH_SIZE) {
            const batch = activeLanePairIds.slice(i, i + BATCH_SIZE);
            const { data: charges } = await this.client
              .from('rate_card_charges')
              .select('*')
              .in('lane_pair_id', batch)
              .eq('is_active', true);

            if (charges) {
              allCharges.push(...charges);
            }
          }

          // Group charges by lane pair
          for (const charge of allCharges) {
            if (charge.lane_pair_id) {
              const existing = chargesByLanePair.get(charge.lane_pair_id) || [];
              existing.push(charge);
              chargesByLanePair.set(charge.lane_pair_id, existing);
            }
          }
        }
      }
    }

    // 3. Pre-fetch charge segments for all translated charge code IDs
    const allChargeCodeIds = new Set<string>();
    for (const id of vendorMappings.values()) {
      allChargeCodeIds.add(id);
    }
    for (const id of directChargeCodes.values()) {
      allChargeCodeIds.add(id);
    }

    const segmentsByChargeCodeId = new Map<string, string>();
    const chargeCodeIdArray = [...allChargeCodeIds];

    if (chargeCodeIdArray.length > 0) {
      const { data: chargeCodesWithSegments } = await this.client
        .from('charge_codes')
        .select('id, segment')
        .in('id', chargeCodeIdArray);

      if (chargeCodesWithSegments) {
        for (const cc of chargeCodesWithSegments) {
          if (cc.segment) {
            segmentsByChargeCodeId.set(cc.id, cc.segment);
          }
        }
      }
    }

    logger.debug(
      {
        name: this.namespace,
        vendorMappingsCount: vendorMappings.size,
        directChargeCodesCount: directChargeCodes.size,
        rateCardsCount: rateCardIds.length,
        lanePairsCount: lanePairsByRateCard.size,
        chargesCount: chargesByLanePair.size,
        segmentsCount: segmentsByChargeCodeId.size,
        cacheBuiltMs: Date.now() - startTime,
      },
      'Validation cache built successfully',
    );

    return {
      vendorMappings,
      directChargeCodes,
      lanePairsByRateCard,
      chargesByLanePair,
      segmentsByChargeCodeId,
    };
  }

  /**
   * @name validateInvoice
   * @description Validate an entire invoice against rate cards.
   *
   * This method reads from extracted_data.line_items (not the
   * invoice_line_items relational table) and persists verdicts to
   * line_item_validations only. It is READ-ONLY on invoice_line_items per
   * Plan 50-15 — see resolveInvoiceLineItemId for the contract. The
   * read-only invariant is locked by a regression test that records every
   * from(table).method tuple and fails on any INSERT/UPDATE/DELETE against
   * invoice_line_items.
   *
   * @param invoiceId - The invoice to validate
   * @param accountId - The shipper account that owns the invoice
   * @param rateCardId - Optional specific rate card to validate against (TG9.3).
   *   When provided, skips auto-selection and uses only this rate card.
   */
  async validateInvoice(invoiceId: string, accountId: string, rateCardId?: string) {
    const logger = await getLogger();
    const ctx = {
      name: this.namespace,
      invoiceId,
      accountId,
      ...(rateCardId ? { rateCardOverride: rateCardId } : {}),
    };

    logger.info(ctx, rateCardId
      ? 'Starting invoice validation with manual rate card selection...'
      : 'Starting invoice validation with precedence-based lane selection...',
    );

    const startTime = Date.now();
    let validationResult: any;

    try {
      // Create or update validation result record
      validationResult = await this.createValidationResult(
        invoiceId,
        accountId,
      );

      // Get invoice details including vendor_account_id for rate card filtering
      const { data: invoice, error: invoiceError } = await this.client
        .from('invoices')
        .select('*, carrier:carriers(*), extracted_data')
        .eq('id', invoiceId)
        .single();

      if (invoiceError || !invoice) {
        throw new Error('Invoice not found');
      }

      // Parse extracted line items from extracted_data. Apply the Plan 50-16
      // read-boundary normalization so legacy JSONB aliases
      // (`unit_rate` → `rate`) don't make validation see null where a
      // numeric value exists. Canonical normalizer lives at
      // `apps/web/app/home/[account]/invoices/_lib/normalizers/extracted-data.ts`;
      // the inline copy here avoids the app→package import. Keep both in
      // sync — if the canonical normalizer adds aliases, mirror them here.
      const extractedData = invoice.extracted_data as Record<string, any> | null;
      const rawLineItems: unknown[] = Array.isArray(extractedData?.line_items)
        ? (extractedData!.line_items as unknown[])
        : [];
      const extractedLineItems: ExtractedLineItem[] = rawLineItems.map(
        normalizeExtractedLineItem,
      );

      if (!extractedLineItems.length) {
        logger.warn(ctx, 'No extracted line items found for invoice');
        return this.completeValidation(
          validationResult.id,
          'completed',
          0,
          startTime,
        );
      }

      // Get applicable rate cards -- either the manually selected one or auto-selected (TG9.3)
      let rateCards: RateCard[];

      if (rateCardId) {
        // Manual rate card selection: fetch only the specified rate card
        const { data: selectedRateCard, error: rcError } = await this.client
          .from('rate_cards')
          .select('*')
          .eq('id', rateCardId)
          .single();

        if (rcError || !selectedRateCard) {
          throw new Error(`Specified rate card not found: ${rateCardId}`);
        }

        rateCards = [selectedRateCard];

        logger.info(
          { ...ctx, rateCardName: selectedRateCard.rate_card_name },
          'Using manually selected rate card for validation',
        );
      } else {
        // Use bol_date (shipping date) or invoice_date as reference for rate card validity
        const referenceDate = invoice.bol_date || invoice.invoice_date || undefined;

        // Auto-selection: filter by vendor, carrier, and date range
        rateCards = await this.getApplicableRateCards(
          accountId,
          invoice.vendor_account_id || undefined,
          invoice.carrier_id || undefined,
          referenceDate,
        );
      }

      // Handle "pending_rate_card" scenario - no approved rate cards for this vendor
      if (rateCards.length === 0 && invoice.vendor_account_id) {
        logger.info(
          { ...ctx, vendorAccountId: invoice.vendor_account_id },
          'No approved rate cards found for vendor. Setting invoice to pending_rate_card status.',
        );

        // Update invoice status to pending_rate_card
        await this.client
          .from('invoices')
          .update({
            status: 'pending_rate_card',
            processing_notes: 'Awaiting vendor rate card approval. Validation will run automatically when rate card is approved.',
            last_modified: new Date().toISOString(),
          } as any)
          .eq('id', invoiceId);

        // Complete validation with pending status
        await this.updateValidationResult(validationResult.id, {
          validation_status: 'pending',
          total_line_items: extractedLineItems.length,
          matched_line_items: 0,
          unmatched_line_items: extractedLineItems.length,
          total_discrepancies: 0,
          validation_duration_ms: Date.now() - startTime,
          validation_completed_at: new Date().toISOString(),
          error_message: 'Pending vendor rate card approval',
        });

        return validationResult;
      }

      // Get matching rules for the account
      const matchingRules = await this.getMatchingRules(accountId);

      // Fetch tolerance config once for the entire invoice validation (TG5)
      const toleranceConfig = await this.getToleranceConfig(
        accountId,
        invoice.vendor_account_id || undefined,
      );

      logger.info(
        { ...ctx, extractedLineItemCount: extractedLineItems.length, rateCardCount: rateCards.length },
        'Processing extracted line items with precedence-based lane selection...',
      );

      // Determine the best date to use for lane validity filtering (TG7)
      // Priority: departure_date from extracted_data > bol_date > invoice_date > flag for manual review
      const departureDate = extractedData?.departure_date;
      const invoiceDate = invoice.bol_date || invoice.invoice_date;

      if (!departureDate && !invoiceDate) {
        // Neither date available - flag for manual review (TG7.3)
        logger.warn(
          ctx,
          'Neither departure date nor invoice date available. Flagging for manual review.',
        );

        await this.client
          .from('invoices')
          .update({
            status: 'manual_review' as any,
            processing_notes: 'Neither departure date nor invoice date available. Manual review required to select validation date.',
            last_modified: new Date().toISOString(),
          } as any)
          .eq('id', invoiceId);

        await this.updateValidationResult(validationResult.id, {
          validation_status: 'pending',
          total_line_items: extractedLineItems.length,
          matched_line_items: 0,
          unmatched_line_items: extractedLineItems.length,
          total_discrepancies: 0,
          validation_duration_ms: Date.now() - startTime,
          validation_completed_at: new Date().toISOString(),
          error_message: 'Neither departure date nor invoice date available. Manual review required to select validation date.',
        });

        return validationResult;
      }

      const validationDate = departureDate || invoiceDate;
      const validationDateSource = departureDate ? 'departure_date' : 'invoice_date';

      logger.debug(
        { ...ctx, validationDate, source: validationDateSource },
        'Using date for lane validity filtering',
      );

      // Extract invoice-level exchange rate from extracted_data (TG6.4)
      const invoiceExchangeRate = extractedData?.exchange_rate
        ? Number(extractedData.exchange_rate)
        : null;

      // Get existing resolutions for this invoice (by line_number since invoice_line_items may not exist yet)
      const { data: existingLineItems } = await this.client
        .from('invoice_line_items')
        .select('id, line_number')
        .eq('invoice_id', invoiceId);

      const lineItemIdByNumber = new Map(
        existingLineItems?.map(li => [li.line_number, li.id]) || []
      );

      const { data: resolutions } = await this.client
        .from('discrepancy_resolutions')
        .select('*')
        .eq('invoice_id', invoiceId)
        .eq('status', 'approved');

      const resolvedLineItemIds = new Set(
        resolutions?.map(r => r.line_item_id) || []
      );

      // Pre-fetch all data needed for validation into in-memory caches
      // This eliminates N+1 query patterns (previously ~750+ DB roundtrips for 50 items x 5 rate cards)
      const cache = await this.buildValidationCache(
        extractedLineItems,
        rateCards,
        invoice.vendor_account_id || undefined,
      );

      // Validate each extracted line item
      const lineValidations: LineItemValidation[] = [];
      const createdLineItems: string[] = [];
      let matchedCount = 0;
      let totalDiscrepancies = 0;
      let totalOvercharge = 0;
      let totalUndercharge = 0;

      // Loop index is 0-based but `line_number` on `invoice_line_items` is
      // 1-based (set that way by both process-incoming-emails and
      // process-invoice). Persist + look up with the 1-based value so the
      // existingLineItemId map hits the right row and createOrUpdateInvoiceLineItem
      // writes the same line_number the (invoice_id, line_number) unique
      // index already has — otherwise iteration 0 misses every existing row
      // and the subsequent iterations clobber the wrong row.
      for (let i = 0; i < extractedLineItems.length; i++) {
        const lineNumber = i + 1;
        const extractedItem = extractedLineItems[i]!;

        // Translate the vendor charge code to Trizel charge code (using cache)
        const chargeCodeTranslation = await this.translateChargeCode(
          extractedItem.charge_code,
          invoice.vendor_account_id || undefined,
          cache,
        );

        // Use line-item exchange rate if available, fall back to invoice-level
        const lineItemExchangeRate = extractedItem.exchange_rate
          ? Number(extractedItem.exchange_rate)
          : invoiceExchangeRate;

        // Validate the extracted line item (passing tolerance config, exchange rate, cache & invoice context for UOM-aware N derivation)
        const validation = await this.validateExtractedLineItem(
          extractedItem,
          lineNumber,
          chargeCodeTranslation,
          rateCards,
          matchingRules,
          validationResult.id,
          validationDate,
          toleranceConfig,
          lineItemExchangeRate,
          cache,
          invoice.vendor_account_id || accountId,
          {
            bol_number: invoice.bol_number ?? null,
            account_id: invoice.account_id,
            extracted_data: invoice.extracted_data,
          },
        );

        // Plan 50-15: READ-ONLY resolver — never writes to invoice_line_items.
        // If the user has not authored a row at this line_number yet,
        // lineItemId is null and we skip persisting this per-line validation
        // (line_item_validations.line_item_id is NOT NULL with an FK to
        // invoice_line_items.id; writing null would violate the constraint).
        // The overall validation summary (invoice_validation_results) is
        // still written with the correct line counts so the user gets
        // accurate "X of Y matched" feedback.
        const lineItemId = this.resolveInvoiceLineItemId(
          lineItemIdByNumber.get(lineNumber),
        );

        if (lineItemId) {
          // Update the validation with the line_item_id
          validation.line_item_id = lineItemId;
          lineValidations.push(validation);
          createdLineItems.push(lineItemId);
        }

        // Check if this line item has been resolved (only meaningful when a
        // relational row exists; otherwise the resolution set never matches).
        const isResolved = lineItemId
          ? resolvedLineItemIds.has(lineItemId)
          : false;

        // Count as "matched" if the line item was found in a rate card (even with discrepancies)
        if (validation.validation_status === 'matched' || isResolved || validation.matched_rate_card_id) {
          matchedCount++;
        }

        if (validation.validation_status === 'discrepancy' || validation.validation_status === 'unmatched') {
          // Only count as discrepancy if not resolved
          totalDiscrepancies++;

          if (validation.validation_status === 'unmatched') {
            // For unmatched items, the entire invoiced amount is the discrepancy
            totalOvercharge += validation.invoiced_amount || 0;
          } else {
            // For matched items with discrepancies, use the difference
            const difference = validation.amount_difference || 0;
            if (difference > 0) {
              totalOvercharge += difference;
            } else {
              totalUndercharge += Math.abs(difference);
            }
          }
        }
      }

      // Save line item validations
      await this.saveLineItemValidations(lineValidations);

      // Calculate overall metrics from extracted line items
      const invoiceTotal = extractedLineItems.reduce(
        (sum, item) => sum + (item.amount || 0),
        0,
      );

      const expectedTotal = lineValidations.reduce(
        (sum, val) => sum + (val.expected_amount || val.invoiced_amount || 0),
        0,
      );

      const overallConfidence = this.calculateOverallConfidence(lineValidations);

      // Update validation result with final metrics
      await this.updateValidationResult(validationResult.id, {
        validation_status: 'completed',
        total_line_items: extractedLineItems.length,
        matched_line_items: matchedCount,
        unmatched_line_items: extractedLineItems.length - matchedCount,
        total_discrepancies: totalDiscrepancies,
        invoice_total_amount: invoiceTotal,
        expected_total_amount: expectedTotal,
        total_overcharge_amount: totalOvercharge,
        total_undercharge_amount: totalUndercharge,
        total_savings_amount: totalOvercharge,
        overall_confidence_score: overallConfidence,
        validation_duration_ms: Date.now() - startTime,
        validation_completed_at: new Date().toISOString(),
      });

      logger.info(
        {
          ...ctx,
          matched: matchedCount,
          discrepancies: totalDiscrepancies,
          savings: totalOvercharge,
          duration: Date.now() - startTime,
        },
        'Invoice validation completed with precedence-based lane selection',
      );

      // Auto-update invoice status based on validation results
      try {
        await this.autoUpdateInvoiceStatus(invoiceId, accountId, totalDiscrepancies);
        logger.info(ctx, 'Invoice status auto-updated');
      } catch (statusError) {
        logger.error({ ...ctx, error: statusError as Error }, 'Failed to auto-update invoice status');
        // Don't fail the validation if status update fails
      }

      return validationResult;
    } catch (error) {
      logger.error({ ...ctx, error }, 'Invoice validation failed');

      // Update validation result with error if it was created
      if (validationResult?.id) {
        try {
          await this.updateValidationResult(validationResult.id, {
            validation_status: 'failed',
            error_message: error instanceof Error ? error.message : String(error),
            validation_completed_at: new Date().toISOString(),
          });
        } catch (updateError) {
          logger.error({ ...ctx, updateError }, 'Failed to update validation result');
        }
      }

      throw error;
    }
  }

  /**
   * @name validateLineItem
   * @description Validate a single line item against rate cards
   */
  private async validateLineItem(
    lineItem: InvoiceLineItem,
    rateCards: RateCard[],
    matchingRules: any[],
    validationResultId: string,
    invoiceDate: string | Date,
    toleranceConfig?: ToleranceConfig,
  ): Promise<LineItemValidation> {
    const logger = await getLogger();

    // Find the best matching rate using precedence-based selection
    const matchResult = await this.findBestRateMatch(
      lineItem,
      rateCards,
      matchingRules,
      invoiceDate,
    );

    logger.debug(
      {
        lineItemId: lineItem.id,
        matchFound: !!matchResult.rateCardId,
        confidence: matchResult.confidence,
        lanePairId: matchResult.lanePairId,
      },
      'Line item matching completed using precedence-based selection',
    );

    // Calculate differences
    const rateDifference = matchResult.expectedRate
      ? (lineItem.rate || 0) - matchResult.expectedRate
      : null;

    const rateDifferencePercent = matchResult.expectedRate && matchResult.expectedRate > 0
      ? (rateDifference! / matchResult.expectedRate) * 100
      : null;

    const amountDifference = matchResult.expectedAmount
      ? (lineItem.total_amount || 0) - matchResult.expectedAmount
      : null;

    // Determine validation status using configurable tolerance (TG5)
    let validationStatus: string = 'unmatched';
    let discrepancyType: string | null = null;

    if (matchResult.rateCardId) {
      if (amountDifference !== null && matchResult.expectedAmount !== null) {
        const tolerance = toleranceConfig || DEFAULT_TOLERANCE;
        const toleranceResult = evaluateTolerance(
          lineItem.total_amount || 0,
          matchResult.expectedAmount,
          tolerance.tolerancePercent,
          tolerance.toleranceFixed,
          tolerance.strategy,
        );

        if (toleranceResult.withinTolerance) {
          validationStatus = 'matched';
        } else {
          validationStatus = 'discrepancy';
          discrepancyType = amountDifference > 0 ? 'overcharge' : 'undercharge';
        }
      } else {
        validationStatus = 'matched';
      }
    }

    return {
      validation_result_id: validationResultId,
      line_item_id: lineItem.id,
      matched_rate_card_id: matchResult.rateCardId,
      matched_lane_pair_id: matchResult.lanePairId,
      matched_charge_id: matchResult.chargeId,
      invoiced_rate: lineItem.rate,
      expected_rate: matchResult.expectedRate,
      rate_difference: rateDifference,
      rate_difference_percentage: rateDifferencePercent,
      invoiced_amount: lineItem.total_amount,
      expected_amount: matchResult.expectedAmount,
      amount_difference: amountDifference,
      validation_status: validationStatus,
      discrepancy_type: discrepancyType || matchResult.discrepancyType,
      match_confidence: matchResult.confidence,
      match_criteria: matchResult.matchCriteria,
    };
  }

  /**
   * @name translateChargeCode
   * @description Translate vendor charge code to Trizel charge code
   *
   * Strategy:
   * 1. Look up vendor-specific mapping in vendor_charge_code_mappings
   * 2. If no mapping, try direct match by charge_code number in charge_codes table
   */
  private async translateChargeCode(
    vendorChargeCode: string | null,
    vendorAccountId?: string,
    cache?: ValidationCache,
  ): Promise<ChargeCodeTranslation> {
    if (!vendorChargeCode) {
      return { chargeCodeId: null, source: null };
    }

    // Strategy 1: Look up vendor-specific mapping (from cache or DB)
    if (vendorAccountId) {
      if (cache) {
        const cachedId = cache.vendorMappings.get(vendorChargeCode);
        if (cachedId) {
          return { chargeCodeId: cachedId, source: 'mapping' };
        }
      } else {
        const { data: vendorMapping } = await this.client
          .from('vendor_charge_code_mappings')
          .select('trizel_charge_code_id')
          .eq('vendor_account_id', vendorAccountId)
          .eq('vendor_charge_code', vendorChargeCode)
          .limit(1)
          .single();

        if (vendorMapping?.trizel_charge_code_id) {
          return {
            chargeCodeId: vendorMapping.trizel_charge_code_id,
            source: 'mapping',
          };
        }
      }
    }

    // Strategy 2: Try direct match by charge_code number (from cache or DB)
    const chargeCodeNum = parseInt(vendorChargeCode, 10);
    if (!isNaN(chargeCodeNum)) {
      if (cache) {
        const cachedId = cache.directChargeCodes.get(chargeCodeNum);
        if (cachedId) {
          return { chargeCodeId: cachedId, source: 'direct' };
        }
      } else {
        const { data: directMatch } = await this.client
          .from('charge_codes')
          .select('id')
          .eq('charge_code', chargeCodeNum)
          .eq('is_active', true)
          .limit(1)
          .single();

        if (directMatch?.id) {
          return {
            chargeCodeId: directMatch.id,
            source: 'direct',
          };
        }
      }
    }

    return { chargeCodeId: null, source: null };
  }

  /**
   * @name validateExtractedLineItem
   * @description Validate an extracted line item against rate cards
   */
  private async validateExtractedLineItem(
    extractedItem: ExtractedLineItem,
    lineNumber: number,
    chargeCodeTranslation: ChargeCodeTranslation,
    rateCards: RateCard[],
    matchingRules: any[],
    validationResultId: string,
    invoiceDate: string | Date,
    toleranceConfig?: ToleranceConfig,
    invoiceExchangeRate?: number | null,
    cache?: ValidationCache,
    rateOwnerAccountId?: string,
    // Invoice context — needed for UOM-aware N derivation (deriveQuantityForUom).
    // bol_number + account_id let us look up linked shipment containers;
    // extracted_data.containers is the fallback source for CNTR.
    invoice?: {
      bol_number: string | null;
      account_id: string;
      extracted_data: unknown;
    },
  ): Promise<LineItemValidation> {
    const logger = await getLogger();

    // Infer charge segment if not explicitly present (TG4.6) - using cache when available
    const chargeSegment = extractedItem.charge_segment || await this.inferChargeSegment(
      chargeCodeTranslation.chargeCodeId,
      extractedItem.description,
      cache,
    );

    // Create a pseudo line item object for compatibility with existing matching logic
    const pseudoLineItem: Partial<InvoiceLineItem> = {
      id: `extracted_${lineNumber}`, // Temporary ID, will be replaced
      charge_code_id: chargeCodeTranslation.chargeCodeId,
      description: extractedItem.description,
      quantity: extractedItem.quantity,
      rate: extractedItem.rate,
      total_amount: extractedItem.amount,
      uom: extractedItem.unit_of_measurement,
      // Route info if available
      origin_location: extractedItem.origin,
      destination_location: extractedItem.destination,
    };

    // Find the best matching rate using precedence-based selection
    // Now passes charge_segment for segment-aware matching (TG4)
    const matchResult = await this.findBestRateMatchForExtracted(
      pseudoLineItem as InvoiceLineItem,
      chargeCodeTranslation.chargeCodeId,
      chargeSegment,
      rateCards,
      matchingRules,
      invoiceDate,
      cache,
    );

    logger.debug(
      {
        lineNumber,
        chargeCode: extractedItem.charge_code,
        chargeSegment,
        translatedChargeCodeId: chargeCodeTranslation.chargeCodeId,
        matchFound: !!matchResult.rateCardId,
        confidence: matchResult.confidence,
      },
      'Extracted line item matching completed',
    );

    // UOM-aware quantity derivation. When we have a match, override the
    // naive `expectedAmount = rate × line.quantity` from
    // matchAgainstRateCardWithChargeCode with `rate × N` where N comes from
    // the right source per rate-card UOM (linked shipment containers for
    // CNTR; linked shipment count for BL/SHPT; line quantity otherwise).
    //
    // Critical: math uses `effectiveExpectedRate` (base_currency_amount ??
    // charge_amount) so cross-currency charges don't regress to charge
    // currency. expectedRate (UI-facing, charge currency) is left intact.
    let uomDerivation: { n: number; source: string; gap?: string } | null =
      null;
    if (matchResult.rateCardId && matchResult.expectedRate != null && invoice) {
      uomDerivation = await this.deriveQuantityForUom(
        matchResult.matchedChargeUom ?? null,
        invoice,
        extractedItem,
      );
      const rateForMath =
        matchResult.effectiveExpectedRate ?? matchResult.expectedRate;
      matchResult.expectedAmount = rateForMath * uomDerivation.n;
      matchResult.matchCriteria.uomDerivation = uomDerivation;
    }

    // Calculate differences
    const rateDifference = matchResult.expectedRate
      ? (extractedItem.rate || 0) - matchResult.expectedRate
      : null;

    const rateDifferencePercent = matchResult.expectedRate && matchResult.expectedRate > 0
      ? (rateDifference! / matchResult.expectedRate) * 100
      : null;

    const amountDifference = matchResult.expectedAmount
      ? (extractedItem.amount || 0) - matchResult.expectedAmount
      : null;

    // Determine validation status using configurable tolerance (TG5)
    let validationStatus: string = 'unmatched';
    let discrepancyType: string | null = null;

    if (matchResult.rateCardId) {
      if (amountDifference !== null && matchResult.expectedAmount !== null) {
        const tolerance = toleranceConfig || DEFAULT_TOLERANCE;
        const toleranceResult = evaluateTolerance(
          extractedItem.amount || 0,
          matchResult.expectedAmount,
          tolerance.tolerancePercent,
          tolerance.toleranceFixed,
          tolerance.strategy,
        );

        if (toleranceResult.withinTolerance) {
          validationStatus = 'matched';
        } else {
          validationStatus = 'discrepancy';
          discrepancyType = amountDifference > 0 ? 'overcharge' : 'undercharge';
        }

        // Store tolerance details in match_criteria for audit (TG5.4)
        matchResult.matchCriteria.toleranceApplied = {
          percent: tolerance.tolerancePercent,
          fixed: tolerance.toleranceFixed,
          strategy: tolerance.strategy,
          threshold: toleranceResult.appliedThreshold,
          withinTolerance: toleranceResult.withinTolerance,
          percentDiff: toleranceResult.percentDiff,
          fixedDiff: toleranceResult.fixedDiff,
        };
      } else {
        validationStatus = 'matched';
      }

      // Exchange rate comparison (TG6.3)
      if (matchResult.chargeId && matchResult.matchCriteria.rateCardExchangeRate) {
        const rateCardExchangeRate = matchResult.matchCriteria.rateCardExchangeRate;
        const chargeCurrency = matchResult.matchCriteria.chargeCurrency;
        const baseCurrency = matchResult.matchCriteria.baseCurrency || 'AUD';

        const exchangeRateComparison = await this.compareExchangeRates(
          invoiceExchangeRate || null,
          rateCardExchangeRate,
          invoiceDate,
          chargeCurrency,
          baseCurrency,
          rateOwnerAccountId,
        );

        // Store exchange rate comparison in match_criteria (TG6.3)
        matchResult.matchCriteria.exchangeRate = exchangeRateComparison;

        // Flag exchange rate markup discrepancy
        if (exchangeRateComparison.hasMarkup) {
          // If already a discrepancy, keep the existing type; add exchange rate as secondary
          if (validationStatus !== 'discrepancy') {
            validationStatus = 'discrepancy';
            discrepancyType = 'exchange_rate_markup';
          } else {
            // Append exchange rate markup as additional info
            matchResult.matchCriteria.additionalDiscrepancies = [
              ...(matchResult.matchCriteria.additionalDiscrepancies || []),
              'exchange_rate_markup',
            ];
          }
        }
      }
    } else if (chargeCodeTranslation.chargeCodeId) {
      // Charge code was translated but no match found. The specific reason
      // (no valid card for date vs no matching lane/charge in valid cards)
      // comes from matchResult.failureReason set in
      // findBestRateMatchForExtracted. Only label as unapproved_charge when
      // a card WAS valid for the date but the lane/charge code wasn't on
      // any of its lane pairs — that's the genuine "LSP billed a code your
      // rate card doesn't cover" signal. A date-invalid card is a different
      // problem and surfaces via match_notes.reason instead.
      if (matchResult.failureReason === 'no_matching_lane_or_charge') {
        discrepancyType = 'unapproved_charge';
      }
    }

    // Add charge_segment to match_criteria for audit trail (TG4.5)
    matchResult.matchCriteria.chargeSegment = chargeSegment;

    // Compose structured match_notes (Plan B). One JSON-serialized payload
    // per validation row so the UI can render the exact reason without
    // having to re-derive it. Includes a humanMessage for direct display
    // plus a machine-readable reason token + the UOM derivation trail.
    // Background: docs/handover/04-rate-card-engine/07-validation-failure-modes-and-lsp-guide.md.
    const finalDiscrepancyType =
      discrepancyType || matchResult.discrepancyType || null;
    const matchNotesPayload = this.buildMatchNotes({
      validationStatus,
      discrepancyType: finalDiscrepancyType,
      chargeCodeTranslation,
      matchResult,
      uomDerivation,
      extractedItem,
      amountDifference,
    });

    return {
      validation_result_id: validationResultId,
      line_item_id: '', // Will be set after creating invoice_line_item
      matched_rate_card_id: matchResult.rateCardId,
      matched_lane_pair_id: matchResult.lanePairId,
      matched_charge_id: matchResult.chargeId,
      invoiced_rate: extractedItem.rate,
      expected_rate: matchResult.expectedRate,
      rate_difference: rateDifference,
      rate_difference_percentage: rateDifferencePercent,
      invoiced_amount: extractedItem.amount,
      expected_amount: matchResult.expectedAmount,
      amount_difference: amountDifference,
      validation_status: validationStatus,
      discrepancy_type: finalDiscrepancyType,
      match_confidence: matchResult.confidence,
      match_criteria: matchResult.matchCriteria,
      match_notes: matchNotesPayload,
    };
  }

  /**
   * @name buildMatchNotes
   * @description Compose the structured `match_notes` JSON string written
   * per line_item_validations row. Carries both a machine-readable reason
   * token and a humanMessage the UI can render directly so users know what
   * to communicate back to the LSP.
   *
   * Reason vocabulary:
   *   matched_within_tolerance
   *   unmatched_no_charge_code_on_invoice_line
   *   unmatched_charge_code_not_in_rate_card
   *   unmatched_no_active_rate_card_for_invoice_date
   *   discrepancy_overcharge
   *   discrepancy_undercharge
   *   discrepancy_exchange_rate_markup
   *   unsupported_percentage_uom
   */
  private buildMatchNotes(args: {
    validationStatus: string;
    discrepancyType: string | null;
    chargeCodeTranslation: ChargeCodeTranslation;
    matchResult: MatchResult;
    uomDerivation: { n: number; source: string; gap?: string } | null;
    extractedItem: ExtractedLineItem;
    amountDifference: number | null;
  }): string {
    const {
      validationStatus,
      discrepancyType,
      chargeCodeTranslation,
      matchResult,
      uomDerivation,
      extractedItem,
      amountDifference,
    } = args;

    let reason: string;
    let humanMessage: string;

    if (validationStatus === 'matched') {
      reason = 'matched_within_tolerance';
      if (uomDerivation) {
        humanMessage = `Matched against rate card ${matchResult.matchCriteria.rateCardName ?? ''}: ${matchResult.expectedRate} × ${uomDerivation.n} ${matchResult.matchedChargeUom ?? ''} (N source: ${uomDerivation.source}).`.trim();
      } else {
        humanMessage = 'Matched against rate card.';
      }
    } else if (validationStatus === 'discrepancy') {
      reason = `discrepancy_${discrepancyType ?? 'unknown'}`;
      if (discrepancyType === 'exchange_rate_markup') {
        humanMessage =
          'Charge matched but exchange rate exceeds the rate card. Ask the LSP to use the agreed FX rate or cite a market reference.';
      } else {
        const direction = (amountDifference ?? 0) > 0 ? 'over' : 'under';
        const expectedN = uomDerivation?.n ?? null;
        const uom = matchResult.matchedChargeUom ?? '';
        const expectedExplanation =
          expectedN != null
            ? ` Expected ${matchResult.expectedRate} × ${expectedN} ${uom} = ${matchResult.expectedAmount}; LSP billed ${extractedItem.amount}.`
            : '';
        humanMessage = `${direction}charged by ${Math.abs(amountDifference ?? 0)}.${expectedExplanation} Verify the ${uom === 'CNTR' ? 'container count' : 'quantity / UOM'} on the invoice line.`;
      }
    } else if (!chargeCodeTranslation.chargeCodeId) {
      reason = 'unmatched_no_charge_code_on_invoice_line';
      humanMessage =
        'No charge code on the invoice line — the LSP needs to include the rate-card charge code in the description (e.g. "302000 Ocean Freight").';
    } else if (matchResult.failureReason === 'no_valid_card_for_date') {
      reason = 'unmatched_no_active_rate_card_for_invoice_date';
      humanMessage =
        'No active rate card found that covers this lane on the invoice date. Check rate card validity and lane coverage.';
    } else if (
      discrepancyType === 'unapproved_charge' ||
      matchResult.failureReason === 'no_matching_lane_or_charge'
    ) {
      reason = 'unmatched_charge_code_not_in_rate_card';
      humanMessage = `Charge code is not in the active rate card for this lane/date. Either drop it from the invoice or get the rate card amended first.`;
    } else {
      // Defensive fallback: chargeCodeId resolved but no failureReason
      // propagated (shouldn't happen post-M3 fix, but keep a safe default).
      reason = 'unmatched_no_active_rate_card_for_invoice_date';
      humanMessage =
        'No active rate card found that covers this lane on the invoice date. Check rate card validity and lane coverage.';
    }

    return JSON.stringify({
      reason,
      humanMessage,
      uom: matchResult.matchedChargeUom ?? null,
      uomDerivation: uomDerivation
        ? {
            n: uomDerivation.n,
            source: uomDerivation.source,
            gap: uomDerivation.gap ?? null,
          }
        : null,
    });
  }

  /**
   * @name resolveInvoiceLineItemId
   * @description Resolve the relational invoice_line_items.id for a given
   *   extracted line-item index, if one already exists. Returns null when the
   *   user has not authored a row at this line_number yet.
   *
   * Plan 50-15 (proper fix): the validation service is READ-ONLY on
   *   invoice_line_items. The canonical writer is
   *   updateInvoiceLineItemsAction (apps/web/.../invoice-edit-actions.ts) for
   *   user edits, and the process-incoming-emails edge function for the
   *   initial extraction. Validation persists verdicts to
   *   line_item_validations only; it must NEVER INSERT/UPDATE/DELETE on
   *   invoice_line_items.
   *
   *   The former createOrUpdateInvoiceLineItem method violated this contract
   *   and raced with the user's save through updateInvoiceLineItemsAction,
   *   producing duplicate line_number=0 rows and clobbering edited
   *   descriptions (see Plan 50-13/50-14 wave-1 closure for the postmortem).
   *
   *   The regression is locked in by
   *   apps/web/.../__tests__/rate-validation.service.read-only.test.ts
   *   (Plan 50-15 Task 4), which asserts zero writes on invoice_line_items
   *   during a validateInvoice pass.
   */
  private resolveInvoiceLineItemId(
    existingLineItemId?: string,
  ): string | null {
    return existingLineItemId ?? null;
  }

  /**
   * @name findBestRateMatchForExtracted
   * @description Find the best matching rate for an extracted line item
   * Similar to findBestRateMatch but works with charge_code_id and charge_segment directly
   */
  private async findBestRateMatchForExtracted(
    lineItem: InvoiceLineItem,
    chargeCodeId: string | null,
    chargeSegment: string | null,
    rateCards: RateCard[],
    matchingRules: any[],
    invoiceDate: string | Date,
    cache?: ValidationCache,
  ): Promise<MatchResult> {
    let bestMatch: MatchResult = {
      rateCardId: null,
      lanePairId: null,
      chargeId: null,
      expectedRate: null,
      expectedAmount: null,
      confidence: 0,
      matchCriteria: {},
    };

    // If no charge code was translated, we can't match against rate cards
    if (!chargeCodeId) {
      return bestMatch;
    }

    // Track failure reasons across all tried rate cards so that when no
    // match is found we can return the most informative one. A "no matching
    // lane or charge" failure is more specific than "no valid card for date"
    // because it means a card WAS valid for the date but the lane/charge
    // didn't match — that's a clearer signal back to the LSP.
    let aggregatedFailureReason: MatchResult['failureReason'] = null;

    // Try to match against each rate card
    for (const rateCard of rateCards) {
      const match = await this.matchAgainstRateCardWithChargeCode(
        lineItem,
        chargeCodeId,
        chargeSegment,
        rateCard,
        matchingRules,
        invoiceDate,
        cache,
      );

      if (match.confidence > bestMatch.confidence) {
        bestMatch = match;
      }

      if (!match.rateCardId && match.failureReason) {
        // Prefer the more specific reason.
        if (
          match.failureReason === 'no_matching_lane_or_charge' ||
          aggregatedFailureReason == null
        ) {
          aggregatedFailureReason = match.failureReason;
        }
      }

      // If we found a perfect match, stop searching
      if (match.confidence >= 0.95) {
        break;
      }
    }

    if (!bestMatch.rateCardId && aggregatedFailureReason) {
      bestMatch = { ...bestMatch, failureReason: aggregatedFailureReason };
    }

    return bestMatch;
  }

  /**
   * @name matchAgainstRateCardWithChargeCode
   * @description Match an extracted line item against a rate card using the translated charge code and segment
   */
  private async matchAgainstRateCardWithChargeCode(
    lineItem: InvoiceLineItem,
    chargeCodeId: string,
    chargeSegment: string | null,
    rateCard: RateCard,
    matchingRules: any[],
    invoiceDate: string | Date,
    cache?: ValidationCache,
  ): Promise<MatchResult> {
    const logger = await getLogger();

    // Get lane pairs and charges for this rate card (from cache or DB)
    let lanePairs: any[];
    let charges: RateCardCharge[];

    if (cache) {
      lanePairs = cache.lanePairsByRateCard.get(rateCard.id) || [];
      // Collect charges from all lane pairs belonging to this rate card
      charges = [];
      for (const lp of lanePairs) {
        const lpCharges = cache.chargesByLanePair.get(lp.id) || [];
        charges.push(...lpCharges);
      }
    } else {
      [lanePairs, charges] = await Promise.all([
        this.getRateCardLanePairs(rateCard.id),
        this.getRateCardCharges(rateCard.id),
      ]);
    }

    const bestMatch: MatchResult = {
      rateCardId: null,
      lanePairId: null,
      chargeId: null,
      expectedRate: null,
      expectedAmount: null,
      confidence: 0,
      matchCriteria: {},
    };

    // Check if the rate card is valid for the invoice date
    if (!this.isRateCardValidForDate(rateCard, invoiceDate)) {
      return {
        ...bestMatch,
        effectiveExpectedRate: null,
        failureReason: 'no_valid_card_for_date',
      };
    }

    // Find lane pairs that have the matching charge code AND segment (TG4.3)
    const matchingLanes: any[] = [];

    for (const lane of lanePairs) {
      // Check if this lane has a charge matching both charge code and segment
      const laneCharges = charges.filter(c => c.lane_pair_id === lane.id);
      let matchingCharge: RateCardCharge | undefined;

      if (chargeSegment) {
        // Match by both charge_code_id AND charge_segment
        matchingCharge = laneCharges.find(
          c => c.charge_code_id === chargeCodeId && c.charge_segment === chargeSegment,
        );
      }

      // Fallback: if no segment match found, try charge_code_id only
      if (!matchingCharge) {
        matchingCharge = laneCharges.find(c => c.charge_code_id === chargeCodeId);
      }

      if (matchingCharge) {
        // Also check if route matches (if route info is available)
        const routeMatches = this.routeMatches(lineItem, lane);
        if (routeMatches || !lineItem.origin_location) {
          matchingLanes.push({ ...lane, matchingCharge });
        }
      }
    }

    if (!matchingLanes.length) {
      return {
        ...bestMatch,
        effectiveExpectedRate: null,
        failureReason: 'no_matching_lane_or_charge',
      };
    }

    // Use precedence-based selection to find the best lane
    const bestLane = selectLaneByPrecedence(
      matchingLanes as LanePairForPrecedence[],
      invoiceDate,
    );

    if (!bestLane) {
      return {
        ...bestMatch,
        effectiveExpectedRate: null,
        failureReason: 'no_matching_lane_or_charge',
      };
    }

    const charge = bestLane.matchingCharge;

    // Calculate expected amount
    const expectedAmount = this.calculateExpectedAmount(
      charge,
      lineItem.quantity || 1,
      lineItem.uom || 'UNIT',
    );

    // Calculate confidence score
    const confidence = this.calculateMatchConfidenceForExtracted(
      lineItem,
      chargeCodeId,
      bestLane,
      charge,
      expectedAmount,
    );

    return {
      rateCardId: rateCard.id,
      lanePairId: bestLane.id,
      chargeId: charge.id,
      expectedRate: charge.charge_amount,
      // Used by the UOM-aware path in validateExtractedLineItem so
      // cross-currency charges with a populated base_currency_amount don't
      // regress to charge-currency expected amounts when the override
      // computes rate × N. Mirrors calculateExpectedAmount's source.
      effectiveExpectedRate:
        charge.base_currency_amount ?? charge.charge_amount,
      expectedAmount,
      // UOM of the matched charge — consumed by deriveQuantityForUom in
      // validateExtractedLineItem to compute the correct N. Critical: this
      // is the rate card's UOM, not whatever the LSP put on the invoice
      // line.
      matchedChargeUom: charge.uom ?? null,
      confidence,
      matchCriteria: {
        rateCardName: rateCard.rate_card_name,
        route: `${bestLane.origin_location_code || bestLane.port_of_loading_code} to ${bestLane.delivery_location_code || bestLane.port_of_discharge_code}`,
        chargeCode: chargeCodeId,
        chargeSegment: charge.charge_segment,
        serviceScope: bestLane.service_scope,
        laneType: bestLane.lane_type || 'regular',
        precedenceApplied: matchingLanes.length > 1,
        chargeUom: charge.uom ?? null,
        // Include exchange rate from rate card charge if present (TG6)
        rateCardExchangeRate: charge.exchange_rate_to_base || null,
        chargeCurrency: charge.charge_currency || null,
        baseCurrency: null, // Will be populated from account settings if needed
      },
    };
  }

  /**
   * @name calculateMatchConfidenceForExtracted
   * @description Calculate confidence score for an extracted line item match
   */
  private calculateMatchConfidenceForExtracted(
    lineItem: InvoiceLineItem,
    chargeCodeId: string,
    lanePair: any,
    charge: RateCardCharge,
    expectedAmount: number,
  ): number {
    let confidence = 0;

    // Charge code match (40% weight) - we already know it matches
    if (chargeCodeId === charge.charge_code_id) {
      confidence += 0.4;
    }

    // Route match (30% weight)
    if (this.routeMatches(lineItem, lanePair)) {
      confidence += 0.3;
    } else if (!lineItem.origin_location) {
      // If no route info, give partial credit
      confidence += 0.15;
    }

    // Amount proximity (20% weight)
    const amountDiff = Math.abs(
      (lineItem.total_amount || 0) - expectedAmount,
    );
    const amountPercent = expectedAmount > 0
      ? amountDiff / expectedAmount
      : 1;

    if (amountPercent <= 0.05) {
      confidence += 0.2;
    } else if (amountPercent <= 0.1) {
      confidence += 0.1;
    }

    // UOM match (10% weight)
    if (lineItem.unit_of_measurement_id === charge.unit_of_measurement_id) {
      confidence += 0.1;
    }

    return confidence;
  }

  /**
   * @name findBestRateMatch
   * @description Find the best matching rate for a line item using precedence-based lane selection
   */
  private async findBestRateMatch(
    lineItem: InvoiceLineItem,
    rateCards: RateCard[],
    matchingRules: any[],
    invoiceDate: string | Date,
  ): Promise<MatchResult> {
    let bestMatch: MatchResult = {
      rateCardId: null,
      lanePairId: null,
      chargeId: null,
      expectedRate: null,
      expectedAmount: null,
      confidence: 0,
      matchCriteria: {},
    };

    // Try to match against each rate card
    for (const rateCard of rateCards) {
      const match = await this.matchAgainstRateCard(
        lineItem,
        rateCard,
        matchingRules,
        invoiceDate,
      );

      if (match.confidence > bestMatch.confidence) {
        bestMatch = match;
      }

      // If we found a perfect match, stop searching
      if (match.confidence >= 0.95) {
        break;
      }
    }

    return bestMatch;
  }

  /**
   * @name matchAgainstRateCard
   * @description Match a line item against a specific rate card using precedence-based lane selection
   */
  private async matchAgainstRateCard(
    lineItem: InvoiceLineItem,
    rateCard: RateCard,
    matchingRules: any[],
    invoiceDate: string | Date,
  ): Promise<MatchResult> {
    const logger = await getLogger();

    // Get lane pairs and charges for this rate card
    const [lanePairs, charges] = await Promise.all([
      this.getRateCardLanePairs(rateCard.id),
      this.getRateCardCharges(rateCard.id),
    ]);

    const bestMatch: MatchResult = {
      rateCardId: null,
      lanePairId: null,
      chargeId: null,
      expectedRate: null,
      expectedAmount: null,
      confidence: 0,
      matchCriteria: {},
    };

    // Check if the rate card is valid for the invoice date
    if (!this.isRateCardValidForDate(rateCard, invoiceDate)) {
      return bestMatch;
    }

    // Find all matching lanes for this line item's route
    const matchingLanes = lanePairs.filter(lane => this.routeMatches(lineItem, lane));

    if (!matchingLanes.length) {
      return bestMatch;
    }

    // Use precedence-based selection to find the best lane
    // This replaces the old "first match" or confidence-based scoring approach
    const bestLane = selectLaneByPrecedence(
      matchingLanes as LanePairForPrecedence[],
      invoiceDate,
    );

    if (!bestLane) {
      logger.debug({
        lineItemId: lineItem.id,
        rateCardId: rateCard.id,
        matchingLanesCount: matchingLanes.length,
      }, 'No valid lane found after precedence filtering');
      return bestMatch;
    }

    // Log the selection for debugging
    if (matchingLanes.length > 1) {
      const explanation = explainLaneSelection(
        bestLane as LanePairForPrecedence,
        matchingLanes as LanePairForPrecedence[],
        invoiceDate,
      );

      logger.debug({
        lineItemId: lineItem.id,
        selectedLane: explanation.selected,
        rejectedCount: explanation.rejected.length,
      }, 'Lane selected using precedence rules');
    }

    // Try to match charge for the selected lane (TG4.4 - pass charge_segment)
    const charge = this.findMatchingCharge(
      charges.filter(c => c.lane_pair_id === bestLane.id),
      lineItem,
      matchingRules,
    );

    if (!charge) {
      return bestMatch;
    }

    // Calculate expected amount
    const expectedAmount = this.calculateExpectedAmount(
      charge,
      lineItem.quantity || 1,
      lineItem.uom || 'UNIT',
    );

    // Calculate confidence score
    const confidence = this.calculateMatchConfidence(
      lineItem,
      bestLane,
      charge,
      expectedAmount,
    );

    return {
      rateCardId: rateCard.id,
      lanePairId: bestLane.id,
      chargeId: charge.id,
      expectedRate: charge.charge_amount,
      expectedAmount,
      confidence,
      matchCriteria: {
        rateCardName: rateCard.rate_card_name,
        route: `${bestLane.origin_location_code || bestLane.port_of_loading_code} to ${bestLane.delivery_location_code || bestLane.port_of_discharge_code}`,
        chargeCode: charge.charge_code_id,
        chargeSegment: charge.charge_segment,
        serviceScope: bestLane.service_scope,
        laneType: bestLane.lane_type || 'regular',
        precedenceApplied: matchingLanes.length > 1,
      },
    };
  }

  /**
   * @name calculateMatchConfidence
   * @description Calculate confidence score for a match
   */
  private calculateMatchConfidence(
    lineItem: InvoiceLineItem,
    lanePair: any,
    charge: RateCardCharge,
    expectedAmount: number,
  ): number {
    let confidence = 0;
    let factors = 0;

    // Route match (40% weight)
    if (this.routeMatches(lineItem, lanePair)) {
      confidence += 0.4;
      factors++;
    }

    // Charge code match (30% weight)
    if (lineItem.charge_code_id === charge.charge_code_id) {
      confidence += 0.3;
      factors++;
    }

    // Amount proximity (20% weight)
    const amountDiff = Math.abs(
      (lineItem.total_amount || 0) - expectedAmount,
    );
    const amountPercent = expectedAmount > 0
      ? amountDiff / expectedAmount
      : 1;

    if (amountPercent <= 0.05) {
      confidence += 0.2;
    } else if (amountPercent <= 0.1) {
      confidence += 0.1;
    }

    // UOM match (10% weight)
    if (lineItem.unit_of_measurement_id === charge.unit_of_measurement_id) {
      confidence += 0.1;
      factors++;
    }

    return confidence;
  }

  /**
   * @name calculateExpectedAmount
   * @description Naive expected amount = rate × quantity. Used by the legacy
   * relational-line-item match path. The extracted-line-item path overrides
   * this with `deriveQuantityForUom` so the engine derives N from the right
   * source (shipment_containers, extracted_data, line quantity) based on
   * the matched rate card charge's UOM.
   */
  private calculateExpectedAmount(
    charge: RateCardCharge,
    quantity: number,
    uom: string,
  ): number {
    const amount = charge.base_currency_amount ?? charge.charge_amount;
    return amount * quantity;
  }

  /**
   * @name deriveQuantityForUom
   * @description Compute the N to multiply against a matched rate-card charge,
   * based on the charge's UOM. The N source depends on UOM:
   *
   *   CNTR  → linked shipment's shipment_containers count
   *           → fallback to extracted_data.containers.length
   *           → final fallback to invoice line quantity
   *   BL    → count of shipments resolved from invoices.bol_number (1 shipment
   *           = 1 HBL in this schema, since no hbl_number column exists)
   *           → fallback 1 with gap=shipment_link_unresolved
   *   SHPT  → count of shipments resolved from invoices.bol_number
   *           → fallback 1 with gap=shipment_link_unresolved
   *   default (EA, UNIT, CBM, PCT, anything else) → invoice line quantity
   *
   * The `source` value is logged in match_notes so users can audit which
   * data source drove the N. Background:
   * `.planning/memory/project_uom_aware_validation.md`.
   */
  private async deriveQuantityForUom(
    uom: string | null,
    invoice: {
      bol_number: string | null;
      account_id: string;
      extracted_data: unknown;
    },
    extractedItem: ExtractedLineItem,
  ): Promise<{ n: number; source: string; gap?: string }> {
    const normalizedUom = (uom ?? '').toUpperCase().trim();

    switch (normalizedUom) {
      case 'CNTR': {
        const fromShipment =
          await this.countContainersFromLinkedShipment(invoice);
        if (fromShipment > 0) {
          return { n: fromShipment, source: 'shipment_containers' };
        }
        const extracted = invoice.extracted_data as
          | { containers?: unknown[] }
          | null;
        const fromExtracted = Array.isArray(extracted?.containers)
          ? extracted.containers.length
          : 0;
        if (fromExtracted > 0) {
          return {
            n: fromExtracted,
            source: 'extracted_data_containers',
            gap: 'shipment_link_unresolved',
          };
        }
        const fromLine = extractedItem.quantity ?? 1;
        return {
          n: fromLine,
          source: 'line_quantity_fallback',
          gap: 'no_container_data_anywhere',
        };
      }

      case 'BL':
      case 'SHPT': {
        // In this schema 1 shipment = 1 HBL (no separate hbl_number column),
        // so BL and SHPT both derive N from the count of shipments resolved
        // from invoices.bol_number. The typical case (1 invoice → 1 shipment)
        // still produces N=1, but multi-shipment MBL invoices now scale.
        const shipmentIds =
          await this.resolveLinkedShipmentIds(invoice);
        if (shipmentIds.length > 0) {
          return {
            n: shipmentIds.length,
            source:
              normalizedUom === 'BL'
                ? 'linked_shipment_count_as_bl'
                : 'linked_shipment_count',
          };
        }
        return {
          n: 1,
          source:
            normalizedUom === 'BL' ? 'bl_default_one' : 'shpt_default_one',
          gap: 'shipment_link_unresolved',
        };
      }

      default: {
        // EA, UNIT, CBM, PCT, custom UOMs — LSP is responsible for
        // setting the correct quantity on the invoice line per the
        // governance standard. If quantity is missing or wrong, the
        // resulting discrepancy is the signal back to the LSP.
        const n = extractedItem.quantity ?? 1;
        const source =
          normalizedUom === 'PCT'
            ? 'line_quantity_pct_unsupported'
            : normalizedUom === ''
              ? 'line_quantity_uom_missing'
              : 'line_quantity_per_uom_policy';
        return { n, source };
      }
    }
  }

  /**
   * @name resolveLinkedShipmentIds
   * @description Resolve invoices.bol_number to one or more shipment IDs.
   * Tries the MBL chain first (`invoices.bol_number` → `master_bills.mbl_number`
   * → `shipments`), then falls back to direct match on
   * `shipments.shipment_number`. Returns an empty array when no link can be
   * resolved.
   *
   * Shared by CNTR / BL / SHPT N-derivation in deriveQuantityForUom — the
   * three UOMs that the product spec (`.planning/memory/project_uom_aware_validation.md`)
   * requires to derive N from linked shipment data rather than the
   * LSP-provided line.quantity.
   *
   * Schema gap: no `shipments.hbl_number` column exists today; in practice
   * `invoices.bol_number` is most often the HBL, matched against
   * `shipments.shipment_number`. Until the schema gains an HBL column +
   * auto-link on extraction, this lookup will miss for many invoices and
   * callers fall back to UOM-specific defaults.
   */
  private async resolveLinkedShipmentIds(invoice: {
    bol_number: string | null;
    account_id: string;
  }): Promise<string[]> {
    if (!invoice.bol_number) return [];

    // Try MBL chain: shipments JOIN master_bills WHERE mbl_number = bol
    const { data: mblShipments } = await this.client
      .from('shipments')
      .select('id, master_bill:master_bills!inner(mbl_number)')
      .eq('account_id', invoice.account_id)
      .eq('master_bill.mbl_number', invoice.bol_number);

    let shipmentIds: string[] = (mblShipments ?? []).map(
      (s: { id: string }) => s.id,
    );

    // Fall back to shipment_number match
    if (shipmentIds.length === 0) {
      const { data: snShipments } = await this.client
        .from('shipments')
        .select('id')
        .eq('account_id', invoice.account_id)
        .eq('shipment_number', invoice.bol_number);
      shipmentIds = (snShipments ?? []).map((s: { id: string }) => s.id);
    }

    return shipmentIds;
  }

  /**
   * @name countContainersFromLinkedShipment
   * @description Returns the shipment_containers count for shipments resolved
   * from invoices.bol_number. Returns 0 when no shipment links OR when linked
   * shipments have no container rows. Composes resolveLinkedShipmentIds with
   * a count query.
   */
  private async countContainersFromLinkedShipment(invoice: {
    bol_number: string | null;
    account_id: string;
  }): Promise<number> {
    const shipmentIds = await this.resolveLinkedShipmentIds(invoice);
    if (shipmentIds.length === 0) return 0;

    const { count } = await this.client
      .from('shipment_containers')
      .select('id', { head: true, count: 'exact' })
      .in('shipment_id', shipmentIds);

    return count ?? 0;
  }

  /**
   * @name routeMatches
   * @description Check if line item route matches lane pair
   */
  private routeMatches(lineItem: InvoiceLineItem, lanePair: any): boolean {
    // Direct match
    if (
      lineItem.origin_location === lanePair.origin_location_code &&
      lineItem.destination_location === lanePair.delivery_location_code
    ) {
      return true;
    }

    // Check service scope specific matches
    switch (lanePair.service_scope) {
      case 'PORT_TO_PORT':
        return (
          lineItem.port_of_loading === lanePair.port_of_loading_code &&
          lineItem.port_of_discharge === lanePair.port_of_discharge_code
        );

      case 'DOOR_TO_DOOR':
      case 'DOOR_TO_PORT':
      case 'PORT_TO_DOOR':
        // For these scopes, we need partial matches
        return this.partialRouteMatch(lineItem, lanePair);

      default:
        return false;
    }
  }

  /**
   * @name partialRouteMatch
   * @description Check for partial route matches
   */
  private partialRouteMatch(lineItem: InvoiceLineItem, lanePair: any): boolean {
    const scope = lanePair.service_scope;

    if (scope === 'DOOR_TO_PORT' || scope === 'DOOR_TO_DOOR') {
      if (lineItem.origin_location !== lanePair.origin_location_code) {
        return false;
      }
    }

    if (scope === 'PORT_TO_DOOR' || scope === 'DOOR_TO_DOOR') {
      if (lineItem.destination_location !== lanePair.delivery_location_code) {
        return false;
      }
    }

    return true;
  }

  /**
   * @name findMatchingCharge
   * @description Find matching charge for line item, considering charge_segment (TG4.2)
   */
  private findMatchingCharge(
    charges: RateCardCharge[],
    lineItem: InvoiceLineItem,
    matchingRules: any[],
    chargeSegment?: string | null,
  ): RateCardCharge | null {
    // First try direct charge code + segment match (TG4.2)
    if (chargeSegment && lineItem.charge_code_id) {
      const segmentMatch = charges.find(
        charge => charge.charge_code_id === lineItem.charge_code_id
          && charge.charge_segment === chargeSegment,
      );
      if (segmentMatch) {
        return segmentMatch;
      }
    }

    // Fallback: direct charge code match without segment
    const directMatch = charges.find(
      charge => charge.charge_code_id === lineItem.charge_code_id,
    );

    if (directMatch) {
      return directMatch;
    }

    // Try matching rules
    for (const rule of matchingRules) {
      const charge = this.applyMatchingRule(charges, lineItem, rule);
      if (charge) {
        return charge;
      }
    }

    return null;
  }

  /**
   * @name applyMatchingRule
   * @description Apply a matching rule to find charge
   */
  private applyMatchingRule(
    charges: RateCardCharge[],
    lineItem: InvoiceLineItem,
    rule: any,
  ): RateCardCharge | null {
    const config = rule.match_config;

    switch (rule.rule_type) {
      case 'charge_code':
        return this.matchByChargeCodeMapping(charges, lineItem, config);

      case 'description':
        return this.matchByDescription(charges, lineItem, config);

      default:
        return null;
    }
  }

  /**
   * @name matchByChargeCodeMapping
   * @description Match using charge code mapping rules
   */
  private matchByChargeCodeMapping(
    charges: RateCardCharge[],
    lineItem: InvoiceLineItem,
    config: any,
  ): RateCardCharge | null {
    const mapping = config.charge_code_mapping;

    if (!mapping || !lineItem.charge_code_id) {
      return null;
    }

    // Check if line item charge code is in the mapping
    const mappedCodes = mapping[lineItem.charge_code_id];
    if (!mappedCodes) {
      return null;
    }

    // Find charge with mapped code
    return charges.find(charge =>
      mappedCodes.includes(charge.charge_code_id),
    ) || null;
  }

  /**
   * @name matchByDescription
   * @description Match using description patterns
   */
  private matchByDescription(
    charges: RateCardCharge[],
    lineItem: InvoiceLineItem,
    config: any,
  ): RateCardCharge | null {
    const patterns = config.description_patterns;

    if (!patterns || !lineItem.description) {
      return null;
    }

    const description = lineItem.description.toLowerCase();

    for (const pattern of patterns) {
      const regex = new RegExp(pattern.pattern, 'i');

      if (regex.test(description)) {
        const charge = charges.find(
          c => c.charge_code_id === pattern.rate_charge_code,
        );

        if (charge) {
          return charge;
        }
      }
    }

    return null;
  }

  /**
   * @name isRateCardValidForDate
   * @description Check if rate card is valid for given date.
   * Supports backdated invoices: when validationDate is a past departure_date,
   * expired rate cards are still matched if the date falls within their validity period. (TG7.2)
   */
  private isRateCardValidForDate(
    rateCard: RateCard,
    date: string | Date,
  ): boolean {
    const checkDate = new Date(date);

    if (rateCard.effective_from) {
      const startDate = new Date(rateCard.effective_from);
      if (checkDate < startDate) {
        return false;
      }
    }

    if (rateCard.effective_to) {
      const endDate = new Date(rateCard.effective_to);
      if (checkDate > endDate) {
        return false;
      }
    }

    return true;
  }

  /**
   * @name calculateOverallConfidence
   * @description Calculate overall confidence score
   */
  private calculateOverallConfidence(
    validations: LineItemValidation[],
  ): number {
    if (!validations.length) {
      return 0;
    }

    const totalConfidence = validations.reduce(
      (sum, val) => sum + (val.match_confidence || 0),
      0,
    );

    return totalConfidence / validations.length;
  }

  /**
   * @name createValidationResult
   * @description Create initial validation result record or update existing one
   */
  private async createValidationResult(
    invoiceId: string,
    accountId: string,
  ): Promise<any> {
    // Clean up old validation results for this invoice
    // This prevents accumulation of validation results
    await this.client.rpc('cleanup_old_validation_results', {
      p_invoice_id: invoiceId,
    });

    // First check if a validation already exists
    const { data: existing } = await this.client
      .from('invoice_validation_results')
      .select('*')
      .eq('invoice_id', invoiceId)
      .maybeSingle();

    if (existing) {
      // Update existing validation to restart
      const { data, error } = await this.client
        .from('invoice_validation_results')
        .update({
          validation_status: 'in_progress',
          validation_started_at: new Date().toISOString(),
          validation_completed_at: null,
          error_message: null,
        })
        .eq('id', existing.id)
        .select()
        .single();

      if (error) {
        throw error;
      }

      return data;
    }

    // Create new validation result
    const { data, error } = await this.client
      .from('invoice_validation_results')
      .insert({
        invoice_id: invoiceId,
        account_id: accountId,
        validation_status: 'in_progress',
        validation_started_at: new Date().toISOString(),
      })
      .select()
      .single();

    if (error) {
      throw error;
    }

    return data;
  }

  /**
   * @name updateValidationResult
   * @description Update validation result with metrics
   */
  private async updateValidationResult(
    id: string,
    updates: Partial<ValidationResult>,
  ) {
    const { error } = await this.client
      .from('invoice_validation_results')
      .update(updates)
      .eq('id', id);

    if (error) {
      throw error;
    }
  }

  /**
   * @name completeValidation
   * @description Complete validation with status
   */
  private async completeValidation(
    id: string,
    status: string,
    lineItemCount: number,
    startTime: number,
  ) {
    return this.updateValidationResult(id, {
      validation_status: status,
      total_line_items: lineItemCount,
      validation_duration_ms: Date.now() - startTime,
      validation_completed_at: new Date().toISOString(),
    });
  }

  /**
   * @name saveLineItemValidations
   * @description Save line item validation results
   */
  private async saveLineItemValidations(validations: LineItemValidation[]) {
    if (!validations.length) {
      return;
    }

    // Delete existing line item validations for this validation result
    const validationResultId = validations[0]?.validation_result_id;
    if (!validationResultId) {
      return;
    }
    const { error: deleteError } = await this.client
      .from('line_item_validations')
      .delete()
      .eq('validation_result_id', validationResultId);

    if (deleteError) {
      throw deleteError;
    }

    // Insert new validations
    const { error } = await this.client
      .from('line_item_validations')
      .insert(validations);

    if (error) {
      throw error;
    }
  }

  /**
   * @name getInvoiceLineItems
   * @description Get line items for an invoice
   */
  private async getInvoiceLineItems(invoiceId: string) {
    const { data, error } = await this.client
      .from('invoice_line_items')
      .select('*')
      .eq('invoice_id', invoiceId)
      .order('created_at');

    if (error) {
      throw error;
    }

    return data || [];
  }

  /**
   * @name getMatchingRules
   * @description Get matching rules for an account
   */
  private async getMatchingRules(accountId: string) {
    const { data, error } = await this.client
      .from('rate_matching_rules')
      .select('*')
      .eq('account_id', accountId)
      .eq('is_active', true)
      .order('priority');

    if (error) {
      throw error;
    }

    return data || [];
  }

  /**
   * @name getApplicableRateCards
   * @description Get rate cards applicable to the invoice
   *
   * Rate card validation flow:
   * 1. Rate cards belong to the shipper (account_id = shipper's account)
   * 2. Filter by vendor_account_id to get only the specific vendor's rate cards
   * 3. Only use approved rate cards (approval_status = 'approved')
   * 4. Filter by effective_from/effective_to against invoice reference date (bol_date or invoice_date)
   * 5. Lane pairs within rate cards are matched by origin/destination and validity dates
   */
  private async getApplicableRateCards(
    accountId: string,
    vendorAccountId?: string,
    carrierId?: string,
    referenceDate?: string,
  ) {
    const logger = await getLogger();

    let query = this.client
      .from('rate_cards')
      .select('*')
      .eq('account_id', accountId)
      .eq('is_active', true)
      .eq('approval_status', 'approved'); // Only use approved rate cards

    // Filter by vendor_account_id when provided
    // This ensures we only validate against rate cards for the specific vendor
    if (vendorAccountId) {
      query = query.eq('vendor_account_id', vendorAccountId);
    }

    if (carrierId) {
      query = query.eq('carrier_id', carrierId);
    }

    // Filter by date range: rate card must cover the invoice reference date
    if (referenceDate) {
      query = query
        .lte('effective_from', referenceDate)
        .gte('effective_to', referenceDate);
    }

    const { data, error } = await query;

    if (error) {
      throw error;
    }

    logger.debug({
      name: this.namespace,
      accountId,
      vendorAccountId,
      carrierId,
      referenceDate,
      rateCardsFound: data?.length || 0,
    }, 'Retrieved applicable rate cards for validation');

    return data || [];
  }

  /**
   * @name getRateCardLanePairs
   * @description Get lane pairs for a rate card with lane-specific validity fields
   */
  private async getRateCardLanePairs(rateCardId: string) {
    const { data, error } = await this.client
      .from('rate_card_lane_pairs')
      .select('*')
      .eq('rate_card_id', rateCardId);

    if (error) {
      throw error;
    }

    return data || [];
  }

  /**
   * @name getRateCardCharges
   * @description Get charges for a rate card
   */
  private async getRateCardCharges(rateCardId: string) {
    // First get lane pairs for this rate card
    const { data: lanePairs, error: lanePairError } = await this.client
      .from('rate_card_lane_pairs')
      .select('id')
      .eq('rate_card_id', rateCardId)
      .eq('is_active', true);

    if (lanePairError) {
      throw lanePairError;
    }

    if (!lanePairs || lanePairs.length === 0) {
      return [];
    }

    // Get charges for all lane pairs
    const lanePairIds = lanePairs.map(lp => lp.id);
    const { data, error } = await this.client
      .from('rate_card_charges')
      .select('*')
      .in('lane_pair_id', lanePairIds)
      .eq('is_active', true);

    if (error) {
      throw error;
    }

    return data || [];
  }

  /**
   * @name getToleranceConfig
   * @description Resolve tolerance configuration with precedence:
   * 1. Vendor-specific override from vendor_tolerance_overrides
   * 2. Account-level default from rate_matching_rules.match_config.tolerance
   * 3. System default (5%, $10, whichever_greater)
   * (TG5.2)
   */
  private async getToleranceConfig(
    accountId: string,
    vendorAccountId?: string,
  ): Promise<ToleranceConfig> {
    const logger = await getLogger();

    // 1. Check vendor-specific override
    // Note: vendor_tolerance_overrides table will be created in a future migration.
    // Using type assertion until the table exists and types are regenerated.
    if (vendorAccountId) {
      const { data: vendorOverride } = await (this.client as any)
        .from('vendor_tolerance_overrides')
        .select('tolerance_percent, tolerance_fixed, tolerance_strategy')
        .eq('account_id', accountId)
        .eq('vendor_account_id', vendorAccountId)
        .eq('is_active', true)
        .maybeSingle();

      if (vendorOverride) {
        logger.debug(
          { accountId, vendorAccountId },
          'Using vendor-specific tolerance override',
        );
        return {
          tolerancePercent: vendorOverride.tolerance_percent ?? DEFAULT_TOLERANCE.tolerancePercent,
          toleranceFixed: vendorOverride.tolerance_fixed ?? DEFAULT_TOLERANCE.toleranceFixed,
          strategy: (vendorOverride.tolerance_strategy as ToleranceStrategy) || DEFAULT_TOLERANCE.strategy,
        };
      }
    }

    // 2. Check account-level default from rate_matching_rules
    const { data: rules } = await this.client
      .from('rate_matching_rules')
      .select('match_config')
      .eq('account_id', accountId)
      .eq('is_active', true)
      .limit(1);

    if (rules && rules.length > 0) {
      const matchConfig = rules[0]?.match_config as Record<string, any> | null;
      const tolerance = matchConfig?.tolerance;

      if (tolerance) {
        logger.debug(
          { accountId },
          'Using account-level tolerance default from rate_matching_rules',
        );
        return {
          tolerancePercent: tolerance.rate_variance_percent ?? DEFAULT_TOLERANCE.tolerancePercent,
          toleranceFixed: tolerance.amount_variance_fixed ?? DEFAULT_TOLERANCE.toleranceFixed,
          strategy: (tolerance.strategy as ToleranceStrategy) || DEFAULT_TOLERANCE.strategy,
        };
      }
    }

    // 3. System default
    logger.debug({ accountId }, 'Using system default tolerance');
    return { ...DEFAULT_TOLERANCE };
  }

  /**
   * @name compareExchangeRates
   * @description Compare invoice exchange rate against rate card exchange rate.
   * Priority: invoice extracted rate → account custom rate → OXR market rate.
   * When invoice has no extracted exchange rate, checks account_exchange_rates
   * for LSP/vendor custom rates before falling back to exchange_rates table.
   * (TG6.2)
   */
  private async compareExchangeRates(
    invoiceExchangeRate: number | null,
    rateCardExchangeRate: number,
    invoiceDate: string | Date,
    chargeCurrency: string | null,
    baseCurrency: string,
    accountId?: string,
  ): Promise<ExchangeRateComparison> {
    const logger = await getLogger();

    // 1. If invoice has an extracted exchange rate, compare directly (highest priority)
    if (invoiceExchangeRate !== null && invoiceExchangeRate > 0) {
      const difference = invoiceExchangeRate - rateCardExchangeRate;
      const hasMarkup = invoiceExchangeRate > rateCardExchangeRate;

      return {
        hasMarkup,
        invoiceRate: invoiceExchangeRate,
        rateCardRate: rateCardExchangeRate,
        difference,
        source: 'invoice',
      };
    }

    if (chargeCurrency && chargeCurrency !== baseCurrency) {
      const dateStr = typeof invoiceDate === 'string'
        ? invoiceDate.split('T')[0]
        : new Date(invoiceDate).toISOString().split('T')[0];

      // 2. Check account custom exchange rate (LSP/vendor predefined rate)
      if (accountId && dateStr) {
        const { data: accountRate } = await this.client
          .from('account_exchange_rates')
          .select('rate')
          .eq('account_id', accountId)
          .eq('from_currency', chargeCurrency)
          .eq('to_currency', baseCurrency)
          .eq('is_active', true)
          .lte('effective_from', dateStr)
          .or(`effective_to.is.null,effective_to.gte.${dateStr}`)
          .order('effective_from', { ascending: false })
          .limit(1)
          .maybeSingle();

        if (accountRate) {
          logger.debug(
            { chargeCurrency, baseCurrency, dateStr, accountRate: accountRate.rate, accountId },
            'Using account custom exchange rate',
          );

          return {
            hasMarkup: false,
            invoiceRate: accountRate.rate,
            rateCardRate: rateCardExchangeRate,
            difference: accountRate.rate - rateCardExchangeRate,
            source: 'account_exchange_rates',
          };
        }

        // Also check reverse pair
        const { data: reverseRate } = await this.client
          .from('account_exchange_rates')
          .select('rate')
          .eq('account_id', accountId)
          .eq('from_currency', baseCurrency)
          .eq('to_currency', chargeCurrency)
          .eq('is_active', true)
          .lte('effective_from', dateStr)
          .or(`effective_to.is.null,effective_to.gte.${dateStr}`)
          .order('effective_from', { ascending: false })
          .limit(1)
          .maybeSingle();

        if (reverseRate) {
          const invertedRate = 1 / reverseRate.rate;
          logger.debug(
            { chargeCurrency, baseCurrency, dateStr, accountRate: invertedRate, accountId },
            'Using account custom exchange rate (reverse)',
          );

          return {
            hasMarkup: false,
            invoiceRate: invertedRate,
            rateCardRate: rateCardExchangeRate,
            difference: invertedRate - rateCardExchangeRate,
            source: 'account_exchange_rates',
          };
        }
      }

      // 3. Fallback: look up exchange_rates table (OXR market rate)
      const { data: exchangeRate } = await this.client
        .from('exchange_rates')
        .select('rate')
        .eq('base_currency', baseCurrency)
        .eq('target_currency', chargeCurrency)
        .lte('rate_date', dateStr!)
        .order('rate_date', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (exchangeRate) {
        logger.debug(
          { chargeCurrency, baseCurrency, dateStr, fallbackRate: exchangeRate.rate },
          'Using fallback exchange rate from exchange_rates table',
        );

        return {
          hasMarkup: false, // Skip discrepancy check when using fallback
          invoiceRate: exchangeRate.rate,
          rateCardRate: rateCardExchangeRate,
          difference: exchangeRate.rate - rateCardExchangeRate,
          source: 'exchange_rates_table',
        };
      }
    }

    // No exchange rate available at all - skip comparison
    return {
      hasMarkup: false,
      invoiceRate: 0,
      rateCardRate: rateCardExchangeRate,
      difference: 0,
      source: 'exchange_rates_table',
    };
  }

  /**
   * @name inferChargeSegment
   * @description Infer charge segment from charge code metadata or description keywords
   * when not explicitly provided in the extracted data. (TG4.3)
   */
  private async inferChargeSegment(
    chargeCodeId: string | null,
    description: string | null,
    cache?: ValidationCache,
  ): Promise<string | null> {
    // 1. Check charge_codes table for default segment (from cache or DB)
    if (chargeCodeId) {
      if (cache) {
        const cachedSegment = cache.segmentsByChargeCodeId.get(chargeCodeId);
        if (cachedSegment) {
          return cachedSegment;
        }
      } else {
        const { data: chargeCode } = await this.client
          .from('charge_codes')
          .select('segment')
          .eq('id', chargeCodeId)
          .maybeSingle();

        if (chargeCode?.segment) {
          return chargeCode.segment;
        }
      }
    }

    // 2. Parse from description keywords
    if (description) {
      const desc = description.toLowerCase();

      if (desc.includes('origin') || desc.includes('pickup') || desc.includes('collection')) {
        return 'ORG';
      }
      if (desc.includes('destination') || desc.includes('delivery') || desc.includes('door delivery')) {
        return 'DEST';
      }
      if (desc.includes('freight') || desc.includes('ocean') || desc.includes('sea freight') || desc.includes('port to port')) {
        return 'PTP';
      }
      if (desc.includes('management') || desc.includes('admin') || desc.includes('documentation')) {
        return 'MGMT';
      }
    }

    return null;
  }

  /**
   * @name autoUpdateInvoiceStatus
   * @description Auto-update invoice status based on validation results
   */
  private async autoUpdateInvoiceStatus(
    invoiceId: string,
    accountId: string,
    totalDiscrepancies: number,
  ) {
    const logger = await getLogger();

    const ctx = { invoiceId, accountId, totalDiscrepancies };

    logger.info(ctx, 'Auto-updating invoice status based on validation...');

    try {
      // Get current invoice status
      const { data: invoice, error } = await this.client
        .from('invoices')
        .select('status')
        .eq('id', invoiceId)
        .single();

      if (error || !invoice) {
        throw new Error('Invoice not found');
      }

      // Only update if status allows auto-update after validation. Adding
      // 'extracted' (Plan 50-18) so re-validating an extracted invoice from the
      // UI is no longer a silent no-op — matches the cron promotion path in
      // /api/cron/validate-invoices.
      const updatableStatuses = [
        'received',
        'pending_rate_card',
        'processing',
        'extracted',
      ];
      if (!updatableStatuses.includes(invoice.status)) {
        logger.info(ctx, `Invoice status is "${invoice.status}", skipping auto-update`);
        return;
      }

      // Discrepancies route to 'discrepancy_found' (terminal-editable), not the
      // overloaded 'processing'. Manual resolution still required from there.
      // Aligns this manual path with the cron promotion which already writes
      // 'discrepancy_found' on the extracted→post-validation transition.
      const newStatus = totalDiscrepancies === 0 ? 'validated' : 'discrepancy_found';
      const statusReason = totalDiscrepancies === 0
        ? 'No discrepancies found during automatic validation'
        : `${totalDiscrepancies} discrepancies found requiring manual review and resolution`;

      // Update invoice status. The WHERE-status precondition is the same race
      // guard the cron uses (Plan 50-18 T-50-18-03): if the user changed the
      // status concurrently (e.g. disputed mid-validation), this no-ops cleanly.
      const { error: updateError } = await this.client
        .from('invoices')
        .update({
          status: newStatus,
          updated_by: null, // NULL for system actions
          last_modified: new Date().toISOString(),
        })
        .eq('id', invoiceId)
        .eq('status', invoice.status);

      if (updateError) {
        throw updateError;
      }

      // Add audit trail entry (user_id is nullable for system actions)
      await this.client.from('invoice_audit_trail').insert({
        invoice_id: invoiceId,
        table_name: 'invoices',
        record_id: invoiceId,
        action: 'Auto Status Update',
        changed_data: {
          previous_status: invoice.status,
          new_status: newStatus,
          reason: statusReason,
          discrepancies_found: totalDiscrepancies,
        },
        user_id: null, // NULL for system actions
        timestamp: new Date().toISOString(),
      });

      // Skip adding system comment since created_by is required and we're in a system context
      // In production, comments should be added through user-initiated actions
      // TODO: Consider creating a system user for automated actions or making created_by nullable

      logger.info({ ...ctx, newStatus }, 'Invoice status auto-updated');
    } catch (error) {
      logger.error({ ...ctx, error }, 'Failed to auto-update invoice status');
      throw error;
    }
  }
}
