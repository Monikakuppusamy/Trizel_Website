'use server';

import { z } from 'zod';
import { revalidatePath } from 'next/cache';

import { enhanceAction } from '@kit/next/actions';
import { getSupabaseServerAdminClient } from '@kit/supabase/server-admin-client';
import { assertAccountAccess } from '~/lib/server/assert-access';

// Schema for saving profile progress
const SaveProfileProgressSchema = z.object({
  accountId: z.string().uuid(),
  data: z.record(z.any()),
  nextStep: z.string(),
});

/**
 * Save LSP profile progress during onboarding
 */
export const saveLSPProfileProgress = enhanceAction(
  async function (params, user) {
    const adminClient = getSupabaseServerAdminClient();
    
    // Verify user has access to this account (TRZ-314: a role on it, asked of the caller's own session)
    await assertAccountAccess(params.accountId);

    // Separate special fields from other data
    const { 
      banking_details, 
      pricing_tier_id, 
      billing_period, 
      _vendor_data,
      // Only filter out temporary UI fields
      ...otherData 
    } = params.data;
    
    // Update the profile with the new data
    const updateData: Record<string, any> = {
      ...otherData,
      onboarding_step: params.nextStep,
      last_modified: new Date().toISOString(),
      updated_by: user.id,
    };

    // If marking as complete, set the completion timestamp
    if (params.data.profile_complete === true) {
      updateData.onboarding_completed_at = new Date().toISOString();
    }

    // Update profile data
    const { error } = await adminClient
      .from('lsp_profiles')
      .update(updateData)
      .eq('account_id', params.accountId);
      
    if (error) {
      console.error('Error updating LSP profile:', error);
      throw new Error('Failed to save profile progress');
    }
    
    // Handle pricing tier selection
    if (pricing_tier_id) {
      // Convert billing_period ('monthly'/'annually') to plan_interval ('month'/'year')
      // The DB CHECK constraint requires 'month' or 'year'
      const planInterval = billing_period === 'annually' ? 'year' : 'month';

      // Check if subscription request already exists
      const { data: existingRequest } = await adminClient
        .from('subscription_requests')
        .select('id, status')
        .eq('account_id', params.accountId)
        .maybeSingle();

      if (existingRequest) {
        // Update existing request if it's still pending
        if (existingRequest.status === 'pending') {
          const { error: updateError } = await adminClient
            .from('subscription_requests')
            .update({
              pricing_tier_id: pricing_tier_id,
              plan_interval: planInterval,
              updated_at: new Date().toISOString(),
              notes: `Updated pricing tier selection during onboarding`
            })
            .eq('id', existingRequest.id);

          if (updateError) {
            console.error('Error updating subscription request:', updateError);
          }
        }
      } else {
        // Create new subscription request
        const { error: createError } = await adminClient
          .from('subscription_requests')
          .insert({
            account_id: params.accountId,
            pricing_tier_id: pricing_tier_id,
            plan_interval: planInterval,
            status: 'pending',
            requested_by: user.id,
            notes: `LSP account subscription request`
          });

        if (createError) {
          console.error('Error creating subscription request:', createError);
        }
      }
      
      // Also update the LSP application with the selected pricing tier
      const { error: appUpdateError } = await adminClient
        .from('lsp_account_applications')
        .update({
          requested_pricing_tier_id: pricing_tier_id,
          updated_at: new Date().toISOString()
        })
        .eq('applicant_user_id', user.id)
        .eq('status', 'submitted');
        
      if (appUpdateError) {
        console.error('Error updating LSP application:', appUpdateError);
      }
    }
    
    // If banking details are provided, update them separately with encryption
    if (banking_details && Object.keys(banking_details).length > 0) {
      // Only save banking details if they have actual values
      const hasValidBankingData = banking_details.bank_name || 
                                  banking_details.account_number || 
                                  banking_details.account_name;
                                  
      if (hasValidBankingData) {
        const { error: bankingError } = await adminClient.rpc('update_lsp_banking_details', {
          p_account_id: params.accountId,
          p_banking_details: banking_details
        });
        
        if (bankingError) {
          console.error('Error updating banking details:', bankingError);
          // Don't throw error for banking details, just log it
        }
      }
    }

    // Revalidate the onboarding page
    revalidatePath('/onboarding/lsp');
    
    // If profile is complete, revalidate home page too
    if (params.data.profile_complete === true) {
      revalidatePath('/home');
    }

    return { success: true };
  },
  {
    auth: true,
    schema: SaveProfileProgressSchema,
  }
);

// Schema for marking profile as complete
const CompleteProfileSchema = z.object({
  accountId: z.string().uuid(),
});

/**
 * Mark LSP profile as complete
 */
export const completeLSPProfile = enhanceAction(
  async function (params, user) {
    const adminClient = getSupabaseServerAdminClient();
    
    // Verify user has access to this account (TRZ-314: a role on it, asked of the caller's own session)
    await assertAccountAccess(params.accountId);

    // Update the profile as complete
    const { error } = await adminClient
      .from('lsp_profiles')
      .update({
        profile_complete: true,
        onboarding_step: 'complete',
        onboarding_completed_at: new Date().toISOString(),
        last_modified: new Date().toISOString(),
        updated_by: user.id,
      })
      .eq('account_id', params.accountId);

    if (error) {
      console.error('Error completing LSP profile:', error);
      throw new Error('Failed to complete profile');
    }

    // Revalidate pages
    revalidatePath('/onboarding/lsp');
    revalidatePath('/home');

    return { success: true };
  },
  {
    auth: true,
    schema: CompleteProfileSchema,
  }
);