'use server';

import { z } from 'zod';
import { revalidatePath } from 'next/cache';

import { enhanceAction } from '@kit/next/actions';
import { getLogger } from '@kit/shared/logger';
import { getSupabaseServerClient } from '@kit/supabase/server-client';

const UpdateShipperProfileSchema = z.object({
  accountId: z.string().uuid(),
  data: z.object({
    legal_name: z.string().optional(),
    trading_name: z.string().optional().nullable(),
    description: z.string().optional().nullable(),
    business_registration_number: z.string().optional().nullable(),
    tax_id: z.string().optional(),
    website_url: z.string().optional().nullable(),
    company_size: z.enum(['small', 'medium', 'large', 'enterprise']).optional().nullable(),
    primary_contact_name: z.string().optional().nullable(),
    primary_contact_email: z.string().optional().nullable(),
    primary_contact_phone: z.string().optional().nullable(),
    billing_email: z.string().optional().nullable(),
    billing_phone: z.string().optional().nullable(),
    address: z.object({
      line1: z.string().optional(),
      line2: z.string().optional(),
      city: z.string().optional(),
      state: z.string().optional(),
      postal_code: z.string().optional(),
      country: z.string().optional(),
    }).optional(),
    billing_address: z.object({
      line1: z.string().optional(),
      line2: z.string().optional(),
      city: z.string().optional(),
      state: z.string().optional(),
      postal_code: z.string().optional(),
      country: z.string().optional(),
    }).optional(),
    // Business fields
    industry_type: z.array(z.string()).optional(),
    primary_commodities: z.array(z.string()).optional(),
    annual_shipping_volume: z.enum([
      'less_than_100', '100_500', '500_1000', '1000_5000', 'more_than_5000'
    ]).optional(),
    annual_spend_usd: z.number().optional(),
    // Shipping preferences
    preferred_shipping_modes: z.array(z.string()).optional(),
    preferred_incoterms: z.array(z.string()).optional(),
    typical_shipment_frequency: z.enum([
      'daily', 'weekly', 'monthly', 'quarterly', 'adhoc'
    ]).optional(),
    preferred_lanes: z.array(z.any()).optional(),
    // Notification preferences
    notification_preferences: z.any().optional(),
  }),
});

export const updateShipperProfileAction = enhanceAction(
  async function (input, user) {
    const logger = await getLogger();
    const client = getSupabaseServerClient();

    const ctx = {
      userId: user.id,
      accountId: input.accountId,
    };

    logger.info(ctx, 'Updating shipper profile');

    try {
      // Check if user has permission to update this account's profile
      const { data: hasPermission } = await client.rpc('has_permission', {
        user_id: user.id,
        account_id: input.accountId,
        permission_name: 'settings.manage',
      });

      if (!hasPermission) {
        logger.warn(ctx, 'User does not have permission to update profile');
        return {
          success: false,
          error: 'You do not have permission to update this profile',
        };
      }

      // Check if profile exists
      const { data: existingProfile } = await client
        .from('shipper_profiles')
        .select('id')
        .eq('account_id', input.accountId)
        .single();

      let result;
      
      if (existingProfile) {
        // Update existing profile
        result = await client
          .from('shipper_profiles')
          .update({
            ...input.data,
            updated_by: user.id,
            updated_at: new Date().toISOString(),
          })
          .eq('account_id', input.accountId)
          .select()
          .single();
      } else {
        // Create new profile
        result = await (client as any)
          .from('shipper_profiles')
          .insert({
            account_id: input.accountId,
            ...input.data,
            created_by: user.id,
            updated_by: user.id,
          })
          .select()
          .single();
      }

      if (result.error) {
        logger.error({ ...ctx, error: result.error }, 'Failed to update profile');
        throw result.error;
      }

      logger.info(ctx, 'Shipper profile updated successfully');

      return {
        success: true,
        data: result.data,
      };
    } catch (error) {
      logger.error({ ...ctx, error }, 'Error updating shipper profile');

      return {
        success: false,
        error: 'Failed to update profile. Please try again.',
      };
    }
  },
  {
    auth: true,
    schema: UpdateShipperProfileSchema,
  },
);

export const fetchShipperProfile = async (accountId: string) => {
  const client = getSupabaseServerClient();
  
  const { data, error } = await client
    .from('shipper_profiles')
    .select('*')
    .eq('account_id', accountId)
    .single();

  if (error) {
    console.error('Error fetching shipper profile:', error);
    return null;
  }

  return data;
};

export const uploadShipperLogoAction = enhanceAction(
  async function (formData: FormData, user) {
    const logger = await getLogger();
    const client = getSupabaseServerClient();

    const accountId = formData.get('accountId') as string;
    const logo = formData.get('logo') as File;

    const ctx = {
      userId: user.id,
      accountId,
    };

    logger.info(ctx, 'Uploading shipper logo');

    try {
      // Check if user has permission to update this account
      const { data: hasPermission } = await client.rpc('has_permission', {
        user_id: user.id,
        account_id: accountId,
        permission_name: 'settings.manage',
      });

      if (!hasPermission) {
        logger.warn(ctx, 'User does not have permission to upload logo');
        return {
          success: false,
          error: 'You do not have permission to upload logo for this account',
        };
      }

      // Upload logo to storage (using account_image bucket)
      const fileExt = logo.name.split('.').pop();
      const fileName = `${accountId}.${fileExt}`;
      
      // Delete existing logo if any
      await client.storage.from('account_image').remove([fileName]);
      
      // Upload new logo
      const { data: uploadData, error: uploadError } = await client.storage
        .from('account_image')
        .upload(fileName, logo, {
          upsert: true,
          contentType: logo.type,
        });

      if (uploadError) {
        logger.error({ ...ctx, error: uploadError }, 'Failed to upload logo to storage');
        throw uploadError;
      }

      // Get public URL with timestamp to prevent caching
      const { data: { publicUrl } } = client.storage
        .from('account_image')
        .getPublicUrl(fileName);
      
      // Add timestamp to force cache refresh
      const urlWithTimestamp = `${publicUrl}?t=${Date.now()}`;

      // Update shipper profile with logo URL
      const { error: updateError } = await client
        .from('shipper_profiles')
        .update({
          logo_url: urlWithTimestamp,
          updated_by: user.id,
          updated_at: new Date().toISOString(),
        })
        .eq('account_id', accountId);

      if (updateError) {
        logger.error({ ...ctx, error: updateError }, 'Failed to update profile with logo URL');
        throw updateError;
      }

      // Also update the accounts table picture_url for consistency
      await client
        .from('accounts')
        .update({
          picture_url: urlWithTimestamp,
        })
        .eq('id', accountId);

      logger.info(ctx, 'Shipper logo uploaded successfully');

      // Revalidate paths to update the UI immediately
      revalidatePath(`/home/[account]/settings/profile`);
      revalidatePath(`/home/[account]`);

      return {
        success: true,
        url: urlWithTimestamp,
      };
    } catch (error) {
      logger.error({ ...ctx, error }, 'Error uploading shipper logo');

      return {
        success: false,
        error: 'Failed to upload logo. Please try again.',
      };
    }
  },
  {
    auth: true,
  },
);

export const removeShipperLogoAction = enhanceAction(
  async function (input: { accountId: string }, user) {
    const logger = await getLogger();
    const client = getSupabaseServerClient();

    const ctx = {
      userId: user.id,
      accountId: input.accountId,
    };

    logger.info(ctx, 'Removing shipper logo');

    try {
      // Check if user has permission to update this account
      const { data: hasPermission } = await client.rpc('has_permission', {
        user_id: user.id,
        account_id: input.accountId,
        permission_name: 'settings.manage',
      });

      if (!hasPermission) {
        logger.warn(ctx, 'User does not have permission to remove logo');
        return {
          success: false,
          error: 'You do not have permission to remove logo for this account',
        };
      }

      // Get current logo to delete from storage
      const { data: profile } = await client
        .from('shipper_profiles')
        .select('logo_url')
        .eq('account_id', input.accountId)
        .single();

      // Delete from storage if exists
      if (profile?.logo_url) {
        // Extract filename from URL (account_id.extension)
        const urlParts = profile.logo_url.split('/');
        const fileNameWithParams = urlParts[urlParts.length - 1];
        const fileName = fileNameWithParams?.split('?')[0]; // Remove query params

        if (fileName && fileName.includes(input.accountId)) {
          await client.storage.from('account_image').remove([fileName]);
        }
      }

      // Clear logo URL in shipper profile
      const { error: profileError } = await client
        .from('shipper_profiles')
        .update({
          logo_url: null,
          updated_by: user.id,
          updated_at: new Date().toISOString(),
        })
        .eq('account_id', input.accountId);

      if (profileError) {
        logger.error({ ...ctx, error: profileError }, 'Failed to clear logo URL in profile');
        throw profileError;
      }

      // Also clear in accounts table for consistency
      const { error: accountError } = await client
        .from('accounts')
        .update({
          picture_url: null,
        })
        .eq('id', input.accountId);

      if (accountError) {
        logger.error({ ...ctx, error: accountError }, 'Failed to clear logo URL in accounts');
        // Don't throw, as the main operation succeeded
      }

      logger.info(ctx, 'Shipper logo removed successfully');

      // Revalidate paths to update the UI immediately
      revalidatePath(`/home/[account]/settings/profile`);
      revalidatePath(`/home/[account]`);

      return {
        success: true,
      };
    } catch (error) {
      logger.error({ ...ctx, error }, 'Error removing shipper logo');

      return {
        success: false,
        error: 'Failed to remove logo. Please try again.',
      };
    }
  },
  {
    auth: true,
  },
);