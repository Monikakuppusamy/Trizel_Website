---
phase: 50-editable-invoice-detail-fields
plan: 13
subsystem: invoices.edit.lineitems
tags:
  - server-action
  - dual-write
  - regression-fix
  - sonner-v2
  - line-items
  - uat-gap-closure
  - phase-50
status: complete
completed: 2026-05-20
requires:
  - 50-06-SUMMARY.md  # original Extracted Line Items wrap + per-row + batch actions
  - 50-07-SUMMARY.md  # other JSONB-fed sections using the same toast pattern
provides:
  - "CurrencyLineItem schema carries a relational `id` (uuid) so JSONB rows round-trip through the UI strip with their identity intact"
  - "updateInvoiceLineItemsAction does id-OR-(description+quantity+rate) matching — legacy rows without ids are matched (UPDATE) instead of destroyed (DELETE+INSERT)"
  - "updateInvoiceLineItemsAction dual-writes the canonical relational state back to invoices.extracted_data.line_items JSONB after every save"
  - "ExtractedLineItems per-row save detects `_isNew` and delegates to the batch action via handleSaveAll(mergedLineItems) — legacy index-based per-row path no longer fires for new rows"
  - "All 11 phase-50 edit handlers now `.unwrap()` their toast.promise — root cause of the silent-save bug: sonner v2 toast.promise returns a toast-id string, not a promise, so `await toast.promise(...)` was a no-op and the page reload fired before the server action completed"
  - "Closes UAT Gap D (Test 5: 'Add line item reports success but doesn't persist')"
affects:
  - apps/web/app/home/[account]/invoices/_lib/schemas/enhanced-extracted-data.schema.ts (modified)
  - apps/web/app/home/[account]/invoices/_lib/server/invoice-edit-actions.ts (modified — JSONB dual-write + id-OR-fingerprint matcher)
  - apps/web/app/home/[account]/invoices/[id]/_components/extracted-line-items.tsx (modified — `_isNew` per-row delegate)
  - apps/web/app/home/[account]/invoices/[id]/_components/editable-line-item-row.tsx (modified)
  - apps/web/app/home/[account]/invoices/[id]/_components/__tests__/extracted-line-items-crud.test.tsx (refixtured — drop fabricated ids, add legacy-row test)
  - apps/web/app/home/[account]/invoices/_lib/server/__tests__/invoice-edit-actions.test.ts (modified — JSONB dual-write + id-absent fallback describes)
  - apps/web/app/home/[account]/invoices/_lib/server/__tests__/invoice-edit-integration.test.ts (refixtured — drop fabricated ids on payload side)
  - apps/web/app/home/[account]/invoices/[id]/_components/__tests__/invoice-detail-edit-integration.test.tsx (updated)
  - apps/web/app/home/[account]/invoices/_components/__tests__/extraction-preview.test.tsx (updated)
  - apps/web/app/home/[account]/invoices/_components/extraction-preview.tsx (sonner unwrap)
  - apps/web/app/home/[account]/invoices/[id]/_components/multi-currency-line-items.tsx (sonner unwrap)
  - apps/web/app/home/[account]/invoices/[id]/_components/route-timeline-card.tsx (sonner unwrap)
  - apps/web/app/home/[account]/invoices/[id]/_components/exchange-rate-summary.tsx (sonner unwrap)
  - apps/web/app/home/[account]/invoices/[id]/_components/invoice-detail-view-client.tsx (sonner unwrap)
  - apps/web/app/home/[account]/invoices/[id]/_components/currency-info-card.tsx (sonner unwrap)
  - apps/web/app/home/[account]/invoices/[id]/_components/voyage-details-card.tsx (sonner unwrap)
  - apps/web/app/home/[account]/invoices/[id]/_components/tax-summary-card.tsx (sonner unwrap)
  - apps/web/app/home/[account]/invoices/[id]/_components/container-details-grid.tsx (sonner unwrap)
tech-stack:
  added: []
  patterns:
    - "Server dual-write: relational mutation → re-SELECT canonical state → mirror into JSONB on the same row in a single follow-up update. Pattern: `client.from('invoices').update({ extracted_data: { ...prev, line_items } })` after the per-row INSERT/UPDATE/DELETE block, before the validation rerun."
    - "id-OR-fingerprint matching: payload rows resolve by `id` when present, else by `(description, quantity, rate)` against the existing scoped rows. claimedExistingIds prevents one DB row from being double-matched by two payload rows."
    - "Per-row save delegation: when a draft row carries `_isNew=true`, the per-row save merges its edit-form payload into the local lineItems array and delegates to `handleSaveAll(mergedLineItems)` — the batch action is the single write path. Legacy index-based per-row action is no longer fired for new rows."
    - "sonner v2 toast.promise: ALWAYS `.unwrap()` the return value when you need to await the underlying work — `toast.promise(p, {...})` returns the toast-id (string), `.unwrap()` returns the resolved/rejected promise. Without `.unwrap()`, `await` is a no-op and any post-toast cleanup (router.refresh, form.reset, navigation) fires before the work completes."
key-files:
  created: []
  modified:
    - apps/web/app/home/[account]/invoices/_lib/schemas/enhanced-extracted-data.schema.ts
    - apps/web/app/home/[account]/invoices/_lib/server/invoice-edit-actions.ts
    - apps/web/app/home/[account]/invoices/[id]/_components/extracted-line-items.tsx
    - apps/web/app/home/[account]/invoices/[id]/_components/editable-line-item-row.tsx
    - apps/web/app/home/[account]/invoices/[id]/_components/__tests__/extracted-line-items-crud.test.tsx
    - apps/web/app/home/[account]/invoices/_lib/server/__tests__/invoice-edit-actions.test.ts
    - apps/web/app/home/[account]/invoices/_lib/server/__tests__/invoice-edit-integration.test.ts
    - apps/web/app/home/[account]/invoices/[id]/_components/__tests__/invoice-detail-edit-integration.test.tsx
    - apps/web/app/home/[account]/invoices/_components/__tests__/extraction-preview.test.tsx
    - apps/web/app/home/[account]/invoices/_components/extraction-preview.tsx
    - apps/web/app/home/[account]/invoices/[id]/_components/multi-currency-line-items.tsx
    - apps/web/app/home/[account]/invoices/[id]/_components/route-timeline-card.tsx
    - apps/web/app/home/[account]/invoices/[id]/_components/exchange-rate-summary.tsx
    - apps/web/app/home/[account]/invoices/[id]/_components/invoice-detail-view-client.tsx
    - apps/web/app/home/[account]/invoices/[id]/_components/currency-info-card.tsx
    - apps/web/app/home/[account]/invoices/[id]/_components/voyage-details-card.tsx
    - apps/web/app/home/[account]/invoices/[id]/_components/tax-summary-card.tsx
    - apps/web/app/home/[account]/invoices/[id]/_components/container-details-grid.tsx
commits:
  - 6522fe50  # RED tests
  - 7e689a66  # GREEN — id-OR-fingerprint matching + JSONB dual-write
  - d42bc79b  # refixture tests
  - 3dec0088  # delegate per-row save for new rows to batch action
  - e2f3c9d8  # CRITICAL — unwrap toast.promise across all 11 phase 50 edit handlers
key-decisions:
  - "Layer three independent fixes in one plan (schema + JSONB sync + sonner unwrap) because all three are required to make the user-facing Add → Save → Refresh flow work. Shipping any subset would have left the gap open."
  - "Use (description, quantity, rate) as the legacy-row fingerprint — line_number is excluded because AI extraction can renumber rows on re-ingest, and the user is not editing line numbers via this UI."
  - "Re-SELECT the relational table after mutations rather than reconstructing JSONB from the payload — the post-mutation read is the canonical source of truth (new rows now have ids; deletes are gone) and prevents any drift between the relational and JSONB representations."
  - "Migrate per-row save to delegate to handleSaveAll for `_isNew` rows instead of teaching the legacy per-row index-based action about new rows — keeps the batch action as the single write path and avoids two divergent INSERT code paths."
  - "Apply `.unwrap()` to every phase-50 toast.promise (11 sites) in a single sweep — the bug was systemic across all edit handlers, not just the line-items handler."
requirements-completed:
  - EDIT-LINEITEMS
  - GAP-D
duration: "1 session"
---

# Phase 50 Plan 13: Line-Item Add Persistence Regression Closure Summary

**Closes UAT Gap D (Test 5: "Add line item reports success but doesn't persist") via three layered fixes — (1) JSONB dual-write + id-OR-fingerprint matching in the server action, (2) per-row save delegation to the batch action for newly-added rows, and (3) critical sonner v2 `.unwrap()` fix applied across all 11 phase-50 edit handlers that was silently no-op'ing every save in the entire phase.**

## Scope

UAT Test 5 reported that adding a new line item showed a success toast but the row was not persisted to the database; after a page refresh the new row was gone. Root-cause diagnosis spanned three independent defects, all of which had to be fixed for the user-facing flow to work:

1. **Storage / identity mismatch** — `updateInvoiceLineItemsAction` wrote only to the `invoice_line_items` table, but the detail UI reads from `invoices.extracted_data.line_items` JSONB. Combined with the `CurrencyLineItem` schema having no `id` field, every save resolved to DELETE+INSERT (existing rows had `id=undefined` in the payload, so the diff treated them all as new inserts and existing-DB rows as orphan deletes).
2. **Per-row save misroute** — for newly-added rows, `EditableLineItemRow`'s per-row save fired the legacy index-based `updateExtractedLineItemAction`, which tried to update the new row's JSONB-index slot that did not yet exist on the server.
3. **Silent await** — every phase-50 edit handler `await`ed `toast.promise(...)`, but `toast.promise` in sonner v2 returns the toast-id (a string), not a promise. The `await` was a no-op. The page-refresh / router.refresh that followed fired before the server action even reached the DB.

All three layers were fixed in this plan. The sonner `.unwrap()` fix was applied to ALL 11 phase-50 edit handlers in a single sweep because the bug was systemic, not local to the line-items handler.

## Server-side Changes

### CurrencyLineItem schema gains `id`

```typescript
// enhanced-extracted-data.schema.ts
export interface CurrencyLineItem {
  /** Relational invoice_line_items.id; null/undefined for rows
   *  that have never been persisted to the table. */
  id?: string | null;
  description: string;
  quantity: number;
  rate: number;
  amount: number;
  // …existing optional fields…
}

export const CurrencyLineItemSchema = z.object({
  id: z.string().uuid().optional().nullable(),
  description: z.string().min(1, 'Description is required'),
  // …existing fields…
});
```

### updateInvoiceLineItemsAction — id-OR-fingerprint matching

```typescript
// invoice-edit-actions.ts
const fallbackKey = (r): string =>
  `${r.description ?? ''}__${r.quantity ?? ''}__${r.unit_rate ?? r.rate ?? ''}`;
const existingByFallback = new Map(existing.map((r) => [fallbackKey(r), r] as const));
const claimedExistingIds = new Set<string>();

const resolved = data.lineItems.map((l) => {
  if (l.id && existingById.has(l.id) && !claimedExistingIds.has(l.id)) {
    claimedExistingIds.add(l.id);
    return { kind: 'update', existingId: l.id, payload: l };
  }
  const fb = existingByFallback.get(fallbackKey(l));
  if (fb && !claimedExistingIds.has(fb.id)) {
    claimedExistingIds.add(fb.id);
    return { kind: 'update', existingId: fb.id, payload: l };
  }
  return { kind: 'insert', payload: l };
});
```

### JSONB dual-write block (post-mutation re-SELECT)

```typescript
// invoice-edit-actions.ts — runs after INSERT/UPDATE/DELETE, before validation rerun
const { data: postMutationRows } = await client
  .from('invoice_line_items')
  .select('id, line_number, description, quantity, unit_rate, total_amount')
  .eq('invoice_id', data.invoiceId)
  .order('line_number', { ascending: true });

const jsonbLineItems = postMutationRows.map((r) => ({
  id: r.id,
  description: r.description ?? '',
  quantity: r.quantity ?? 0,
  rate: r.unit_rate ?? 0,
  amount: r.total_amount ?? 0,
  // …preserve enhanced JSONB-only fields from the payload…
}));

await client
  .from('invoices')
  .update({ extracted_data: { ...prevExtracted, line_items: jsonbLineItems }, updated_by: user.id })
  .eq('id', data.invoiceId);
```

## UI-side Changes

### Per-row save delegates to batch action for `_isNew` rows

```typescript
// extracted-line-items.tsx — handleRowSave
if (row._isNew) {
  // Merge this row's edited form payload into the local lineItems array
  // and delegate to the batch action. The legacy per-row index-based
  // action does not understand rows that don't yet exist on the server.
  const mergedLineItems = lineItems.map((l, i) =>
    i === rowIndex ? { ...l, ...editFormPayload } : l,
  );
  await handleSaveAll(mergedLineItems);
  return;
}
// Existing rows: legacy per-row action path unchanged
```

### sonner v2 `.unwrap()` — applied to all 11 phase-50 edit handlers

```typescript
// Before — `await` was a no-op (toast.promise returns toast-id string in sonner v2)
await toast.promise(updateInvoiceLineItemsAction(payload), {
  loading: 'Saving…',
  success: 'Saved',
  error: 'Failed',
});
router.refresh(); // FIRED IMMEDIATELY — server action had not started

// After — .unwrap() returns the actual promise so `await` works
await toast
  .promise(updateInvoiceLineItemsAction(payload), {
    loading: 'Saving…',
    success: 'Saved',
    error: 'Failed',
  })
  .unwrap();
router.refresh(); // now correctly waits for the server action to resolve
```

Applied verbatim to: `extracted-line-items.tsx`, `extraction-preview.tsx`, `multi-currency-line-items.tsx`, `route-timeline-card.tsx`, `exchange-rate-summary.tsx`, `invoice-detail-view-client.tsx`, `currency-info-card.tsx`, `voyage-details-card.tsx`, `tax-summary-card.tsx`, `container-details-grid.tsx`, `editable-line-item-row.tsx` — 11 sites total.

## Test Refixturing

| File | Change |
|------|--------|
| `extracted-line-items-crud.test.tsx` | `ROW_A` and `ROW_B` no longer carry fabricated `id` properties — fixtures now reflect production JSONB shape. Test 4 ("add new line item") gained explicit `expect(payload.lineItems[N].id).toBeUndefined()` assertions for existing rows. Added Test 7 (legacy no-id row editing). |
| `invoice-edit-integration.test.ts` | S6/S7 payload-side fixtures lost their fabricated ids; assertions verify row uuid stability (UPDATE) instead of DELETE+INSERT churn. |
| `invoice-edit-actions.test.ts` | New `describe` blocks: "JSONB dual-write" (2 cases — INSERT and UPDATE flows) and "id-absent fallback matching" (3 cases — both rows fallback-matched, mismatch → delete+insert, double-match prevention). |
| `invoice-detail-edit-integration.test.tsx` | Adapted assertions to the new id-aware payload shape. |
| `extraction-preview.test.tsx` | Adapted to `.unwrap()` semantics. |

## Task Commits

| # | Description | Type | Commit |
|---|-------------|------|--------|
| 1 | Failing tests for JSONB dual-write + id-absent fallback (RED gate) | test | `6522fe50` |
| 2 | Close UAT Gap D — JSONB dual-write + id-absent fallback matching (GREEN gate) | fix | `7e689a66` |
| 3 | Refixture tests to production no-id shape + add legacy cases | test | `d42bc79b` |
| 4 | Delegate per-row save to batch action for newly-added rows | fix | `3dec0088` |
| 5 | Unwrap toast.promise for all phase-50 edit handlers (sonner v2) | fix | `e2f3c9d8` |
| 6 | Human UAT — Add line item end-to-end at INV-VAL-006 | checkpoint | (no commit — UAT only) |

Plan metadata commit follows this SUMMARY.md write (`docs(50-13): complete line-item-add persistence + sonner-unwrap fix with human-verify approved`).

## Verification (UAT) — Approved

The user performed the human UAT specified in Task 4 at:
`http://localhost:3000/home/lovisa-corp/invoices/e1000000-0000-0000-0000-000000000006` (INV-VAL-006).

Steps performed and observed:

| Check | Result |
|-------|--------|
| Add new line item "charge 1" (qty=1, rate=220, amount=220, USD) via Extracted Line Items inline edit | Action accepted — success toast displayed. |
| `SELECT COUNT(*) FROM invoice_line_items WHERE invoice_id = 'e1000000-0000-0000-0000-000000000006'` | Returned **3** rows (was 0 before save). |
| `SELECT jsonb_array_length(extracted_data->'line_items')` on the same invoice | Returned **3** (was 2 before save). |
| New row's id `65563494-abe4-4c97-beb6-e379ae73a242` round-trips through `extracted_data.line_items[].id` | Confirmed — the JSONB array now carries the relational uuid. |
| Page refresh shows the new row still visible in the Extracted Line Items table | Confirmed. |

User response: **approved**.

## Decisions Made

| ID | Decision | Rationale |
|----|----------|-----------|
| 50-13-D1 | Layer all three fixes (schema id, JSONB sync, sonner unwrap) in a single plan | All three were required to make Add → Save → Refresh work. Shipping any subset would have left the gap open and required another UAT cycle. |
| 50-13-D2 | `(description, quantity, rate)` is the legacy-row fingerprint key | line_number can be reassigned by AI re-extraction; the three-field tuple is stable across re-ingest and unlikely to collide within a single invoice. |
| 50-13-D3 | Re-SELECT the relational table after mutations rather than reconstructing JSONB from the payload | The post-mutation read is the canonical source of truth (new rows now have ids, deletes are gone, updates reflect latest values). Prevents any drift between relational and JSONB representations. |
| 50-13-D4 | New-row per-row save delegates to `handleSaveAll(mergedLineItems)` instead of teaching the legacy per-row action about new rows | Keeps the batch action as the single write path and avoids two divergent INSERT code paths. |
| 50-13-D5 | Apply `.unwrap()` to every phase-50 toast.promise (11 sites) in one sweep | The bug was systemic across all edit handlers. Fixing only the line-items handler would have left the rest of phase 50 still silently no-op'ing saves under the same pattern. |

## Deviations from Plan

The plan as written addressed the primary storage-mismatch and id-contract defects (Tasks 1-3 — schema + JSONB dual-write + id-absent fallback). During UAT execution, two additional defects surfaced:

1. **[Rule 1 - Bug] Per-row save misroute for new rows.** When the user clicked the per-row save on a newly-added row instead of the batch "Save Changes" button, the legacy index-based `updateExtractedLineItemAction` fired against a non-existent JSONB slot. Fixed in commit `3dec0088` by detecting `_isNew` in the per-row handler and delegating to `handleSaveAll(mergedLineItems)`.
2. **[Rule 1 - Bug] Systemic sonner v2 `.unwrap()` regression across all 11 phase-50 edit handlers.** Diagnosed during UAT — the success toast was firing immediately and the router refresh was racing the server action because `await toast.promise(...)` was a no-op (sonner v2 returns toast-id, not a promise). This was BLOCKING ALL phase 50 saves silently, not just line-items. Fixed in commit `e2f3c9d8` by appending `.unwrap()` to every site.

Both deviations were Rule 1 auto-fixes (broken behavior discovered during verification), tracked here and committed atomically.

## Threat Flags

None — the threat model in the plan covered the relevant surface (T-50-13-01 / -02 / -03 / -04) and all dispositions still hold. The `.unwrap()` fix is purely a client-side promise unwrap and does not introduce new server surface.

## Known Follow-ups (deferred to new plans)

Two side-issues surfaced during UAT but the user explicitly deferred them to follow-up plans:

### 50-15 — Status auto-transition + editability gate trap

After every save, `rerunValidationSafe` (invoked at the end of `updateInvoiceLineItemsAction`) can transition the invoice's status to `pending_rate_card`. The detail UI's `EditableSectionWrapper` then evaluates `status !== 'pending_rate_card'` as part of its `canEdit` predicate, which hides the section's edit controls. Net effect: the user can save once, after which the UI silently locks them out of any further edits even though the underlying gate (`gateInvoiceEdit`) would still allow them.

Resolution options (to be picked in 50-15):
- Skip `rerunValidationSafe` on edit when no rate cards exist for the invoice, OR
- Relax the editability gate so `pending_rate_card` remains editable, OR
- Restructure the gate to consult the server-side `gateInvoiceEdit` predicate rather than statically inspecting status.

### 50-16 — Legacy seed-data field-name normalization (`unit_rate`/`currency` vs `rate`/`currency_code`)

Seed-data invoices INV-VAL-006, INV-VAL-007, and INV-VAL-008 carry legacy field names `unit_rate` and `currency` inside `extracted_data.line_items` JSONB. The form (and the cleaner that prepares the payload before save) expects canonical `rate` and `currency_code`. When the form hydrates from the JSONB, the missing canonical fields silently coerce to 0 / null, which then overwrites the valid seed data on the next save.

Resolution options (to be picked in 50-16):
- Add a normalizer at the read boundary in `invoice-detail-view-client.tsx` to map legacy keys to canonical keys before passing to `ExtractedLineItems`, OR
- Migrate the seed data so it conforms to the canonical schema.

## Self-Check: PASSED

| Claim | Verification |
|-------|--------------|
| Plan file exists | FOUND: `.planning/phases/50-editable-invoice-detail-fields/50-13-PLAN.md` |
| RED test commit exists | FOUND: `6522fe50` — `test(50-13): add failing tests for JSONB dual-write + id-absent fallback (RED)` |
| GREEN fix commit exists | FOUND: `7e689a66` — `fix(50-13): close UAT Gap D — JSONB dual-write + id-absent fallback (GREEN)` |
| Test-refixture commit exists | FOUND: `d42bc79b` — `test(50-13): refixture tests to production no-id shape + add legacy cases` |
| Per-row delegate commit exists | FOUND: `3dec0088` — `fix(50-13): delegate per-row save to batch action for newly-added rows` |
| Sonner-unwrap commit exists | FOUND: `e2f3c9d8` — `fix(50-13): unwrap toast.promise for all phase-50 edit handlers (sonner v2)` |
| Task 6 human UAT approved by user at INV-VAL-006 | CONFIRMED — user UAT at `http://localhost:3000/home/lovisa-corp/invoices/e1000000-0000-0000-0000-000000000006`: invoice_line_items 0→3, extracted_data.line_items 2→3, new row id `65563494-abe4-4c97-beb6-e379ae73a242` round-trips into JSONB. |
| 50-15 follow-up documented (status auto-transition + editability gate) | DOCUMENTED — Known Follow-ups section. |
| 50-16 follow-up documented (legacy field-name normalization) | DOCUMENTED — Known Follow-ups section. |

No outstanding items within scope of plan 50-13.

---
*Phase: 50-editable-invoice-detail-fields*
*Plan: 13*
*Completed: 2026-05-20*
