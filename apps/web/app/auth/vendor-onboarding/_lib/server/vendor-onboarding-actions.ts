'use server';

import { enhanceAction } from '@kit/next/actions';
import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { z } from 'zod';
import type { Database } from '~/lib/database.types';

// Tax identifier type from database enum
type TaxIdentifierType = Database['public']['Enums']['tax_identifier_type'];

const CompleteVendorOnboardingSchema = z.object({
  invitationToken: z.string(),
  onboardingData: z.object({
    companyRegistrationNumber: z.string(),
    taxIdType: z.string().optional(),
    taxId: z.string(),
    countryCode: z.string().optional(),
    primaryContactName: z.string(),
    primaryContactPhone: z.string(),
    billingAddress: z.string(),
    operationalCapabilities: z.string(),
    certifications: z.string().optional(),
    insuranceDetails: z.string().optional(),
  }),
});

export const completeVendorOnboardingAction = enhanceAction(
  async (data, user) => {
    const client = getSupabaseServerClient();

    // Get vendor invitation
    const { data: vendorInvitation, error: invitationError } = await client
      .from('vendor_invitations')
      .select('*')
      .eq('invitation_token', data.invitationToken)
      .eq('vendor_email', user.email!)
      .single();

    if (invitationError || !vendorInvitation) {
      return { error: 'Invalid invitation' };
    }

    // Get user's personal account
    const { data: personalAccount, error: accountError } = await client
      .from('accounts')
      .select('id')
      .eq('primary_owner_user_id', user.id)
      .eq('is_personal_account', true)
      .single();

    if (accountError || !personalAccount) {
      return { error: 'Personal account not found' };
    }

    // Update vendor data in vendor_relationships
    const { error: updateError } = await client
      .from('vendor_relationships')
      .update({
        // Dedicated columns for tax ID matching
        vendor_tax_id: data.onboardingData.taxId || null,
        vendor_tax_id_type: (data.onboardingData.taxIdType as TaxIdentifierType) || null,
        vendor_country_code: data.onboardingData.countryCode || null,
        vendor_data: {
          ...(vendorInvitation as any).vendor_data,
          onboarding_completed: true,
          onboarding_data: data.onboardingData,
          onboarding_completed_at: new Date().toISOString(),
          // Also keep in JSONB for reference
          tax_id: data.onboardingData.taxId,
          tax_id_type: data.onboardingData.taxIdType,
        },
      })
      .eq('shipper_account_id', vendorInvitation.shipper_account_id)
      .eq('vendor_account_id', personalAccount.id);

    if (updateError) {
      console.error('Error updating vendor relationship:', updateError);
      return { error: 'Failed to complete onboarding' };
    }

    return { success: true };
  },
  {
    auth: true,
    schema: CompleteVendorOnboardingSchema,
  },
);