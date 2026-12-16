---
phase: 46-mapping-resolution-view
plan: 06
subsystem: navigation
tags: [navigation, shipper, unmatched-pos, ui]
requires: [46-02]
provides: [shipper-nav-entry-unmatched-pos]
affects: [apps/web/config/team-account-navigation-enhanced.config.tsx]
tech-stack:
  added: []
  patterns: [lucide-icon-import, account-type-scoped-nav]
key-files:
  created: []
  modified:
    - apps/web/config/team-account-navigation-enhanced.config.tsx
decisions:
  - "Inserted Unmatched POs as flat sibling of Shipments (D-08), not nested child"
  - "Shipper-only scope enforced by single-function edit (D-09)"
  - "No count badge — discovery surface only (D-10)"
  - "Used hardcoded English label, matching surrounding entries (deferred i18n)"
metrics:
  duration: ~3min
  completed: 2026-05-03
requirements: [POOPT-MAP-01]
---

# Phase 46 Plan 06: Shipper Nav Entry for Unmatched POs Summary

One-liner: Added a single flat "Unmatched POs" left-nav entry (Link2Off icon) under the shipper-only branch of the team account navigation config.

## What Changed

- Imported `Link2Off` from `lucide-react` in alphabetical position after `Link`.
- Inserted a new nav entry inside `getShipperRoutes(account)` immediately after the existing Shipments entry:
  - label: `'Unmatched POs'`
  - path: `` `/home/${account}/shipments/unmatched-pos` ``
  - Icon: `<Link2Off className={iconClasses} />`
- No edits to `getLSPRoutes`, `getCustomerRoutes`, `getVendorRoutes`, `getPartnerRoutes`, or `getDefaultRoutes`.

## Verification

- `grep -c "unmatched-pos" apps/web/config/team-account-navigation-enhanced.config.tsx` → `1` (exactly one occurrence).
- `grep -n "Link2Off"` confirms import + icon usage in shipper branch only.
- `pnpm --filter web typecheck` produced **zero new errors** in the modified file (`grep navigation-enhanced` against the typecheck output returns nothing). All existing typecheck errors are pre-existing and unrelated (charge-templates, rate-cards, approve, mapping-actions test stubs from sibling plans 46-04/46-05 not yet executed in this parallel worktree).

## Deviations from Plan

None — plan executed exactly as written.

## Deferred Issues (Out of Scope)

Pre-existing typecheck errors observed during verification (none caused by this plan, all in unrelated files):
- `app/approve/page.tsx` — RPC name not in generated types
- `app/home/[account]/charge-templates/_components/*` — schema type mismatches
- `app/home/[account]/rate-cards/_lib/server/rate-card-actions.ts` — RPC name + Json typing
- `app/home/[account]/shipments/_components/__tests__/po-autocomplete-combobox.test.tsx` — `mappingMode` prop (added by plan 46-04, not yet merged into this worktree)
- `app/home/[account]/shipments/_lib/server/__tests__/mapping-actions.test.ts` — module created by plan 46-04, not in this worktree

These will be resolved when sibling Wave-3 plans merge back.

## Commits

- `41896f5a` — feat(46-06): add Unmatched POs nav entry for shipper accounts

## Self-Check: PASSED

- File modified exists: `apps/web/config/team-account-navigation-enhanced.config.tsx` — FOUND
- Commit `41896f5a` — FOUND in git log
- Grep gate: exactly 1 occurrence of `unmatched-pos` — VERIFIED
