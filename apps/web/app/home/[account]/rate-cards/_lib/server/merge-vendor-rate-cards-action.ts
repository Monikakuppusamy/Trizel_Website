'use server';

import { z } from 'zod';

import { enhanceAction } from '@kit/next/actions';
import { getLogger } from '@kit/shared/logger';
import { getSupabaseServerClient } from '@kit/supabase/server-client';

const MergeRateCardsSchema = z.object({
  vendorAccountId: z.string().uuid(),
  lspAccountId: z.string().uuid(),
});

export const mergeVendorRateCardsAction = enhanceAction(
  async function (params, user) {
    const logger = await getLogger();
    const client = getSupabaseServerClient();

    const ctx = {
      name: 'rate-cards.merge-vendor-to-lsp',
      userId: user.id,
      vendorAccountId: params.vendorAccountId,
      lspAccountId: params.lspAccountId,
    };

    logger.info(ctx, 'Merging vendor rate cards to LSP account...');

    try {
      // Verify user owns both accounts
      const { data: vendorAccount } = await client
        .from('accounts')
        .select('id')
        .eq('id', params.vendorAccountId)
        .eq('primary_owner_user_id', user.id)
        .single();

      if (!vendorAccount) {
        return {
          error: true,
          message: 'You do not have access to this vendor account',
        };
      }

      const { data: lspAccount } = await client
        .from('accounts')
        .select('id')
        .eq('id', params.lspAccountId)
        .eq('primary_owner_user_id', user.id)
        .eq('account_type', 'lsp')
        .single();

      if (!lspAccount) {
        return {
          error: true,
          message: 'You do not have access to this LSP account',
        };
      }

      // Call the merge function
      const { data, error } = await client.rpc('merge_vendor_rate_cards_to_lsp', {
        p_vendor_account_id: params.vendorAccountId,
        p_lsp_account_id: params.lspAccountId,
      });

      if (error) {
        logger.error({ ...ctx, error }, 'Failed to merge rate cards');
        return {
          error: true,
          message: error.message || 'Failed to merge rate cards',
        };
      }

      // The function returns a jsonb object with success status and merged count
      const result = data as { success: boolean; merged_rate_cards: number; vendor_relationships: any[] };
      const mergedCount = result?.merged_rate_cards || 0;

      logger.info(
        { ...ctx, mergedCount, vendorRelationships: result?.vendor_relationships },
        `Successfully merged ${mergedCount} rate cards`,
      );

      return {
        error: false,
        mergedCount,
      };
    } catch (error) {
      logger.error({ ...ctx, error }, 'Unexpected error merging rate cards');
      return {
        error: true,
        message: 'An unexpected error occurred',
      };
    }
  },
  {
    auth: true,
    schema: MergeRateCardsSchema,
  },
);