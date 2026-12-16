import { Suspense } from 'react';
import { ExclamationTriangleIcon } from '@radix-ui/react-icons';
import { z } from 'zod';

import { PlanSchema, ProductSchema } from '@kit/billing';
import { resolveProductPlan } from '@kit/billing-gateway';
import {
  CurrentLifetimeOrderCard,
  CurrentSubscriptionCard,
} from '@kit/billing-gateway/components';
import { Alert, AlertDescription, AlertTitle } from '@kit/ui/alert';
import { AppBreadcrumbs } from '@kit/ui/app-breadcrumbs';
import { Button } from '@kit/ui/button';
import { PageBody } from '@kit/ui/page';
import { Trans } from '@kit/ui/trans';
import { cn } from '@kit/ui/utils';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@kit/ui/tabs';
import Link from 'next/link';
import { Spinner } from '@kit/ui/spinner';

import billingConfig from '~/config/billing.config';
import { getDatabaseBillingConfig } from '~/lib/billing/get-database-billing-config';
import { createI18nServerInstance } from '~/lib/i18n/i18n.server';

// local imports
import { TeamAccountLayoutPageHeader } from '../_components/team-account-layout-page-header';
import { loadTeamAccountBillingPage } from '../_lib/server/team-account-billing-page.loader';
import { loadTeamWorkspace } from '../_lib/server/team-account-workspace.loader';
import { TeamAccountCheckoutForm } from './_components/team-account-checkout-form';
import { UsageDashboard } from './_components/usage-dashboard';
import { UsageAlertsConfig } from './_components/usage-alerts-config';
import { PendingSubscriptionRequest } from './_components/pending-subscription-request';
import { ApprovedSubscriptionCard } from './_components/approved-subscription-card';
import { ActivatedSubscriptionCard } from './_components/activated-subscription-card';
import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { EnhancedSubscriptionCard } from './_components/enhanced-subscription-card';
import { DelayedUsageDashboard } from './_components/delayed-usage-dashboard';
import { DelayedCustomerUsageDashboard } from './_components/delayed-customer-usage-dashboard';

interface TeamAccountBillingPageProps {
  params: Promise<{ account: string }>;
}

export const generateMetadata = async () => {
  const i18n = await createI18nServerInstance();
  const title = i18n.t('teams:billing.pageTitle');

  return {
    title,
  };
};

async function TeamAccountBillingPage({ params }: TeamAccountBillingPageProps) {
  try {
    // Initialize i18n
    await createI18nServerInstance();
    
    const account = (await params).account;
    
    // Load data in the page component
    const workspace = await loadTeamWorkspace(account);
    const accountId = workspace.account.id;
    const accountType = workspace.account.account_type;

    console.log('[TeamAccountBillingPage] Account details:', {
      account,
      accountId,
      accountType,
    });

    // Load all data before rendering
    const accountBillingConfig = await getDatabaseBillingConfig(accountType);
    console.log('[TeamAccountBillingPage] Billing config loaded');

    const [data, customerId] = await loadTeamAccountBillingPage(accountId);
    console.log('[TeamAccountBillingPage] Billing data loaded:', { hasData: !!data, customerId });

    const client = getSupabaseServerClient();
    
    const [subscriptionRequestResult, availablePlansResult] = await Promise.all([
      client
        .from('subscription_requests')
        .select(`
          *,
          pricing_tier:pricing_tiers!pricing_tier_id(
            display_name,
            monthly_price,
            annual_price
          )
        `)
        .eq('account_id', accountId)
        .in('status', ['pending', 'approved', 'activated'])
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle(),
      
      client
        .from('pricing_tiers')
        .select('*')
        .eq('account_type', accountType)
        .eq('is_active', true)
        .order('monthly_price', { ascending: true })
    ]);

    const subscriptionRequest = subscriptionRequestResult.error ? null : subscriptionRequestResult.data;
    const availablePlans = availablePlansResult.error ? [] : (availablePlansResult.data || []);

    console.log('[TeamAccountBillingPage] Subscription request loaded:', { 
      hasRequest: !!subscriptionRequest, 
      status: subscriptionRequest?.status 
    });
    console.log('[TeamAccountBillingPage] Available plans loaded:', { count: availablePlans.length });

    let productPlan: {
      product: ProductSchema;
      plan: z.infer<typeof PlanSchema>;
    } | null = null;

    if (data && accountBillingConfig) {
      const firstLineItem = data.items[0];
      if (firstLineItem) {
        try {
          productPlan = await resolveProductPlan(
            accountBillingConfig,
            firstLineItem.variant_id,
            data.currency,
          );
        } catch (error) {
          console.error('[TeamAccountBillingPage] Failed to resolve product plan:', error);
        }
      }
    }

    // Pass all data to a non-async component
    return (
      <BillingPageContent 
        account={account}
        workspace={workspace}
        accountId={accountId}
        accountType={accountType}
        accountBillingConfig={accountBillingConfig}
        data={data}
        customerId={customerId as any}
        subscriptionRequest={subscriptionRequest}
        availablePlans={availablePlans}
        productPlan={productPlan}
      />
    );
  } catch (error) {
    console.error('[TeamAccountBillingPage] Error loading billing page:', error);
    return (
      <div className="p-6">
        <Alert variant="destructive">
          <ExclamationTriangleIcon className="h-4 w-4" />
          <AlertTitle>Error Loading Billing Page</AlertTitle>
          <AlertDescription>
            There was an error loading the billing information. Please try refreshing the page.
          </AlertDescription>
        </Alert>
      </div>
    );
  }
}

function BillingPageContent({ 
  account, 
  workspace, 
  accountId, 
  accountType,
  accountBillingConfig,
  data,
  customerId,
  subscriptionRequest,
  availablePlans,
  productPlan
}: {
  account: string;
  workspace: any;
  accountId: string;
  accountType: any;
  accountBillingConfig: any;
  data: any;
  customerId: string | null | undefined;
  subscriptionRequest: any;
  availablePlans: any[];
  productPlan: {
    product: ProductSchema;
    plan: z.infer<typeof PlanSchema>;
  } | null;
}) {

  const canManageBilling =
    workspace.account.permissions.includes('billing.manage');

  const renderCheckout = () => {
    if (!canManageBilling) {
      return <CannotManageBillingAlert />;
    }

    if (!accountBillingConfig) {
      return (
        <Alert variant="destructive">
          <ExclamationTriangleIcon className="h-4 w-4" />
          <AlertTitle>Billing Configuration Error</AlertTitle>
          <AlertDescription>
            Unable to load billing configuration. Please refresh the page or contact support.
          </AlertDescription>
        </Alert>
      );
    }

    return (
      <TeamAccountCheckoutForm
        customerId={customerId as any}
        accountId={accountId}
        accountType={accountType}
        billingConfig={accountBillingConfig}
      />
    );
  };


  return (
    <>
      <TeamAccountLayoutPageHeader
        account={account}
        title={<Trans i18nKey={'common:routes.billing'} />}
        description={<AppBreadcrumbs />}
      />

      <PageBody>
        <Tabs defaultValue="usage" className="w-full">
          <TabsList className="grid w-full grid-cols-3">
            <TabsTrigger value="usage">
              <Trans i18nKey={'teams:usage.title'} />
            </TabsTrigger>
            <TabsTrigger value="billing">
              <Trans i18nKey={'teams:billing.title'} />
            </TabsTrigger>
            <TabsTrigger value="alerts">
              <Trans i18nKey={'teams:alerts.title'} />
            </TabsTrigger>
          </TabsList>

          <TabsContent value="usage" className="mt-6 space-y-8">
            {/* Usage Overview */}
            <div>
              <DelayedUsageDashboard accountId={accountId} delay={1000} />
            </div>

            {/* Detailed Usage Analytics */}
            <div>
              <DelayedCustomerUsageDashboard accountSlug={account} delay={2000} />
            </div>
          </TabsContent>

          <TabsContent value="billing" className="mt-6">
            <div className="space-y-4">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-2xl font-semibold">
                  <Trans i18nKey={'billing:billingInformation'} />
                </h2>
                {canManageBilling && (
                  <Button asChild variant="outline" size="sm">
                    <Link href={`/home/${account}/subscription-status`}>
                      <Trans i18nKey={'teams:subscription.status.title'} />
                    </Link>
                  </Button>
                )}
              </div>
              <div
                className={cn(`flex w-full flex-col space-y-4`, {
                  'max-w-2xl': data,
                })}
              >
                {subscriptionRequest?.status === 'pending' && (
                  <PendingSubscriptionRequest 
                    request={{
                      ...subscriptionRequest,
                      plan_interval: (subscriptionRequest.plan_interval as 'month' | 'year') || 'month',
                      metadata: (subscriptionRequest.metadata as any) || { planName: '', price: 0 }
                    }} 
                  />
                )}
                {subscriptionRequest?.status === 'approved' && (
                  <ApprovedSubscriptionCard 
                    request={{
                      ...subscriptionRequest,
                      plan_interval: (subscriptionRequest.plan_interval as 'month' | 'year') || 'month',
                      metadata: (subscriptionRequest.metadata as any) || { planName: '', price: 0 },
                      pricing_tier: subscriptionRequest.pricing_tier ? {
                        ...subscriptionRequest.pricing_tier,
                        monthly_price: subscriptionRequest.pricing_tier.monthly_price || 0,
                        annual_price: subscriptionRequest.pricing_tier.annual_price || 0
                      } : undefined
                    }} 
                  />
                )}
                {subscriptionRequest?.status === 'activated' && (
                  <ActivatedSubscriptionCard 
                    request={{
                      ...subscriptionRequest,
                      plan_interval: (subscriptionRequest.plan_interval as 'month' | 'year') || 'month',
                      metadata: (subscriptionRequest.metadata as any) || { planName: '', price: 0 },
                      pricing_tier: subscriptionRequest.pricing_tier ? {
                        ...subscriptionRequest.pricing_tier,
                        monthly_price: subscriptionRequest.pricing_tier.monthly_price || 0,
                        annual_price: subscriptionRequest.pricing_tier.annual_price || 0
                      } : undefined
                    }} 
                  />
                )}
                
                {!subscriptionRequest && !data && renderCheckout()}
                
                {/* Only show subscription card if no subscription request is active */}
                {!subscriptionRequest && data && productPlan && productPlan.product && productPlan.plan && 'active' in data && (
                  <EnhancedSubscriptionCard
                    subscription={data}
                    product={productPlan.product}
                    plan={productPlan.plan}
                    accountId={accountId}
                    accountSlug={account}
                    accountType={accountType}
                                          availablePlans={availablePlans}
                    canManageBilling={canManageBilling}
                  />
                )}
                
                {!subscriptionRequest && data && productPlan && productPlan.product && productPlan.plan && !('active' in data) && (
                  <CurrentLifetimeOrderCard
                    order={data}
                    product={productPlan.product}
                    plan={productPlan.plan}
                  />
                )}
              </div>
            </div>
          </TabsContent>

          <TabsContent value="alerts" className="mt-6">
            {/* Usage Alerts Configuration */}
            {canManageBilling ? (
              <div>
                <h2 className="text-2xl font-semibold mb-4">
                  <Trans i18nKey={'teams:alerts.configTitle'} />
                </h2>
                <UsageAlertsConfig accountId={accountId} />
              </div>
            ) : (
              <CannotManageBillingAlert />
            )}
          </TabsContent>
        </Tabs>
      </PageBody>
    </>
  );
}

export default TeamAccountBillingPage;

function CannotManageBillingAlert() {
  return (
    <Alert variant={'warning'}>
      <ExclamationTriangleIcon className={'h-4'} />

      <AlertTitle>
        <Trans i18nKey={'billing:cannotManageBillingAlertTitle'} />
      </AlertTitle>

      <AlertDescription>
        <Trans i18nKey={'billing:cannotManageBillingAlertDescription'} />
      </AlertDescription>
    </Alert>
  );
}
