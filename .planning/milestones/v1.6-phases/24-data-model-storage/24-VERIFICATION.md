---
phase: 24-data-model-storage
verified: 2026-03-28T00:00:00Z
status: passed
score: 4/4 must-haves verified
gaps: []
human_verification:
  - test: "Navigate to sidebar and confirm Purchase Orders appears between Rate Cards and Shipments"
    expected: "ClipboardList icon, label 'Purchase Orders', correct position in nav"
    why_human: "Navigation rendering and visual position require browser verification"
  - test: "Upload an .xlsx file via the Upload PO dialog and confirm the Draft record appears in the table"
    expected: "Toast 'PO uploaded — Draft record created.', dialog closes, row appears with Draft badge"
    why_human: "Upload flow requires live Supabase Storage bucket and migration applied"
  - test: "Upload a .pdf file and confirm the error message appears"
    expected: "Alert shows 'Only .xlsx and .xls files are accepted.'"
    why_human: "File validation UX requires browser interaction"
---

# Phase 24: Data Model & Storage Verification Report

**Phase Goal:** The PO data foundation exists — tables, RLS, storage, and a basic list screen users can see
**Verified:** 2026-03-28
**Status:** passed
**Re-verification:** No — initial verification

## Goal Achievement

### Observable Truths

| # | Truth | Status | Evidence |
|---|-------|--------|----------|
| 1 | A purchase_orders record can be created with po_number, store_name, country, po_type, and status fields scoped to the correct account_id | VERIFIED | `70-purchase-orders-core.sql` lines 26-55: table exists with all required fields, `account_id uuid references public.accounts(id) on delete cascade not null` |
| 2 | A purchase_order_line_items record links to a parent PO with lovisa_item_no, supplier, qty, price, and section fields | VERIFIED | `70-purchase-orders-core.sql` lines 71-101: all required fields present — lovisa_item_no, supplier, qty, price_per_unit, total_price, section (varchar free text per D-17) |
| 3 | User can upload an Excel file and the raw file is retained in Supabase Storage under the account_id path | VERIFIED | `73-po-documents-storage.sql`: po-documents bucket (private, 10MB, xlsx/xls MIME types); `po-upload-dialog.tsx` line 116: path `${accountId}/purchase-orders/${poFolder}/${timestamp}_${selectedFile.name}`; `po-actions.ts` stores `raw_file_url` and `raw_file_name` |
| 4 | User can see a list of uploaded POs showing PO number, store, country, status, and upload date | VERIFIED | `po-table.tsx`: 7-column table renders po_number, store_name, country, po_type (badge), status (badge), line_item_count, formatted created_at; `po-queries.ts` fetches from purchase_orders with nested line item count |

**Score:** 4/4 truths verified

### Required Artifacts

| Artifact | Expected | Status | Details |
|----------|----------|--------|---------|
| `apps/web/supabase/schemas/70-purchase-orders-core.sql` | purchase_orders and purchase_order_line_items tables with enums | VERIFIED | 2 enum types, 2 tables, 5 indexes, 4 triggers. Deviation: column is `last_modified` not `updated_at` (renamed in commit 3d2df903 — intentional, confirmed working) |
| `apps/web/supabase/schemas/71-purchase-orders-permissions.sql` | purchase_orders.view and purchase_orders.manage permissions with helper functions | VERIFIED | Both `alter type` statements present; `can_view_purchase_orders` and `can_manage_purchase_orders` SECURITY DEFINER functions with grants |
| `apps/web/supabase/schemas/72-purchase-orders-rls.sql` | RLS policies for both PO tables | VERIFIED | RLS enabled on both tables, revoke/grant pattern, 8 policies (4 per table) |
| `apps/web/supabase/schemas/73-po-documents-storage.sql` | po-documents private storage bucket with RLS | VERIFIED | Bucket: private, 10485760 bytes limit, xlsx/xls MIME types, 4 storage RLS policies |
| `apps/web/app/home/[account]/purchase-orders/page.tsx` | PO list page server component | VERIFIED | Fetches account, user, purchaseOrders in parallel; checks membership for canUpload; passes to PoListClient |
| `apps/web/app/home/[account]/purchase-orders/_components/po-table.tsx` | PO list table with 7 columns | VERIFIED | All 7 columns present; en-AU date formatting; PoStatusBadge and PoTypeBadge used |
| `apps/web/app/home/[account]/purchase-orders/_components/po-upload-dialog.tsx` | Upload dialog with file drop zone | VERIFIED | Dialog with drag-and-drop handlers, file validation, 10MB limit, po-documents bucket upload, toast success, router.refresh() |
| `apps/web/app/home/[account]/purchase-orders/_lib/server/po-actions.ts` | createDraftPurchaseOrder server action | VERIFIED | `enhanceAction` with Zod schema, inserts to purchase_orders with status 'draft', stores storagePath in raw_file_url |
| `apps/web/config/team-account-navigation.config.tsx` | Purchase Orders sidebar nav item | VERIFIED | ClipboardList icon, path `/home/${account}/purchase-orders`, positioned before Shipments at index 3 |

### Key Link Verification

| From | To | Via | Status | Details |
|------|----|-----|--------|---------|
| `purchase-orders/page.tsx` | `po-queries.ts` | `getPurchaseOrders` call | WIRED | Line 29: `getPurchaseOrders(account.id)` called in Promise.all, result passed to PoListClient as `purchaseOrders` |
| `po-upload-dialog.tsx` | `po-actions.ts` | `createDraftPurchaseOrder` call | WIRED | Line 129: `await createDraftPurchaseOrder({ accountId, fileName: selectedFile.name, storagePath })` |
| `po-actions.ts` | Supabase Storage po-documents bucket | `raw_file_url` storage path | WIRED | Upload path built in dialog (line 116), passed as `storagePath` to action, stored in `raw_file_url` column |
| `po-list-client.tsx` | `po-table.tsx` + `po-upload-dialog.tsx` | Conditional render + dialog state | WIRED | Lines 43-54: renders PoTable when data exists, PoEmptyState otherwise; PoUploadDialog controlled by `uploadOpen` state |
| `72-purchase-orders-rls.sql` | `71-purchase-orders-permissions.sql` | `can_view_purchase_orders` / `can_manage_purchase_orders` | WIRED | All 8 RLS policies reference one of the two helper functions |
| `73-po-documents-storage.sql` | `71-purchase-orders-permissions.sql` | Storage RLS uses permission helpers | WIRED | All 4 storage policies reference `can_view_purchase_orders` or `can_manage_purchase_orders` or `is_account_owner` |

### Data-Flow Trace (Level 4)

| Artifact | Data Variable | Source | Produces Real Data | Status |
|----------|---------------|--------|--------------------|--------|
| `po-table.tsx` | `purchaseOrders` prop | `getPurchaseOrders(accountId)` in `page.tsx` | Yes — `.from('purchase_orders').select(...).eq('account_id', accountId).order('created_at', { ascending: false })` | FLOWING |
| `po-list-client.tsx` | `purchaseOrders` prop | Passed from `page.tsx` server component | Yes — same DB query chain | FLOWING |
| `po-upload-dialog.tsx` | `accountId` prop | `account.id` from DB lookup in `page.tsx` | Yes — `.from('accounts').select('id').eq('slug', accountSlug).single()` | FLOWING |

**Note on `any` cast:** `po-queries.ts` and `po-actions.ts` use `as any` on the Supabase client because TypeScript types are not yet generated for the `purchase_orders` table (migration must be applied first). Return types are explicitly annotated. This is a known intentional pattern for pre-migration code, not a stub. The `any` cast does not affect the data flow — real DB queries execute at runtime.

### Behavioral Spot-Checks

Step 7b: SKIPPED — phase produces Next.js server components and SQL schemas, not runnable CLI tools or standalone modules. Upload flow requires a live Supabase instance with migration applied. Human verification covers this.

### Requirements Coverage

| Requirement | Source Plan | Description | Status | Evidence |
|-------------|-------------|-------------|--------|----------|
| DATA-01 | 24-01 | purchase_orders table with account_id RLS, po_number, revision, store_name, store_number, country, po_type, status, raw_file_url | SATISFIED | `70-purchase-orders-core.sql` contains all fields; RLS in `72-purchase-orders-rls.sql` via helper functions |
| DATA-02 | 24-01 | purchase_order_line_items table with lovisa_item_no, supplier_item_no, description, qty, pick_warehouse, supplier, price_per_unit, total_price, section | SATISFIED | `70-purchase-orders-core.sql` lines 71-101 contain all required fields |
| DATA-03 | 24-01, 24-02 | User can upload Excel PO file to Supabase Storage with raw file retained under account_id path isolation | SATISFIED | `73-po-documents-storage.sql` defines po-documents bucket; `po-upload-dialog.tsx` implements upload with account_id path; `po-actions.ts` saves storagePath to raw_file_url |
| DATA-04 | 24-02 | User can view a list of uploaded POs with PO#, store, country, status, and date columns | SATISFIED | `po-table.tsx` renders all required columns; `po-queries.ts` fetches real data from purchase_orders |

All 4 phase requirements (DATA-01 through DATA-04) are SATISFIED. No orphaned requirements found — all 4 declared in PLAN frontmatter match REQUIREMENTS.md Phase 24 entries.

### Anti-Patterns Found

| File | Line | Pattern | Severity | Impact |
|------|------|---------|----------|--------|
| `po-queries.ts` | 10 | `as any` on Supabase client | Info | Pre-migration type workaround. Intentional — explicitly annotated return type `Promise<PurchaseOrderListItem[]>`. Not a stub. |
| `po-actions.ts` | 18 | `as any` on Supabase client | Info | Same pre-migration pattern. Explicitly documented in SUMMARY.md decisions. Not a stub. |
| `po-actions.ts` | 25 | `po_number: \`DRAFT-${Date.now()}\`` | Info | Placeholder PO number. Intentional per decision D-08 — Phase 25 AI extraction replaces with actual LOV number. Not a defect. |
| `po-schemas.ts` | 3 | `UploadPurchaseOrderSchema` has `fileUrl` field, but `po-actions.ts` uses `storagePath` | Warning | Schema mismatch — `po-schemas.ts` exports `UploadPurchaseOrderSchema` with `fileUrl: z.string()` but this schema is not used by `po-actions.ts` (which defines its own `UploadPoSchema` with `storagePath`). `po-schemas.ts` schema is currently orphaned. Does not break functionality — `po-actions.ts` uses its own internal schema. |

**Anti-pattern verdict:** No blockers. The `any` casts are pre-migration workarounds that will be resolved post-typegen. The `po-schemas.ts` / `po-actions.ts` schema mismatch (fileUrl vs storagePath) is a minor inconsistency but does not affect functionality since the server action uses its own inline Zod schema.

### Human Verification Required

#### 1. Sidebar Navigation Position

**Test:** Open any team account in the browser. Check left sidebar.
**Expected:** "Purchase Orders" with ClipboardList icon appears between "Rate Cards" and "Shipments" (position 4 in the list, 0-indexed after Dashboard, Invoice Management, Rate Cards).
**Why human:** Navigation rendering and visual ordering cannot be verified without a browser.

#### 2. Full Upload Flow (requires migration applied)

**Test:**
1. Run migration commands: `pnpm --filter web supabase migration new create_purchase_orders` → copy SQL from schemas 70–73 → `pnpm --filter web supabase db push` → `pnpm supabase:web:typegen`
2. Navigate to `/home/[account]/purchase-orders`
3. Verify empty state: FileSpreadsheet icon, text "No purchase orders yet"
4. Click "Upload PO" → dialog opens titled "Upload Purchase Order"
5. Drop or select a `.xlsx` file → filename chip appears
6. Click "Upload PO" → spinner shows "Uploading..."
7. On success: toast "PO uploaded — Draft record created.", dialog closes, PO row appears

**Expected:** Draft status badge (muted/gray), correct PO# (DRAFT-timestamp), en-AU date, line_item_count = 0
**Why human:** Requires live Supabase Storage bucket and applied migration.

#### 3. File Validation Errors

**Test:** Open the Upload PO dialog and attempt to upload:
(a) A `.pdf` file
(b) A file over 10MB
**Expected:** (a) Alert "Only .xlsx and .xls files are accepted." (b) Alert "File exceeds 10MB limit. Please reduce file size."
**Why human:** File system interaction requires browser.

### Gaps Summary

No gaps found. All 4 success criteria are verifiably implemented in the codebase:

1. `purchase_orders` table has all required fields scoped to `account_id` with unique constraint on `(account_id, po_number, revision)`.
2. `purchase_order_line_items` has all DATA-02 fields linked to parent PO via `purchase_order_id` and `account_id`.
3. po-documents storage bucket exists (private, 10MB, xlsx/xls only) with account_id path isolation enforced in both the storage RLS policies and the upload dialog's path construction.
4. PO list page at `/home/[account]/purchase-orders` renders a 7-column table (PO#, Store, Country, PO Type, Status, Line Items, Upload Date) sourced from a real DB query.

Minor observation: The `UploadPurchaseOrderSchema` in `po-schemas.ts` uses `fileUrl` but the server action's internal `UploadPoSchema` uses `storagePath`. These are separate schemas and functionality is unaffected, but the exported schema in `po-schemas.ts` is unused. This is worth cleaning up post-typegen.

---

_Verified: 2026-03-28_
_Verifier: Claude (gsd-verifier)_
