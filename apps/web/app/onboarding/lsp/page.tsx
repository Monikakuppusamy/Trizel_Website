import { redirect } from 'next/navigation';

import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { getSupabaseServerAdminClient } from '@kit/supabase/server-admin-client';
import { withI18n } from '~/lib/i18n/with-i18n';

import { LSPOnboardingWizard } from './_components/lsp-onboarding-wizard';

async function LSPOnboardingPage() {
  const client = getSupabaseServerClient();
  const adminClient = getSupabaseServerAdminClient();
  
  const { data: { user } } = await client.auth.getUser();
  
  if (!user) {
    redirect('/auth/sign-in');
  }
  
  // Get user's LSP account
  const { data: userAccount } = await client
    .from('accounts')
    .select('id, name, slug, account_type')
    .eq('primary_owner_user_id', user.id)
    .eq('account_type', 'lsp')
    .single();
    
  if (!userAccount) {
    // Not an LSP account owner
    redirect('/home');
  }
  
  // Get vendor data if user has a personal account with vendor relationships
  const { data: personalAccount } = await client
    .from('accounts')
    .select('id')
    .eq('primary_owner_user_id', user.id)
    .eq('is_personal_account', true)
    .single();
    
  let vendorData = null;
  if (personalAccount) {
    const { data: vendorRelationship } = await client
      .from('vendor_relationships')
      .select('vendor_data')
      .eq('vendor_account_id', personalAccount.id)
      .not('vendor_data', 'is', null)
      .limit(1)
      .single();
      
    vendorData = vendorRelationship?.vendor_data;
  }
  
  // Check if profile exists
  const { data: profile } = await client
    .from('lsp_profiles')
    .select('*')
    .eq('account_id', userAccount.id)
    .single();
    
  if (profile?.profile_complete) {
    // Profile already complete
    redirect('/home');
  }

  // Check if a subscription request already exists (admin pre-selected a plan)
  const { data: existingSubRequest } = await client
    .from('subscription_requests')
    .select('id, status')
    .eq('account_id', userAccount.id)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  const hasPlanSelected = !!existingSubRequest;
  
  // If no profile exists, create one (shouldn't happen due to trigger, but safety check)
  if (!profile) {
    await adminClient
      .from('lsp_profiles')
      .insert({
        account_id: userAccount.id,
        legal_name: userAccount.name,
        tax_id: (vendorData as any)?.tax_number || '',
        created_by: user.id
      });
      
    // Refresh profile data
    const { data: newProfile } = await client
      .from('lsp_profiles')
      .select('*')
      .eq('account_id', userAccount.id)
      .single();
      
    // Merge vendor data with profile
    const mergedData = mergeVendorDataWithProfile(newProfile, vendorData);
      
    return (
      <LSPOnboardingWizard
        accountId={userAccount.id}
        accountName={userAccount.name}
        accountSlug={userAccount.slug ?? ''}
        initialData={mergedData}
        currentStep={(newProfile?.onboarding_step || 'company_info') as any}
        skipPricing={hasPlanSelected}
      />
    );
  }

  // Merge vendor data with profile
  const mergedData = mergeVendorDataWithProfile(profile, vendorData);

  return (
    <LSPOnboardingWizard
      accountId={userAccount.id}
      accountName={userAccount.name}
      accountSlug={userAccount.slug ?? ''}
      initialData={mergedData}
      currentStep={(profile.onboarding_step || 'company_info') as any}
      skipPricing={hasPlanSelected}
    />
  );
}

// Helper function to merge vendor data with LSP profile
function mergeVendorDataWithProfile(profile: any, vendorData: any) {
  if (!vendorData) return profile;
  
  return {
    ...profile,
    // Company info - pre-fill if not already set
    legal_name: profile.legal_name || vendorData.company_name || '',
    tax_id: profile.tax_id || vendorData.tax_number || '',
    website_url: profile.website_url || vendorData.website || '',
    company_description: profile.company_description || vendorData.company_description || '',
    
    // Contact info - pre-fill from vendor data
    primary_contact_name: profile.primary_contact_name || vendorData.contact_name || '',
    primary_contact_email: profile.primary_contact_email || vendorData.contact_email || '',
    primary_contact_phone: profile.primary_contact_phone || vendorData.contact_phone || '',
    
    // Address - pre-fill from vendor data
    address_line_1: profile.address_line_1 || vendorData.address?.street || '',
    city: profile.city || vendorData.address?.city || '',
    state_province: profile.state_province || vendorData.address?.state || '',
    postal_code: profile.postal_code || vendorData.address?.postal_code || '',
    country: profile.country || vendorData.address?.country || '',
    
    // Services - map vendor services to LSP freight modes
    freight_modes: profile.freight_modes?.length > 0 ? profile.freight_modes : mapVendorServicesToFreightModes(vendorData.services),
    
    // Coverage - map vendor operating regions to JSONB format
    regions_covered: profile.regions_covered || mapVendorRegionsToCoverage(vendorData.operating_regions),
    
    // Keep vendor data for reference in the UI
    _vendor_data: vendorData
  };
}

// Map vendor services to freight modes
function mapVendorServicesToFreightModes(services: string[]): string[] {
  if (!services || !Array.isArray(services)) return [];
  
  const serviceMapping: Record<string, string> = {
    'Air Freight': 'air',
    'Sea Freight': 'ocean',
    'Road Transport': 'road',
    'Rail Transport': 'rail',
    'Intermodal': 'intermodal'
  };
  
  return services
    .map(service => serviceMapping[service])
    .filter((s): s is string => Boolean(s));
}

// Map vendor regions to coverage format
function mapVendorRegionsToCoverage(regions: string[]): any {
  if (!regions || !Array.isArray(regions)) return {};
  
  const regionMapping: Record<string, string[]> = {
    'North America': ['US', 'CA', 'MX'],
    'South America': ['BR', 'AR', 'CL', 'CO', 'PE'],
    'Europe': ['DE', 'FR', 'GB', 'IT', 'ES', 'NL'],
    'Asia Pacific': ['CN', 'JP', 'IN', 'AU', 'SG', 'KR'],
    'Australia & Oceania': ['AU', 'NZ'],
    'Africa': ['ZA', 'NG', 'EG', 'KE'],
    'Middle East': ['AE', 'SA', 'IL', 'TR']
  };
  
  const coverage: Record<string, string[]> = {};
  
  regions.forEach(region => {
    if (regionMapping[region]) {
      regionMapping[region].forEach(country => {
        if (!coverage[country]) {
          coverage[country] = [];
        }
      });
    }
  });
  
  return coverage;
}

export default withI18n(LSPOnboardingPage);