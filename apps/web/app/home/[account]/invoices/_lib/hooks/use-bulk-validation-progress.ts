'use client';

import { useEffect, useState } from 'react';
import { useSupabase } from '@kit/supabase/hooks/use-supabase';
import type { RealtimeChannel } from '@supabase/supabase-js';

interface BulkValidationBatch {
  id: string;
  account_id: string;
  invoice_ids: string[];
  total_count: number;
  completed_count: number;
  failed_count: number;
  status: 'pending' | 'processing' | 'completed' | 'completed_with_errors' | 'failed' | 'cancelled';
  last_processed_invoice_id: string | null;
  created_at: string;
  completed_at: string | null;
}

interface UseBulkValidationProgressOptions {
  batchId: string | null;
  accountId: string;
  onComplete?: (batch: BulkValidationBatch) => void;
  onError?: (error: Error) => void;
}

/**
 * Custom hook for tracking bulk validation progress with real-time updates
 * Subscribes to batch status changes and provides progress information
 */
export function useBulkValidationProgress({
  batchId,
  accountId,
  onComplete,
  onError,
}: UseBulkValidationProgressOptions) {
  const supabase = useSupabase();
  const [batch, setBatch] = useState<BulkValidationBatch | null>(null);
  const [isConnected, setIsConnected] = useState(false);
  const [error, setError] = useState<Error | null>(null);

  useEffect(() => {
    if (!batchId) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- Clearing state when batchId is removed
      setBatch(null);
      return;
    }

    let channel: RealtimeChannel | null = null;

    const setupSubscription = async () => {
      try {
        // Fetch initial batch status
        const { data: initialData, error: fetchError } = await supabase
          .from('bulk_validation_batches')
          .select('*')
          .eq('id', batchId)
          .eq('account_id', accountId)
          .single();

        if (fetchError) {
          const err = new Error('Failed to fetch batch status');
          setError(err);
          onError?.(err);
          return;
        }

        if (initialData) {
          setBatch(initialData as BulkValidationBatch);

          // Check if already completed
          if (['completed', 'completed_with_errors', 'failed', 'cancelled'].includes(initialData.status)) {
            onComplete?.(initialData as BulkValidationBatch);
          }
        }

        // Set up realtime subscription
        channel = supabase
          .channel(`bulk-validation-${batchId}`)
          .on(
            'postgres_changes',
            {
              event: 'UPDATE',
              schema: 'public',
              table: 'bulk_validation_batches',
              filter: `id=eq.${batchId}`,
            },
            (payload) => {
              const updatedBatch = payload.new as BulkValidationBatch;
              setBatch(updatedBatch);

              // Trigger completion callback if status changed to completed
              if (['completed', 'completed_with_errors', 'failed', 'cancelled'].includes(updatedBatch.status)) {
                onComplete?.(updatedBatch);
              }
            }
          )
          .subscribe((status) => {
            if (status === 'SUBSCRIBED') {
              setIsConnected(true);
            } else if (status === 'CLOSED' || status === 'CHANNEL_ERROR') {
              setIsConnected(false);
            }
          });
      } catch (err) {
        const error = err instanceof Error ? err : new Error('Failed to set up subscription');
        setError(error);
        onError?.(error);
        setIsConnected(false);
      }
    };

    setupSubscription();

    // Cleanup function
    return () => {
      if (channel) {
        supabase.removeChannel(channel);
        setIsConnected(false);
      }
    };
  }, [batchId, accountId, supabase, onComplete, onError]);

  // Calculate progress percentage
  const progressPercentage = batch
    ? ((batch.completed_count + batch.failed_count) / batch.total_count) * 100
    : 0;

  // Check if processing is complete
  const isComplete = batch
    ? ['completed', 'completed_with_errors', 'failed', 'cancelled'].includes(batch.status)
    : false;

  // Check if processing is in progress
  const isProcessing = batch ? batch.status === 'processing' : false;

  return {
    batch,
    isConnected,
    error,
    progressPercentage,
    isComplete,
    isProcessing,
  };
}

/**
 * Custom hook for tracking multiple invoices during bulk validation
 * Provides individual invoice status updates
 */
export function useBulkInvoiceStatuses(invoiceIds: string[], accountId: string) {
  const supabase = useSupabase();
  const [statuses, setStatuses] = useState<Map<string, any>>(new Map());
  const [isConnected, setIsConnected] = useState(false);

  useEffect(() => {
    if (invoiceIds.length === 0) return;

    let channel: RealtimeChannel | null = null;

    const setupSubscription = async () => {
      try {
        // Fetch initial statuses
        const { data: initialData, error: fetchError } = await supabase
          .from('invoices')
          .select('id, status, processing_notes')
          .in('id', invoiceIds)
          .eq('account_id', accountId);

        if (!fetchError && initialData) {
          const statusMap = new Map(
            initialData.map((invoice) => [invoice.id, invoice])
          );
          setStatuses(statusMap);
        }

        // Set up realtime subscription
        channel = supabase
          .channel(`bulk-invoices-${accountId}`)
          .on(
            'postgres_changes',
            {
              event: 'UPDATE',
              schema: 'public',
              table: 'invoices',
              filter: `account_id=eq.${accountId}`,
            },
            (payload) => {
              const updatedInvoice = payload.new;
              if (invoiceIds.includes(updatedInvoice.id)) {
                setStatuses((prev) => new Map(prev).set(updatedInvoice.id, updatedInvoice));
              }
            }
          )
          .subscribe((status) => {
            setIsConnected(status === 'SUBSCRIBED');
          });
      } catch (err) {
        console.error('Error setting up bulk invoice statuses subscription:', err);
      }
    };

    setupSubscription();

    return () => {
      if (channel) {
        supabase.removeChannel(channel);
        setIsConnected(false);
      }
    };
  }, [invoiceIds.join(','), accountId, supabase]);

  return {
    statuses,
    isConnected,
    getStatus: (invoiceId: string) => statuses.get(invoiceId),
  };
}
