import { BillingConfig, createBillingSchema } from '@kit/billing';
import { Database } from '@kit/supabase/database';
import { getSupabaseServerClient } from '@kit/supabase/server-client';

import defaultBillingConfig from '~/config/billing.config';

/**
 * Fetch billing configuration from database pricing_tiers table
 * @param accountType - The type of account (shipper, lsp)
 * @returns Billing configuration from database or fallback to code config
 */
export async function getDatabaseBillingConfig(
  accountType: string | null
): Promise<BillingConfig> {
  if (!accountType) {
    return defaultBillingConfig;
  }

  try {
    const client = getSupabaseServerClient();
    
    // Fetch pricing tiers from database
    const { data: tiers, error } = await client
      .from('pricing_tiers')
      .select('*')
      .eq('account_type', accountType)
      .eq('is_active', true)
      .order('sort_order', { ascending: true });

    if (error || !tiers || tiers.length === 0) {
      // Fall back to static config
      const { getBillingConfigByAccountType } = await import('./get-billing-config');
      return getBillingConfigByAccountType(accountType);
    }

    // Transform database tiers to billing config format
    const products = tiers.map((tier: any) => {
      // Generate a default description based on tier name if not provided
      const defaultDescription = `${tier.display_name} plan for ${accountType === 'shipper' ? 'shippers' : 'LSPs'}`;
      
      const product = {
        id: tier.stripe_product_id || tier.tier_name,
        name: tier.display_name,
        description: tier.description || defaultDescription, // Use description from DB or generate default
        currency: 'USD',
        badge: tier.is_popular ? 'Most Popular' : undefined,
        highlighted: tier.is_popular,
        plans: [
          {
            name: `${tier.display_name} Monthly`,
            id: tier.stripe_price_monthly_id || `${tier.tier_name}-monthly`,
            paymentType: 'recurring' as const,
            interval: 'month' as const,
            lineItems: [
              {
                id: tier.stripe_price_monthly_id || `price_${tier.tier_name}_monthly`,
                name: 'Base',
                cost: Number(tier.monthly_price),
                type: 'flat' as const,
              },
            ],
          },
          {
            name: `${tier.display_name} Yearly`,
            id: tier.stripe_price_annual_id || `${tier.tier_name}-yearly`,
            paymentType: 'recurring' as const,
            interval: 'year' as const,
            lineItems: [
              {
                id: tier.stripe_price_annual_id || `price_${tier.tier_name}_yearly`,
                name: 'Base',
                cost: Number(tier.annual_price),
                type: 'flat' as const,
              },
            ],
          },
        ],
        features: extractFeatures(tier.features),
      };
      
      return product;
    });

    const billingConfig = createBillingSchema({
      provider: process.env.NEXT_PUBLIC_BILLING_PROVIDER as any,
      products: products as any,
    });

    return billingConfig;
  } catch (error) {
    console.error('Error loading database billing config:', error);
    // Fall back to static config
    const { getBillingConfigByAccountType } = await import('./get-billing-config');
    return getBillingConfigByAccountType(accountType);
  }
}

/**
 * Extract features from database JSON to array format
 */
function extractFeatures(features: any): string[] {
  if (!features || typeof features !== 'object') {
    return ['Full platform access']; // Default feature if none specified
  }

  const featureList: string[] = [];
  
  // Common features mapping
  const featureDescriptions: Record<string, string> = {
    email_support: 'Email Support',
    phone_support: 'Phone Support',
    priority_support: 'Priority Support',
    basic_dashboard: 'Basic Dashboard',
    standard_reporting: 'Standard Reporting',
    advanced_reporting: 'Advanced Reporting',
    invoice_validation: 'Invoice Validation',
    cost_optimization: 'Cost Optimization',
    api_access: 'API Access',
    advanced_analytics: 'Advanced Analytics',
    spend_analytics: 'Spend Analytics',
    erp_integrations: 'ERP Integrations',
    custom_integrations: 'Custom Integrations',
    dedicated_csm: 'Dedicated Customer Success Manager',
  };

  // Add features that are true
  Object.entries(features).forEach(([key, value]) => {
    if (value === true && featureDescriptions[key]) {
      featureList.push(featureDescriptions[key]);
    }
  });

  // Add custom feature descriptions from included_* fields if they exist
  if (features.included_users) {
    featureList.push(`${features.included_users} users`);
  }
  if (features.included_monthly_invoices) {
    featureList.push(`${features.included_monthly_invoices.toLocaleString()} invoices/month`);
  }
  if (features.included_lsp_connections) {
    featureList.push(`${features.included_lsp_connections} LSP connections`);
  }

  // Ensure at least one feature is returned
  if (featureList.length === 0) {
    featureList.push('Full platform access');
  }

  return featureList;
}