# Database-Driven Billing Configuration

## Overview
The billing system now fetches pricing plans from the database (`pricing_tiers` table) instead of using hardcoded configuration files. This provides flexibility to update pricing without code changes.

## How It Works

### 1. Database Structure
Pricing information is stored in the `pricing_tiers` table with fields like:
- `account_type`: 'shipper' or 'lsp'
- `display_name`: Plan name (e.g., "Starter", "Professional")
- `monthly_price`: Monthly subscription cost
- `annual_price`: Annual subscription cost
- `features`: JSON object with feature flags
- `stripe_product_id`: Stripe product ID
- `stripe_price_monthly_id`: Stripe monthly price ID
- `stripe_price_annual_id`: Stripe annual price ID

### 2. Dynamic Loading
The `getDatabaseBillingConfig()` function:
1. Queries the `pricing_tiers` table for the specific account type
2. Transforms database records into the billing config format
3. Falls back to static config files if database fetch fails

### 3. Integration Points
- **Billing Page** (`/home/[account]/billing`): Shows pricing plans from database
- **Pricing Page** (`/pricing`): Already uses database-driven pricing
- **Checkout Form**: Uses the database config for plan selection

## Benefits

1. **No Code Deployment Required**: Update pricing by modifying database records
2. **A/B Testing**: Test different price points without code changes
3. **Regional Pricing**: Future support for location-based pricing
4. **Instant Updates**: Changes reflect immediately without build/deploy

## Fallback Mechanism

If database fetch fails, the system falls back to static config files:
- `/config/billing-shipper.config.ts` for shippers
- `/config/billing-lsp.config.ts` for LSPs
- `/config/billing.config.ts` as default

## Managing Pricing

To update pricing:
1. Modify records in the `pricing_tiers` table
2. Ensure `is_active = true` for visible plans
3. Update Stripe product/price IDs accordingly
4. Changes appear immediately on billing pages

## Important Notes

1. **Stripe IDs**: Ensure database `stripe_price_*_id` fields match actual Stripe price IDs
2. **Features**: Features in the JSON field should match the feature mapping in the code
3. **Sort Order**: Use `sort_order` field to control plan display order