'use client';

import { useCallback, useEffect, useState } from 'react';
import { useSupabase } from '@kit/supabase/hooks/use-supabase';

interface ValidationSummary {
  total_validations: number;
  passed: number | string;
  failed: number | string;
  pending: number;
  average_checks: number | string;
  average_pass_rate: number | string;
  common_errors: any;
  has_full_access: boolean;
  upgrade_benefits?: string[];
}

interface ValidationTrends {
  daily_trends: any[];
  summary: any;
  has_full_access: boolean;
  upgrade_url?: string;
}

export function useValidationResults(accountId: string) {
  const supabase = useSupabase();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);
  const [results, setResults] = useState<any[]>([]);
  const [summary, setSummary] = useState<ValidationSummary | null>(null);
  const [trends, setTrends] = useState<ValidationTrends | null>(null);

  const fetchValidationData = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);

      // Fetch validation results from view
      const { data: validationResults, error: resultsError } = await (supabase
        .from('validation_results_view' as any)
        .select('*') as any)
        .eq('account_id', accountId)
        .order('created_at', { ascending: false })
        .limit(20);

      if (resultsError) throw resultsError;

      // Fetch summary
      const { data: summaryData, error: summaryError } = await supabase
        .rpc('get_validation_summary' as any, {
          p_account_id: accountId
        } as any);

      if (summaryError) throw summaryError;

      // Fetch trends
      const { data: trendsData, error: trendsError } = await supabase
        .rpc('get_validation_trends' as any, {
          p_account_id: accountId,
          p_days: 30
        } as any);

      if (trendsError) throw trendsError;

      setResults(validationResults || []);
      setSummary(summaryData as any);
      setTrends(trendsData as any);
    } catch (err) {
      console.error('Error fetching validation data:', err);
      setError(err as Error);
    } finally {
      setLoading(false);
    }
  }, [accountId, supabase]);

  useEffect(() => {
    fetchValidationData();
  }, [fetchValidationData]);

  const refreshData = useCallback(() => {
    return fetchValidationData();
  }, [fetchValidationData]);

  const trackValidationView = useCallback(async (validationId: string) => {
    try {
      // Track that user viewed a validation result
      await supabase.rpc('track_custom_usage', {
        p_event_name: 'validation_viewed',
        p_quantity: 1,
        p_metadata: { validation_id: validationId }
      });
    } catch (err) {
      console.error('Error tracking validation view:', err);
    }
  }, [supabase]);

  return {
    results,
    summary,
    trends,
    loading,
    error,
    refreshData,
    trackValidationView
  };
}