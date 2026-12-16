---
phase: 260418-gds-fix-postgrest-alias-mismatch-in-vendor-p
plan: "01"
subsystem: vendor-dashboard
tags: [bugfix, postgrest, vendor, rate-cards]
tech-stack:
  added: []
  patterns: [postgrest-embedded-resource-alias-filter]
key-files:
  modified:
    - apps/web/app/home/[account]/_components/vendor-dashboard.tsx
decisions:
  - Use embed alias name in PostgREST filter (matching codebase convention)
metrics:
  duration: "5 minutes"
  completed: "2026-04-18"
  tasks: 1
  files: 1
---

# Phase 260418-gds Plan 01: Fix PostgREST Alias Mismatch in Vendor Pending Approvals Summary

One-line fix: changed `.eq('rate_cards.vendor_relationship_id', ...)` to `.eq('rate_card.vendor_relationship_id', ...)` so the PostgREST embedded-resource filter references the declared alias instead of the raw table name, correctly scoping pending approval counts to a single vendor under a shared LSP tenant.

## What Changed

**File:** `apps/web/app/home/[account]/_components/vendor-dashboard.tsx`

**Commit:** `c622d6ba`

### The Fix (line 74)

| Before | After |
|--------|-------|
| `.eq('rate_cards.vendor_relationship_id', vendorRelationship.id)` | `.eq('rate_card.vendor_relationship_id', vendorRelationship.id)` |

The embed on the preceding line is declared as:
```typescript
.select('id, rate_card:rate_cards!inner(vendor_relationship_id)')
```

PostgREST resolves embedded-resource filters by the name as it appears in the query tree. When an alias is provided (`rate_card:rate_cards!inner(...)`), the filter must reference the alias (`rate_card`), not the original table name (`rate_cards`). The mismatched plural form was silently ignored — the `!inner` join did not prune rows because every pending approval has a parent rate card — causing all pending approvals visible under the shared LSP tenant to be counted instead of only this vendor's.

### Comment Update

The three-line comment was rewritten to document:
- The alias/filter correspondence pattern
- Why the alias form is required (PostgREST resolution rule)
- References to the three codebase convention examples that validate the pattern

## Convention Examples Used to Justify the Fix

1. `apps/web/app/home/[account]/tasks/_lib/server/tasks.loader.ts` — `.eq('invoice.account_id', accountId)` with embed `invoice:invoice_id(...)`
2. `apps/web/app/home/[account]/rate-cards/_lib/server/location-search-actions.ts` — `.eq('country.country_code', countryCode)` with embed `country:countries!inner(...)`
3. `apps/web/app/home/[account]/rate-cards/_lib/server/rate-card-actions.ts` — `.eq('charges.id', chargeId)` with embed `charges: rate_card_charges!inner(...)`

## Typecheck Result

`pnpm --filter web typecheck` exits with pre-existing errors in unrelated files (`app/approve/page.tsx`, `user-dashboard.tsx`, `charge-templates`, `invoices`, `rate-card-actions.ts`). No new errors introduced by this change. `vendor-dashboard.tsx` produces zero TypeScript errors.

## Deviations from Plan

None — plan executed exactly as written.

## Self-Check: PASSED

- [x] Line 74 reads `.eq('rate_card.vendor_relationship_id', vendorRelationship.id)` (singular alias)
- [x] Comment on lines 64-69 rewritten to document alias/filter correspondence
- [x] `grep -n "rate_cards.vendor_relationship_id" vendor-dashboard.tsx` returns no matches
- [x] No other lines in vendor-dashboard.tsx changed beyond the comment block and filter string
- [x] Commit `c622d6ba` exists and contains only vendor-dashboard.tsx changes
