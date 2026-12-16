import { redirect } from 'next/navigation';
import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { requireUserInServerComponent } from '~/lib/server/require-user-in-server-component';
import { loadTeamWorkspace } from '../../_lib/server/team-account-workspace.loader';
import { VendorProfileContent } from './vendor-profile-content';

interface VendorProfileWrapperProps {
  accountSlug: string;
}

export async function VendorProfileWrapper({ accountSlug }: VendorProfileWrapperProps) {
  const client = getSupabaseServerClient();
  
  // Get current user and workspace
  const [user, workspace] = await Promise.all([
    requireUserInServerComponent(),
    loadTeamWorkspace(accountSlug)
  ]);
  
  // Get vendor's accounts (both personal and LSP)
  const { data: userAccounts } = await client
    .from('accounts')
    .select('id, name, email, account_type, is_personal_account')
    .eq('primary_owner_user_id', user.id);
    
  if (!userAccounts || userAccounts.length === 0) {
    // No accounts found - this shouldn't happen
    return <div>Error: No accounts found for user</div>;
  }
  
  // Get all account IDs for this user
  const userAccountIds = userAccounts.map(acc => acc.id);
  
  // Check if vendor relationship exists with any of the user's accounts
  const { data: vendorRelationship } = await client
    .from('vendor_relationships')
    .select('*')
    .in('vendor_account_id', userAccountIds)
    .eq('shipper_account_id', workspace.account.id)
    .maybeSingle();
    
  // Find the vendor account (prefer personal account for display, but use the one linked to relationship)
  const vendorAccount = vendorRelationship 
    ? userAccounts.find(acc => acc.id === vendorRelationship.vendor_account_id)
    : userAccounts.find(acc => acc.is_personal_account);
    
  // Check if vendor has an LSP profile
  let hasLspProfile = false;
  let lspInfo = null;
  if (vendorRelationship && vendorRelationship.linked_lsp_account_id) {
    const { data: lspData } = await client
      .from('lsp_profiles')
      .select('*')
      .eq('account_id', vendorRelationship.linked_lsp_account_id)
      .maybeSingle();
    
    hasLspProfile = !!lspData && lspData.profile_complete;
    lspInfo = lspData;
  }
  
  // If no vendor relationship or onboarding not completed (and not an LSP), redirect to vendor onboarding
  const vendorDataJson = vendorRelationship?.vendor_data as Record<string, any> | null;
  if (!vendorRelationship || (!vendorDataJson?.onboarding_completed && !hasLspProfile)) {
    console.log('Vendor onboarding check:', {
      hasRelationship: !!vendorRelationship,
      vendorData: vendorRelationship?.vendor_data,
      onboardingCompleted: vendorDataJson?.onboarding_completed,
      hasLspProfile,
      linkedLspAccountId: vendorRelationship?.linked_lsp_account_id,
      vendorEmail: user.email,
      shipperAccountId: workspace.account.id
    });
    
    // If vendor relationship exists but onboarding not completed (and not an LSP), redirect to onboarding
    if (vendorRelationship && !hasLspProfile) {
      // Redirect to vendor onboarding with relationship ID
      const redirectUrl = `/home/${accountSlug}/vendor-onboarding?relationshipId=${vendorRelationship.id}`;
      redirect(redirectUrl);
    } else if (!vendorRelationship) {
      // No vendor relationship found - this shouldn't happen if they're accessing vendor profile
      return (
        <div className="p-8">
          <div className="text-red-600">Error: Vendor relationship not found.</div>
          <div className="mt-4 text-sm">
            <p>Please contact your shipper administrator to resend the vendor invitation.</p>
          </div>
        </div>
      );
    }
  }
  
  // Get rate card statistics
  const { data: rateCardStats } = await client
    .from('rate_cards')
    .select('id, approval_status, is_active')
    .eq('vendor_relationship_id', vendorRelationship.id);
    
  const stats = {
    totalRateCards: rateCardStats?.length || 0,
    activeRateCards: rateCardStats?.filter(rc => rc.is_active && rc.approval_status === 'approved').length || 0,
    pendingApprovals: rateCardStats?.filter(rc => rc.approval_status === 'submitted' || rc.approval_status === 'under_review').length || 0,
    totalLanes: 0, // TODO: Calculate from lane pairs
    onTimeDelivery: vendorDataJson?.performance_metrics?.on_time_delivery || 95,
    customerSatisfaction: vendorDataJson?.performance_metrics?.customer_satisfaction || 4.5
  };
  
  // Prepare vendor data for the client component
  const vendorData = {
    companyName: lspInfo?.legal_name || vendorDataJson?.company_name || vendorRelationship.vendor_name || vendorAccount?.name,
    vendorCode: vendorRelationship.vendor_code || 'N/A',
    status: vendorRelationship.vendor_status || 'active',
    joinedDate: new Date(vendorRelationship.created_at).toLocaleDateString(),
    website: lspInfo?.website_url || vendorDataJson?.website || '',
    email: vendorDataJson?.contact_email || vendorRelationship.primary_contact_email || vendorAccount?.email || '',
    phone: vendorDataJson?.contact_phone || vendorRelationship.primary_contact_phone || '',
    address: {
      street: vendorDataJson?.address?.street || '',
      city: vendorDataJson?.address?.city || '',
      country: vendorDataJson?.address?.country || '',
      postalCode: vendorDataJson?.address?.postal_code || ''
    },
    description: vendorDataJson?.company_description || '',
    services: lspInfo?.service_types || vendorDataJson?.services || [],
    certifications: lspInfo?.certifications || vendorDataJson?.certifications || [],
    operatingRegions: lspInfo?.regions_covered || vendorDataJson?.operating_regions || [],
    paymentTerms: lspInfo?.payment_terms || vendorRelationship.payment_terms,
    creditLimit: vendorRelationship.credit_limit,
    currency: lspInfo?.preferred_currency || vendorRelationship.currency_code,
    taxNumber: lspInfo?.tax_id || vendorDataJson?.tax_number || '',
    complianceStatus: vendorDataJson?.compliance_status || 'pending',
    complianceExpiry: vendorDataJson?.compliance_expiry,
    insuranceExpiry: (lspInfo?.insurance_coverage as any)?.expiry || vendorDataJson?.insurance_expiry,
    statistics: stats,
    shipperName: workspace.account.name,
    accountSlug: accountSlug,
    isLsp: hasLspProfile,
    lspInfo: hasLspProfile ? {
      freightModes: lspInfo?.freight_modes || [],
      specialCapabilities: lspInfo?.special_capabilities || [],
      primaryPorts: lspInfo?.primary_ports || [],
      companySize: lspInfo?.company_size || '',
      dateEstablished: lspInfo?.date_established || ''
    } : null
  };
  
  return <VendorProfileContent initialData={vendorData} vendorRelationshipId={vendorRelationship.id} />;
}