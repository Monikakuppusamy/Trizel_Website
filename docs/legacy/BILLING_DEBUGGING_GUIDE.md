# Billing Configuration Debugging Guide

## Issue: Wrong Pricing Values Displayed

If you're seeing incorrect pricing values (e.g., $49.99, $99.99, $299.99 instead of database values), follow these steps:

## 1. Check Console Logs

The billing system has detailed logging. Check your server console for:

```
[TeamAccountBillingPage] Account details: {
  account: 'your-account-slug',
  accountId: 'uuid',
  accountType: 'shipper' // or 'lsp'
}

[getDatabaseBillingConfig] Query result: {
  accountType: 'shipper',
  tiersCount: 3,
  error: null,
  tiers: [...]
}
```

## 2. Common Issues and Solutions

### Issue: Database query returns no results
- **Symptom**: `tiersCount: 0` or `error` in logs
- **Cause**: No active pricing tiers in database
- **Solution**: Check that `pricing_tiers` table has records with:
  - `account_type` matching your account ('shipper' or 'lsp')
  - `is_active = true`

### Issue: Wrong column names
- **Symptom**: Error mentioning undefined columns
- **Fixed**: Code now uses `tier_name` instead of `internal_name`

### Issue: Missing Stripe IDs
- **Symptom**: Console shows `stripe_product_id: null`
- **Impact**: System will use tier_name as fallback
- **Solution**: Update pricing_tiers with actual Stripe IDs

## 3. Database Query to Check Pricing

Run this query to see what pricing data exists:

```sql
SELECT 
  account_type,
  tier_name,
  display_name,
  monthly_price,
  annual_price,
  is_active,
  stripe_product_id,
  stripe_price_monthly_id
FROM pricing_tiers
WHERE account_type = 'shipper' -- or 'lsp'
  AND is_active = true
ORDER BY sort_order;
```

## 4. Fallback Behavior

If database query fails, the system falls back to static config files:
- Shipper: `/config/billing-shipper.config.ts` ($49.99, $99.99, $299.99)
- LSP: `/config/billing-lsp.config.ts` ($29.99, $79.99, $199.99)
- Default: `/config/billing.config.ts` ($9.99, $19.99, $29.99)

## 5. Required Database Fields

The `pricing_tiers` table must have:
- `account_type`: 'shipper' or 'lsp'
- `tier_name`: e.g., 'starter', 'professional', 'enterprise'
- `display_name`: e.g., 'Starter', 'Professional', 'Enterprise'
- `monthly_price`: Decimal value (e.g., 1200.00)
- `annual_price`: Decimal value (e.g., 12000.00)
- `is_active`: true
- `features`: JSON object with feature flags

Optional but recommended:
- `stripe_product_id`: Actual Stripe product ID
- `stripe_price_monthly_id`: Actual Stripe price ID for monthly
- `stripe_price_annual_id`: Actual Stripe price ID for yearly
- `description`: Plan description text

## 6. Testing the Configuration

1. Navigate to `/home/[account]/billing`
2. Check browser console for any errors
3. Check server logs for the debug output
4. Verify the prices shown match database values

## 7. Migrations

Apply these migrations if needed:
- `20250723000003_add_description_to_pricing_tiers.sql` - Adds description column

```bash
cd apps/web
pnpm supabase migration up
```