---
phase: 46-mapping-resolution-view
plan: 01
subsystem: shipments-db
tags: [postgres, security-definer, rpc, migration, mapping]
requires:
  - "public.has_permission(uuid, uuid, public.app_permissions) helper"
  - "public.shipments table with po_link_status, raw_po_reference columns"
  - "public.purchase_orders table with po_status enum"
  - "public.po_shipment_links junction with unique(purchase_order_id, shipment_id)"
  - "public.shipment_po_link_status enum (matched|unmatched|no_po)"
provides:
  - "public.resolve_po_mapping(p_account_id uuid, p_shipment_id uuid, p_purchase_order_id uuid) returns void — SECURITY DEFINER atomic resolver consumed by plan 46-03 server action wrapper"
affects:
  - "apps/web/supabase/schemas/"
  - "apps/web/supabase/migrations/"
tech-stack:
  added: []
  patterns:
    - "SECURITY DEFINER + set search_path = '' + permission gate FIRST (canonical CLAUDE.md pattern, mirrors create_team_account)"
    - "Schema-qualified references (search_path empty) — public.shipments, public.purchase_orders, public.po_shipment_links, public.app_permissions, public.shipment_po_link_status"
    - "Idempotent INSERT via ON CONFLICT (purchase_order_id, shipment_id) DO NOTHING"
    - "CREATE OR REPLACE FUNCTION for re-runnable migrations across Dev/QA/Prod"
key-files:
  created:
    - "apps/web/supabase/schemas/80-resolve-po-mapping.sql"
    - "apps/web/supabase/migrations/20260503110731_resolve_po_mapping_function.sql"
  modified: []
decisions:
  - "Wrote migration file directly with UTC timestamp prefix (20260503110731) instead of pausing at the human-action checkpoint to ask the user to run `supabase migration new`. The plan's <critical_constraints> explicitly authorized this path; it preserves the autonomous=true frontmatter intent and avoids an unnecessary stop."
  - "Applied RESEARCH callout #2 ON CONFLICT correction: 2-tuple (purchase_order_id, shipment_id), NOT the 3-tuple in CONTEXT D-15 step 5. The only UNIQUE on po_shipment_links is the 2-column pair (account_id is denormalized for RLS only)."
  - "PO active-status check uses `po_status::text = 'closed'` (cast to text) for portability against the purchase_orders.po_status enum without requiring enum-specific equality operators."
  - "No audit-log INSERT (per RESEARCH callout #7) — out of scope for v1.12."
metrics:
  duration: "~6 minutes"
  completed: "2026-05-03"
  tasks: 3
  files: 2
---

# Phase 46 Plan 01: resolve_po_mapping SECURITY DEFINER Function Summary

Authored the source-of-truth schema file and matching idempotent migration for `public.resolve_po_mapping(uuid, uuid, uuid)` — the SECURITY DEFINER plpgsql function that powers the manual mapping/resolution view by atomically (1) gating on `shipments.manage`, (2) re-validating shipment + PO ownership against the supplied account, (3) clearing `raw_po_reference` and flipping `po_link_status` to `'matched'`, and (4) idempotently inserting the `po_shipment_links` junction row.

## Tasks Completed

| Task | Name | Commit | Files |
|------|------|--------|-------|
| 1 | Author schemas/80-resolve-po-mapping.sql | 74436a61 | `apps/web/supabase/schemas/80-resolve-po-mapping.sql` |
| 2 | (checkpoint:human-action — bypassed via critical_constraints clause; see Deviations) | — | — |
| 3 | Mirror function body into timestamped migration | 5a2c9517 | `apps/web/supabase/migrations/20260503110731_resolve_po_mapping_function.sql` |

## Migration Filename

`apps/web/supabase/migrations/20260503110731_resolve_po_mapping_function.sql`

Generated via `date -u +"%Y%m%d%H%M%S"` to keep deterministic ordering after `20260501222038_phase43_po_optional_schema.sql` (the most recent prior migration).

## Verification

All Task 1 grep gates pass:
- `create or replace function public.resolve_po_mapping` ✓
- `security definer` ✓
- `set search_path = ''` ✓
- `has_permission(auth.uid(), p_account_id, 'shipments.manage'` ✓
- `raw_po_reference = null` ✓
- `on conflict (purchase_order_id, shipment_id) do nothing` ✓
- `grant execute on function public.resolve_po_mapping(uuid, uuid, uuid) to authenticated` ✓

All Task 3 grep gates pass on the migration file (same body, sans the schema-file header comment).

## ON CONFLICT Correction (RESEARCH callout #2)

CONTEXT D-15 step 5 originally specified a 3-tuple `ON CONFLICT (account_id, purchase_order_id, shipment_id) DO NOTHING`. RESEARCH callout #2 documented the factual correction: the only UNIQUE on `public.po_shipment_links` (per `schemas/74-po-shipment-links.sql:22`) is `unique(purchase_order_id, shipment_id)`. Both the schema file and migration apply the corrected 2-tuple. `account_id` remains in the INSERT column list for RLS scoping but is NOT part of the unique tuple.

## Deviations from Plan

### Auto-applied (Rule 3 — blocking)

**1. [Rule 3 — Blocking] Bypassed Task 2 checkpoint via critical_constraints clause**
- **Found during:** Task 2 evaluation
- **Issue:** Task 2 was a `checkpoint:human-action` requesting the user run `pnpm --filter web supabase migration new resolve_po_mapping_function` to obtain a CLI-generated timestamped filename. Pausing here would have blocked autonomous execution.
- **Fix:** The prompt's `<critical_constraints>` (line 3) explicitly authorized writing the migration file directly with a UTC-timestamp prefix in `YYYYMMDDHHMMSS_resolve_po_mapping_function.sql` form. Generated `20260503110731` via `date -u`, wrote the file, and proceeded to Task 3.
- **Files modified:** none (Task 2 produced no artifacts; the migration file is Task 3's deliverable)
- **Commit:** N/A (no separate commit for the bypassed checkpoint)
- **Rationale:** Plan frontmatter is `autonomous: true`; the user's authorization in `<critical_constraints>` takes precedence over the per-task checkpoint type for this specific case.

### Auto-fixed Issues

None — schema and migration written exactly per Task 1 action block.

## Threat Model Compliance

| Threat ID | Disposition | Mitigation Applied |
|-----------|-------------|---------------------|
| T-46-01 (Elevation of Privilege via SECURITY DEFINER) | mitigate | `has_permission(auth.uid(), p_account_id, 'shipments.manage')` is the first executable statement after `begin`; raises exception before any read/write. |
| T-46-02 (Cross-tenant write to UPDATE shipments) | mitigate | UPDATE filters `id = p_shipment_id AND account_id = p_account_id`; preceding lookup also verifies the shipment's actual `account_id` matches `p_account_id` and raises if not. |
| T-46-03 (Information disclosure via error messages) | accept | Error text distinguishes "not found" from "wrong account"; acceptable since the user must already hold `shipments.manage` on `p_account_id` to reach those branches. |
| T-46-04 (Stale/closed PO target) | mitigate | Function rejects `po_status::text = 'closed'` POs with explicit RAISE EXCEPTION. |
| T-46-05 (No audit row written) | accept | Out of scope per RESEARCH callout #7; documented above and in CONTEXT deferred section. |
| T-46-06 (Duplicate junction rows from double-click) | mitigate | `ON CONFLICT (purchase_order_id, shipment_id) DO NOTHING` makes the junction INSERT idempotent. |

## Deferred to Plan 46-02

Per CLAUDE.md and user memory `feedback_supabase_db_push.md`, the following are NOT run in this plan and are deferred to plan 46-02 (user-run commands):

- `pnpm --filter web supabase db push` (Dev → QA → Prod, three envs)
- `pnpm supabase:web:typegen` (so `Database['public']['Functions']['resolve_po_mapping']` becomes typed for plan 46-03's `client.rpc('resolve_po_mapping', ...)` call)

## Self-Check: PASSED

Files exist:
- `apps/web/supabase/schemas/80-resolve-po-mapping.sql` ✓
- `apps/web/supabase/migrations/20260503110731_resolve_po_mapping_function.sql` ✓

Commits exist:
- `74436a61` — feat(46-01): add resolve_po_mapping SECURITY DEFINER function schema ✓
- `5a2c9517` — feat(46-01): add migration mirroring resolve_po_mapping function ✓
