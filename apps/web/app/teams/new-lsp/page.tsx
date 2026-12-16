import { redirect } from 'next/navigation';

import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { PageBody } from '@kit/ui/page';
import { Alert, AlertDescription } from '@kit/ui/alert';
import { Button } from '@kit/ui/button';
import { Info } from 'lucide-react';
import Link from 'next/link';

import { createI18nServerInstance } from '~/lib/i18n/i18n.server';
import { withI18n } from '~/lib/i18n/with-i18n';
import pathsConfig from '~/config/paths.config';

import { CreateLSPAccountClient } from './create-lsp-account-client';

export const generateMetadata = async () => {
  const i18n = await createI18nServerInstance();
  
  return {
    title: 'Create LSP Account - Expand Your Logistics Services',
    description: 'Transform from vendor to full-service logistics provider',
  };
};

async function getVendorProfile() {
  const client = getSupabaseServerClient();
  
  try {
    const { data, error } = await client.rpc('get_vendor_profile_data');
    
    if (error) {
      console.error('Error fetching vendor profile:', error);
      return null;
    }
    
    return data;
  } catch (error) {
    console.error('Error:', error);
    return null;
  }
}

async function checkUserAccess() {
  const client = getSupabaseServerClient();
  
  // Get current user
  const { data: { user }, error: userError } = await client.auth.getUser();
  
  if (!user || userError) {
    redirect(pathsConfig.auth.signIn);
  }
  
  // Check if user already has an LSP account
  const { data: lspAccount } = await client
    .from('accounts')
    .select('id, name, slug')
    .eq('primary_owner_user_id', user.id)
    .eq('account_type', 'lsp')
    .maybeSingle();
    
  if (lspAccount) {
    // User already has an LSP account, redirect to it
    redirect(`/home/${lspAccount.slug}`);
  }
  
  // Check if user is a vendor
  const { data: vendorRelationships } = await client
    .from('vendor_relationships')
    .select('id')
    .eq('vendor_account_id', user.id)
    .limit(1);
    
  const isVendor = vendorRelationships && vendorRelationships.length > 0;
  
  return { user, isVendor };
}

async function CreateLSPAccountPage() {
  const { user, isVendor } = await checkUserAccess();
  
  // If not a vendor, show appropriate message
  if (!isVendor) {
    return (
      <PageBody>
        <div className="max-w-2xl mx-auto">
          <Alert className="border-blue-200 bg-blue-50/50 dark:border-blue-800 dark:bg-blue-950/30">
            <Info className="h-4 w-4" />
            <AlertDescription>
              <strong className="block mb-2">Vendor Account Required</strong>
              <p className="mb-4">
                To create an LSP account, you need to be registered as a vendor first. 
                This allows us to transfer your vendor profile and rate cards to your new LSP account.
              </p>
              <p className="text-sm">
                If you&apos;re a shipper looking to onboard as a vendor, please contact your shipper administrator.
              </p>
            </AlertDescription>
          </Alert>
          
          <div className="mt-6 flex justify-center">
            <Button asChild variant="default">
              <Link href={pathsConfig.app.home}>
                Return to Dashboard
              </Link>
            </Button>
          </div>
        </div>
      </PageBody>
    );
  }
  
  // Get vendor profile if user is a vendor
  const vendorProfile = await getVendorProfile();
  
  return <CreateLSPAccountClient vendorProfile={vendorProfile as any} />;
}

export default withI18n(CreateLSPAccountPage);