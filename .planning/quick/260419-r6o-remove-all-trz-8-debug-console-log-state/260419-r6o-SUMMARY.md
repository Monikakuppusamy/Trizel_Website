---
phase: 260419-r6o
plan: 01
subsystem: rate-cards
tags: [trz-8, cleanup, access-control, postgrest]
requires:
  - apps/web/app/home/[account]/rate-cards/_lib/server/rate-card-actions.ts (pre-existing)
provides:
  - Cleaned vendor-fallback branch in getRateCardById (debug-free)
  - Corrected LSP customer-specific list scoping in getRateCards
  - Relaxed vendor-membership access check in getRateCardById
affects:
  - LSP customer-specific rate-card list view
  - Rate card detail page for vendor users (vendor_account_id match)
tech_stack_added: []
patterns:
  - Inner-join filter via rate_card_customer_assignments!inner(customer_account_id, is_active)
  - Direct accounts_memberships membership check keyed on vendor_account_id
key_files:
  modified:
    - apps/web/app/home/[account]/rate-cards/_lib/server/rate-card-actions.ts
decisions:
  - Use inline any-cast on dynamic select string (PostgREST literal-parser can't narrow a ternary of string literals); row shape still coerced via existing 'as unknown as RateCard[]'
  - Keep empty-string fallback for user_id filter (preserves "no user → no access")
metrics:
  tasks: 3
  files_modified: 1
  duration: ~12 minutes
  completed: 2026-04-19
---

# Phase 260419-r6o Plan 01: Remove all TRZ-8 debug console.log + finalize access fix — Summary

**One-liner:** Removed four `[TRZ-8 DEBUG]` console logs, rewrote LSP customer-specific list query to scope via `rate_card_customer_assignments` instead of overwriting `account_id`, and simplified the vendor-fallback access check in `getRateCardById` to a single membership lookup keyed on `rateCardData.vendor_account_id`.

## What changed

Single file modified: `apps/web/app/home/[account]/rate-cards/_lib/server/rate-card-actions.ts`.

### Change 1 — Debug logs removed (Task 1, commit `791ec23f`)

**Before** (abbreviated, inside `getRateCardById` LSP vendor-fallback block):
```ts
const { data: authData } = await supabase.auth.getUser();
const userId = authData?.user?.id;
console.log('[TRZ-8 DEBUG] vendor fallback entered', { ... });

if (userId) {
  const { data: membership, error: membershipError } = await supabase
    .from('accounts_memberships')
    .select('account_role')
    ...
    .maybeSingle();
  console.log('[TRZ-8 DEBUG] membership lookup', { membership, membershipError });

  if (membership) {
    const { data: userAccounts, error: userAccountsError } = await supabase
      .from('accounts')
      .select('id')
      .eq('primary_owner_user_id', userId);
    console.log('[TRZ-8 DEBUG] userAccounts lookup', { userAccounts, userAccountsError });

    const userAccountIds = userAccounts?.map((a) => a.id) ?? [];
    console.log('[TRZ-8 DEBUG] userAccountIds + match check', { ... });
    ...
```

**After:**
```ts
const { data: authData } = await supabase.auth.getUser();
const userId = authData?.user?.id;

if (userId) {
  const { data: membership } = await supabase
    .from('accounts_memberships')
    .select('account_role')
    ...
    .maybeSingle();

  if (membership) {
    const { data: userAccounts } = await supabase
      .from('accounts')
      .select('id')
      .eq('primary_owner_user_id', userId);
    ...
```

Four `console.log` calls and two now-unused `error` destructured variables (`membershipError`, `userAccountsError`) removed.

### Change 2 — getRateCards customer-specific scoping (Task 2, commit `5ed36880`)

**Before** (lines 545-559):
```ts
if (accountData?.account_type === 'lsp') {
  if (customer && customer !== 'all' && customer !== '') {
    // When filtering by customer, only show rate cards for that customer where LSP is the vendor
    query = query
      .eq('vendor_account_id', accountId)
      .eq('account_id', customer);
  } else {
    query = query.or(`account_id.eq.${accountId},vendor_account_id.eq.${accountId}`);
  }
} else {
  query = query.eq('account_id', accountId);
}
```

**After:**
```ts
const isCustomerScopedLsp =
  accountData?.account_type === 'lsp' &&
  !!customer && customer !== 'all' && customer !== '';

const selectString = isCustomerScopedLsp
  ? `*,
     lane_pairs:rate_card_lane_pairs(count),
     transport_mode:transport_modes(id, transport_mode, description),
     rate_card_customer_assignments!inner(customer_account_id, is_active)`
  : `*,
     lane_pairs:rate_card_lane_pairs(count),
     transport_mode:transport_modes(id, transport_mode, description)`;

let query = supabase
  .from('rate_cards')
  .select(selectString as any, { count: 'exact' });

if (accountData?.account_type === 'lsp') {
  if (customer && customer !== 'all' && customer !== '') {
    // Customer-specific LSP portal: show the LSP's own rate cards
    // (account_id = accountId) that are assigned to the selected customer
    // via rate_card_customer_assignments.
    query = query
      .eq('account_id', accountId)
      .eq('rate_card_customer_assignments.customer_account_id', customer)
      .eq('rate_card_customer_assignments.is_active', true);
  } else {
    query = query.or(`account_id.eq.${accountId},vendor_account_id.eq.${accountId}`);
  }
} else {
  query = query.eq('account_id', accountId);
}
```

Plus the downstream `.map((rc) => ...)` was wrapped by casting `data` to `any[]` because PostgREST's generated types collapse a string-literal-union select to `GenericStringError`. The outer `as unknown as RateCard[]` at the return statement already handled shape coercion, so the runtime contract is preserved.

### Change 3 — getRateCardById LSP fallback relaxed (Task 3, commit `f3e89ecd`)

**Before:** ~50-line block requiring
1. user to have `account_role = 'vendor'` membership on the LSP portal (`accountId`), AND
2. user to be the `primary_owner_user_id` of an account whose id equals `rateCardData.vendor_account_id`.

**After:**
```ts
if (account?.account_type === 'lsp') {
  hasAccess = rateCardData.account_id === accountId || rateCardData.vendor_account_id === accountId;

  if (!hasAccess && rateCardData.vendor_account_id) {
    const { data: vendorMembership } = await supabase
      .from('accounts_memberships')
      .select('user_id')
      .eq('account_id', rateCardData.vendor_account_id)
      .eq('user_id', (await supabase.auth.getUser()).data.user?.id ?? '')
      .maybeSingle();

    if (vendorMembership) {
      hasAccess = true;
    }
  }
}
```

Single `accounts_memberships` lookup. Any role is sufficient, keyed on `rateCardData.vendor_account_id` + authenticated user id. Unauthenticated → filter sees `''` → zero rows → no access.

## Verification results

```
grep -n "TRZ-8 DEBUG" apps/web/app/home/[account]/rate-cards/_lib/server/rate-card-actions.ts
→ zero matches

grep -n "userAccountIds" apps/web/app/home/[account]/rate-cards/_lib/server/rate-card-actions.ts
→ zero matches

primary_owner_user_id in getRateCardById LSP branch (lines 750-790)
→ zero matches (remaining refs are in the shipper branch ~796-805 and outside getRateCardById)
```

**Typecheck** (`pnpm --filter web typecheck`): zero errors in `rate-card-actions.ts`. Pre-existing charge-templates errors unchanged (out of scope — see Deferred Items).

**Lint** (`pnpm --filter web lint`): zero errors in `rate-card-actions.ts`. Two new `no-explicit-any` warnings introduced at the ternary select cast and the `data as any[]` cast; consistent with 20+ existing `any` warnings throughout this file.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] PostgREST literal-parser incompatibility with ternary select string**
- **Found during:** Task 2
- **Issue:** The plan's suggested `select(isCustomerScopedLsp ? customerScopedSelect : baseSelect, { count: 'exact' })` pattern made Supabase's generated types collapse both branches to `ParserError`/`GenericStringError`, breaking the downstream `.map((rc) => ...)` with 6 type errors on `rc.is_active`, `rc.created_at`, etc.
- **Fix:**
  - Cast the select string argument as `any` (`select(selectString as any, ...)`) so PostgREST skips literal parsing.
  - Coerce the result set explicitly: `const rows = (data || []) as any[];` before mapping. The existing `as unknown as RateCard[]` at the return already handled final shape.
  - Removed one pre-existing `(rc as any).updated_at` cast since `rc` is now already `any`.
- **Files modified:** apps/web/app/home/[account]/rate-cards/_lib/server/rate-card-actions.ts
- **Commit:** 5ed36880

This was a blocking issue (Rule 3) — without it, the plan's suggested shape did not typecheck. No semantic change; the row contract is still enforced at the return.

## Deferred Items

Pre-existing typecheck errors in `apps/web/app/home/[account]/charge-templates/` (5 errors across `charge-template-form-dialog.tsx`, `create-charge-template-dialog.tsx`, `publish-template-dialog.tsx`, `new/page.tsx`). These relate to `base_charge_code_ids` field shape mismatches and `account_name` property access — **unrelated to TRZ-8 or rate-card-actions.ts.** Not in scope for this quick task.

## Recommended Manual UAT

1. **LSP customer-specific portal list:**
   - Log in as an LSP user (e.g., lovisa).
   - Navigate to the customer-specific rate-card portal view (`customer-rate-cards-view.tsx` passes `customer` = the customer's account id).
   - **Expect:** the list shows the LSP's own rate cards (`account_id = LSP accountId`) that are assigned to the selected customer via `rate_card_customer_assignments`. The list should NOT show the customer's own rate cards.

2. **Vendor detail access:**
   - Log in as a vendor user who is a member of an account that equals some `rate_cards.vendor_account_id` (e.g., CIMC member).
   - Navigate via the LSP portal (e.g., lovisa) to a rate card detail page where `rate_cards.vendor_account_id = <your CIMC account id>`.
   - **Expect:** detail page loads successfully. Previously, access was denied unless the user was ALSO the primary owner of that CIMC account and had a vendor-role membership on the LSP portal.

3. **Unauthenticated still denied:**
   - Log out, try to hit a rate-card detail URL directly.
   - **Expect:** access denied (middleware redirects to login; if any server path bypasses, the membership filter gets `user_id = ''` → zero rows → `hasAccess = false` → `return null`).

## Commits

| Task | Description | Commit |
| ---- | ----------- | ------ |
| 1 | Remove [TRZ-8 DEBUG] console.log statements | 791ec23f |
| 2 | Fix getRateCards customer-specific-portal list query | 5ed36880 |
| 3 | Relax getRateCardById LSP vendor fallback | f3e89ecd |

## Self-Check: PASSED

- File exists and modified: apps/web/app/home/[account]/rate-cards/_lib/server/rate-card-actions.ts — FOUND
- Commit 791ec23f — FOUND
- Commit 5ed36880 — FOUND
- Commit f3e89ecd — FOUND
- `TRZ-8 DEBUG` grep — zero matches (FOUND: confirmation)
- `userAccountIds` grep — zero matches (FOUND: confirmation)
- `primary_owner_user_id` in LSP branch — zero matches (FOUND: confirmation)
