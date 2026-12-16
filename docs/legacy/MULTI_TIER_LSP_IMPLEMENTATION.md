# Multi-Tier LSP Implementation

## Overview

This document describes the multi-tier pricing and usage tracking system for LSP (Logistics Service Provider) accounts in Trizel. The system provides tiered pricing with usage-based billing for LSP accounts.

## Implementation Status

### ✅ Completed Components

1. **Database Schema**
   - `pricing_tiers` table with LSP tiers (Starter, Professional, Enterprise, etc.)
   - `usage_limits` table defining included resources per tier
   - `metered_pricing_rules` table for overage pricing
   - `usage_tracking` table for tracking actual usage
   - `billing_cycles` table for managing billing periods

2. **Usage Tracking Functions**
   - `get_usage_summary()` - Returns current usage with tier-based limits
   - `calculate_tiered_charge()` - Calculates charges based on tiered pricing rules
   - `usage_summary_view` - Provides enhanced usage data with estimated charges

3. **Billing Dashboard Integration**
   - Usage dashboard shows current usage vs limits
   - Visual indicators for approaching/exceeding limits
   - Estimated charge calculations displayed in real-time
   - Usage alerts configuration

### 🚧 Remaining Work

1. **Billing Service Integration** (High Priority)
   - Connect usage charges to invoice generation
   - Automate monthly billing based on usage
   - Payment processing for overages

2. **Usage Tracking Webhooks** (Medium Priority)
   - Real-time tracking when invoices are processed
   - Automatic user count updates
   - API call monitoring

3. **Admin Analytics Dashboard** (Medium Priority)
   - Usage trends across all accounts
   - Revenue forecasting
   - Tier distribution analysis

## Pricing Structure

### LSP Pricing Tiers

| Tier | Monthly Price | Included Resources |
|------|--------------|-------------------|
| Starter | $800 | 500 invoices, 100 customers, 50 lane pairs, 5 users |
| Professional | $2,500 | 2,000 invoices, 500 customers, 200 lane pairs, 20 users |
| Enterprise Standard | $8,000 | 10,000 invoices, 2,500 customers, 1,000 lane pairs, 100 users |
| Enterprise Plus | $15,000 | 25,000 invoices, 5,000 customers, 2,500 lane pairs, 250 users |
| Enterprise Custom | $25,000+ | Custom limits based on requirements |

### Overage Pricing

Example for LSP Starter tier:
- First 500 invoices: Included
- 501-1,000 invoices: $2.00 per invoice
- 1,001-2,500 invoices: $1.50 per invoice
- 2,501+ invoices: $1.00 per invoice

## Technical Implementation

### Usage Tracking

Usage is tracked automatically through database triggers and manual tracking calls:

```sql
-- Automatic tracking example (in trigger)
INSERT INTO usage_tracking (account_id, metric, quantity, tracked_at)
VALUES (NEW.account_id, 'invoices_processed', 1, NOW());

-- Manual tracking example
SELECT track_usage_with_alerts(
  p_account_id := 'account-uuid',
  p_metric := 'api_calls',
  p_quantity := 1
);
```

### Getting Usage Summary

The billing dashboard fetches usage data through the API:

```typescript
// API endpoint: /api/billing/usage/[accountId]
const response = await fetch(`/api/billing/usage/${accountId}`);
const usage = await response.json();
// Returns array of usage metrics with current usage, limits, and charges
```

### Database Functions

```sql
-- Get current usage with pricing tier limits
SELECT * FROM get_usage_summary('account-uuid');

-- Calculate tiered charges for a specific metric
SELECT calculate_tiered_charge(
  'pricing-tier-uuid',
  'invoices_processed',
  750 -- current usage
);
```

## Migration Guide

For existing accounts without pricing tiers:

1. Create a billing cycle with appropriate pricing tier
2. Usage tracking will automatically use tier limits
3. Historical usage data is preserved

## Security Considerations

- All usage data is protected by Row Level Security (RLS)
- Only account members can view their usage data
- Usage tracking functions use SECURITY DEFINER with proper validation
- API endpoints verify account membership before returning data

## Future Enhancements

1. **Usage Forecasting**
   - Predict end-of-month usage based on current trends
   - Alert users before reaching limits

2. **Automated Tier Recommendations**
   - Suggest tier upgrades based on usage patterns
   - Cost optimization recommendations

3. **Usage API for Customers**
   - Allow LSPs to check usage programmatically
   - Webhooks for usage alerts

4. **Detailed Usage Analytics**
   - Breakdown by customer/user
   - Historical usage trends
   - Export usage reports