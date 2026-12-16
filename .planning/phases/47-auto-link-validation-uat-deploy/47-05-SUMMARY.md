---
phase: 47-auto-link-validation-uat-deploy
plan: "05"
subsystem: uat-docs
tags: [uat, seed, fixtures, documentation]
dependency_graph:
  requires: []
  provides: [uat-checklist, uat-seed-fixture]
  affects: [47-06-user-action-plan]
tech_stack:
  added: []
  patterns: [idempotent-sql-fixture, checkbox-uat-checklist]
key_files:
  created:
    - .planning/phases/47-auto-link-validation-uat-deploy/47-UAT.md
    - .planning/phases/47-auto-link-validation-uat-deploy/fixtures/47-uat-seed.sql
  modified: []
decisions:
  - "Seed file placed under .planning/phases/.../fixtures/ (NOT in apps/web/supabase/) per RESEARCH §12 lock — avoids any auto-load path to production"
  - "POs use ON CONFLICT (account_id, po_number) DO NOTHING for idempotency; Unmatched shipment row has no unique constraint on raw_po_reference (user must prune manually on re-run)"
  - ":account_id psql variable approach chosen over hardcoded UUID — user must hand-substitute before pasting into Supabase Studio"
metrics:
  duration: "~5m"
  completed: "2026-05-04"
  tasks_completed: 2
  files_created: 2
---

# Phase 47 Plan 05: UAT Seed Fixture + Checklist Summary

**One-liner:** 5-scenario UAT checklist and idempotent SQL seed fixture for Phase 47 Path A auto-link browser walkthrough.

## What Was Built

Two documentation/fixture artifacts that gate the Phase 47 UAT walkthrough (plan 47-06):

### 1. `47-uat-seed.sql` — UAT Seed Fixture

Path: `.planning/phases/47-auto-link-validation-uat-deploy/fixtures/47-uat-seed.sql`

- Inserts two POs (`LOV-EXIST`, `LOV-PRESEED`) idempotently via `ON CONFLICT (account_id, po_number) DO NOTHING`.
- Inserts one Unmatched shipment with `raw_po_reference = 'LOV-XTEST2'` for Scenario (e) auto-link testing.
- Uses `:account_id` psql variable — user must replace with their local team-account UUID before pasting into Supabase Studio.
- Includes lookup query comments referencing Lovisa Corp (`b4000000-0000-0000-0000-000000000004`) and ACME Logistics UUIDs from `seed.sql`.
- Verification SELECTs embedded as comments at bottom of file.

### 2. `47-UAT.md` — 5-Scenario UAT Checklist

Path: `.planning/phases/47-auto-link-validation-uat-deploy/47-UAT.md`

**5 scenario one-line summaries:**

| # | Scenario | Key Assertion |
|---|----------|---------------|
| (a) | Happy path — valid PO | Upload CSV with `LOV-EXIST`; shipment appears matched, no pill, `po_link_status='matched'` |
| (b) | Unmatched PO | Upload CSV with `LOV-XTEST` (no PO exists); amber Unmatched pill, `raw_po_reference='LOV-XTEST'` stored |
| (c) | Blank PO | Upload CSV with empty PO field; grey No PO pill, `po_link_status='no_po'`, `raw_po_reference` NULL |
| (d) | Mapping view manual resolve | Navigate to `/home/[account]/shipments/unmatched-pos`; assign PO via combobox; row drops off queue, `po_link_status='matched'` |
| (e) | Auto-link via PO upload | Seeded Unmatched shipment (`LOV-XTEST2`) auto-links when PO batch with `LOV-XTEST2` is uploaded; amber pill clears without visiting mapping view; `updated_by` is NULL (D-09 trigger path) |

**Structure:** Pre-UAT Setup (5 steps) → Scenario Checklist table (Observed/Pass columns blank for user) → Sign-Off section with failure-stop gate.

## Artifacts

| Path | Purpose |
|------|---------|
| `.planning/phases/47-auto-link-validation-uat-deploy/47-UAT.md` | 5-scenario UAT checklist for manual browser walkthrough |
| `.planning/phases/47-auto-link-validation-uat-deploy/fixtures/47-uat-seed.sql` | Idempotent fixture POs + Unmatched shipment for predictable UAT |

## Next Step

Plan **47-06** is the human-action gate: user runs `47-uat-seed.sql` in Supabase Studio, then walks through all 5 UAT scenarios in the browser and fills in the Observed/Pass columns in `47-UAT.md`. Plan 47-07 (QA push) is blocked until all 5 scenarios pass.

## Deviations from Plan

None — plan executed exactly as written.

## Threat Surface Scan

No new network endpoints, auth paths, or schema changes. Files are documentation/fixture only, stored under `.planning/` (not auto-loaded by Supabase). T-47-16 and T-47-17 accepted per plan threat model.

## Self-Check: PASSED

Files verified:
- `.planning/phases/47-auto-link-validation-uat-deploy/fixtures/47-uat-seed.sql` — exists, contains `ON CONFLICT (account_id, po_number) DO NOTHING`, `LOV-XTEST2`, `po_link_status`
- `.planning/phases/47-auto-link-validation-uat-deploy/47-UAT.md` — exists, contains all 5 scenarios `(a)-(e)`, `Scenario Checklist`, `Pre-UAT Setup`, `Sign-Off`, `47-uat-seed.sql` references

Commits verified:
- `ba4a6940` — feat(47-05): create UAT seed fixture
- `455b4328` — feat(47-05): create 5-scenario UAT checklist
