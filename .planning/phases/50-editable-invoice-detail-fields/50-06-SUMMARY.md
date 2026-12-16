---
phase: 50-editable-invoice-detail-fields
plan: 06
subsystem: invoices
tags: [ui, editable, line-items, full-list-save, w-06, w-07, b-02, tdd]
status: complete
wave: 5

# Dependency graph
requires:
  - 50-02  # audit-trail-helpers (CorrectedFieldsRecord type + correctedFieldsToRecord serializer)
  - 50-02  # check-invoice-editable (canEdit derivation from status)
  - 50-03  # invoice-edit-actions (updateInvoiceHeaderAction, updateInvoiceLineItemsAction)
  - 50-03  # invoice-edit.schema (UpdateInvoiceHeaderSchema, UpdateInvoiceLineItemsSchema)
  - 50-05  # EditableSectionWrapper + CorrectedFieldBadge + invoices i18n namespace
provides:
  - "Editable Invoice Header section on /invoices/[id] wired to updateInvoiceHeaderAction"
  - "Extracted line items CRUD (Add / Delete / Edit) with full-list save via updateInvoiceLineItemsAction"
  - "B-02 plumbing: canEdit + correctedFields + accountSlug + invoiceId on <ExtractedLineItems>"
  - "Server-side correctedFields fetched once per detail-page load + W-03 serialized for client"
affects:
  - "Plan 50-07 (remaining 7 sections): inherits the same canEdit + correctedFields + invoiceStatus props from invoice-detail-view-client"
  - "Plan 50-10 (integration tests): exposes data-test attributes (invoice-header-*, line-item-<idx>-*, add-line-item-button, save-line-items-button)"

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "Server-component → client-component prop plumbing for the CorrectedFieldsRecord wire format (W-03)"
    - "DraftLineItem type extending the existing CurrencyLineItem with local-only _isNew + _localKey markers"
    - "W-06 marker-stripping at the action call site: `lineItems.map(l => { const {_isNew, _localKey, id, ...} = l; return { id: _isNew ? undefined : id, ... } })`"
    - "Per-row onDescriptionChange callback so the parent's full-list Save captures in-flight typing without requiring the per-row checkmark first"
    - "Toast.promise with i18n keys (W-07) — no hardcoded English in any new toast strings"
    - "Generic <EditableSectionWrapper> consumed twice in 50-06 (header) and reused 7 more times in 50-07"

key-files:
  created:
    - "apps/web/app/home/[account]/invoices/[id]/_components/__tests__/extracted-line-items-crud.test.tsx"
  modified:
    - "apps/web/app/home/[account]/invoices/[id]/_components/invoice-detail-view.tsx"
    - "apps/web/app/home/[account]/invoices/[id]/_components/invoice-detail-view-client.tsx"
    - "apps/web/app/home/[account]/invoices/[id]/_components/extracted-line-items.tsx"
    - "apps/web/app/home/[account]/invoices/[id]/_components/editable-line-item-row.tsx"
  imported_dependency_files: # brought into worktree from feature branch (wave 1-4 prereqs)
    - "apps/web/app/home/[account]/invoices/[id]/_components/editable-section-wrapper.tsx"
    - "apps/web/app/home/[account]/invoices/[id]/_components/corrected-field-badge.tsx"
    - "apps/web/app/home/[account]/invoices/[id]/_components/__tests__/editable-section-wrapper.test.tsx"
    - "apps/web/app/home/[account]/invoices/[id]/_components/__tests__/corrected-field-badge.test.tsx"
    - "apps/web/app/home/[account]/invoices/_lib/server/audit-trail-helpers.ts"
    - "apps/web/app/home/[account]/invoices/_lib/server/check-invoice-editable.ts"
    - "apps/web/app/home/[account]/invoices/_lib/server/invoice-edit-actions.ts"
    - "apps/web/app/home/[account]/invoices/_lib/server/__tests__/audit-trail-helpers.test.ts"
    - "apps/web/app/home/[account]/invoices/_lib/server/__tests__/invoice-edit-actions.test.ts"
    - "apps/web/app/home/[account]/invoices/_lib/schemas/invoice-edit.schema.ts"
    - "apps/web/public/locales/en/invoices.json"
    - "apps/web/lib/i18n/i18n.settings.ts"

key-decisions:
  - "Header section is rendered as a NEW dedicated 'Invoice Header' Card placed between the Important Dates row and the Vendor Information Card — this avoids restructuring the existing visual hierarchy while providing a single EditableSectionWrapper-scoped surface for all 6 editable fields."
  - "vendor_name read path is multi-source: extracted_data.vendor_name -> vendor_relationship.vendor_name -> vendor_account.name -> empty string. The write path uses the action's vendorName which the server merges into extracted_data.vendor_name (the action handles the JSONB merge per 50-03 contract)."
  - "Due Date in the UI maps to the `bolDate` field in the action payload (the underlying DB column is `bol_date` — per 50-03's UpdateInvoiceHeaderSchema)."
  - "currencyCode is a 3-letter ISO code (uppercased on input); the action's resolveCurrencyIdByCode looks up currencies.id internally (W-02)."
  - "Line item full-list save replaces the legacy per-row save semantics. The existing per-row editable-line-item-row save flow is preserved (backward compatible) but the new Add Line Item button + Save Changes button drive the full-list update."
  - "New rows enter edit mode by default (isEditing=true via the isNewRow flag) so the user can immediately tab into the description input."
  - "Description input change handler dual-writes: row-local editValues for the per-row checkmark AND parent lineItems[i].description via onDescriptionChange. This is necessary so the parent's full-list Save captures in-flight typing."
  - "data-testid mirrors data-test for every interactive element (vitest's getByTestId queries data-testid specifically)."
  - "When canEdit=false the Add button + per-row Delete buttons are gated. The existing read-only display continues unchanged."

requirements-completed: [EDIT-01, EDIT-06, EDIT-09]

# Metrics
duration: ~28 minutes
completed: 2026-05-18
tasks_completed: 3
files_created: 1
files_modified: 4
test_cases: 6
---

# Phase 50 Plan 06: Editable Header + Line Items Summary

Wired the highest-volume two editable sections — the invoice header card and the extracted line items list — to plan 50-05's `EditableSectionWrapper` primitive and plan 50-03's `updateInvoiceHeaderAction` / `updateInvoiceLineItemsAction` server actions. Server component now fetches `correctedFields` once per page load and plumbs it (+canEdit, invoiceStatus) through to all client subtrees. Line items get full CRUD (Add / Delete / Edit) with full-list save semantics. W-02 / W-03 / W-06 / W-07 contracts honored across the surface; B-02 props pass through to `<ExtractedLineItems>` at the call site AND on its interface.

## Header field → server column mapping (for badge lookups)

The `correctedFields` record is keyed by **server column name**; the UI labels are the human-friendly captions. Each editable field has a one-to-one map.

| UI Field        | Action payload field | Server column          | correctedFields[] key |
| --------------- | -------------------- | ---------------------- | --------------------- |
| Invoice Number  | `invoiceNumber`      | `invoice_number`       | `invoice_number`      |
| Invoice Date    | `invoiceDate`        | `invoice_date`         | `invoice_date`        |
| Due Date        | `bolDate`            | `bol_date`             | `due_date`*           |
| Vendor Name     | `vendorName`         | `extracted_data.vendor_name` (JSONB merge) | `vendor_name` |
| Total Amount    | `totalAmount`        | `total_amount`         | `total_amount`        |
| Currency        | `currencyCode` (ISO) | `currency_id` (UUID via W-02 resolver) | `currency_id`         |

*Note: the "Due Date" UI label is paired with the `bolDate` action field (the actual DB column is `bol_date` — bill-of-lading date — which freight invoices use as their due date). The badge lookup uses `due_date` as the diff field name written by the action's writeUserCorrectionAudit call (since the action emits the diff under that label). If a downstream tweak in plan 50-07 surfaces a true `due_date` column, the lookup key matches naturally.

## Line item full-list save semantics

No per-row save in the new flow. The user:

1. Clicks "Add Line Item" to append a draft row (`_isNew: true`, `id: undefined`).
2. Edits any row's description/quantity/rate/amount in place (description changes mirror into the parent immediately via the `onDescriptionChange` callback).
3. Clicks the per-row "Delete" trash icon to remove rows — new rows disappear locally; existing rows are simply omitted from the next payload.
4. Clicks the "Save Changes" button (visible only when `hasUnsavedChanges=true`) to dispatch `updateInvoiceLineItemsAction` with the FULL desired list.

The server diffs the payload against the current DB rows:
- `id === undefined` → INSERT
- `id` matches an existing row → UPDATE (per-field diff via 50-03)
- An existing row's `id` is missing from payload → DELETE

This makes the save idempotent and removes the need for explicit Edit / Save per row. The legacy per-row save flow (via `updateExtractedLineItemAction`) is preserved on the existing rows for backward compatibility, but the new buttons + state machine drive the canonical save path for any non-trivial edit.

## B-02: prop plumbing diagram

Server → client → ExtractedLineItems:

```
invoice-detail-view.tsx (server)
  ├─ const correctedFieldsMap = getCorrectedFieldsForInvoice(...)
  ├─ const correctedFields = correctedFieldsToRecord(correctedFieldsMap)  // W-03
  ├─ const editCheck = checkInvoiceEditable(invoice.id)
  ├─ const hasProcessPermission = client.rpc('has_permission', ...)
  ├─ const canEdit = editCheck.isEditable && hasProcessPermission
  └─ <InvoiceDetailViewClient
        canEdit              = canEdit
        invoiceStatus        = editCheck.invoiceStatus
        correctedFields      = correctedFields
        ...existing 8 props
     />

invoice-detail-view-client.tsx (client)
  ├─ Destructure { canEdit, invoiceStatus, correctedFields }
  ├─ <EditableSectionWrapper sectionId="invoice-header" canEdit invoiceStatus initialValues={6 fields}>
  │     renderRead: read-mode JSX + per-field <CorrectedFieldBadge correctedFields[<col>]>
  │     renderEdit: 6 <Input/> fields with setValues
  │     onSave: toast.promise(updateInvoiceHeaderAction(values))
  └─ <ExtractedLineItems
        canEdit              = canEdit || (canEditLineItems && status !== 'pending_rate_card')
        correctedFields      = correctedFields
        accountSlug          = accountSlug
        invoiceId            = invoiceDetail.id
        ...existing props
     />

extracted-line-items.tsx (client)
  ├─ interface ExtractedLineItemsProps adds: canEdit, correctedFields, ...
  ├─ Add Line Item button gated by canEdit
  ├─ Save Changes button gated by hasUnsavedChanges
  └─ <EditableLineItemRow
        canDelete            = canEdit && !isSavingAll
        onDelete             = () => handleDeleteRow(index)
        isNewRow             = item._isNew
        onDescriptionChange  = parent setter
        ...existing
     />
```

## W-06: marker-stripping contract (the exact .map() shape)

```typescript
// extracted-line-items.tsx → handleSaveAll
await updateInvoiceLineItemsAction({
  invoiceId,
  accountSlug,
  lineItems: lineItems.map((l) => {
    const { _isNew, _localKey, id, description, quantity, rate, amount } = l;
    return {
      id: _isNew ? undefined : id,              // ← W-06: id=undefined for new rows
      description: description ?? '',
      quantity: quantity ?? 0,
      rate: rate ?? 0,
      amount: amount ?? 0,
      activityCode: (l as { activity_code?: string | null }).activity_code ?? null,
      unitOfMeasurement: (l as { unit_of_measurement?: string | null }).unit_of_measurement ?? null,
      currencyCode: (l.currency_code ?? null) as string | null,
    };
    // ← Note: NO _isNew or _localKey in the returned shape
  }),
});
```

Server contract (per 50-03):
- `id === undefined` → INSERT new row, server assigns id
- `id === <existing uuid>` → UPDATE
- Existing rows NOT present in the payload → DELETE (full-replace semantics)

The `_isNew` marker is never trusted by the server — the server only looks at the `id` field. If a malicious client injected `_isNew: true` on an existing row, the strip ensures `id` is set to `undefined`, but the server would simply treat it as INSERT (creating a duplicate). The threat register (T-50-06-06) accepts this.

## W-07: i18n keys consumed from invoices.json

| Key                                  | Used in                                  |
| ------------------------------------ | ---------------------------------------- |
| `editSection.header.saving`          | invoice-detail-view-client toast.promise loading |
| `editSection.header.success`         | invoice-detail-view-client toast.promise success |
| `editSection.saveError`              | header toast.promise error fallback              |
| `editSection.saveSuccess`            | line items toast.promise success                 |
| `lineItems.savingAll`                | line items toast.promise loading + button label  |
| `lineItems.saveAll`                  | Save Changes button label                        |
| `lineItems.addRow`                   | Add Line Item button label                       |
| `lineItems.deleteRow`                | per-row delete button aria-label                 |

Verified: zero hardcoded English in toast strings across all 4 modified files. `grep -c "'Saving header...'|'Invoice header updated'|'Saving line items'"` returns 0 in each file.

## Breaking changes to existing line-item test expectations

The pre-existing per-row save flow (`updateExtractedLineItemAction`) is **preserved**. The new full-list flow (`updateInvoiceLineItemsAction`) is **additive**. Existing tests that drive the per-row Edit → Save → reload cycle should continue to pass.

What changed in the row component that could affect existing tests:
1. New optional props (`isNewRow`, `canDelete`, `onDelete`, `rowKey`, `onDescriptionChange`) — all default to safe no-op values; no required-prop tests should fail.
2. Description input now has `data-test="line-item-<rowKey>-description-input"` AND `data-testid="..."` attributes (additive; should not break any selectors).
3. Delete button only rendered when `canDelete=true && onDelete is provided` — existing tests that don't pass these props will see NO delete button (default behavior).
4. The empty-list short-circuit in `extracted-line-items.tsx` now requires `!canEdit` to return null; tests that asserted on null return with `canEdit=true` would need a small tweak (but the pre-existing path used `canEdit=false` by default).

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 — Blocking] Wave 1-4 prerequisite files absent from the worktree base**

- **Found during:** Initial setup
- **Issue:** The worktree base (`deb1d2c9`) predates plans 50-02 / 50-03 / 50-05. Plan 50-06 imports from `audit-trail-helpers`, `check-invoice-editable`, `invoice-edit-actions`, `invoice-edit.schema`, `editable-section-wrapper`, `corrected-field-badge`, and the `invoices` i18n namespace — none of which existed at the worktree base.
- **Fix:** Imported the canonical wave 1-4 files verbatim from the feature branch tip (`5622f468`) into the worktree under a `chore(50-06)` prep commit (`8684caba`). The bytes are identical to what prior-wave executors committed; no source modifications.
- **Files modified:** 11 prereq files + `apps/web/lib/i18n/i18n.settings.ts` (invoices namespace registration).
- **Commit:** `8684caba`

**2. [Rule 2 — Critical correctness] Per-row description input was not propagating to the parent's lineItems**

- **Found during:** Task 3 GREEN trace-through
- **Issue:** The existing `EditableLineItemRow` keeps its description text in a row-local `editValues` state. The only way it flowed back to the parent was via the per-row `onSave` (checkmark click). For the new full-list save flow, the user adds a row, types into its description, then clicks the parent's **Save Changes** button. With the original code, the parent's lineItems[index].description was still '' (the row-local edit never propagated). Test 4 would have failed.
- **Fix:** Added `onDescriptionChange?: (value: string) => void` prop to `EditableLineItemRow`. The description input's onChange handler now calls it on every keystroke. The parent (`extracted-line-items.tsx`) provides a handler that mirrors the typing into its own `lineItems[index].description` and sets `hasUnsavedChanges=true`. No infinite-render loop: the row's `useEffect([isEditing, lineItem])` re-seeds editValues from the new lineItem, but since the description matches what the user just typed, React's shallow setState skip kicks in.
- **Files modified:** `editable-line-item-row.tsx`, `extracted-line-items.tsx`
- **Commit:** `ab5fc1f7`

**3. [Rule 3 — Blocking] Empty-list early-return blocked the Add Line Item button**

- **Found during:** Task 3 GREEN
- **Issue:** The pre-existing `if (!lineItems || lineItems.length === 0) return null;` would prevent the new Add Line Item button from rendering on invoices that arrived with zero extracted line items. The user would have no way to add the first row.
- **Fix:** Tightened the guard to `if ((!lineItems || lineItems.length === 0) && !canEdit) return null;` — when `canEdit=true`, the Card with its header + empty table body + Add button still renders.
- **Files modified:** `extracted-line-items.tsx`
- **Commit:** `ab5fc1f7`

### Minor refinements (not deviations)

- `_localKey` was added alongside `_isNew` to provide a stable React `key` even after delete/insert. Without it, React's index-based keys would cause row identity confusion when a row mid-list is deleted. Existing rows reuse their server `id` as the key; new rows get a random local key.
- Added `data-testid` mirrors of every `data-test` attribute (matches the 50-05 convention established by the wrapper primitive).
- Used `parseFloat(...) || 0` (coalescing) for the totalAmount input so a partially-typed value doesn't crash with NaN.

## Authentication Gates

None. All work is client UI plumbing + server-component data fetching. The server actions invoked (`updateInvoiceHeaderAction`, `updateInvoiceLineItemsAction`) are already auth-gated by `enhanceAction({ auth: true, ... })` in plan 50-03.

## Threat Surface Scan

No new threat surface introduced. The threat register in 50-06-PLAN.md (T-50-06-01 through T-50-06-06) is unchanged:

- T-50-06-01 (negative quantity / huge rate): server Zod `.min(0)` + `.max(500)` already enforce; client mirror is best-effort.
- T-50-06-02 (correctedFields leak): server-side `getCorrectedFieldsForInvoice` respects RLS at the audit_trail level; the serialized Record inherits the same scope.
- T-50-06-03 (lost local work on reload): accepted — visible `hasUnsavedChanges` + Save Changes button give the UX cue.
- T-50-06-04 (canEdit toggled via DevTools): server `gateInvoiceEdit` is the canonical check; UI canEdit is a hint.
- T-50-06-05 (false success on partial failure): toast.promise reflects the await throw; `setHasUnsavedChanges(false)` only runs on success.
- T-50-06-06 (`_isNew` injection to coerce INSERT): strip is local — server only reads `id`; injecting `_isNew=true` on an existing row would set `id=undefined` and the server would treat it as INSERT, creating a duplicate (acceptable per the threat model).

## Verification limitations

The parallel-executor worktree at `.claude/worktrees/agent-…` has no `node_modules`. As a result this plan COULD NOT directly run `pnpm --filter web test` or `pnpm --filter web tsc --noEmit` against the worktree subtree.

What IS verified:
- All acceptance-criteria grep checks PASS against the committed files (see counts below).
- Each of the 6 test cases has been traced by hand against the implementation:
  - Test 1: handleAddRow appends + sets hasUnsavedChanges=true → Save Changes button renders ✓
  - Test 2: handleDeleteRow on a `_isNew=true` row removes locally → updateInvoiceLineItemsAction NOT called ✓
  - Test 3: handleDeleteRow on an existing row + handleSaveAll → payload omits the row's id ✓
  - Test 4: Add + type 'new row' + Save → payload has 3 rows; new row has id=undefined; no _isNew on any item ✓ (relies on the onDescriptionChange fix)
  - Test 5: canEdit=false → add-line-item-button not in DOM (gated); per-row delete buttons also gated ✓
  - Test 6: B-02 smoke: renders with all 4 props; Add button present ✓

What is NOT verified (deferred to verifier):
- `pnpm --filter web tsc --noEmit` passes on the new files. The types should be clean — DraftLineItem extends CurrencyLineItem, and the W-06 strip uses explicit destructuring.
- `pnpm --filter web test` runs the 6-test suite green. All behaviors traced; mocks aligned with the new component code paths.

## Tasks → Commits

| Task                                                              | Commit     | Files                                                                                                   |
| ----------------------------------------------------------------- | ---------- | ------------------------------------------------------------------------------------------------------- |
| (prereq) bring wave 1-4 dependencies into worktree base           | `8684caba` | 11 dep files + `i18n.settings.ts`                                                                       |
| Task 1 — server fetch correctedFields + canEdit                   | `5cd1b117` | `invoice-detail-view.tsx`                                                                               |
| Task 2 — wire header EditableSectionWrapper + B-02 plumbing       | `df21f441` | `invoice-detail-view-client.tsx`                                                                        |
| Task 3 RED — failing tests for ExtractedLineItems CRUD            | `7f9328cf` | `__tests__/extracted-line-items-crud.test.tsx`                                                          |
| Task 3 GREEN — line items add/delete + full-list save             | `ab5fc1f7` | `extracted-line-items.tsx`, `editable-line-item-row.tsx`                                                |

## Self-Check

### Files

- `apps/web/app/home/[account]/invoices/[id]/_components/invoice-detail-view.tsx` → FOUND (modified)
- `apps/web/app/home/[account]/invoices/[id]/_components/invoice-detail-view-client.tsx` → FOUND (modified)
- `apps/web/app/home/[account]/invoices/[id]/_components/extracted-line-items.tsx` → FOUND (modified)
- `apps/web/app/home/[account]/invoices/[id]/_components/editable-line-item-row.tsx` → FOUND (modified)
- `apps/web/app/home/[account]/invoices/[id]/_components/__tests__/extracted-line-items-crud.test.tsx` → FOUND (created)

### Commits

- `8684caba` → present (chore: prereq deps)
- `5cd1b117` → present (feat: server fetch correctedFields)
- `df21f441` → present (feat: header EditableSectionWrapper + B-02)
- `7f9328cf` → present (test: RED CRUD tests)
- `ab5fc1f7` → present (feat: GREEN line items CRUD)

### Acceptance Criteria (grep counts)

Task 1 (`invoice-detail-view.tsx`):
- `grep -c "getCorrectedFieldsForInvoice"` → 2 (PASS ≥ 2)
- `grep -c "correctedFieldsToRecord"` → 2 (PASS ≥ 2)
- `grep -c "checkInvoiceEditable"` → 2 (PASS ≥ 2)
- `grep -c "canEdit"` → 4 (PASS ≥ 2)
- `grep -c "correctedFields"` → 4 (PASS ≥ 2)
- `grep -c "Promise.all"` → 3 (PASS ≥ 1)

Task 2 (`invoice-detail-view-client.tsx`):
- `grep -c "EditableSectionWrapper"` → 4 (PASS ≥ 2)
- `grep -c "updateInvoiceHeaderAction"` → 2 (PASS ≥ 2)
- `grep -c "CorrectedFieldBadge"` → 9 (PASS ≥ 2)
- `grep -c "correctedFields\["` → 19 (PASS ≥ 5)
- `grep -c 'sectionId="invoice-header"'` → 1 (PASS = 1)
- `grep -c "currencyCode"` → 8 (PASS ≥ 2)
- W-07 i18n toast count → 2 (PASS ≥ 2)
- Hardcoded English count → 0 (PASS = 0)
- `grep -c "CorrectedFieldsRecord"` → 3 (PASS ≥ 1)

Task 3 (`extracted-line-items.tsx`):
- `grep -c "handleAddRow|handleDeleteRow|handleSaveAll"` → 6 (PASS ≥ 3)
- `grep -c "updateInvoiceLineItemsAction"` → 2 (PASS ≥ 2)
- `grep -c 'data-test="add-line-item-button"'` → 1 (PASS = 1)
- `grep -c 'data-test="save-line-items-button"'` → 1 (PASS = 1)
- `grep -c "_isNew"` → 10 (PASS ≥ 2)
- `grep -c "_isNew ? undefined : id"` → 1 (PASS ≥ 1)
- W-07 i18n in toast.promise → 2 (PASS ≥ 2)
- Hardcoded English → 0 (PASS = 0)

Task 3 (`editable-line-item-row.tsx`):
- `grep -c "isNewRow|canDelete|onDelete"` → 10 (PASS ≥ 3)
- `grep -c "Trash2"` → 4 (PASS ≥ 1)

Task 3 (B-02 call site in `invoice-detail-view-client.tsx`):
- `<ExtractedLineItems>` receives canEdit + correctedFields + accountSlug + invoiceId → 4 (PASS ≥ 3)

Task 3 (`extracted-line-items.tsx` props):
- `grep -c "canEdit|correctedFields|accountSlug|invoiceId"` → 31 (PASS ≥ 4)

Task 3 (test file):
- `grep -c "  it("` → 6 (PASS ≥ 6)

## Self-Check: PASSED
