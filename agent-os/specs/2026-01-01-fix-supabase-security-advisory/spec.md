# Specification: Fix Supabase Security Advisory

## Goal

Address Supabase security advisory findings by adding `security_invoker = true` to 21 views that currently bypass RLS, and enabling RLS on the `audit_logs` table with appropriate access policies.

## User Stories

- As a platform administrator, I want database views to respect Row Level Security policies so that users cannot access data outside their authorized scope
- As a security auditor, I want audit logs protected by RLS so that only super admins can review system-wide audit trails

## Specific Requirements

**Enable RLS on audit_logs table**
- Add `ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY`
- Revoke default permissions: `REVOKE ALL ON public.audit_logs FROM authenticated, service_role`
- Grant SELECT to authenticated users (controlled by RLS policies)
- Grant INSERT to service_role only (audit logs should be system-generated)
- Create super admin read policy using `public.is_super_admin()` function
- Optionally allow users to read their own audit entries via `user_id = auth.uid()`

**Fix HIGH priority view: lsp_profiles_decrypted**
- This view exposes decrypted banking details and requires immediate attention
- Use `ALTER VIEW public.lsp_profiles_decrypted SET (security_invoker = true)` syntax
- Verify the underlying RLS on `lsp_profiles` table protects the decrypted data appropriately

**Fix MEDIUM priority rate card views**
- Apply `security_invoker = true` to: `rate_card_summary_view`, `rate_card_version_history`, `customer_rate_cards_list`, `rate_card_lane_pairs_with_access`
- These views expose rate card data which is commercially sensitive
- Use ALTER VIEW syntax where supported; fallback to DROP/CREATE if needed

**Fix MEDIUM priority usage and billing views**
- Apply `security_invoker = true` to: `usage_summary_view`, `current_usage_view`, `billable_lane_pairs_summary`
- These views expose usage metrics and billing data

**Fix MEDIUM priority relationship views**
- Apply `security_invoker = true` to: `subcontractor_rate_cards_aggregated`, `active_spot_rates`, `shipper_lsp_connections`, `lsp_partners_view`, `pending_rate_card_approvals`
- These views expose business relationships and approval workflows

**Fix LOW priority template and configuration views**
- Apply `security_invoker = true` to: `pricing_tier_limits_view`, `subscription_requests_with_details`, `charge_templates_with_usage`, `rate_cards_with_local_modifications`, `template_update_history`, `rate_card_version_status`, `charge_template_usage_stats`, `rate_card_ownership_monitor`
- Lower risk but should still enforce RLS for defense in depth

**Migration strategy**
- Create a single migration file named `fix_security_advisory_views_and_audit_logs`
- Group fixes by priority within the migration for clarity
- Use `ALTER VIEW ... SET (security_invoker = true)` syntax as primary approach
- Include comments explaining each fix for future reference
- Test each view after modification to ensure it returns data correctly with RLS applied

**Rollback plan**
- Document current state of each view before modification
- Rollback for views: `ALTER VIEW ... SET (security_invoker = false)`
- Rollback for audit_logs: `ALTER TABLE public.audit_logs DISABLE ROW LEVEL SECURITY` and restore original grants
- Keep rollback SQL as comments at the end of migration file

## Existing Code to Leverage

**migrations/20250627120003_fix_production_security_issues.sql**
- Contains pattern for fixing views with `security_invoker = true` via DROP/CREATE
- Shows proper GRANT statements after view recreation
- Example: `validation_dashboard`, `invoice_summary_view`, `invoices_with_validation` fixes

**schemas/14-super-admin.sql**
- Contains pattern for super admin access policies using `public.is_super_admin()`
- Uses `as permissive` for SELECT policies
- Follow naming convention: `super_admins_access_[table_name]`

**schemas/13-mfa.sql**
- Contains `public.is_super_admin()` function definition (already exists, do not recreate)
- Requires AAL2 (MFA) for super admin access

**schemas/03-accounts.sql and 05-memberships.sql**
- Standard RLS patterns for account-scoped data
- Pattern for REVOKE/GRANT permission setup

**migrations/20250701120000_fix_user_accounts_view_security.sql**
- Example of fixing a view security issue in production
- Confirms ALTER VIEW SET syntax is supported in Supabase

## Out of Scope

- Creating the `email_log` table (does not exist and is not needed)
- Modifying the `user_accounts` view (already has `security_invoker = true`)
- Modifying existing RLS policies on underlying tables
- Changing application code to handle RLS restrictions
- Adding new permissions to the `app_permissions` enum
- Modifying function signatures or adding new database functions
- Performance optimization of views
- Adding indexes to the audit_logs table (already exist)
- Modifying the `is_super_admin()` function
- Creating E2E tests for security (defer to dedicated testing phase)
