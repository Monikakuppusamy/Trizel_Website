import { BillingConfig } from '@kit/billing';
import { Database } from '@kit/supabase/database';

import defaultBillingConfig from '~/config/billing.config';
import shipperBillingConfig from '~/config/billing-shipper.config';
import lspBillingConfig from '~/config/billing-lsp.config';

/**
 * Get the appropriate billing configuration based on account type
 * @param accountType - The type of account (shipper, lsp, or null for personal)
 * @returns The billing configuration for the account type
 */
export function getBillingConfigByAccountType(
  accountType: string | null
): BillingConfig {
  switch (accountType) {
    case 'shipper':
      return shipperBillingConfig;
    case 'lsp':
      return lspBillingConfig;
    default:
      // For personal accounts or unknown types, use default config
      return defaultBillingConfig;
  }
}

/**
 * Get billing config with fallback to default if account type config doesn't exist
 */
export function getSafeBillingConfig(
  accountType: string | null
): BillingConfig {
  try {
    return getBillingConfigByAccountType(accountType);
  } catch (error) {
    console.warn(
      `Failed to load billing config for account type ${accountType}, falling back to default`,
      error
    );
    return defaultBillingConfig;
  }
}