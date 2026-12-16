# Fix Supabase Security Advisory Errors

## Problem Statement
We have 20 security errors from Supabase's security advisor that need to be fixed:
- 18 views using SECURITY DEFINER instead of security_invoker
- 2 tables without RLS enabled (audit_logs, email_log)

## The 18 Security Definer Views to Fix

The following views are defined without `security_invoker = true`, meaning they bypass RLS:

1. **customer_rate_cards_list** - Rate cards visibility for customers
2. **rate_card_ownership_monitor** - Monitor rate card ownership patterns
3. **invoices_with_validation** - Invoices with validation results
4. **charge_templates_with_usage** - Charge templates with usage counts
5. **usage_summary_view** - Usage billing summary (CRITICAL - exposes all accounts)
6. **subscription_requests_with_details** - Subscription requests with tier info
7. **rate_card_version_status** - Rate card version statuses
8. **rate_card_lane_pairs_with_access** - Lane pairs with access control
9. **shipper_lsp_connections** - Shipper to LSP connections
10. **lsp_profiles_decrypted** - Decrypted LSP profile data
11. **current_usage_view** - Current usage tracking (CRITICAL - exposes all usage)
12. **lsp_partners_view** - LSP partner relationships
13. **active_spot_rates** - Active spot rate pricing
14. **billable_lane_pairs_summary** - Billable lane pair summaries (CRITICAL)
15. **user_accounts** - User accessible accounts (already has security_invoker in schema but flagged)
16. **pricing_tier_limits_view** - Pricing tier configuration (CRITICAL)
17. **pending_rate_card_approvals** - Pending approval workflows
18. **subcontractor_rate_cards_aggregated** - Aggregated partner rate cards

## The 2 Tables Without RLS

1. **audit_logs** - System audit trail, should only be accessible by super admins
2. **email_log** - Email logging for debugging, should be restricted

## Technical Approach

### For Views
Add `WITH (security_invoker = true)` to each view using CREATE OR REPLACE VIEW. This ensures the view respects the RLS policies of the querying user rather than the view creator.

Example fix:
```sql
CREATE OR REPLACE VIEW public.some_view
WITH (security_invoker = true) AS
SELECT ... (existing query);
```

### For Tables
Enable RLS and create appropriate policies:
```sql
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.email_log ENABLE ROW LEVEL SECURITY;

-- Create super admin only policies
CREATE POLICY "audit_logs_super_admin" ON public.audit_logs
FOR ALL TO authenticated
USING (public.is_super_admin());
```

## Files to Modify
- Create new migration: `apps/web/supabase/migrations/YYYYMMDDHHMMSS_fix_security_definer_views.sql`
- May need to update schema files if views are defined there

## Context from Existing Docs
- docs/LSP_RATE_CARD_RLS_FIX.md - Shows RLS policy patterns
- docs/VENDOR_PERMISSION_FIXES_20251209.md - Shows permission checking patterns

## Success Criteria
1. All 20 security advisory errors resolved
2. No functionality regression - views still return correct data based on user permissions
3. audit_logs only accessible to super admins
4. email_log restricted appropriately
