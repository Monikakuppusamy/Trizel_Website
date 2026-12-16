'use server';

import { z } from 'zod';
import { enhanceAction } from '@kit/next/actions';
import { getSupabaseServerClient } from '@kit/supabase/server-client';

const MergeVendorToLSPSchema = z.object({
  vendorAccountId: z.string().uuid(),
  lspAccountId: z.string().uuid(),
});

/**
 * Merge vendor rate cards to LSP account
 */
export const mergeVendorToLSPAction = enhanceAction(
  async function (data, user) {
    const client = getSupabaseServerClient();
    
    try {
      // Call the database function to merge
      const { data: result, error } = await client.rpc('merge_vendor_rate_cards_to_lsp', {
        p_vendor_account_id: data.vendorAccountId,
        p_lsp_account_id: data.lspAccountId,
      });
      
      if (error) {
        console.error('Merge error:', error);
        return {
          success: false,
          error: error.message,
        };
      }
      
      return {
        success: true,
        mergedRateCards: (result as any)?.merged_rate_cards,
        vendorRelationships: (result as any)?.vendor_relationships,
      };
    } catch (error: any) {
      console.error('Merge error:', error);
      return {
        success: false,
        error: error.message || 'Failed to merge accounts',
      };
    }
  },
  {
    auth: true,
    schema: MergeVendorToLSPSchema,
  }
);

/**
 * Check if current user has vendor relationships
 */
export const checkVendorRelationshipsAction = enhanceAction(
  async function (data, user) {
    const client = getSupabaseServerClient();
    
    try {
      // Get all user's accounts
      const { data: accounts } = await client
        .from('accounts')
        .select('id, name, account_type')
        .eq('primary_owner_user_id', user.id);
        
      if (!accounts || accounts.length === 0) {
        return {
          hasVendorAccount: false,
          hasLSPAccount: false,
        };
      }
      
      // Check for vendor relationships in any account
      let vendorAccount = null;
      let vendorData = null;
      
      for (const account of accounts) {
        const { data: relationshipData } = await client.rpc('check_vendor_relationships', {
          p_account_id: account.id,
        });
        
        if ((relationshipData as any)?.is_vendor) {
          vendorAccount = account;
          vendorData = relationshipData;
          break;
        }
      }
      
      // Check for LSP account
      const lspAccount = accounts.find(a => a.account_type === 'lsp');
      
      return {
        hasVendorAccount: !!vendorAccount,
        hasLSPAccount: !!lspAccount,
        vendorAccount,
        lspAccount,
        vendorData,
      };
    } catch (error: any) {
      console.error('Check vendor relationships error:', error);
      return {
        hasVendorAccount: false,
        hasLSPAccount: false,
        error: error.message,
      };
    }
  },
  {
    auth: true,
    schema: z.object({}),
  }
);