'use client';

import { useEffect, useState } from 'react';
import { useSupabase } from '@kit/supabase/hooks/use-supabase';

export function useRateCardApprovalPermission(accountId: string, userId?: string) {
  const [hasPermission, setHasPermission] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const supabase = useSupabase();

  useEffect(() => {
    async function checkPermission() {
      if (!userId || !accountId) {
        setHasPermission(false);
        setIsLoading(false);
        return;
      }

      try {
        const { data, error } = await supabase.rpc('has_permission', {
          user_id: userId,
          account_id: accountId,
          permission_name: 'rate_cards.approve'
        });

        if (error) {
          console.error('Error checking permission:', error);
          setHasPermission(false);
        } else {
          setHasPermission(data === true);
        }
      } catch (error) {
        console.error('Error in permission check:', error);
        setHasPermission(false);
      } finally {
        setIsLoading(false);
      }
    }

    checkPermission();
  }, [accountId, userId, supabase]);

  return { hasPermission, isLoading };
}