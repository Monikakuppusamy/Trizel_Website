# GSD Spec: Shipment Module — Day 3 (Upload Template + LSP Dashboard + Manual Override)

**Date:** Feb 28, 2026  
**Author:** Vijay Viswanathan  
**Branch:** `feat/shipment-tracking-v1`  
**Source Spec:** Trizel_Shipment_Module_Spec_v1.2  
**Sprint:** 3 (of 7)  
**Estimated Time:** 7 hours  
**Prerequisite:** Day 1 (schema + list page) and Day 2 (detail page) COMPLETE

---

## CONTEXT

### What's Already Built (Day 1 + Day 2)
- **Database:** 5 tables (shipments, shipment_containers, shipment_eta_history, shipment_audit_log, shipment_lead_time_config) with RLS policies
- **List Page:** KPI cards, phase tabs (All/At Risk/Origin/In Transit/Final Mile), search, filters, create shipment dialog
- **Detail Page:** Summary card, 3-phase milestone timeline (Origin/In Transit/Final Mile), ETA History tab, Audit Log tab with source badges and pagination
- **Server Actions:** createShipment with BR-01 (no future dates) and BR-11 (duplicate PO rejection)
- **Seed Data:** 4 shipments + 4 ETA history entries + 6 audit log entries

### What We're Building Today
Three features that complete the Shipment module for Lovisa Phase 1 go-live:

1. **Upload Template Flow** — How DSV pushes milestone updates into Trizel (the critical workflow)
2. **LSP Dashboard** — DSV's view of their assigned shipments (both portals confirmed by Nagi)
3. **Manual Override** — ✎ edit milestones with mandatory reason (BR-09, both portals)

### Key Decisions (Pre-Resolved)
- **Upload is LSP-only on the list page** — Customer list shows KPIs + table directly. LSP list shows upload zone + email card above the table.
- **Upload flow is a SEPARATE ROUTE** — `/shipments/upload` with 3-state UI (empty → preview → confirmed)
- **LSP can edit milestones** — ✎ icon on detail page with mandatory reason + audit trail (Nagi confirmed)
- **Both portals get ✎ milestone edit** — Customer = Owner/Admin only, LSP = Owner/Admin/Member
- **ETD/ETA versioning** — baked into upload + override logic (BR-13, BR-14). Not a separate task.
- **Email processing card** — DEFERRED (Sprint 4+). Show placeholder text only.
- **Lead time calcs & auto-flagging** — DEFERRED (Sprint 4+)
- **Export CSV/XLSX** — DEFERRED (Sprint 4+)

---

## TRIZEL CODEBASE PATTERNS (SAME AS DAY 1 — MUST FOLLOW)

### Theme & Colors (`shadcn_trizel_blue.css`)
```
--primary: 184 95% 41%          (Trizel teal/cyan)
--primary-foreground: 60 9% 98%
--background: 184 20% 97%
--foreground: 20 14% 4%
--card: 0 0% 100%
--muted: 184 10% 95%
--muted-foreground: 25 6% 45%
--destructive: 0 82% 59%
--border: 184 10% 89%
--radius: 0.95rem
```

### UI Rules
- **Component library:** Shadcn UI (`@kit/ui/*`) — Tailwind CSS v4
- **Tailwind utility classes only** — `bg-primary`, `text-foreground`, `text-muted-foreground`, `border-border`, `bg-card`, `rounded-lg`
- **DO NOT hardcode hex colors** — always use Tailwind semantic classes
- **DO NOT use wireframe fonts** (DM Sans, DM Mono, Space Grotesk) — use whatever the Tailwind/Shadcn config defines
- **Use `@kit/ui` components:** Card, Badge, Table, Input, Button, Tabs, Dialog, Alert, Progress
- **Status badges:** `variant="default"` (active), `variant="destructive"` (at-risk), `variant="secondary"` (neutral), `variant="outline"` (completed)
- **Phase colors:** Origin: `bg-blue-50 text-blue-700` | In Transit: `bg-amber-50 text-amber-700` | Final Mile: `bg-green-50 text-green-700`

### Server Action Pattern
```tsx
import { enhanceAction } from '@kit/next/actions';
import { z } from 'zod';
const schema = z.object({ /* ... */ });
export const myAction = enhanceAction(async (data, user) => { /* ... */ }, { schema });
```

### File Organization
```
apps/web/app/home/[account]/shipments/
├── page.tsx                          # Server Component (DONE - Day 1)
├── _components/
│   ├── shipment-dashboard.tsx        # Customer dashboard (DONE - Day 1)
│   ├── shipment-table.tsx            # Table component (DONE - Day 1)
│   ├── shipment-filter-panel.tsx     # Filters (DONE - Day 1)
│   ├── lsp-shipment-dashboard.tsx    # LSP dashboard (NEW - Phase 4)
│   ├── upload-zone.tsx               # Drag & drop upload entry point (NEW - Phase 3)
│   ├── milestone-edit-dialog.tsx     # Manual override dialog (NEW - Phase 5)
│   └── email-card-placeholder.tsx    # Email processing placeholder (NEW - Phase 4)
├── _lib/
│   └── server/
│       ├── shipment-queries.ts       # Server-side queries (DONE - Day 1)
│       ├── shipment-actions.ts       # createShipment (DONE - Day 1)
│       ├── upload-actions.ts         # Template upload parsing + import (NEW - Phase 3)
│       └── milestone-actions.ts      # Manual override action (NEW - Phase 5)
├── [id]/
│   └── page.tsx                      # Detail page (DONE - Day 2)
└── upload/
    └── page.tsx                      # Upload flow page (NEW - Phase 3)
```

---

## TASK PLAN

### Phase 3: Upload Template Flow (~3.5 hours)

This is the most critical remaining feature — without it, DSV has no way to push milestone updates into Trizel.

#### Task 3.1: Template Download + Upload Page Route

**Files:**
- `apps/web/app/home/[account]/shipments/upload/page.tsx` (new — Server Component)
- `apps/web/app/home/[account]/shipments/_components/upload-template-page.tsx` (new — Client Component)
- `apps/web/app/home/[account]/shipments/_lib/server/template-config.ts` (new — template column definitions)

**Action:**

**template-config.ts** — Single source of truth for template columns:
```ts
export const TEMPLATE_COLUMNS = [
  { key: 'po_number', label: 'PO Number', required: true },
  { key: 'shipment_number', label: 'Shipment Number (HBL)', required: false },
  { key: 'container_number', label: 'Container Number', required: false },
  { key: 'booking_date', label: 'Booking Date', required: false, type: 'date' },
  { key: 'empty_pickup_date', label: 'Empty Pickup Date', required: false, type: 'date' },
  { key: 'container_loading_date', label: 'Container Loading Date', required: false, type: 'date' },
  { key: 'gate_in_date', label: 'Gate-In to Port', required: false, type: 'date' },
  { key: 'etd', label: 'ETD', required: false, type: 'date' },
  { key: 'atd', label: 'ATD', required: false, type: 'date' },
  { key: 'eta', label: 'ETA', required: false, type: 'date' },
  { key: 'ata', label: 'ATA', required: false, type: 'date' },
  { key: 'customs_clearance_date', label: 'Customs Clearance', required: false, type: 'date' },
  { key: 'actual_delivery_date', label: 'Actual Delivery Date', required: false, type: 'date' },
  { key: 'empty_return_date', label: 'Empty Return Date', required: false, type: 'date' },
] as const; // 14 columns per spec v1.2
```

**upload/page.tsx** — Server Component:
- Get account via slug
- Check account_type — only LSP accounts should use this route (redirect Customer accounts back to shipments list)
- Render `TeamAccountLayoutPageHeader` with breadcrumb: Home › {Account} › Shipments › Upload Template
- Render `<UploadTemplatePage />` client component

**upload-template-page.tsx** — Client Component with 3 states (per wireframe):

**State 1: EMPTY (initial)**
- "Download Template" button — generates CSV with 14 column headers from `TEMPLATE_COLUMNS`
- Drag & drop upload zone (dashed border, accepts .csv and .xlsx)
- Reference table showing all 14 columns with required/optional indicators
- Helper text: "Upload a CSV or Excel file with milestone updates. PO Number is required per row."

**State 2: PREVIEW (after file selected)**
- File name + size displayed
- Summary bar: "X rows parsed • Y to import • Z skipped • W errors"
- Data table showing parsed rows with columns:
  - Row # | PO Number | Status indicator (✓ import / ⟳ skip / ✕ error) | Changed fields with diff (old → new)
  - ETD/ETA changes highlighted with purple badge (per wireframe)
  - Error rows show reason (e.g., "PO not found", "Invalid date format")
  - Skipped rows show "No changes vs current data"
- "Cancel" button (returns to State 1)
- "Confirm Import" button (disabled if zero importable rows)

**State 3: CONFIRMED (after import)**
- Success message with import reference number: IMP-{YYYYMMDD}-{sequence}
- Summary: "X milestones updated across Y shipments"
- "Upload Another" button (returns to State 1)
- "Back to Shipments" button (navigates to list)

**UI Notes (from wireframe):**
- Upload zone: dashed border, `border-2 border-dashed border-muted-foreground/30`, centered icon + text
- Diff view: show `text-muted-foreground` for old value, `text-foreground font-medium` for new value, arrow (→) separator
- ETD/ETA diff: wrap in `bg-purple-50 text-purple-700 px-2 py-0.5 rounded` badge
- Error rows: `bg-destructive/5` background tint
- Import reference: `font-mono text-sm`

**Verify:**
- Upload page route loads for LSP account
- Download template generates CSV with correct 14 headers
- Drag & drop zone accepts files
- Cancel returns to empty state

**Done:** Upload page renders with 3-state flow, template download works

---

#### Task 3.2: CSV/XLSX Parsing Engine

**Files:**
- `apps/web/app/home/[account]/shipments/_lib/server/upload-actions.ts` (new)

**Action:**

Create two server actions:

**`parseUploadTemplate`** — Validates and parses uploaded file:
```ts
const parseUploadSchema = z.object({
  accountId: z.string().uuid(),
  fileContent: z.string(), // Base64 encoded CSV/XLSX content
  fileName: z.string(),
});
```

Logic:
1. Detect file type from extension (.csv or .xlsx)
2. Parse CSV using built-in string splitting (no external lib needed for CSV)
3. **BR-07:** Validate column headers against `TEMPLATE_COLUMNS` — reject entire file if headers don't match (return error with expected vs actual headers)
4. For each row:
   - Look up shipment by `po_number` + `account_id`
   - If no matching shipment found → mark row as ERROR ("PO not found in system")
   - If matching shipment found → compare each date field with current values
   - If all dates match current → mark row as SKIPPED ("No changes")
   - If dates differ → mark row as IMPORTABLE, build diff object: `{ field, oldValue, newValue }`
   - Validate date formats (ISO date strings) — invalid dates → mark field as ERROR
   - **BR-15:** Check milestone chronological sequence — warn (not error) if dates violate order
5. Return structured result:
```ts
{
  fileName: string,
  totalRows: number,
  rows: Array<{
    rowNumber: number,
    poNumber: string,
    status: 'import' | 'skip' | 'error',
    errorReason?: string,
    changes: Array<{ field: string, oldValue: string | null, newValue: string, isEtaEtd: boolean }>,
    warnings: string[],
  }>,
  summary: { importCount: number, skipCount: number, errorCount: number },
}
```

**`confirmTemplateImport`** — Executes the validated import:
```ts
const confirmImportSchema = z.object({
  accountId: z.string().uuid(),
  rows: z.array(z.object({
    shipmentId: z.string().uuid(),
    changes: z.array(z.object({
      field: z.string(),
      oldValue: z.string().nullable(),
      newValue: z.string(),
    })),
  })),
});
```

Logic (per importable row):
1. For each changed field:
   - **BR-13/BR-14 (ETD/ETA versioning):** If field is 'etd' or 'eta':
     - Check if `shipment_eta_history` has any entry for this shipment+field
     - If NO existing entry → insert with `is_initial=TRUE`, `previous_value=NULL`
     - If existing entries → insert with `is_initial=FALSE`, `previous_value=currentValue`
   - **BR-10 (Audit log):** Insert into `shipment_audit_log` with:
     - `field_name`, `old_value`, `new_value`
     - `change_source='template'`
     - `changed_by` = current user
     - `reason` = NULL (template uploads don't require reason — only manual overrides do per BR-09)
   - Update the shipment record with new date value
2. Auto-recalculate `phase` based on which milestones are populated:
   - If `atd` is set → phase = 'in_transit'
   - If `ata` is set → phase = 'final_mile'
   - Otherwise → phase = 'origin'
3. Auto-recalculate `status` based on milestone progression:
   - Has `booking_date` → 'booked'
   - Has `atd` → 'in_transit'
   - Has `ata` → 'arrived'
   - Has `customs_clearance_date` → 'customs'
   - Has `actual_delivery_date` → 'delivered'
   - Has `empty_return_date` → 'completed'
4. Generate import reference number: `IMP-{YYYYMMDD}-{sequential}`
5. Return: `{ importRef, updatedCount, shipmentIds }`

**Verify:**
- Parse action correctly identifies import/skip/error rows
- BR-07: File with wrong headers returns clear error
- BR-08: Row with unknown PO marked as error, row with invalid date flagged
- BR-13/BR-14: ETD/ETA changes create history entries
- BR-10: All changes logged in audit with source='template'
- Status and phase auto-update correctly

**Done:** Full parsing + import engine with business rule enforcement

---

#### Task 3.3: Wire Upload UI to Server Actions

**Files:**
- `apps/web/app/home/[account]/shipments/_components/upload-template-page.tsx` (update)

**Action:**

Wire the 3-state UI from Task 3.1 to the server actions from Task 3.2:

1. **File selection:** On drop/select, read file as base64, call `parseUploadTemplate` server action
2. **Preview state:** Render returned rows with status indicators, diffs, summary bar
3. **Confirm:** On click, call `confirmTemplateImport` with importable rows only
4. **Success state:** Show import reference, summary, navigation buttons
5. **Error handling:** Show toast for network errors, inline errors for validation failures
6. Loading states: Show spinner/skeleton during parse and during import

**Verify:**
- End-to-end: upload CSV → preview with diffs → confirm → success with reference number
- ETD/ETA changes show purple highlight in preview
- Error rows show red tint + reason
- Skipped rows show muted "No changes" text
- `pnpm typecheck` passes
- `pnpm lint:fix` passes

**Done:** Complete upload flow working end-to-end

---

### Phase 4: LSP Dashboard (~1.5 hours)

#### Task 4.1: LSP Shipment List Page

**Files:**
- `apps/web/app/home/[account]/shipments/_components/lsp-shipment-dashboard.tsx` (new — Client Component)
- `apps/web/app/home/[account]/shipments/_components/upload-zone.tsx` (new — Client Component)
- `apps/web/app/home/[account]/shipments/_components/email-card-placeholder.tsx` (new — Client Component)
- `apps/web/app/home/[account]/shipments/page.tsx` (update — add LSP branch)

**Action:**

**page.tsx update** — Add LSP rendering branch:
- If `account_type === 'lsp'`, render `<LspShipmentDashboard>` instead of `<ShipmentDashboard>`
- Pass shipments filtered by `vendor_relationship_id` (already handled by RLS + query from Day 1)

**lsp-shipment-dashboard.tsx** — Client Component matching wireframe:

Layout (top to bottom):
1. **KPI cards row** — Same 5 KPIs as Customer (Total, At Risk, Origin, In Transit, Final Mile) but scoped to LSP's shipments
2. **Upload + Email row** (50/50 split per wireframe):
   - LEFT: Upload zone — dashed border drag & drop area with "Upload Milestone Template" heading, "Drag & drop CSV/XLSX or click to browse" text, links to `/shipments/upload` route
   - RIGHT: Email processing card (PLACEHOLDER) — shows `shipment+reporting+{orgslug}@trizel.ai` email address, helper text: "Email milestone templates to this address for auto-processing. Coming soon.", disabled/muted styling to indicate it's not yet active
3. **Tab bar** — Same as Customer (All | At Risk | Origin | In Transit | Final Mile)
4. **Shipment table** — Reuse existing `<ShipmentTable>` component
5. **Subtitle** — "Your assigned shipments • {Customer Name}" in `text-muted-foreground text-sm`

**upload-zone.tsx** — Reusable upload entry point:
- Dashed border box: `border-2 border-dashed border-muted-foreground/30 rounded-lg p-8 text-center`
- Upload icon (from lucide-react: `Upload` or `FileUp`)
- "Upload Milestone Template" heading
- "Drag & drop CSV/XLSX or click to browse" subtext
- On click: navigate to `/shipments/upload`
- On drop: navigate to `/shipments/upload` with file (pass via URL state or sessionStorage)

**email-card-placeholder.tsx** — Placeholder card:
- Card with muted styling
- Email address: `shipment+reporting+{slug}@trizel.ai` in `font-mono text-sm`
- "Email templates for auto-processing — Coming Soon" in `text-muted-foreground`
- Subtle "Coming Soon" badge

**Verify:**
- LSP account loads different dashboard than Customer
- Upload zone renders with correct styling
- Clicking upload zone navigates to `/shipments/upload`
- Email card shows placeholder with org-specific email
- KPI cards reflect LSP-scoped shipment counts
- Tab filtering works on LSP-scoped data
- Subtitle shows "Your assigned shipments • {Customer Name}"

**Done:** LSP dashboard renders with upload zone, email placeholder, and scoped shipment table

---

### Phase 5: Manual Milestone Override (~1.5 hours)

#### Task 5.1: Milestone Edit Server Action

**Files:**
- `apps/web/app/home/[account]/shipments/_lib/server/milestone-actions.ts` (new)

**Action:**

Create `updateMilestone` server action:
```ts
const updateMilestoneSchema = z.object({
  accountId: z.string().uuid(),
  shipmentId: z.string().uuid(),
  field: z.string(), // milestone field name (e.g., 'booking_date', 'etd')
  newValue: z.string().date(), // ISO date string
  reason: z.string().min(10, 'Reason must be at least 10 characters'), // BR-09
});
```

Logic:
1. Fetch current shipment record
2. Get current value of the field being edited
3. **BR-09:** Validate reason exists and is ≥ 10 chars (Zod handles this)
4. **BR-15:** Check chronological sequence — warn if new date violates milestone order (but allow with reason)
5. **BR-13/BR-14 (ETD/ETA versioning):** If field is 'etd' or 'eta':
   - Same logic as template upload: check for existing history, insert with correct `is_initial` flag
6. **BR-10 (Audit log):** Insert into `shipment_audit_log` with:
   - `change_source='manual'`
   - `reason` = user-provided reason text
   - `changed_by` = current user
7. Update shipment record with new date value
8. Auto-recalculate `phase` and `status` (same logic as template import)
9. Return updated shipment data

**Verify:**
- Can update a milestone with valid reason
- Fails without reason (BR-09)
- Fails with reason < 10 chars
- Audit log entry created with source='manual' and reason
- ETD/ETA changes create history entries
- Phase and status auto-recalculate

**Done:** Manual override action enforces all business rules

---

#### Task 5.2: Milestone Edit Dialog UI

**Files:**
- `apps/web/app/home/[account]/shipments/_components/milestone-edit-dialog.tsx` (new — Client Component)
- `apps/web/app/home/[account]/shipments/[id]/page.tsx` (update — add edit icons to milestone timeline)

**Action:**

**milestone-edit-dialog.tsx** — Dialog/sheet for editing a single milestone:
- Triggered by ✎ (pencil) icon next to each milestone date on the detail page
- Dialog contents:
  - Title: "Edit {Milestone Label}" (e.g., "Edit Booking Date")
  - Current value displayed (read-only, `text-muted-foreground`)
  - Date picker for new value (use Shadcn DatePicker or native date input)
  - Reason text area: placeholder "Why is this date changing? (min 10 characters)"
  - Character count indicator below textarea (e.g., "3/10 characters")
  - Cancel button + Save button
  - Save button disabled until: new date differs from current AND reason ≥ 10 chars
- On save: call `updateMilestone` server action
- On success: close dialog, refresh detail page data (revalidate), show success toast
- On error: show inline error message

**Detail page update** — Add ✎ icons to milestone timeline:
- Each milestone row in the 3-phase timeline gets a pencil icon (`Pencil` from lucide-react)
- Icon is `text-muted-foreground/50 hover:text-primary` — subtle until hovered
- Clicking opens `<MilestoneEditDialog>` with the field name and current value
- **Permission check:** Only show ✎ icon if user has edit permission:
  - Customer: Owner/Admin roles
  - LSP: Owner/Admin/Member roles (per spec v1.2 user roles table)
  - Pass user role from server component as prop

**Verify:**
- ✎ icons appear next to each milestone on detail page
- Clicking opens dialog with correct current value
- Cannot save without reason ≥ 10 chars
- Saving updates the milestone date
- Detail page refreshes with updated data
- Audit log shows new entry with source='manual'
- ETA History tab shows new entry for ETD/ETA changes
- `pnpm typecheck` passes
- `pnpm lint:fix` passes

**Done:** Manual override working end-to-end with audit trail

---

## SEED DATA UPDATE

Add test data for verifying upload flow:

Create a test CSV file at `apps/web/app/home/[account]/shipments/_lib/test-data/sample-upload.csv` with 5 rows:
- Row 1: LOV-2024-0847 — updates ETD and ETA (should show purple diff)
- Row 2: LOV-2024-0923 — updates booking_date and gate_in_date
- Row 3: LOV-2024-1102 — no changes vs current data (should show as skipped)
- Row 4: LOV-UNKNOWN-999 — PO not in system (should show as error)
- Row 5: LOV-2024-1205 — updates with invalid date format "32/13/2026" (should show as error)

---

## GIT WORKFLOW

```bash
# Continue on existing branch
git checkout feat/shipment-tracking-v1

# After Task 3.1
git add . && git commit -m "feat(shipments): add upload template page with 3-state flow"

# After Task 3.2
git add . && git commit -m "feat(shipments): add CSV parsing engine with BR-07/08/13/14/15"

# After Task 3.3
git add . && git commit -m "feat(shipments): wire upload UI to server actions — end-to-end flow"

# After Task 4.1
git add . && git commit -m "feat(shipments): add LSP dashboard with upload zone + email placeholder"

# After Task 5.1
git add . && git commit -m "feat(shipments): add manual milestone override action with BR-09/10"

# After Task 5.2
git add . && git commit -m "feat(shipments): add milestone edit dialog on detail page"

# After verify passes
git push origin feat/shipment-tracking-v1
```

---

## WHAT'S DEFERRED (Sprint 4+)

- Email processing (auto-ingest templates via `shipment+reporting@trizel.ai`) → Sprint 4
- Lead time calculations & at-risk auto-flagging (BR-03, BR-05, BR-06, BR-12) → Sprint 4
- Export CSV/XLSX → Sprint 4
- Route map with interpolated vessel position → Sprint 5+
- Supplier performance analytics → Phase 2

---

## VERIFICATION CHECKLIST (/gsd:verify)

### Upload Template (Phase 3)
- [ ] Upload page loads at `/shipments/upload` for LSP account
- [ ] Download template generates CSV with 14 correct columns
- [ ] Upload zone accepts .csv file via drag & drop
- [ ] Upload zone accepts .csv file via click-to-browse
- [ ] BR-07: File with wrong headers shows clear error with expected vs actual
- [ ] BR-08: Row with unknown PO shows error, row with bad date flagged
- [ ] Preview shows correct import/skip/error counts in summary bar
- [ ] ETD/ETA diffs highlighted with purple badge
- [ ] Error rows have red background tint
- [ ] Skipped rows show "No changes" in muted text
- [ ] Confirm import creates audit log entries (source='template')
- [ ] BR-13/BR-14: ETD/ETA changes create history entries with correct is_initial flag
- [ ] Import reference number generated (IMP-YYYYMMDD-NNN)
- [ ] Success state shows summary and navigation buttons
- [ ] Phase and status auto-recalculated after import

### LSP Dashboard (Phase 4)
- [ ] LSP account sees different dashboard than Customer account
- [ ] Upload zone renders at top of LSP list page (50% width)
- [ ] Email placeholder card renders next to upload zone (50% width)
- [ ] Upload zone click navigates to `/shipments/upload`
- [ ] Subtitle shows "Your assigned shipments • {Customer Name}"
- [ ] KPI cards reflect LSP-scoped data
- [ ] Tab filtering works on LSP data
- [ ] Shipment table reuses existing component

### Manual Override (Phase 5)
- [ ] ✎ pencil icons visible on milestone timeline (detail page)
- [ ] Icons only show for users with correct role permissions
- [ ] Clicking ✎ opens edit dialog with current value
- [ ] BR-09: Cannot save without reason (min 10 chars)
- [ ] Character count shows below reason textarea
- [ ] Saving updates the milestone date on the shipment
- [ ] BR-10: Audit log entry created with source='manual' and reason text
- [ ] BR-13/BR-14: ETD/ETA changes versioned in history table
- [ ] BR-15: Chronological warning shown if dates violate sequence
- [ ] Detail page refreshes with updated data after save
- [ ] Success toast shown after save

### General
- [ ] `pnpm typecheck` — zero errors
- [ ] `pnpm lint:fix` — zero warnings
- [ ] All 6 commits clean on `feat/shipment-tracking-v1`
- [ ] No hardcoded hex colors — all Tailwind semantic classes
- [ ] No wireframe fonts — uses app's configured fonts
