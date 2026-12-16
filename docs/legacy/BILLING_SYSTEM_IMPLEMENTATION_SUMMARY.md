# Billing System Implementation Summary

## Overview
The billing system has been updated to support account-type specific pricing with database-driven configuration for team accounts (shipper and LSP).

## Implementation Details

### 1. Database-Driven Billing (Team Accounts)
- **Applies to**: Shipper and LSP accounts only
- **Source**: `pricing_tiers` table in database
- **Implementation**: `getDatabaseBillingConfig()` function
- **Features**:
  - Dynamic pricing updates without code deployment
  - Account-type specific plans and features
  - Support for regional pricing (future)
  - Fallback to static config if database fetch fails

### 2. Static Billing Configuration (Personal Accounts)
- **Applies to**: Personal accounts (`is_personal_account = true`)
- **Source**: `/config/billing.config.ts`
- **Reason**: Personal accounts don't have `account_type` and use generic pricing

### 3. Key Files Modified

#### Team Account Billing
- `/apps/web/app/home/[account]/billing/page.tsx`
  - Updated to use `getDatabaseBillingConfig(accountType)`
  - Passes billing config to checkout form

- `/apps/web/app/home/[account]/billing/_components/team-account-checkout-form.tsx`
  - Receives `billingConfig` as prop
  - Uses dynamic config for plan selection

#### Database Configuration
- `/apps/web/lib/billing/get-database-billing-config.ts`
  - Fetches pricing from `pricing_tiers` table
  - Transforms database records to billing config format
  - Includes fallback mechanism

#### Fallback Configurations
- `/apps/web/config/billing-shipper.config.ts` (fallback for shippers)
- `/apps/web/config/billing-lsp.config.ts` (fallback for LSPs)
- `/apps/web/config/billing.config.ts` (default/personal accounts)

### 4. Database Schema
```sql
pricing_tiers table:
- account_type: 'lsp' or 'shipper'
- display_name: Plan name
- monthly_price: Monthly subscription cost
- annual_price: Annual subscription cost
- features: JSON object with feature flags
- stripe_product_id: Stripe product ID
- stripe_price_monthly_id: Stripe monthly price ID
- stripe_price_annual_id: Stripe annual price ID
```

### 5. Pricing Display Consistency
- **Marketing Pricing Page** (`/pricing`): Uses database pricing
- **Account Billing Page** (`/home/[account]/billing`): Now uses database pricing
- **Result**: Consistent pricing display across the platform

## Usage Patterns

### Team Accounts (Shipper/LSP)
1. User navigates to billing page
2. System fetches account type from workspace
3. `getDatabaseBillingConfig()` queries pricing_tiers table
4. Dynamic pricing displayed based on account type
5. Falls back to static config if database unavailable

### Personal Accounts
1. User navigates to billing page
2. System uses static `billing.config.ts`
3. Generic pricing plans displayed

## Benefits
1. **No Code Deployment Required**: Update pricing via database
2. **Account-Type Specific**: Different pricing for shippers vs LSPs
3. **Consistency**: Same pricing shown on marketing and billing pages
4. **Flexibility**: Easy A/B testing and regional pricing support
5. **Reliability**: Fallback mechanism ensures billing always works

## Important Notes
1. Stripe IDs in database must match actual Stripe product/price IDs
2. Personal accounts continue using static configuration
3. Only team accounts (shipper/LSP) use database-driven pricing
4. The `account_type` field only exists for team accounts