import 'server-only';

import { SupabaseClient } from '@supabase/supabase-js';
import { getLogger } from '@kit/shared/logger';
import { Database } from '@kit/supabase/database';

type UsageMetricType = Database['public']['Enums']['usage_metric_type'];

export function createRealTimeUsageService(
  client: SupabaseClient<Database>,
) {
  return new RealTimeUsageService(client);
}

/**
 * Service for tracking usage in real-time as actions happen
 */
class RealTimeUsageService {
  private readonly namespace = 'usage.real-time';

  constructor(private readonly client: SupabaseClient<Database>) {}

  /**
   * Track invoice processing
   */
  async trackInvoiceProcessed(accountId: string, metadata?: Record<string, any>) {
    return this.trackUsage(accountId, 'invoices_processed', 1, 'count', metadata);
  }

  /**
   * Track API call
   */
  async trackApiCall(accountId: string, endpoint: string, metadata?: Record<string, any>) {
    return this.trackUsage(accountId, 'api_calls', 1, 'count', {
      endpoint,
      ...metadata,
    });
  }

  /**
   * Track storage usage update
   */
  async trackStorageUsage(accountId: string, sizeInBytes: number, operation: 'add' | 'remove') {
    const sizeInGb = sizeInBytes / (1024 * 1024 * 1024);
    const quantity = operation === 'add' ? sizeInGb : -sizeInGb;
    
    return this.trackUsage(accountId, 'storage_gb', quantity, 'gb', {
      operation,
      sizeInBytes,
    });
  }

  /**
   * Track active user
   */
  async trackActiveUser(accountId: string, userId: string) {
    const logger = await getLogger();
    
    try {
      // Check if user was already tracked this month
      const currentMonth = new Date();
      currentMonth.setDate(1);
      currentMonth.setHours(0, 0, 0, 0);

      const { data: existingTracking } = await this.client
        .from('usage_tracking')
        .select('metadata')
        .eq('account_id', accountId)
        .eq('metric_type', 'users_active')
        .gte('period_start', currentMonth.toISOString())
        .single();

      const trackedUsers = (existingTracking?.metadata as any)?.tracked_users || [];
      
      if (!trackedUsers.includes(userId)) {
        // New active user this month
        trackedUsers.push(userId);
        
        return this.trackUsage(accountId, 'users_active', 1, 'users', {
          tracked_users: trackedUsers,
          user_id: userId,
        });
      }
      
      logger.info(
        { accountId, userId },
        'User already tracked as active this month',
      );
    } catch (error) {
      logger.error(
        { accountId, userId, error },
        'Failed to track active user',
      );
      throw error;
    }
  }

  /**
   * Track rate card activation/deactivation
   */
  async trackRateCardChange(accountId: string, rateCardId: string, isActive: boolean) {
    const quantity = isActive ? 1 : -1;
    return this.trackUsage(accountId, 'rate_cards_active', quantity, 'count', {
      rate_card_id: rateCardId,
      action: isActive ? 'activated' : 'deactivated',
    });
  }

  /**
   * Track email notification sent
   */
  async trackEmailNotification(accountId: string, emailType: string, recipient: string) {
    return this.trackUsage(accountId, 'email_notifications', 1, 'count', {
      email_type: emailType,
      recipient,
    });
  }

  /**
   * Track custom integration usage
   */
  async trackCustomIntegration(accountId: string, integrationName: string, action: string) {
    return this.trackUsage(accountId, 'custom_integrations', 1, 'count', {
      integration: integrationName,
      action,
    });
  }

  /**
   * Core method to track usage
   */
  private async trackUsage(
    accountId: string,
    metricType: UsageMetricType,
    quantity: number,
    unit: string,
    metadata?: Record<string, any>,
  ) {
    const logger = await getLogger();
    const ctx = {
      namespace: this.namespace,
      accountId,
      metricType,
      quantity,
    };

    try {
      logger.info(ctx, `Tracking ${metricType} usage`);

      // Call the track_usage function
      const { error } = await this.client.rpc('track_usage', {
        p_account_id: accountId,
        p_metric_type: metricType,
        p_quantity: quantity,
        p_unit: unit,
        p_metadata: metadata || {},
      });

      if (error) {
        logger.error({ ...ctx, error }, 'Failed to track usage');
        throw error;
      }

      logger.info(ctx, 'Usage tracked successfully');

      // Emit custom event for real-time monitoring
      await this.emitUsageEvent(accountId, metricType, quantity, metadata);
    } catch (error) {
      logger.error({ ...ctx, error }, 'Error tracking usage');
      throw error;
    }
  }

  /**
   * Emit usage event for real-time monitoring dashboards
   */
  private async emitUsageEvent(
    accountId: string,
    metricType: UsageMetricType,
    quantity: number,
    metadata?: Record<string, any>,
  ) {
    const logger = await getLogger();

    try {
      // Insert into a real-time events table for monitoring
      const { error } = await this.client
        .from('usage_realtime_events')
        .insert({
          account_id: accountId,
          metric_type: metricType,
          quantity,
          metadata: {
            ...metadata,
            timestamp: new Date().toISOString(),
          },
        });

      if (error) {
        // Log but don't throw - this is for monitoring only
        logger.warn(
          { accountId, metricType, error },
          'Failed to emit real-time usage event',
        );
      }
    } catch (error) {
      logger.warn(
        { accountId, metricType, error },
        'Error emitting real-time usage event',
      );
    }
  }

  /**
   * Get current usage for an account
   */
  async getCurrentUsage(accountId: string) {
    const logger = await getLogger();

    try {
      const currentMonth = new Date();
      currentMonth.setDate(1);
      currentMonth.setHours(0, 0, 0, 0);

      const { data, error } = await this.client
        .from('usage_tracking')
        .select('*')
        .eq('account_id', accountId)
        .gte('period_start', currentMonth.toISOString());

      if (error) {
        logger.error({ accountId, error }, 'Failed to get current usage');
        throw error;
      }

      return data;
    } catch (error) {
      logger.error({ accountId, error }, 'Error getting current usage');
      throw error;
    }
  }

  /**
   * Check if account is approaching limits
   */
  async checkUsageLimits(accountId: string) {
    const logger = await getLogger();

    try {
      const { data, error } = await this.client.rpc('get_usage_summary', {
        p_account_id: accountId,
      });

      if (error) {
        logger.error({ accountId, error }, 'Failed to check usage limits');
        throw error;
      }

      const warnings = [];
      
      for (const metric of data || []) {
        if (metric.limit_value && metric.current_usage) {
          const percentage = (metric.current_usage / metric.limit_value) * 100;
          
          if (percentage >= 90) {
            warnings.push({
              metric: metric.metric_type,
              usage: metric.current_usage,
              limit: metric.limit_value,
              percentage: Math.round(percentage),
              critical: percentage >= 100,
            });
          }
        }
      }

      return warnings;
    } catch (error) {
      logger.error({ accountId, error }, 'Error checking usage limits');
      throw error;
    }
  }
}