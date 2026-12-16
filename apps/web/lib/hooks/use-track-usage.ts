'use client';

import { useCallback } from 'react';
import { useSupabase } from '@kit/supabase/hooks/use-supabase';
import { Database } from '@kit/supabase/database';

type MetricType = Database['public']['Enums']['usage_metric_type'];

interface TrackUsageParams {
  metricType: MetricType;
  quantity?: number;
  metadata?: Record<string, any>;
}

export function useTrackUsage() {
  const supabase = useSupabase();

  const trackUsageForAccount = async (params: TrackUsageParams & { accountId: string }) => {
    const response = await fetch('/api/usage/track', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        accountId: params.accountId,
        metricType: params.metricType,
        quantity: params.quantity || 1,
        metadata: params.metadata
      }),
    });

    if (!response.ok) {
      throw new Error('Failed to track usage');
    }

    return response.json();
  };

  const trackUsage = useCallback(
    async (params: TrackUsageParams) => {
      try {
        // Get current account from session/context
        const { data: { user } } = await supabase.auth.getUser();

        if (!user) {
          console.warn('No authenticated user for usage tracking');
          return;
        }

        // Try to get account from URL or context
        const pathname = window.location.pathname;
        const accountMatch = pathname.match(/\/home\/([^/]+)/);

        if (accountMatch && accountMatch[1] !== '(user)') {
          // Team account - get account ID from slug
          const { data: account } = await supabase
            .from('accounts')
            .select('id')
            .eq('slug', accountMatch[1]!)
            .single();

          if (account) {
            await trackUsageForAccount({
              accountId: account.id,
              ...params
            });
          }
        } else {
          // Personal account
          const { data: account } = await supabase
            .from('accounts')
            .select('id')
            .eq('primary_owner_user_id', user.id)
            .eq('is_personal_account', true)
            .single();

          if (account) {
            await trackUsageForAccount({
              accountId: account.id,
              ...params
            });
          }
        }
      } catch (error) {
        console.error('Error tracking usage:', error);
      }
    },
    [supabase]
  );

  const trackApiCall = useCallback(
    (endpoint: string, method: string = 'GET') => {
      trackUsage({
        metricType: 'api_calls',
        metadata: { endpoint, method }
      });
    },
    [trackUsage]
  );

  return {
    trackUsage,
    trackApiCall
  };
}