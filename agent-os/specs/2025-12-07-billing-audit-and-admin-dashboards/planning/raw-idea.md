# Raw Idea: Billing System & Super Admin Dashboard Audit

## Billing System & Super Admin Dashboard Audit

### Context
The super admin usage dashboards are showing incomplete or zero data for several metrics:
- Total Storage shows 0
- Active Users shows 0
- Accounts with Overages shows 2 (need to verify accuracy)
- No date filter available on usage dashboard page

### Areas to Audit

1. **Usage Tracking System**
   - How are metrics tracked (invoices_processed, storage_gb, users_active, etc.)?
   - Are triggers/functions properly updating usage_tracking table?
   - Why is current month data missing for some metrics?

2. **Billing System**
   - How do billing_cycles work?
   - How are overages calculated?
   - Check route: /admin/accounts/[account_id]/usage
   - Pricing tiers and limits configuration

3. **Super Admin Dashboard Pages**
   - /admin/usage (Usage Overview) - needs date filter
   - /admin/usage/realtime (Realtime Monitor)
   - /admin/usage/analytics (Analytics Dashboard) - just fixed
   - Individual account usage: /admin/accounts/[id]/usage

4. **Missing Features**
   - Date range filter for usage dashboard
   - LSP invoice sending tracking (not implemented yet)
   - Storage tracking when files uploaded
   - Active users tracking for current periods

5. **Data Flow**
   - Shipper: invoices received/processed
   - LSP: invoices sent, customer accounts, lane pairs, rate cards
   - Common: users, storage, API calls

### Goals
1. Audit current billing implementation
2. Identify gaps and missing functionality
3. Create actionable tasks to fix issues
4. Add date filters to admin dashboards
5. Ensure all metrics are properly tracked
