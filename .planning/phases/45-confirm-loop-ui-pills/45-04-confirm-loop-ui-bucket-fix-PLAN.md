---
phase: 45-confirm-loop-ui-pills
plan: 04
type: execute
wave: 1
depends_on: [45-02, 45-03]
gap_closure: true
files_modified:
  - apps/web/app/home/[account]/shipments/_components/upload-template-page.tsx
autonomous: true
requirements: [POOPT-PILL-01, POOPT-PILL-02, POOPT-PILL-03, POOPT-PILL-04, POOPT-PILL-05]
provides:
  - upload-preview.no_po_unmatched_bucket
  - upload-preview.confirm_button_enables_for_no_po_unmatched
  - upload-preview.row_table_pill_render
affects:
  - apps/web/app/home/[account]/shipments/_components/upload-template-page.tsx
threat_flags: []
must_haves:
  truths:
    - "Uploading a CSV with only no_po and/or unmatched rows produces a non-zero count in the action bar and an enabled Confirm Import button."
    - "Confirm Import for a no_po/unmatched batch invokes confirmTemplateImport with each row carrying status='no_po' or 'unmatched', shipmentId from parser dedup (or null), purchaseOrderId=null, and rawPoReference threaded verbatim."
    - "The preview table shows visual differentiation (PoLinkStatusPill) for no_po and unmatched rows, mirroring the list/detail render surfaces from 45-03."
    - "Matched 'update' and 'create' rows render and forward identically to pre-fix behaviour (regression-free)."
    - "TypeScript compile-time will now catch any future drift in the parser → UI wire shape (no double-cast)."
  artifacts:
    - path: "apps/web/app/home/[account]/shipments/_components/upload-template-page.tsx"
      provides: "Widened ParsedRow.status union, extended ParseResult.summary with noPoCount/unmatchedCount, importableCount and handleConfirmImport widened, StatCards + per-row pill rendering for no_po/unmatched, removal of `result as unknown as ParseResult` cast."
  key_links:
    - from: "upload-template-page.tsx :: handleConfirmImport rowsToImport.filter"
      to: "upload-actions.ts :: ConfirmImportSchema (line 58, accepts ['update','create','no_po','unmatched'])"
      via: "no_po/unmatched rows mapped to ConfirmImportSchema payload (status verbatim, shipmentId nullable, purchaseOrderId=null, rawPoReference threaded)"
    - from: "upload-template-page.tsx :: parseUploadTemplate response handler"
      to: "upload-actions.ts :: ParseResult (lines 113-128, summary now has noPoCount/unmatchedCount)"
      via: "Direct type derivation via `Awaited<ReturnType<typeof parseUploadTemplate>>` — replaces `result as unknown as ParseResult` cast at line 182"
---

<objective>
Close the single Phase 45 UAT blocker (Test 1): the upload preview UI's local types and bucket filters were never widened for the Phase 44 parser status union extension (`'no_po' | 'unmatched'`). Result: pure no_po/unmatched batches show "To Create: 0" and disable the Confirm Import button — even though `confirmTemplateImport` is already correct (45-02) and downstream render surfaces are correct (45-03).

Purpose: Restore the end-to-end loop so UAT Tests 1–6 can run.
Output: A single client-side patch to `upload-template-page.tsx` — no server, query, or render-surface changes.
</objective>

<execution_context>
@$HOME/.claude/get-shit-done/workflows/execute-plan.md
@$HOME/.claude/get-shit-done/templates/summary.md
</execution_context>

<context>
@.planning/phases/45-confirm-loop-ui-pills/45-UAT.md
@.planning/debug/45-to-create-count-zero-for-no-po-unmatched.md
@.planning/phases/45-confirm-loop-ui-pills/45-02-SUMMARY.md
@.planning/phases/45-confirm-loop-ui-pills/45-03-SUMMARY.md
@apps/web/app/home/[account]/shipments/_components/upload-template-page.tsx
@apps/web/app/home/[account]/shipments/_lib/server/upload-actions.ts

<interfaces>
<!-- Server-side wire shape that the client MUST match. Already correct per 45-02. -->

From apps/web/app/home/[account]/shipments/_lib/server/upload-actions.ts (lines 91–128):

```typescript
interface ParsedRow {
  rowNumber: number;
  poNumber: string;
  shipmentId: string | null;
  status: 'update' | 'create' | 'skip' | 'error' | 'no_po' | 'unmatched';
  errorReason?: string;
  changes: ParsedChange[];
  warnings: string[];
  purchaseOrderId: string | null;
  orderPlacementDate?: string | null;
  createFields?: Record<string, string | null>;
  rawPoReference?: string | null;
}

interface ParseResult {
  success: true;
  fileName: string;
  totalRows: number;
  rows: ParsedRow[];
  summary: {
    updateCount: number;
    createCount: number;
    skipCount: number;
    errorCount: number;
    unmatchedCount: number;
    noPoCount: number;
  };
}
```

From apps/web/app/home/[account]/shipments/_lib/server/upload-actions.ts (lines 52–74) — ConfirmImportSchema (already accepts no_po/unmatched):

```typescript
const ConfirmImportSchema = z.object({
  accountId: z.string().uuid(),
  accountSlug: z.string(),
  fileName: z.string(),
  rows: z.array(
    z.object({
      status: z.enum(['update', 'create', 'no_po', 'unmatched']),
      shipmentId: z.string().uuid().nullable(),
      poNumber: z.string(),
      purchaseOrderId: z.string().uuid().nullable(),
      orderPlacementDate: z.string().nullable(),
      changes: z.array(z.object({ field, oldValue, newValue })),
      createFields: z.record(z.string().nullable()).optional(),
      rawPoReference: z.string().nullable().optional(),
    }),
  ),
});
```

From apps/web/app/home/[account]/shipments/_components/po-link-status-pill.tsx (existing component from 45-01 — already wired into list + detail in 45-03):

Renders grey "No PO" badge for `po_link_status === 'no_po'`, amber "Unmatched <raw_po_reference>" for `'unmatched'`. Props are inferred from the existing import sites in `shipment-table.tsx` and `shipment-detail-header.tsx` — Task 2 below mirrors that import path.
</interfaces>
</context>

<tasks>

<task type="auto" tdd="false">
  <name>Task 1: Widen client types, bucket filters, and confirm payload for no_po/unmatched</name>
  <files>apps/web/app/home/[account]/shipments/_components/upload-template-page.tsx</files>
  <behavior>
    - Local `ParsedRow.status` union accepts `'no_po' | 'unmatched'` in addition to `'update' | 'create' | 'skip' | 'error'`.
    - Local `ParseResult.summary` includes `noPoCount: number` and `unmatchedCount: number`.
    - `ParsedRow` includes optional `rawPoReference?: string | null` so it can be threaded through the confirm payload.
    - `importableCount` (line ~459) counts rows where `status` is one of `'update' | 'create' | 'no_po' | 'unmatched'` (with the existing constraint that `'update'` requires a non-null `shipmentId`).
    - `handleConfirmImport`'s `rowsToImport` filter forwards no_po/unmatched rows. For those rows the payload is: `{ status: row.status, shipmentId: row.shipmentId ?? null, poNumber: row.poNumber, purchaseOrderId: null, orderPlacementDate: row.orderPlacementDate ?? null, changes: [], createFields: row.createFields ?? {}, rawPoReference: row.rawPoReference ?? null }`. Matched/create/update payload shapes are byte-identical to current behaviour.
    - The `result as unknown as ParseResult` double-cast at line 182 is removed. Replace with one of: (a) reuse the inferred return type via `Awaited<ReturnType<typeof parseUploadTemplate>>` plus a narrowing on `result.success === true`, OR (b) keep the local `ParseResult` interface but add the `noPoCount`/`unmatchedCount` fields and use a single safe cast `result as ParseResult` after the success-narrow. Either route MUST eliminate the `as unknown as` shape and let TypeScript catch future server-side wire-shape drift at compile time.
    - The stale comment at line 184 ("confirm imports all rows where status is 'update' or 'create'") is updated to reflect the widened set.
  </behavior>
  <action>
    Open `apps/web/app/home/[account]/shipments/_components/upload-template-page.tsx` and apply these edits:

    1. **Widen `ParsedRow.status` (around line 50)**:
       Change `status: 'update' | 'create' | 'skip' | 'error';` to `status: 'update' | 'create' | 'skip' | 'error' | 'no_po' | 'unmatched';`.

    2. **Add `rawPoReference` to `ParsedRow` (after the existing `createFields?` field around line 57)**:
       Append `rawPoReference?: string | null;` with a comment noting it round-trips the verbatim CSV cell for unmatched rows (matches server-side `ParsedRow.rawPoReference` in upload-actions.ts line 110).

    3. **Extend `ParseResult.summary` (around lines 65–70)**:
       Add `noPoCount: number;` and `unmatchedCount: number;` to the summary object literal so it matches the server shape (upload-actions.ts lines 120–127).

    4. **Replace the `result as unknown as ParseResult` cast (line 182)**:
       Remove the `unknown` indirection. Preferred approach — narrow on `result.success === true` at the start of the success branch (the `if (!result.success)` early-return at line 170 already does the discriminated narrow) and then cast `result as ParseResult` (single safe cast against the now-aligned shape). Update the stale comment at line 184 to read: `// Phase 45 / gap fix: confirm imports all rows where status is 'update' (with shipmentId), 'create', 'no_po', or 'unmatched'.`

    5. **Widen `importableCount` (lines 459–461)**:
       Replace the filter expression with one that includes no_po and unmatched. Use:
       ```ts
       const importableCount = parseResult.rows.filter(
         (r) =>
           (r.status === 'update' && r.shipmentId) ||
           r.status === 'create' ||
           r.status === 'no_po' ||
           r.status === 'unmatched',
       ).length;
       ```
       Update the leading comment to: `// Phase 45 / gap fix: count all importable rows — update (with shipmentId), create, no_po, unmatched.`

    6. **Widen `handleConfirmImport` rowsToImport (lines 236–266)**:
       Update the filter to include no_po and unmatched (same predicate as `importableCount` above). Then in the `.map(...)` add a third branch BEFORE the existing `if (r.status === 'create')` branch:
       ```ts
       if (r.status === 'no_po' || r.status === 'unmatched') {
         return {
           status: r.status,
           shipmentId: r.shipmentId ?? null,
           poNumber: r.poNumber,
           purchaseOrderId: null,
           orderPlacementDate: r.orderPlacementDate ?? null,
           changes: [],
           createFields: r.createFields ?? {},
           rawPoReference: r.rawPoReference ?? null,
         };
       }
       ```
       Leave the existing `'create'` and `'update'` branches **byte-identical** (do not refactor field order, comments, or the `as const` literal — Phase 45-02 tests assert the matched/create/update payload shapes).

    Do NOT touch any other file. Do NOT modify `upload-actions.ts`, `shipment-table.tsx`, `shipment-detail-header.tsx`, `[shipmentId]/page.tsx`, `shipment-queries.ts`, or `po-link-status-pill.tsx` — they are correct per 45-02 / 45-03 SUMMARYs.

    Commit message:
    `fix(45-04): widen upload preview to count and forward no_po/unmatched rows`
  </action>
  <verify>
    <automated>
    cd /Users/vjvihsy/claude-projects/trizel-ai &amp;&amp; \
    F=apps/web/app/home/[account]/shipments/_components/upload-template-page.tsx &amp;&amp; \
    echo "--- status union widened ---" &amp;&amp; \
    grep -c "status: 'update' | 'create' | 'skip' | 'error' | 'no_po' | 'unmatched'" "$F" &amp;&amp; \
    echo "--- summary has noPoCount ---" &amp;&amp; \
    grep -c "noPoCount: number" "$F" &amp;&amp; \
    echo "--- summary has unmatchedCount ---" &amp;&amp; \
    grep -c "unmatchedCount: number" "$F" &amp;&amp; \
    echo "--- rawPoReference on ParsedRow ---" &amp;&amp; \
    grep -c "rawPoReference?: string | null" "$F" &amp;&amp; \
    echo "--- double-cast removed (must be 0) ---" &amp;&amp; \
    grep -c "as unknown as ParseResult" "$F" &amp;&amp; \
    echo "--- importableCount widened ---" &amp;&amp; \
    grep -c "r.status === 'no_po' || r.status === 'unmatched'" "$F" &amp;&amp; \
    echo "--- confirm payload no_po/unmatched branch ---" &amp;&amp; \
    grep -c "rawPoReference: r.rawPoReference" "$F"
    </automated>
    Expected counts:
    - status union widened: 1
    - noPoCount: 1
    - unmatchedCount: 1
    - rawPoReference on ParsedRow: 1
    - `as unknown as ParseResult`: **0** (double-cast must be gone)
    - `r.status === 'no_po' || r.status === 'unmatched'`: ≥2 (one in importableCount, one in rowsToImport filter)
    - `rawPoReference: r.rawPoReference`: 1 (in the new no_po/unmatched payload branch)

    Also run `pnpm --filter web typecheck` from the repo root — must pass with zero errors. The removed `as unknown as` cast means any type drift between server and client surfaces will surface here.
  </verify>
  <done>
    - Confirm Import button enables for a CSV with only no_po and/or unmatched rows.
    - The button label `Confirm Import (N)` shows N === sum of no_po + unmatched + matched importable rows.
    - All grep counts above pass with the expected values.
    - `pnpm --filter web typecheck` passes with no new errors.
    - Existing matched-row 'update'/'create' payload shape is byte-identical (verified by git diff: no edits inside the `r.status === 'create'` or `r.status === 'update'` map branches except their relative position after the new no_po/unmatched branch).
  </done>
</task>

<task type="auto" tdd="false">
  <name>Task 2: Add No PO / Unmatched StatCards and per-row pill rendering in preview table</name>
  <files>apps/web/app/home/[account]/shipments/_components/upload-template-page.tsx</files>
  <behavior>
    - The 4-StatCard grid (currently Total Rows / To Update / To Create / Errors) becomes a 6-StatCard grid that adds:
      - "No PO" — bound to `parseResult.summary.noPoCount`, neutral grey styling (matches the "No PO" pill).
      - "Unmatched" — bound to `parseResult.summary.unmatchedCount`, amber styling (matches the "Unmatched" pill).
    - The per-row preview table renders `PoLinkStatusPill` in the existing PO Link column (or in the Status column, whichever is consistent with 45-03's render gates) for rows where `row.status === 'no_po'` or `row.status === 'unmatched'`. Matched create/update/skip/error rendering is unchanged.
    - The Status column adds two new badge branches:
      - `row.status === 'no_po'` → `<Badge variant="outline">No PO</Badge>` (or equivalent neutral grey).
      - `row.status === 'unmatched'` → `<Badge variant="outline" className="border-amber-500 text-amber-700">Unmatched</Badge>` (or equivalent amber accent).
    - Grid column count widens responsively: 6 cards → `md:grid-cols-3 lg:grid-cols-6` (preserves the existing breakpoint pattern).
  </behavior>
  <action>
    Continue editing `apps/web/app/home/[account]/shipments/_components/upload-template-page.tsx` from Task 1.

    1. **Import `PoLinkStatusPill`** (top of file, alongside other component imports):
       ```ts
       import { PoLinkStatusPill } from './po-link-status-pill';
       ```
       (Same import path used in `shipment-table.tsx` per 45-03 SUMMARY — the component lives in the same `_components/` directory.)

    2. **Widen the StatCard grid (around line 476)**:
       Change the grid container className from `grid gap-4 md:grid-cols-2 lg:grid-cols-4` to `grid gap-4 md:grid-cols-3 lg:grid-cols-6`.

       Insert two new `<StatCard>` elements between the "To Create" StatCard and the "Errors" StatCard:
       ```tsx
       <StatCard
         titleI18nKey="teams:shipments.upload.preview.stats.noPo"
         value={parseResult.summary.noPoCount}
         valueClassName="text-muted-foreground"
         icon={<FileSpreadsheet className="text-muted-foreground h-4 w-4" />}
         descriptionI18nKey="teams:shipments.upload.preview.stats.noPoDescription"
         dataTest="preview-stat-no-po"
       />
       <StatCard
         titleI18nKey="teams:shipments.upload.preview.stats.unmatched"
         value={parseResult.summary.unmatchedCount}
         valueClassName="text-amber-600 dark:text-amber-400"
         icon={<AlertCircle className="h-4 w-4 text-amber-600" />}
         descriptionI18nKey="teams:shipments.upload.preview.stats.unmatchedDescription"
         dataTest="preview-stat-unmatched"
       />
       ```

       Note: if the corresponding `teams:shipments.upload.preview.stats.noPo*` / `.unmatched*` i18n keys do not yet exist, add them as raw string fallbacks via `<StatCard title="No PO" ...>` / `<StatCard title="Unmatched" ...>` — but prefer i18n keys if a quick check of `apps/web/public/locales/en/teams.json` shows the upload.preview.stats section is already populated and easy to extend. Update the en translation file with the four new keys (`noPo`, `noPoDescription`, `unmatched`, `unmatchedDescription`) if you go the i18n route.

    3. **Add Status badges for no_po/unmatched (around lines 565–581)**:
       Inside the `<td className="px-3 py-2">` block that renders status badges, append:
       ```tsx
       {row.status === 'no_po' && (
         <Badge variant="outline" data-test={`row-status-no-po-${row.rowNumber}`}>
           No PO
         </Badge>
       )}
       {row.status === 'unmatched' && (
         <Badge
           variant="outline"
           className="border-amber-500 text-amber-700 dark:text-amber-400"
           data-test={`row-status-unmatched-${row.rowNumber}`}
         >
           Unmatched
         </Badge>
       )}
       ```

    4. **PO Link column pill rendering (around lines 547–561)**:
       Inside the existing PO Link `<td>`, extend the conditional to render `PoLinkStatusPill` for no_po and unmatched rows. The current branch handles only `row.status === 'create'`. Add a leading branch:
       ```tsx
       {row.status === 'no_po' || row.status === 'unmatched' ? (
         <PoLinkStatusPill
           poLinkStatus={row.status}
           rawPoReference={row.rawPoReference ?? null}
         />
       ) : row.status === 'create' ? (
         /* ... existing create-branch JSX unchanged ... */
       ) : (
         <span className="text-muted-foreground text-xs">—</span>
       )}
       ```
       Confirm the prop names by reading the existing import sites (`shipment-table.tsx` and `shipment-detail-header.tsx`) — adjust `poLinkStatus` / `rawPoReference` to match the actual exported prop signature. If the component instead takes a row-shaped prop (`shipment={...}`), construct a minimal stub: `<PoLinkStatusPill poLinkStatus={row.status} rawPoReference={row.rawPoReference ?? null} />`.

    Commit message:
    `feat(45-04): surface no_po/unmatched in upload preview StatCards and row table`
  </action>
  <verify>
    <automated>
    cd /Users/vjvihsy/claude-projects/trizel-ai &amp;&amp; \
    F=apps/web/app/home/[account]/shipments/_components/upload-template-page.tsx &amp;&amp; \
    echo "--- PoLinkStatusPill imported ---" &amp;&amp; \
    grep -c "import { PoLinkStatusPill }" "$F" &amp;&amp; \
    echo "--- noPoCount StatCard binding ---" &amp;&amp; \
    grep -c "summary.noPoCount" "$F" &amp;&amp; \
    echo "--- unmatchedCount StatCard binding ---" &amp;&amp; \
    grep -c "summary.unmatchedCount" "$F" &amp;&amp; \
    echo "--- preview-stat-no-po data-test ---" &amp;&amp; \
    grep -c "preview-stat-no-po" "$F" &amp;&amp; \
    echo "--- preview-stat-unmatched data-test ---" &amp;&amp; \
    grep -c "preview-stat-unmatched" "$F" &amp;&amp; \
    echo "--- grid widened to 6 cols ---" &amp;&amp; \
    grep -c "lg:grid-cols-6" "$F" &amp;&amp; \
    echo "--- Status badge: no_po branch ---" &amp;&amp; \
    grep -c "row.status === 'no_po'" "$F" &amp;&amp; \
    echo "--- Status badge: unmatched branch ---" &amp;&amp; \
    grep -c "row.status === 'unmatched'" "$F" &amp;&amp; \
    echo "--- PoLinkStatusPill render in row table ---" &amp;&amp; \
    grep -c "<PoLinkStatusPill" "$F"
    </automated>
    Expected counts:
    - PoLinkStatusPill imported: 1
    - summary.noPoCount: 1
    - summary.unmatchedCount: 1
    - preview-stat-no-po: 1
    - preview-stat-unmatched: 1
    - lg:grid-cols-6: 1
    - `row.status === 'no_po'`: ≥2 (Task 1 already added one in importableCount/payload; Task 2 adds Status + PO Link branches)
    - `row.status === 'unmatched'`: ≥2 (same reasoning)
    - `<PoLinkStatusPill`: 1

    Also: `pnpm --filter web typecheck` must remain green. If new i18n keys were added, run `pnpm --filter web build` to confirm no missing-key build warnings.
  </verify>
  <done>
    - Preview screen shows 6 StatCards with No PO and Unmatched populated correctly.
    - Per-row preview table shows the grey "No PO" pill / amber "Unmatched <raw_po_reference>" pill in the PO Link column for matching rows.
    - Status column shows "No PO" / "Unmatched" badges for those rows.
    - All grep counts above match.
    - Typecheck passes.
  </done>
</task>

</tasks>

<threat_model>
## Trust Boundaries
None changed. This patch lives entirely in a client component; all data inputs already cross the existing browser → server-action boundary (parseUploadTemplate / confirmTemplateImport), which is RLS-protected and Zod-validated server-side per 45-02.

## STRIDE Threat Register
| Threat ID | Category | Component | Disposition | Mitigation Plan |
|-----------|----------|-----------|-------------|-----------------|
| T-45-04-01 | T (Tampering) | rowsToImport payload mapping | mitigate | Server-side `ConfirmImportSchema` (upload-actions.ts:52–74) Zod-validates every field including the `status` enum. A maliciously crafted client payload with an unknown status string is rejected at the action boundary regardless of what the client sends. |
| T-45-04-02 | I (Information disclosure) | `PoLinkStatusPill` rendering raw_po_reference | accept | `raw_po_reference` is verbatim CSV cell text the user uploaded — surfacing it back to the same user is the intended behaviour (45-03 SUMMARY). React JSX auto-escapes; no XSS surface added. |
| T-45-04-03 | R (Repudiation) | Confirm Import action | accept | Server-side `confirmTemplateImport` already writes to `shipment_audit_log` with `change_source: 'template'` and `changed_by: user.id` (upload-actions.ts:1077–1086). No client-side change to the audit trail. |
</threat_model>

<verification>
## Regression Surface
The matched-path render and the matched-row 'update'/'create' payload mappings MUST stay byte-identical. Verify with:

```bash
cd /Users/vjvihsy/claude-projects/trizel-ai
# Existing Phase 45-02 vitest suite must still pass — we did not touch upload-actions.ts but its tests indirectly verify the wire shape.
pnpm --filter web vitest run upload-actions.po-optional
pnpm --filter web vitest run upload-actions.upsert
```
Expected: 18/18 + 9/9 still pass.

## Manual UAT Mapping
Re-run `.planning/phases/45-confirm-loop-ui-pills/45-UAT.md` Tests 1–6 after merge:

- **Test 1** (was BLOCKER, now expected PASS): Upload CSV with one no_po row + one unmatched row → preview shows No PO StatCard = 1, Unmatched StatCard = 1, Confirm Import button shows `Confirm Import (2)` and is enabled. After confirming, toast says "2 shipments created" (or "1 created, 1 updated" if the unmatched row's shipment_number deduped per 45-02 D-06). Both rows appear in the Shipments list.
- **Test 2** (unblocked): Verify grey "No PO" pill in list PO column for the no_po row created by Test 1.
- **Test 3** (unblocked): Verify amber "Unmatched LOV-999" pill for the unmatched row.
- **Test 4** (unblocked, regression check): Upload a CSV with one matched-PO row, confirm — list still shows plain PO number, no pill, byte-identical to pre-v1.12 rendering.
- **Test 5** (unblocked): Open detail page for the no_po and unmatched rows from Test 1 — header card "PO Number" row shows the appropriate pill.
- **Test 6** (unblocked): Detail page title falls back to "Shipment {shipment_number}" when po_number is null.

## Compile-time Verification
```bash
pnpm --filter web typecheck
```
The removed `as unknown as ParseResult` cast is now load-bearing: any future drift between server `ParseResult` and client `ParseResult` will surface here. Expected: zero errors.
</verification>

<success_criteria>
- All grep checks in both task `<verify>` blocks pass with exact expected counts.
- `pnpm --filter web typecheck` passes.
- `pnpm --filter web vitest run upload-actions.po-optional` and `upload-actions.upsert` remain at 18/18 + 9/9 green (regression baseline from 45-02).
- UAT Test 1 passes end-to-end (no_po + unmatched rows persisted via existing 45-02 server action).
- UAT Tests 2–6 unblock and pass (already-correct render surfaces from 45-03 light up once data exists).
- No edits to any file other than `upload-template-page.tsx` (and optionally `apps/web/public/locales/en/teams.json` if i18n keys are added).
- The matched-row render path and the 'update'/'create' confirm-payload shape are byte-identical to pre-fix.
</success_criteria>

<output>
After completion, create `.planning/phases/45-confirm-loop-ui-pills/45-04-SUMMARY.md` documenting:
- The two commits with their SHAs.
- Grep-acceptance results table.
- Typecheck + vitest regression run results.
- Note on whether new i18n keys were added (and where).
- Confirmation that no other files were modified.
</output>
