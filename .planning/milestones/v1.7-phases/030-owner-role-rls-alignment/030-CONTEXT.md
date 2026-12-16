# Phase 30: Owner Role RLS Alignment - Context

**Gathered:** 2026-04-11
**Status:** Ready for planning

<domain>
## Phase Boundary

Fix two P0 RLS policies so that users with the `owner` account role (non-primary-owner) can exercise their already-seeded `settings.manage` and `purchase_orders.manage` permissions. Changes are additive only — primary owner capabilities remain unchanged, non-owner roles remain blocked.

Specifically:
1. **PERM-01**: `accounts_self_update` RLS policy gains an additive `OR has_permission('settings.manage')` clause, allowing owner-role users to update team name, slug, and logo via `/home/[account]/settings`.
2. **PERM-02**: `purchase_orders_delete` and `po_line_items_delete` RLS policies gain an additive `OR has_permission('purchase_orders.manage')` clause, allowing owner-role users to delete Purchase Orders.
3. **PERM-03**: Primary owner retains full capabilities with no regression.
4. **PERM-04**: Non-owner roles without `settings.manage` / `purchase_orders.manage` remain blocked.

</domain>

<decisions>
## Implementation Decisions

### Migration Structure
- **D-01:** Single migration file covering both PERM-01 and PERM-02 policy changes. Both fixes share the same root cause (P0 findings from research), ship as one PR, and should be atomic. File name: `fix_owner_role_rls_alignment.sql`.

### Schema Workflow
- **D-02:** Schema-first + hand-written migration. Edit `schemas/03-accounts.sql` and `schemas/72-purchase-orders-rls.sql` first so the snapshot stays authoritative (per CLAUDE.md convention), then hand-write the migration as `DROP POLICY` + `CREATE POLICY` for each of the 3 policies (`accounts_self_update`, `purchase_orders_delete`, `po_line_items_delete`). Skip `supabase:db:diff` — it's unreliable for pure RLS policy changes.

### Verification Strategy
- **D-03:** pgTAP test suite + manual UI UAT (belt-and-suspenders).
  - **pgTAP**: New `tests/database/owner-role-rls.test.sql` using existing `basejump-supabase_test_helpers` + `tests.create_supabase_user` + `makerkit.authenticate_as` pattern. Cover 6+ assertions:
    1. Owner-role user can UPDATE accounts (name) — PERM-01
    2. Primary owner can UPDATE accounts — PERM-03 no-regression
    3. Member-role user UPDATE accounts fails silently — PERM-04
    4. Owner-role user can DELETE purchase_orders — PERM-02
    5. Primary owner can DELETE purchase_orders — PERM-03 no-regression
    6. lsp_user DELETE purchase_orders fails silently — PERM-04
  - **Manual UAT**: Log in as test owner-role user in dev env, try Team Name form, logo upload, and PO delete via the actual UI.

### Protect-Trigger Test Coverage
- **D-04:** Explicitly assert in the pgTAP test that `kit.protect_account_fields()` still blocks an owner-role user from modifying `primary_owner_user_id`, `id`, `is_personal_account`, and `email`. Four additional assertions matching the error message `'You do not have permission to update this field'`. This locks in the contract PERM-01 depends on and catches future regressions.

### Claude's Discretion
- Exact test fixture setup (number of test users, team account naming, role assignment mechanics)
- pgTAP test structure (number of plan items, assertion grouping)
- Migration SQL formatting and comments

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### RLS Policy Files (the actual fix targets)
- `apps/web/supabase/schemas/03-accounts.sql` lines 92-106 — `accounts_self_update` policy (PERM-01 target)
- `apps/web/supabase/schemas/72-purchase-orders-rls.sql` lines 41-72 — `purchase_orders_delete` and `po_line_items_delete` policies (PERM-02 target)

### Protect Trigger (critical safety guard)
- `apps/web/supabase/schemas/03-accounts.sql` lines 189-206 — `kit.protect_account_fields()` trigger. Must NOT be weakened. Tests must prove it still blocks sensitive columns for owner-role users.

### Permission Infrastructure (do not modify, just reference)
- `apps/web/supabase/schemas/06-roles-permissions.sql` lines 45-67 — `public.has_permission()` function
- `apps/web/supabase/schemas/05-memberships.sql` lines 117-138 — `public.has_role_on_account()` function
- `apps/web/supabase/schemas/03-accounts.sql` lines 162-175 — `public.is_account_owner()` function

### Permission Seeds (verify owner role has correct permissions)
- `apps/web/supabase/schemas/17-roles-seed.sql` — default owner/member role seeds (core permissions)
- `apps/web/supabase/schemas/75-purchase-orders-permission-seeding.sql` — PO permission seeds for owner role
- `apps/web/supabase/schemas/53-inaudit-roles-seed.sql` lines 79-94 — owner role InAudit permission grants

### Research (gap analysis)
- `.planning/research/owner-vs-primary-owner-capabilities.md` — full 9-gap analysis, P0/P1/P2 prioritization, and fix recommendations
- `.planning/GSD_OwnerRolePermissions.md` — scoping document (2 P0 fixes only)

### Existing Pattern (PERM-02 should mirror these)
- `apps/web/supabase/schemas/52-inaudit-rls-policies.sql` — invoices_delete uses `has_permission(... 'invoices.admin')` OR `is_account_owner()` pattern
- `apps/web/supabase/schemas/65-shipment-tracking-rls-policies.sql` — shipments_delete uses similar pattern

### Testing Convention
- `apps/web/supabase/tests/database/account-permissions.test.sql` — existing pgTAP test for permission assertions (reference for pattern)
- `apps/web/supabase/tests/database/00000-makerkit-helpers.sql` — test helpers setup

### Server Action (no changes needed — will auto-work once RLS is fixed)
- `packages/features/team-accounts/src/server/actions/team-details-server-actions.ts` lines 11-67 — `updateTeamAccountName` relies entirely on RLS, no explicit permission check

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- **pgTAP test helpers**: `basejump-supabase_test_helpers` extension + `tests.create_supabase_user` + `makerkit.authenticate_as` pattern already established across 24 test files
- **`public.has_permission()`**: Ready to use in RLS policies — takes `(user_id, account_id, permission_name)` and returns boolean
- **`public.is_account_owner()`**: Pure `primary_owner_user_id = auth.uid()` lookup — will remain as the first OR clause in the updated policies

### Established Patterns
- RLS DELETE policies in invoices/shipments use `has_permission(...) OR is_account_owner()` — PERM-02 should match exactly
- Migration workflow: `pnpm --filter web supabase migration new <name>` creates timestamped file, `pnpm --filter web supabase db push` applies it
- Schema files in `schemas/` are the source of truth; migrations track incremental changes

### Integration Points
- `accounts_self_update` policy is the sole gate for `UPDATE` on `public.accounts` by authenticated users — changing it affects team settings (name, slug, logo), but `kit.protect_account_fields()` trigger still blocks dangerous column mutations
- PO DELETE policies gate the "Delete" button behavior on `apps/web/app/home/[account]/purchase-orders/[id]/_components/po-detail-actions.tsx` (or similar)
- Server actions (`updateTeamAccountName`, `updateTeamAccountImage`) have NO explicit permission checks — they rely entirely on RLS, so they'll "just work" once the policy is fixed

</code_context>

<specifics>
## Specific Ideas

No specific requirements — open to standard approaches. The fix surface is intentionally minimal (3 policy DROP/CREATE pairs + pgTAP test file).

</specifics>

<deferred>
## Deferred Ideas

None — discussion stayed within phase scope. P1/P2 items are already tracked in REQUIREMENTS.md "Future Requirements" section.

</deferred>

---

*Phase: 030-owner-role-rls-alignment*
*Context gathered: 2026-04-11*
