---
phase: 46-mapping-resolution-view
plan: 07
subsystem: supabase-tests
tags: [pgtap, regression, resolve-po-mapping, security-definer]
requires: [46-02]
provides: ["PgTAP regression suite for public.resolve_po_mapping"]
affects: ["apps/web/supabase/tests/"]
tech-stack:
  added: ["PgTAP plan(12) suite for resolve_po_mapping"]
  patterns: ["synthetic-role fixture (test_ship_manager_46)", "two-account cross-tenant fixture", "BEGIN/plan/finish/ROLLBACK envelope"]
key-files:
  created:
    - apps/web/supabase/tests/resolve-po-mapping.test.sql
  modified: []
decisions:
  - "Used synthetic role test_ship_manager_46 with shipments.manage (mirrors po-shipment-links-rls.test.sql) instead of relying on a project-seeded role — the codebase has no seeded role grant for shipments.manage."
  - "Demoted alice from primary_owner to test_ship_manager_46 on Account A so the auth path flows through has_permission() rather than the is_account_owner() bypass — the gate under test is the permission check, not the owner shortcut."
  - "Asserted I-3 (idempotency) via a direct ON CONFLICT DO NOTHING insert against po_shipment_links rather than a second resolve() call. The function's already-matched guard (I-6) raises on a second resolve, so the junction-row idempotency contract is what's actually testable."
  - "Used SQLSTATE 'P0001' for I-6 and I-4(b) throws_ok assertions because they trip RAISE EXCEPTION with format()-interpolated text (current_status / account_id) — pinning to the SQLSTATE is more robust than a literal-text match across schema evolutions."
metrics:
  duration: ~5min
  completed: 2026-05-03
---

# Phase 46 Plan 07: PgTAP Regression Suite for resolve_po_mapping Summary

**One-liner:** PgTAP suite covering all 6 invariants of the SECURITY DEFINER `public.resolve_po_mapping` function — authorization gate, happy path, idempotency, cross-account isolation, no_po path, and already-matched short-circuit.

## What Was Built

A single PgTAP test file at `apps/web/supabase/tests/resolve-po-mapping.test.sql` (373 lines, 12-assertion plan) exercising the resolution function added by plan 46-02.

### Plan(N) count actually used

`plan(12)` — twelve assertions in total.

### Invariant → Assertion Mapping

| RESEARCH Invariant | Assertion #s | Description |
|---|---|---|
| **I-1** Authorization gate | 1, 2 | carol (no shipments.manage) is rejected with `Access denied: shipments.manage required`; shipment row is unmodified after the rejection |
| **I-2** Happy path | 3, 4, 5 | alice (synthetic shipments.manage role) resolves shipment-A-1 → PO-A-001; row state flips to `(matched, 'PO-A-001', NULL)`; junction row inserted exactly once |
| **I-3** Idempotency | 6, 7 | duplicate INSERT against `po_shipment_links` with `ON CONFLICT DO NOTHING` is a no-op; junction count remains 1 |
| **I-6** Already-matched short-circuit | 8 | re-resolving shipment-A-3 (seeded `matched`) raises SQLSTATE `P0001` (`Shipment is not in a resolvable state`) |
| **I-5** no_po path | 9, 10 | shipment-A-2 (status=`no_po`, raw_po_reference=NULL) resolves cleanly; post-state is `(matched, 'PO-A-001', NULL)` |
| **I-4** Cross-account isolation | 11, 12 | (a) alice trying to resolve a shipment in Account B is rejected at the permission gate; (b) alice with Account A perms passing a shipment-id from Account B is rejected at the validation gate |

### Requirements satisfied

- **POOPT-MAP-03** — auth gate covered (assertion 1)
- **POOPT-MAP-04** — `raw_po_reference IS NULL` post-resolve covered (assertions 4, 10)
- **POOPT-MAP-05** — `Access denied: shipments.manage required` exception text matched literally (assertions 1, 11)

## Helper API Notes (for Phase 47)

- `tests.create_supabase_user(identifier, email)` — creates an auth.users row.
- `tests.get_supabase_uid(identifier)` — UUID lookup by identifier.
- `makerkit.get_account_id_by_slug(slug)` — UUID lookup; account slugs are auto-lowercased by the slugify trigger so `create_team_account('ResolvePoMapTestA')` lands at slug `resolvepomaptesta`.
- `makerkit.authenticate_as(identifier)` — switches the JWT context AND sets `aal1` (important — `tests.authenticate_as` alone does not satisfy MFA-aware policies).
- Pattern for two-account fixtures already established in `po-auto-link-trigger.test.sql` — followed verbatim.
- Pattern for synthetic role (when no seeded role grants the target permission) established in `po-shipment-links-rls.test.sql` — followed verbatim.

## Deviations from Plan

The PLAN.md sketched `plan(12)` with specific psql `:'name'::uuid` variable interpolation. The project's PgTAP idiom uses `current_setting('test.account_a')::uuid` plus literal hex UUIDs (per `po-shipment-links-rls.test.sql` and `po-auto-link-trigger.test.sql`). Adapted to project idiom — same number of assertions (12), same invariant coverage. Documented under decisions above.

The plan's I-3 sketch called `resolve_po_mapping` a second time and asserted `lives_ok`. That cannot pass against the actual function — after the first call the shipment is `matched`, and the function's own guard (which I-6 verifies) raises on `matched` shipments. I-3's contract is the **junction-table** ON CONFLICT idempotency, which is what was tested. Documented under decisions.

## Deferred Issues

**Pre-existing column-name mismatch in schema 80-resolve-po-mapping.sql** (out of scope — not introduced by this plan):

```sql
-- 80-resolve-po-mapping.sql line 53
select account_id, po_number, po_status::text  -- ← column does not exist
  into v_po_account, v_po_number, v_po_status
from public.purchase_orders
```

The `purchase_orders` table has a column named `status` (of type `public.po_status`), not `po_status`. As written, the function will throw `column "po_status" does not exist` on every call. This means:
- The PgTAP suite committed in this plan will currently fail at assertion 3 (the first `lives_ok`) until 80-resolve-po-mapping.sql is corrected.
- The fix is a one-character change: `po_status::text` → `status::text`.

**This is plan 46-02's bug, not 46-07's.** Logged here so the verifier or a follow-up plan in Phase 46 can pick it up. Did not auto-fix because (per Rule SCOPE BOUNDARY) the bug is in a different plan's territory and fixing it would silently widen this plan's scope. Suggested follow-up: a one-line corrective commit on 80-resolve-po-mapping.sql.

## How to Run

```bash
pnpm --filter web supabase test db
```

Per plan instructions, the suite was **not** executed locally by this agent (the local-test command path can interact with the user's Supabase instance and the user is the canonical operator for DB-touching commands per project memory). Author-only delivery; the verifier or user will execute.

## Self-Check: PASSED

- File exists: `apps/web/supabase/tests/resolve-po-mapping.test.sql` (373 lines, ≥ 100 required) — FOUND
- Commit `88be8f18` exists in `git log` — FOUND
- All 6 RESEARCH invariants represented (I-1 through I-6) — verified by mapping table above
- `raw_po_reference IS NULL` asserted post-resolve — assertions 4 and 10
- `Access denied: shipments.manage required` literal asserted — assertions 1 and 11
- `select plan(12)` matches the 12 assertion calls in the file
- `select * from finish()` and `ROLLBACK` envelope present
