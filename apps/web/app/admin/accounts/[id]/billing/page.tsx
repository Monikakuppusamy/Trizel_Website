import { use } from 'react';
import { notFound } from 'next/navigation';
import Link from 'next/link';

import { AdminGuard } from '@kit/admin/components/admin-guard';
import { PageBody, PageHeader } from '@kit/ui/page';
import { Button } from '@kit/ui/button';
import { ArrowLeft } from 'lucide-react';

import { withI18n } from '~/lib/i18n/with-i18n';
import { getSupabaseServerAdminClient } from '@kit/supabase/server-admin-client';

import { AccountBillingManager } from './_components/account-billing-manager';

interface AdminAccountBillingPageProps {
  params: Promise<{ id: string }>;
}

async function AdminAccountBillingPage({ params }: AdminAccountBillingPageProps) {
  const { id: accountId } = await params;
  const adminClient = getSupabaseServerAdminClient();

  // Get account details
  const { data: account, error: accountError } = await adminClient
    .from('accounts')
    .select('id, name, account_type, email, is_personal_account')
    .eq('id', accountId)
    .single();

  if (accountError || !account) {
    notFound();
  }

  // Get current billing cycle
  const { data: billingCycle } = await adminClient
    .from('billing_cycles')
    .select(`
      *,
      pricing_tiers!pricing_tier_id (
        id,
        display_name,
        tier_name,
        monthly_price,
        annual_price,
        account_type
      )
    `)
    .eq('account_id', accountId)
    .eq('status', 'active')
    .single();

  // Get all available pricing tiers for this account type
  const { data: availableTiers } = await adminClient
    .from('pricing_tiers')
    .select('*')
    .eq('account_type', account.account_type)
    .eq('is_active', true)
    .order('sort_order');

  return (
    <>
      <PageHeader
        title={
          <div className="flex items-center gap-4">
            <Button variant="ghost" size="icon" asChild>
              <Link href="/admin/accounts">
                <ArrowLeft className="h-4 w-4" />
                <span className="sr-only">Back to accounts</span>
              </Link>
            </Button>
            Billing Management: {account.name}
          </div>
        }
        description={`Manage billing and pricing tier for ${account.name}`}
      />

      <PageBody>
        <AccountBillingManager
          account={account}
          currentBillingCycle={billingCycle as any}
          availableTiers={(availableTiers || []) as any}
        />
      </PageBody>
    </>
  );
}

export default withI18n(AdminGuard(AdminAccountBillingPage));