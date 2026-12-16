import { use } from 'react';

import { PageBody, PageHeader } from '@kit/ui/page';

import { VendorOnboardingWrapper } from './_components/vendor-onboarding-wrapper';
import { requireAccountType } from '../_lib/server/require-account-type';

interface VendorOnboardingPageProps {
  params: Promise<{ account: string }>;
  searchParams: Promise<{ relationshipId?: string }>;
}

function VendorOnboardingPage({ params, searchParams }: VendorOnboardingPageProps) {
  const account = use(params).account;
  use(requireAccountType(account, 'shipper'));
  const { relationshipId } = use(searchParams);
  
  return (
    <>
      <PageHeader
        title="Complete Your Vendor Profile"
        description="Please provide your company information to complete the onboarding process"
      />
      
      <PageBody>
        <VendorOnboardingWrapper 
          accountSlug={account}
          relationshipId={relationshipId}
        />
      </PageBody>
    </>
  );
}

export default VendorOnboardingPage;