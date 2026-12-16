'use client';

import { useEffect, useState } from 'react';
import { useSupabase } from '@kit/supabase/hooks/use-supabase';
import type { RealtimeChannel } from '@supabase/supabase-js';

interface InvoiceStatus {
  id: string;
  status: string;
  processing_notes?: string;
  extracted_data?: any;
}

interface UseInvoiceRealtimeOptions {
  invoiceId: string;
  accountId: string;
  onStatusUpdate?: (status: InvoiceStatus) => void;
}

/**
 * Custom hook for subscribing to real-time invoice status updates
 * Automatically handles subscription lifecycle and cleanup
 */
export function useInvoiceRealtime({
  invoiceId,
  accountId,
  onStatusUpdate,
}: UseInvoiceRealtimeOptions) {
  const supabase = useSupabase();
  const [status, setStatus] = useState<InvoiceStatus | null>(null);
  const [isConnected, setIsConnected] = useState(false);
  const [error, setError] = useState<Error | null>(null);

  useEffect(() => {
    let channel: RealtimeChannel | null = null;

    const setupSubscription = async () => {
      try {
        // Fetch initial status
        const { data: initialData, error: fetchError } = await supabase
          .from('invoices')
          .select('id, status, processing_notes, extracted_data')
          .eq('id', invoiceId)
          .eq('account_id', accountId)
          .single();

        if (fetchError) {
          throw fetchError;
        }

        if (initialData) {
          setStatus(initialData as InvoiceStatus);
          onStatusUpdate?.(initialData as InvoiceStatus);
        }

        // Set up realtime subscription
        channel = supabase
          .channel(`invoice-${invoiceId}`)
          .on(
            'postgres_changes',
            {
              event: 'UPDATE',
              schema: 'public',
              table: 'invoices',
              filter: `id=eq.${invoiceId}`,
            },
            (payload) => {
              const updatedStatus = payload.new as InvoiceStatus;
              setStatus(updatedStatus);
              onStatusUpdate?.(updatedStatus);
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
        setError(err instanceof Error ? err : new Error('Failed to set up subscription'));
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
  }, [invoiceId, accountId, supabase, onStatusUpdate]);

  return {
    status,
    isConnected,
    error,
  };
}

/**
 * Custom hook for subscribing to real-time comment updates on an invoice
 */
export function useInvoiceCommentsRealtime(invoiceId: string, accountId: string) {
  const supabase = useSupabase();
  const [comments, setComments] = useState<any[]>([]);
  const [isConnected, setIsConnected] = useState(false);
  const [newCommentCount, setNewCommentCount] = useState(0);

  useEffect(() => {
    let channel: RealtimeChannel | null = null;

    const setupSubscription = async () => {
      try {
        // Fetch initial comments
        const { data: initialComments, error: fetchError } = await supabase
          .from('invoice_comments')
          .select(`
            *,
            user:created_by (
              email,
              raw_user_meta_data
            )
          `)
          .eq('invoice_id', invoiceId)
          .order('created_at', { ascending: false });

        if (!fetchError && initialComments) {
          setComments(initialComments);
        }

        // Set up realtime subscription for new comments
        channel = supabase
          .channel(`invoice-comments-${invoiceId}`)
          .on(
            'postgres_changes',
            {
              event: 'INSERT',
              schema: 'public',
              table: 'invoice_comments',
              filter: `invoice_id=eq.${invoiceId}`,
            },
            async (payload) => {
              // Fetch the comment with user details
              const { data: newComment } = await supabase
                .from('invoice_comments')
                .select(`
                  *,
                  user:created_by (
                    email,
                    raw_user_meta_data
                  )
                `)
                .eq('id', payload.new.id)
                .single();

              if (newComment) {
                setComments((prev) => [newComment, ...prev]);
                setNewCommentCount((prev) => prev + 1);
              }
            }
          )
          .subscribe((status) => {
            setIsConnected(status === 'SUBSCRIBED');
          });
      } catch (err) {
        console.error('Error setting up comments subscription:', err);
      }
    };

    setupSubscription();

    return () => {
      if (channel) {
        supabase.removeChannel(channel);
        setIsConnected(false);
      }
    };
  }, [invoiceId, accountId, supabase]);

  const clearNewCommentCount = () => setNewCommentCount(0);

  return {
    comments,
    isConnected,
    newCommentCount,
    clearNewCommentCount,
  };
}

/**
 * Custom hook for subscribing to real-time validation result updates
 */
export function useValidationResultsRealtime(invoiceId: string, accountId: string) {
  const supabase = useSupabase();
  const [validationResults, setValidationResults] = useState<any[]>([]);
  const [isConnected, setIsConnected] = useState(false);
  const [hasNewResults, setHasNewResults] = useState(false);

  useEffect(() => {
    let channel: RealtimeChannel | null = null;

    const setupSubscription = async () => {
      try {
        // Fetch initial validation results
        const { data: initialResults, error: fetchError } = await supabase
          .from('invoice_validations')
          .select('*')
          .eq('invoice_id', invoiceId)
          .order('created_at', { ascending: false });

        if (!fetchError && initialResults) {
          setValidationResults(initialResults);
        }

        // Set up realtime subscription
        channel = supabase
          .channel(`invoice-validations-${invoiceId}`)
          .on(
            'postgres_changes',
            {
              event: '*',
              schema: 'public',
              table: 'invoice_validations',
              filter: `invoice_id=eq.${invoiceId}`,
            },
            (payload) => {
              if (payload.eventType === 'INSERT') {
                setValidationResults((prev) => [payload.new, ...prev]);
                setHasNewResults(true);
              } else if (payload.eventType === 'UPDATE') {
                setValidationResults((prev) =>
                  prev.map((result) =>
                    result.id === payload.new.id ? payload.new : result
                  )
                );
              }
            }
          )
          .subscribe((status) => {
            setIsConnected(status === 'SUBSCRIBED');
          });
      } catch (err) {
        console.error('Error setting up validation results subscription:', err);
      }
    };

    setupSubscription();

    return () => {
      if (channel) {
        supabase.removeChannel(channel);
        setIsConnected(false);
      }
    };
  }, [invoiceId, accountId, supabase]);

  const clearNewResultsFlag = () => setHasNewResults(false);

  return {
    validationResults,
    isConnected,
    hasNewResults,
    clearNewResultsFlag,
  };
}

/**
 * Custom hook for tracking multiple invoice processing statuses
 * Useful for upload pages showing multiple files
 */
export function useMultipleInvoicesRealtime(invoiceIds: string[], accountId: string) {
  const supabase = useSupabase();
  const [statuses, setStatuses] = useState<Map<string, InvoiceStatus>>(new Map());
  const [isConnected, setIsConnected] = useState(false);

  useEffect(() => {
    console.log('[Realtime] useEffect triggered', {
      invoiceIdsLength: invoiceIds.length,
      invoiceIds,
      accountId,
      supabaseClient: !!supabase
    });

    if (invoiceIds.length === 0) {
      console.log('[Realtime] No invoice IDs to track');
      return;
    }

    console.log('[Realtime] Setting up subscription for invoices:', invoiceIds);

    let channel: RealtimeChannel | null = null;

    const setupSubscription = async () => {
      try {
        console.log('[Realtime] setupSubscription started');

        // Fetch initial statuses
        console.log('[Realtime] Fetching initial statuses for', invoiceIds.length, 'invoices');
        const { data: initialData, error: fetchError } = await supabase
          .from('invoices')
          .select('id, status, processing_notes, extracted_data')
          .in('id', invoiceIds)
          .eq('account_id', accountId);

        if (fetchError) {
          console.error('[Realtime] Error fetching initial data:', fetchError);
        } else if (initialData) {
          console.log('[Realtime] Initial data fetched:', initialData.map(inv => ({
            id: inv.id,
            status: inv.status,
            hasExtractedData: !!inv.extracted_data && Object.keys(inv.extracted_data).length > 0
          })));

          const statusMap = new Map(
            initialData.map((invoice) => [invoice.id, invoice as InvoiceStatus])
          );
          console.log('[Realtime] Setting statuses map with', statusMap.size, 'entries');
          setStatuses(statusMap);
        }

        // Set up realtime subscription for all invoices
        console.log('[Realtime] Setting up real-time channel for account:', accountId);
        console.log('[Realtime] Channel name will be:', `invoices-batch-${accountId}`);
        channel = supabase
          .channel(`invoices-batch-${accountId}`)
          .on(
            'postgres_changes',
            {
              event: 'UPDATE',
              schema: 'public',
              table: 'invoices',
              filter: `account_id=eq.${accountId}`,
            },
            (payload) => {
              console.log('[Realtime] Received UPDATE event:', {
                invoiceId: payload.new.id,
                status: payload.new.status,
                hasExtractedData: !!payload.new.extracted_data &&
                  typeof payload.new.extracted_data === 'object' &&
                  Object.keys(payload.new.extracted_data).length > 0,
                extractedDataKeys: payload.new.extracted_data ? Object.keys(payload.new.extracted_data) : []
              });

              const updatedInvoice = payload.new as InvoiceStatus;
              if (invoiceIds.includes(updatedInvoice.id)) {
                console.log('[Realtime] Updating status for invoice:', updatedInvoice.id);
                setStatuses((prev) => new Map(prev).set(updatedInvoice.id, updatedInvoice));
              } else {
                console.log('[Realtime] Ignoring update for invoice not in tracking list:', updatedInvoice.id);
              }
            }
          )
          .subscribe((status) => {
            console.log('[Realtime] Subscription status changed:', status);
            setIsConnected(status === 'SUBSCRIBED');
          });
      } catch (err) {
        console.error('[Realtime] Error setting up multiple invoices subscription:', err);
      }
    };

    setupSubscription();

    return () => {
      if (channel) {
        console.log('[Realtime] Cleaning up subscription');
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
