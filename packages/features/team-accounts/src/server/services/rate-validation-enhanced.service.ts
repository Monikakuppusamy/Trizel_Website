import 'server-only';

import { SupabaseClient } from '@supabase/supabase-js';

import { getLogger } from '@kit/shared/logger';
import { Database } from '@kit/supabase/database';

type Tables = Database['public']['Tables'];
type Invoice = Tables['invoices']['Row'];
type RateCard = Tables['rate_cards']['Row'];
type RateCardLanePair = Tables['rate_card_lane_pairs']['Row'];

// EnhancedInvoice is just an alias for Invoice since vendor_account_id is already in the base type
type EnhancedInvoice = Invoice;

// lane_valid_from and lane_valid_to are already in the base type
type EnhancedLanePair = RateCardLanePair;

export function createEnhancedRateValidationService(
  client: SupabaseClient<Database>,
) {
  return new EnhancedRateValidationService(client);
}

/**
 * Enhanced Rate Validation Service
 * Considers vendor relationships and lane-specific validity periods
 */
class EnhancedRateValidationService {
  private readonly namespace = 'enhanced-rate-validation';

  constructor(private readonly client: SupabaseClient<Database>) {}

  /**
   * Get applicable rate cards for validation
   * Now filters by vendor relationship
   */
  async getApplicableRateCards(
    accountId: string,
    vendorAccountId?: string | null,
    carrierId?: string,
    invoiceDate?: string,
  ) {
    const logger = await getLogger();
    
    logger.info({
      name: this.namespace,
      accountId,
      vendorAccountId,
      carrierId,
      invoiceDate,
    }, 'Getting applicable rate cards with vendor filter...');

    let query = this.client
      .from('rate_cards')
      .select(`
        *,
        vendor_relationship:vendor_relationships!vendor_relationship_id(
          id,
          vendor_account_id,
          shipper_account_id,
          vendor_name,
          vendor_status
        )
      `)
      .eq('account_id', accountId)
      .eq('is_active', true)
      .eq('approval_status', 'approved');

    // Filter by vendor if specified
    if (vendorAccountId) {
      query = query.eq('vendor_relationship.vendor_account_id', vendorAccountId);
    }

    // Filter by carrier if specified
    if (carrierId) {
      query = query.eq('carrier_id', carrierId);
    }

    // Filter by date validity
    if (invoiceDate) {
      query = query
        .lte('effective_from', invoiceDate)
        .or(`effective_to.is.null,effective_to.gte.${invoiceDate}`);
    }

    const { data, error } = await query;

    if (error) {
      logger.error({ 
        name: this.namespace, 
        error,
        accountId,
        vendorAccountId,
      }, 'Failed to get applicable rate cards');
      throw error;
    }

    logger.info({
      name: this.namespace,
      accountId,
      vendorAccountId,
      rateCardCount: data?.length || 0,
    }, 'Found applicable rate cards');

    return data || [];
  }

  /**
   * Get rate card lane pairs with validity filtering
   */
  async getRateCardLanePairs(
    rateCardId: string,
    invoiceDate?: string,
  ): Promise<EnhancedLanePair[]> {
    let query = this.client
      .from('rate_card_lane_pairs')
      .select('*')
      .eq('rate_card_id', rateCardId)
      .eq('is_active', true);

    // Filter by lane-specific validity if invoice date provided
    if (invoiceDate) {
      // Add lane validity date filtering
      query = query
        .lte('lane_valid_from', invoiceDate)
        .or(`lane_valid_to.is.null,lane_valid_to.gte.${invoiceDate}`);
    }

    const { data, error } = await query;
    if (error) throw error;

    return data || [];
  }

  /**
   * Check if lane pair is valid for given date
   */
  private isLanePairValidForDate(
    lanePair: EnhancedLanePair,
    date: string,
  ): boolean {
    const checkDate = new Date(date);
    
    if (lanePair.lane_valid_from) {
      const startDate = new Date(lanePair.lane_valid_from);
      if (checkDate < startDate) {
        return false;
      }
    }
    
    if (lanePair.lane_valid_to) {
      const endDate = new Date(lanePair.lane_valid_to);
      if (checkDate > endDate) {
        return false;
      }
    }
    
    return true;
  }

  /**
   * Find best matching lane pair considering service scope
   */
  findMatchingLane(
    lanePairs: EnhancedLanePair[],
    invoiceLineItem: any,
    invoiceDate?: string,
  ): EnhancedLanePair | null {
    const logger = getLogger();
    
    // Filter by validity first
    const validLanes = invoiceDate 
      ? lanePairs.filter(lp => this.isLanePairValidForDate(lp, invoiceDate))
      : lanePairs;

    // Score each lane based on match quality
    const scoredLanes = validLanes.map(lane => {
      let score = 0;
      let matches = 0;

      // Service scope specific matching
      switch (lane.service_scope) {
        case 'PORT_TO_PORT':
          if (lane.port_of_loading_code === invoiceLineItem.port_of_loading &&
              lane.port_of_discharge_code === invoiceLineItem.port_of_discharge) {
            score += 40;
            matches += 2;
          }
          break;

        case 'DOOR_TO_DOOR':
          if (lane.origin_location_code === invoiceLineItem.origin_location) {
            score += 10;
            matches += 1;
          }
          if (lane.port_of_loading_code === invoiceLineItem.port_of_loading) {
            score += 15;
            matches += 1;
          }
          if (lane.port_of_discharge_code === invoiceLineItem.port_of_discharge) {
            score += 15;
            matches += 1;
          }
          if (lane.delivery_location_code === invoiceLineItem.destination_location) {
            score += 10;
            matches += 1;
          }
          break;

        case 'DOOR_TO_PORT':
          if (lane.origin_location_code === invoiceLineItem.origin_location) {
            score += 15;
            matches += 1;
          }
          if (lane.port_of_loading_code === invoiceLineItem.port_of_loading) {
            score += 20;
            matches += 1;
          }
          if (lane.port_of_discharge_code === invoiceLineItem.port_of_discharge) {
            score += 20;
            matches += 1;
          }
          break;

        case 'PORT_TO_DOOR':
          if (lane.port_of_loading_code === invoiceLineItem.port_of_loading) {
            score += 20;
            matches += 1;
          }
          if (lane.port_of_discharge_code === invoiceLineItem.port_of_discharge) {
            score += 20;
            matches += 1;
          }
          if (lane.delivery_location_code === invoiceLineItem.destination_location) {
            score += 15;
            matches += 1;
          }
          break;
      }

      // Additional attribute matching
      if (lane.carrier_id === invoiceLineItem.carrier_id) {
        score += 10;
      }
      if (lane.service_type_id === invoiceLineItem.service_type_id) {
        score += 10;
      }
      if (lane.container_type_id === invoiceLineItem.container_type_id) {
        score += 5;
      }
      if (lane.container_size_id === invoiceLineItem.container_size_id) {
        score += 5;
      }

      return { lane, score, matches };
    });

    // Sort by score descending
    scoredLanes.sort((a, b) => b.score - a.score);

    // Return best match if score is above threshold
    const bestMatch = scoredLanes[0];
    if (bestMatch && bestMatch.score >= 30) {
      return bestMatch.lane;
    }

    return null;
  }

  /**
   * Get lane coverage timeline for visualization
   */
  async getLaneCoverageTimeline(
    shipperAccountId: string,
    routeFilters?: {
      originCode?: string;
      polCode?: string;
      podCode?: string;
      deliveryCode?: string;
    },
    dateRange?: {
      startDate?: string;
      endDate?: string;
    },
  ) {
    const logger = await getLogger();
    
    const params: {
      p_shipper_account_id: string;
      p_origin_code?: string;
      p_pol_code?: string;
      p_pod_code?: string;
      p_delivery_code?: string;
      p_start_date?: string;
      p_end_date?: string;
    } = {
      p_shipper_account_id: shipperAccountId,
      ...(routeFilters?.originCode && { p_origin_code: routeFilters.originCode }),
      ...(routeFilters?.polCode && { p_pol_code: routeFilters.polCode }),
      ...(routeFilters?.podCode && { p_pod_code: routeFilters.podCode }),
      ...(routeFilters?.deliveryCode && { p_delivery_code: routeFilters.deliveryCode }),
      p_start_date: dateRange?.startDate || new Date().toISOString().split('T')[0],
      p_end_date: dateRange?.endDate || new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
    };

    logger.info({
      name: this.namespace,
      ...params,
    }, 'Getting lane coverage timeline...');

    const { data, error } = await this.client.rpc('get_lane_coverage_timeline', params);

    if (error) {
      logger.error({
        name: this.namespace,
        error,
        ...params,
      }, 'Failed to get lane coverage timeline');
      throw error;
    }

    return data || [];
  }

  /**
   * Validate invoice with vendor consideration
   */
  async validateInvoiceWithVendor(
    invoiceId: string,
    accountId: string,
  ) {
    const logger = await getLogger();
    const ctx = { 
      name: this.namespace, 
      invoiceId, 
      accountId,
    };

    logger.info(ctx, 'Starting enhanced invoice validation...');

    // Get invoice with vendor info
    const { data: invoice, error: invoiceError } = await this.client
      .from('invoices')
      .select(`
        *,
        vendor:vendor_account_id(
          id,
          name,
          account_type
        ),
        carrier:carriers(*)
      `)
      .eq('id', invoiceId)
      .single();

    if (invoiceError || !invoice) {
      throw new Error('Invoice not found');
    }

    const enhancedInvoice = invoice as EnhancedInvoice;

    logger.info({
      ...ctx,
      vendorAccountId: enhancedInvoice.vendor_account_id,
      vendorName: (invoice as any).vendor?.name,
      invoiceDate: invoice.invoice_date,
    }, 'Invoice loaded with vendor information');

    // Get applicable rate cards filtered by vendor
    const rateCards = await this.getApplicableRateCards(
      accountId,
      enhancedInvoice.vendor_account_id,
      invoice.carrier_id || undefined,
      invoice.invoice_date || undefined,
    );

    if (!rateCards.length && enhancedInvoice.vendor_account_id) {
      logger.warn({
        ...ctx,
        vendorAccountId: enhancedInvoice.vendor_account_id,
      }, 'No rate cards found for vendor');
    }

    // Continue with standard validation process
    // (This would integrate with the existing validation logic)
    
    return {
      invoice: enhancedInvoice,
      applicableRateCards: rateCards.length,
      vendorMatched: !!enhancedInvoice.vendor_account_id,
    };
  }
}