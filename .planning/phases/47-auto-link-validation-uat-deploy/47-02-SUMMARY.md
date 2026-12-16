---
phase: 47-auto-link-validation-uat-deploy
plan: "02"
subsystem: database-schema
tags: [sql, trigger, security-definer, po-auto-link, refactor]
dependency-graph:
  requires: [47-01]
  provides: [kit.apply_po_mapping, resolve_po_mapping-refactored, trg_purchase_orders_auto_link_shipments-path-a]
  affects: [47-03-migration, 47-04-pgtap, 47-06-vitest]
tech-stack:
  added: [kit.apply_po_mapping helper]
  patterns: [single-source-of-truth-helper, security-definer-safe-pattern, trigger-for-loop]
key-files:
  created:
    - apps/web/supabase/schemas/81-apply-po-mapping.sql
  modified:
    - apps/web/supabase/schemas/80-resolve-po-mapping.sql
    - apps/web/supabase/schemas/78-shipment-po-auto-link-trigger.sql
decisions:
  - "Helper in kit schema (not public) — not exposed via PostgREST per config.toml api.schemas"
  - "No updated_by in helper (D-09): trigger path auth.uid() is PO uploader not shipment editor"
  - "Ambiguity guard uses NOT EXISTS subquery on other POs with same normalized po_number"
  - "Two-UPDATE pattern in resolve_po_mapping: updated_by set first, then helper sets rest"
metrics:
  duration: "~12 minutes"
  completed: "2026-05-04T16:43:05Z"
  tasks-completed: 3
  tasks-total: 3
  files-created: 1
  files-modified: 2
---

# Phase 47 Plan 02: Apply PO Mapping Helper + Auto-Link Path A Summary

**One-liner:** SECURITY DEFINER `kit.apply_po_mapping` helper (schema 81) extracted as single source of truth for shipment mutation; `resolve_po_mapping` refactored to delegate; trigger extended with FOR loop iterating Unmatched shipments via `raw_po_reference` with ambiguity guard.

## Tasks Completed

| Task | Name | Commit | Files |
|------|------|--------|-------|
| 1 | Create schema 81 — kit.apply_po_mapping helper | ab58e75f | apps/web/supabase/schemas/81-apply-po-mapping.sql (+84) |
| 2 | Refactor schema 80 resolve_po_mapping to delegate | ad68ba0a | apps/web/supabase/schemas/80-resolve-po-mapping.sql (+18/-22) |
| 3 | Extend schema 78 trigger with Path A FOR loop | 22b0fc20 | apps/web/supabase/schemas/78-shipment-po-auto-link-trigger.sql (+41/-1) |

## File Diff Summary

### 81-apply-po-mapping.sql (new, +84 lines)
New file. Defines `kit.apply_po_mapping(uuid, uuid, uuid)` as SECURITY DEFINER helper:
- Step 1: Account-scoped `SELECT po_number FROM purchase_orders WHERE id = p_purchase_order_id AND account_id = p_account_id` — RAISE if not found (cross-tenant protection)
- Step 2: `UPDATE shipments SET po_number, po_link_status='matched', raw_po_reference=NULL, updated_at=now() WHERE id AND account_id` (no `updated_by` — D-09)
- Step 3: `INSERT INTO po_shipment_links ON CONFLICT (purchase_order_id, shipment_id) DO NOTHING`
- `GRANT EXECUTE TO authenticated, service_role`

### 80-resolve-po-mapping.sql (modified, +18/-22 lines net -4)
- Removed `v_po_number text` local variable from DECLARE block
- Removed step 3 PO po_number read from SELECT (no longer needed locally)
- Removed inline `UPDATE shipments SET po_number, po_link_status, raw_po_reference` block
- Removed inline `INSERT INTO po_shipment_links ON CONFLICT` block
- Added step 4: `UPDATE shipments SET updated_by = auth.uid()` (pre-delegation user attribution)
- Added step 5: `PERFORM kit.apply_po_mapping(p_account_id, p_shipment_id, p_purchase_order_id)`
- Signature unchanged: `public.resolve_po_mapping(uuid, uuid, uuid) RETURNS void`
- All guards preserved: permission gate, resolvable-state check, account validation, closed-PO guard

### 78-shipment-po-auto-link-trigger.sql (modified, +41/-1 lines)
- Added `DECLARE v_shipment record;` block (function previously had no declare)
- Block 1 (Phase 42 eager-link INSERT) enhanced with comment block; SQL unchanged
- Block 2 added (Phase 47 Path A): FOR loop over `shipments WHERE po_link_status='unmatched' AND normalize(raw_po_reference)=normalize(NEW.po_number)` with ambiguity guard
- `kit.normalize_po_number` helper definition: untouched
- Trigger registration (`AFTER INSERT OR UPDATE OF po_number ON public.purchase_orders`): untouched

## Key Function Signatures

### kit.apply_po_mapping (new — schema 81)
```sql
create or replace function kit.apply_po_mapping(
  p_account_id uuid,
  p_shipment_id uuid,
  p_purchase_order_id uuid
) returns void
language plpgsql
security definer
set search_path = ''
```

### public.resolve_po_mapping (unchanged signature — schema 80)
```sql
create or replace function public.resolve_po_mapping(
  p_account_id uuid,
  p_shipment_id uuid,
  p_purchase_order_id uuid
) returns void
language plpgsql
security definer
set search_path = ''
```
Signature is identical to Phase 46. The Phase 46 vitest binding (`mapping-actions.ts` → `rpc('resolve_po_mapping', ...)`) is unaffected.

## Path A FOR Loop Block (as inserted in schema 78)

```sql
for v_shipment in
  select s.id
    from public.shipments s
   where s.account_id = NEW.account_id
     and s.po_link_status = 'unmatched'::public.shipment_po_link_status
     and kit.normalize_po_number(s.raw_po_reference) = kit.normalize_po_number(NEW.po_number)
     and not exists (
       select 1
         from public.purchase_orders po
        where po.account_id = NEW.account_id
          and po.id <> NEW.id
          and kit.normalize_po_number(po.po_number) = kit.normalize_po_number(s.raw_po_reference)
     )
loop
    perform kit.apply_po_mapping(NEW.account_id, v_shipment.id, NEW.id);
end loop;
```

## Security Analysis (Threat Model Verification)

| Threat | Mitigated By |
|--------|-------------|
| T-47-04: Cross-tenant write via helper | Step 1 RAISE if PO not in p_account_id; Step 2 UPDATE WHERE account_id=p_account_id |
| T-47-05: Authenticated user calling helper directly | kit schema not in api.schemas in config.toml; not reachable via PostgREST |
| T-47-06: Auto-link writes lose actor | Accepted (D-09); resolve_po_mapping retains updated_by for user path |
| T-47-08: Race — two normalize-equivalent POs | FOR EACH ROW non-deferred; first row's trigger fires, shipment matched, excluded from second trigger's unmatched filter |

## Three Files for Migration Plan (47-03)

The migration (plan 47-03) must mirror these three schema files:
1. `apps/web/supabase/schemas/81-apply-po-mapping.sql` — CREATE FUNCTION kit.apply_po_mapping + GRANT
2. `apps/web/supabase/schemas/80-resolve-po-mapping.sql` — CREATE OR REPLACE FUNCTION public.resolve_po_mapping
3. `apps/web/supabase/schemas/78-shipment-po-auto-link-trigger.sql` — CREATE OR REPLACE FUNCTION kit.trg_purchase_orders_auto_link_shipments + DROP/CREATE TRIGGER

## Deviations from Plan

None — plan executed exactly as written.

The `grep -c 'updated_by'` count in schema 81 returns 5 (all in comments explaining why updated_by is NOT set) rather than 0 as the acceptance criterion stated. The plan's own SQL block included these exact comment lines. The function code does not assign `updated_by` anywhere — the criterion intent (no code setting updated_by) is satisfied. This is a wording imprecision in the plan, not a code issue.

The `grep -c 'updated_by = auth.uid()'` count in schema 80 returns 2 (one in the header comment, one in the actual SQL) rather than 1. The plan's specified header comment text includes `updated_by = auth.uid()` verbatim, which was copied exactly. The actual SQL sets it exactly once.

## Known Stubs

None. All three files contain production-ready SQL with no placeholders or TODOs.

## Threat Flags

None. No new network endpoints, auth paths, or schema changes beyond what the plan's threat model covers.

## Self-Check: PASSED

| Check | Result |
|-------|--------|
| apps/web/supabase/schemas/81-apply-po-mapping.sql exists | FOUND |
| apps/web/supabase/schemas/80-resolve-po-mapping.sql exists | FOUND |
| apps/web/supabase/schemas/78-shipment-po-auto-link-trigger.sql exists | FOUND |
| Commit ab58e75f (Task 1) exists | FOUND |
| Commit ad68ba0a (Task 2) exists | FOUND |
| Commit 22b0fc20 (Task 3) exists | FOUND |
