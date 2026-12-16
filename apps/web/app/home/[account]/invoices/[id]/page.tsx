import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { AppBreadcrumbs } from '@kit/ui/app-breadcrumbs';
import { PageBody } from '@kit/ui/page';

import { InvoiceDetailView } from './_components/invoice-detail-view';
import { InvoiceDetailWrapper } from './_components/invoice-detail-wrapper';
import { getInvoiceById, getInvoiceByIdForLsp } from '../_lib/server/invoice-queries';
import { canLspAccessInvoice } from '../_lib/server/lsp-invoices.loader';
import { TeamAccountLayoutPageHeader } from '../../_components/team-account-layout-page-header';

interface InvoiceDetailPageProps {
  params: Promise<{ account: string; id: string }>;
}

export default async function InvoiceDetailPage(props: InvoiceDetailPageProps) {
  const { account: accountSlug, id: invoiceId } = await props.params;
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
  let invoiceDetail;
  let isLspViewing = false;

  if (isLspAccount) {
    // For LSP accounts, verify they have access to this invoice
    const hasAccess = await canLspAccessInvoice(account.id, invoiceId);

    if (!hasAccess) {
      throw new Error('Invoice not found or access denied');
    }

    // Fetch invoice without account restriction (LSP is viewing shipper's invoice)
    invoiceDetail = await getInvoiceByIdForLsp(invoiceId);
    isLspViewing = true;
  } else {
    // For shipper accounts, use standard fetch with account restriction
    invoiceDetail = await getInvoiceById(invoiceId, account.id);
  }

  if (!invoiceDetail) {
    throw new Error('Invoice not found');
  }

  return (
    <>
      <TeamAccountLayoutPageHeader
        account={accountSlug}
        title={`Invoice ${invoiceDetail.invoice_number}`}
        description={<AppBreadcrumbs />}
      />

      <PageBody>
        <InvoiceDetailWrapper>
          <InvoiceDetailView
            accountSlug={accountSlug}
            invoiceDetail={invoiceDetail}
            isLspViewing={isLspViewing}
          />
        </InvoiceDetailWrapper>
      </PageBody>
    </>
  );
}

export async function generateMetadata(props: InvoiceDetailPageProps) {
  const { id: invoiceId } = await props.params;
  
  return {
    title: `Invoice ${invoiceId}`,
    description: 'View and manage invoice details',
  };
}
