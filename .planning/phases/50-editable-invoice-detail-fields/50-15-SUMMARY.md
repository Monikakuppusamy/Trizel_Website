---
phase: 50-editable-invoice-detail-fields
plan: 15
subsystem: invoices.validation
tags:
  - rate-validation
  - read-only-contract
  - race-condition-fix
  - regression-test
  - phase-50
  - wave-1-debt-paydown
status: complete
completed: 2026-05-21
requires:
  - 50-13-SUMMARY.md  # JSONB dual-write pattern + id-OR-fingerprint matcher (the canonical line-items writer that this plan now defers to)
  - 50-14-SUMMARY.md  # wave-1 closure that introduced the rerunValidationSafe no-op quick patch
provides:
  - "rate-validation.service.ts is provably read-only on invoice_line_items — the former createOrUpdateInvoiceLineItem private writer is replaced by a pure synchronous resolveInvoiceLineItemId resolver"
  - "rerunValidationSafe in invoice-edit-actions.ts has been restored to its real D-03 body (force_refresh_validation RPC + validationService.validateInvoice, both in try/catch per CONTEXT Q#7) — all 7 phase-50 section actions (header + 6 JSONB sections) now re-trigger validation synchronously after a save"
  - "updateInvoiceLineItemsAction continues to deliberately omit rerunValidationSafe; comment updated to explain it is a scoping decision (canonical dual-write source) rather than a race-mitigation workaround"
  - "Regression test asserting zero writes to invoice_line_items during a validateInvoice pass — the test would FAIL if the resolver refactor is ever reverted"
  - "All 4 inverted tests marked `Plan 50-15` reverted to their original positive assertions; the audit→rematch→validation ordering test is restored to its full I-04 ordering check"
  - "Phase 50 wave-1 quick-patch debt for the validation race is fully paid down"
affects:
  - packages/features/team-accounts/src/server/services/rate-validation.service.ts (refactored — read-only contract)
  - apps/web/app/home/[account]/invoices/_lib/server/invoice-edit-actions.ts (rerunValidationSafe restored + line-items omission comment updated)
  - apps/web/app/home/[account]/invoices/_lib/server/__tests__/invoice-edit-actions.test.ts (2 tests reverted)
  - apps/web/app/home/[account]/invoices/_lib/server/__tests__/invoice-edit-integration.test.ts (2 tests reverted)
  - apps/web/app/home/[account]/invoices/_lib/server/__tests__/rate-validation.service.read-only.test.ts (new regression suite)
tech-stack:
  added: []
  patterns:
    - "Service-side read-only contract: services that compute verdicts must only persist verdict rows. Mutations of upstream relational state (e.g., invoice_line_items) belong to the canonical writer for that resource. Enforce via mock-recording regression test asserting zero INSERT/UPDATE/DELETE on the contested table."
    - "Action-level sync-side-effect helper (rerunValidationSafe pattern): wraps an asynchronous side-effect call (validation) in try/catch so the primary save commits regardless of side-effect failure; logger.error records the failure for ops follow-up. Per CONTEXT Q#7, no exception escapes."
    - "Pure resolver in place of dual-purpose writer/lookup: replace `async createOrUpdate(...)` with a synchronous `resolve(...)` when the only legitimate downstream need is the relational id of an already-existing row. Removes write-side concerns from the service entirely."
key-files:
  created:
    - apps/web/app/home/[account]/invoices/_lib/server/__tests__/rate-validation.service.read-only.test.ts
    - .planning/phases/50-editable-invoice-detail-fields/deferred-items.md
  modified:
    - packages/features/team-accounts/src/server/services/rate-validation.service.ts
    - apps/web/app/home/[account]/invoices/_lib/server/invoice-edit-actions.ts
    - apps/web/app/home/[account]/invoices/_lib/server/__tests__/invoice-edit-actions.test.ts
    - apps/web/app/home/[account]/invoices/_lib/server/__tests__/invoice-edit-integration.test.ts
key-decisions:
  - "Replace createOrUpdateInvoiceLineItem with a synchronous resolveInvoiceLineItemId resolver (rather than refactoring it to remain async but skip writes). The method had no remaining I/O after removing the writes, so async-ness was vestigial."
  - "When the resolver returns null (no relational row exists for an extracted line item — happens before the user has saved anything), SKIP persisting the per-line validation entirely. line_item_validations.line_item_id is NOT NULL with an FK to invoice_line_items.id; writing null would violate the constraint and writing a fabricated id would re-introduce the wave-1 race. The overall invoice_validation_results summary still gets accurate line counts."
  - "Co-locate the new regression test at apps/web/app/home/[account]/invoices/_lib/server/__tests__/ instead of the plan-specified packages/features/team-accounts/src/server/services/__tests__/ path, because apps/web/vitest.config.ts is rooted at apps/web/ and does not discover tests outside its tree (the existing tolerance.test.ts and lane-precedence.test.ts at the originally-proposed location are orphaned by the same constraint). Import the service via a relative path to bypass the team-accounts barrel index, which parses EMAIL_SENDER from process.env at import time."
patterns-established:
  - "Read-only service contract regression test: stand up an in-memory client whose builder records every {table, method} tuple; run the service end-to-end; assert no INSERT/UPDATE/DELETE was recorded against the contested table. Test fails fast if the writer is reverted."
  - "Section-action scoping comment: when a section action deliberately omits a side-effect that sibling actions perform, the comment block at the omission point must explain WHY (scoping decision vs. defensive workaround) and reference the regression test that locks the underlying contract in."
requirements-completed:
  - EDIT-03

# Metrics
duration: 12min
completed: 2026-05-21
---

# Phase 50 Plan 15: Rate-Validation Service Read-Only Post-Edit Summary

**rate-validation service no longer writes to invoice_line_items; rerunValidationSafe restored to its real D-03 body; 4 inverted tests reverted; new regression suite locks in the read-only contract.**

## Performance

- **Duration:** ~12 min (commit a4354c07 at 19:43:29 → commit 068a0c87 at 19:54:59, AEST)
- **Started:** 2026-05-21T09:43:29Z
- **Completed:** 2026-05-21T09:54:59Z
- **Tasks:** 5/5
- **Files modified:** 5 (4 existing + 1 new test file; deferred-items.md also created)

## Accomplishments

- Replaced `createOrUpdateInvoiceLineItem` (the dual-purpose writer/lookup that raced with `updateInvoiceLineItemsAction`) with a pure synchronous `resolveInvoiceLineItemId` resolver. The validation pass is now provably read-only on `invoice_line_items`.
- Restored `rerunValidationSafe` to its real D-03 implementation: synchronous `force_refresh_validation` RPC + `validationService.validateInvoice`, both wrapped in try/catch so validation failures log but never roll back the user's save (CONTEXT Q#7 contract). All 7 phase-50 section actions (header + 6 JSONB sections) re-trigger validation as before.
- Reverted the 4 inverted tests marked `Plan 50-15` back to their original positive assertions; restored the audit→rematch→validation ordering test to its full I-04 chain.
- Added `apps/web/.../rate-validation.service.read-only.test.ts` with 4 cases asserting zero writes on invoice_line_items and presence of legitimate verdict writes. The test will fail if Task 1's refactor is ever reverted.
- Scrubbed every `// Plan 50-15` marker from the existing test directory — `grep -rn "Plan 50-15" apps/web/app/home/\[account\]/invoices/_lib/server/__tests__/` now returns 0 hits.

## Task Commits

Each task was committed atomically:

1. **Task 1: Make rate-validation.service.createOrUpdateInvoiceLineItem read-only** — `a4354c07` (refactor)
2. **Task 2: Restore rerunValidationSafe real body in invoice-edit-actions.ts** — `7b771a38` (fix)
3. **Task 3: Revert the 4 inverted tests marked Plan 50-15** — `48c145b1` (test)
4. **Task 4: Regression test — validateInvoice is read-only on invoice_line_items** — `e177b48a` (test)
5. **Task 5 (folded into marker-scrub commit): final acceptance grep + deferred-items.md** — `068a0c87` (chore)

_No separate "Task 5" code commit — Task 5 was verification only; its side outputs (deferred-items.md tracking pre-existing failures, plus the literal `Plan 50-15` string scrub from the new test file) were folded into commit `068a0c87`._

## Files Created/Modified

### Created

- `apps/web/app/home/[account]/invoices/_lib/server/__tests__/rate-validation.service.read-only.test.ts` — 4-case regression suite locking in the read-only contract. Mock client builder records every `{table, method}` call so any INSERT/UPDATE/DELETE on `invoice_line_items` would immediately fail the assertion.
- `.planning/phases/50-editable-invoice-detail-fields/deferred-items.md` — tracks 2 pre-existing test/typecheck failures verified to predate Plan 50-15 via `git stash`.

### Modified

- `packages/features/team-accounts/src/server/services/rate-validation.service.ts` — removed the `createOrUpdateInvoiceLineItem` private writer (lines 1006-1059 in the pre-plan source) and inlined a sync `resolveInvoiceLineItemId` resolver. Updated the single call site inside `validateInvoice` (line 550 pre-plan) to use the resolver; when the resolver returns null (no relational row yet), skip pushing the per-line validation so `line_item_validations.line_item_id` (NOT NULL with FK) is never violated.
- `apps/web/app/home/[account]/invoices/_lib/server/invoice-edit-actions.ts` — replaced the no-op `rerunValidationSafe(_client, _invoiceId, _accountId)` body with the real D-03 implementation; removed the underscore parameter prefixes; updated the docblock from "TEMPORARILY DISABLED" to "re-enabled after rate-validation.service.ts was reworked to be read-only on invoice_line_items"; rewrote the comment block above the `updateInvoiceLineItemsAction` revalidatePath call to explain the line-items omission is a deliberate scoping decision rather than a race-mitigation workaround.
- `apps/web/app/home/[account]/invoices/_lib/server/__tests__/invoice-edit-actions.test.ts` — reverted 2 inverted tests: (a) "does NOT call force_refresh_validation or validateInvoice after DB write (Plan 50-15)" → "calls force_refresh_validation + validateInvoice after DB write (REQ: EDIT-03)" with full positive assertions on rpcNames + validateInvoiceMock.mock.calls; (b) audit→rematch→validation ordering test restored with the `validationIdx > rematchIdx` assertion and the `validateInvoiceMock.mockImplementationOnce` tap that records `'validation'` into callOrder.
- `apps/web/app/home/[account]/invoices/_lib/server/__tests__/invoice-edit-integration.test.ts` — reverted 2 inverted tests: (a) after-vendor-rematch path now asserts `validateInvoiceMock.toHaveBeenCalled()` and `rpcCalls.map.toContain('force_refresh_validation')`; (b) single-non-vendor-field-edit path now asserts `validateInvoiceMock.toHaveBeenCalled()`.

### Before/after snippets (key changes)

**rate-validation.service.ts — old writer body (removed):**
```typescript
private async createOrUpdateInvoiceLineItem(
  invoiceId, lineNumber, extractedItem, chargeCodeId, validation, existingLineItemId,
): Promise<string> {
  const lineItemData = { /* …8 fields including description/quantity/rate… */ };
  if (existingLineItemId) {
    await this.client.from('invoice_line_items').update(lineItemData).eq('id', existingLineItemId);
    return existingLineItemId;
  } else {
    const { data } = await this.client.from('invoice_line_items').insert(lineItemData).select('id').single();
    return data.id;
  }
}
```

**rate-validation.service.ts — new resolver (replacement):**
```typescript
private resolveInvoiceLineItemId(existingLineItemId?: string): string | null {
  return existingLineItemId ?? null;
}
```

**invoice-edit-actions.ts — restored rerunValidationSafe body:**
```typescript
async function rerunValidationSafe(
  client: SupabaseClient<Database>,
  invoiceId: string,
  accountId: string,
): Promise<void> {
  try {
    await client.rpc('force_refresh_validation', { p_invoice_id: invoiceId });
    const validationService = createRateValidationService(client);
    await validationService.validateInvoice(invoiceId, accountId);
  } catch (validationError) {
    const logger = await getLogger();
    logger.error(
      { invoiceId, accountId, error: validationError, name: 'invoices.edit.validation' },
      'Validation re-run failed after edit; user save kept',
    );
  }
}
```

**Reverted test assertions (4 total):**

1. `invoice-edit-actions.test.ts:538` — `expect(rpcNames).toContain('force_refresh_validation')`, `expect(validateInvoiceMock).toHaveBeenCalled()`, `expect(calledInvoiceId).toBe(VALID_INVOICE_ID)`.
2. `invoice-edit-actions.test.ts:1071` (audit→rematch→validation ordering) — added `validateInvoiceMock.mockImplementationOnce(... callOrder.push('validation') ...)` tap and `expect(validationIdx).toBeGreaterThan(rematchIdx)`.
3. `invoice-edit-integration.test.ts:359` (after vendor rematch) — `expect(validateInvoiceMock).toHaveBeenCalled()`, `expect(calls.rpcCalls.map((c) => c.name)).toContain('force_refresh_validation')`.
4. `invoice-edit-integration.test.ts:770` (single non-vendor field) — `expect(validateInvoiceMock).toHaveBeenCalled()`.

**New regression test file** — `rate-validation.service.read-only.test.ts` with 4 cases:
- `validateInvoice does NOT write to invoice_line_items (zero INSERT/UPDATE/DELETE)`
- `validateInvoice still issues SELECT against invoice_line_items (the existing-id lookup at lines 484-491)`
- `validateInvoice persists verdicts to validation tables (not invoice_line_items)`
- `user-authored description survives a validation pass (proves the wave-1 race is fixed)`

## Decisions Made

- **Synchronous resolver instead of async writer-with-writes-stubbed:** removing the `.from('invoice_line_items').insert/update(...)` calls left the old method with no I/O, so `async` was vestigial. Returning to a pure function makes the contract self-evident at the type level.
- **Skip per-line validation when no relational row exists:** `line_item_validations.line_item_id` is NOT NULL with an FK to `invoice_line_items.id`. The plan's note that the type was `string | null` was incorrect (verified against the generated types — it's `string`). Writing null violates the column; writing a fabricated id re-introduces the wave-1 race. Skipping is the only safe option, and the overall validation summary still fires with correct counts so the user gets accurate "X of Y matched" feedback.
- **Co-locate the regression test under `apps/web/.../__tests__/`** rather than the plan-specified team-accounts path. The plan's path is orphaned (vitest's root is `apps/web/`); semantic intent unchanged.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] Test file path is not discovered by vitest**
- **Found during:** Task 4 (regression test creation)
- **Issue:** Plan specified placing the file at `packages/features/team-accounts/src/server/services/__tests__/rate-validation.service.read-only.test.ts`. `apps/web/vitest.config.ts` is the only vitest config in the repo and is rooted at `apps/web/`, so any test outside that tree is silently not discovered. Verified by running `pnpm test --run` against the existing `tolerance.test.ts` and `lane-precedence.test.ts` in the same originally-proposed location — vitest reports "No test files found, exiting with code 1". Those existing files are orphaned by the same constraint.
- **Fix:** Co-located the new regression test under `apps/web/app/home/[account]/invoices/_lib/server/__tests__/` alongside the related invoice-edit test suites. Imported the rate-validation service via a relative path (`../../../../../../../../../packages/features/team-accounts/src/server/services/rate-validation.service`) rather than the `@kit/team-accounts/server/services` barrel, because the barrel exports `account-invitations.service` which parses `EMAIL_SENDER` from `process.env` at import time and fails under the test alias config.
- **Files modified:** `apps/web/app/home/[account]/invoices/_lib/server/__tests__/rate-validation.service.read-only.test.ts` (new)
- **Verification:** All 4 cases pass (`pnpm test --run rate-validation.service.read-only.test.ts` → 4 passed).
- **Committed in:** `e177b48a` (Task 4 commit)

**2. [Rule 3 - Blocking] Plan's nullability claim for `LineItemValidation.line_item_id` was incorrect**
- **Found during:** Task 1 (service refactor)
- **Issue:** The plan instructed: "let the validations write null when no row exists. Note: `LineItemValidation['line_item_id']` is `string | null` in the generated types, so this is type-safe." Verified against `packages/supabase/src/database.types.ts:5139` — the type is `string` (NOT NULL), with an FK to `invoice_line_items.id`. The schema files confirm `line_item_id uuid references public.invoice_line_items(id) on delete cascade not null` in 50-inaudit-core.sql, 52-inaudit-core-fixed.sql, and 55-inaudit-seed-data.sql.
- **Fix:** When the resolver returns `null`, skip pushing the per-line `LineItemValidation` into `lineValidations` entirely (rather than allowing a null `line_item_id` to flow to `saveLineItemValidations` and fail at the database). Per-line validations only persist for extracted items that have a corresponding `invoice_line_items` row; the overall `invoice_validation_results` summary still updates with correct counts. Also guarded the `resolvedLineItemIds.has(lineItemId)` check (Set.has(null) was already false but the explicit guard improves clarity).
- **Files modified:** `packages/features/team-accounts/src/server/services/rate-validation.service.ts`
- **Verification:** `pnpm --filter @kit/team-accounts typecheck` exits 0; the regression test asserts that validation writes still happen on the verdict tables when relational rows exist.
- **Committed in:** `a4354c07` (Task 1 commit)

---

**Total deviations:** 2 auto-fixed (both Rule 3 — blocking issues)
**Impact on plan:** Neither deviation changed the plan's semantic outcome. The first is purely a test-discovery workaround; the second corrects a wrong premise in the plan's interfaces section but preserves the read-only contract and the validation flow. No scope creep.

## Issues Encountered

- **Pre-existing typecheck error in `apps/web` blocks repo-wide `pnpm typecheck`** — `po-template-generator.ts:3` references the `exceljs` module which is not installed. Verified pre-existing via `git stash` on commit `a4354c07`. Logged in `deferred-items.md` for the PO-upload phase owner.
- **Pre-existing test failure in `extraction-actions.test.ts`** — "should calculate total from line items" expects `Math.abs(...) < 1` but the actual diff is 2950. Verified pre-existing via `git stash`. Unrelated to rate validation or invoice editing. Logged in `deferred-items.md`.
- **No issue affecting Plan 50-15 itself:** all 28 invoice-edit-actions tests + all 11 invoice-edit-integration tests + all 4 new regression tests pass green after the refactor.

## Next Phase Readiness

- Wave 8 (Plan 50-15) closed. Wave 9 (Plan 50-16 — legacy seed-data field normalization) and Wave 10 (Plan 50-17 — multi-currency JSONB key mismatch) can now start. Both target shipped Phase 50 code on `develop` and have no source-code dependency on Plan 50-15 outputs, but Plan 50-15 logically lands first as it removes the validation-race quick-patch debt.
- The read-only contract is locked in by regression test; future agents touching `rate-validation.service.ts` will get an immediate test failure if they reintroduce writes against `invoice_line_items`.
- `rerunValidationSafe` is back in service across all 7 phase-50 section actions; users editing header/tax/voyage/container/exchange/route/multi-currency sections will see fresh validation results on save (D-03 contract restored).
- `updateInvoiceLineItemsAction` deliberately still omits the validation re-run; this is documented in-code so the next agent has the rationale on hand and is unlikely to "fix" the omission by accident.

## Self-Check

- [x] `grep -nE "from\('invoice_line_items'\)\.(insert|update|delete)" packages/features/team-accounts/src/server/services/rate-validation.service.ts` → zero matches (confirmed)
- [x] `grep -n "Intentionally empty" apps/web/app/home/[account]/invoices/_lib/server/invoice-edit-actions.ts` → zero matches (confirmed)
- [x] `grep -rn "Plan 50-15" apps/web/app/home/[account]/invoices/_lib/server/__tests__/` → zero matches (confirmed)
- [x] All 5 task commits present: `a4354c07`, `7b771a38`, `48c145b1`, `e177b48a`, `068a0c87` (`git log --oneline | grep 50-15` matches all five)
- [x] `apps/web/app/home/[account]/invoices/_lib/server/__tests__/rate-validation.service.read-only.test.ts` exists with 4 `it(...)` cases (FOUND)
- [x] All 4 new regression tests pass: `pnpm test --run rate-validation.service.read-only.test.ts` → 4 passed, 0 failed
- [x] All 28 invoice-edit-actions tests pass after revert
- [x] All 11 invoice-edit-integration tests pass after revert
- [x] `pnpm --filter @kit/team-accounts typecheck` exits 0
- [x] Pre-existing failures (`exceljs` typecheck error, `extraction-actions.test.ts` calculation assertion) logged in `deferred-items.md` and verified to predate this plan

## Self-Check: PASSED

---
*Phase: 50-editable-invoice-detail-fields*
*Plan: 15*
*Completed: 2026-05-21*
