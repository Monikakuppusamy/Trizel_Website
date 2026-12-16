# GSD Spec: TRZ-13 — Multi-PO Upload Template

**Date:** April 22, 2026 (rev 2 — phased)
**Author:** Vijay Viswanathan
**Linear:** TRZ-13
**Branch:** `feat/trz13-multi-po-upload` (Phase 0 already merged via PR #222)
**Source Spec:** TRZ-13 (Linear), `PO_Upload_Template_v1.xlsx` (attached to TRZ-13)
**Milestone:** v1.8+
**Total Estimated Time:** ~3.5 hours across 9 atomic phases

---

## CONTEXT

### What We're Building

A redesigned PO upload flow that replaces the existing single-PO vertical Excel intake with a flat row-based multi-PO template. One upload can create or update any number of POs. The flow mirrors the shipment milestone upload pattern (3-state: empty → preview → confirmed).

Two user-facing deliverables:

1. **Template download** — "Download Template" button next to "Upload PO" that generates and streams `PO_Upload_Template_v1.xlsx`.
2. **Upload parser + preview** — new server action that parses the flat row-based format, groups rows by PO Number, validates, previews, and upserts into `purchase_orders` + `po_line_items`.

### What Already Exists (Baseline)

- `purchase_orders` table — columns confirmed via schema query on 22 Apr 2026. Includes `revision`, `store_name`, `store_number` (note: not `store_no`), `country`, `currency`, `supplier`, `order_date`, `po_type` (NOT NULL enum: `ex_china` | `local_pick`), `required_delivery_date` (nullable, orphan — ignored by parser).
- `po_line_items` table — created in Phase 0 (migration `20260421090900`). Columns: `id`, `account_id`, `purchase_order_id`, `item_no`, `supplier_item_no`, `description`, `qty` (INTEGER), `unit_price` (NUMERIC 12,2), `pick_warehouse`, `created_at`.
- Existing single-PO upload flow: vertical format, one PO per file, AI extraction via review screen at `/purchase-orders/[id]/review`. **Stays untouched.**
- Shipment template upload (existing pattern — mirror this): 3-state component `upload-template-page.tsx` with `template-config.ts` and `upload-actions.ts`.
- "Upload PO" button already exists on the PO list page.

### Key Decisions

- **One flow for 1 or 100 POs** — same template, same upload button, same parser regardless of how many POs are in the file.
- **Template served dynamically** — generated from column config in memory (same as shipment template), not a static asset.
- **"Download Template" button** — appears next to the existing "Upload PO" button on the PO list page (both empty state and populated state).
- **Preview screen** — row-based table grouped by PO Number showing PO count, line item count per PO, and validation errors per row. **Not** the existing single-PO review screen (incompatible format).
- **Upsert on PO Number** — existing PO Numbers update; new ones create.
- **`po_type` default** — parser sets `po_type = 'local_pick'` on insert (user edits in review UI if needed). Template does not capture this field.
- **No further DB migration required** — Phase 0 (migration `20260421090900`) already applied to Dev. Columns verified.

### Template Column Mapping (15 columns — 14 input + 1 calculated)

| Col | Template Label | DB Column | Required |
|-----|---|---|---|
| A | PO Number * | `purchase_orders.po_number` | ✓ |
| B | Revision | `purchase_orders.revision` | |
| C | Order Date * | `purchase_orders.order_date` | ✓ |
| D | Store Name * | `purchase_orders.store_name` | ✓ |
| E | Store No * | `purchase_orders.store_number` | ✓ |
| F | Country * | `purchase_orders.country` | ✓ |
| G | Currency * | `purchase_orders.currency` | ✓ |
| H | Supplier * | `purchase_orders.supplier` | ✓ |
| I | Item No * | `po_line_items.item_no` | ✓ |
| J | Supplier Item No | `po_line_items.supplier_item_no` | |
| K | Description * | `po_line_items.description` | ✓ |
| L | Qty * | `po_line_items.qty` | ✓ |
| M | Unit Price * | `po_line_items.unit_price` | ✓ |
| N | Pick Warehouse | `po_line_items.pick_warehouse` | |
| O | Total | **calculated — ignored by parser** | — |

**Header rows to skip on parse:** R1–R4 (title, instructions, section banner, column headers). Data starts at R5.

---

## PRE-EXECUTION CHECKLIST (MANDATORY — run before writing any code)

```bash
# 1. Confirm you are on the feature branch (Phase 0 already merged)
git checkout feat/trz13-multi-po-upload && git pull

# 2. Confirm develop is up to date locally
git fetch origin develop

# 3. Confirm exact column names on purchase_orders and po_line_items
# (schema drift check — run in Claude Code)
/gsd-scan purchase_orders po_line_items
```

**Never assume column names.** If `/gsd-scan` shows drift from the Template Column Mapping above, stop and reconcile before proceeding.

---

## ZERO DEFECT GATE

Before writing any code, confirm:

- [ ] **RCA:** existing single-PO upload flow does NOT handle multi-row flat format — different code path needed. Confirmed.
- [ ] **Blast radius:** PO list page, new upload page, new server actions, new download-template route. No changes to shipments, rate cards, or invoices.
- [ ] **Data dependency:** `purchase_orders` and `po_line_items` already exist. Phase 0 migration applied to Dev. No further migration in phases 1–9.
- [ ] **Silent failure risk:** parser must surface per-row errors in preview — never silently skip rows (blank rows excepted).
- [ ] **Test plan written before code** (see Verification Matrix at end).

---

## WAYS OF WORKING — 30-MINUTE RULE

**No single phase exceeds 30 minutes of Claude Code execution time.** Each phase below is atomic, independently mergeable, and sized to ≤30 min. If any `/gsd-execute-phase` hits the 30-min wall, stop and sub-split before continuing.

Each phase = one PR to `develop` on branch `feat/trz13-multi-po-upload`. Squash-merge per PR.

---

## PHASE PLAN (9 phases)

| # | Deliverable | Est | Depends on |
|---|---|---|---|
| 1 | Column config file | 15 min | — |
| 2 | Template download server action (.xlsx generator) | 25 min | 1 |
| 3 | Download template button on PO list page | 15 min | 2 |
| 4 | Upload page route + empty-state dropzone UI | 20 min | — |
| 5 | Parser: xlsx → raw rows (extract only) | 25 min | 1 |
| 6 | Parser: row-level validation | 25 min | 5 |
| 7 | Parser: group rows by PO Number → structured objects | 20 min | 6 |
| 8 | Review grid UI (parsed POs + validation errors) | 25 min | 4, 7 |
| 9 | Save action: upsert `purchase_orders` + insert `po_line_items` | 25 min | 7 |

---

### Phase 1 — Column Config (15 min)

**File:** `apps/web/app/home/[account]/purchase-orders/_lib/server/po-template-config.ts` (new)

Model directly after `shipments/_lib/server/template-config.ts`.

```typescript
export type PoTemplateRow = {
  po_number: string;
  revision?: string;
  order_date: string;
  store_name: string;
  store_no: string;         // maps to purchase_orders.store_number
  country: string;
  currency: string;
  supplier: string;
  item_no: string;
  supplier_item_no?: string;
  description: string;
  qty: number;
  unit_price: number;
  pick_warehouse?: string;
};

export const PO_TEMPLATE_COLUMNS = [
  { key: 'po_number',        header: 'PO Number *',      required: true,  scope: 'po'   },
  { key: 'revision',         header: 'Revision',         required: false, scope: 'po'   },
  { key: 'order_date',       header: 'Order Date *',     required: true,  scope: 'po'   },
  { key: 'store_name',       header: 'Store Name *',     required: true,  scope: 'po'   },
  { key: 'store_no',         header: 'Store No *',       required: true,  scope: 'po'   },
  { key: 'country',          header: 'Country *',        required: true,  scope: 'po'   },
  { key: 'currency',         header: 'Currency *',       required: true,  scope: 'po'   },
  { key: 'supplier',         header: 'Supplier *',       required: true,  scope: 'po'   },
  { key: 'item_no',          header: 'Item No *',        required: true,  scope: 'line' },
  { key: 'supplier_item_no', header: 'Supplier Item No', required: false, scope: 'line' },
  { key: 'description',      header: 'Description *',    required: true,  scope: 'line' },
  { key: 'qty',              header: 'Qty *',            required: true,  scope: 'line' },
  { key: 'unit_price',       header: 'Unit Price *',     required: true,  scope: 'line' },
  { key: 'pick_warehouse',   header: 'Pick Warehouse',   required: false, scope: 'line' },
  // Col O 'Total' is calculated — excluded from config
] as const;
```

**Pass criteria:**
- [ ] `pnpm typecheck` passes
- [ ] 14 input columns defined, Total excluded
- [ ] Each column tagged `scope: 'po' | 'line'` (needed by Phase 7 grouping)

---

### Phase 2 — Template Download Server Action (25 min)

**File:** `apps/web/app/home/[account]/purchase-orders/_lib/server/po-upload-actions.ts` (new)
**Route:** `apps/web/app/home/[account]/purchase-orders/download-template/route.ts` (new)

Add `generatePoTemplate()` function that builds an XLSX in memory using the same library the shipment template uses (confirm via `/gsd-scan` — likely `exceljs`). Apply styling from `PO_Upload_Template_v1.xlsx`:

- Yellow fill for required columns
- Green fill for optional columns
- Grey fill for Total (calculated, formula `=IF(Lx="","",Lx*Mx)`)
- Dark navy header row
- Section banner row (PO HEADER / LINE ITEM / CALCULATED)
- 20 blank data rows with Total formula pre-filled
- Instructions sheet (verbatim from v1 template)
- Legend sheet

```typescript
// GET /home/[account]/purchase-orders/download-template
export async function GET(request: Request, { params }) {
  // Auth check — must be authenticated team member
  const buffer = await generatePoTemplate();
  return new Response(buffer, {
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': 'attachment; filename="PO_Upload_Template_v1.xlsx"',
    },
  });
}
```

**Pass criteria:**
- [ ] GET request returns valid .xlsx bytes
- [ ] File opens in Excel/Numbers without errors
- [ ] Column headers match `PO_TEMPLATE_COLUMNS`
- [ ] Yellow/green/grey fills applied correctly
- [ ] Instructions + Legend sheets present

---

### Phase 3 — Download Template Button on PO List (15 min)

**File:** `apps/web/app/home/[account]/purchase-orders/_components/purchase-orders-list.tsx` (or equivalent — confirm via `/gsd-scan`)

Add "Download Template" button next to "Upload PO":

```tsx
<div className="flex items-center gap-2">
  <Button variant="outline" size="sm" asChild>
    <a href={`/home/${accountSlug}/purchase-orders/download-template`} download>
      <DownloadIcon className="mr-2 h-4 w-4" />
      Download Template
    </a>
  </Button>
  <Button size="sm" onClick={...}>
    <UploadIcon className="mr-2 h-4 w-4" />
    Upload PO
  </Button>
</div>
```

Show in BOTH empty state and populated state.

**Pass criteria:**
- [ ] Button visible next to "Upload PO" in both states
- [ ] Clicking downloads `PO_Upload_Template_v1.xlsx`
- [ ] Uses `variant="outline"` (secondary style)

---

### Phase 4 — Upload Page Route + Empty Dropzone (20 min)

**File:** `apps/web/app/home/[account]/purchase-orders/upload/page.tsx` (new or update)
**File:** `apps/web/app/home/[account]/purchase-orders/_components/po-upload-page.tsx` (new)

Create the page shell and **empty state only** in this phase. 3-state container with state machine stubbed but only the `empty` state rendered. Preview + confirmed states land in Phases 8 and later.

**State 1: `empty`**

```
┌─────────────────────────────────────────┐
│  📄 Upload Purchase Orders              │
│                                         │
│  [  Drop Excel file here or browse  ]   │
│                                         │
│  Accepts .xlsx files using the          │
│  PO Upload Template                     │
└─────────────────────────────────────────┘
```

- Dropzone accepts `.xlsx` only
- Browse button opens native file picker
- Invalid file type → error toast, stays in empty state
- On valid file: for now, log file name to console (parser wiring in Phase 5–8)

**Pass criteria:**
- [ ] Route renders at `/home/[account]/purchase-orders/upload`
- [ ] Drag and drop accepts `.xlsx`, rejects others
- [ ] Browse button works
- [ ] Invalid file type shows toast, stays in empty state

---

### Phase 5 — Parser: XLSX → Raw Rows (25 min)

**File:** `apps/web/app/home/[account]/purchase-orders/_lib/server/po-upload-actions.ts`

Add `extractPoRows(buffer: Buffer): RawRow[]` function — **extract only, no validation**.

```typescript
type RawRow = {
  rowNumber: number;           // original 1-indexed row in xlsx
  cells: Record<string, unknown>; // { po_number, revision, order_date, ... }
};
```

**Algorithm:**
1. Load workbook, read first sheet
2. Skip header rows 1–4
3. For each row from 5 onwards:
   - Skip if all template columns are empty (blank row)
   - Map cells by column index → `PO_TEMPLATE_COLUMNS[i].key`
   - Return raw string/number values **as-is** (no coercion)
   - Preserve `rowNumber` for error reporting
4. Skip column O (Total)

**Pass criteria:**
- [ ] Sample file with 3 POs × 5 line items → returns 15 `RawRow` objects
- [ ] Blank intermediate rows skipped
- [ ] Row numbers match original xlsx row numbers
- [ ] No validation errors thrown at this stage — pure extraction

---

### Phase 6 — Parser: Row-Level Validation (25 min)

**File:** `apps/web/app/home/[account]/purchase-orders/_lib/server/po-upload-actions.ts`

Add `validateRow(raw: RawRow): ValidatedRow` — per-row validation, no cross-row logic.

```typescript
type RowError = { field: string; message: string };

type ValidatedRow = {
  rowNumber: number;
  parsed: PoTemplateRow | null;   // null if any required field missing
  errors: RowError[];
};
```

**Checks per row:**
1. Required fields present (based on `PO_TEMPLATE_COLUMNS[i].required`)
2. `order_date` parses via date helper (accept `DD/MM/YYYY`, `D/M/YYYY`, `D/M/YY`, `DD-Mon-YYYY`, `DD-Mon-YY`, `DD-Mon`) — **reuse the shipment date parser from TRZ-20 fix**
3. `qty` coerces to positive integer
4. `unit_price` coerces to non-negative number
5. `currency` matches ISO 4217 pattern (3 uppercase letters) — warn only, not block
6. Unknown errors → collect in `errors`, set `parsed = null`

**Pass criteria:**
- [ ] Row with missing required field → `parsed: null`, errors array populated
- [ ] Row with invalid date → error, not silent failure
- [ ] Date format variants (`15/3/26`, `15-Mar-2026`) parse correctly
- [ ] Negative qty or price → error
- [ ] Valid row → `parsed` populated, `errors: []`

---

### Phase 7 — Parser: Group by PO Number (20 min)

**File:** `apps/web/app/home/[account]/purchase-orders/_lib/server/po-upload-actions.ts`

Add `groupByPoNumber(rows: ValidatedRow[]): ParsedPo[]` — fold row array into PO-grouped structure.

```typescript
type ParsedPo = {
  po_number: string;
  header: {
    revision?: string;
    order_date: string;
    store_name: string;
    store_no: string;
    country: string;
    currency: string;
    supplier: string;
  };
  line_items: Array<{
    rowNumber: number;
    item_no: string;
    supplier_item_no?: string;
    description: string;
    qty: number;
    unit_price: number;
    pick_warehouse?: string;
  }>;
  errors: Array<{ rowNumber: number; field: string; message: string }>;
};
```

**Algorithm:**
1. Group `ValidatedRow[]` by `parsed.po_number` (rows with `parsed: null` → errors-only group under their `po_number` if present, else under key `__no_po__`)
2. For each group:
   - Use first row's header fields as the PO header
   - If subsequent rows have conflicting header values (e.g. different `store_name` for same `po_number`), add error: "Conflicting header value on row N"
   - Collect all line items
   - Collect all errors

**Pass criteria:**
- [ ] Single PO × 3 rows → 1 `ParsedPo` with 3 line items
- [ ] 3 POs × 5 rows each → 3 `ParsedPo` with 5 line items each
- [ ] Header conflict on same PO Number → error surfaced
- [ ] Errors grouped under the PO they belong to

**Expose combined server action:**

```typescript
export async function parsePoUpload(buffer: Buffer): Promise<ParsedPo[]> {
  const raw = extractPoRows(buffer);
  const validated = raw.map(validateRow);
  return groupByPoNumber(validated);
}
```

---

### Phase 8 — Review Grid UI (25 min)

**File:** `apps/web/app/home/[account]/purchase-orders/_components/po-upload-page.tsx`

Wire `preview` state. On file drop in Phase 4 empty state → call `parsePoUpload()` → transition to `preview` state with `ParsedPo[]`.

**State 2: `preview`**

```
┌─────────────────────────────────────────────────────┐
│  Preview — 3 POs found, 15 line items               │
├──────────┬──────────┬────────────┬──────────────────┤
│ PO Number│ Store    │ Line Items │ Status           │
├──────────┼──────────┼────────────┼──────────────────┤
│ PO-001   │ Store A  │ 5          │ ✓ Ready          │
│ PO-002   │ Store B  │ 5          │ ✓ Ready          │
│ PO-003   │ Store C  │ 4          │ ⚠ 1 error        │
│          │          │ ↳ Row 14: Missing Description  │
└──────────┴──────────┴────────────┴──────────────────┘
│  [Cancel]                [Confirm Upload]            │
└─────────────────────────────────────────────────────┘
```

- POs with errors → warning badge, errors expandable inline
- "Confirm Upload" disabled if any PO has errors
- Summary: "X POs ready, Y with errors"
- Cancel → reset to empty state

**Pass criteria:**
- [ ] Drop .xlsx → transitions to preview, shows correct PO count
- [ ] Line item counts match file
- [ ] Row errors shown inline under the PO row
- [ ] Confirm disabled when errors present
- [ ] Cancel returns to empty state

---

### Phase 9 — Save Action: Upsert POs + Insert Line Items (25 min)

**File:** `apps/web/app/home/[account]/purchase-orders/_lib/server/po-upload-actions.ts`

Add `confirmPoUpload(pos: ParsedPo[]): Promise<{ created: number; updated: number; errors: string[] }>`:

**Algorithm:**
1. Filter to valid POs only (no errors)
2. For each valid PO:
   - `UPSERT INTO purchase_orders ON CONFLICT (account_id, po_number) DO UPDATE SET revision, order_date, store_name, store_number, country, currency, supplier, updated_by, last_modified, po_type = 'local_pick' (default)`
   - Track whether it was INSERT or UPDATE (use `xmax = 0` trick or RETURNING)
   - `DELETE FROM po_line_items WHERE purchase_order_id = <id>` (replace strategy)
   - `INSERT INTO po_line_items` for each line item (batch insert)
3. Return counts

Wire the Confirm Upload button in the preview UI to call this action, then transition to the `confirmed` state:

**State 3: `confirmed`**

```
┌─────────────────────────────────────┐
│  ✓ Upload Complete                  │
│  3 created, 0 updated, 0 errors     │
│                                     │
│  [View Purchase Orders]             │
└─────────────────────────────────────┘
```

**Pass criteria:**
- [ ] File with 3 POs × 5 line items → 3 POs created, 15 line items inserted
- [ ] Re-upload same file → 3 POs updated (not duplicated), line items replaced
- [ ] `po_type = 'local_pick'` set on all created POs
- [ ] Confirmed state shows correct counts
- [ ] "View Purchase Orders" navigates to PO list
- [ ] Verify in DB: `SELECT COUNT(*) FROM purchase_orders`, `SELECT COUNT(*) FROM po_line_items` match expected

---

## VERIFICATION MATRIX (write test plan before coding)

| # | Test | Input | Expected | Phase |
|---|------|-------|----------|-------|
| 1 | Single PO, 3 line items | 3 rows, same PO Number | 1 PO, 3 line items | 9 |
| 2 | Multi-PO, 3×5 rows | 15 rows, 3 PO Numbers | 3 POs, 5 line items each | 9 |
| 3 | Upsert | Upload same file twice | 3 POs updated, no duplicates | 9 |
| 4 | Missing required field | Row with blank Description | Error in preview, row excluded | 6, 8 |
| 5 | Invalid date | `32/13/2026` | Error: invalid date, not silent | 6 |
| 6 | Date format variants | `15/3/26`, `15-Mar-2026` | Parsed correctly | 6 |
| 7 | Blank rows | Empty rows between data rows | Silently skipped | 5 |
| 8 | Wrong file type | .csv or .docx | Error toast, no crash | 4 |
| 9 | Empty file | .xlsx with no data rows | "No POs found" message | 8 |
| 10 | Download template | Click button | Valid .xlsx downloaded | 2, 3 |
| 11 | Header conflict | Same PO Number with different Store Name | Error surfaced | 7 |
| 12 | po_type default | New PO via upload | Row has `po_type = 'local_pick'` | 9 |

---

## BLAST RADIUS

**Files touched:**

```
apps/web/app/home/[account]/purchase-orders/
├── _components/
│   ├── po-upload-page.tsx          (Phase 4, 8)
│   └── purchase-orders-list.tsx    (Phase 3)
├── _lib/server/
│   ├── po-template-config.ts       (Phase 1)
│   └── po-upload-actions.ts        (Phase 2, 5, 6, 7, 9)
├── upload/
│   └── page.tsx                    (Phase 4)
└── download-template/
    └── route.ts                    (Phase 2)
```

**No changes to:**

- Shipments module
- Rate cards module
- Invoices module
- Any DB tables (Phase 0 already applied, no further migration)
- Existing single-PO review screen at `/purchase-orders/[id]/review`

---

## POST-MERGE (after Phase 9)

1. Deploy to Dev → smoke test download + upload with `PO_Upload_Sample_v1.xlsx`
2. Run full verification matrix in Dev
3. Open PR `develop → qa`; when merging, push migration `20260421090900` to QA via `supabase db push` (operator-only — Vijay runs)
4. Lovisa UAT with real PO data from Chris Arthur
5. After QA sign-off, promote `qa → main`; push migration to Prod at the same time
6. Update TRZ-14 (Unmatched/No PO mapping workflow) — specced next

---

## GSD EXECUTION INSTRUCTIONS

For each phase (1 → 9):

```
# In Claude Code, on branch feat/trz13-multi-po-upload:
/clear
/gsd-discuss-phase N
/gsd-plan-phase N
/gsd-execute-phase N
```

After every `/gsd-execute-phase`:

```bash
git diff --stat HEAD~1
git status
```

If unexpected files were modified, stop immediately and warn.

**30-minute rule:** if any `/gsd-execute-phase` exceeds 30 min, stop, sub-split the phase, update this spec, then resume.

**PR per phase:** open a PR to `develop` after each phase passes its pass criteria. Squash-merge. Keep the branch `feat/trz13-multi-po-upload` alive across all 9 PRs.
