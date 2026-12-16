import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { AppBreadcrumbs } from '@kit/ui/app-breadcrumbs';
import { PageBody } from '@kit/ui/page';
import { Trans } from '@kit/ui/trans';

import { InvoiceDashboard } from './_components/invoice-dashboard';
import { LspInvoiceDashboard } from './_components/lsp-invoice-dashboard';
import { InvoiceListPagingSchema } from './_lib/invoice-list-paging';
import { getInvoiceDashboardData } from './_lib/server/invoice-queries';
import { getLspInvoices } from './_lib/server/lsp-invoices.loader';
import { TeamAccountLayoutPageHeader } from '../_components/team-account-layout-page-header';

interface InvoicesPageProps {
  params: Promise<{
    account: string;
  }>;
  // TRZ-523: `?page=` pages the LSP invoice list.
  searchParams: Promise<{
    page?: string | string[];
  }>;
}

export default async function InvoicesPage(props: InvoicesPageProps) {
  const { account: accountSlug } = await props.params;
  const { page: pageParam } = await props.searchParams;
  const client = getSupabaseServerClient();

  // Get account with account_type
  const { data: account } = await client
    .from('accounts')
    .select('id, name, slug, account_type')
    .eq('slug', accountSlug)
    .single();

  if (!account) {
    throw new Error('Account not found');
  }

  const isLspAccount = account.account_type === 'lsp';

  // Get appropriate data based on account type
  if (isLspAccount) {
    // LSP accounts see their assigned tasks and vendor relationship invoices
    const lspData = await getLspInvoices(account.id, {
      includeAllFromVendorRelationships: true,
      // A page that does not parse (missing, repeated, not a number) is page 1.
      paging: InvoiceListPagingSchema.pick({ page: true }).parse({ page: pageParam }),
    });

    return (
      <>
        <TeamAccountLayoutPageHeader
          account={accountSlug}
          title="Invoice Tasks"
          description={<AppBreadcrumbs />}
        />

        <PageBody>
          <LspInvoiceDashboard
            accountId={account.id}
            accountSlug={account.slug || ''}
            accountName={account.name}
            initialData={lspData}
          />
        </PageBody>
      </>
    );
  }

  // Shipper accounts see the full invoice management dashboard
  const dashboardData = await getInvoiceDashboardData(account.id);

  return (
    <>
      <TeamAccountLayoutPageHeader
        account={accountSlug}
        title="Invoice Management"
        description={<AppBreadcrumbs />}
      />

      <PageBody>
        <InvoiceDashboard
          accountId={account.id}
          accountSlug={account.slug || ''}
          accountName={account.name}
          initialData={dashboardData}
        />
      </PageBody>
    </>
  );
}

export async function generateMetadata(props: InvoicesPageProps) {
  return {
    title: 'Invoice Management',
    description: 'Manage and audit freight invoices',
  };
}
