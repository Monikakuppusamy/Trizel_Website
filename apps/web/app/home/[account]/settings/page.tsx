import Link from 'next/link';

import { ArrowRightLeft } from 'lucide-react';

import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { requireUser } from '@kit/supabase/require-user';
import { createTeamAccountsApi } from '@kit/team-accounts/api';
import { TeamAccountSettingsContainer } from '@kit/team-accounts/components';
import { AppBreadcrumbs } from '@kit/ui/app-breadcrumbs';
import {
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@kit/ui/card';
import { PageBody } from '@kit/ui/page';
import { Trans } from '@kit/ui/trans';

import { BaseCurrencyCard } from '~/components/base-currency-card';
import featuresFlagConfig from '~/config/feature-flags.config';
import pathsConfig from '~/config/paths.config';
import { createI18nServerInstance } from '~/lib/i18n/i18n.server';
import {
  DEFAULT_BASE_CURRENCY,
  loadCurrencyOptions,
} from '~/lib/server/resolve-base-currency';

// local imports
import { TeamAccountLayoutPageHeader } from '../_components/team-account-layout-page-header';
import { ApprovalSettings } from './_components/approval-settings';
import { EmailPreferences } from './_components/email-preferences';
import { ToleranceSettings } from './_components/tolerance-settings';

export const generateMetadata = async () => {
  const i18n = await createI18nServerInstance();
  const title = i18n.t('teams:settings:pageTitle');

  return {
    title,
  };
};

interface TeamAccountSettingsPageProps {
  params: Promise<{ account: string }>;
}

const paths = {
  teamAccountSettings: pathsConfig.app.accountSettings,
};

async function TeamAccountSettingsPage(props: TeamAccountSettingsPageProps) {
  const client = getSupabaseServerClient();
  const api = createTeamAccountsApi(client);
  const slug = (await props.params).account;

  const [data, user, currencies] = await Promise.all([
    api.getTeamAccount(slug),
    requireUser(client),
    loadCurrencyOptions(),
  ]);

  // Deliberately the organisation's own value, not resolveBaseCurrency() — this
  // card speaks for every member, so a viewer's personal override must not leak
  // into what it reports as the org default.
  const teamBaseCurrency =
    (data as { base_currency?: string | null }).base_currency ?? null;
  const resolvedBaseCurrency = teamBaseCurrency ?? DEFAULT_BASE_CURRENCY;

  const account = {
    id: data.id,
    name: data.name,
    pictureUrl: data.picture_url,
    slug: data.slug as string,
    primaryOwnerUserId: data.primary_owner_user_id,
  };

  const features = {
    enableTeamDeletion: featuresFlagConfig.enableTeamDeletion,
  };

  // Check if user has rate_cards.manage permission for tolerance settings visibility
  let canManageRateCards = false;
  let vendors: { id: string; name: string }[] = [];
  let showExchangeRates = false;

  if (user.data) {
    const [{ data: hasPermission }, { data: membership }] = await Promise.all([
      client.rpc('has_permission', {
        user_id: user.data.id,
        account_id: account.id,
        permission_name: 'rate_cards.manage',
      }),
      client
        .from('accounts_memberships')
        .select('account_role')
        .eq('user_id', user.data.id)
        .eq('account_id', account.id)
        .single(),
    ]);

    canManageRateCards = !!hasPermission;

    // Show exchange rates for LSP accounts or vendor roles
    const isLsp = (data as any).account_type === 'lsp';
    const isVendor = membership?.account_role === 'vendor';
    showExchangeRates = canManageRateCards || isLsp || isVendor;

    // If the user can manage rate cards, fetch vendor accounts for the dropdown
    if (canManageRateCards) {
      const { data: vendorRelationships } = await client
        .from('vendor_relationships')
        .select('vendor_account_id, vendor_account:accounts!vendor_relationships_vendor_account_id_fkey(id, name)')
        .eq('shipper_account_id', account.id)
        .eq('status', 'active');

      if (vendorRelationships) {
        vendors = vendorRelationships
          .filter((r: any) => r.vendor_account)
          .map((r: any) => ({
            id: r.vendor_account.id,
            name: r.vendor_account.name,
          }));
      }
    }
  }

  return (
    <>
      <TeamAccountLayoutPageHeader
        account={account.slug}
        title={<Trans i18nKey={'teams:settings.pageTitle'} />}
        description={<AppBreadcrumbs />}
      />

      <PageBody>
        <div className={'flex max-w-2xl flex-1 flex-col space-y-6'}>
          <TeamAccountSettingsContainer
            account={account}
            paths={paths}
            features={features}
          />

          <ApprovalSettings
            accountId={account.id}
            currentSettings={{
              approval_link_validity_hours: typeof data.settings === 'object' && data.settings !== null && !Array.isArray(data.settings) && 'approval_link_validity_hours' in data.settings
                ? Number(data.settings.approval_link_validity_hours)
                : 48,
            }}
          />

          <EmailPreferences accountId={account.id} />

          <BaseCurrencyCard
            accountId={account.id}
            currentValue={teamBaseCurrency}
            resolvedValue={resolvedBaseCurrency}
            currencies={currencies}
            scope="team"
          />

          {canManageRateCards && (
            <ToleranceSettings
              accountId={account.id}
              vendors={vendors}
            />
          )}

          {showExchangeRates && (
            <Link href={`/home/${account.slug}/settings/exchange-rates`}>
              <Card className="hover:bg-muted/50 cursor-pointer transition-colors">
                <CardHeader className="flex flex-row items-center gap-4">
                  <div className="bg-muted flex h-10 w-10 items-center justify-center rounded-lg">
                    <ArrowRightLeft className="h-5 w-5" />
                  </div>
                  <div>
                    <CardTitle className="text-base">Exchange Rates</CardTitle>
                    <CardDescription>
                      Configure custom exchange rates that take precedence over
                      market rates during rate card upload and comparison.
                    </CardDescription>
                  </div>
                </CardHeader>
              </Card>
            </Link>
          )}
        </div>
      </PageBody>
    </>
  );
}

export default TeamAccountSettingsPage;
