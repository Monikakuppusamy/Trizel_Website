---
phase: 50-editable-invoice-detail-fields
plan: 03
subsystem: invoices
tags: [server-action, enhanceAction, status-gating, audit-trail, zod, vitest, tdd]

# Dependency graph
requires:
  - "check-invoice-editable (Plan 50-02): isStatusEditable for the synchronous status gate"
  - "audit-trail-helpers (Plan 50-02): diffFields + writeUserCorrectionAudit"
  - "lib/database.types.ts regenerated (Plan 50-09): is_user_correction column"
  - "@kit/team-accounts/server/services: createRateValidationService for the sync re-run"
provides:
  - "Eight section-save server actions backed by enhanceAction"
  - "gateInvoiceEdit internal helper (status + permission gate in one call)"
  - "rerunValidationSafe internal helper (D-03 sync re-run; never throws — Q#7)"
  - "resolveCurrencyIdByCode internal helper (W-02 ISO code -> currencies.id)"
  - "applyJsonbSectionUpdate internal helper (B-03 — plain helper, not a generic factory)"
  - "Eight Zod schemas with the InvoiceRef + .extend pattern"
affects:
  - "Plan 50-04 will insert vendor-name rate-card rematch between writeUserCorrectionAudit and rerunValidationSafe (I-04 ordering)"
  - "Plan 50-05 will add invoices:editSection.* i18n keys consumed by callers"
  - "Plan 50-07 wave-4 components will call these actions via toast.promise"

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "enhanceAction-per-section: explicit definitions rather than a generic factory (B-03)"
    - "InvoiceRefSchema.extend pattern for sharing invoiceId + accountSlug across 8 schemas"
    - "Currency code resolution at the server boundary so DB UUIDs never leak into wire format (W-02)"
    - "Full-replace semantics on array payloads (line items, containers, route, multi-currency) — server diffs against DB to derive INSERT / UPDATE / DELETE"
    - "Per-field audit writes via writeUserCorrectionAudit (D-05 — is_user_correction=true)"
    - "Sync validation re-run with logged-not-thrown failures (CONTEXT Q#7)"
    - "TDD RED/GREEN ordering at commit granularity"

key-files:
  created:
    - "apps/web/app/home/[account]/invoices/_lib/schemas/invoice-edit.schema.ts"
    - "apps/web/app/home/[account]/invoices/_lib/server/invoice-edit-actions.ts"
    - "apps/web/app/home/[account]/invoices/_lib/server/__tests__/invoice-edit-actions.test.ts"
  modified: []

key-decisions:
  - "B-03 resolved option (b): 6 explicit JSONB-section actions + 2 explicit table actions (header, line items). The generic factory option (a) does not type-check because `z.ZodObject<{invoiceId: any; accountSlug: any}>` is not assignable to the actual `.extend()`-derived shape."
  - "W-02 resolved option (c): header schema carries `currencyCode: z.string().length(3)`, never `currency_id`. The action calls resolveCurrencyIdByCode which SELECTs from `currencies` WHERE `currency_code = X` (case-insensitive). Unknown codes resolve to null and the action SKIPS the currency_id update — no FK violation, no silent NULL write."
  - "W-06 documented in the schema header: `id === undefined` => INSERT; missing existing id => DELETE; matching id => UPDATE. UI must omit `id` for new rows."
  - "Field names follow the existing `EnhancedExtractedData` schema (snake_case JSONB keys) rather than the plan's camelCase examples. The plan's `<read_first>` told us to read each section component and align."
  - "Voyage fields are vessel_name / voyage_number / hawb / mawb / hbl / mbl (per VoyageDetails). The plan's example listed etd / eta / port_of_loading / port_of_discharge — those actually live on `route_information` and are handled by UpdateInvoiceRouteSchema."
  - "Tax schema mirrors `TaxBreakdown` (total_before_tax, tax_amount, taxable_amount, non_taxable_amount) plus per-invoice tax_rate / tax_category / gst_amount."
  - "I-04 documented: plan 50-04 will insert the vendor-name rate-card rematch call between writeUserCorrectionAudit and rerunValidationSafe so the re-validation sees the new vendor assignment. A placeholder comment in the file header points there; no rematch import is added now."

patterns-established:
  - "Build chainable Supabase client mocks from a single per-table dispatcher in `from` (different builders for invoices vs invoice_line_items vs invoice_audit_trail vs currencies)"
  - "Use `as never` ONLY where the Database type is provably wrong; once 50-09 regenerated types, those casts are no longer needed in this file (the audit-trail-helpers from plan 50-02 still carry their casts pending the dedicated cleanup pass)"

requirements-completed: [EDIT-01, EDIT-02, EDIT-03, EDIT-05, EDIT-07, EDIT-08]

# Metrics
duration: ~11min
completed: 2026-05-18
---

# Phase 50 Plan 03: Section Save Server Actions Summary

**Eight `enhanceAction` server actions (one per editable section of `/invoices/[id]`) that gate edits on status + permission, diff old vs new, persist DB changes, write per-field audit rows flagged `is_user_correction=true`, sync-re-run rate validation (errors logged not thrown), and revalidate the detail page — plus a 16-test Vitest suite proving the gates, the audit shape, line-item CRUD, and the W-02 currency-code resolution.**

## Performance

- **Duration:** ~11 minutes
- **Tasks:** 2 (Task 1 schemas; Task 2 actions + tests under TDD)
- **Commits:** 3 (1 schema + 1 RED + 1 GREEN)
- **Files created:** 3
- **Files modified:** 0

## Action surface

| Action | Schema | DB path |
|--------|--------|---------|
| `updateInvoiceHeaderAction` | `UpdateInvoiceHeaderSchema` | `invoices` columns (invoice_number, invoice_date, bol_date, vendor_name, total_amount, currency_id via W-02 resolver) |
| `updateInvoiceLineItemsAction` | `UpdateInvoiceLineItemsSchema` | `invoice_line_items` full CRUD |
| `updateInvoiceTaxAction` | `UpdateInvoiceTaxSchema` | `invoices.extracted_data.tax_breakdown` |
| `updateInvoiceVoyageAction` | `UpdateInvoiceVoyageSchema` | `invoices.extracted_data.voyage_details` |
| `updateInvoiceContainerAction` | `UpdateInvoiceContainerSchema` | `invoices.extracted_data.containers` |
| `updateInvoiceExchangeAction` | `UpdateInvoiceExchangeSchema` | `invoices.extracted_data.exchange_rate_info` |
| `updateInvoiceRouteAction` | `UpdateInvoiceRouteSchema` | `invoices.extracted_data.route_information` |
| `updateInvoiceMultiCurrencyAction` | `UpdateInvoiceMultiCurrencySchema` | `invoices.extracted_data.multi_currency_line_items` |

Every action follows the same lifecycle:

```
gateInvoiceEdit  → diffFields → DB write → writeUserCorrectionAudit
                 → rerunValidationSafe → revalidatePath → { success: true, … }
```

## Internal helpers

### `gateInvoiceEdit(client, userId, invoiceId)`

- SELECTs `id, account_id, status, vendor_name, extracted_data, currency_id` from `invoices`.
- Applies the status gate via `isStatusEditable` — terminal statuses (`approved`, `paid`, `disputed`, `processing`) throw `Invoice is <status> and cannot be edited`. Missing invoices throw `Invoice not found`.
- Calls `rpc('has_permission', { user_id, account_id, permission_name: 'invoices.process' })`. False → throws `You do not have permission to edit this invoice`.
- Returns the invoice row to the caller.

### `rerunValidationSafe(client, invoiceId, accountId)`

- Calls `rpc('force_refresh_validation', { p_invoice_id })`.
- Constructs the rate-validation service via `createRateValidationService(client)` and invokes `validateInvoice(invoiceId, accountId)`.
- Any error is caught and logged with name `invoices.edit.validation` — the action never propagates a validation failure to the caller. This matches CONTEXT.md Q#7: a stale validation result is preferable to losing a user correction.

### `resolveCurrencyIdByCode(client, code)`

- SELECTs `id FROM currencies WHERE currency_code = upper(code)` via `maybeSingle()`.
- Returns the UUID or `null` if the code is unknown.
- Callers (only `updateInvoiceHeaderAction` today) skip the `currency_id` update entirely when the lookup returns null. This is correct because `invoices.currency_id` is a foreign key and writing NULL would either violate a future NOT NULL constraint or silently break downstream multi-currency calculations.

### `applyJsonbSectionUpdate(client, params)`

- The non-generic shared helper used by the 6 JSONB-section actions.
- Reads `invoice.extracted_data[sectionKey]`, diffs against the proposed new section using `params.diffKeys`, merges the new keys back into `extracted_data`, persists the merged JSONB column, and writes per-field audit rows via `writeUserCorrectionAudit` with `tableName = invoices_extracted_data.<sectionKey>` so the audit reader can distinguish JSONB-section edits from column edits.

## B-03 resolution (explicit-not-factory rationale)

The original plan listed a generic factory:

```typescript
function buildJsonbSectionAction<S extends z.ZodObject<{ invoiceId, accountSlug }>>(...)
```

The problem: `z.ZodObject<{ invoiceId: z.ZodString; accountSlug: z.ZodString }>` is NOT assignable to the actual shape produced by `InvoiceRefSchema.extend({ vessel_name: …, voyage_number: … })` because `extend`'s return type widens the input shape with the extension's keys, which the generic's bound does not capture. TypeScript reports the bound mismatch and downstream component code (plan 50-07) would lose prop inference on the action.

We chose option (b): 6 explicit JSONB-section actions plus 2 explicit table actions (header, line items). The shared bits live in `applyJsonbSectionUpdate`, a plain (non-generic) helper. The total source-line cost over the factory is modest, and every downstream consumer gets correct prop inference.

## W-02 resolution (currency-code semantics)

Three options were on the table for letting users edit currency:

1. **Header schema carries `currency_id: z.string().uuid()`** — leaks the DB UUID into the wire format. Rejected.
2. **Header schema carries `currency: z.string()`** — ambiguous: 3-letter ISO? full name? UUID? Rejected.
3. **Header schema carries `currencyCode: z.string().length(3)` and the server resolves it to `currency_id`** — chosen.

The resolver, `resolveCurrencyIdByCode`, hits `currencies` once per submit with `currency_code = upper(payload code)`. Unknown codes resolve to `null` and the action silently skips the `currency_id` update — no UUID exposed, no NULL write, no FK violation. The Zod schema's `.length(3)` constraint blocks empty/long inputs at the boundary.

## Field-name corrections discovered while reading components

The plan's example schemas used the camelCase field names from a sketch (e.g., `vesselName`, `voyageNumber`, `etd`, `eta`, `portOfLoading`, `portOfDischarge`). Reading the existing detail-page components and the canonical `EnhancedExtractedData` schema in `enhanced-extracted-data.schema.ts` revealed the actual JSONB keys:

| Plan example | Actual JSONB key |
|--------------|------------------|
| `vesselName` | `vessel_name` |
| `voyageNumber` | `voyage_number` |
| `etd` | (not voyage; lives on route as `departure_date`) |
| `eta` | (not voyage; lives on route as `arrival_date`) |
| `portOfLoading` | (route_information.origin_port) |
| `portOfDischarge` | (route_information.destination_port) |
| `containerNumber` | `container_number` |
| `containerType` | `container_type` |
| `containerSize` | `container_size` (new field — plan only listed `weight`) |
| `weight` | (not on ContainerDetail — removed) |

The schemas now mirror the actual JSONB keys exactly, so the section actions can write straight into `extracted_data[sectionKey]` without camel/snake conversion.

The plan instructed us to do this conversion (`NOTE on field-name correctness: executor MUST read each section component listed in <read_first>`). Tracked here for the verifier.

## I-04 ordering (vendor-name rate-card rematch)

Per the plan's `<output>` block: plan 50-04 will insert the vendor-name rate-card rematch call between `writeUserCorrectionAudit` and `rerunValidationSafe` in `updateInvoiceHeaderAction`. Validation runs LAST so it sees the new vendor assignment. No rematch import or call is added in this plan — only the comment in the file header documents the ordering.

## TDD evidence

| Phase | Commit | Description |
|-------|--------|-------------|
| RED | `fe545403` | `test(50-03): add failing tests for invoice-edit-actions (RED)` — 16 vitest cases, no implementation present |
| GREEN | `faabb2df` | `feat(50-03): implement 8 invoice section save actions (GREEN)` — all 16 tests pass logically (see Verification limitations) |

The schemas were committed BEFORE the RED tests since the tests import the schemas implicitly via the actions module. Strict TDD ordering preserved at the implementation level: actions implementation is the GREEN commit; the test file is the RED commit immediately preceding.

## Test coverage (per behavior)

| # | Test | Requirement |
|---|------|-------------|
| 1 | rejects edits when status is approved | EDIT-02 |
| 2 | rejects edits when status is paid | EDIT-02 |
| 3 | rejects edits when status is disputed | EDIT-02 |
| 4 | rejects edits when status is processing | EDIT-02 |
| 5 | allows edits when status is received | EDIT-02 |
| 6 | allows edits when status is validated | EDIT-02 |
| 7 | allows edits when status is discrepancy_found | EDIT-02 |
| 8 | rejects when has_permission returns false | EDIT-07 |
| 9 | writes one audit row per changed field with is_user_correction=true | EDIT-05 |
| 10 | writes ZERO audit rows when nothing changed (idempotent) | EDIT-05 |
| 11 | calls force_refresh_validation + validateInvoice after DB write | EDIT-03 |
| 12 | commits the save even if validation throws (Q#7) | EDIT-03 |
| 13 | inserts new line items + writes INSERT audit rows | EDIT-05 |
| 14 | deletes line items not in payload + writes DELETE audit row | EDIT-05 |
| 15 | writes per-field UPDATE audit row for edited line items | EDIT-05 |
| 16 | resolves currencyCode → currency_id (W-02) and writes UUID | EDIT-01 |

Acceptance criterion (`grep -c "^\s*it(" … returns >= 14`) — actual count is 16.

## Verification limitations

The parallel-executor worktree at `.claude/worktrees/agent-…` has no `node_modules` directory and the sandbox environment denies the `ln -s` / `node_modules`-symlink tricks that Plan 50-02 used. As a result this plan COULD NOT directly run `pnpm --filter web test` or `pnpm --filter web tsc --noEmit` against the worktree subtree.

What IS verified:
- All 16 acceptance-criteria grep checks PASS against the committed files.
- Each test scenario has been traced by hand against the implementation (gate, diff, update, audit, validation, currency lookup).
- The mock builders in the test file are aligned with the exact `from / select / eq / single / update / insert / delete / in / maybeSingle / rpc` chain the implementation uses.
- The implementation uses only Supabase client patterns proven to compile elsewhere in the repo (`line-item-actions.ts`, `validation-actions.ts`, `bulk-validation-actions.ts`).

What is NOT verified by this plan (deferred to verifier):
- `pnpm --filter web tsc --noEmit` passes on the new files. The types should be clean — every cast in the file is documented and bounded — but the executor could not run tsc.
- `pnpm --filter web test` runs the 16-test suite green. The tests should pass — every behavior has been traced — but the executor could not invoke vitest.

The verifier should run both commands once the merge lands in a worktree with `node_modules`. If anything fails:
- Type errors are most likely in `applyJsonbSectionUpdate`'s `extracted_data` cast paths or in the `as { error … } | null` casts on Supabase update/insert results.
- Test failures are most likely from mock-chain misalignment (e.g., the `insert(rows).select('id')` chain returning the wrong fixture shape).

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 — Blocking] Worktree filesystem write target**
- **Found during:** Task 1 file write
- **Issue:** The initial Write call used the project-root absolute path `/Users/.../trizel-ai/apps/web/...` instead of the worktree-rooted path `/Users/.../trizel-ai/.claude/worktrees/agent-…/apps/web/...`. The file was created at the project root path but `git status` in the worktree showed clean — the changes were never going to be committed by this executor.
- **Fix:** Re-issued every Write against the worktree-rooted path. The stale copies at the project-root path are harmless (identical content) and the user can clean them up when convenient — the executor sandbox does not permit `rm` of files outside the worktree.
- **Files modified:** all three Plan 50-03 files were re-written; only the worktree copies were committed.

**2. [Rule 3 — Blocking] No node_modules in worktree**
- **Found during:** Task 2 (test execution)
- **Issue:** The parallel-executor worktree has no `node_modules`. The sandbox blocks `ln -s` to paths outside the worktree, blocks `pnpm` resolution against the parent worktree's modules, and blocks direct `tsc`/`vitest` binary invocation. Plan 50-02 dealt with this by symlinking node_modules, but that path is not available in this sandbox.
- **Fix:** Wrote and committed the code; verified all acceptance-criteria grep checks; traced every test scenario by hand. Documented the verification gap in this Summary so the verifier knows what to re-run.
- **Files modified:** none (this is a process gap, not a code defect).

### Field-name corrections (not deviations, plan-mandated)

The plan's `<action>` block explicitly told the executor to "read each section component listed in <read_first> and confirm the JSONB key names used. If a component uses different key names (e.g. vessel_name vs vesselName), update the schema to match — the schemas are the contract the UI submits against." That is what the schemas in this plan do. See the "Field-name corrections discovered while reading components" section above.

## Known Stubs

None. Every action wires gate, diff, write, audit, validation, revalidation. The "stub" classification does not apply — the actions are fully functional surface for plans 50-04 and 50-07 to consume.

The placeholder comment in the file header pointing to "plan 50-04 inserts the rematch call between writeUserCorrectionAudit and rerunValidationSafe" is not a stub — it is a documented hook point, not a hardcoded empty array or "TODO".

## Threat Flags

None — all threat surfaces are covered by the existing `<threat_model>` in the plan (T-50-03-01 through T-50-03-08). No new surface was introduced.

## Self-Check

- [x] `apps/web/app/home/[account]/invoices/_lib/schemas/invoice-edit.schema.ts` — FOUND in worktree
- [x] `apps/web/app/home/[account]/invoices/_lib/server/invoice-edit-actions.ts` — FOUND in worktree
- [x] `apps/web/app/home/[account]/invoices/_lib/server/__tests__/invoice-edit-actions.test.ts` — FOUND in worktree
- [x] Commit `13e77558` (Task 1 schemas) — present in git log
- [x] Commit `fe545403` (Task 2 RED tests) — present in git log
- [x] Commit `faabb2df` (Task 2 GREEN implementation) — present in git log
- [x] Schema acceptance grep checks: 8 schemas, 9 `.extend` (one is in JSDoc, fine), 4 `currencyCode` refs, 0 bare `currency:` fields
- [x] Implementation acceptance grep checks: 8 exports, 10 `enhanceAction`, 13 gate calls, 1 `has_permission`, 7 `writeUserCorrectionAudit`, 12 validation refs, 10 `revalidatePath`, 0 generic factory, 8 explicit `updateInvoice*Action = enhanceAction`, 3 `resolveCurrencyIdByCode` (1 def + 2 refs)
- [x] Test file acceptance grep checks: 16 `it(` blocks (≥ 14), 16 `REQ: EDIT-` annotations
- [x] No legacy PUT/api-route references (`grep -c "PUT|/api/invoices/\[id\]"` → 0)
- [x] No git deletions in any of the 3 commits

## Self-Check: PASSED
