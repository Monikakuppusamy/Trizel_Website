import { notFound, redirect } from 'next/navigation';

import { SitePageHeader } from '~/(marketing)/_components/site-page-header';
import featureFlagsConfig from '~/config/feature-flags.config';
import pathsConfig from '~/config/paths.config';
import { createI18nServerInstance } from '~/lib/i18n/i18n.server';
import { withI18n } from '~/lib/i18n/with-i18n';
import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { isSuperAdmin } from '@kit/admin';
import { PricingComparison } from './_components/pricing-comparison';

export const generateMetadata = async () => {
  const { t } = await createI18nServerInstance();

  return {
    title: t('marketing:pricing'),
  };
};

async function PricingPage() {
  // Check if pricing is enabled
  if (!featureFlagsConfig.enablePricing) {
    notFound();
  }

  // Check if user is authenticated (temporary - remove when ready to make public)
  const client = getSupabaseServerClient();
  const { data: { user } } = await client.auth.getUser();

  if (!user) {
    redirect('/auth/sign-in?next=/pricing');
  }

  const { t } = await createI18nServerInstance();

  // Determine user's pricing view based on their role
  let pricingView: 'shipper' | 'lsp' | 'both' = 'both';
  
  // Check if user is super admin
  const isAdmin = await isSuperAdmin(client);
  
  if (!isAdmin) {
    // Get all accounts where user is a member (owner or team member)
    const { data: memberAccounts } = await client
      .from('accounts_memberships')
      .select('account_role, account:accounts!inner(id, account_type, is_personal_account)')
      .eq('user_id', user.id);
    
    // Check if user is backoffice member in any account
    const isBackOffice = memberAccounts?.some(membership => 
      ['backoffice_admin', 'backoffice_member'].includes(membership.account_role)
    );
    
    if (!isBackOffice) {
      // First check if user is a customer in an LSP account or vendor in a shipper account
      const isCustomerInLSP = memberAccounts?.some(m => 
        m.account_role === 'customer' && 
        m.account?.account_type === 'lsp' && 
        !m.account.is_personal_account
      );
      
      const isVendorInShipper = memberAccounts?.some(m => 
        m.account_role === 'vendor' && 
        m.account?.account_type === 'shipper' && 
        !m.account.is_personal_account
      );
      
      // If user is a customer in LSP, show only shipper pricing
      if (isCustomerInLSP) {
        pricingView = 'shipper';
      } 
      // If user is a vendor in shipper, show only LSP pricing
      else if (isVendorInShipper) {
        pricingView = 'lsp';
      } 
      // Otherwise, check regular team account membership
      else {
        // Get user's team accounts (not personal accounts) excluding customer/vendor roles
        const teamAccounts = memberAccounts?.filter(m => 
          m.account && 
          !m.account.is_personal_account && 
          !['customer', 'vendor'].includes(m.account_role)
        ) || [];
        
        const hasShipperAccount = teamAccounts.some(m => 
          m.account?.account_type === 'shipper'
        );
        const hasLSPAccount = teamAccounts.some(m => 
          m.account?.account_type === 'lsp'
        );
        
        // Determine pricing view based on owned/member accounts
        if (hasShipperAccount && !hasLSPAccount) {
          pricingView = 'shipper';
        } else if (hasLSPAccount && !hasShipperAccount) {
          pricingView = 'lsp';
        } else if (!hasShipperAccount && !hasLSPAccount) {
          // User has no team accounts - check if they're a vendor or customer via relationships
          
          // Check if user's personal account is a vendor
          const { data: vendorRelationships } = await client
            .from('vendor_relationships')
            .select('id')
            .eq('vendor_account_id', user.id)
            .limit(1);
          
          // Check if user's personal account is a customer
          const { data: customerRelationships } = await client
            .from('customer_relationships')
            .select('id')
            .eq('customer_account_id', user.id)
            .limit(1);
          
          const isVendor = vendorRelationships && vendorRelationships.length > 0;
          const isCustomer = customerRelationships && customerRelationships.length > 0;
          
          if (isCustomer && !isVendor) {
            pricingView = 'shipper';
          } else if (isVendor && !isCustomer) {
            pricingView = 'lsp';
          }
        }
        // If user has both types of accounts, default to showing both
      }
    }
  }

  return (
    <div className={'flex flex-col space-y-8'}>
      <SitePageHeader
        title={t('marketing:pricing')}
        subtitle={t('marketing:pricingSubtitle')}
      />

      <div className={'w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-8 xl:pb-16'}>
        <PricingComparison defaultView={pricingView} />
      </div>
    </div>
  );
}

export default withI18n(PricingPage);
