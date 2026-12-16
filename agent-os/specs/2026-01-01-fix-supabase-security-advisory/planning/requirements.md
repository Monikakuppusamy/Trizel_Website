# Spec Requirements: Fix Supabase Security Advisory

## Initial Description

Research and document findings for fixing Supabase security advisories related to views without `security_invoker`, missing RLS on tables like `audit_logs`, and potentially unsafe policies.

## Research Findings

### 1. View Definitions Analysis

#### Views WITH security_invoker (Already Secure)

The following views already have `security_invoker = true` set:

| View Name | File Location | Status |
|-----------|--------------|--------|
| `user_account_workspace` | `schemas/15-account-views.sql:16` | SECURE |
| `user_accounts` | `schemas/15-account-views.sql:52` | SECURE |
| `validation_dashboard` | `migrations/20250627120003_fix_production_security_issues.sql:137` | SECURE |
| `invoice_summary_view` | `migrations/20250627120003_fix_production_security_issues.sql:152` | SECURE |
| `invoices_with_validation` | `migrations/20250627120003_fix_production_security_issues.sql:176` | SECURE |
| `lsp_vendor_relationships` | `migrations/20250716000003_fix_lsp_vendor_view_joins.sql:29` | SECURE |
| `vendor_rate_cards_view` | `migrations/20250717000005_fix_vendor_rate_cards_query.sql:19` | SECURE |
| `unified_rate_cards_view` | `migrations/20250717000006_unified_vendor_lsp_rate_cards_view.sql:121` | SECURE |
| `lsp_customers_view` | `migrations/20250719000001_create_customer_relationships.sql:233` | SECURE |
| `lsp_all_customers_view` | `migrations/20250720000002_create_unified_customers_view.sql:81` | SECURE |
| `lsp_subcontractors_view` | `migrations/20250722000002_add_subcontractor_permissions.sql:61` | SECURE |
| `account_validation_metrics` | `migrations/20250724221926_create_blurred_validation_view.sql:319` | SECURE |
| `subcontractor_charge_markups_view` | `migrations/20250726200000_add_subcontractor_charge_code_markups.sql:410` | SECURE |
| `customer_rate_cards_with_vendor` | `migrations/20250803215037_fix_rate_card_pending_approval_visibility.sql:144` | SECURE |
| `usage_realtime_dashboard` | `migrations/20251206103304_add_super_admin_usage_policies.sql:66` | SECURE |

#### Views WITHOUT security_invoker (Need Fixing)

The following views are created WITHOUT `security_invoker = true` and may expose data:

| View Name | File Location | Risk Level | Notes |
|-----------|--------------|------------|-------|
| `rate_card_summary_view` | `migrations/20250617120013_comprehensive_schema_fixes.sql:310` | MEDIUM | Exposes rate card data |
| `lsp_profiles_decrypted` | `migrations/20250712001000_add_lsp_profile_encryption.sql:11` | HIGH | Exposes decrypted banking data |
| `rate_card_version_history` | `migrations/20250716000001_fix_rate_card_versioning_issues.sql:319` | MEDIUM | Exposes version history |
| `subcontractor_rate_cards_aggregated` | `migrations/20250726200000_add_subcontractor_charge_code_markups.sql:269` | MEDIUM | Aggregated rate data |
| `usage_summary_view` | `migrations/20250724230002_add_usage_summary_view.sql:4` | MEDIUM | Usage metrics |
| `current_usage_view` | `migrations/20250724220001_create_automatic_usage_tracking_triggers.sql:270` | MEDIUM | Current usage data |
| `pricing_tier_limits_view` | `migrations/20250724230003_dynamic_pricing_limits_system.sql:115` | LOW | Pricing configuration |
| `active_spot_rates` | `migrations/20250724231912_add_original_lane_pair_id_for_spot_rates.sql:92` | MEDIUM | Spot rate data |
| `shipper_lsp_connections` | `migrations/20250805073614_fix_vendor_management_customer_connections.sql:7` | MEDIUM | Connection data |
| `billable_lane_pairs_summary` | `migrations/20250731072003_add_billable_lane_pairs_view.sql:3` | MEDIUM | Billing data |
| `subscription_requests_with_details` | `migrations/20250731075000_create_subscription_requests_view.sql:2` | LOW | Subscription requests |
| `charge_templates_with_usage` | `migrations/20250731082446_create_charge_templates_schema.sql:189` | LOW | Template usage stats |
| `rate_cards_with_local_modifications` | `migrations/20250803035405_charge_template_versioning_system.sql:413` | LOW | Rate card modifications |
| `template_update_history` | `migrations/20250803035405_charge_template_versioning_system.sql:432` | LOW | Template history |
| `customer_rate_cards_list` | `migrations/20250803054356_fix_rate_cards_ui_visibility.sql:6` | MEDIUM | Customer rate cards |
| `rate_card_version_status` | `migrations/20250803060450_fix_version_deactivation_on_approval.sql:117` | LOW | Version status |
| `charge_template_usage_stats` | `migrations/20250803103529_add_apply_template_functions.sql:141` | LOW | Template stats |
| `rate_card_ownership_monitor` | `migrations/20250803105454_fix_rate_card_version_ownership.sql:112` | LOW | Ownership monitoring |
| `rate_card_lane_pairs_with_access` | `migrations/20250803134000_fix_rate_card_lane_pair_visibility.sql:5` | MEDIUM | Lane pair access |
| `lsp_partners_view` | `migrations/20250820213810_rename_subcontractor_to_partner.sql:67` | MEDIUM | Partner relationships |
| `pending_rate_card_approvals` | `migrations/20250827003908_fix_partner_draft_visibility.sql:69` | MEDIUM | Approval queue |

### 2. Existing RLS Patterns

The codebase uses consistent RLS patterns:

**Account-Based Access:**
```sql
-- Check if user has any role on account
public.has_role_on_account(account_id)

-- Check specific permission
public.has_permission(auth.uid(), account_id, 'permission.name'::app_permissions)

-- Check if user is account owner
public.is_account_owner(account_id)
```

**Super Admin Access:**
```sql
-- Super admins get read access via permissive policies
create policy super_admins_access_TABLE
    on public.TABLE
    as permissive
    for select
    to authenticated
    using (public.is_super_admin());
```

**Standard Table RLS Pattern:**
```sql
-- Enable RLS
ALTER TABLE public.table_name ENABLE ROW LEVEL SECURITY;

-- Revoke defaults
REVOKE ALL ON public.table_name FROM authenticated, service_role;

-- Grant specific permissions
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.table_name TO authenticated;

-- Add policies
CREATE POLICY "table_read" ON public.table_name FOR SELECT
  TO authenticated USING (
    account_id = (SELECT auth.uid()) OR
    public.has_role_on_account(account_id)
  );
```

### 3. View Dependencies

Some views depend on each other or on similar base tables:

**Rate Card Related Views (should be fixed together):**
- `rate_card_summary_view`
- `rate_card_version_history`
- `rate_card_version_status`
- `rate_cards_with_local_modifications`
- `rate_card_lane_pairs_with_access`
- `rate_card_ownership_monitor`
- `customer_rate_cards_list`

**Usage/Billing Related Views:**
- `usage_summary_view`
- `current_usage_view`
- `pricing_tier_limits_view`
- `billable_lane_pairs_summary`

**Template Related Views:**
- `charge_templates_with_usage`
- `charge_template_usage_stats`
- `template_update_history`

### 4. Account-Level Filtering Analysis

Most views already filter by `account_id` in their WHERE clauses or JOIN conditions. The issue is that without `security_invoker = true`, the view runs as the view owner (usually postgres/service_role), bypassing RLS on underlying tables.

**Example problematic pattern:**
```sql
CREATE VIEW rate_card_summary_view AS
SELECT * FROM rate_cards rc  -- RLS bypassed!
WHERE rc.account_id = ...;   -- This WHERE doesn't matter if RLS is bypassed
```

**Correct pattern:**
```sql
CREATE VIEW rate_card_summary_view
WITH (security_invoker = true) AS  -- RLS now enforced
SELECT * FROM rate_cards rc;
```

### 5. audit_logs Table Analysis

**Location:** `migrations/20250815093611_unlocode_country_codes_and_import.sql:483-496`

**Current Definition:**
```sql
CREATE TABLE IF NOT EXISTS public.audit_logs (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    user_id UUID REFERENCES auth.users(id),
    action VARCHAR(100),
    table_name VARCHAR(100),
    record_id UUID,
    details JSONB,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Indexes exist
CREATE INDEX IF NOT EXISTS idx_audit_logs_user_id ON public.audit_logs(user_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_action ON public.audit_logs(action);
CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at ON public.audit_logs(created_at DESC);
```

**Security Issues:**
- NO `ALTER TABLE ENABLE ROW LEVEL SECURITY` statement
- NO RLS policies defined
- NO explicit GRANT statements
- Currently accessible to anyone with database access

**Recommended Policies:**
```sql
-- Enable RLS
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

-- Revoke default access
REVOKE ALL ON public.audit_logs FROM authenticated, service_role;

-- Super admins can read all audit logs
CREATE POLICY "audit_logs_super_admin_read" ON public.audit_logs
  FOR SELECT TO authenticated
  USING (public.is_super_admin());

-- Users can see their own actions (optional)
CREATE POLICY "audit_logs_own_actions" ON public.audit_logs
  FOR SELECT TO authenticated
  USING (user_id = auth.uid());

-- Only service_role can insert (for security)
GRANT INSERT ON public.audit_logs TO service_role;
GRANT SELECT ON public.audit_logs TO authenticated;
```

**is_super_admin() Function:**
Yes, it exists. Location: `schemas/13-mfa.sql:35-50`

```sql
create or replace function public.is_super_admin() returns boolean
    set search_path = '' as
$$
declare
    is_super_admin boolean;
begin
    if not public.is_aal2() then
        return false;
    end if;

    select (auth.jwt() ->> 'app_metadata')::jsonb ->> 'role' = 'super-admin'
    into is_super_admin;

    return coalesce(is_super_admin, false);
end
$$ language plpgsql;
```

### 6. email_log Table Analysis

**Finding:** The `email_log` table does NOT exist in the codebase.

There are references to `email_log` in code that checks if it exists before inserting:
```sql
IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'email_log') THEN
    INSERT INTO public.email_log (...);
```

There IS a `usage_email_log` table (for tracking usage-related emails) which HAS proper RLS:
- Location: `migrations/20250724230831_connect_usage_alerts_to_email_sequences.sql:4`
- Has RLS enabled and policies defined

**Recommendation:** No action needed for `email_log` as it doesn't exist. If it needs to be created in the future, it should be service_role only OR super_admin accessible for sensitive email data.

### 7. user_accounts View Verification

**Status: SECURE**

The `user_accounts` view already has `security_invoker = true`:

**Schema Definition:** `schemas/15-account-views.sql:49-68`
```sql
create or replace view
    public.user_accounts (id, name, picture_url, slug, role)
        with
        (security_invoker = true) as
select
    account.id,
    account.name,
    account.picture_url,
    account.slug,
    membership.account_role
from
    public.accounts account
        join public.accounts_memberships membership on account.id = membership.account_id
where
    membership.user_id = (select auth.uid ());
```

**Migration Fix:** `migrations/20250701120000_fix_user_accounts_view_security.sql`
This migration explicitly fixed the security issue by recreating the view with `security_invoker = true`.

## Requirements Summary

### High Priority Fixes

1. **audit_logs table** - Enable RLS and add policies (super_admin read, service_role insert)

2. **lsp_profiles_decrypted view** - Add security_invoker (exposes decrypted banking details)

### Medium Priority Fixes

Add `security_invoker = true` to these views:
- `rate_card_summary_view`
- `rate_card_version_history`
- `subcontractor_rate_cards_aggregated`
- `usage_summary_view`
- `current_usage_view`
- `active_spot_rates`
- `shipper_lsp_connections`
- `billable_lane_pairs_summary`
- `customer_rate_cards_list`
- `rate_card_lane_pairs_with_access`
- `lsp_partners_view`
- `pending_rate_card_approvals`

### Low Priority Fixes

Add `security_invoker = true` to these views:
- `pricing_tier_limits_view`
- `subscription_requests_with_details`
- `charge_templates_with_usage`
- `rate_cards_with_local_modifications`
- `template_update_history`
- `rate_card_version_status`
- `charge_template_usage_stats`
- `rate_card_ownership_monitor`

### Scope Boundaries

**In Scope:**
- Fix all views without security_invoker
- Add RLS to audit_logs table
- Document fixes for future reference

**Out of Scope:**
- Creating email_log table (doesn't exist, not needed)
- Modifying existing RLS policies on tables
- Changing application code

### Technical Considerations

- Use `ALTER VIEW view_name SET (security_invoker = true)` syntax for existing views
- Some views may need to be dropped and recreated if ALTER fails
- Test each view after modification to ensure it still works
- Order matters: fix base tables (audit_logs) before views that might reference them
- Run migrations in a single transaction for atomic changes

### Existing Code Patterns to Follow

**For Views:**
```sql
-- Method 1: ALTER existing view
ALTER VIEW public.view_name SET (security_invoker = true);

-- Method 2: Recreate view
DROP VIEW IF EXISTS public.view_name CASCADE;
CREATE VIEW public.view_name
WITH (security_invoker = true) AS
SELECT ...;
```

**For RLS on Tables:**
Follow pattern from `schemas/14-super-admin.sql` for super admin access policies.

### Files to Reference

- RLS patterns: `/apps/web/supabase/schemas/14-super-admin.sql`
- is_super_admin function: `/apps/web/supabase/schemas/13-mfa.sql`
- View security fix example: `/apps/web/supabase/migrations/20250627120003_fix_production_security_issues.sql`
- Account views schema: `/apps/web/supabase/schemas/15-account-views.sql`

## Visual Assets

### Files Provided:
No visual assets provided.

### Visual Insights:
N/A - This is a database security fix, no UI changes required.
