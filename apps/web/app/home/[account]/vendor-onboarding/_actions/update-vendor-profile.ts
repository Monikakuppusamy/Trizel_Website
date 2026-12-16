'use server';

import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { requireUser } from '@kit/supabase/require-user';
import type { Database } from '~/lib/database.types';

// Tax identifier type from database enum
type TaxIdentifierType = Database['public']['Enums']['tax_identifier_type'];

interface UpdateVendorProfileData {
  companyName: string;
  website?: string;
  contactEmail: string;
  contactPhone: string;
  countryCode?: string; // This is handled in the component
  address: {
    street: string;
    city: string;
    state?: string;
    country: string;
    postalCode: string;
  };
  companyDescription: string;
  services: string[];
  operatingRegions: string[];
  taxIdType?: string;
  taxNumber?: string;
  termsAccepted: boolean;
  onboardingCompleted: boolean;
}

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

export async function updateVendorProfile({
  relationshipId,
  data,
}: {
  relationshipId: string;
  data: UpdateVendorProfileData;
}) {
  try {
    const client = getSupabaseServerClient();
    const userResult = await requireUser(client);
    
    if (userResult.error) {
      return { success: false, error: 'Unauthorized' };
    }
    
    const user = userResult.data;
    
    // Get the vendor's personal account
    const { data: vendorAccount } = await client
      .from('accounts')
      .select('id')
      .eq('primary_owner_user_id', user.id)
      .eq('is_personal_account', true)
      .single();
      
    if (!vendorAccount) {
      return { success: false, error: 'Vendor account not found' };
    }
    
    // Verify the relationship exists and belongs to this vendor
    const { data: relationship } = await client
      .from('vendor_relationships')
      .select('id')
      .eq('id', relationshipId)
      .eq('vendor_account_id', vendorAccount.id)
      .single();
      
    if (!relationship) {
      return { success: false, error: 'Vendor relationship not found' };
    }
    
    // Get country ISO code for vendor_country_code
    const countryIsoCode = getCountryIsoCode(data.address.country);

    // Update the vendor relationship with the profile data
    const { error } = await client
      .from('vendor_relationships')
      .update({
        vendor_name: data.companyName,
        primary_contact_email: data.contactEmail,
        primary_contact_phone: data.contactPhone,
        // New dedicated columns for tax ID matching
        vendor_tax_id: data.taxNumber || null,
        vendor_tax_id_type: (data.taxIdType as TaxIdentifierType) || null,
        vendor_country_code: countryIsoCode || null,
        // Keep the JSONB vendor_data for backward compatibility and additional info
        vendor_data: {
          company_name: data.companyName,
          website: data.website,
          contact_email: data.contactEmail,
          contact_phone: data.contactPhone,
          address: {
            street: data.address.street,
            city: data.address.city,
            state: data.address.state,
            country: data.address.country,
            postal_code: data.address.postalCode,
          },
          company_description: data.companyDescription,
          services: data.services,
          operating_regions: data.operatingRegions,
          // Also store in JSONB for reference
          tax_id_type: data.taxIdType,
          tax_number: data.taxNumber,
          terms_accepted: data.termsAccepted,
          onboarding_completed: data.onboardingCompleted,
          onboarding_completed_at: new Date().toISOString(),
        },
        updated_at: new Date().toISOString(),
      })
      .eq('id', relationshipId);
      
    if (error) {
      console.error('Error updating vendor profile:', error);
      return { success: false, error: 'Failed to update profile' };
    }
    
    return { success: true };
  } catch (error) {
    console.error('Error in updateVendorProfile:', error);
    return { success: false, error: 'An unexpected error occurred' };
  }
}