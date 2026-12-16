# Account-Type Specific Billing Implementation

## Overview
This document describes how the billing system shows different pricing plans based on account type (Shipper vs LSP).

## Problem Statement
Previously, all accounts (shippers and LSPs) saw the same generic pricing plans ($9.99, $19.99, $29.99) which didn't reflect the different value propositions and features for each account type.

## Solution Implemented

### 1. Account-Type Specific Billing Configurations

Created separate billing configuration files:

#### Shipper Billing (`/apps/web/config/billing-shipper.config.ts`)
- **Starter**: $49.99/month - For small to medium shippers
- **Professional**: $99.99/month - For growing operations
- **Enterprise**: $299.99/month - For large-scale operations

Features include:
- Vendor management (varying limits by tier)
- Invoice validation
- Spend analytics
- ERP integrations (higher tiers)

#### LSP Billing (`/apps/web/config/billing-lsp.config.ts`)
- **Starter**: $29.99/month - For independent freight forwarders
- **Growth**: $79.99/month - For growing logistics providers
- **Enterprise**: $199.99/month - For established freight forwarders

Features include:
- Customer management
- Subcontractor management
- Rate card management
- RFQ handling
- Multi-currency support (higher tiers)

### 2. Dynamic Billing Configuration Loading

Created a utility function to load the appropriate billing config:
- **File**: `/apps/web/lib/billing/get-billing-config.ts`
- **Function**: `getBillingConfigByAccountType(accountType)`

This function returns:
- Shipper config for `account_type = 'shipper'`
- LSP config for `account_type = 'lsp'`
- Default config for personal accounts or unknown types

### 3. Updated Billing Pages

#### Team Account Billing Page
- **File**: `/apps/web/app/home/[account]/billing/page.tsx`
- Loads account type from workspace data
- Uses account-type specific billing config
- Passes account type to checkout form

#### Team Account Checkout Form
- **File**: `/apps/web/app/home/[account]/billing/_components/team-account-checkout-form.tsx`
- Receives account type as prop
- Uses appropriate billing config for PlanPicker component
- Shows correct pricing based on account type

## Usage

When a user visits their billing page:
1. System determines account type from the database
2. Appropriate billing configuration is loaded
3. PlanPicker component displays account-type specific plans
4. User sees relevant pricing and features for their business type

## Important Notes

### Stripe Price IDs
The billing configurations use placeholder Stripe price IDs. Before deploying to production:
1. Create the actual products and prices in your Stripe dashboard
2. Update the price IDs in the configuration files
3. Ensure the IDs match between Stripe and your configs

### Database Pricing (Alternative Approach)
The system also supports database-driven pricing through the `pricing_tiers` table, which is used by the marketing pricing page. This approach offers more flexibility for:
- Dynamic pricing updates without code changes
- A/B testing different price points
- Regional pricing variations

## Testing

To test the implementation:
1. Create a shipper account and navigate to billing
2. Verify shipper-specific plans are shown
3. Create an LSP account and navigate to billing
4. Verify LSP-specific plans are shown
5. Check that personal accounts show default pricing

## Future Enhancements

1. **Regional Pricing**: Add support for different pricing by region
2. **Usage-Based Pricing**: Implement metered billing for certain features
3. **Custom Enterprise Quotes**: Add workflow for custom pricing requests
4. **Promotional Pricing**: Support discount codes and special offers