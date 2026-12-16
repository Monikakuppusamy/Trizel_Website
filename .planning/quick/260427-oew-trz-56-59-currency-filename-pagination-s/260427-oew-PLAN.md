---
id: 260427-oew
title: "TRZ-56/57/58/59 — currency code on totals, filename on detail, preview pagination, sticky action bar"
status: ready
mode: quick
created: 2026-04-27
branch: feat/trz13-multi-po-upload
scope:
  allow_migrations: true
tags:
  - bugfix
  - purchase-orders
  - multi-po-upload
  - i18n
  - rpc
---

<objective>
Four bugs on the multi-PO upload feature, all on `feat/trz13-multi-po-upload`.

- **TRZ-56** Render currency code prefix on PO line item table values (unit price, total per line, section total). Currency lives on `purchase_orders.currency` (added by `20260421090900_trz13_po_upload_schema.sql`). Plumb it from `getPurchaseOrderForReview` → `PoDetailClient` → `PoLineItemsSection`. No new tenant default plumbing — fall back to `'—'` when null.
- **TRZ-57** PO detail page "File" field shows `—`. Column `purchase_orders.raw_file_name` already exists (schema:70 line 43). The RPC currently never writes it (TRZ-13 D-09 explicitly held it NULL on both INSERT and UPDATE). Fix is purely: capture filename in upload-page → thread through `confirmPoUploadAction` → `confirmPoUpload` → `p_po` jsonb → patch `confirm_po_upload_one` to write `raw_file_name` on INSERT *and* UPDATE (Option B — latest upload wins). Update schema mirror at `76-purchase-orders-bulk-upload-rpc.sql`. Migration needed (user runs all supabase commands per project memory).
- **TRZ-58** Preview table needs pinned-errors-on-top + 25-per-page pagination on the ready section. Pure `po-preview-table.tsx` change. Errored POs render in a separate, non-paginated section above; ready POs paginate.
- **TRZ-59** Make the Cancel / Confirm Upload action bar sticky to the viewport bottom on the preview screen. Pure CSS — `sticky bottom-0 bg-background/95 ...`. No layout blocker — `PageBody` is `flex flex-col flex-1` with no `overflow-hidden` ancestor.

Four atomic commits, one per bug, in order TRZ-56 → 57 → 58 → 59. Order is convenience — tasks are independent.
</objective>

<exploration_findings>

### Bug TRZ-56 — currency plumbing

- Schema: `currency varchar(10)` exists on `public.purchase_orders` via migration `20260421090900_trz13_po_upload_schema.sql:13`. Schema mirror `70-purchase-orders-core.sql` does NOT list it (mirror lags), but it IS persisted by the RPC — see `76-purchase-orders-bulk-upload-rpc.sql:51` and `apps/web/app/home/[account]/purchase-orders/_lib/server/po-upload-actions.ts:709` (`p_po.currency`).
- The detail loader `getPurchaseOrderForReview` at `po-queries.ts:61-92` does NOT currently select `currency`. The `PoForReview` type at `po-queries.ts:35-45` does NOT include it.
- `<PoLineItemsSection />` at `po-line-items-section.tsx:29` takes `lineItems` only — no currency prop. Its formatter at line 11 is `Intl.NumberFormat('en-AU')` *without* `style: 'currency'` (deliberate — currency input is free-form, not strictly ISO-4217 per upload validation D-12).
- `<PoDetailClient />` at `po-detail-client.tsx:22` already destructures `po`, so plumbing one prop down is trivial.
- **Decision:** add `currency` to `PoForReview` + the SELECT list, drill it through `PoDetailClient` → `PoLineItemsSection`. Render `${currency} ${formatted}` with fallback to bare formatted value when currency is null. Do NOT use `Intl.NumberFormat({ style: 'currency' })` — non-ISO codes (e.g. `'US Dollar'`) would throw `RangeError`. Inline string concatenation is the right fit because the upload pipeline (D-12 in `po-upload-actions.ts`) accepts free-form currency tokens.
- No existing project formatter is the right shape: `apps/web/lib/utils/format.ts:1-8` rounds to integer fraction digits and uses Intl currency style. `packages/shared/src/utils.ts:12-23` also uses Intl currency style. Inline format in `po-line-items-section.tsx` (existing pattern).

### Bug TRZ-57 — filename plumbing + RPC patch

- Column `raw_file_name varchar(500)` exists at `70-purchase-orders-core.sql:43`. NO new column needed.
- RPC `confirm_po_upload_one` at `76-purchase-orders-bulk-upload-rpc.sql` does NOT write `raw_file_name` on INSERT (line 44-69 — column not in INSERT list) and explicitly does NOT touch it on UPDATE (line 73-80 + comment in `20260427210751_fix_po_upload_rpc_line_items_table.sql:121-122`: "NEVER touch ... raw_file_url, raw_file_name").
- Filename is captured client-side in `po-upload-page.tsx:125` via `setCurrentFile(file)` — `currentFile.name` is available.
- `parsePoUploadAction` (the parse server action) does NOT need the filename — it only reads buffer bytes. The filename only matters at confirm time.
- `confirmPoUploadAction` at `po-upload-page-actions.ts:202-205` takes `{ accountId, pos }`. Add a third field `rawFileName?: string`. Schema validation: `z.string().max(500).optional()`.
- `confirmPoUpload` (pure function) at `po-upload-actions.ts:674` takes `(client, pos, accountId, userId)`. Add a 5th param `rawFileName: string | null` and inject into the `p_po` jsonb at line 703-712. Field key: `raw_file_name`.
- The RPC patch must:
  - Add `raw_file_name` to the INSERT column list and `p_po->>'raw_file_name'` to the VALUES list.
  - Add `raw_file_name = p_po->>'raw_file_name'` to the UPDATE SET list.
- **Option chosen for UPDATE branch: Option B (latest upload wins).** Rationale: TRZ-57 is filed because the user expects the "File" field on detail to be useful — they want to see *what file produced the current PO row*. Option A (preserve original filename on UPDATE) makes the field stale; an Excel-driven re-upload from `latest_file.xlsx` would still display the old filename, which contradicts user intent. Document this in the migration header and the schema mirror header.

### Bug TRZ-58 — pagination + pinned errors

- `po-preview-table.tsx:31` renders `pos.map(...)` straight through, no pagination.
- Existing pattern in `po-preview-table.tsx:106-107` already partitions row state by `isErrored` (per row inside the loop), but the rendering order is just file order — errored rows are interleaved.
- No reusable pagination component in `packages/ui/src/shadcn/`. Inline pagination state with `useState<number>(1)` + `Math.ceil(ready.length / PAGE_SIZE)` is the right fit.
- **Page size constant: `25`.** Reasonable for a single-screen view; matches D-09's stat-card density. No "rows per page" selector — overkill.
- Partition: `errored = pos.filter(p => p.errors.length > 0)`, `ready = pos.filter(p => p.errors.length === 0)`. Errored renders first as one fixed (non-paginated) block — they MUST be visible because they block confirm. Ready renders below in paged chunks.
- Pagination controls: Prev / Page X of Y / Next, only visible when `ready.length > PAGE_SIZE`. Buttons are `Button variant="outline" size="sm"`.
- The orphan PO (`po_number === '__no_po__'`) always carries errors per Phase 39 D-14, so it lands in the errored section automatically — no special-casing needed.

### Bug TRZ-59 — sticky action bar

- Action bar lives at `po-upload-page.tsx:331-371` (the `<div className="flex justify-end gap-3">` block).
- `<PageBody>` at `packages/ui/src/makerkit/page.tsx:111-119` uses `flex flex-col flex-1 lg:px-4` — no `overflow-hidden` ancestor that would break sticky positioning.
- The container above (`page.tsx:39`) is `flex min-w-0 flex-1 overflow-x-clip` — `overflow-x-clip` does NOT block vertical sticky. Verified: sticky works on the y-axis when only x-overflow is clipped.
- **No layout blocker.** Apply `sticky bottom-0 z-10 -mx-4 lg:-mx-4 border-t bg-background/95 px-4 py-3 backdrop-blur supports-[backdrop-filter]:bg-background/80` to the action-bar div. The negative horizontal margin neutralizes `PageBody`'s `lg:px-4` so the sticky bar spans full width.
- Keep the helper text (`po-confirm-helper-text` at line 374-385) outside the sticky container — it's a sibling that scrolls with the table.

### Risks / non-issues

- The schema mirror `70-purchase-orders-core.sql` already defines `raw_file_name` (line 43); no mirror update needed for that column. The RPC mirror `76-purchase-orders-bulk-upload-rpc.sql` MUST be updated (Task T2 step 4).
- TypeGen via `pnpm supabase:web:typegen` will refresh the RPC signature in `database.ts`. The new field on `p_po` jsonb is *not* in the typed signature (jsonb is `Json`), so no type re-cast is needed — but the TS payload at `po-upload-actions.ts:703` adds a key, which Supabase JS accepts because `Json` is a recursive type alias.
- `formatBytes` in `po-upload-page.tsx:38` is unrelated — left alone.

</exploration_findings>

<task id="T1" issue="TRZ-56" type="auto">
  <name>T1 — Display currency code on PO line items totals</name>
  <files>
    apps/web/app/home/[account]/purchase-orders/_lib/server/po-queries.ts,
    apps/web/app/home/[account]/purchase-orders/_components/po-detail-client.tsx,
    apps/web/app/home/[account]/purchase-orders/_components/po-line-items-section.tsx
  </files>
  <action>
**Step 1 — Plumb currency through the loader.**

In `po-queries.ts`:
- Add `currency: string | null` to the `PoForReview` type (line 35-45).
- Add `currency` to the SELECT list at line 70-72 (alongside `raw_file_name`).

**Step 2 — Drill the prop.**

In `po-detail-client.tsx`:
- Pass `currency={po.currency}` to `<PoLineItemsSection />` (line 68).

**Step 3 — Render currency prefix.**

In `po-line-items-section.tsx`:
- Add `currency: string | null` to `PoLineItemsSectionProps` (line 25-27).
- Replace the existing `formatCurrency(value: number | null): string` (line 16-19) with one that takes `currency`:
  ```ts
  function formatCurrency(value: number | null, currency: string | null): string {
    if (value === null) return '—';
    const formatted = currencyFormatter.format(value);
    return currency ? `${currency} ${formatted}` : formatted;
  }
  ```
  (Keep `currencyFormatter` — `Intl.NumberFormat('en-AU', { minimumFractionDigits: 2, maximumFractionDigits: 2 })` — unchanged. Do NOT switch to `style: 'currency'`; non-ISO codes throw RangeError, and the upload pipeline accepts free-form currency tokens per D-12.)
- Update both call sites (line 151 unit price, line 154 line-total) to pass `currency`.
- Update the section-total row (line 162) and the section-header total (line 96) to render `currency ? \`${currency} ${currencyFormatter.format(sectionTotal)}\` : currencyFormatter.format(sectionTotal)`.

No i18n changes needed — currency code is data, not copy.
  </action>
  <verify>
    <automated>pnpm --filter web typecheck</automated>
    Manual sanity: navigate to a PO detail page for an uploaded PO with `currency = 'AUD'`. The unit price column reads `AUD 1,320.00` instead of `1,320.00`. Section total and grand total also show `AUD ...`. For a PO with `currency = NULL`, values render as bare `1,320.00`.
  </verify>
  <done>
    - `PoForReview` has `currency: string | null`.
    - `getPurchaseOrderForReview` SELECT includes `currency`.
    - `PoDetailClient` passes `currency` to `PoLineItemsSection`.
    - All four numeric cells (unit price, line total, section total in header, section total in footer row) render with currency prefix when present, bare number when null.
    - `pnpm --filter web typecheck` passes.
  </done>
</task>

<task id="T2" issue="TRZ-57" type="auto">
  <name>T2 — Persist raw_file_name on PO upload (RPC + plumbing)</name>
  <files>
    apps/web/app/home/[account]/purchase-orders/_components/po-upload-page.tsx,
    apps/web/app/home/[account]/purchase-orders/_lib/server/po-upload-page-actions.ts,
    apps/web/app/home/[account]/purchase-orders/_lib/server/po-upload-actions.ts,
    apps/web/supabase/migrations/[NEW]_add_raw_file_name_to_po_upload_rpc.sql,
    apps/web/supabase/schemas/76-purchase-orders-bulk-upload-rpc.sql
  </files>
  <action>
**Decision recap (Option B):** the RPC writes `raw_file_name` on BOTH insert and update branches. Latest upload wins.

**Step 1 — Client: thread `currentFile.name` to `confirmPoUploadAction`.**

In `po-upload-page.tsx`, inside `handleConfirm` (line 209-247):
- Add `rawFileName: currentFile?.name ?? null` to the `confirmPoUploadAction` payload at line 211-214.

**Step 2 — Server-action wrapper: extend the schema.**

In `po-upload-page-actions.ts`:
- Update `ConfirmPoUploadSchema` at line 202-205 to:
  ```ts
  const ConfirmPoUploadSchema = z.object({
    accountId: z.string().uuid(),
    pos: z.array(parsedPoSchema).min(1),
    rawFileName: z.string().min(1).max(500).nullable().optional(),
  });
  ```
- Update the action body at line 238-287 to destructure `rawFileName` and forward to `confirmPoUpload`:
  ```ts
  const result = await confirmPoUpload(client, pos as ParsedPo[], accountId, user.id, rawFileName ?? null);
  ```

**Step 3 — Pure function: forward to RPC payload.**

In `po-upload-actions.ts`:
- Update `confirmPoUpload` signature at line 674-679 to add `rawFileName: string | null` as the 5th positional param. Update the doc block above (line 638-672) to mention the new param.
- Inside the loop at line 698-751, add `raw_file_name: rawFileName` to the `p_po` object at line 703-712 (alongside the existing 8 keys).
- Update tests at `_lib/server/__tests__/po-upload-actions.confirm.test.ts` to pass `rawFileName` (e.g. `'test.xlsx'` or `null`) as the new positional arg in every `confirmPoUpload(...)` call. The expected RPC payload assertions should include `raw_file_name: 'test.xlsx'` (or null) in the `p_po` object.

**Step 4 — Migration: patch the RPC body.**

PRESENT this command to the user (do NOT run it yourself, per project memory + CLAUDE.md):
```bash
pnpm --filter web supabase migration new add_raw_file_name_to_po_upload_rpc
```

Wait for the user to confirm the migration file was created. Read its path from the user's reply or by running `ls -1t apps/web/supabase/migrations/ | head -1`.

Write the migration body — header documents Option B and the file rationale, then `CREATE OR REPLACE FUNCTION public.confirm_po_upload_one` reusing the canonical body from `20260427210751_fix_po_upload_rpc_line_items_table.sql:68-172` with two edits:

  - INSERT branch: add `raw_file_name` to the column list and `p_po->>'raw_file_name'` to the VALUES list.
  - UPDATE branch: add `raw_file_name = p_po->>'raw_file_name'` to the SET list.

Header comment template:
```
-- TRZ-57: Persist raw_file_name on the PO upload RPC.
--
-- Quick task: 260427-oew
-- Branch:     feat/trz13-multi-po-upload
-- Apply:      Dev → QA → Prod via standard migration pipeline
--
-- Bug:
--   The "File" field on the PO detail page shows '—' for every uploaded PO.
--   purchase_orders.raw_file_name (schemas/70 line 43) was intentionally held
--   NULL by the prior RPC body (TRZ-13 Phase 41 D-09 + TRZ-48 fix migration
--   20260427210751_fix_po_upload_rpc_line_items_table.sql line 121-122).
--
-- Fix:
--   Patch confirm_po_upload_one so:
--     - INSERT branch writes raw_file_name from p_po->>'raw_file_name'
--     - UPDATE branch overwrites raw_file_name on every re-upload
--   This is Option B (latest upload wins). Rationale: the detail page's
--   "File" field is more useful when it reflects the most recent uploaded
--   filename — Option A (preserve original) would leave it stale.
--
-- All other RPC behavior preserved verbatim from
-- 20260427210751_fix_po_upload_rpc_line_items_table.sql.
```

After writing, PRESENT these two commands to the user:
```bash
pnpm --filter web supabase db push
pnpm supabase:web:typegen
```

Wait for confirmation each completed successfully. Do NOT run them yourself. See `<manual_checkpoints>` block.

**Step 5 — Schema mirror parity.**

Update `apps/web/supabase/schemas/76-purchase-orders-bulk-upload-rpc.sql` to match the new RPC body. Patch:
- INSERT block (line 44-68): add `raw_file_name` to the column list and `p_po->>'raw_file_name'` to the VALUES list.
- UPDATE block (line 73-80): add `raw_file_name = p_po->>'raw_file_name',` to the SET list.
- Header comment: append a "History" entry referencing this quick task and the new migration filename.

**Step 6 — PO detail page renders the new value automatically.**

`po-queries.ts:71` already SELECTs `raw_file_name`; `po-detail-client.tsx:53` already renders `{po.raw_file_name ?? '—'}`. No client change needed for display.
  </action>
  <verify>
    <automated>pnpm --filter web typecheck && pnpm --filter web test po-upload-actions.confirm</automated>
    Manual: upload a fresh PO file `lovisa-test-001.xlsx`, click Confirm, navigate to detail page → "File" field reads `lovisa-test-001.xlsx`. Re-upload the same PO from a renamed copy `lovisa-test-002.xlsx` → "File" updates to `lovisa-test-002.xlsx` (Option B verified).
  </verify>
  <done>
    - `confirmPoUploadAction` accepts `rawFileName` and validates it.
    - `confirmPoUpload` forwards `raw_file_name` into `p_po` jsonb.
    - Migration created, db push run, typegen run (all by user).
    - Schema mirror at `76-purchase-orders-bulk-upload-rpc.sql` includes `raw_file_name` on INSERT + UPDATE.
    - Existing tests updated to pass the new positional arg.
    - PO detail page "File" field reflects the latest uploaded filename.
    - `pnpm --filter web typecheck` passes.
  </done>
</task>

<task id="T3" issue="TRZ-58" type="auto">
  <name>T3 — Pin errored POs to top + paginate ready POs (page size 25)</name>
  <files>
    apps/web/app/home/[account]/purchase-orders/_components/po-preview-table.tsx,
    apps/web/public/locales/en/purchase-orders.json
  </files>
  <action>
Restructure `po-preview-table.tsx` to render two stacked sections:

**Step 1 — Partition.** Inside the component, before rendering, compute:
```ts
const PAGE_SIZE = 25;
const errored = pos.filter((p) => p.errors.length > 0);
const ready = pos.filter((p) => p.errors.length === 0);
const totalPages = Math.max(1, Math.ceil(ready.length / PAGE_SIZE));
const [page, setPage] = useState(1);
const safePage = Math.min(page, totalPages);
const pagedReady = ready.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);
```

Preserve original file order within each partition (the current implementation already iterates `pos` once, which preserves order — `Array.prototype.filter` keeps original order).

**Step 2 — Render two sections.** Replace the single `<table>` with two `<table>` blocks (or a single table with two `<tbody>` blocks — a single table is simpler and keeps column widths aligned).

Sketch:
```tsx
<Card>
  <CardContent className="p-0">
    {/* Errored section — pinned, never paginated */}
    {errored.length > 0 && (
      <>
        <p className="text-muted-foreground px-3 pt-3 text-xs">
          <Trans
            i18nKey="purchase-orders:previewTable.errorRowsExpanded"
            values={{ count: errored.length }}
          />
        </p>
        <div className="overflow-x-auto">
          <table className="w-full text-sm" data-test="preview-table-errored">
            {/* same thead as before */}
            <tbody>{errored.map(renderRow)}</tbody>
          </table>
        </div>
      </>
    )}

    {/* Ready section — paginated */}
    {ready.length > 0 && (
      <>
        {errored.length > 0 && (
          <div className="border-t" />
        )}
        <div className="overflow-x-auto">
          <table className="w-full text-sm" data-test="preview-table-ready">
            {/* same thead, with a header label "Ready POs" if errored.length > 0 */}
            <tbody>{pagedReady.map(renderRow)}</tbody>
          </table>
        </div>
        {ready.length > PAGE_SIZE && (
          <div
            className="flex items-center justify-between px-3 py-2 border-t"
            data-test="preview-table-pagination"
          >
            <Button
              variant="outline"
              size="sm"
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={safePage === 1}
              data-test="preview-pagination-prev"
            >
              <Trans i18nKey="purchase-orders:previewTable.pagination.prev" />
            </Button>
            <span className="text-muted-foreground text-xs">
              <Trans
                i18nKey="purchase-orders:previewTable.pagination.pageOf"
                values={{ page: safePage, total: totalPages }}
              />
            </span>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              disabled={safePage === totalPages}
              data-test="preview-pagination-next"
            >
              <Trans i18nKey="purchase-orders:previewTable.pagination.next" />
            </Button>
          </div>
        )}
      </>
    )}
  </CardContent>
</Card>
```

`renderRow` is the existing per-PO render block (the `<Fragment>...` block at lines 113-247), extracted to a function inside the component so it can read `expanded`/`toggleExpanded` from closure. Keep all chevron/expand/sub-row behavior unchanged. Do NOT special-case the orphan PO — it has errors per Phase 39 D-14 and lands in `errored` automatically.

`expanded` state and the `initialExpanded` memo (line 33-43) stay unchanged — they already auto-expand errored POs.

**Step 3 — i18n.** Add the new keys in `apps/web/public/locales/en/purchase-orders.json`, inside the `previewTable` block (line 64):
```json
"pagination": {
  "prev": "Previous",
  "next": "Next",
  "pageOf": "Page {{page}} of {{total}}"
},
"readySectionHeader": "Ready POs"
```
(Keep `readySectionHeader` even if not used in this iteration — drop it if Step 2 doesn't render a header label.)

Reuse the existing `errorRowsExpanded` key for the errored-section header text.

**Step 4 — Add `data-test="preview-pagination"` and `data-test="preview-table-errored"` / `data-test="preview-table-ready"` for E2E.

No new dependencies. No removal of existing chevron/sub-row UX.
  </action>
  <verify>
    <automated>pnpm --filter web typecheck && pnpm --filter web lint</automated>
    Manual: upload a file with 60+ POs, including 3 errored. Preview screen shows the 3 errored POs stacked at top with chevrons auto-expanded. Below, the first 25 ready POs render with a Prev/Next pagination bar showing "Page 1 of 3". Click Next → page 2 shows POs 26-50. Click Next → page 3 shows the remaining ≤ 25.
  </verify>
  <done>
    - `po-preview-table.tsx` renders errored POs in a non-paginated section above ready POs.
    - Ready POs paginate at 25 per page; pagination controls only render when `ready.length > 25`.
    - Original file order preserved within each section.
    - All chevron/expand/sub-row behavior unchanged.
    - i18n keys added under `previewTable.pagination`.
    - `pnpm --filter web typecheck` and `pnpm --filter web lint` pass.
  </done>
</task>

<task id="T4" issue="TRZ-59" type="auto">
  <name>T4 — Make Cancel / Confirm action bar sticky to viewport bottom</name>
  <files>
    apps/web/app/home/[account]/purchase-orders/_components/po-upload-page.tsx
  </files>
  <action>
Wrap the existing action-bar div at `po-upload-page.tsx:331-371` (the `<div className="flex justify-end gap-3">` block) with sticky positioning. Single class change — do NOT restructure the JSX.

Replace:
```tsx
<div className="flex justify-end gap-3">
  {/* Cancel + Confirm buttons */}
</div>
```

With:
```tsx
<div
  className="sticky bottom-0 z-10 -mx-4 flex justify-end gap-3 border-t bg-background/95 px-4 py-3 backdrop-blur supports-[backdrop-filter]:bg-background/80 lg:-mx-4"
  data-test="po-action-bar-sticky"
>
  {/* Cancel + Confirm buttons — body unchanged */}
</div>
```

The negative horizontal margin (`-mx-4`) cancels `<PageBody>`'s `lg:px-4` padding so the sticky bar spans full container width. The `bg-background/95` + `backdrop-blur` ensure the bar reads cleanly against scrolled-behind content. `z-10` is enough — table rows are at the default stacking context.

Leave the helper-text paragraph (`#po-confirm-helper-text` at lines 374-385) OUTSIDE the sticky container — it's a sibling that should scroll with content. The current code already places it as a sibling, so no move needed.

The empty-state branch (line 394-482) does NOT get a sticky bar — there's no action bar in that state. No change needed.
  </action>
  <verify>
    <automated>pnpm --filter web typecheck && pnpm --filter web lint</automated>
    Manual: upload a file with 100+ POs. On the preview screen, scroll the viewport. The Cancel + Confirm Upload buttons remain pinned to the bottom of the viewport throughout. They sit above the table rows (z-10) with a subtle blurred background. Cancel and Confirm both still work.
  </verify>
  <done>
    - Action bar wrapped with sticky classes per the snippet above.
    - Bar remains pinned to viewport bottom while scrolling preview content.
    - Buttons functional, helper text scrolls normally.
    - No new components introduced.
    - `pnpm --filter web typecheck` and `pnpm --filter web lint` pass.
  </done>
</task>

<manual_checkpoints>

The user runs every supabase command — never run them yourself. Per project memory:
- `Supabase db push always deferred to user`
- `Supabase three-environment setup with schema drift`
- Project CLAUDE.md: NEVER run `supabase:web:reset` or `supabase:web:db:reset` (data loss).

Three checkpoints fire during T2 only. T1, T3, T4 have no manual checkpoints.

| # | When | Command | Why |
|---|------|---------|-----|
| 1 | Start of T2 step 4, after the migration body has been finalized as text in the chat | `pnpm --filter web supabase migration new add_raw_file_name_to_po_upload_rpc` | Creates the empty migration file with a fresh timestamp. Executor pastes the body into the file once user confirms creation. |
| 2 | After the migration body has been written to disk and the schema mirror updated | `pnpm --filter web supabase db push` | Applies the migration to local Supabase. Fails fast if the SQL has a syntax error. |
| 3 | After db push succeeds | `pnpm supabase:web:typegen` | Regenerates `database.ts`. The RPC signature is unchanged (jsonb is opaque), but the typegen ensures local types are in sync. |

After each checkpoint, the user replies "done" / pastes the command output — the executor verifies, then continues. If db push fails, the executor diagnoses the SQL, presents a corrected migration, and the user re-runs db push.

</manual_checkpoints>

<commits>

Four atomic commits in this order:

1. `fix(po-detail): display currency code prefix on line item totals (TRZ-56)`
2. `fix(po-upload): persist raw_file_name on RPC insert and update (TRZ-57)`
3. `fix(po-preview): pin errored POs to top and paginate ready POs at 25 per page (TRZ-58)`
4. `fix(po-upload): make preview action bar sticky at viewport bottom (TRZ-59)`

Each commit must trigger pre-commit hooks (lint + typecheck) per project hook policy. Do NOT use `--no-verify`. If a hook fails, fix and create a new commit (NOT amend).

</commits>

<success_criteria>

- All four bugs fixed; manual verification per each task's `<verify>` block passes.
- `pnpm --filter web typecheck` clean.
- `pnpm --filter web lint` clean.
- `pnpm --filter web test po-upload-actions.confirm` passes (after T2 test updates).
- The migration applies cleanly via `db push`; typegen regenerates without diff noise beyond the new RPC patch.
- Schema mirror at `76-purchase-orders-bulk-upload-rpc.sql` matches the migration body exactly.
- All four commits land on `feat/trz13-multi-po-upload` in TRZ-56 → 57 → 58 → 59 order.

</success_criteria>
