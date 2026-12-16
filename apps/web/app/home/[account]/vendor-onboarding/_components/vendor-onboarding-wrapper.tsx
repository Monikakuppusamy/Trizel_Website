import { redirect } from 'next/navigation';
import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { requireUserInServerComponent } from '~/lib/server/require-user-in-server-component';
import { loadTeamWorkspace } from '../../_lib/server/team-account-workspace.loader';
import { VendorOnboardingForm } from './vendor-onboarding-form';

interface VendorOnboardingWrapperProps {
  accountSlug: string;
  relationshipId?: string;
}

export async function VendorOnboardingWrapper({ 
  accountSlug, 
  relationshipId 
}: VendorOnboardingWrapperProps) {
  const client = getSupabaseServerClient();
  const [user, workspace] = await Promise.all([
    requireUserInServerComponent(),
    loadTeamWorkspace(accountSlug)
  ]);
  
  // Get vendor's personal account
  const { data: vendorAccount } = await client
    .from('accounts')
    .select('id, name, email')
    .eq('primary_owner_user_id', user.id)
    .eq('is_personal_account', true)
    .single();
    
  if (!vendorAccount) {
    return redirect(`/home/${accountSlug}`);
  }
  
  // Verify vendor relationship exists
  const { data: vendorRelationship } = await client
    .from('vendor_relationships')
    .select('*')
    .eq('id', relationshipId || '')
    .eq('vendor_account_id', vendorAccount.id)
    .eq('shipper_account_id', workspace.account.id)
    .maybeSingle();
    
  if (!vendorRelationship) {
    // Try to find relationship without ID
    const { data: anyRelationship } = await client
      .from('vendor_relationships')
      .select('*')
      .eq('vendor_account_id', vendorAccount.id)
      .eq('shipper_account_id', workspace.account.id)
      .maybeSingle();
      
    if (anyRelationship) {
      // Redirect with the correct relationship ID
      return redirect(`/home/${accountSlug}/vendor-onboarding?relationshipId=${anyRelationship.id}`);
    }
    
    return redirect(`/home/${accountSlug}`);
  }
  
  // Check if this is an edit mode (already onboarded)
  const isEditMode = (vendorRelationship.vendor_data as any)?.onboarding_completed === true;
  
  return (
    <div className="mx-auto max-w-2xl">
      <VendorOnboardingForm 
        vendorRelationship={vendorRelationship}
        shipperName={workspace.account.name}
        redirectUrl={isEditMode ? `/home/${accountSlug}/vendor-profile` : `/home/${accountSlug}`}
        isEditMode={isEditMode}
      />
    </div>
  );
}