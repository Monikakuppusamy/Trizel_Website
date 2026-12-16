'use server';

import { redirect } from 'next/navigation';
import { z } from 'zod';

import { enhanceAction } from '@kit/next/actions';
import { getLogger } from '@kit/shared/logger';
import { getSupabaseServerClient } from '@kit/supabase/server-client';

// Schema for creating LSP account
const CreateLSPAccountSchema = z.object({
  name: z.string().min(2).max(255),
  pricing_tier_id: z.string().uuid().optional(),
});

/**
 * Create an LSP account for a vendor user
 * Uses the create_lsp_account function that doesn't require team account permissions
 */
export const createLSPAccountAction = enhanceAction(
  async function (params, user) {
    const logger = await getLogger();
    const client = getSupabaseServerClient();

    const ctx = {
      name: 'lsp-accounts.create',
      userId: user.id,
      accountName: params.name,
    };

    logger.info(ctx, 'Creating LSP account for vendor user...');

    try {
      // Use our new create_lsp_account function
      const { data, error } = await client.rpc('create_lsp_account', {
        account_name: params.name,
        account_email: '',
      });

      if (error) {
        logger.error({ ...ctx, error }, 'Failed to create LSP account');
        
        // Check for specific error messages
        if (error.message.includes('already has an LSP account')) {
          return {
            error: true,
            message: 'You already have an LSP account',
          };
        }
        
        return {
          error: true,
          message: error.message || 'Failed to create LSP account',
        };
      }

      if (!data || !data.slug) {
        logger.error(ctx, 'No data returned from create_lsp_account');
        return {
          error: true,
          message: 'Failed to create LSP account',
        };
      }

      logger.info({ ...ctx, accountId: data.id }, 'LSP account created successfully');

      // Note: Subscription request is now created during the pricing step in onboarding wizard

      // Create LSP application for admin review
      // Get user email from auth.users
      const { data: userData } = await client.auth.getUser();
      const userEmail = userData?.user?.email || '';
      
      const { error: applicationError } = await client
        .from('lsp_account_applications')
        .insert({
          applicant_user_id: user.id,
          company_name: params.name,
          company_email: userEmail,
          status: 'submitted',
          submitted_at: new Date().toISOString(),
          created_lsp_account_id: data.id,
        });

      if (applicationError) {
        logger.error(
          { ...ctx, error: applicationError },
          'Failed to create LSP application',
        );
        // Don't fail the account creation, but log the error
      } else {
        logger.info(
          { ...ctx },
          'Created LSP application for admin review',
        );
      }

      // The LSP profile is created automatically by the database trigger
      // kit.create_lsp_profile_on_account_creation() when an LSP account is created

      // Check if user has vendor rate cards that can be merged
      const { data: vendorAccount } = await client
        .from('accounts')
        .select('id')
        .eq('primary_owner_user_id', user.id)
        .eq('is_personal_account', true)
        .single();

      if (vendorAccount) {
        const { data: vendorRelationships } = await client
          .from('vendor_relationships')
          .select('id')
          .eq('vendor_account_id', vendorAccount.id);

        if (vendorRelationships && vendorRelationships.length > 0) {
          logger.info(
            { ...ctx, vendorAccountId: vendorAccount.id, lspAccountId: data.id },
            'User has vendor relationships that can be merged to LSP account',
          );
          
          // Copy vendor relationships to customer relationships
          const { error: copyError } = await client.rpc('copy_vendor_to_customer_relationships', {
            p_personal_account_id: vendorAccount.id,
            p_lsp_account_id: data.id,
          });
          
          if (copyError) {
            logger.error(
              { ...ctx, error: copyError },
              'Failed to copy vendor relationships to customer relationships',
            );
            // Don't fail the account creation, just log the error
          } else {
            logger.info(
              { ...ctx, count: vendorRelationships.length },
              'Successfully copied vendor relationships to customer relationships',
            );
          }
        }
      }

      // Redirect to LSP onboarding
      const onboardingPath = `/onboarding/lsp?account=${data.slug}`;
      redirect(onboardingPath);
    } catch (error: any) {
      // Don't catch NEXT_REDIRECT errors - these are expected for redirects
      if (error?.message === 'NEXT_REDIRECT' || error?.digest?.includes('NEXT_REDIRECT')) {
        throw error; // Re-throw to let Next.js handle the redirect
      }
      
      logger.error({ ...ctx, error }, 'Unexpected error creating LSP account');
      
      return {
        error: true,
        message: 'An unexpected error occurred',
      };
    }
  },
  {
    auth: true,
    schema: CreateLSPAccountSchema,
  },
);