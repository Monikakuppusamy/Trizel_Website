'use server';

import 'server-only';

import { z } from 'zod';

import { enhanceAction } from '@kit/next/actions';
import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { getLogger } from '@kit/shared/logger';

const UpdateCustomerProfileSchema = z.object({
  customerId: z.string().uuid(),
  lspAccountId: z.string().uuid(),
  profileData: z.object({
    company_info: z.object({
      legal_name: z.string().optional(),
      tax_number: z.string().optional(),
      registration_number: z.string().optional(),
      year_established: z.string().optional(),
    }).optional(),
    address: z.object({
      street: z.string().optional(),
      city: z.string().optional(),
      state: z.string().optional(),
      country: z.string().optional(),
      postal_code: z.string().optional(),
    }).optional(),
    business_details: z.object({
      industry: z.string().optional(),
      company_size: z.string().optional(),
      annual_shipping_volume: z.string().optional(),
      primary_commodities: z.array(z.string()).optional(),
    }).optional(),
    shipping_requirements: z.object({
      preferred_transport_modes: z.array(z.string()).optional(),
      typical_routes: z.array(z.string()).optional(),
      special_handling_requirements: z.string().optional(),
      compliance_requirements: z.array(z.string()).optional(),
    }).optional(),
    billing_preferences: z.object({
      payment_terms: z.string().optional(),
      currency: z.string().optional(),
      billing_cycle: z.string().optional(),
      invoice_delivery_method: z.string().optional(),
    }).optional(),
  }),
});

export const updateCustomerProfileAction = enhanceAction(
  async function (data, user) {
    // NO has_permission CHECK HERE, DELIBERATELY. The gate is an explicit MEMBERSHIP check below:
    // accounts_memberships is read on the session client for (user.id, data.lspAccountId), so a
    // caller-supplied account id is validated against the caller's own membership before anything
    // is written. OPEN QUESTION, recorded rather than changed: membership lets ANY member of the
    // LSP account edit a customer profile, where invitations require invites.manage. Whether that
    // is intended is a product decision, not something to tighten in a pattern commit.
    const logger = await getLogger();
    const client = getSupabaseServerClient();

    const ctx = {
      name: 'customers.update-profile',
      userId: user.id,
      customerId: data.customerId,
      lspAccountId: data.lspAccountId,
    };

    logger.info(ctx, 'Updating customer profile');

    try {
      // Verify the user has access to this LSP account
      const { data: membership } = await client
        .from('accounts_memberships')
        .select('account_id')
        .eq('user_id', user.id)
        .eq('account_id', data.lspAccountId)
        .single();

      if (!membership) {
        logger.error(ctx, 'User does not have access to this LSP account');
        throw new Error('Unauthorized');
      }

      // Update the customer relationship with new profile data
      const { error } = await client
        .from('customer_relationships')
        .update({
          customer_data: data.profileData,
          updated_at: new Date().toISOString(),
          updated_by: user.id,
        })
        .eq('id', data.customerId)
        .eq('lsp_account_id', data.lspAccountId);

      if (error) {
        logger.error({ ...ctx, error }, 'Failed to update customer profile');
        throw error;
      }

      logger.info(ctx, 'Customer profile updated successfully');

      return { success: true };
    } catch (error) {
      logger.error({ ...ctx, error }, 'Error updating customer profile');
      throw error;
    }
  },
  {
    auth: true,
    schema: UpdateCustomerProfileSchema,
  },
);

const RequestCustomerProfileSchema = z.object({
  customerId: z.string().uuid(),
  lspAccountId: z.string().uuid(),
  message: z.string().optional(),
});

export const requestCustomerProfileAction = enhanceAction(
  async function (data, user) {
    // NO has_permission CHECK HERE, DELIBERATELY. Same gate and same open question as
    // updateCustomerProfileAction above: an explicit accounts_memberships check on
    // (user.id, data.lspAccountId) validates the caller-supplied account id.
    const logger = await getLogger();
    const client = getSupabaseServerClient();

    const ctx = {
      name: 'customers.request-profile',
      userId: user.id,
      customerId: data.customerId,
      lspAccountId: data.lspAccountId,
    };

    logger.info(ctx, 'Requesting customer profile completion');

    try {
      // Verify the user has access to this LSP account
      const { data: membership } = await client
        .from('accounts_memberships')
        .select('account_id')
        .eq('user_id', user.id)
        .eq('account_id', data.lspAccountId)
        .single();

      if (!membership) {
        logger.error(ctx, 'User does not have access to this LSP account');
        throw new Error('Unauthorized');
      }

      // Get customer details
      const { data: customer } = await client
        .from('customer_relationships')
        .select(`
          *,
          account:customer_account_id (
            id,
            name,
            email
          ),
          lsp:lsp_account_id (
            id,
            name
          )
        `)
        .eq('id', data.customerId)
        .eq('lsp_account_id', data.lspAccountId)
        .single();

      if (!customer) {
        logger.error(ctx, 'Customer not found');
        throw new Error('Customer not found');
      }

      // TODO: Implement email notification to customer
      // This would send an email to the customer with a link to complete their profile
      // For now, we'll just log the request

      logger.info(
        {
          ...ctx,
          customerEmail: (customer as any).account?.email,
          customerName: (customer as any).account?.name,
        },
        'Profile completion request would be sent to customer',
      );

      return { success: true };
    } catch (error) {
      logger.error({ ...ctx, error }, 'Error requesting customer profile');
      throw error;
    }
  },
  {
    auth: true,
    schema: RequestCustomerProfileSchema,
  },
);
