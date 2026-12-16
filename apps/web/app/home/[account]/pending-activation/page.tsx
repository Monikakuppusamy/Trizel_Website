import {
  ExclamationTriangleIcon,
  FileTextIcon,
  InfoCircledIcon,
  CheckCircledIcon,
  CrossCircledIcon,
} from '@radix-ui/react-icons';
import { Alert, AlertDescription, AlertTitle } from '@kit/ui/alert';
import { Button } from '@kit/ui/button';
import { PageBody } from '@kit/ui/page';
import { Trans } from '@kit/ui/trans';
import Link from 'next/link';

import { createI18nServerInstance } from '~/lib/i18n/i18n.server';
import { TeamAccountLayoutPageHeader } from '../_components/team-account-layout-page-header';
import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { requireUserInServerComponent } from '~/lib/server/require-user-in-server-component';

const VALID_STATUSES = ['none', 'pending_approval', 'pending_activation', 'rejected'] as const;
type SubscriptionStatus = (typeof VALID_STATUSES)[number];

function isValidStatus(value: string | undefined): value is SubscriptionStatus {
  return VALID_STATUSES.includes(value as SubscriptionStatus);
}

interface PendingActivationPageProps {
  params: Promise<{ account: string }>;
  searchParams: Promise<{ status?: string; message?: string }>;
}

export const generateMetadata = async () => {
  const i18n = await createI18nServerInstance();
  const title = i18n.t('teams:pendingActivation.pageTitle');

  return {
    title,
  };
};

function getAdminInvitedStatusConfig(status: SubscriptionStatus, accountSlug: string, showCompleteProfile: boolean) {
  // For admin-invited accounts, show friendlier messages that don't ask the user to pick a plan
  switch (status) {
    case 'none':
    case 'pending_activation':
      return {
        icon: InfoCircledIcon,
        variant: 'default' as const,
        titleKey: 'teams:pendingActivation.adminInvited.activating.title',
        messageKey: 'teams:pendingActivation.adminInvited.activating.message',
        ctaKey: showCompleteProfile
          ? 'teams:pendingActivation.lspProfile.cta'
          : 'common:goToDashboard',
        ctaHref: showCompleteProfile ? '/onboarding/lsp' : `/home`,
      };
    case 'pending_approval':
      return {
        icon: CheckCircledIcon,
        variant: 'default' as const,
        titleKey: 'teams:pendingActivation.adminInvited.pending.title',
        messageKey: 'teams:pendingActivation.adminInvited.pending.message',
        ctaKey: showCompleteProfile
          ? 'teams:pendingActivation.lspProfile.cta'
          : 'common:goToDashboard',
        ctaHref: showCompleteProfile ? '/onboarding/lsp' : `/home`,
      };
    case 'rejected':
      return {
        icon: CrossCircledIcon,
        variant: 'destructive' as const,
        titleKey: 'teams:pendingActivation.rejected.title',
        messageKey: 'teams:pendingActivation.rejected.message',
        ctaKey: 'teams:pendingActivation.rejected.cta',
        ctaHref: `/home/${accountSlug}/billing`,
      };
  }
}

function getStatusConfig(status: SubscriptionStatus, accountSlug: string) {
  switch (status) {
    case 'none':
      return {
        icon: InfoCircledIcon,
        variant: 'default' as const,
        titleKey: 'teams:pendingActivation.none.title',
        messageKey: 'teams:pendingActivation.none.message',
        ctaKey: 'teams:pendingActivation.none.cta',
        ctaHref: `/home/${accountSlug}/billing`,
      };
    case 'pending_approval':
      return {
        icon: CheckCircledIcon,
        variant: 'default' as const,
        titleKey: 'teams:pendingActivation.pendingApproval.title',
        messageKey: 'teams:pendingActivation.pendingApproval.message',
        ctaKey: 'teams:pendingActivation.pendingApproval.cta',
        ctaHref: `/home/${accountSlug}/subscription-status`,
      };
    case 'pending_activation':
      return {
        icon: ExclamationTriangleIcon,
        variant: 'warning' as const,
        titleKey: 'teams:pendingActivation.pendingActivationStatus.title',
        messageKey: 'teams:pendingActivation.pendingActivationStatus.message',
        ctaKey: 'teams:pendingActivation.pendingActivationStatus.cta',
        ctaHref: `/home/${accountSlug}/billing`,
      };
    case 'rejected':
      return {
        icon: CrossCircledIcon,
        variant: 'destructive' as const,
        titleKey: 'teams:pendingActivation.rejected.title',
        messageKey: 'teams:pendingActivation.rejected.message',
        ctaKey: 'teams:pendingActivation.rejected.cta',
        ctaHref: `/home/${accountSlug}/billing`,
      };
  }
}

async function PendingActivationPage({
  params,
  searchParams,
}: PendingActivationPageProps) {
  const [{ account }, resolvedSearchParams] = await Promise.all([
    params,
    searchParams,
  ]);

  const rawStatus = resolvedSearchParams.status;
  const status: SubscriptionStatus = isValidStatus(rawStatus) ? rawStatus : 'none';
  const statusMessage = resolvedSearchParams.message?.slice(0, 200);

  const client = getSupabaseServerClient();
  await requireUserInServerComponent();

  // Get account details
  const { data: accountData } = await client
    .from('accounts')
    .select('id, account_type')
    .eq('slug', account)
    .single();

  // Check if this account was created via admin invitation
  // (subscription request has auto_approved metadata)
  let isAdminInvited = false;
  if (accountData?.id) {
    const { data: subRequest } = await client
      .from('subscription_requests')
      .select('metadata')
      .eq('account_id', accountData.id)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    isAdminInvited = !!(subRequest?.metadata as any)?.auto_approved;
  }

  // Check if this is an LSP account with incomplete profile
  let showCompleteProfile = false;
  if (accountData?.account_type === 'lsp') {
    const { data: profile } = await client
      .from('lsp_profiles')
      .select('profile_complete')
      .eq('account_id', accountData.id)
      .single();

    showCompleteProfile = !profile?.profile_complete;
  }

  const config = isAdminInvited
    ? getAdminInvitedStatusConfig(status, account, showCompleteProfile)
    : getStatusConfig(status, account);
  const StatusIcon = config.icon;

  return (
    <>
      <TeamAccountLayoutPageHeader
        account={account}
        title={<Trans i18nKey={'teams:pendingActivation.title'} />}
        description={<Trans i18nKey={'teams:pendingActivation.subtitle'} />}
      />

      <PageBody>
        <div className="mx-auto flex min-h-[400px] max-w-2xl flex-col items-center justify-center">
          <div className="w-full space-y-6">
            <Alert variant={config.variant} className="border-2">
              <StatusIcon className="h-5 w-5" />
              <AlertTitle className="text-lg">
                <Trans i18nKey={config.titleKey} />
              </AlertTitle>
              <AlertDescription className="mt-3 space-y-4">
                <p className="text-base">
                  <Trans i18nKey={config.messageKey} />
                </p>

                {statusMessage && (
                  <p className="text-muted-foreground text-sm italic">
                    {statusMessage}
                  </p>
                )}

                <div className="pt-2">
                  <p className="font-medium mb-2">
                    <Trans
                      i18nKey={'teams:pendingActivation.contactTitle'}
                    />
                  </p>
                  <p className="text-muted-foreground">
                    <Trans
                      i18nKey={'teams:pendingActivation.contactEmail'}
                    />
                  </p>
                </div>
              </AlertDescription>
            </Alert>

            {showCompleteProfile && (
              <Alert className="border-2">
                <FileTextIcon className="h-5 w-5" />
                <AlertTitle className="text-lg">
                  <Trans i18nKey={'teams:pendingActivation.lspProfile.title'} />
                </AlertTitle>
                <AlertDescription className="mt-3 space-y-4">
                  <p className="text-base">
                    <Trans i18nKey={'teams:pendingActivation.lspProfile.message'} />
                  </p>
                  <Button asChild className="mt-4">
                    <Link href="/onboarding/lsp">
                      <Trans i18nKey={'teams:pendingActivation.lspProfile.cta'} />
                    </Link>
                  </Button>
                </AlertDescription>
              </Alert>
            )}

            <div className="flex justify-center gap-4 pt-4">
              {config.ctaHref !== '/home' && (
                <Button asChild variant="outline">
                  <Link href="/home">
                    <Trans i18nKey={'common:goToDashboard'} />
                  </Link>
                </Button>
              )}

              <Button asChild>
                <Link href={config.ctaHref}>
                  <Trans i18nKey={config.ctaKey} />
                </Link>
              </Button>
            </div>
          </div>
        </div>
      </PageBody>
    </>
  );
}

export default PendingActivationPage;
