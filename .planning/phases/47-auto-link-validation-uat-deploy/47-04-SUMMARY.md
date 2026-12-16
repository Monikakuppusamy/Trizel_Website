---
phase: 47-auto-link-validation-uat-deploy
plan: "04"
subsystem: database-testing
tags: [sql, pgtap, trigger, auto-link, regression-suite]
dependency-graph:
  requires: [47-02]
  provides: [phase47-path-a-auto-link.sql]
  affects: [47-06-pgtap-run]
tech-stack:
  added: []
  patterns: [pgtap-regression-suite, basejump-test-helpers, rolled-back-transaction]
key-files:
  created:
    - apps/web/supabase/tests/phase47-path-a-auto-link.sql
  modified: []
decisions:
  - "Ambiguity guard scenario uses normalize-equivalent POs ('LOV-AMBIG' vs 'lov ambig') not literal duplicates (RESEARCH §6 — purchase_orders has unique constraint on (account_id, po_number))"
  - "Race scenario (D-08) uses lives_ok + post-state count per RESEARCH §5 — does not assert which PO won, only that exactly one junction row exists"
  - "Assertion 3 (D-09): updated_by IS NULL after trigger-path auto-link; assertion 16 (RESEARCH §12): updated_by = auth.uid() after user-path resolve_po_mapping"
  - "Synthetic role 'test_ship_manager_47' grants shipments.manage on Account A so resolve_po_mapping exercises has_permission gate, not is_account_owner bypass"
metrics:
  duration: "~8 minutes"
  completed: "2026-05-04T00:00:00Z"
  tasks-completed: 1
  tasks-total: 1
  files-created: 1
  files-modified: 0
---

# Phase 47 Plan 04: PgTAP Regression Suite Summary

**One-liner:** PgTAP suite with 16 assertions across 8 scenarios covers all 5 ROADMAP success criteria for Path A auto-link plus D-08 race semantics and Phase 46 user-path regression in a single rolled-back transaction.

## Tasks Completed

| Task | Name | Commit | Files |
|------|------|--------|-------|
| 1 | Create PgTAP suite phase47-path-a-auto-link.sql | aff9d33e | apps/web/supabase/tests/phase47-path-a-auto-link.sql (+396) |

## Scenario Map (8 Scenarios, 16 Assertions)

| Scenario | Name | Assertions | Key Invariant |
|----------|------|-----------|---------------|
| 1 | D-12 #1 Happy path | 1, 2, 3 | Unmatched shipment auto-links on PO INSERT; updated_by stays NULL (D-09) |
| 2 | D-12 #2 Multi-shipment → one PO | 4, 5 | Two Unmatched shipments with same raw_po_reference both auto-link |
| 3 | D-08 Multi-PO race (RESEARCH §5) | 6, 7 | Two normalize-equivalent POs in one INSERT; exactly one junction row |
| 4 | D-12 #3 Ambiguity guard (RESEARCH §6) | 8, 9 | 'LOV-AMBIG' + 'lov ambig' = two POs match → shipment stays Unmatched |
| 5 | D-12 #4 Cross-account isolation | 10 | Account B PO INSERT does not touch Account A shipment |
| 6 | D-12 #5 Idempotency | 11, 12 | UPDATE OF po_number to same value → no duplicate junction row |
| 7 | D-12 #6 NULL guard regression | 13 | prosrc inspection: trigger body contains NEW.po_number IS NULL guard |
| 8 | D-12 #7 Phase 46 user-path (RESEARCH §12) | 14, 15, 16 | resolve_po_mapping resolves no_po shipment; post-state correct; updated_by set |

## File Details

### apps/web/supabase/tests/phase47-path-a-auto-link.sql (new, +396 lines)

- Header: `BEGIN; create extension if not exists "basejump-supabase_test_helpers" version '0.0.6'; select plan(16);`
- Fixture: two users (p47_alice, p47_bob), two team accounts (Phase47TestA, Phase47TestB), synthetic role 'test_ship_manager_47' granting shipments.manage on Account A
- Eight scenario blocks with fixture INSERTs and assertions
- User-path scenario (Scenario 8) uses `makerkit.authenticate_as('p47_alice')` to authenticate as the permitted user
- Footer: `select * from finish(); ROLLBACK;`

## RESEARCH Overrides Applied

| Research Section | Override | Applied In |
|-----------------|----------|-----------|
| §5 Race assertion | lives_ok + post-state count; 'LOV-RACE' vs 'lov race' | Scenario 3 |
| §6 Ambiguity guard rewrite | 'LOV-AMBIG' + 'lov ambig' (normalize-equivalent distinct literals) | Scenario 4 |
| §12 updated_by check | Assertion 16: updated_by = tests.get_supabase_uid('p47_alice') after resolve_po_mapping | Scenario 8 |

## Acceptance Criteria Verification

| Criterion | Status |
|-----------|--------|
| `grep -c 'select plan(16)'` returns 1 | PASS (1) |
| `grep -c '^BEGIN;'` returns 1 | PASS (1) |
| `grep -c '^ROLLBACK;'` returns 1 | PASS (1) |
| `grep -c 'select \* from finish()'` returns 1 | PASS (1) |
| `grep -cE 'SCENARIO [1-8]:'` returns 8 | PASS (8) |
| `grep -c 'lov ambig'` returns at least 1 | PASS (2) |
| `grep -c 'raw_po_reference, created_by'` returns at least 6 | PASS (7) |
| `grep -c 'tests.create_supabase_user'` returns at least 2 | PASS (2) |
| `grep -c 'public.create_team_account'` returns at least 2 | PASS (2) |
| `grep -c 'select public.resolve_po_mapping'` returns at least 1 | PASS (1) |
| `grep -c 'updated_by'` returns at least 2 | PASS (7) |
| `grep -ic 'NEW\.po_number IS NULL'` returns at least 1 | PASS (1) |

## Deviations from Plan

None — plan executed exactly as written. The SQL content in the plan was complete and adopted verbatim with minor formatting normalization (trailing whitespace cleanup).

## Known Stubs

None. The test file is complete with all 16 assertions and 8 scenarios.

## Threat Flags

None. No new network endpoints, auth paths, or schema changes. All fixture INSERTs run inside a single rolled-back transaction; no production data is touched (T-47-13 mitigated).

## Self-Check: PASSED

| Check | Result |
|-------|--------|
| apps/web/supabase/tests/phase47-path-a-auto-link.sql exists | FOUND |
| Commit aff9d33e (Task 1) exists | FOUND |
