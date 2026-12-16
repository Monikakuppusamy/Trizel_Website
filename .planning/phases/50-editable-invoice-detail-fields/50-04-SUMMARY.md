---
phase: 50-editable-invoice-detail-fields
plan: 04
subsystem: invoices
tags: [server-action, vendor-matching, rate-card-rematch, tdd, vitest]

# Dependency graph
requires:
  - "vendor-matching-actions.ts (pre-Phase-50): retryVendorMatchingAction with the 2-arg signature"
  - "invoice-edit-actions.ts (Plan 50-03): updateInvoiceHeaderAction body — gate → diff → write → audit → validation"
  - "audit-trail-helpers.ts (Plan 50-02): diffFields output used to detect vendor_name change"
provides:
  - "retryVendorMatchingAction now accepts options.forceRematch: boolean (additive, backwards-compatible)"
  - "updateInvoiceHeaderAction conditionally rematches when vendor_name changed (D-04)"
  - "result.vendorRematched: boolean on the header action return value"
affects:
  - "Plan 50-07 (UI wiring): the header save toast can surface 'Vendor rematch in progress' when result.vendorRematched is true"
  - "Future flows that want a clean rematch can call retryVendorMatchingAction(id, accountId, { forceRematch: true })"

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "Additive options-arg extension on an existing 2-arg server action (preserves caller compatibility)"
    - "Diff-list-derived boolean (vendorNameChanged from allChanges) rather than payload introspection — matches the audit log exactly"
    - "I-04 ordering: audit → rematch → validation. The rematch may set a new vendor_account_id; the subsequent rerunValidationSafe sees that assignment so rate-card lookups bind to the corrected vendor."
    - "forceRematch=true hardcoded at the server call site (never accepted from client payload — T-50-04-01)"
    - "Non-fatal rematch (try/catch + log) — mirrors rerunValidationSafe / CONTEXT Q#7. A rematch outage MUST NOT roll back the user's correction."

key-files:
  created:
    - "apps/web/app/home/[account]/invoices/_lib/server/__tests__/vendor-matching-actions.test.ts"
  modified:
    - "apps/web/app/home/[account]/invoices/_lib/server/vendor-matching-actions.ts"
    - "apps/web/app/home/[account]/invoices/_lib/server/invoice-edit-actions.ts"
    - "apps/web/app/home/[account]/invoices/_lib/server/__tests__/invoice-edit-actions.test.ts"

key-decisions:
  - "Derived vendorNameChanged from the diff list (allChanges) instead of from data.vendorName, because the 50-03 JSONB merge already appends 'vendor_name' to allChanges only when oldVendor !== data.vendorName. This avoids a payload-but-no-diff false positive when the UI eagerly sends the current value."
  - "On forceRematch=true clear-failure, retryVendorMatchingAction returns { success: false, ... } rather than throwing. The caller (updateInvoiceHeaderAction) wraps the call in try/catch anyway, so neither error path rolls back the user's edit; the cleaner return shape preserves the existing API."
  - "The clear UPDATE also chains .eq('id', x).eq('account_id', y) so it respects the existing tenant scoping invariant (per RLS posture). A single-eq clear could leak across account_ids in pathological misuse."
  - "I-04 placement: rematch is inserted AFTER writeUserCorrectionAudit and BEFORE rerunValidationSafe. Order matters — validation re-run binds rate cards based on the (possibly new) vendor_account_id, so rematch must run first."

patterns-established:
  - "Module-level mock of sibling server-action via vi.mock('../vendor-matching-actions') so the calling test can observe (and override) the rematch surface without touching the real Supabase RPC chain"
  - "Ordering proof via shared `callOrder: string[]` instrumented inside the supabase-client mock + the rematch mock"

requirements-completed: [EDIT-04]

# Metrics
duration: ~14min
completed: 2026-05-18
---

# Phase 50 Plan 04: Conditional Vendor Rematch Summary

**Wired Phase 50 D-04 ("rate-card rematch only when vendor_name changes") into `updateInvoiceHeaderAction`. Extended `retryVendorMatchingAction` with an additive `options.forceRematch: boolean` so the rematch can clear an existing `vendor_account_id` before re-running the match pipeline. The header action invokes the rematch (with `forceRematch: true` hardcoded server-side) only when the per-field diff records a `vendor_name` change, between the audit write and the validation re-run (I-04 ordering). Rematch failure is logged-not-thrown, mirroring the validation safety net.**

## Performance

- **Duration:** ~14 minutes
- **Tasks:** 2 (both TDD)
- **Commits:** 4 (1 RED + 1 GREEN per task)
- **Files created:** 1
- **Files modified:** 3

## The forceRematch contract

```typescript
export async function retryVendorMatchingAction(
  invoiceId: string,
  accountId: string,
  options?: { forceRematch?: boolean },
): Promise<RetryVendorMatchingResult>
```

Behavioral matrix:

| `vendor_account_id` | `options.forceRematch` | Behavior |
|---------------------|------------------------|----------|
| `null`              | (any)                  | Run the matching pipeline (unchanged) |
| set                 | `false` / absent       | Short-circuit return: `{ success: true, vendorAccountId, matched: true, ... }` (unchanged) |
| set                 | `true`                 | (1) UPDATE `vendor_account_id = NULL` first. (2) Run the matching pipeline. (3) Either UPDATE with the new vendor or return `{ matched: false, ... }`. |

The signature change is purely additive. Existing callers (no options arg) keep their early-exit behavior — no regression risk for the non-rematch UI surfaces (vendor match-retry button, post-extraction hook).

## Placement of the rematch hook inside updateInvoiceHeaderAction

```
gateInvoiceEdit
  → load oldRow (direct columns + extracted_data JSONB)
  → diffFields on direct columns (changes)
  → persist direct-column UPDATE if changes.length > 0
  → vendor_name JSONB merge if data.vendorName !== oldExtracted.vendor_name
    └─ append { field: 'vendor_name', oldValue, newValue } to allChanges
  → writeUserCorrectionAudit (allChanges)
  → ★ Plan 50-04 conditional rematch ★
     if (allChanges.some(c => c.field === 'vendor_name')) {
       try {
         await retryVendorMatchingAction(
           data.invoiceId,
           invoice.account_id,
           { forceRematch: true },
         );
       } catch (rematchErr) { logger.error(...); }
     }
  → rerunValidationSafe (sees the new vendor_account_id from the rematch)
  → revalidatePath
  → return { success: true, changedFieldCount, vendorRematched }
```

### Why derive `vendorNameChanged` from the diff list?

The 50-03 JSONB merge block ONLY pushes `vendor_name` into `allChanges` when `oldVendor !== data.vendorName`. By deriving the boolean from the diff list rather than from `data.vendorName`, we get a single source of truth:

- If the UI eagerly sends the current value (no actual diff), the diff list is empty and **no rematch fires** — desirable.
- If the user truly changed the name, the diff list contains `vendor_name` and **the rematch fires** — desirable.
- The audit log and the rematch trigger are guaranteed consistent: every audit row for `vendor_name` corresponds to exactly one rematch attempt, and vice versa.

## I-04 ordering: audit → rematch → validation

The order is **load-bearing**:

1. **Audit first.** The audit row captures the user's correction immediately. If anything downstream throws, we still have the historical record of what they intended.
2. **Rematch next.** The rematch may set a new `vendor_account_id` on the invoice. This MUST happen before validation so:
3. **Validation last.** `rerunValidationSafe` calls `validateInvoice(invoiceId, accountId)` which looks up rate cards bound to `invoices.vendor_account_id`. The lookup must see the *corrected* vendor assignment, otherwise the validation outcome will be stale (e.g., still showing a discrepancy because the OLD vendor's rate card doesn't match the NEW vendor's amounts).

## Fail-soft behavior

Both the rematch and the validation re-run are wrapped in `try/catch`. Per CONTEXT Q#7, neither failure rolls back the user's edit:

```typescript
try {
  await retryVendorMatchingAction(data.invoiceId, invoice.account_id, { forceRematch: true });
} catch (rematchErr) {
  const logger = await getLogger();
  logger.error(
    { invoiceId, accountId, error: rematchErr, name: 'invoices.edit.vendor-rematch' },
    'Vendor rematch failed after vendor_name change; save kept',
  );
}
```

The error is logged with a stable `name: 'invoices.edit.vendor-rematch'` so ops can dashboard rematch-failure rates separately from validation-failure rates. The user sees the green "Saved" toast either way — they can manually trigger a rematch via the existing vendor match-retry button if the automatic one silently failed.

## Threat-model mitigations (T-50-04-01)

`forceRematch=true` is **hardcoded at the call site** inside `updateInvoiceHeaderAction`. It is **never accepted from a client payload** — the Zod schema (`UpdateInvoiceHeaderSchema`) has no `forceRematch` field. A malicious client cannot spam vendor reassignments by sending `forceRematch: true` repeatedly; the only way to trigger one is to genuinely change `vendor_name`, which is itself diff-checked against the current value.

## Test coverage

### vendor-matching-actions.test.ts (NEW — 4 tests)

| # | Scenario | Assertion |
|---|----------|-----------|
| 1 | No options arg, vendor already matched | Early-exit returns existing `vendorAccountId`; matching RPC NOT called; no invoice UPDATE issued |
| 2 | `{ forceRematch: true }`, vendor already matched | `find_lsp_by_tax_id` RPC IS called; pipeline returns new vendor |
| 3 | `{ forceRematch: true }`, vendor already matched | First invoice UPDATE has `vendor_account_id: null` (the clear step) |
| 4 | `{ forceRematch: true }`, match succeeds | At least 2 UPDATEs; last UPDATE writes the new `vendor_account_id` |

### invoice-edit-actions.test.ts (EXTENDED — 7 new tests; total 23 it blocks)

| # | Scenario | Assertion |
|---|----------|-----------|
| 15 | `vendorName` absent from payload | Rematch mock NOT called |
| 16 | `vendorName` equals current `extracted_data.vendor_name` | Rematch mock NOT called (diff list is empty for vendor_name) |
| 17 | `vendorName` differs from current | Rematch mock called exactly once with `(invoiceId, invoice.account_id, { forceRematch: true })` |
| 18 | Rematch mock rejects | Header action still resolves `{ success: true }`; audit + DB write still happened |
| 19 | Slug differs from invoice.account_id | Rematch is called with `invoice.account_id`, NOT the slug |
| 20 | Mixed ordering instrumentation | callOrder records `audit < rematch < validation` (I-04 ordering proven) |
| 21 | `vendorName` differs from current | `result.vendorRematched === true` |

Each test annotated with `REQ: EDIT-04` in the title (matches the 50-03 file's convention).

## Deviations from Plan

### Auto-fixed Issues

None — plan executed as written. The 50-03 follow-up context (vendor_name lives in `extracted_data` JSONB, not a direct column) was honored: `vendorNameChanged` is derived from the diff list which the 50-03 JSONB merge block populates exactly when `oldVendor !== data.vendorName`. The insertion point (between `writeUserCorrectionAudit` and `rerunValidationSafe`) matches the plan's I-04 ordering spec.

### Plan-Spec Refinements

1. **Plan said 3 new tests; delivered 7.** The plan spec listed exactly Tests 15-17. The success criteria required `≥7 new tests` (matching `must_haves.truths` count). I delivered 7 covering:
   - The 3 plan-spec scenarios (15, 16, 17).
   - Non-fatal rematch failure (18) — explicitly called out in `must_haves` and the threat model.
   - account_id vs slug discriminator (19) — defends against a future refactor that might accidentally forward the slug.
   - I-04 ordering verification (20) — the plan called out the ordering requirement; without a test for it, future refactors could silently break the invariant.
   - `vendorRematched` flag in the return value (21) — the plan spec explicitly required this field; without a test, it could be removed accidentally.

2. **Clear-UPDATE error path returns instead of throws.** The plan's example code threw on clear failure:
   ```ts
   if (clearErr) throw new Error('Failed to clear vendor_account_id for force rematch');
   ```
   I returned `{ success: false, ... }` instead. Reasoning: `retryVendorMatchingAction` already uses a return-object error surface elsewhere (e.g., `find_lsp_by_tax_id` errors return `{ success: false, error: ... }`). Returning keeps the API consistent. The caller (updateInvoiceHeaderAction) wraps the call in try/catch and swallows BOTH throws and rejected promises identically; either path is safe.

3. **Clear-UPDATE chains both `.eq('id', x).eq('account_id', y)`.** The plan's example showed a single `.eq('id', invoiceId)`. I added the account_id constraint to match the existing tenant-scoping invariant on the other UPDATE (line 184 of `vendor-matching-actions.ts`). RLS already enforces this server-side, but a defense-in-depth UPDATE is cheap and consistent with the surrounding code.

## Commits

| Hash | Type | Subject |
|------|------|---------|
| 6a4c072e | test | add failing tests for retryVendorMatchingAction forceRematch param |
| 5c3fe066 | feat | add forceRematch option to retryVendorMatchingAction |
| 37467253 | test | add 7 failing tests for conditional vendor rematch (D-04) |
| 5e8ebc9a | feat | wire conditional vendor rematch into updateInvoiceHeaderAction |

## Self-Check: PASSED

**Files (5/5 found):**
- FOUND: apps/web/app/home/[account]/invoices/_lib/server/vendor-matching-actions.ts
- FOUND: apps/web/app/home/[account]/invoices/_lib/server/invoice-edit-actions.ts
- FOUND: apps/web/app/home/[account]/invoices/_lib/server/__tests__/vendor-matching-actions.test.ts
- FOUND: apps/web/app/home/[account]/invoices/_lib/server/__tests__/invoice-edit-actions.test.ts
- FOUND: .planning/phases/50-editable-invoice-detail-fields/50-04-SUMMARY.md

**Commits (4/4 found):**
- FOUND: 6a4c072e — test(50-04): add failing tests for retryVendorMatchingAction forceRematch param
- FOUND: 5c3fe066 — feat(50-04): add forceRematch option to retryVendorMatchingAction
- FOUND: 37467253 — test(50-04): add 7 failing tests for conditional vendor rematch (D-04)
- FOUND: 5e8ebc9a — feat(50-04): wire conditional vendor rematch into updateInvoiceHeaderAction

**Acceptance criteria (from PLAN.md verification block):**
- vendor-matching-actions.ts has `forceRematch` referenced 4 times (≥3 required): PASS
- vendor-matching-actions.ts has `vendor_account_id: null` referenced 1 time (≥1 required): PASS
- vendor-matching-actions.test.ts has 4 `it(` blocks (≥4 required): PASS
- invoice-edit-actions.ts has `retryVendorMatchingAction` referenced 2 times (≥2 required): PASS
- invoice-edit-actions.ts has `vendorNameChanged` referenced 3 times (≥2 required): PASS
- invoice-edit-actions.ts has `forceRematch: true` exactly 1 time (required: 1): PASS
- invoice-edit-actions.test.ts has 23 `it(` blocks (≥17 required): PASS
- invoice-edit-actions.ts has exactly 1 call site of `retryVendorMatchingAction(` (required: 1): PASS
