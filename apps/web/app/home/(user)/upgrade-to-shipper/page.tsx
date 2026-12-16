import { redirect } from 'next/navigation';
import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { PageBody, PageHeader } from '@kit/ui/page';
import { Trans } from '@kit/ui/trans';

import { requireUserInServerComponent } from '~/lib/server/require-user-in-server-component';
import { withI18n } from '~/lib/i18n/with-i18n';
import { UpgradeToShipperForm } from './_components/upgrade-to-shipper-form';

export const metadata = {
  title: 'Create Shipper Account',
};

async function UpgradeToShipperPage() {
  const client = getSupabaseServerClient();
  const user = await requireUserInServerComponent();
  
  // Check if user already has a shipper account
  const { data: existingShipperAccounts } = await client
    .from('accounts')
    .select('id, name, slug')
    .eq('primary_owner_user_id', user.id)
    .eq('account_type', 'shipper')
    .eq('is_personal_account', false);
    
  // If they already have a shipper account, redirect to it
  if (existingShipperAccounts && existingShipperAccounts.length > 0) {
    const firstShipperAccount = existingShipperAccounts[0];
    redirect(`/home/${firstShipperAccount!.slug}`);
  }
  
  // Get pricing tiers for shipper accounts (excluding enterprise tiers)
  const { data: allTiers } = await client
    .from('pricing_tiers')
    .select('*')
    .eq('account_type', 'shipper')
    .eq('is_active', true)
    .order('sort_order', { ascending: true });
    
  // Filter out enterprise tiers for the form
  const pricingTiers = allTiers?.filter(tier => 
    !tier.display_name.toLowerCase().includes('enterprise')
  ) || [];

  return (
    <>
      <PageHeader
        title={<Trans i18nKey="Create Your Shipper Account" />}
        description={
          <Trans i18nKey="Set up your shipper account to access invoice validation and cost analytics features" />
        }
      />

      <PageBody>
        <div className="max-w-4xl mx-auto">
          <UpgradeToShipperForm 
            pricingTiers={(pricingTiers || []) as any}
            userId={user.id}
            userEmail={user.email || ''}
          />
        </div>
      </PageBody>
    </>
  );
}

export default withI18n(UpgradeToShipperPage);