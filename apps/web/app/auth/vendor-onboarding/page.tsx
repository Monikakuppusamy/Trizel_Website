import { notFound, redirect } from 'next/navigation';

import { AuthLayoutShell } from '@kit/auth/shared';
import { requireUser } from '@kit/supabase/require-user';
import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { Heading } from '@kit/ui/heading';

import { AppLogo } from '~/components/app-logo';
import pathsConfig from '~/config/paths.config';
import { createI18nServerInstance } from '~/lib/i18n/i18n.server';
import { withI18n } from '~/lib/i18n/with-i18n';

import { VendorOnboardingForm } from './_components/vendor-onboarding-form';

interface VendorOnboardingPageProps {
  searchParams: Promise<{
    token?: string;
    redirect?: string;
  }>;
}

export const generateMetadata = async () => {
  const i18n = await createI18nServerInstance();

  return {
    title: i18n.t('teams:vendorOnboarding.title'),
  };
};

async function VendorOnboardingPage(props: VendorOnboardingPageProps) {
  const searchParams = await props.searchParams;
  const token = searchParams.token;
  const redirectPath = searchParams.redirect || pathsConfig.app.home;

  if (!token) {
    notFound();
  }

  const client = getSupabaseServerClient();
  const auth = await requireUser(client);

  if (auth.error ?? !auth.data) {
    redirect(pathsConfig.auth.signIn);
  }

  // Get vendor invitation
  const { data: vendorInvitation } = await client
    .from('vendor_invitations')
    .select('*, shipper_account:shipper_account_id(name, slug)')
    .eq('invitation_token', token)
    .eq('vendor_email', auth.data.email!)
    .single();

  if (!vendorInvitation) {
    notFound();
  }

  // Check if vendor already completed onboarding
  const { data: existingRelationship } = await client
    .from('vendor_relationships')
    .select('id')
    .eq('shipper_account_id', vendorInvitation.shipper_account_id)
    .eq('vendor_account_id', auth.data.id)
    .single();

  if (existingRelationship) {
    redirect(redirectPath);
  }

  return (
    <AuthLayoutShell Logo={AppLogo}>
      <div className="mx-auto max-w-md space-y-6">
        <div className="text-center">
          <Heading level={2}>Complete Your Vendor Profile</Heading>
          <p className="text-muted-foreground mt-2">
            Please fill in your company details to complete the onboarding process
            for {(vendorInvitation as any).shipper_account.name}.
          </p>
        </div>

        <VendorOnboardingForm
          vendorInvitation={vendorInvitation}
          userId={auth.data.id}
          redirectPath={redirectPath}
        />
      </div>
    </AuthLayoutShell>
  );
}

export default withI18n(VendorOnboardingPage);