import 'server-only';

import { SupabaseClient } from '@supabase/supabase-js';
import { getLogger } from '@kit/shared/logger';
import { Database } from '@kit/supabase/database';

type MetricType = Database['public']['Enums']['usage_metric_type'];

interface TrackUsageParams {
  accountId: string;
  metricType: MetricType;
  quantity?: number;
  userId?: string;
  metadata?: Record<string, any>;
}

interface BillingCycle {
  id: string;
  accountId: string;
  periodStart: string;
  periodEnd: string;
  status: string;
  baseAmount: number;
  overageAmount: number;
  totalAmount: number;
}

export class MeteredBillingService {
  private readonly namespace = 'metered-billing';

  constructor(private readonly client: SupabaseClient<Database>) {}

  /**
   * Track a usage event
   */
  async trackUsage(params: TrackUsageParams): Promise<string | null> {
    const logger = await getLogger();
    const ctx = { 
      name: this.namespace, 
      accountId: params.accountId,
      metricType: params.metricType 
    };

    logger.info(ctx, 'Tracking usage event');

    try {
      const { data, error } = await this.client.rpc('track_usage_event', {
        p_account_id: params.accountId,
        p_metric_type: params.metricType,
        p_quantity: params.quantity || 1,
        p_user_id: params.userId ?? undefined,
        p_metadata: params.metadata || {}
      });

      if (error) {
        logger.error({ ...ctx, error }, 'Failed to track usage event');
        throw error;
      }

      logger.info({ ...ctx, eventId: data }, 'Usage event tracked successfully');
      return data;
    } catch (error) {
      logger.error({ ...ctx, error }, 'Error tracking usage');
      throw error;
    }
  }

  /**
   * Track API call usage
   */
  async trackApiCall(endpoint: string, method: string = 'GET', responseTimeMs?: number): Promise<void> {
    const logger = await getLogger();
    
    try {
      await this.client.rpc('track_api_call', {
        p_endpoint: endpoint,
        p_method: method,
        p_response_time_ms: responseTimeMs ?? undefined
      });
    } catch (error) {
      logger.error(
        { name: this.namespace, endpoint, method, error }, 
        'Failed to track API call'
      );
    }
  }

  /**
   * Get current billing cycle for an account
   */
  async getCurrentBillingCycle(accountId: string): Promise<BillingCycle | null> {
    const logger = await getLogger();
    const ctx = { name: this.namespace, accountId };

    try {
      const { data, error } = await this.client
        .from('billing_cycles')
        .select('*')
        .eq('account_id', accountId)
        .eq('status', 'active')
        .single();

      if (error) {
        if (error.code === 'PGRST116') {
          // No active billing cycle found
          logger.info(ctx, 'No active billing cycle found');
          return null;
        }
        throw error;
      }

      return {
        id: data.id,
        accountId: data.account_id,
        periodStart: data.period_start,
        periodEnd: data.period_end,
        status: data.status,
        baseAmount: parseFloat(String(data.base_amount || '0')),
        overageAmount: parseFloat(String(data.overage_amount || '0')),
        totalAmount: parseFloat(String(data.total_amount || '0'))
      };
    } catch (error) {
      logger.error({ ...ctx, error }, 'Error getting billing cycle');
      throw error;
    }
  }

  /**
   * Ensure billing cycle exists for current period
   */
  async ensureBillingCycle(accountId: string): Promise<string> {
    const logger = await getLogger();
    const ctx = { name: this.namespace, accountId };

    logger.info(ctx, 'Ensuring billing cycle exists');

    try {
      const { data, error } = await this.client.rpc('ensure_billing_cycle', {
        p_account_id: accountId
      });

      if (error) {
        logger.error({ ...ctx, error }, 'Failed to ensure billing cycle');
        throw error;
      }

      logger.info({ ...ctx, billingCycleId: data }, 'Billing cycle ensured');
      return data;
    } catch (error) {
      logger.error({ ...ctx, error }, 'Error ensuring billing cycle');
      throw error;
    }
  }

  /**
   * Get current usage for an account
   */
  async getCurrentUsage(accountId: string) {
    const logger = await getLogger();
    const ctx = { name: this.namespace, accountId };

    try {
      const { data, error } = await this.client
        .from('current_usage_view')
        .select('*')
        .eq('account_id', accountId);

      if (error) {
        logger.error({ ...ctx, error }, 'Failed to get current usage');
        throw error;
      }

      return data;
    } catch (error) {
      logger.error({ ...ctx, error }, 'Error getting current usage');
      throw error;
    }
  }

  /**
   * Get billing history for an account
   */
  async getBillingHistory(accountId: string, limit: number = 12) {
    const logger = await getLogger();
    const ctx = { name: this.namespace, accountId };

    try {
      const { data, error } = await this.client
        .from('billing_cycles')
        .select(`
          *,
          metered_charges (*)
        `)
        .eq('account_id', accountId)
        .order('period_start', { ascending: false })
        .limit(limit);

      if (error) {
        logger.error({ ...ctx, error }, 'Failed to get billing history');
        throw error;
      }

      return data;
    } catch (error) {
      logger.error({ ...ctx, error }, 'Error getting billing history');
      throw error;
    }
  }

  /**
   * Process metered charges for a billing cycle
   */
  async processMeteredCharges(billingCycleId: string): Promise<void> {
    const logger = await getLogger();
    const ctx = { name: this.namespace, billingCycleId };

    logger.info(ctx, 'Processing metered charges');

    try {
      const { error } = await this.client.rpc('process_metered_charges', {
        p_billing_cycle_id: billingCycleId
      });

      if (error) {
        logger.error({ ...ctx, error }, 'Failed to process metered charges');
        throw error;
      }

      logger.info(ctx, 'Metered charges processed successfully');
    } catch (error) {
      logger.error({ ...ctx, error }, 'Error processing metered charges');
      throw error;
    }
  }

  /**
   * Finalize billing cycle at end of period
   */
  async finalizeBillingCycle(accountId: string, periodEnd?: string): Promise<string | null> {
    const logger = await getLogger();
    const ctx = { name: this.namespace, accountId, periodEnd };

    logger.info(ctx, 'Finalizing billing cycle');

    try {
      const { data, error } = await this.client.rpc('finalize_billing_cycle', {
        p_account_id: accountId,
        p_period_end: periodEnd ?? undefined
      });

      if (error) {
        logger.error({ ...ctx, error }, 'Failed to finalize billing cycle');
        throw error;
      }

      logger.info({ ...ctx, billingCycleId: data }, 'Billing cycle finalized');
      return data;
    } catch (error) {
      logger.error({ ...ctx, error }, 'Error finalizing billing cycle');
      throw error;
    }
  }

  /**
   * Calculate storage usage for an account
   */
  async calculateStorageUsage(accountId: string): Promise<number> {
    const logger = await getLogger();
    const ctx = { name: this.namespace, accountId };

    try {
      const { data, error } = await this.client.rpc('calculate_storage_usage', {
        p_account_id: accountId
      });

      if (error) {
        logger.error({ ...ctx, error }, 'Failed to calculate storage usage');
        throw error;
      }

      return parseFloat(String(data || '0'));
    } catch (error) {
      logger.error({ ...ctx, error }, 'Error calculating storage usage');
      throw error;
    }
  }
}

/**
 * Create metered billing service instance
 */
export function createMeteredBillingService(client: SupabaseClient<Database>) {
  return new MeteredBillingService(client);
}