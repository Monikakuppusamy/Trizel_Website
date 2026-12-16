'use server';

import { redirect } from 'next/navigation';
import { z } from 'zod';
import { enhanceAction } from '@kit/next/actions';
import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { getSupabaseServerAdminClient } from '@kit/supabase/server-admin-client';
import type { Database } from '~/lib/database.types';

// Tax identifier type from database enum
type TaxIdentifierType = Database['public']['Enums']['tax_identifier_type'];

// Schema for vendor onboarding submission
const CompleteVendorOnboardingSchema = z.object({
  invitation_token: z.string().uuid(),

  // Company Information
  company_name: z.string().min(2),
  company_registration_number: z.string().optional(),
  tax_id_type: z.string().optional(),
  tax_id: z.string().optional(),

  // Contact Information
  primary_contact_name: z.string().min(2),
  primary_contact_email: z.string().email(),
  primary_contact_phone: z.string().min(10),
  website: z.string().url().optional().or(z.literal('')),

  // Business Address
  address_line1: z.string().min(5),
  address_line2: z.string().optional(),
  city: z.string().min(2),
  state_province: z.string().min(2),
  postal_code: z.string().min(3),
  country: z.string().min(2),

  // Services Offered
  service_types: z.array(z.string()).min(1),
  coverage_regions: z.array(z.string()).min(1),

  // Additional Information
  company_description: z.string().optional(),
  certifications: z.string().optional(),
});

// Helper to get ISO country code from country name
function getCountryIsoCode(countryName: string): string {
  const countryMapping: Record<string, string> = {
    'Australia': 'AU',
    'New Zealand': 'NZ',
    'United States': 'US',
    'USA': 'US',
    'United Kingdom': 'GB',
    'UK': 'GB',
    'India': 'IN',
    'Singapore': 'SG',
    'Germany': 'DE',
    'France': 'FR',
    'Netherlands': 'NL',
    'Italy': 'IT',
    'Spain': 'ES',
    'China': 'CN',
    'Japan': 'JP',
    'South Korea': 'KR',
    'Malaysia': 'MY',
    'Indonesia': 'ID',
    'Philippines': 'PH',
    'Thailand': 'TH',
    'Vietnam': 'VN',
  };

  // Try exact match first
  if (countryMapping[countryName]) {
    return countryMapping[countryName];
  }

  // Try case-insensitive match
  const lowerName = countryName.toLowerCase();
  for (const [key, code] of Object.entries(countryMapping)) {
    if (key.toLowerCase() === lowerName) {
      return code;
    }
  }

  return '';
}

export const completeVendorOnboardingAction = enhanceAction(
  async (data) => {
    const client = getSupabaseServerClient();
    const adminClient = getSupabaseServerAdminClient();
    
    try {
      // 1. Verify the invitation is valid
      const { data: invitation, error: invitationError } = await adminClient
        .from('vendor_invitations')
        .select('*, shipper_account:shipper_account_id(*)')
        .eq('invitation_token', data.invitation_token)
        .eq('status', 'pending')
        .gte('expires_at', new Date().toISOString())
        .single();

      if (invitationError || !invitation) {
        throw new Error('Invalid or expired invitation');
      }

      // 2. Get current user
      const { data: { user }, error: userError } = await client.auth.getUser();
      if (userError || !user) {
        throw new Error('Authentication required');
      }

      // 3. Get user's personal account (LSP type)
      const { data: userAccount, error: accountError } = await client
        .from('accounts')
        .select('*')
        .eq('id', user.id)
        .eq('is_personal_account', true)
        .single();

      if (accountError || !userAccount) {
        throw new Error('User account not found');
      }

      // Verify the account is LSP type
      if (userAccount.account_type !== 'lsp') {
        throw new Error('Only LSP accounts can accept vendor invitations');
      }

      // 4. Update user's account with company information
      const { error: updateError } = await client
        .from('accounts')
        .update({
          name: data.company_name,
          public_data: {
            ...(userAccount.public_data as Record<string, any>),
            company_info: {
              registration_number: data.company_registration_number,
              tax_id: data.tax_id,
              description: data.company_description,
              certifications: data.certifications,
              website: data.website,
            },
            contact_info: {
              primary_contact_name: data.primary_contact_name,
              primary_contact_email: data.primary_contact_email,
              primary_contact_phone: data.primary_contact_phone,
            },
            address: {
              line1: data.address_line1,
              line2: data.address_line2,
              city: data.city,
              state_province: data.state_province,
              postal_code: data.postal_code,
              country: data.country,
            },
            services: {
              service_types: data.service_types,
              coverage_regions: data.coverage_regions,
            },
          },
        })
        .eq('id', userAccount.id);

      if (updateError) {
        throw new Error('Failed to update account information');
      }

      // 5. Create vendor relationship
      const vendorCode = generateVendorCode(data.company_name);
      const countryIsoCode = getCountryIsoCode(data.country);

      const { error: relationshipError } = await adminClient
        .from('vendor_relationships')
        .insert({
          shipper_account_id: invitation.shipper_account_id,
          vendor_account_id: userAccount.id,
          vendor_name: data.company_name,
          vendor_code: vendorCode,
          vendor_status: 'active',
          // Dedicated columns for tax ID matching
          vendor_tax_id: data.tax_id || null,
          vendor_tax_id_type: (data.tax_id_type as TaxIdentifierType) || null,
          vendor_country_code: countryIsoCode || null,
          vendor_data: {
            onboarded_at: new Date().toISOString(),
            onboarding_data: data,
            // Also keep in JSONB for reference
            tax_id: data.tax_id,
            tax_id_type: data.tax_id_type,
          },
        });

      if (relationshipError) {
        console.error('Relationship error:', relationshipError);
        throw new Error('Failed to create vendor relationship');
      }

      // 6. Mark invitation as accepted
      const { error: acceptError } = await adminClient
        .from('vendor_invitations')
        .update({
          status: 'accepted',
          responded_at: new Date().toISOString(),
          vendor_account_id: userAccount.id,
        })
        .eq('id', invitation.id);

      if (acceptError) {
        throw new Error('Failed to accept invitation');
      }

      // 7. Create notification for shipper
      await (adminClient
        .from('notifications') as any)
        .insert({
          account_id: invitation.shipper_account_id,
          title: 'Vendor Registration Completed',
          body: `${data.company_name} has completed their vendor registration and is now active.`,
          type: 'vendor_onboarded',
          link_url: `/home/${(invitation as any).shipper_account.slug}/vendors`,
        });

      return {
        success: true,
        redirect: '/home',
      };
    } catch (error) {
      console.error('Vendor onboarding error:', error);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to complete registration',
      };
    }
  },
  {
    auth: true,
    schema: CompleteVendorOnboardingSchema,
  }
);

// Generate a unique vendor code
function generateVendorCode(companyName: string): string {
  const prefix = companyName
    .split(' ')
    .map(word => word[0])
    .join('')
    .toUpperCase()
    .slice(0, 3);
  
  const randomNum = Math.floor(Math.random() * 10000).toString().padStart(4, '0');
  return `${prefix}-${randomNum}`;
}