'use server';

import { revalidatePath } from 'next/cache';
import { cache } from 'react';

import { getSupabaseServerClient } from '@kit/supabase/server-client';

export interface PendingCarrier {
  id: string;
  carrier_code: string;
  carrier_name: string;
  description: string | null;
  status: string;
  submitted_by_account_id: string | null;
  submitted_by_account_name: string | null;
  created_at: string;
}

export interface ActiveCarrierOption {
  id: string;
  carrier_code: string;
  carrier_name: string;
}

export const getPendingCarriers = cache(
  async (): Promise<PendingCarrier[]> => {
    const supabase = getSupabaseServerClient();

    const { data, error } = await supabase
      .from('carriers')
      .select(
        `
        id,
        carrier_code,
        carrier_name,
        description,
        status,
        submitted_by_account_id,
        created_at
      `,
      )
      .eq('status', 'pending_review')
      .order('created_at', { ascending: false });

    if (error) {
      throw new Error(`Failed to fetch pending carriers: ${error.message}`);
    }

    // Fetch account names for submitted_by_account_id
    const accountIds = [
      ...new Set(
        (data || [])
          .map((c) => c.submitted_by_account_id)
          .filter(Boolean) as string[],
      ),
    ];

    let accountNameMap: Record<string, string> = {};

    if (accountIds.length > 0) {
      const { data: accounts } = await supabase
        .from('accounts')
        .select('id, name')
        .in('id', accountIds);

      if (accounts) {
        accountNameMap = Object.fromEntries(
          accounts.map((a) => [a.id, a.name]),
        );
      }
    }

    return (data || []).map((carrier) => ({
      ...carrier,
      submitted_by_account_name: carrier.submitted_by_account_id
        ? (accountNameMap[carrier.submitted_by_account_id] ?? null)
        : null,
    }));
  },
);

export const getPendingCarriersCount = cache(async (): Promise<number> => {
  const supabase = getSupabaseServerClient();

  const { count, error } = await supabase
    .from('carriers')
    .select('id', { count: 'exact', head: true })
    .eq('status', 'pending_review');

  if (error) {
    throw new Error(
      `Failed to fetch pending carriers count: ${error.message}`,
    );
  }

  return count ?? 0;
});

export async function approveCarrierAction(carrierId: string) {
  const supabase = getSupabaseServerClient();

  const { error } = await supabase.rpc('approve_pending_carrier', {
    p_carrier_id: carrierId,
  });

  if (error) {
    throw new Error(`Failed to approve carrier: ${error.message}`);
  }

  revalidatePath('/admin/carriers');
  return { success: true };
}

export async function rejectCarrierAction(carrierId: string) {
  const supabase = getSupabaseServerClient();

  const { error } = await supabase.rpc('reject_pending_carrier', {
    p_carrier_id: carrierId,
  });

  if (error) {
    throw new Error(`Failed to reject carrier: ${error.message}`);
  }

  revalidatePath('/admin/carriers');
  return { success: true };
}

export async function mergeCarrierAction(
  pendingCarrierId: string,
  targetCarrierId: string,
) {
  const supabase = getSupabaseServerClient();

  const { error } = await supabase.rpc('merge_pending_carrier', {
    pending_carrier_id: pendingCarrierId,
    target_carrier_id: targetCarrierId,
  });

  if (error) {
    throw new Error(`Failed to merge carrier: ${error.message}`);
  }

  revalidatePath('/admin/carriers');
  return { success: true };
}

export const getActiveCarriersForMerge = cache(
  async (): Promise<ActiveCarrierOption[]> => {
    const supabase = getSupabaseServerClient();

    const { data, error } = await supabase
      .from('carriers')
      .select('id, carrier_code, carrier_name')
      .eq('status', 'active')
      .order('carrier_name');

    if (error) {
      throw new Error(`Failed to fetch active carriers: ${error.message}`);
    }

    return data || [];
  },
);
