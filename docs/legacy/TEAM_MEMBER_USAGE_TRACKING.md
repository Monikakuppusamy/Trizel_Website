# Team Member Usage Tracking Implementation

## Overview

This document describes the implementation of team member usage tracking for billing purposes. The system automatically tracks active team members while excluding external roles that shouldn't count toward billing limits.

## Business Rules

### For Shipper Accounts
- **Counted**: All team members EXCEPT vendors
- **Excluded**: Users with 'vendor' role
- **Rationale**: Vendors are external LSP partners, not internal team members

### For LSP Accounts  
- **Counted**: All team members EXCEPT subcontractors and customers
- **Excluded**: Users with 'subcontractor' or 'customer' roles
- **Rationale**: Subcontractors (other LSPs) and customers (shippers) are external partners

### For Other Account Types
- **Counted**: All team members
- **Excluded**: None

## Technical Implementation

### Database Components

1. **Function: `get_billable_team_member_count(account_id)`**
   - Returns the count of billable team members
   - Excludes roles based on account type
   - Used for real-time counts and reporting

2. **Function: `track_team_member_usage()`**
   - Trigger function that updates usage tracking
   - Fires on INSERT, UPDATE, DELETE of team memberships
   - Updates the current total (not incremental)

3. **Trigger: `track_team_member_usage_trigger`**
   - Attached to `accounts_memberships` table
   - Automatically tracks changes to team composition

### How It Works

1. **Member Added**:
   - Trigger checks if role should be excluded
   - If not excluded, recalculates total billable members
   - Updates `usage_tracking` with new total

2. **Member Role Changed**:
   - Trigger recalculates based on new role
   - Updates usage tracking accordingly

3. **Member Removed**:
   - Trigger recalculates remaining members
   - Updates usage tracking with new total

### Usage Tracking Details

The system tracks in the `usage_tracking` table:
- **metric_type**: 'users_active'
- **quantity**: Current count of billable team members
- **unit**: 'count'
- **period**: Current billing month
- **metadata**: Includes action, user_id, role, timestamp

## Billing Integration

### Usage Limits
Usage limits are defined in `usage_limits` table per pricing tier:
```sql
-- Example: Professional tier allows 10 users
INSERT INTO usage_limits (pricing_tier_id, metric_type, limit_value, overage_allowed, overage_rate)
VALUES (
  'professional-tier-id',
  'users_active',
  10,           -- limit
  true,         -- allow overage
  5.00          -- $5 per additional user
);
```

### Overage Calculation
- If account has 15 members on a 10-user plan:
  - Base: 10 users included
  - Overage: 5 users × $5 = $25 additional

## Dashboard Display

The billing dashboard shows:
- **Current Usage**: Real-time count of billable members
- **Usage Limit**: Based on pricing tier
- **Progress Bar**: Visual representation
- **Overage Warning**: If limit exceeded

## Testing

### Verify Exclusions
```sql
-- Check billable member count for a shipper account
SELECT get_billable_team_member_count('shipper-account-id');

-- Verify vendors are excluded
SELECT 
  am.account_role,
  COUNT(*) as count
FROM accounts_memberships am
WHERE am.account_id = 'shipper-account-id'
GROUP BY am.account_role;
```

### Check Usage Tracking
```sql
-- View current usage for an account
SELECT 
  metric_type,
  quantity as current_members,
  period_start,
  period_end
FROM usage_tracking
WHERE account_id = 'account-id'
  AND metric_type = 'users_active'
  AND period_start = date_trunc('month', CURRENT_DATE)::DATE;
```

### Test Scenarios

1. **Add Regular Team Member**:
   - Add member with 'member' role
   - Verify usage increases

2. **Add Vendor to Shipper**:
   - Add member with 'vendor' role
   - Verify usage does NOT increase

3. **Add Subcontractor to LSP**:
   - Add member with 'subcontractor' role
   - Verify usage does NOT increase

4. **Change Role**:
   - Change member from 'member' to 'vendor'
   - Verify usage decreases

## Migration Notes

The migration includes:
1. Creates tracking functions and triggers
2. Initializes usage data for existing accounts
3. Updates the `get_usage_summary` function for proper formatting

## Monitoring

### Key Metrics to Track
- Number of accounts hitting user limits
- Average team size by account type
- Overage revenue from additional users

### Alerts
- Set up alerts for accounts approaching limits
- Monitor for unusual spikes in team size

## Future Enhancements

1. **Grace Period**: Allow temporary overages
2. **Bulk Operations**: Optimize for bulk member additions
3. **Historical Tracking**: Track team size over time
4. **Role-Based Pricing**: Different rates for different roles

## Troubleshooting

### Common Issues

1. **Usage Not Updating**:
   - Check if trigger is active
   - Verify role exclusion logic
   - Check for transaction rollbacks

2. **Incorrect Count**:
   ```sql
   -- Manually recalculate
   SELECT get_billable_team_member_count('account-id');
   
   -- Compare with raw count
   SELECT COUNT(*) FROM accounts_memberships 
   WHERE account_id = 'account-id';
   ```

3. **Performance Issues**:
   - Add index on (account_id, account_role)
   - Consider materialized view for large accounts