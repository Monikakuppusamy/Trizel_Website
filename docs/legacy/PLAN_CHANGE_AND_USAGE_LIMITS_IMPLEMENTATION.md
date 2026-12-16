# Plan Change and Usage Limits Implementation

## Overview

This document describes the implementation of plan upgrade/downgrade functionality and usage limit display in the billing page.

## Features Implemented

### 1. Plan Change Functionality

#### Components Created
- **`ChangePlanDialog`** (`apps/web/app/home/[account]/billing/_components/change-plan-dialog.tsx`)
  - Modal dialog for selecting a new plan
  - Shows available plans with their features and limits
  - Supports monthly/annual billing toggle
  - Submits plan change requests for admin approval

- **`EnhancedSubscriptionCard`** (`apps/web/app/home/[account]/billing/_components/enhanced-subscription-card.tsx`)
  - Extends the standard subscription card with a "Change Plan" button
  - Only shows for users with billing management permissions
  - Integrates with the ChangePlanDialog component

#### How It Works
1. User clicks "Change Plan" button on their current subscription
2. Dialog shows all available plans for their account type (LSP/Shipper)
3. User selects new plan and billing interval
4. Request is submitted using the existing `createSubscriptionRequest` action
5. Admin receives notification and can approve/reject the change
6. Upon approval, the subscription is updated

### 2. Usage Limits Display

#### Database Changes
- Created migration `20250724000005_populate_usage_limits_from_pricing_tiers.sql`
  - Populates `usage_limits` table based on pricing tier data
  - Maps pricing tier columns to usage metrics:
    - `included_users` → `users_active` metric
    - `included_monthly_invoices` → `invoices_processed` metric
    - `included_customer_accounts` → `rate_cards_active` (for LSP)
    - `included_lsp_connections` → `rate_cards_active` (for Shipper)
  - Adds default storage limits based on tier
  - Sets overage rates for applicable metrics

#### UI Updates
- Updated `UsageDashboard` component to show actual limits
- Changed "Unlimited" text to "No limit set" for clarity
- Limits are now fetched from the database via `get_usage_summary` function
- Progress bars and percentages accurately reflect usage against limits

### 3. Integration Points

#### With Existing Systems
- Uses existing subscription request workflow
- Leverages admin approval process
- Integrates with email notification system
- Works with manual billing provider

#### API Endpoints
- No new endpoints required
- Uses existing `/api/billing/usage/[accountId]` for usage data
- Leverages server actions for plan change requests

## Usage Examples

### For Users
1. Navigate to Billing page
2. View current usage against plan limits in the dashboard
3. Click "Change Plan" to upgrade/downgrade
4. Select new plan and submit request
5. Wait for admin approval

### For Admins
1. Receive notification of plan change request
2. Review request in admin dashboard
3. Approve/reject with optional notes
4. System automatically updates subscription upon approval

## Configuration

### Pricing Tiers
Ensure pricing tiers have proper limits set:
```sql
-- Example: Update limits for a specific tier
UPDATE pricing_tiers 
SET 
  included_users = 10,
  included_monthly_invoices = 1000,
  included_customer_accounts = 5
WHERE tier_name = 'starter' AND account_type = 'lsp';
```

### Usage Limits
Customize overage rates and allowed overages:
```sql
-- Example: Allow overage for a specific metric
UPDATE usage_limits 
SET 
  overage_allowed = true,
  overage_rate = 0.50
WHERE metric_type = 'invoices_processed';
```

## Translations

Added new translation keys in `billing.json`:
- `changePlan` - Button text
- `changePlan.title` - Dialog title
- `changePlan.description` - Dialog description

## Future Enhancements

1. **Immediate Plan Changes**: Currently requires admin approval. Could add immediate upgrades for certain scenarios.

2. **Proration**: Handle billing proration when changing plans mid-cycle.

3. **Downgrade Restrictions**: Add validation to prevent downgrades that would exceed new plan limits.

4. **Usage Alerts**: Notify users when approaching limits.

5. **Historical Usage**: Show usage trends over time.

## Testing

1. **Plan Change Flow**:
   - Create account with active subscription
   - Click "Change Plan" button
   - Select different plan
   - Verify request is created
   - Approve as admin
   - Verify subscription updates

2. **Usage Limits**:
   - Create usage tracking data
   - Verify limits display correctly
   - Test with different pricing tiers
   - Verify overage calculations

## Troubleshooting

### Common Issues

1. **"Change Plan" button not showing**
   - Verify user has `billing.manage` permission
   - Check that subscription is active and not cancelled

2. **Usage limits showing as "No limit set"**
   - Run migration to populate usage_limits table
   - Verify billing cycle has correct pricing_tier_id

3. **Plan change request fails**
   - Check for existing pending requests
   - Verify pricing tier exists and is active
   - Check user authentication