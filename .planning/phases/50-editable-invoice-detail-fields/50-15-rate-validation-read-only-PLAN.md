---
phase: 50-editable-invoice-detail-fields
plan: 15
type: execute
wave: 8
depends_on: []
files_modified:
  - packages/features/team-accounts/src/server/services/rate-validation.service.ts
  - apps/web/app/home/[account]/invoices/_lib/server/invoice-edit-actions.ts
  - apps/web/app/home/[account]/invoices/_lib/server/__tests__/invoice-edit-actions.test.ts
  - apps/web/app/home/[account]/invoices/_lib/server/__tests__/invoice-edit-integration.test.ts
  - packages/features/team-accounts/src/server/services/__tests__/rate-validation.service.read-only.test.ts
autonomous: true
gap_closure: false
requirements: [EDIT-03]
must_haves:
  truths:
    - "rate-validation.service.ts:createOrUpdateInvoiceLineItem no longer writes to invoice_line_items (and is no longer called by validateInvoice on the post-edit path)"
    - "rerunValidationSafe in invoice-edit-actions.ts has a non-empty body that synchronously invokes the rate-validation service per D-03"
    - "The 4 inverted tests marked `Plan 50-15` revert to their original positive assertions (validateInvoice + force_refresh_validation are called; ordering audit → rematch → validation is asserted)"
    - "A regression test asserts that running validateInvoice on a freshly edited invoice produces ZERO writes to invoice_line_items"
    - "User-edited line items survive a subsequent validation pass (no duplicate rows with line_number=0; descriptions and ids preserved)"
  artifacts:
    - path: packages/features/team-accounts/src/server/services/rate-validation.service.ts
      provides: "validateInvoice loop now only writes line_item_validations / invoice_validation_results — no DML on invoice_line_items"
      contains: "from('line_item_validations')"
    - path: apps/web/app/home/[account]/invoices/_lib/server/invoice-edit-actions.ts
      provides: "rerunValidationSafe restored to real implementation (force_refresh_validation RPC + validationService.validateInvoice in try/catch)"
      contains: "validationService.validateInvoice"
    - path: packages/features/team-accounts/src/server/services/__tests__/rate-validation.service.read-only.test.ts
      provides: "Regression test asserting validateInvoice does not write to invoice_line_items after a user edit"
      contains: "invoice_line_items"
  key_links:
    - from: "validateInvoice (rate-validation.service.ts)"
      to: "line_item_validations table only"
      via: "saveLineItemValidations + createValidationResult"
      pattern: "from\\('line_item_validations'\\)|from\\('invoice_validation_results'\\)"
    - from: "rerunValidationSafe (invoice-edit-actions.ts)"
      to: "validationService.validateInvoice"
      via: "synchronous call inside try/catch; failure logged, save still commits per CONTEXT Q#7"
      pattern: "validationService\\.validateInvoice"
---

<objective>
Pay down the Phase 50 wave-1 quick-patch debt by reworking `rate-validation.service.ts:createOrUpdateInvoiceLineItem` so it never writes to `invoice_line_items`, then restoring the real `rerunValidationSafe` body in `invoice-edit-actions.ts`, then reverting the 4 inverted tests that asserted the no-op behavior. Add a regression test that fails before this plan lands and passes after, locking in the read-only contract.

Purpose: Honor D-03 ("Sync validation re-run on save") without re-introducing the wave-1 race condition that caused duplicate `line_number=0` rows and silent user-edit clobber. The service was incorrectly co-mutating the relational `invoice_line_items` table during a validation pass — that responsibility belongs to `updateInvoiceLineItemsAction` (and to it ALONE post-Plan-50-13). The service's job is to verify rates, not to author canonical row state.

Output: A `validateInvoice` flow that reads `extracted_data.line_items`, computes verdicts, and persists ONLY to `line_item_validations` + `invoice_validation_results`; an `invoice-edit-actions.ts` whose section save actions resume calling validation synchronously; a test suite whose original positive assertions are restored; and a fresh regression test that proves the read-only contract is locked in.

Root cause (from 50-13/50-14 wave-1 closure):
- `rate-validation.service.ts:1006-1059` (`createOrUpdateInvoiceLineItem`) performs INSERT/UPDATE on `invoice_line_items` during a validation pass.
- `validateInvoice` (line 550) calls it once per extracted line item.
- When this runs after a user save through `updateInvoiceLineItemsAction`, the two writers race: validation re-inserts rows with `line_number = lineNumber` (the loop index, starting at 0), duplicating the user's rows and overwriting descriptions/rates the user just edited.
- Quick patch: `rerunValidationSafe` in `invoice-edit-actions.ts:154-161` was reduced to a `return` stub across all 7 phase-50 edit actions. The 4 tests asserting validation invocation were inverted with `// Plan 50-15` markers (2 in `invoice-edit-actions.test.ts`, 2 in `invoice-edit-integration.test.ts`).
- This plan removes the race at its source, then unwinds the patch.
</objective>

<execution_context>
@$HOME/.claude/get-shit-done/workflows/execute-plan.md
@$HOME/.claude/get-shit-done/templates/summary.md
</execution_context>

<context>
@.planning/PROJECT.md
@.planning/ROADMAP.md
@.planning/STATE.md
@.planning/phases/50-editable-invoice-detail-fields/50-CONTEXT.md
@.planning/phases/50-editable-invoice-detail-fields/50-UAT.md
@.planning/phases/50-editable-invoice-detail-fields/50-PATTERNS.md
@.planning/phases/50-editable-invoice-detail-fields/50-13-SUMMARY.md
@packages/features/team-accounts/src/server/services/rate-validation.service.ts
@apps/web/app/home/[account]/invoices/_lib/server/invoice-edit-actions.ts
@apps/web/app/home/[account]/invoices/_lib/server/__tests__/invoice-edit-actions.test.ts
@apps/web/app/home/[account]/invoices/_lib/server/__tests__/invoice-edit-integration.test.ts

<interfaces>
<!-- Existing canonical shapes the executor MUST use without further codebase exploration. -->

From `packages/features/team-accounts/src/server/services/rate-validation.service.ts` (current behavior):
```typescript
// Lines 22-26 — relevant generated types
type InvoiceLineItem = Tables['invoice_line_items']['Row'];
type ValidationResult = Tables['invoice_validation_results']['Insert'];
type LineItemValidation = Tables['line_item_validations']['Insert'];

// Lines 306-? — orchestrator
async validateInvoice(invoiceId: string, accountId: string, rateCardId?: string)

// Lines 483-491 — existing line-item id lookup by line_number (KEEP THIS)
const { data: existingLineItems } = await this.client
  .from('invoice_line_items')
  .select('id, line_number')
  .eq('invoice_id', invoiceId);
const lineItemIdByNumber = new Map(
  existingLineItems?.map(li => [li.line_number, li.id]) || []
);

// Lines 519-562 — per-extracted-item loop. createOrUpdateInvoiceLineItem at 550 is the WRITE.
//   Replace with a pure READ lookup that returns the existing id (or null).

// Lines 1006-1059 — createOrUpdateInvoiceLineItem (REMOVE the writes; convert to pure resolver
//   OR delete the method outright and inline the read).

// Line 1847 — saveLineItemValidations (KEEP — this is the legitimate validation-results writer)
// Line 1880 — getInvoiceLineItems (READ; KEEP)
```

From `apps/web/app/home/[account]/invoices/_lib/server/invoice-edit-actions.ts` (current quick-patch state):
```typescript
// Lines 44 — import already in place
import { createRateValidationService } from '@kit/team-accounts/server/services';

// Lines 154-161 — quick-patch no-op body to REPLACE
async function rerunValidationSafe(
  _client: SupabaseClient<Database>,
  _invoiceId: string,
  _accountId: string,
): Promise<void> {
  // Intentionally empty — see docblock above (Plan 50-15 quick patch).
  return;
}

// Call sites that already exist and stay intact (must remain wired):
//   - updateInvoiceHeaderAction:349
//   - updateInvoiceTaxAction:798
//   - updateInvoiceVoyageAction:830
//   - updateInvoiceContainerAction:851
//   - updateInvoiceExchangeAction:881
//   - updateInvoiceRouteAction:915
//   - updateInvoiceMultiCurrencyAction:933
//   (note: updateInvoiceLineItemsAction intentionally does NOT call rerunValidationSafe;
//    keep that exclusion — its own dual-write is the canonical source of truth for the
//    line-items section, and validation can be re-run by the user via the existing UI.)
```

From `apps/web/app/home/[account]/invoices/_lib/server/__tests__/invoice-edit-actions.test.ts`:
- Line 75: `const validateInvoiceMock = vi.fn().mockResolvedValue({ id: 'vr-1' });`
- Line 188: `if (name === 'force_refresh_validation') { ... }` — RPC tap already in place
- Lines 531-551: TEST TO REVERT (the inverted "does NOT call" test). Must become positive again.

From `apps/web/app/home/[account]/invoices/_lib/server/__tests__/invoice-edit-integration.test.ts`:
- Lines 359-366: TEST TO REVERT (validation expected after header edit + vendor rematch).
- Lines 762-775: TEST TO REVERT (single-field edit still triggers validation).
- Lines 1121-1129 (in actions.test.ts): TEST TO REVERT (audit → rematch → validation ordering).

The reverted assertions MUST mirror what the same tests asserted BEFORE the quick patch — every reverted test should call `expect(validateInvoiceMock).toHaveBeenCalled()` and (where applicable) check the `force_refresh_validation` RPC was invoked, and assert the audit→rematch→validation order.
</interfaces>
</context>

<threat_model>
## Trust Boundaries

| Boundary | Description |
|----------|-------------|
| edit-action → rate-validation.service | Restored sync call must not corrupt user-authored line items (data-correctness threat) |
| validation pass → invoice_line_items | Service must be READ-ONLY on this table (tampering threat: validation rewriting user state) |

## STRIDE Threat Register

| Threat ID | Category | Component | Disposition | Mitigation Plan |
|-----------|----------|-----------|-------------|-----------------|
| T-50-15-01 | Tampering | rate-validation.service.ts createOrUpdateInvoiceLineItem | mitigate | Remove ALL `.from('invoice_line_items').insert(...)` and `.from('invoice_line_items').update(...)` calls from the method; convert to a pure read that returns `lineItemIdByNumber.get(lineNumber) ?? null`. Regression test in Task 4 asserts zero DML on the table during validateInvoice. |
| T-50-15-02 | Tampering | rerunValidationSafe restored body | mitigate | Sync call wrapped in try/catch per CONTEXT Q#7; on failure, `logger.error` is called and the save commits. No throw escapes the function. Verified by existing test "commits the save even when validation throws — CONTEXT Q#7 (REQ: EDIT-03)" at invoice-edit-actions.test.ts:553. |
| T-50-15-03 | Denial of Service | sync validation latency on save | accept | D-03 already accepts ~1-2s latency. The read-only refactor REDUCES work per pass (fewer writes), so latency should improve, not regress. No mitigation needed beyond existing logger timing. |
</threat_model>

<tasks>

<task type="auto">
  <name>Task 1: Make rate-validation.service.createOrUpdateInvoiceLineItem read-only</name>
  <read_first>
    - packages/features/team-accounts/src/server/services/rate-validation.service.ts (lines 22-26 for types; lines 295-580 for validateInvoice; lines 1003-1059 for createOrUpdateInvoiceLineItem; lines 1847-1900 for saveLineItemValidations and getInvoiceLineItems)
    - .planning/phases/50-editable-invoice-detail-fields/50-CONTEXT.md `<followups>` Plan 50-15 section (the deliverables list)
    - apps/web/app/home/[account]/invoices/_lib/server/invoice-edit-actions.ts lines 138-161 (the quick-patch docblock describes the exact race this task removes)
  </read_first>
  <files>packages/features/team-accounts/src/server/services/rate-validation.service.ts</files>
  <action>
1. Locate `createOrUpdateInvoiceLineItem` (private method, lines 1006-1059). It currently:
   - Builds a `lineItemData` object from the extracted item (line 1016-1029).
   - Branches on `existingLineItemId` to `client.from('invoice_line_items').update(lineItemData)` (line 1033-1041) OR `client.from('invoice_line_items').insert(lineItemData).select('id').single()` (line 1046-1057).
   - Returns the resulting row id.
2. Replace the method with a pure resolver:
   ```typescript
   /**
    * @name resolveInvoiceLineItemId
    * @description Resolve the relational invoice_line_items.id for a given
    *   extracted line-item index, if one already exists. Returns null when
    *   the user has not authored a row at this line_number yet.
    *
    * Plan 50-15: the validation service is READ-ONLY on invoice_line_items.
    *   The canonical writer is updateInvoiceLineItemsAction (invoice-edit-
    *   actions.ts:365). Validation persists verdicts to line_item_validations
    *   only; it must never INSERT/UPDATE/DELETE on invoice_line_items. The
    *   former createOrUpdateInvoiceLineItem method violated this contract and
    *   raced with the user's save, producing duplicate line_number=0 rows
    *   and clobbering edited descriptions.
    */
   private resolveInvoiceLineItemId(
     existingLineItemId?: string,
   ): string | null {
     return existingLineItemId ?? null;
   }
   ```
   - Method must be synchronous (no `async`) and must not touch `this.client`.
   - Delete the unused `logger`, `lineItemData` object, and both DB branches.
3. Find every call site to the old method (currently the single caller at lines 550-557 inside `validateInvoice`):
   - Replace `const lineItemId = await this.createOrUpdateInvoiceLineItem(invoiceId, lineNumber, extractedItem, chargeCodeTranslation.chargeCodeId, validation, lineItemIdByNumber.get(lineNumber));` with `const lineItemId = this.resolveInvoiceLineItemId(lineItemIdByNumber.get(lineNumber));`.
   - The downstream `validation.line_item_id = lineItemId;` line (around line 560) MUST still execute, but `lineItemId` may now be `null` — change the type to `string | null` and let the validations write null when no row exists. Note: `LineItemValidation['line_item_id']` is `string | null` in the generated types, so this is type-safe.
   - The `createdLineItems.push(lineItemId);` line (around line 562) must be guarded with `if (lineItemId) createdLineItems.push(lineItemId);` (or filtered later) since `string[]` cannot accept `null`.
4. Confirm no other writes to `invoice_line_items` exist in the file by running `grep -n "from('invoice_line_items')" packages/features/team-accounts/src/server/services/rate-validation.service.ts` — only SELECT/read lines (currently 484-487 and 1882) must remain. If any other INSERT/UPDATE/DELETE call appears (none expected based on current state), remove or refactor it the same way.
5. Run `pnpm typecheck` from repo root; fix any drift in caller types (e.g. `validation.line_item_id` nullability).
  </action>
  <verify>
    <automated>cd /Users/sanjeevkumar/apps/node-apps/trizel-ai && grep -nE "from\('invoice_line_items'\)\.(insert|update|delete)|from\(\"invoice_line_items\"\)\.(insert|update|delete)" packages/features/team-accounts/src/server/services/rate-validation.service.ts ; test $? -eq 1</automated>
  </verify>
  <done>
    - `grep -nE "from\('invoice_line_items'\)\.(insert|update|delete)" packages/features/team-accounts/src/server/services/rate-validation.service.ts` returns ZERO matches.
    - `grep -n "createOrUpdateInvoiceLineItem" packages/features/team-accounts/src/server/services/rate-validation.service.ts` returns either zero matches OR matches only inside JSDoc/comments (the renamed `resolveInvoiceLineItemId` resolver may or may not keep the name; either way the WRITE behavior is gone).
    - `pnpm --filter @kit/team-accounts typecheck` (or `pnpm typecheck` at root) succeeds with no new errors.
    - The existing `validateInvoice` orchestrator still calls the resolver and `saveLineItemValidations` exactly as before; the only change is no writes to `invoice_line_items`.
  </done>
</task>

<task type="auto">
  <name>Task 2: Restore rerunValidationSafe real body in invoice-edit-actions.ts</name>
  <read_first>
    - apps/web/app/home/[account]/invoices/_lib/server/invoice-edit-actions.ts (lines 36-50 imports; lines 129-161 current no-op rerunValidationSafe; lines 798/830/851/881/915/933 — the 6 call sites in the JSONB-section actions that must continue to call it; line 349 in updateInvoiceHeaderAction)
    - .planning/phases/50-editable-invoice-detail-fields/50-CONTEXT.md `<resolved_open_questions>` Q#7 (the "save commits, validation failures are logged" contract)
    - .planning/phases/50-editable-invoice-detail-fields/50-PATTERNS.md "Sync Validation Re-run" shared pattern (the canonical body shape: force_refresh_validation RPC + validationService.validateInvoice in try/catch)
  </read_first>
  <files>apps/web/app/home/[account]/invoices/_lib/server/invoice-edit-actions.ts</files>
  <action>
1. Locate the current quick-patch `rerunValidationSafe` (lines 154-161). Replace its body and docblock with the real implementation, preserving the exact function signature `async function rerunValidationSafe(client: SupabaseClient<Database>, invoiceId: string, accountId: string): Promise<void>` (so every existing call site remains valid):
   ```typescript
   /**
    * Re-validates the invoice synchronously after a section save (D-03).
    * Per CONTEXT Q#7, validation failures MUST NOT roll back the user's
    * correction — the save commits regardless and the failure is logged for
    * ops to follow up.
    *
    * Plan 50-15 (proper fix): re-enabled after rate-validation.service.ts
    * was reworked to be read-only on invoice_line_items. There is no longer
    * a race between this call and the user-authored INSERT/UPDATE/DELETE
    * inside updateInvoiceLineItemsAction.
    */
   async function rerunValidationSafe(
     client: SupabaseClient<Database>,
     invoiceId: string,
     accountId: string,
   ): Promise<void> {
     try {
       // Reset cached validation state so the service re-computes verdicts
       // against the freshly saved invoice rather than serving stale results.
       await client.rpc('force_refresh_validation', { p_invoice_id: invoiceId });
       const validationService = createRateValidationService(client);
       await validationService.validateInvoice(invoiceId, accountId);
     } catch (validationError) {
       const logger = await getLogger();
       logger.error(
         {
           invoiceId,
           accountId,
           error: validationError,
           name: 'invoices.edit.validation',
         },
         'Validation re-run failed after edit; user save kept',
       );
     }
   }
   ```
2. Remove the underscore prefixes on the parameter names (`_client` → `client`, `_invoiceId` → `invoiceId`, `_accountId` → `accountId`).
3. Verify the import at line 44 (`import { createRateValidationService } from '@kit/team-accounts/server/services';`) is still present and untouched — it was kept across the quick patch so this restoration is a single-block change.
4. Verify all 6 JSONB-section actions still call `rerunValidationSafe(client, data.invoiceId, invoice.account_id);` (no signature change). Lines 798, 830, 851, 881, 915, 933 plus the updateInvoiceHeaderAction call at line 349 must remain intact. Run `grep -n "rerunValidationSafe" apps/web/app/home/\[account\]/invoices/_lib/server/invoice-edit-actions.ts` and confirm: 1 declaration + 7 call sites (header + 6 JSONB sections; line-items action intentionally does NOT call it).
5. The Plan 50-15 quick-patch comment block inside `updateInvoiceLineItemsAction` (lines 695-703 — "Plan 50-15 quick patch — DO NOT re-run validation after a user edit to line items") MUST be updated. Replace the comment with: `// Plan 50-15 (proper fix): line-items section deliberately omits rerunValidationSafe. The dual-write to extracted_data.line_items is the canonical source; users re-run validation via the existing rate-validation UI when ready. This is a deliberate scoping decision, not a race-mitigation workaround.`
   - Do NOT add a `rerunValidationSafe` call to `updateInvoiceLineItemsAction`. The exclusion is intentional and remains.
6. Run `pnpm --filter web typecheck` to confirm no signature drift.
  </action>
  <verify>
    <automated>cd /Users/sanjeevkumar/apps/node-apps/trizel-ai && grep -cE "validationService\.validateInvoice|force_refresh_validation" apps/web/app/home/\[account\]/invoices/_lib/server/invoice-edit-actions.ts | grep -qE "^[2-9]|^[1-9][0-9]" && grep -c "rerunValidationSafe" apps/web/app/home/\[account\]/invoices/_lib/server/invoice-edit-actions.ts | grep -qE "^[7-9]|^[1-9][0-9]"</automated>
  </verify>
  <done>
    - `grep -n "Intentionally empty" apps/web/app/home/\[account\]/invoices/_lib/server/invoice-edit-actions.ts` returns ZERO matches.
    - `grep -nE "validationService\.validateInvoice|force_refresh_validation" apps/web/app/home/\[account\]/invoices/_lib/server/invoice-edit-actions.ts` returns at least 2 matches (the RPC call + the service call inside `rerunValidationSafe`).
    - `grep -c "rerunValidationSafe" apps/web/app/home/\[account\]/invoices/_lib/server/invoice-edit-actions.ts` returns >= 8 (1 declaration + 7 call sites).
    - `pnpm --filter web typecheck` succeeds.
  </done>
</task>

<task type="auto" tdd="true">
  <name>Task 3: Revert the 4 inverted tests marked Plan 50-15</name>
  <read_first>
    - apps/web/app/home/[account]/invoices/_lib/server/__tests__/invoice-edit-actions.test.ts (full file; specifically lines 1-90 mock setup, lines 527-570 first inverted test, lines 1080-1130 audit→rematch→validation ordering test)
    - apps/web/app/home/[account]/invoices/_lib/server/__tests__/invoice-edit-integration.test.ts (lines 340-376 first inverted test, lines 760-776 second inverted test)
    - .planning/phases/50-editable-invoice-detail-fields/50-CONTEXT.md `<followups>` Plan 50-15 acceptance criteria (specifically "grep -rn `Plan 50-15` apps/web/app/home/[account]/invoices/_lib/server/__tests__/ returns 0 hits after revert")
  </read_first>
  <behavior>
    - Test "does NOT call force_refresh_validation or validateInvoice after DB write (Plan 50-15)" in invoice-edit-actions.test.ts:538 becomes "calls force_refresh_validation + validateInvoice after DB write" and asserts `expect(rpcNames).toContain('force_refresh_validation')` AND `expect(validateInvoiceMock).toHaveBeenCalledWith(VALID_INVOICE_ID, expect.any(String))`.
    - Test "Required ordering: audit → rematch" (currently relaxed at invoice-edit-actions.test.ts:1121-1129) restores the full chain: audit → rematch → validation. Adds back the `validationIdx` assertion and the `expect(validationIdx).toBeGreaterThan(rematchIdx)`.
    - Test at invoice-edit-integration.test.ts:359-366 (after vendor rematch) inverts back: `expect(validateInvoiceMock).toHaveBeenCalled()` AND `expect(calls.rpcCalls.map((c) => c.name)).toContain('force_refresh_validation')`.
    - Test at invoice-edit-integration.test.ts:770-775 (single-field edit) inverts back: `expect(validateInvoiceMock).toHaveBeenCalled()`.
    - Every `// Plan 50-15` comment marker is removed from both test files.
  </behavior>
  <files>
    apps/web/app/home/[account]/invoices/_lib/server/__tests__/invoice-edit-actions.test.ts,
    apps/web/app/home/[account]/invoices/_lib/server/__tests__/invoice-edit-integration.test.ts
  </files>
  <action>
1. **invoice-edit-actions.test.ts revert #1** (lines 531-551):
   - Replace the docblock (lines 532-537) with `// REQ: EDIT-03 — D-03 sync validation re-run. updateInvoiceHeaderAction MUST invoke force_refresh_validation RPC and validationService.validateInvoice after the DB write succeeds.`
   - Rename the test at line 538 from `'does NOT call force_refresh_validation or validateInvoice after DB write (Plan 50-15)'` to `'calls force_refresh_validation + validateInvoice after DB write (REQ: EDIT-03)'`.
   - Invert assertions (lines 548-550): replace
     ```
     expect(rpcNames).not.toContain('force_refresh_validation');
     expect(validateInvoiceMock).not.toHaveBeenCalled();
     ```
     with
     ```
     expect(rpcNames).toContain('force_refresh_validation');
     expect(validateInvoiceMock).toHaveBeenCalled();
     const [calledInvoiceId, calledAccountId] = validateInvoiceMock.mock.calls[0]!;
     expect(calledInvoiceId).toBe(VALID_INVOICE_ID);
     expect(typeof calledAccountId).toBe('string');
     ```
2. **invoice-edit-actions.test.ts revert #2** (lines 1121-1129):
   - Replace the docblock at lines 1122-1125 with `// I-04 ordering: audit → rematch → validation. The rematch may set a new vendor_account_id on the invoice; the subsequent validation must see that assignment so rate-card lookups bind to the corrected vendor.`
   - Add tracking for the validation call before the assertions: locate the spot where `callOrder.push('rematch')` is set up in retryVendorMatchingActionMock (around line 1105). Add a parallel tap so `validateInvoiceMock.mockImplementationOnce(async () => { callOrder.push('validation'); return { id: 'vr-1' }; });` is registered before the action call.
   - Add full-ordering assertions after the existing rematch assertion:
     ```
     const validationIdx = callOrder.indexOf('validation');
     expect(validationIdx).toBeGreaterThan(rematchIdx);
     ```
3. **invoice-edit-integration.test.ts revert #1** (lines 359-366):
   - Replace the docblock (lines 359-362) with `// REQ: EDIT-03 — validation re-runs synchronously AFTER the rematch so the new vendor_account_id participates in rate-card matching.`
   - Invert assertions:
     ```
     expect(validateInvoiceMock).toHaveBeenCalled();
     expect(calls.rpcCalls.map((c) => c.name)).toContain('force_refresh_validation');
     ```
4. **invoice-edit-integration.test.ts revert #2** (lines 770-775):
   - Replace the docblock (lines 771-773) with `// REQ: EDIT-03 — validation runs on every header save, even when only a single non-vendor field changes (no rematch but yes validation).`
   - Invert assertion: `expect(validateInvoiceMock).toHaveBeenCalled();`
5. **Marker scrub** — run `grep -rn "Plan 50-15" apps/web/app/home/\[account\]/invoices/_lib/server/__tests__/` and confirm ZERO hits remain. If any incidental comment still mentions the marker (e.g. headers, summary comments), remove them too.
6. Run `pnpm --filter web test invoice-edit-actions.test invoice-edit-integration.test` and confirm all reverted tests pass (they will FAIL before Task 2 lands; this task assumes Task 2 has already been applied in the same wave).
  </action>
  <verify>
    <automated>cd /Users/sanjeevkumar/apps/node-apps/trizel-ai && (grep -rn "Plan 50-15" apps/web/app/home/\[account\]/invoices/_lib/server/__tests__/ ; test $? -eq 1) && pnpm --filter web test --run apps/web/app/home/\[account\]/invoices/_lib/server/__tests__/invoice-edit-actions.test.ts apps/web/app/home/\[account\]/invoices/_lib/server/__tests__/invoice-edit-integration.test.ts</automated>
  </verify>
  <done>
    - `grep -rn "Plan 50-15" apps/web/app/home/\[account\]/invoices/_lib/server/__tests__/` returns ZERO matches.
    - The 4 reverted tests pass: positive assertions on `validateInvoiceMock` and `force_refresh_validation` RPC name.
    - The full audit→rematch→validation ordering test (in actions.test.ts) asserts all three indices in order.
    - `pnpm --filter web test --run apps/web/app/home/\[account\]/invoices/_lib/server/__tests__/invoice-edit-actions.test.ts apps/web/app/home/\[account\]/invoices/_lib/server/__tests__/invoice-edit-integration.test.ts` exits with code 0.
  </done>
</task>

<task type="auto" tdd="true">
  <name>Task 4: Regression test — validateInvoice is read-only on invoice_line_items</name>
  <read_first>
    - packages/features/team-accounts/src/server/services/rate-validation.service.ts (the refactored file from Task 1 — confirm the resolver pattern)
    - packages/features/team-accounts/src/server/services/__tests__/ (locate any existing rate-validation test file to copy mock harness; if none exists, mirror the test harness used by `apps/web/app/home/[account]/invoices/_lib/server/__tests__/invoice-edit-actions.test.ts` lines 50-200)
  </read_first>
  <behavior>
    - Test "validateInvoice does not write to invoice_line_items" — runs `validateInvoice` against a mock client whose `from('invoice_line_items')` builder records every call. After the run, assert ZERO calls with method names `insert`, `update`, or `delete` were made against the `invoice_line_items` table. Only `select` is permitted.
    - Test "validateInvoice still persists line_item_validations and invoice_validation_results" — confirms the read-only refactor did not accidentally break the legitimate validation-writes path. Assert at least one insert was performed against `line_item_validations` (or the equivalent saveLineItemValidations call).
    - Test "user-authored line item description survives a validation pass" — seeds the mock with an existing `invoice_line_items` row whose description is `'USER-EDITED DESC'`; runs validation; re-queries; asserts the description is unchanged. (This test exercises the END-TO-END contract that the original bug violated.)
  </behavior>
  <files>packages/features/team-accounts/src/server/services/__tests__/rate-validation.service.read-only.test.ts</files>
  <action>
1. Create the file `packages/features/team-accounts/src/server/services/__tests__/rate-validation.service.read-only.test.ts` (mkdir the `__tests__` directory if it does not exist).
2. Write a Vitest suite that:
   - Imports `createRateValidationService` from `../rate-validation.service` (or constructs the class directly).
   - Builds a mock `SupabaseClient` whose `from(tableName)` returns a builder object tracking the table name + method name in a shared `calls` array. Mock pattern (copy and adapt from `apps/web/app/home/[account]/invoices/_lib/server/__tests__/invoice-edit-actions.test.ts` lines 100-280):
     ```typescript
     const calls: Array<{ table: string; method: string }> = [];
     const builder = (table: string) => ({
       select: vi.fn().mockReturnValue({
         eq: vi.fn().mockReturnValue({
           single: vi.fn().mockResolvedValue({ data: stubFor(table), error: null }),
           maybeSingle: vi.fn().mockResolvedValue({ data: stubFor(table), error: null }),
         }),
         in: vi.fn().mockResolvedValue({ data: [], error: null }),
       }),
       insert: vi.fn().mockImplementation((rows) => {
         calls.push({ table, method: 'insert' });
         return { select: () => ({ single: () => Promise.resolve({ data: { id: 'fake' }, error: null }) }) };
       }),
       update: vi.fn().mockImplementation(() => {
         calls.push({ table, method: 'update' });
         return { eq: () => Promise.resolve({ error: null }) };
       }),
       delete: vi.fn().mockImplementation(() => {
         calls.push({ table, method: 'delete' });
         return { eq: () => Promise.resolve({ error: null }) };
       }),
     });
     const client = { from: (t: string) => builder(t), rpc: vi.fn().mockResolvedValue({ data: null, error: null }) };
     ```
   - Where `stubFor(table)` returns realistic minimal data: e.g. `'invoices'` → `{ id: 'inv-1', account_id: 'acc-1', extracted_data: { line_items: [{ description: 'USER-EDITED DESC', charge_code: '2001', quantity: 1, rate: 100, amount: 100 }] }, vendor_account_id: null, status: 'received' }`; `'invoice_line_items'` → `[{ id: 'li-1', line_number: 0, description: 'USER-EDITED DESC' }]`; `'rate_cards'` → `[]` (forces validation to skip the matching path).
3. Test 1 — `validateInvoice does NOT write to invoice_line_items`:
   ```typescript
   await service.validateInvoice('inv-1', 'acc-1');
   const writes = calls.filter(
     (c) => c.table === 'invoice_line_items' && (c.method === 'insert' || c.method === 'update' || c.method === 'delete'),
   );
   expect(writes).toHaveLength(0);
   ```
4. Test 2 — `validateInvoice still persists validation verdicts`:
   - After the run, assert `calls.some((c) => c.table === 'line_item_validations' && c.method === 'insert')` OR `calls.some((c) => c.table === 'invoice_validation_results' && c.method === 'insert')` is `true`.
5. Test 3 — `user-authored description survives validation`:
   - Track the value passed to any `update` or `insert` against `invoice_line_items` (currently impossible since Task 1 removed those calls, but the test makes the contract explicit). Assert that NO writer would have rewritten the `description` field — verified by Test 1's zero-write count. Add a comment: `// This test would fail in the pre-Plan-50-15 world: createOrUpdateInvoiceLineItem(line 1006-1059 of the service) rewrote description on every validation pass.`
6. Run `pnpm --filter @kit/team-accounts test rate-validation.service.read-only` (or the team-accounts test runner — adjust filter to match the package's test script).
  </action>
  <verify>
    <automated>cd /Users/sanjeevkumar/apps/node-apps/trizel-ai && pnpm --filter @kit/team-accounts test --run packages/features/team-accounts/src/server/services/__tests__/rate-validation.service.read-only.test.ts</automated>
  </verify>
  <done>
    - File `packages/features/team-accounts/src/server/services/__tests__/rate-validation.service.read-only.test.ts` exists with at least 3 `it(...)` cases as described above.
    - Test "validateInvoice does NOT write to invoice_line_items" passes (zero writes captured).
    - The new test file FAILS if Task 1 is reverted (the deleted INSERT/UPDATE calls would re-appear in `calls`) — verified by mental review of the assertion.
    - The package's test runner exits 0 with the new file included.
  </done>
</task>

<task type="auto">
  <name>Task 5: Final gate — full test suite + typecheck + lint</name>
  <read_first>
    - apps/web/app/home/[account]/invoices/_lib/server/invoice-edit-actions.ts (the file modified by Task 2 — verify imports compile and call sites are intact)
    - packages/features/team-accounts/src/server/services/rate-validation.service.ts (the file modified by Task 1 — verify no broken downstream references)
  </read_first>
  <files>(no file changes — verification only)</files>
  <action>
1. From repo root run `pnpm typecheck`. Resolve any drift caused by the resolver type change in Task 1 (most likely candidate: `line_item_id` nullability propagating into `saveLineItemValidations` or `createdLineItems`).
2. Run `pnpm --filter web test --run apps/web/app/home/\[account\]/invoices/_lib/server/__tests__/` and confirm the full invoice-edit suite passes — both the reverted tests from Task 3 AND the untouched tests (~21 in actions.test.ts, integration tests in invoice-edit-integration.test.ts).
3. Run `pnpm --filter @kit/team-accounts test --run` and confirm rate-validation tests still pass (including the new read-only test from Task 4 and any pre-existing rate-validation tests — do not break them).
4. Run `pnpm lint` from repo root and resolve any new warnings introduced by the refactor (unused import of `logger` inside the deleted method, etc).
5. If any test fails that is not addressed in tasks 1-4, STOP and report — do not patch by re-introducing writes or no-oping rerunValidationSafe again.
  </action>
  <verify>
    <automated>cd /Users/sanjeevkumar/apps/node-apps/trizel-ai && pnpm typecheck && pnpm --filter web test --run apps/web/app/home/\[account\]/invoices/_lib/server/__tests__/ && pnpm --filter @kit/team-accounts test --run && pnpm lint</automated>
  </verify>
  <done>
    - `pnpm typecheck` exits 0.
    - `pnpm --filter web test --run apps/web/app/home/[account]/invoices/_lib/server/__tests__/` exits 0 with all reverted tests green.
    - `pnpm --filter @kit/team-accounts test --run` exits 0 with the new read-only test green.
    - `pnpm lint` exits 0.
    - No `// Plan 50-15` markers remain anywhere under `apps/web/app/home/[account]/invoices/_lib/server/__tests__/`.
  </done>
</task>

</tasks>

<verification>
After all 5 tasks land:

1. `grep -nE "from\('invoice_line_items'\)\.(insert|update|delete)" packages/features/team-accounts/src/server/services/rate-validation.service.ts` → ZERO matches.
2. `grep -n "Intentionally empty" apps/web/app/home/\[account\]/invoices/_lib/server/invoice-edit-actions.ts` → ZERO matches.
3. `grep -rn "Plan 50-15" apps/web/app/home/\[account\]/invoices/_lib/server/__tests__/` → ZERO matches.
4. `pnpm --filter web test --run apps/web/app/home/\[account\]/invoices/_lib/server/__tests__/invoice-edit-actions.test.ts` → all 21+ tests pass, including the 2 reverted ones.
5. `pnpm --filter web test --run apps/web/app/home/\[account\]/invoices/_lib/server/__tests__/invoice-edit-integration.test.ts` → all reverted tests pass.
6. `pnpm --filter @kit/team-accounts test --run packages/features/team-accounts/src/server/services/__tests__/rate-validation.service.read-only.test.ts` → all 3 new tests pass.
7. `pnpm typecheck && pnpm lint` from repo root → both exit 0.
8. Manual smoke (optional but recommended pre-PR): on a local dev server, edit a header field on an invoice in `received` status; observe that validation re-runs (via server logs `Starting invoice validation...`) and that the user-edited line items remain unchanged in the relational table afterwards.
</verification>

<success_criteria>
- The rate-validation service is provably read-only on `invoice_line_items`, locked in by a regression test.
- `rerunValidationSafe` is fully restored; all 7 phase-50 section actions (header + 6 JSONB sections) re-trigger validation synchronously per D-03.
- `updateInvoiceLineItemsAction` continues to NOT call `rerunValidationSafe` — this is a deliberate scoping decision, not a workaround; the inline comment makes this explicit.
- All 4 inverted tests are reverted to their original positive assertions; `// Plan 50-15` markers are gone.
- Full `pnpm typecheck && pnpm lint && pnpm test` is green.
- The Phase 50 wave-1 quick-patch debt for the validation race is fully paid down.
</success_criteria>

<output>
After completion, create `.planning/phases/50-editable-invoice-detail-fields/50-15-SUMMARY.md` per the standard summary template, including:
- The exact diff lines removed from `createOrUpdateInvoiceLineItem` (or the entire method body if the resolver replaced it inline).
- The restored `rerunValidationSafe` body.
- The 4 reverted test assertions (before/after snippets).
- The new regression test file path + the 3 `it(...)` case names.
- Confirmation that `grep -rn "Plan 50-15" apps/web/app/home/[account]/invoices/_lib/server/__tests__/` returns zero matches.
</output>
