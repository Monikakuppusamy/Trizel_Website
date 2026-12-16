import 'server-only';

import { cache } from 'react';

import { getSupabaseServerClient } from '@kit/supabase/server-client';

import { getAccountMembershipRole } from './get-account-membership-role';

/**
 * Check if the current user is a vendor accessing a shipper account.
 * Cached per-request: this is called redundantly from multiple components
 * (layout, page, nested server components) with the same args.
 */
export const checkIsVendor = cache(async function checkIsVendor(userId: string, shipperAccountId: string): Promise<boolean> {
  const client = getSupabaseServerClient();

  try {
    // First check if user has vendor role in this account (shared membership read)
    if ((await getAccountMembershipRole(userId, shipperAccountId)) === 'vendor') {
      return true;
    }

    // Fallback: check vendor relationships (for backward compatibility)
    const { data: personalAccount, error: accountError } = await client
      .from('accounts')
      .select('id')
      .eq('primary_owner_user_id', userId)
      .eq('is_personal_account', true)
      .single();

    if (accountError || !personalAccount) {
      console.log('No personal account found for user:', userId);
      return false;
    }

    // Check if there's a vendor relationship where the user's personal account
    // is the vendor for this shipper account
    const { data, error } = await client
      .from('vendor_relationships')
      .select('id')
      .eq('vendor_account_id', personalAccount.id)
      .eq('shipper_account_id', shipperAccountId)
      .eq('vendor_status', 'active')
      .maybeSingle();

    if (error) {
      console.log('Error checking vendor relationship:', error.message);
      return false;
    }

    if (data) {
      console.log('Vendor relationship found for user:', userId);
    }
    return !!data;
  } catch (error) {
    console.error('Error checking vendor status:', error);
    return false;
  }
});