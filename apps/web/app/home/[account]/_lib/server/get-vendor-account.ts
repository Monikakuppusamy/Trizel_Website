import 'server-only';

import { getSupabaseServerClient } from '@kit/supabase/server-client';

/**
 * Get the vendor account ID for a user who has vendor role in a shipper account
 */
export async function getVendorAccountId(userId: string, shipperAccountId: string): Promise<string | null> {
  const client = getSupabaseServerClient();
  
  try {
    // First check if user has vendor role in this account
    const { data: membership, error: membershipError } = await client
      .from('accounts_memberships')
      .select('account_role')
      .eq('user_id', userId)
      .eq('account_id', shipperAccountId)
      .single();

    if (!membershipError && membership?.account_role === 'vendor') {
      console.log('User has vendor role, looking for vendor relationship');
      
      // Get all vendor relationships for this shipper
      const { data: vendorRelationships, error: vrError } = await client
        .from('vendor_relationships')
        .select('vendor_account_id')
        .eq('shipper_account_id', shipperAccountId)
        .eq('vendor_status', 'active');
        
      if (!vrError && vendorRelationships && vendorRelationships.length > 0) {
        // Check each vendor account to see if user is a member
        for (const vr of vendorRelationships) {
          const { data: vendorMembership } = await client
            .from('accounts_memberships')
            .select('user_id')
            .eq('user_id', userId)
            .eq('account_id', vr.vendor_account_id)
            .single();
            
          if (vendorMembership) {
            console.log('Found vendor account ID through membership:', vr.vendor_account_id);
            return vr.vendor_account_id;
          }
        }
      }
    }

    // Fallback: check personal account
    const { data: personalAccount } = await client
      .from('accounts')
      .select('id')
      .eq('primary_owner_user_id', userId)
      .eq('is_personal_account', true)
      .single();

    if (personalAccount) {
      // Check if this personal account has a vendor relationship with the shipper
      const { data: vendorRelationship } = await client
        .from('vendor_relationships')
        .select('vendor_account_id')
        .eq('vendor_account_id', personalAccount.id)
        .eq('shipper_account_id', shipperAccountId)
        .eq('vendor_status', 'active')
        .single();
        
      if (vendorRelationship) {
        console.log('Found vendor account ID (personal):', personalAccount.id);
        return personalAccount.id;
      }
    }

    console.log('No vendor account found for user:', userId);
    return null;
  } catch (error) {
    console.error('Error getting vendor account:', error);
    return null;
  }
}