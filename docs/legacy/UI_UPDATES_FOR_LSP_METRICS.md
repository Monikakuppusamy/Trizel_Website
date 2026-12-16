# UI Updates Required for LSP Metrics

After the database migrations, the following UI components need updates to properly display the new LSP-specific metrics (`customer_accounts` and `lane_pairs`).

## 1. Usage Dashboard Component
**File**: `/apps/web/app/home/[account]/billing/_components/usage-dashboard.tsx`

### Current State:
- Only shows 4 metrics: invoices, storage, users, rate_cards_active
- `METRIC_CONFIG` object missing LSP-specific metrics

### Required Changes:
```typescript
const METRIC_CONFIG = {
  invoices_processed: {
    label: 'Invoices Processed',
    icon: FileText,
    unit: 'invoices',
    color: 'text-blue-600',
  },
  storage_gb: {
    label: 'Storage Used',
    icon: HardDrive,
    unit: 'GB',
    color: 'text-green-600',
  },
  users_active: {
    label: 'Active Users',
    icon: Users,
    unit: 'users',
    color: 'text-purple-600',
  },
  rate_cards_active: {
    label: 'Active Rate Cards',
    icon: CreditCard,
    unit: 'cards',
    color: 'text-orange-600',
  },
  // ADD THESE NEW METRICS:
  customer_accounts: {
    label: 'Customer Accounts',
    icon: Building2, // or UserCheck
    unit: 'accounts',
    color: 'text-indigo-600',
  },
  lane_pairs: {
    label: 'Unique Routes',
    icon: Route, // or MapPin
    unit: 'routes',
    color: 'text-teal-600',
  },
};
```

### Benefits:
- LSP accounts will see their specific metrics
- No duplicate tiles (each metric is unique)
- Proper icons and colors for visual distinction

## 2. Admin Account Usage Page
**File**: `/apps/web/app/admin/accounts/[id]/usage/page.tsx`

### Current State:
- Same issue - only 4 metrics defined
- Missing LSP metrics in `METRIC_CONFIG`

### Required Changes:
- Add the same `customer_accounts` and `lane_pairs` configuration
- Import appropriate icons from lucide-react

## 3. Admin Usage Analytics Dashboard
**File**: `/apps/web/app/admin/usage/analytics/_components/usage-analytics-dashboard.tsx`

### Current State:
- Works with dynamic data from RPC calls
- Should automatically pick up new metrics from database

### Required Changes:
- May need to update the metric breakdown display to show human-readable names
- Add mapping for `customer_accounts` → "Customer Accounts"
- Add mapping for `lane_pairs` → "Unique Routes"

## 4. API Endpoint (if needed)
**File**: `/apps/web/app/api/billing/usage/[accountId]/route.ts` (if exists)

### Check if this endpoint:
- Properly calls the updated `get_usage_summary` function
- Returns all metrics including new LSP ones

## Implementation Priority:

1. **High Priority**: Update `usage-dashboard.tsx` - This is what users see in their billing section
2. **Medium Priority**: Update admin pages - For super admin monitoring
3. **Low Priority**: Analytics dashboard - Already works with dynamic data

## Testing Checklist:

- [ ] LSP accounts see 6 metrics (including customer_accounts and lane_pairs)
- [ ] Shipper accounts see appropriate metrics (no LSP-specific ones)
- [ ] No duplicate tiles appear
- [ ] Metrics show correct values (0 for now, will update when approved)
- [ ] Proper icons and colors for each metric
- [ ] Progress bars work correctly with limits
- [ ] Overage calculations still work for invoices

## Notes:

- The database functions already return the correct data
- Types are already updated in `database.types.ts`
- Only UI components need updating to display the new metrics
- Consider conditional rendering based on `account_type` to show relevant metrics