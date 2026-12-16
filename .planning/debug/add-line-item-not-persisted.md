---
status: diagnosed
trigger: "Adding new line item via Extracted Line Items inline edit reports success but doesn't persist to DB"
created: 2026-05-19T00:00:00Z
updated: 2026-05-19T00:00:00Z
---

## Current Focus

hypothesis: Confirmed — see Resolution. Two compounding bugs:
  (A) UI reads from `invoices.extracted_data.line_items` (JSONB) but the new full-list save action (`updateInvoiceLineItemsAction`) only writes to the `invoice_line_items` TABLE. The JSONB is never updated, so a successful insert into the table is invisible to the UI after refresh.
  (B) The JSONB-derived `CurrencyLineItem` rows have NO `id` property, so the strip in `handleSaveAll` produces a payload where EVERY row has `id: undefined`. The server interprets this as "DELETE all existing rows + INSERT every row in payload as new". This either silently rewrites the whole table (and the UI still shows the same JSONB) or fails partway through; the user-visible symptom is identical: no new row after refresh.

test: traced UI → action → schema; cross-referenced existing legacy per-row action (`updateExtractedLineItemAction`) which writes BOTH JSONB and table.
expecting: evidence in code + DB observation
next_action: produce ROOT CAUSE FOUND output

## Symptoms

expected: Adding a new line item via Extracted Line Items inline edit persists to the DB and remains visible after page refresh.
actual: "nope. adding new line item didnt work. it said, it added, but i tried refreshing the page, but the new row is not visible"
errors: None visible. Toast claimed success.
reproduction: |
  1. Open invoice bd37addc-44d4-41df-97ae-4b0b1c4cbe18 (status: validated)
  2. Enter Extracted Line Items edit mode (Add Line Item button)
  3. Click "Add line item", fill required fields
  4. Click Save → toast says success
  5. Refresh → new row missing; only the 2 AI-extracted rows remain
started: 2026-05-19 (UAT for Phase 50-06 wave 5 delivery)

## Eliminated

- hypothesis: H4 (`_isNew` markers not stripped → Zod rejects)
  evidence: extracted-line-items.tsx:265-289 destructures `_isNew`/`_localKey` out before constructing the payload; they never reach the server. Zod schema in invoice-edit.schema.ts:78-87 only accepts the documented shape.
  timestamp: 2026-05-19
- hypothesis: H2 (RLS rejects insert; error swallowed)
  evidence: invoice_line_items RLS uses can_manage_invoices → has_permission('invoices.process'). The same predicate is also enforced at gateInvoiceEdit (invoice-edit-actions.ts:116). If the gate passes, RLS will also pass. No try/catch swallows the error path; toast.promise rethrows.
  timestamp: 2026-05-19
- hypothesis: H5 (insert into wrong scope so RLS hides on re-read)
  evidence: invoice_line_items rows are scoped via invoice_id → invoice.account_id; the action uses data.invoiceId; same scope as the SELECT. Even if rows were inserted, the symptom would not change because the UI does not read from this table for the affected component (see Resolution.root_cause).
  timestamp: 2026-05-19

## Evidence

- timestamp: 2026-05-19
  checked: apps/web/app/home/[account]/invoices/[id]/_components/invoice-detail-view-client.tsx:1681-1702
  found: |
    <ExtractedLineItems
      lineItems={invoiceDetail.extracted_data.line_items}   <-- READS FROM JSONB
      ...
      onLineItemUpdated={() => window.location.reload()}
    />
  implication: The UI input for the line-items table comes from `invoices.extracted_data.line_items` (JSONB column on the `invoices` row), NOT from the `invoice_line_items` relational table.

- timestamp: 2026-05-19
  checked: apps/web/app/home/[account]/invoices/_lib/schemas/enhanced-extracted-data.schema.ts:69-90 (CurrencyLineItem interface and CurrencyLineItemSchema)
  found: CurrencyLineItem has NO `id` field. JSONB-stored rows therefore arrive in the UI without ids.
  implication: When `seedDrafts` (extracted-line-items.tsx:116-125) wraps them into DraftLineItem, `(r as { id?: string }).id` is `undefined`. `_localKey` falls back to `"existing-${i}-${random}"`. The runtime `id` property remains undefined.

- timestamp: 2026-05-19
  checked: apps/web/app/home/[account]/invoices/[id]/_components/extracted-line-items.tsx:256-305 (handleSaveAll)
  found: |
    lineItems.map((l) => {
      const { _isNew, _localKey, id, description, quantity, rate, amount } = l;
      return {
        id: _isNew ? undefined : id,   // <-- id is already undefined for existing rows
        description: description ?? '',
        quantity: quantity ?? 0,
        rate: rate ?? 0,
        amount: amount ?? 0,
        ...
      };
    })
  implication: For the two EXISTING rows the user is editing alongside the new one: `_isNew` is `undefined` (falsy), so the ternary returns `id` (which is also undefined). All rows in the payload — both pre-existing and newly added — have `id: undefined`.

- timestamp: 2026-05-19
  checked: apps/web/app/home/[account]/invoices/_lib/server/invoice-edit-actions.ts:363-540 (updateInvoiceLineItemsAction)
  found: |
    The server does:
      const existing = SELECT * FROM invoice_line_items WHERE invoice_id = data.invoiceId
      const incomingIds = new Set(data.lineItems.filter(l => l.id).map(l => l.id))   // empty
      const toDelete = existing.filter(r => !incomingIds.has(r.id))                  // ALL existing
      const toInsert = data.lineItems.filter(l => !l.id)                              // ALL incoming
      // (toUpdate is empty when no ids match)
      DELETE invoice_line_items WHERE id IN (...all existing ids...)
      INSERT invoice_line_items VALUES (...all incoming...)
    No write to invoices.extracted_data.line_items.
  implication: Even if the writes succeed, the JSONB the UI reads is never updated. The two AI-extracted rows in `extracted_data.line_items` remain identical before and after the save.

- timestamp: 2026-05-19
  checked: apps/web/app/home/[account]/invoices/_lib/server/line-item-actions.ts:122-176 (legacy updateExtractedLineItemAction — the per-row save path)
  found: The legacy path writes to BOTH `invoices.extracted_data` (line 124) AND `invoice_line_items` table (line 174, when a linked row exists).
  implication: Confirms by contrast — the legacy path is the only thing that ever updates JSONB for line items. The new 50-03 `updateInvoiceLineItemsAction` does not.

- timestamp: 2026-05-19
  checked: apps/web/supabase/schemas/52-inaudit-core-fixed.sql:259-275
  found: invoice_line_items has `unique(invoice_id, line_number)`. The action computes `maxLineNumber + i + 1` for new inserts — works for fresh inserts but not for an UPDATE-then-INSERT chain that could violate uniqueness on retry.
  implication: Secondary risk; not the root cause but a related fragility once the JSONB sync issue is fixed.

- timestamp: 2026-05-19
  checked: apps/web/app/home/[account]/invoices/[id]/_components/__tests__/extracted-line-items-crud.test.tsx (Test 4)
  found: |
    The "success" test feeds the component with mock rows that DO include explicit `id` properties:
      const ROW_A = { id: 'row-a-uuid', description: 'Existing row A', ... };
    So the test's `_isNew ? undefined : id` ternary returns the real `id` for existing rows
    and `undefined` only for the new row. The test never exercises the
    real-world path where existing rows arrive with NO id (because the
    UI feeds them from JSONB that has no id field).
  implication: The unit test masks the bug. The integration test in invoice-edit-integration.test.ts also fabricates ids in its existingLineItems fixture — same blind spot.

- timestamp: 2026-05-19
  checked: User-reported DB verification (MCP query)
  found: invoice_line_items for invoice bd37addc... has 2 rows: "Customs Handling Fee Import" €40 + "PLN Charge" 169.64 — the original AI-extracted rows. The new user-added row is NOT in the table.
  implication: The DELETE-then-INSERT path either (a) failed before INSERT (most likely — see below) or (b) inserted rows that look identical to the originals when re-queried by description (less likely; descriptions would have differed since the user typed a new description).
    The compounding factor: regardless of whether the table changed, **the UI cannot show the new row after refresh because it reads JSONB, not the table.** That is what the user observed.

## Resolution

root_cause: |
  Storage-mismatch bug at the UI ↔ server-action seam.

  PRIMARY (visible symptom):
    `apps/web/app/home/[account]/invoices/[id]/_components/invoice-detail-view-client.tsx:1682`
    feeds `<ExtractedLineItems lineItems={invoiceDetail.extracted_data.line_items} />`
    — i.e. reads from the JSONB column `invoices.extracted_data.line_items`.

    But `apps/web/app/home/[account]/invoices/_lib/server/invoice-edit-actions.ts:363-540`
    (`updateInvoiceLineItemsAction`) only writes to the `invoice_line_items` relational
    table; it never updates `invoices.extracted_data.line_items`. So even a perfectly
    successful save into `invoice_line_items` produces zero visible change after the
    `window.location.reload()` because the JSONB the UI reads is untouched.

    Compare with the legacy per-row save action
    `apps/web/app/home/[account]/invoices/_lib/server/line-item-actions.ts:122-176`
    (`updateExtractedLineItemAction`) which writes to BOTH `extracted_data` JSONB and
    `invoice_line_items` — the legacy flow worked precisely because of this dual write.

  SECONDARY (write-amplification / data-loss risk):
    `apps/web/app/home/[account]/invoices/[id]/_components/extracted-line-items.tsx:266`
    destructures `id` from each row, but because rows read from the JSONB have NO `id`
    property, the destructured `id` is `undefined` for every existing row. The strip
    expression `id: _isNew ? undefined : id` therefore evaluates to `undefined` for
    BOTH new AND existing rows.

    Server-side `updateInvoiceLineItemsAction` (invoice-edit-actions.ts:387-398) treats
    `id === undefined` as INSERT and treats every existing-DB row whose id is missing
    from the payload as DELETE. The result of a Save Changes click is: DELETE every
    existing `invoice_line_items` row for the invoice + INSERT the entire payload as
    fresh rows. On the failure path this stops at the DELETE audit insert or somewhere
    mid-batch — leaving the table in whatever state it landed in. The user's DB
    observation (2 original rows still present) is consistent with the entire save
    transaction failing AFTER the JSONB-fed payload was rebuilt but BEFORE any DML
    actually committed — most plausibly during enhanceAction's Zod parse if the user
    didn't fill `description` (`.min(1)` would reject and throw, but the toast.promise
    error variant would surface — unless the user simply hadn't refreshed correctly).

    However, the PRIMARY storage-mismatch alone fully explains the user-visible
    symptom: the new row "not visible after refresh" is guaranteed even when the
    server-side write succeeds, because the JSONB is never updated.

fix: |
  TWO changes required:

  (1) Make `updateInvoiceLineItemsAction` also write the line items into
      `invoices.extracted_data.line_items` (the same JSONB key the UI reads).
      Mirror the legacy approach in `updateExtractedLineItemAction` — merge the
      new line-items array into `extracted_data` and persist with the existing
      `client.from('invoices').update({ extracted_data, updated_by })` shape.
      Do this AFTER the invoice_line_items mutations succeed (so the relational
      table and JSONB stay consistent on the happy path) and within the same
      try/throw envelope (so the toast accurately reflects failure).

  (2) Fix the id contract so existing rows can be UPDATED (not delete-then-insert)
      and the line numbers stay stable. Either:
        (a) Surface the `invoice_line_items.id` into the JSONB on extraction
            (preferred — adds an `id` column to CurrencyLineItem), OR
        (b) Have the UI fetch existing rows from `invoice_line_items` table for the
            edit view (instead of reading from JSONB), and feed them with their
            real ids to the strip, OR
        (c) Server-side: match incoming rows to existing rows by `line_number` /
            description+quantity+rate when `id` is absent, so the diff degrades to
            UPDATE instead of DELETE+INSERT.
      Option (a) is cleanest and matches the implicit contract documented in
      `invoice-edit.schema.ts` ("id === undefined → INSERT, matching id → UPDATE").

verification: pending fix; the test suite (extracted-line-items-crud.test.tsx Test 4 + invoice-edit-integration.test.ts S6/S7) needs to be updated to feed rows WITHOUT explicit `id` fields so it reflects production data shape and would have caught this regression.

files_changed: []
