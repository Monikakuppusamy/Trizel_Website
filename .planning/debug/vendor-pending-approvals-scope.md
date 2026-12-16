---
gsd_debug_version: 1.0
slug: vendor-pending-approvals-scope
status: resolved
trigger: |
  DATA_START
  Vendor dashboard Pending Approvals widget returns all pending rate cards under the tenant account_id instead of filtering by the authenticated vendor's own account — Julie (SEKO) sees 3 pending approvals belonging to other LSPs
  DATA_END
created: 2026-04-18
updated: 2026-04-18
---

# Debug Session: vendor-pending-approvals-scope

## Symptoms

- **Expected behavior**: The Pending Approvals widget on the vendor dashboard (rendered when `isVendor` is true in `apps/web/app/home/[account]/page.tsx`) should list only pending rate cards that belong to the authenticated vendor's own account — i.e., rate cards where the vendor is the submitting party, scoped by the vendor's `account_id` (vendor membership), not the tenant LSP's account.
- **Actual behavior**: The widget returns all pending rate cards under the tenant account_id (the LSP team account), regardless of which vendor submitted them. A SEKO vendor sees pending rate cards from other vendors (other LSPs).
- **Error messages**: None. Silent scoping bug — query returns rows, but the rows belong to other vendors' accounts.
- **Timeline**: Has always been broken since the Pending Approvals widget / VendorDashboard was built. Not a regression.
- **Reproduction**: Julie (SEKO vendor user) logs in and navigates to her LSP tenant dashboard at `/home/[account]`. The `VendorDashboard` renders and the Pending Approvals widget populates with 3 items belonging to other LSPs' vendors.

## Current Focus

```yaml
hypothesis: CONFIRMED — pending approvals query filtered by LSP tenant account_id instead of vendor relationship
test: null
expecting: null
next_action: complete
reasoning_checkpoint: null
tdd_checkpoint: null
```

## Evidence

- timestamp: 2026-04-18
  finding: |
    `rate_card_approvals` table has an `account_id` column (added by migration
    `20250715000000_consolidated_rate_card_submission_fixes.sql`) that stores the
    **shipper/LSP account_id**, not the vendor account_id.

- timestamp: 2026-04-18
  finding: |
    RLS policy `rate_card_approvals_select` allows SELECT when the authenticated user
    is a member of `rate_card_approvals.account_id`. Since a vendor user is a member
    of the LSP tenant, they can read ALL approval rows for that LSP — including those
    belonging to other vendors under the same LSP.

- timestamp: 2026-04-18
  finding: |
    `vendor-dashboard.tsx` line 65-69 (original) queried:
      `.from('rate_card_approvals').select('id').eq('approval_status','pending').eq('account_id', account.id)`
    where `account.id` is the LSP tenant account. This returns pending approvals for
    ALL vendors under that LSP, not just the authenticated vendor.

- timestamp: 2026-04-18
  finding: |
    The correct scoping key is `vendor_relationship_id` on the `rate_cards` table
    (added by schema 61). Each vendor relationship has a unique `vendor_relationship_id`
    that ties rate cards to a specific vendor. The fix joins `rate_card_approvals`
    through `rate_cards!inner` and filters by the authenticated vendor's
    `vendorRelationship.id`.

## Eliminated Hypotheses

- RLS permits cross-vendor reads because of missing RLS: WRONG — RLS does exist but it
  gates on account membership (LSP account), so all vendor members of the same LSP
  tenant can read each other's approvals. The bug is in the application-layer query
  filter, not missing RLS.

## Resolution

```yaml
root_cause: >
  The pendingApprovals query in vendor-dashboard.tsx filtered rate_card_approvals by
  account_id = LSP tenant account_id. Since account_id on that table stores the
  shipper/LSP account and all vendors of that LSP are members of it, the RLS policy
  permits every vendor to read every other vendor's approvals under the same LSP —
  making the count include all vendors' pending approvals, not just the current
  vendor's.
fix: >
  Changed the pendingApprovals query to join rate_card_approvals through
  rate_cards!inner and filter by rate_cards.vendor_relationship_id =
  vendorRelationship.id. This scopes the count to only approval rows whose parent
  rate card belongs to the authenticated vendor's specific vendor relationship.
verification: >
  Julie (SEKO vendor) should now see only the pending approvals for rate cards
  submitted under her vendor relationship. Vendors from other relationships under
  the same LSP will no longer bleed through.
files_changed:
  - apps/web/app/home/[account]/_components/vendor-dashboard.tsx
specialist_hint: typescript
```
