# GSD_TRZ5_VendorPendingApprovals.md

## What
Fix vendor dashboard Pending Approvals widget — scopes count to authenticated vendor's
own rate cards via vendor_relationship_id instead of LSP tenant account_id.

## Linear Issue
TRZ-5

## Why
Silent query-level bug: widget returned all pending approvals under the LSP tenant,
exposing cross-vendor data to every vendor user under the same LSP. Has been broken
since the widget was built. UAT blocker for Lovisa.

## Root Cause (confirmed by /gsd-debug)
vendor-dashboard.tsx queried rate_card_approvals filtered by account_id = LSP tenant
account_id. RLS permits this read because all vendor members belong to the LSP tenant.
Fix: join through rate_cards!inner, filter by vendor_relationship_id = vendorRelationship.id.

## Blast Radius
- apps/web/app/home/[account]/_components/vendor-dashboard.tsx (one file, one query)
- No DB changes, no migrations, no RLS changes

## Files to Change
- apps/web/app/home/[account]/_components/vendor-dashboard.tsx
  - Line ~65-69: replace account_id filter with rate_cards!inner join + vendor_relationship_id filter
  - Add null guard: if vendorRelationship is null/undefined, return 0 gracefully

## Test Plan (must pass before PR)
1. Log in as Julie (SEKO) → Pending Approvals shows only SEKO's count
2. Log in as a second vendor on same LSP tenant → sees only their own count
3. Log in as Lovisa customer → dashboard unaffected
4. Vendor with no relationship record → widget shows 0, no crash

## Out of Scope
- RLS policy changes (not needed — this is app-layer only)
- Other widgets in vendor-dashboard.tsx (audit separately post-go-live)