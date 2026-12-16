---
status: partial
phase: 42-shipment-upload-po-optional-with-deferred-auto-linking
source: [42-VERIFICATION.md]
started: 2026-04-30T02:51:29.504Z
updated: 2026-04-30T13:30:00.000Z
---

## Current Test

[deploy-gated tests 1-4 awaiting QA + Prod push + SQL audit access; visual test 5 passed 2026-04-30]

## Tests

### 1. QA + Prod supabase db push (RAISE NOTICE bookends)
expected: Two `NOTICE: Phase 42 backfill ...` lines emitted (preflight count + insert count) per env; migration applies cleanly with exit 0; AC-19 satisfied
result: [pending — Dev confirmed clean (0-pair backfill); QA + Prod deferred to deploy window]

### 2. Schema source-of-truth lockstep (supabase db diff)
expected: Empty diff after each env push — `pnpm --filter web run supabase:db:diff` reports no drift between schema 74+78 source and deployed state; AC-20 satisfied
result: [pending — requires linked Supabase project from local context post-deploy]

### 3. Per-env SQL audit of trigger + RLS shape
expected: `pg_trigger` returns row `trg_purchase_orders_auto_link_shipments` on `public.purchase_orders`; `pg_policy` returns `po_shipment_links_insert` WITH CHECK clause containing both `can_manage_purchase_orders` AND `can_manage_shipments`
result: [pending — direct DB connection per env]

### 4. Deploy idempotency (re-run db push)
expected: Re-running `pnpm --filter web supabase db push` against an already-pushed env outputs "No new migrations to apply"; AC-18 satisfied
result: [pending — exercise after first push completes per env]

### 5. Visual UI inspection of upload preview
expected: 5-cell summary bar (Total | Update | Create | Skip | Error); create-status rows render with `bg-blue-500/5` tint and "Will link to PO" / "No matching PO yet" badge; D-08, D-10, D-11 satisfied
result: pass (re-verified 2026-04-30 after Plan 42-03 + UAT round 2 polish; user-confirmed via /gsd-verify-work)
historical_failure_record: failed initially 2026-04-30; visual gaps surfaced — rendering did not match the project's established PO upload precedent. Specific issues:
  - **5a. Stat cards do not match PO upload style.** Current: 5 inline `<div className="text-center">` blocks in a single Card with raw `text-2xl font-bold` colored values (`upload-template-page.tsx:476-507`). Expected: 4 `<StatCard>` instances from `@kit/ui/stat-card` in `grid gap-4 md:grid-cols-2 lg:grid-cols-4`, with `titleI18nKey`, `descriptionI18nKey`, icons (FileSpreadsheet/CheckCircle/AlertCircle/Plus), `valueClassName` for green/destructive/info — exact pattern at `purchase-orders/_components/po-upload-page.tsx:275-307`.
  - **5b. Status column needs proper Badge styling.** Current: ad-hoc `<div className="flex items-center gap-1 text-{color}-600">` text+icon for each status, plus the create case stacks a `flex flex-col` with outline `<Badge>` "Will link to PO" / "No matching PO yet" (`upload-template-page.tsx:558-597`). Expected: single `<Badge>` variant per status (default/secondary/destructive/outline) matching PO upload's row-status pill convention. The "Will link to PO" / "No matching PO yet" sub-info should be moved to its own column ("PO Link") or appear next to the PO Number column rather than stacked under Status.
  - **5c. Changes column for Create rows is too verbose.** Current: iterates over the full `createFields` map filtering only null/empty values (`upload-template-page.tsx:601-614`). System-defaulted fields (e.g. status, phase, is_at_risk if they bleed into createFields) and computed fields (e.g. `order_placement_date` when fallback-derived from booking_date or upload date) appear as additions even though the user didn't supply them. Expected: show only fields the user actually provided as non-empty values in the CSV — i.e. milestone date columns the user typed, and Shipment Number / Container Number if filled. The computed `order_placement_date` should NOT appear as a "+ field" when it was derived from fallback (only when the user explicitly typed Booking Date in the CSV).
  - **5d. Overall layout polish.** Action bar at `upload-template-page.tsx:668-672` is a flat right-aligned div, not sticky. PO upload uses a sticky bottom action bar (`po-upload-page.tsx:336-378`) — `sticky bottom-0 z-10 -mx-4 ... bg-background/95 backdrop-blur` so confirm/cancel are reachable without scrolling past 100+ rows. Card chrome and table density should also align with PO upload's tighter conventions.
  Fix planned via /gsd-plan-phase 42 --gaps. Tracked under VERIFICATION.md gaps (5a-5d).
  2026-04-30 update: gaps 5a-5d closed by Plan 42-03 (commits 4b564924, b7b29c56, 73f87599, 09ebc330). All grep gates pass; vitest 9/9 green. Re-run visual UAT to confirm rendered preview matches the PO upload precedent before flipping result to passed.

## Summary

total: 5
passed: 1
issues: 0
pending: 4
skipped: 0
blocked: 0

## Gaps

[all visual gaps 5a-5d resolved by Plan 42-03 + UAT round 2 polish; deploy-gated tests 1-4 remain pending]

## Resolved Gaps (historical)

- **5a** — Stat cards: replace ad-hoc blocks with `<StatCard>` (4 cards, grid layout, i18n keys, icons). Resolved by commit `4b564924` (Plan 42-03 task 1).
- **5b** — Status column: single `<Badge>` per status; "PO Link" column. Resolved by commits `b7b29c56` (Plan 42-03 task 2) + `ac591285` (UAT round 2 plain-text badges).
- **5c** — Changes column for create rows: TEMPLATE_COLUMNS-driven labels + Collapsible accordion. Resolved by commits `73f87599` (Plan 42-03 task 3) + `bec2a549` (UAT round 2 collapsible).
- **5d** — Layout polish: sticky bottom action bar. Resolved by commit `09ebc330` (Plan 42-03 task 4).
- Plus UAT round 2 follow-on work: i18n key wiring, copy rephrase, success-screen removal + toast/redirect, updatedCount field-vs-row fix, empty-state rebrand, Download Template row rebrand.
