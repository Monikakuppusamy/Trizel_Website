import { notFound } from 'next/navigation';

import { withI18n } from '~/lib/i18n/with-i18n';

import { getCustomerDetails } from '../_lib/server/get-customer-details';
import { CustomerDetailsView } from './_components/customer-details-view';
import { requireAccountType } from '../../_lib/server/require-account-type';

interface CustomerDetailsPageProps {
  // TRZ-358 · Next.js 16 passes the route parameters as a Promise.
  params: Promise<{
    account: string;
    id: string;
  }>;
}

async function CustomerDetailsPage({ params }: CustomerDetailsPageProps) {
  const { account: accountSlug, id: customerId } = await params;
  
  // Load workspace and verify access
  const { account } = await requireAccountType(accountSlug, 'lsp');
  
  // Get customer details with RBAC check
  const customer = await getCustomerDetails(account.id, customerId);
  
  if (!customer) {
    notFound();
  }

  return <CustomerDetailsView customer={customer} accountSlug={accountSlug} />;
}

export default withI18n(CustomerDetailsPage);