# Pricing Tier Management Documentation

## Overview
This document describes the database-driven pricing system that replaces hardcoded pricing values with dynamic, account-type-specific pricing tiers.

## Database Schema

### pricing_tiers Table
Stores all pricing plans for different account types.

```sql
- id: UUID (Primary Key)
- account_type: TEXT ('shipper' | 'lsp')
- tier_name: TEXT (Unique identifier, e.g., 'shipper_starter')
- display_name: TEXT (User-friendly name)
- description: TEXT
- monthly_price: NUMERIC
- annual_price: NUMERIC
- features: TEXT[] (Array of feature descriptions)
- stripe_product_id: TEXT (Optional - for Stripe integration)
- stripe_price_monthly_id: TEXT (Optional)
- stripe_price_annual_id: TEXT (Optional)
- is_active: BOOLEAN
- is_popular: BOOLEAN (For UI highlighting)
- sort_order: INTEGER (Display order)
- metadata: JSONB (Additional configuration)
```

## Implementation

### Billing Configuration
The system dynamically loads pricing based on account type using:
`/apps/web/lib/billing/get-database-billing-config.ts`

Key features:
- Fetches active pricing tiers from database
- Transforms to billing config format
- Provides default features if none specified
- Supports both monthly and yearly pricing

### Usage Examples

#### 1. User Billing Page
```typescript
// In billing page
const accountType = workspace.account.account_type; // 'shipper' or 'lsp'
const billingConfig = await getDatabaseBillingConfig(accountType);
```

#### 2. Marketing Pricing Page
The public pricing page shows pricing for both account types with separate sections.

## Pricing Examples

### Shipper Pricing Tiers
1. **Starter** - $1,200/month
2. **Professional** - $3,500/month (Popular)
3. **Enterprise Standard** - $12,000/month
4. **Enterprise Plus** - $20,000/month

### LSP Pricing Tiers
1. **Basic** - $500/month
2. **Standard** - $1,500/month (Popular)
3. **Professional** - $3,000/month
4. **Enterprise** - Custom pricing

## Admin Management

### Creating/Editing Pricing Tiers
1. Use database migrations or direct SQL
2. Future: Admin UI for pricing management

### Example SQL
```sql
-- Add new pricing tier
INSERT INTO pricing_tiers (
  account_type,
  tier_name,
  display_name,
  description,
  monthly_price,
  annual_price,
  features,
  is_active,
  is_popular,
  sort_order
) VALUES (
  'shipper',
  'shipper_custom',
  'Custom Plan',
  'Tailored for your specific needs',
  25000,
  255000,
  ARRAY['Custom features', 'Dedicated support', 'SLA'],
  true,
  false,
  5
);
```

## Integration Points

### 1. Account Creation
When admins create accounts, they can pre-assign pricing tiers:
- Form loads pricing options based on account type
- Creates auto-approved subscription request
- User sees pre-selected plan on first login

### 2. Subscription Requests
- Users see pricing specific to their account type
- Pricing tier ID stored with subscription request
- Admin sees plan details during approval

### 3. Marketing Pages
- Public pricing page shows both account types
- Anonymous users can view all pricing
- Authenticated users see relevant pricing

## Best Practices

1. **Pricing Updates**
   - Always use migrations for pricing changes
   - Consider existing subscriptions when modifying prices
   - Use `is_active` to soft-delete old plans

2. **Feature Management**
   - Keep feature lists concise and clear
   - Use consistent terminology across tiers
   - Order features by importance

3. **Display Order**
   - Use `sort_order` for consistent display
   - Mark one plan as `is_popular` per account type
   - Show most common plan in the middle

## Future Enhancements

1. **Admin UI**
   - Visual pricing tier editor
   - Bulk pricing updates
   - A/B testing support

2. **Advanced Features**
   - Usage-based pricing tiers
   - Add-on products
   - Promotional pricing
   - Regional pricing

3. **Stripe Integration**
   - Sync products/prices with Stripe
   - Automatic plan provisioning
   - Metered billing support

## Migration Guide

### From Hardcoded to Database Pricing
1. Run migration to create pricing_tiers table
2. Insert pricing data for each account type
3. Update billing config to use `getDatabaseBillingConfig()`
4. Test with different account types
5. Remove hardcoded pricing constants

### Adding New Pricing Tier
1. Create migration file
2. Insert new tier with unique `tier_name`
3. Set appropriate `sort_order`
4. Test in development
5. Deploy to production

## Troubleshooting

### Pricing Not Showing
- Check `is_active = true` for tiers
- Verify account_type matches
- Ensure features array is not null
- Check billing feature flags

### Wrong Prices Displayed
- Verify account type detection
- Check for cached billing config
- Ensure latest migrations ran
- Validate price calculations