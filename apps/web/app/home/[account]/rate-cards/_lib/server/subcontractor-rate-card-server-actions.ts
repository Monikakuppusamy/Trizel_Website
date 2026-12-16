'use server';

import { enhanceAction } from '@kit/next/actions';
import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { z } from 'zod';

const SubmitRateCardSchema = z.object({
  rateCardId: z.string().uuid(),
  subcontractorAccountId: z.string().uuid(),
});

export const submitRateCardForApproval = enhanceAction(
  async (data) => {
    const client = getSupabaseServerClient();
    
    // Update rate card status
    const { error } = await client
      .from('rate_cards')
      .update({
        approval_status: 'pending_approval',
        submitted_at: new Date().toISOString(),
      })
      .eq('id', data.rateCardId)
      .eq('account_id', data.subcontractorAccountId);

    if (error) {
      throw new Error(`Failed to submit rate card: ${error.message}`);
    }

    return { success: true };
  },
  {
    schema: SubmitRateCardSchema,
  }
);

const DeleteRateCardSchema = z.object({
  rateCardId: z.string().uuid(),
  subcontractorAccountId: z.string().uuid(),
});

export const deleteSubcontractorRateCard = enhanceAction(
  async (data) => {
    const client = getSupabaseServerClient();
    
    // Delete rate card
    const { error } = await client
      .from('rate_cards')
      .delete()
      .eq('id', data.rateCardId)
      .eq('account_id', data.subcontractorAccountId);

    if (error) {
      throw new Error(`Failed to delete rate card: ${error.message}`);
    }

    return { success: true };
  },
  {
    schema: DeleteRateCardSchema,
  }
);