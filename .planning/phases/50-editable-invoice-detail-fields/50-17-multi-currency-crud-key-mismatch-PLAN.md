---
phase: 50-editable-invoice-detail-fields
plan: 17
type: execute
wave: 10
depends_on: ["16"]
files_modified:
  - apps/web/app/home/[account]/invoices/_lib/server/invoice-edit-actions.ts
  - apps/web/app/home/[account]/invoices/_lib/schemas/invoice-edit.schema.ts
  - apps/web/app/home/[account]/invoices/[id]/_components/multi-currency-line-items.tsx
  - apps/web/app/home/[account]/invoices/_lib/server/__tests__/invoice-edit-integration.test.ts
autonomous: true
gap_closure: false
requirements: [EDIT-05, EDIT-09]
must_haves:
  truths:
    - "After one save through updateInvoiceMultiCurrencyAction, the edited values are present at the JSONB key the UI reads from (extracted_data.line_items) and visible after a page refresh"
    - "The action no longer writes to the zombie extracted_data.multi_currency_line_items key (the UI never reads from there)"
    - "updateInvoiceLineItemsAction (Plan 50-13 dual-write) and updateInvoiceMultiCurrencyAction target the same JSONB key — extracted_data.line_items — so the two edit surfaces are interoperable"
    - "Each multi-currency row preserves currency_code, exchange_rate, original_amount, converted_amount, and exchange_rate_formula on the save round-trip (no field drop)"
    - "An integration test fails before the fix lands and passes after — proving the write target now matches the read source"
  artifacts:
    - path: apps/web/app/home/[account]/invoices/_lib/server/invoice-edit-actions.ts
      provides: "updateInvoiceMultiCurrencyAction rewritten to write to extracted_data.line_items via array-replace JSONB merge"
      contains: "line_items: newLines"
    - path: apps/web/app/home/[account]/invoices/_lib/schemas/invoice-edit.schema.ts
      provides: "UpdateInvoiceMultiCurrencySchema payload retains per-row currency_code / exchange_rate / original_amount / converted_amount / exchange_rate_formula (and id where present)"
      contains: "currency_code"
    - path: apps/web/app/home/[account]/invoices/[id]/_components/multi-currency-line-items.tsx
      provides: "Stale `correctedFields['multi_currency_line_items']` reader removed; the canonical badge key is `lines`"
      contains: "correctedFields"
    - path: apps/web/app/home/[account]/invoices/_lib/server/__tests__/invoice-edit-integration.test.ts
      provides: "Plan 50-17 test asserting the write target matches the read source"
      contains: "extracted_data.line_items"
  key_links:
    - from: "updateInvoiceMultiCurrencyAction (server)"
      to: "invoices.extracted_data.line_items (JSONB — read source)"
      via: "single client.from('invoices').update({ extracted_data }) call with line_items REPLACED wholesale"
      pattern: "extracted_data.*line_items|line_items:\\s*newLines"
    - from: "MultiCurrencyLineItems (client component)"
      to: "invoiceDetail.extracted_data.line_items"
      via: "invoice-detail-view-client.tsx:1562 — lineItems={enhancedExtractedData.line_items}"
      pattern: "enhancedExtractedData\\.line_items"
---

<objective>
Fix the write/read JSONB-key mismatch in `updateInvoiceMultiCurrencyAction` so the multi-currency breakdown edit form actually persists user changes visibly. Currently the action writes to `extracted_data.multi_currency_line_items` while the UI reads from `extracted_data.line_items` (the same key consumed by the regular Extracted Line Items section). The user sees `success: true` from the toast, the page reloads, and the edit silently disappears.

Purpose: Align the multi-currency edit-action's write target with the canonical JSONB read source so:
- The UI shows what the user just saved.
- The data flows through the same JSONB key as the regular-line-items dual-write (Plan 50-13), eliminating a second source of truth for "what is a line item on this invoice".
- The two edit surfaces (regular Extracted Line Items + Multi-Currency Breakdown) operate on a single shared list — both UI sections render slices of `extracted_data.line_items`, differentiated by whether `currency_code !== baseCurrency`.

Output: A rewritten `updateInvoiceMultiCurrencyAction` whose JSONB target is `line_items` (not `multi_currency_line_items`), preserving all per-row enhanced fields (currency_code, exchange_rate, original_amount, converted_amount, exchange_rate_formula). The stale `multi_currency_line_items` key is no longer written. An integration test proves the write/read alignment.

Read-path investigation results (per CONTEXT.md `<followups>` Plan 50-17 step 2):
- `grep -rn "enhancedExtractedData.line_items\|extracted_data.line_items" apps/web/app/home/[account]/invoices/[id]/_components/` confirms `invoice-detail-view-client.tsx:1562` feeds the multi-currency component as `lineItems={enhancedExtractedData.line_items}`. The READ KEY is `line_items`.
- `grep -rn "multi_currency_line_items" apps/web/app/home/[account]/invoices/[id]/_components/` returns ONLY references inside `multi-currency-line-items.tsx` itself (lines 174-179 — a stale `correctedFields['multi_currency_line_items']` lookup that has never matched in production because the audit-trail writes also use the wrong key). It is a zombie key with no real consumers.
- DECISION: **single-write** the `line_items` key. Eliminate `multi_currency_line_items` writes entirely. Dual-write would only be appropriate if a legitimate consumer existed on the legacy key — none does. The audit trail badge derivation will collapse to `correctedFields['lines']` (which the action's `diffKeys: ['lines']` already produces — currently visible at multi-currency-line-items.tsx:167-173 as a working correctedFields lookup).

Wave / dependency note: this plan now runs in **Wave 10** with an explicit `depends_on: ["16"]`. Plan 50-16 (Wave 9) lands first because it (a) extends the `buildClient` test harness to capture `extracted_data` writes and (b) appends a new top-level `describe(...)` block to `invoice-edit-integration.test.ts`. Plan 50-17's Task 4 reuses both the extended harness and the same append-point in the test file — running them in the same wave would race the file and either lose one of the describe blocks or double-extend `buildClient`. The dependency was added during checker revision to eliminate that collision.

Root cause (from CONTEXT.md `<followups>` and code inspection):
- `apps/web/app/home/[account]/invoices/_lib/server/invoice-edit-actions.ts:922-938` (`updateInvoiceMultiCurrencyAction`) calls `applyJsonbSectionUpdate` with `sectionKey: 'multi_currency_line_items'` and `newSection: { lines: data.lines }`. The result: `extracted_data.multi_currency_line_items.lines = [...]`.
- `apps/web/app/home/[account]/invoices/[id]/_components/invoice-detail-view-client.tsx:1561-1572` renders `<MultiCurrencyLineItems lineItems={enhancedExtractedData.line_items} ... />` — the prop reads `extracted_data.line_items`.
- These two paths never meet. The save is a no-op from the UI's perspective.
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
@.planning/phases/50-editable-invoice-detail-fields/50-16-SUMMARY.md
@apps/web/app/home/[account]/invoices/_lib/server/invoice-edit-actions.ts
@apps/web/app/home/[account]/invoices/_lib/schemas/invoice-edit.schema.ts
@apps/web/app/home/[account]/invoices/[id]/_components/multi-currency-line-items.tsx
@apps/web/app/home/[account]/invoices/[id]/_components/invoice-detail-view-client.tsx
@apps/web/app/home/[account]/invoices/_lib/schemas/enhanced-extracted-data.schema.ts

<interfaces>
<!-- Current (broken) state of updateInvoiceMultiCurrencyAction — invoice-edit-actions.ts:922-938 -->

```typescript
export const updateInvoiceMultiCurrencyAction = enhanceAction(
  async function (data, user) {
    const client = getSupabaseServerClient();
    const invoice = await gateInvoiceEdit(client, user.id, data.invoiceId);
    const changedFieldCount = await applyJsonbSectionUpdate(client, {
      invoice,
      userId: user.id,
      sectionKey: 'multi_currency_line_items',        // ← WRONG KEY
      newSection: { lines: data.lines },              // ← Nested under .lines
      diffKeys: ['lines'],
    });
    await rerunValidationSafe(client, data.invoiceId, invoice.account_id);
    revalidatePath(`/home/[account]/invoices/${data.invoiceId}`);
    return { success: true as const, changedFieldCount };
  },
  { auth: true, schema: UpdateInvoiceMultiCurrencySchema },
);
```

<!-- The applyJsonbSectionUpdate helper at invoice-edit-actions.ts:720-765 does
     `{ ...oldSection, ...newSection }` — an object spread merge designed for
     OBJECT-shaped JSONB sections. line_items is an ARRAY; spread-merging it
     would produce numeric-keyed object junk. The fix must NOT route the
     multi-currency action through that helper — it needs a bespoke array
     wholesale-replace path. -->

<!-- READ source — invoice-detail-view-client.tsx:1561-1572 -->

```tsx
{hasMultiCurrency && enhancedExtractedData?.line_items && (
  <MultiCurrencyLineItems
    lineItems={enhancedExtractedData.line_items}    // ← READ KEY
    baseCurrency={enhancedExtractedData.currency || invoice.currency}
    canEdit={canEdit}
    invoiceStatus={invoiceStatus}
    accountSlug={accountSlug}
    invoiceId={invoiceDetail.id}
    correctedFields={correctedFields}
    fxRates={fxRates}
    fxMissingRates={fxMissingRates}
  />
)}
```

<!-- Plan 50-13 dual-write pattern in updateInvoiceLineItemsAction
     (invoice-edit-actions.ts:585-693) — the precedent to mirror -->

```typescript
const existingExtracted = (invoice.extracted_data as Record<string, unknown> | null) ?? {};
const mergedExtracted = { ...existingExtracted, line_items: jsonbLineItems };
await client.from('invoices').update({ extracted_data: mergedExtracted, updated_by: user.id });
```

<!-- The client-side payload shape — multi-currency-line-items.tsx:199-209 -->

```typescript
const payloadLines = values.lines.map((l) => ({
  description: l.description ?? '',
  quantity: l.quantity ?? 0,
  rate: l.rate ?? 0,
  amount: l.amount ?? 0,
  currency_code: (l.currency_code ?? baseCurrency).toUpperCase(),
  original_amount: l.original_amount ?? null,
  converted_amount: l.converted_amount ?? null,
  exchange_rate: l.exchange_rate ?? null,
  exchange_rate_formula: l.exchange_rate_formula ?? null,
}));
```
</interfaces>
</context>

<threat_model>
## Trust Boundaries

| Boundary | Description |
|----------|-------------|
| Multi-currency edit form → server action → JSONB | Write target alignment with read source (data-freshness threat) |
| Multi-currency action vs regular line-items action | Both now target same JSONB key; race must be considered |

## STRIDE Threat Register

| Threat ID | Category | Component | Disposition | Mitigation Plan |
|-----------|----------|-----------|-------------|-----------------|
| T-50-17-01 | Tampering (data freshness) | updateInvoiceMultiCurrencyAction write key | mitigate | Action writes to `extracted_data.line_items` (the read source) via a wholesale array replace inside a single `client.from('invoices').update({ extracted_data })` call. The change is atomic at the row level. Integration test (Task 4) asserts the write payload's JSONB shape matches the UI's read shape. |
| T-50-17-02 | Tampering | concurrent edit race vs updateInvoiceLineItemsAction | accept | Phase 50 CONTEXT.md "Out of scope" already accepts "no concurrent edit locking — single-user workflow". Both actions now read-modify-write on `extracted_data`; later wins. Same risk class as the existing regular-line-items vs header race. Documented in code comment at the action site. |
| T-50-17-03 | Information Disclosure | enhanced per-row fields (exchange_rate_formula etc.) | accept | These fields are already shipped in the multi-currency component's read path and the action's existing payload schema. No new fields exposed. Plan 50-17 only re-targets where they land in JSONB. |
| T-50-17-04 | Tampering | zombie multi_currency_line_items key | mitigate | After this plan, no new writes target `extracted_data.multi_currency_line_items`. Existing rows that already contain that key remain (no migration; harmless dead data — never read). The audit trail badge reader switches from `correctedFields['multi_currency_line_items']` (which never matched in production) to `correctedFields['lines']` (which already worked). |
</threat_model>

<tasks>

<task type="auto">
  <name>Task 1: Confirm + extend UpdateInvoiceMultiCurrencySchema per-row shape</name>
  <read_first>
    - apps/web/app/home/[account]/invoices/_lib/schemas/invoice-edit.schema.ts (full file — find UpdateInvoiceMultiCurrencySchema and its per-row sub-schema; confirm whether each enhanced field is present)
    - apps/web/app/home/[account]/invoices/[id]/_components/multi-currency-line-items.tsx (lines 199-209 — the exact client payload the action must accept)
    - apps/web/app/home/[account]/invoices/_lib/schemas/enhanced-extracted-data.schema.ts (lines 65-120 — canonical CurrencyLineItem; serves as the schema authority)
  </read_first>
  <files>apps/web/app/home/[account]/invoices/_lib/schemas/invoice-edit.schema.ts</files>
  <action>
1. Locate `UpdateInvoiceMultiCurrencySchema` and its per-row element schema. For each field below, confirm presence in the per-row Zod object; if MISSING, add the corresponding `z.*` field. Use the exact field names from the client payload:
   - `id`: `z.string().uuid().optional().nullable()` — needed to roundtrip relational ids when present (Plan 50-13 parity)
   - `description`: `z.string().min(1)` — MUST already be present
   - `quantity`: `z.number().min(0)` — MUST already be present
   - `rate`: `z.number().min(0)` — MUST already be present
   - `amount`: `z.number().min(0)` — MUST already be present
   - `currency_code`: `z.string().length(3)` — MUST already be present (the client uppercases it)
   - `original_amount`: `z.number().nullable().optional()`
   - `converted_amount`: `z.number().nullable().optional()`
   - `exchange_rate`: `z.number().nullable().optional()`
   - `exchange_rate_formula`: `z.string().nullable().optional()`
2. If any field already exists with stricter constraints (e.g. `.positive()`), leave it. The objective is "preserve canonical CurrencyLineItem shape end-to-end" — not loosen validation.
3. Do NOT add fields to the schema's TOP level (the outer object `{ invoiceId, accountSlug, lines: [...] }` is unchanged; only the per-row sub-schema may grow).
4. Run `pnpm --filter web typecheck`. Confirm no type drift downstream (the action body in Task 2 will consume the new fields; client code already emits them).
  </action>
  <verify>
    <automated>cd /Users/sanjeevkumar/apps/node-apps/trizel-ai && grep -E "currency_code|original_amount|converted_amount|exchange_rate|exchange_rate_formula" apps/web/app/home/\[account\]/invoices/_lib/schemas/invoice-edit.schema.ts | wc -l | grep -E "^[5-9]|^[1-9][0-9]" && pnpm --filter web typecheck</automated>
  </verify>
  <done>
    - `UpdateInvoiceMultiCurrencySchema` per-row sub-schema declares ALL of: `currency_code`, `original_amount`, `converted_amount`, `exchange_rate`, `exchange_rate_formula`.
    - An optional/nullable `id` field exists on the per-row schema.
    - `pnpm --filter web typecheck` succeeds with the new fields surface-typed in the action's `data.lines[number]` type.
  </done>
</task>

<task type="auto">
  <name>Task 2: Rewrite updateInvoiceMultiCurrencyAction to write to extracted_data.line_items</name>
  <read_first>
    - apps/web/app/home/[account]/invoices/_lib/server/invoice-edit-actions.ts (lines 720-765 — applyJsonbSectionUpdate spread semantics; lines 585-693 — Plan 50-13 dual-write reference; lines 922-938 — the current broken action; line 302 — Plan 50-13 audit table_name precedent for the JSONB line_items convention)
    - apps/web/app/home/[account]/invoices/_lib/schemas/invoice-edit.schema.ts (Task 1 output)
    - apps/web/app/home/[account]/invoices/[id]/_components/multi-currency-line-items.tsx (lines 199-209 — client payload contract)
    - .planning/phases/50-editable-invoice-detail-fields/50-CONTEXT.md `<followups>` Plan 50-17 (single-write decision)
    - .planning/phases/50-editable-invoice-detail-fields/50-PATTERNS.md (note: 50-PATTERNS.md does NOT document a JSONB single-write / dual-write pattern as of this revision — Plan 50-13's pattern is captured only in 50-13-SUMMARY.md and inline at invoice-edit-actions.ts:585-693. This plan reuses that inline precedent.)
  </read_first>
  <action>
1. Locate `updateInvoiceMultiCurrencyAction` at lines 922-938. Replace the ENTIRE action body (between `enhanceAction(` and the closing `);`) with the implementation below. Do NOT call `applyJsonbSectionUpdate` — that helper does object spread merge, which is wrong for an array key.

   Magic-string note: the string `'invoices_extracted_data.line_items'` used in the `tableName` audit field below MUST match the value used by Plan 50-13's `updateInvoiceLineItemsAction` dual-write at `apps/web/app/home/[account]/invoices/_lib/server/invoice-edit-actions.ts:302` (the `writeUserCorrectionAudit` call inside the line-items action) AND the value emitted by `applyJsonbSectionUpdate` (line 758: `tableName: \`invoices_extracted_data.${sectionKey}\``) for any future `sectionKey === 'line_items'` consumer. Changing this convention would require re-auditing Plan 50-13's already-shipped rows — out of scope here. Verify with: `grep -n "invoices_extracted_data" apps/web/app/home/\[account\]/invoices/_lib/server/invoice-edit-actions.ts` (must return at least the existing 50-13 audit write and the helper interpolation site).

   ```typescript
   export const updateInvoiceMultiCurrencyAction = enhanceAction(
     async function (data, user) {
       const client = getSupabaseServerClient();
       const invoice = await gateInvoiceEdit(client, user.id, data.invoiceId);

       // Plan 50-17 — write target is extracted_data.line_items (the JSONB
       // key the UI reads via invoice-detail-view-client.tsx:1562). The
       // legacy multi_currency_line_items key is no longer written; it had
       // no real consumers and was the root cause of the "save reports
       // success but edit disappears" UAT regression.
       //
       // Concurrency: this action and updateInvoiceLineItemsAction both
       // read-modify-write on invoices.extracted_data.line_items. Phase 50
       // CONTEXT.md accepts last-write-wins (no concurrent-edit locking).
       // Threat T-50-17-02 documented as accepted.
       const existingExtracted =
         (invoice.extracted_data as Record<string, unknown> | null) ?? {};
       const oldLinesRaw = (existingExtracted as { line_items?: unknown })
         .line_items;
       const oldLines: Record<string, unknown>[] = Array.isArray(oldLinesRaw)
         ? (oldLinesRaw as Record<string, unknown>[])
         : [];

       // Build the new line_items array from the payload. Preserve every
       // per-row enhanced field; if the row roundtripped an id, keep it.
       const newLines = data.lines.map((l) => {
         const row: Record<string, unknown> = {
           description: l.description,
           quantity: l.quantity,
           rate: l.rate,
           amount: l.amount,
           currency_code: l.currency_code,
           original_amount: l.original_amount ?? null,
           converted_amount: l.converted_amount ?? null,
           exchange_rate: l.exchange_rate ?? null,
           exchange_rate_formula: l.exchange_rate_formula ?? null,
         };
         const maybeId = (l as { id?: unknown }).id;
         if (typeof maybeId === 'string' && maybeId.length > 0) {
           row.id = maybeId;
         }
         return row;
       });

       // Array-level diff — emit a single 'lines' audit row when the
       // serialized array changes. This matches the previous action's
       // diffKeys: ['lines'] so correctedFields['lines'] keeps lighting up.
       const oldSerialized = JSON.stringify(oldLines);
       const newSerialized = JSON.stringify(newLines);
       const changedFieldCount = oldSerialized === newSerialized ? 0 : 1;

       if (changedFieldCount > 0) {
         const mergedExtracted = {
           ...existingExtracted,
           line_items: newLines,
         };
         const updateRes = (await client
           .from('invoices')
           .update({
             extracted_data: mergedExtracted as unknown as never,
             updated_by: user.id,
           })
           .eq('id', data.invoiceId)) as { error: { message: string } | null };
         if (updateRes?.error) {
           throw new Error(
             `Failed to update multi-currency line items: ${updateRes.error.message}`,
           );
         }

         await writeUserCorrectionAudit(client, {
           invoiceId: data.invoiceId,
           // Magic-string MUST match the Plan 50-13 / applyJsonbSectionUpdate
           // convention (see read_first note above and the grep verification).
           tableName: 'invoices_extracted_data.line_items',
           recordId: data.invoiceId,
           userId: user.id,
           changes: [
             {
               field: 'lines',
               oldValue: oldLines,
               newValue: newLines,
             },
           ],
         });
       }

       await rerunValidationSafe(client, data.invoiceId, invoice.account_id);
       revalidatePath(`/home/[account]/invoices/${data.invoiceId}`);
       return { success: true as const, changedFieldCount };
     },
     { auth: true, schema: UpdateInvoiceMultiCurrencySchema },
   );
   ```
2. The `applyJsonbSectionUpdate` helper at lines 720-765 stays untouched — it is still correct for the 5 OBJECT-shaped JSONB sections (tax, voyage, container, exchange, route).
3. Confirm by grep that no remaining write call references `multi_currency_line_items`:
   - `grep -n "multi_currency_line_items" apps/web/app/home/\[account\]/invoices/_lib/server/invoice-edit-actions.ts` should return ZERO matches (or only inside a comment explaining why the key was retired).
4. Run `pnpm --filter web typecheck`.
  </action>
  <verify>
    <automated>cd /Users/sanjeevkumar/apps/node-apps/trizel-ai && grep -q "Plan 50-17" apps/web/app/home/\[account\]/invoices/_lib/server/invoice-edit-actions.ts && grep -q "line_items: newLines" apps/web/app/home/\[account\]/invoices/_lib/server/invoice-edit-actions.ts && (grep -nE "sectionKey:\s*'multi_currency_line_items'" apps/web/app/home/\[account\]/invoices/_lib/server/invoice-edit-actions.ts ; test $? -eq 1) && grep -n "invoices_extracted_data" apps/web/app/home/\[account\]/invoices/_lib/server/invoice-edit-actions.ts && pnpm --filter web typecheck</automated>
  </verify>
  <done>
    - `updateInvoiceMultiCurrencyAction` no longer calls `applyJsonbSectionUpdate`.
    - The action body contains `line_items: newLines` inside the JSONB merge.
    - The audit `tableName` is exactly the string `'invoices_extracted_data.line_items'` — matching the 50-13 / applyJsonbSectionUpdate convention.
    - `grep -n "sectionKey: 'multi_currency_line_items'" apps/web/app/home/\[account\]/invoices/_lib/server/invoice-edit-actions.ts` returns ZERO matches.
    - `pnpm --filter web typecheck` succeeds.
    - The action still calls `rerunValidationSafe` (Plan 50-15 restored body works post-edit because the validation service is now read-only on `invoice_line_items`).
  </done>
</task>

<task type="auto">
  <name>Task 3: Remove the stale multi_currency_line_items reader from the client component</name>
  <read_first>
    - apps/web/app/home/[account]/invoices/[id]/_components/multi-currency-line-items.tsx (lines 160-185 — the CardTitle block with two CorrectedFieldBadge readers, one for 'lines' and one for the zombie 'multi_currency_line_items' key)
  </read_first>
  <files>apps/web/app/home/[account]/invoices/[id]/_components/multi-currency-line-items.tsx</files>
  <action>
1. Locate lines 174-179 — the dead `correctedFields['multi_currency_line_items']` lookup:
   ```tsx
   {correctedFields['multi_currency_line_items'] && (
     <CorrectedFieldBadge
       fieldName="multi_currency_line_items"
       userEmail={correctedFields['multi_currency_line_items']!.userEmail}
       timestamp={correctedFields['multi_currency_line_items']!.timestamp}
     />
   )}
   ```
2. Delete this 6-line block entirely. The lookup at lines 167-173 for `correctedFields['lines']` is the canonical badge — it stays. After deletion, the CardTitle should look like:
   ```tsx
   <CardTitle className="dark:text-slate-100 flex items-center">
     <span>Multi-Currency Breakdown</span>
     {correctedFields['lines'] && (
       <CorrectedFieldBadge
         fieldName="lines"
         userEmail={correctedFields['lines']!.userEmail}
         timestamp={correctedFields['lines']!.timestamp}
       />
     )}
   </CardTitle>
   ```
3. Add a short JSDoc comment above the CardTitle (or as a code comment near the badge) noting: `// Plan 50-17 — multi_currency_line_items audit-trail key was retired. The action now writes audit rows under field='lines' (matching extracted_data.line_items writes).`
4. Verify no other code in the file or in other files references `correctedFields['multi_currency_line_items']`:
   - `grep -rn "correctedFields\\[.multi_currency_line_items" apps/web/app/home/\[account\]/invoices/` should return ZERO matches.
5. Run `pnpm --filter web typecheck`.
  </action>
  <verify>
    <automated>cd /Users/sanjeevkumar/apps/node-apps/trizel-ai && (grep -rn "correctedFields\['multi_currency_line_items'\]" apps/web/app/home/\[account\]/invoices/ ; test $? -eq 1) && pnpm --filter web typecheck</automated>
  </verify>
  <done>
    - `multi-currency-line-items.tsx` no longer references `correctedFields['multi_currency_line_items']`.
    - Plan 50-17 explanation comment is present near the surviving `correctedFields['lines']` badge.
    - `pnpm --filter web typecheck` succeeds.
    - The component still renders the badge when `correctedFields['lines']` is set (canonical audit-trail key).
  </done>
</task>

<task type="auto" tdd="true">
  <name>Task 4: Integration test — write target matches read source</name>
  <read_first>
    - apps/web/app/home/[account]/invoices/_lib/server/__tests__/invoice-edit-integration.test.ts (full file — Plan 50-16 MUST have landed first; it extended `buildClient` to capture `extracted_data` writes and appended a `describe('updateInvoiceMultiCurrencyAction — legacy seed shape (Plan 50-16)', ...)` block. Re-grep the file for the last top-level `});` before appending — LINE NUMBERS WILL HAVE SHIFTED from when this plan was originally drafted)
    - apps/web/app/home/[account]/invoices/_lib/server/invoice-edit-actions.ts (Task 2 output — the rewritten action)
    - apps/web/app/home/[account]/invoices/[id]/_components/invoice-detail-view-client.tsx (line 1562 — to document in the test comment that the read site reads `extracted_data.line_items`)
  </read_first>
  <behavior>
    - New `describe` block: `'updateInvoiceMultiCurrencyAction — JSONB key alignment (Plan 50-17)'`.
    - Test 1 ('writes to extracted_data.line_items, not multi_currency_line_items'): given an invoice with no prior multi-currency lines; call the action with a 2-row payload (EUR + PLN); inspect the captured `extracted_data` update payload; assert `payload.extracted_data.line_items` has 2 elements with the expected `rate`, `amount`, `currency_code`, `exchange_rate` values; assert `payload.extracted_data.multi_currency_line_items` is `undefined` (the key is NOT written).
    - Test 2 ('preserves per-row enhanced fields'): payload includes `exchange_rate`, `exchange_rate_formula`, `original_amount`, `converted_amount`; assert these survive into the written JSONB row-for-row.
    - Test 3 ('audit row uses field=lines'): assert that exactly one row is inserted into `invoice_audit_trail` with `is_user_correction = true`, `table_name = 'invoices_extracted_data.line_items'`, and the `changed_data.field === 'lines'`.
    - Test 4 ('no-op when payload equals current state'): given an invoice whose `extracted_data.line_items` already contains identical content; call the action with the same payload; assert ZERO writes to invoices.extracted_data and ZERO audit rows.
  </behavior>
  <files>apps/web/app/home/[account]/invoices/_lib/server/__tests__/invoice-edit-integration.test.ts</files>
  <action>
**IMPORTANT — Plan 50-16 must have landed first.** The `depends_on: ["16"]` in this plan's frontmatter enforces wave ordering. Before appending the new `describe(...)` block, **re-grep** the file for the current last top-level `});` — Plan 50-16's appended block has shifted the line numbers from when this plan was originally drafted. Do NOT trust historical line references; locate the insertion point dynamically.

Plan 50-16 has also already extended `buildClient` to record `extracted_data` writes (Plan 50-16 Task 4 step 3). This plan REUSES that extension as-is. If for any reason the harness extension is missing (50-16 did not ship), STOP and re-coordinate with the orchestrator — do not double-extend.

1. Open `invoice-edit-integration.test.ts`. Find the imports at the top and add (next to other action imports):
   ```typescript
   import { updateInvoiceMultiCurrencyAction } from '../invoice-edit-actions';
   ```
   (If already imported, leave as-is.)
2. Append the following `describe` block AFTER all existing test blocks (including Plan 50-16's appended block — search for the last `});` at top level and insert below it):
   ```typescript
   describe('updateInvoiceMultiCurrencyAction — JSONB key alignment (Plan 50-17)', () => {
     const SAMPLE_LINES = [
       {
         description: 'Customs Handling Fee',
         quantity: 1,
         rate: 40,
         amount: 40,
         currency_code: 'EUR',
         original_amount: 40,
         converted_amount: 40,
         exchange_rate: 1,
         exchange_rate_formula: '40 EUR × 1 = 40 EUR',
       },
       {
         description: 'PLN Charge',
         quantity: 1,
         rate: 169.64,
         amount: 169.64,
         currency_code: 'PLN',
         original_amount: 169.64,
         converted_amount: 40,
         exchange_rate: 4.241,
         exchange_rate_formula: '169.64 PLN × 0.2358 = 40 EUR',
       },
     ];

     it('writes to extracted_data.line_items, NOT multi_currency_line_items', async () => {
       const { client, calls } = buildClient({
         invoice: { ...BASE_INVOICE, extracted_data: { currency: 'EUR' } },
       });
       setClient(client);

       await updateInvoiceMultiCurrencyAction({
         invoiceId: INVOICE_ID,
         accountSlug: 'integ-acct',
         lines: SAMPLE_LINES,
       });

       const jsonbWrite = calls.invoiceUpdate.find(
         (u: { payload: Record<string, unknown> }) =>
           u.payload && 'extracted_data' in u.payload,
       );
       expect(jsonbWrite).toBeDefined();
       const extracted = jsonbWrite!.payload.extracted_data as Record<string, unknown>;
       // CORRECT key is written:
       const writtenLines = extracted.line_items as Array<Record<string, unknown>>;
       expect(writtenLines).toHaveLength(2);
       expect(writtenLines[0]!.rate).toBe(40);
       expect(writtenLines[0]!.currency_code).toBe('EUR');
       expect(writtenLines[1]!.rate).toBe(169.64);
       expect(writtenLines[1]!.currency_code).toBe('PLN');
       // ZOMBIE key is NOT written:
       expect(extracted.multi_currency_line_items).toBeUndefined();
     });

     it('preserves per-row enhanced fields (exchange_rate, converted_amount, exchange_rate_formula)', async () => {
       const { client, calls } = buildClient({
         invoice: { ...BASE_INVOICE, extracted_data: { currency: 'EUR' } },
       });
       setClient(client);

       await updateInvoiceMultiCurrencyAction({
         invoiceId: INVOICE_ID,
         accountSlug: 'integ-acct',
         lines: SAMPLE_LINES,
       });

       const jsonbWrite = calls.invoiceUpdate.find(
         (u: { payload: Record<string, unknown> }) =>
           u.payload && 'extracted_data' in u.payload,
       );
       const writtenLines = (jsonbWrite!.payload.extracted_data as { line_items: Array<Record<string, unknown>> }).line_items;
       expect(writtenLines[1]!.exchange_rate).toBe(4.241);
       expect(writtenLines[1]!.converted_amount).toBe(40);
       expect(writtenLines[1]!.exchange_rate_formula).toBe('169.64 PLN × 0.2358 = 40 EUR');
       expect(writtenLines[1]!.original_amount).toBe(169.64);
     });

     it('writes an audit row with field=lines (table_name=invoices_extracted_data.line_items)', async () => {
       const { client, calls } = buildClient({
         invoice: { ...BASE_INVOICE, extracted_data: { currency: 'EUR' } },
       });
       setClient(client);

       await updateInvoiceMultiCurrencyAction({
         invoiceId: INVOICE_ID,
         accountSlug: 'integ-acct',
         lines: SAMPLE_LINES,
       });

       const auditBatch = calls.auditInserts.find((rows: Array<Record<string, unknown>>) =>
         rows.some((r) => (r.changed_data as { field?: string })?.field === 'lines'),
       );
       expect(auditBatch).toBeDefined();
       const linesRow = auditBatch!.find(
         (r: Record<string, unknown>) =>
           (r.changed_data as { field?: string })?.field === 'lines',
       )!;
       expect(linesRow.is_user_correction).toBe(true);
       expect(linesRow.table_name).toBe('invoices_extracted_data.line_items');
       expect((linesRow.changed_data as { field: string }).field).toBe('lines');
     });

     it('is a no-op when the payload equals the existing state', async () => {
       const { client, calls } = buildClient({
         invoice: {
           ...BASE_INVOICE,
           extracted_data: { currency: 'EUR', line_items: SAMPLE_LINES },
         },
       });
       setClient(client);

       const result = await updateInvoiceMultiCurrencyAction({
         invoiceId: INVOICE_ID,
         accountSlug: 'integ-acct',
         lines: SAMPLE_LINES,
       });

       expect(result.changedFieldCount).toBe(0);
       const jsonbWrites = calls.invoiceUpdate.filter(
         (u: { payload: Record<string, unknown> }) =>
           u.payload && 'extracted_data' in u.payload,
       );
       expect(jsonbWrites).toHaveLength(0);
       const linesAudits = calls.auditInserts
         .flat()
         .filter(
           (r: Record<string, unknown>) =>
             (r.changed_data as { field?: string })?.field === 'lines',
         );
       expect(linesAudits).toHaveLength(0);
     });
   });
   ```
3. The tests rely on the existing `buildClient` harness extended by Plan 50-16 (which already captures `calls.invoiceUpdate` payloads including `extracted_data`, and `calls.auditInserts`). Do NOT re-extend the harness — verify the extension is present by grepping for `extracted_data` in the test file; the 50-16 captured-payload tap will already be there.
4. Run `pnpm --filter web test --run apps/web/app/home/\[account\]/invoices/_lib/server/__tests__/invoice-edit-integration.test.ts`.
  </action>
  <verify>
    <automated>cd /Users/sanjeevkumar/apps/node-apps/trizel-ai && grep -q "Plan 50-17" apps/web/app/home/\[account\]/invoices/_lib/server/__tests__/invoice-edit-integration.test.ts && grep -q "Plan 50-16" apps/web/app/home/\[account\]/invoices/_lib/server/__tests__/invoice-edit-integration.test.ts && pnpm --filter web test --run apps/web/app/home/\[account\]/invoices/_lib/server/__tests__/invoice-edit-integration.test.ts</automated>
  </verify>
  <done>
    - `invoice-edit-integration.test.ts` contains a new `describe('updateInvoiceMultiCurrencyAction — JSONB key alignment (Plan 50-17)', ...)` block, appended below Plan 50-16's block.
    - 4 `it(...)` cases as listed in `<behavior>`.
    - The first test asserts `extracted.multi_currency_line_items` is `undefined` AND `extracted.line_items` has the expected rows.
    - The full integration suite exits 0.
    - The new tests would FAIL against the pre-Plan-50-17 action (verifiable by mental review: pre-fix, `payload.extracted_data.multi_currency_line_items` would be present and `extracted.line_items` would be absent).
    - The `buildClient` harness was NOT modified by this plan (Plan 50-16's extension is reused as-is).
  </done>
</task>

<task type="auto">
  <name>Task 5: Final gate — full test suite + typecheck + lint + manual smoke note</name>
  <read_first>
    - apps/web/app/home/[account]/invoices/_lib/server/invoice-edit-actions.ts (Task 2 output)
    - apps/web/app/home/[account]/invoices/_lib/schemas/invoice-edit.schema.ts (Task 1 output)
    - apps/web/app/home/[account]/invoices/[id]/_components/multi-currency-line-items.tsx (Task 3 output)
    - apps/web/app/home/[account]/invoices/_lib/server/__tests__/invoice-edit-integration.test.ts (Task 4 output)
  </read_first>
  <files>(no file changes — verification only)</files>
  <action>
1. `pnpm typecheck` from repo root. Resolve any drift in the action's `data.lines` typing if the schema was extended in Task 1.
2. `pnpm --filter web test --run apps/web/app/home/\[account\]/invoices/` — full invoices test suite passes (the 4 new Plan 50-17 tests + the untouched Plan 50-13 tests on `updateInvoiceLineItemsAction` dual-write; the regular line-items tests MUST still pass — interaction-by-design between the two actions).
3. `pnpm lint` from repo root.
4. Manual smoke (optional pre-PR): on a local dev server, open an invoice with multi-currency line items (e.g. invoice `bd37addc-44d4-41df-97ae-4b0b1c4cbe18` from `50-UAT.md` Test 4); edit a multi-currency line's `rate` or `currency_code`; click save; refresh; observe the edit is now visible (was invisible pre-Plan-50-17).
5. Document in the SUMMARY that this plan does NOT touch existing `multi_currency_line_items` JSONB data in production — the key is harmless dead data after this plan ships. A future cleanup migration could strip it, but it is explicitly out of scope here (no production data migration without an explicit user request).
  </action>
  <verify>
    <automated>cd /Users/sanjeevkumar/apps/node-apps/trizel-ai && pnpm typecheck && pnpm --filter web test --run apps/web/app/home/\[account\]/invoices/ && pnpm lint</automated>
  </verify>
  <done>
    - `pnpm typecheck` exits 0.
    - `pnpm --filter web test --run apps/web/app/home/[account]/invoices/` exits 0 with the 4 new Plan 50-17 tests green AND every pre-existing test still green (no regression on Plan 50-13 dual-write).
    - `pnpm lint` exits 0.
    - The `multi_currency_line_items` JSONB key is no longer written by any code path.
    - Audit-trail badge uses canonical `lines` field name on the multi-currency UI.
  </done>
</task>

</tasks>

<verification>
After all 5 tasks land (Wave 10, depends_on Plan 50-16 Wave 9):

1. `grep -nE "sectionKey:\\s*'multi_currency_line_items'" apps/web/app/home/\[account\]/invoices/_lib/server/invoice-edit-actions.ts` → ZERO matches.
2. `grep -q "line_items: newLines" apps/web/app/home/\[account\]/invoices/_lib/server/invoice-edit-actions.ts` → at least 1 match.
3. `grep -rn "correctedFields\\['multi_currency_line_items'\\]" apps/web/app/home/\[account\]/invoices/` → ZERO matches.
4. `grep -n "'invoices_extracted_data.line_items'" apps/web/app/home/\[account\]/invoices/_lib/server/invoice-edit-actions.ts` → at least 1 match (the new Plan 50-17 audit write; the existing 50-13 / applyJsonbSectionUpdate convention is also confirmed by the broader `grep -n "invoices_extracted_data"` check in Task 2 verify).
5. `pnpm --filter web test --run apps/web/app/home/\[account\]/invoices/_lib/server/__tests__/invoice-edit-integration.test.ts` → all 4 new Plan 50-17 tests pass + Plan 50-13 tests still pass + Plan 50-16 tests still pass.
6. `pnpm typecheck && pnpm lint` green.
7. Manual smoke on a multi-currency invoice: save, refresh, edit visible.
</verification>

<success_criteria>
- `updateInvoiceMultiCurrencyAction` writes to the JSONB key the UI reads from (`extracted_data.line_items`).
- The zombie `multi_currency_line_items` JSONB key is no longer written by any code path.
- All per-row enhanced fields (currency_code, original_amount, converted_amount, exchange_rate, exchange_rate_formula) survive the save round-trip.
- Audit-trail badge derivation uses `correctedFields['lines']` (canonical) exclusively; the stale `correctedFields['multi_currency_line_items']` reader is gone.
- The new integration test would FAIL pre-fix and PASS post-fix — locking the contract in.
- No regression on Plan 50-13's `updateInvoiceLineItemsAction` dual-write (the two actions co-exist on the same JSONB key with accepted last-write-wins semantics per T-50-17-02).
- No production data migration; existing rows with the legacy `multi_currency_line_items` key remain (harmless dead data).
</success_criteria>

<output>
After completion, create `.planning/phases/50-editable-invoice-detail-fields/50-17-SUMMARY.md` per the standard summary template, including:
- The rewritten `updateInvoiceMultiCurrencyAction` body (key snippets showing the new merge target).
- Confirmation that `grep -n "sectionKey: 'multi_currency_line_items'"` returns ZERO matches.
- Schema changes (if any) made in Task 1.
- The deleted `correctedFields['multi_currency_line_items']` block snippet (before/after).
- The 4 new test case names + their JSONB key assertions.
- A note that existing production rows with `extracted_data.multi_currency_line_items` keys are NOT migrated (harmless dead data; not the user's concern post-fix).
</output>
</content>
</invoke>