# LSP Lane Pair Billing Implementation

## Overview
This document describes the implementation of the multiplicative billing calculation for LSP lane pairs, where the total allowed lane pairs = `rate_cards_active` × `lane_pairs_per_card`.

## Business Logic
- **Previous Implementation**: Treated `rate_cards_active` and `lane_pairs` as separate, independent limits
- **New Implementation**: Uses multiplicative calculation where:
  - Each LSP gets a limit of X active rate cards
  - Each rate card can have Y lane pairs  
  - Total allowed lane pairs = X × Y
  - Overages are calculated when total unique routes across all rate cards exceed this product

## Example Calculation
If an LSP has:
- `rate_cards_active` limit = 10
- `lane_pairs_per_card` limit = 30
- **Total allowance** = 10 × 30 = 300 lane pairs

This means they can:
- Have up to 10 active rate cards
- Distribute 300 unique routes across those cards however they want
- Some cards might have 50 lanes, others might have 20, as long as total ≤ 300

## Database Changes

### 1. New Limit Definition
Added `lane_pairs_per_card` to `pricing_limit_definitions` table:
```sql
limit_key: 'lane_pairs_per_card'
display_name: 'Lane Pairs per Rate Card'
description: 'Maximum number of unique routes allowed per rate card'
unit_name: 'lanes/card'
account_types: ['lsp']
```

### 2. New Functions

#### `calculate_lane_pair_allowance(account_id)`
- Calculates total allowed lane pairs using multiplicative formula
- Returns: Integer (total allowance or -1 for unlimited)
- Formula: `rate_cards_limit × lanes_per_card_limit`

#### `calculate_lane_pair_overage(account_id, overage_rate)`
- Calculates lane pair overage and charges
- Default overage rate: $0.05 per extra lane pair
- Returns: JSONB with detailed overage information including:
  - `total_allowance`: Total allowed lane pairs
  - `current_usage`: Current unique routes count
  - `overage_count`: Number of lanes over limit
  - `overage_charge`: Total overage charge
  - `limit_display`: Human-readable limit description

### 3. Updated Functions

#### `get_comprehensive_usage_dashboard()`
- Now includes `lane_pair_details` in the response
- For LSP accounts, calculates lane pairs using the multiplicative formula
- Shows proper overage charges for lane pairs

#### `get_usage_summary()`
- Returns correct lane pair limits using multiplicative calculation
- Shows accurate usage percentages based on total allowance

## How Lane Pairs Are Counted

Lane pairs are counted as **unique route combinations** across all active rate cards:
- A route is defined by: `origin → port_of_loading → port_of_discharge → destination`
- Multiple carriers serving the same route count as ONE lane pair
- Only counts from rate cards where:
  - `approval_status = 'approved'`
  - `is_active = true`

## Testing the Implementation

### 1. Check Lane Pair Allowance
```sql
-- For a specific LSP account
SELECT calculate_lane_pair_allowance('your-account-id-here');
```

### 2. Check Overage Details
```sql
-- Get detailed overage information
SELECT calculate_lane_pair_overage('your-account-id-here', 0.05);
```

### 3. View in Dashboard
```sql
-- Get full dashboard with lane pair details
SELECT get_comprehensive_usage_dashboard('your-account-id-here');
```

## Setting Limits for Pricing Tiers

To configure limits for a pricing tier:

1. Set the rate cards limit:
```sql
INSERT INTO pricing_tier_dynamic_limits (pricing_tier_id, limit_key, limit_value)
VALUES ('tier-id', 'rate_cards', 10);
```

2. Set the lane pairs per card limit:
```sql
INSERT INTO pricing_tier_dynamic_limits (pricing_tier_id, limit_key, limit_value)
VALUES ('tier-id', 'lane_pairs_per_card', 30);
```

This gives a total allowance of 10 × 30 = 300 lane pairs.

## UI Integration

The usage dashboard will show:
- **Lane Pairs**: "250 of 300 total lanes (10 cards × 30 lanes/card)"
- **Usage Bar**: Shows percentage based on total allowance
- **Overage Alert**: Appears when usage exceeds total allowance
- **Overage Charges**: Calculated at $0.05 per extra lane pair

## Migration Notes

- Existing `lane_pairs` limits are automatically migrated to `lane_pairs_per_card`
- The system falls back to `lane_pairs` if `lane_pairs_per_card` is not set
- No data loss or disruption to existing functionality

## Troubleshooting

### Issue: Lane pairs showing 0 allowance
**Solution**: Check that both `rate_cards` and `lane_pairs_per_card` limits are set for the pricing tier

### Issue: Overage not calculating correctly
**Solution**: Verify that:
1. Account has an active billing cycle
2. Pricing tier has proper limits configured
3. Rate cards are approved and active

### Issue: Dashboard not showing lane_pair_details
**Solution**: Ensure the account_type is 'lsp' and the migration has been applied

## Future Enhancements

1. **Configurable overage rates**: Allow different overage rates per pricing tier
2. **Soft limits with warnings**: Warn users before they exceed limits
3. **Usage forecasting**: Predict when limits will be exceeded
4. **Granular tracking**: Track lane pairs per customer or per region