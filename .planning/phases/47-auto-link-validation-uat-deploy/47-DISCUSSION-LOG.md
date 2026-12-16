# Phase 47 — Discussion Log

**Date:** 2026-05-04
**Mode:** discuss (default), batched questions

## Areas presented

1. Path A mechanism (trigger vs app-sweep)
2. Auto-link UPDATE semantics (reuse shape)
3. Ambiguity / single-match guard
4. 5 UAT scenarios — execution & evidence
5. Dev → QA → Prod deploy gates
6. Path B descope artifact
7. Verifier scope + milestone close

## Areas selected by user

Round 1 (areas 1–4): all selected and decided in a single combined response.
Round 2 (areas 5–7): "None of the above — skip extras."

## Q&A

### Q1 — Path A mechanism
- **Options:** Trigger extension / Application-layer sweep
- **User answer:** Trigger. ROADMAP wins over REQUIREMENTS — app-layer sweep is a second async pass, harder to test, adds latency. Trigger already SECURITY DEFINER, row-level, proven.
- **Captured as:** D-01, D-02. Researcher will update REQUIREMENTS.md POOPT-AUTOLINK-01 wording to align with ROADMAP.

### Q2 — Reuse shape
- **Options:** Reuse resolve_po_mapping inline / Inline SQL in trigger / Drop permission check
- **User answer (initial):** Reuse resolve_po_mapping inline.
- **Follow-up surfaced:** resolve_po_mapping requires `shipments.manage`; trigger fires under PO-uploader's session which may only have `purchase_orders.manage`. Permission collision.
- **User answer (final):** Extract shared helper `kit.apply_po_mapping(...)` (Recommended). resolve_po_mapping calls it after permission check; trigger calls it directly.
- **Captured as:** D-03, D-04, D-05.

### Q3 — Ambiguity guard
- **User answer:** If `normalize(raw_po_reference)` matches exactly one PO in the account → auto-link. Zero or more than one → skip.
- **Captured as:** D-08 (with NOT EXISTS implementation in D-07). Multi-shipment-to-one-PO is fine (handled by FOR loop); multi-PO-to-one-shipment is the guarded case. Subtle race for two POs in the same INSERT batch flagged for explicit PgTAP coverage in D-12 #3.

### Q4 — UAT execution
- **User answer:** Manual browser walkthrough; UAT.md checkboxes with observed-behavior notes; no Playwright.
- **Captured as:** D-14, D-15, D-16.

### Q5–Q7 — Deploy / Path B / Verifier
- **User answer:** Skip — Claude's discretion guided by MEMORY.md and standard milestone-close flow.
- **Captured as:** D-17 (defensive three-env push, user-runs), D-18 (idempotent migration), D-19 (rollback via re-deploy older fn), D-20 (Path B already in REQUIREMENTS — one line in deferred-items.md, no new ADR), D-21 (verifier covers v1.12 phase set 43–47), D-22 (milestone-close sequence).

## Deferred ideas captured

- Path B (v1.13 — schema gap on purchase_orders).
- Set-based collapse of D-07 loop (perf optimization).
- Audit-log entry on auto-link.
- Unique constraint on `(account_id, normalize(po_number))` in `purchase_orders` (would close the multi-PO-in-batch race definitively).
- `/gsd-verify-work` multi-phase syntax investigation.

## Claude's discretion items

- RAISE NOTICE wording in migration.
- Schema-file location for `kit.apply_po_mapping` (loose preference: new schema 80-apply-po-mapping.sql).
- Path B deferral entry phrasing in deferred-items.md.
- UAT seed-data shape (seed.sql block / fixtures dir / inline CSV).
- Whether `kit.apply_po_mapping` set-based variant ships now or later.

## Source-doc fix-up flagged for research/planning

REQUIREMENTS.md line 66 (POOPT-AUTOLINK-01) currently says "application-layer post-upload sweep"; ROADMAP §47 SC#1 says trigger-based. Decision D-01 picks trigger; researcher updates REQUIREMENTS to match.
