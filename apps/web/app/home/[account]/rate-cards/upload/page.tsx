import { use } from 'react';
import { AppBreadcrumbs } from '@kit/ui/app-breadcrumbs';
import { PageBody } from '@kit/ui/page';
import { Trans } from '@kit/ui/trans';

import { TeamAccountLayoutPageHeader } from '../../_components/team-account-layout-page-header';
import { VendorRateCardUploadImproved } from '../_components/vendor-rate-card-upload-improved';
import { RateCardUploadHistory } from '../_components/rate-card-upload-history';
import { loadRecentRateCardUploads } from '../_lib/server/rate-card-uploads.loader';
import { checkIsVendor } from '../../_lib/server/check-vendor-status';
import { checkIsCustomer } from '../../_lib/server/check-customer-status';
import { requireUserInServerComponent } from '~/lib/server/require-user-in-server-component';
import { loadTeamWorkspace } from '../../_lib/server/team-account-workspace.loader';
import { withI18n } from '~/lib/i18n/with-i18n';
import { getAccountSubscriptionStatus } from '~/lib/server/subscription-status';
import { SubscriptionRequiredBanner } from '../../_components/subscription-required-banner';

interface RateCardUploadPageProps {
  params: Promise<{ account: string }>;
}

function RateCardUploadPage({ params }: RateCardUploadPageProps) {
  const account = use(params).account;
  
  return (
    <>
      <TeamAccountLayoutPageHeader
        account={account}
        title={<Trans i18nKey={'teams:rateCards.upload.title'} defaults="Upload Rate Card" />}
        description={<AppBreadcrumbs />}
      />

      <PageBody>
        <UploadPageContent accountSlug={account} />
      </PageBody>
    </>
  );
}

async function UploadPageContent({ accountSlug }: { accountSlug: string }) {
  const [user, workspace] = await Promise.all([
    requireUserInServerComponent(),
    loadTeamWorkspace(accountSlug)
  ]);
  
  const [isVendor, isCustomer, subscriptionStatus, recentUploads] = await Promise.all([
    checkIsVendor(user.id, workspace.account.id),
    checkIsCustomer(user.id, workspace.account.id),
    getAccountSubscriptionStatus(workspace.account.id),
    loadRecentRateCardUploads(workspace.account.id),
  ]);
  
  const accountType = workspace.account.account_type as 'lsp' | 'shipper';
  
  // Check subscription status for LSP accounts
  if (accountType === 'lsp' && !subscriptionStatus.canAccessFeatures && !isCustomer && !isVendor) {
    return (
      <SubscriptionRequiredBanner
        status={subscriptionStatus.status}
        message={subscriptionStatus.message || ''}
        accountSlug={accountSlug}
        isFullPage={true}
      />
    );
  }
  
  return (
    <>
      <VendorRateCardUploadImproved
        accountSlug={accountSlug}
        isVendor={isVendor}
        accountType={accountType}
      />
      <RateCardUploadHistory uploads={recentUploads} />
    </>
  );
}

export default withI18n(RateCardUploadPage);