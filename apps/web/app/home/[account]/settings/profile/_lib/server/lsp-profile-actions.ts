'use server';

import { z } from 'zod';
import { enhanceAction } from '@kit/next/actions';
import { getLogger } from '@kit/shared/logger';
import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { revalidatePath } from 'next/cache';

// Schema for company information
const CompanyInfoSchema = z.object({
  accountId: z.string().uuid(),
  legal_name: z.string().min(1, 'Legal name is required'),
  trading_name: z.string().optional(),
  tax_id: z.string().min(1, 'Tax ID is required'),
  date_established: z.string().optional(),
  website_url: z.string().url().optional().or(z.literal('')),
  company_size: z.enum(['small', 'medium', 'large', 'enterprise']).optional(),
  company_description: z.string().optional(),
  address_line_1: z.string().optional(),
  address_line_2: z.string().optional(),
  city: z.string().optional(),
  state_province: z.string().optional(),
  postal_code: z.string().optional(),
  country: z.string().optional(),
  primary_contact_name: z.string().optional(),
  primary_contact_email: z.string().email().optional().or(z.literal('')),
  primary_contact_phone: z.string().optional(),
});

// Schema for services and coverage
const ServicesCoverageSchema = z.object({
  accountId: z.string().uuid(),
  freight_modes: z.array(z.string()),
  service_types: z.array(z.string()),
  special_capabilities: z.array(z.string()),
  regions_covered: z.array(z.object({
    name: z.string(),
    countries: z.array(z.string()),
  })),
  primary_ports: z.array(z.string()),
});

// Schema for certifications
const CertificationsSchema = z.object({
  certifications: z.array(z.object({
    type: z.string(),
    number: z.string(),
    expiry_date: z.string().optional(),
    issuer: z.string().optional(),
  })),
  insurance_coverage: z.object({
    type: z.string().optional(),
    amount: z.number().optional(),
    currency: z.string().optional(),
    expiry: z.string().optional(),
  }).optional(),
});

// Schema for banking details
const BankingDetailsSchema = z.object({
  payment_terms: z.string(),
  preferred_currency: z.string(),
  banking_details: z.object({
    bank_name: z.string().optional(),
    account_number: z.string().optional(),
    routing_number: z.string().optional(),
    swift_code: z.string().optional(),
    iban: z.string().optional(),
  }).optional(),
});

/**
 * Fetch LSP profile data
 */
export async function fetchLSPProfile(accountId: string) {
  const client = getSupabaseServerClient();
  
  const { data, error } = await client
    .from('lsp_profiles')
    .select('*')
    .eq('account_id', accountId)
    .single();

  if (error) {
    console.error('Error fetching LSP profile:', error);
    return null;
  }

  return data;
}

/**
 * Update company information
 */
export const updateCompanyInfoAction = enhanceAction(
  async function (data, user) {
    const client = getSupabaseServerClient();
    
    // Use the accountId passed from the client
    const { accountId, ...updateData } = data;

    const { error } = await client
      .from('lsp_profiles')
      .update({
        ...updateData,
        last_modified: new Date().toISOString(),
        updated_by: user.id,
      })
      .eq('account_id', accountId);

    if (error) {
      console.error('Error updating company info:', error);
      throw new Error('Failed to update company information');
    }

    revalidatePath(`/home/[account]/settings/profile`);
    
    return { success: true };
  },
  {
    auth: true,
    schema: CompanyInfoSchema,
  }
);

/**
 * Update services and coverage
 */
export const updateServicesCoverageAction = enhanceAction(
  async function (data, user) {
    const client = getSupabaseServerClient();
    
    // Use the accountId passed from the client
    const { accountId, ...updateData } = data;

    const { error } = await client
      .from('lsp_profiles')
      .update({
        freight_modes: updateData.freight_modes,
        service_types: updateData.service_types,
        special_capabilities: updateData.special_capabilities,
        regions_covered: updateData.regions_covered,
        primary_ports: updateData.primary_ports,
        last_modified: new Date().toISOString(),
        updated_by: user.id,
      })
      .eq('account_id', accountId);

    if (error) {
      console.error('Error updating services:', error);
      throw new Error('Failed to update services and coverage');
    }

    revalidatePath(`/home/[account]/settings/profile`);
    
    return { success: true };
  },
  {
    auth: true,
    schema: ServicesCoverageSchema,
  }
);

/**
 * Update certifications
 */
export const updateCertificationsAction = enhanceAction(
  async function (data, user) {
    const client = getSupabaseServerClient();
    
    const { data: membership } = await client
      .from('accounts_memberships')
      .select('account_id')
      .eq('user_id', user.id)
      .single();

    if (!membership) {
      throw new Error('Account not found');
    }

    const { error } = await client
      .from('lsp_profiles')
      .update({
        certifications: data.certifications,
        insurance_coverage: data.insurance_coverage,
        last_modified: new Date().toISOString(),
        updated_by: user.id,
      })
      .eq('account_id', membership.account_id);

    if (error) {
      console.error('Error updating certifications:', error);
      throw new Error('Failed to update certifications');
    }

    revalidatePath(`/home/[account]/settings/profile`);
    
    return { success: true };
  },
  {
    auth: true,
    schema: CertificationsSchema,
  }
);

/**
 * Remove company logo
 */
export const removeCompanyLogoAction = enhanceAction(
  async function (input: { accountId: string }, user) {
    const logger = await getLogger();
    const client = getSupabaseServerClient();
    const accountId = input.accountId;

    const ctx = {
      userId: user.id,
      accountId,
    };

    logger.info(ctx, 'Removing company logo');

    if (!accountId) {
      return { success: false, error: 'Missing account ID' };
    }

    // Check if user has permission to manage settings
    const { data: hasPermission } = await client.rpc('has_permission', {
      user_id: user.id,
      account_id: accountId,
      permission_name: 'settings.manage',
    });

    if (!hasPermission) {
      logger.warn(ctx, 'User does not have permission to remove logo');
      return {
        success: false,
        error: 'You do not have permission to remove logo for this account',
      };
    }

    try {
      // Get current logo URL from accounts table to delete from storage
      const { data: account } = await client
        .from('accounts')
        .select('picture_url')
        .eq('id', accountId)
        .single();

      // Delete from storage if exists
      if (account?.picture_url) {
        // Extract filename from URL (account_id.extension)
        const urlParts = account.picture_url.split('/');
        const fileNameWithParams = urlParts[urlParts.length - 1];
        const fileName = fileNameWithParams?.split('?')[0]; // Remove query params
        
        if (fileName && fileName.includes(accountId)) {
          await client.storage.from('account_image').remove([fileName]);
        }
      }

      // Clear picture_url in accounts table (LSP doesn't have logo_url in profile)
      const { error: accountError } = await client
        .from('accounts')
        .update({
          picture_url: null,
          updated_at: new Date().toISOString()
        })
        .eq('id', accountId);

      if (accountError) {
        logger.error({ ...ctx, error: accountError }, 'Failed to clear logo URL in accounts');
        return { success: false, error: 'Failed to update account' };
      }

      logger.info(ctx, 'Company logo removed successfully');

      // Revalidate paths to update the UI immediately
      revalidatePath(`/home/[account]/settings/profile`);
      revalidatePath(`/home/[account]`);

      return { success: true };
    } catch (error) {
      logger.error({ ...ctx, error }, 'Logo removal error');
      return { success: false, error: 'Failed to remove logo' };
    }
  },
  {
    auth: true,
  },
);

/**
 * Upload company logo
 */
export const uploadCompanyLogoAction = enhanceAction(
  async function (formData: FormData, user) {
    const logger = await getLogger();
    const client = getSupabaseServerClient();
    
    const file = formData.get('logo') as File;
    const accountId = formData.get('accountId') as string;

    const ctx = {
      userId: user.id,
      accountId,
    };

    logger.info(ctx, 'Uploading company logo');

    if (!file || !accountId) {
      return { success: false, error: 'Missing file or account ID' };
    }

    // Check if user has permission to manage settings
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

    try {
      // The storage bucket expects the filename to be the account UUID with an extension
      // This matches the RLS policy that uses kit.get_storage_filename_as_uuid
      const fileExt = file.name.split('.').pop();
      const fileName = `${accountId}.${fileExt}`;

      // Upload to Supabase Storage
      const { data: uploadData, error: uploadError } = await client.storage
        .from('account_image')
        .upload(fileName, file, {
          upsert: true,
          contentType: file.type,
        });

      if (uploadError) {
        logger.error({ ...ctx, error: uploadError }, 'Upload error');
        return { success: false, error: 'Failed to upload file' };
      }

      // Get the public URL with cache busting timestamp
      const { data: { publicUrl } } = client.storage
        .from('account_image')
        .getPublicUrl(fileName);
      
      // Add timestamp to URL to prevent caching issues
      const urlWithTimestamp = `${publicUrl}?t=${Date.now()}`;

      // Update the account with the logo URL
      const { error: updateError } = await client
        .from('accounts')
        .update({ 
          picture_url: urlWithTimestamp,
          updated_at: new Date().toISOString()
        })
        .eq('id', accountId);

      if (updateError) {
        logger.error({ ...ctx, error: updateError }, 'Update error');
        return { success: false, error: 'Failed to update account' };
      }

      logger.info(ctx, 'Company logo uploaded successfully');

      // Note: LSP profiles don't have a logo_url field - logo is only stored in accounts.picture_url

      revalidatePath(`/home/[account]/settings/profile`);
      revalidatePath(`/home/[account]`);

      return { success: true, url: urlWithTimestamp };
    } catch (error) {
      logger.error({ ...ctx, error }, 'Logo upload error');
      return { success: false, error: 'Failed to upload logo' };
    }
  },
  {
    auth: true,
  },
);

/**
 * Update banking details
 */
export const updateBankingDetailsAction = enhanceAction(
  async function (data, user) {
    const client = getSupabaseServerClient();
    
    const { data: membership } = await client
      .from('accounts_memberships')
      .select('account_id')
      .eq('user_id', user.id)
      .single();

    if (!membership) {
      throw new Error('Account not found');
    }

    // Update payment terms and currency (non-sensitive fields)
    const { error } = await client
      .from('lsp_profiles')
      .update({
        payment_terms: data.payment_terms,
        preferred_currency: data.preferred_currency,
        last_modified: new Date().toISOString(),
        updated_by: user.id,
      })
      .eq('account_id', membership.account_id);

    if (error) {
      console.error('Error updating profile details:', error);
      throw new Error('Failed to update profile details');
    }

    // Update banking details with encryption via RPC
    if (data.banking_details && Object.keys(data.banking_details).length > 0) {
      const { error: bankingError } = await client.rpc('update_lsp_banking_details', {
        p_account_id: membership.account_id,
        p_banking_details: data.banking_details,
      });

      if (bankingError) {
        console.error('Error updating banking details:', bankingError);
        throw new Error('Failed to update banking details');
      }
    }

    revalidatePath(`/home/[account]/settings/profile`);
    
    return { success: true };
  },
  {
    auth: true,
    schema: BankingDetailsSchema,
  }
);