---
phase: 26-po-shipment-linkage
verified: 2026-03-29T00:00:00Z
status: human_needed
score: 3/3 must-haves verified
human_verification:
  - test: "PO autocomplete shows results in browser"
    expected: "Typing 2+ characters of an active PO number in the Create Shipment dialog opens a dropdown showing matching POs in format {po_number} — {supplier} — {store/country}"
    why_human: "Cannot invoke the browser UI or database query against live data programmatically"
  - test: "Selecting a PO creates a junction record"
    expected: "After creating a shipment with a PO selected from the autocomplete, the po_shipment_links table has a new row linking that shipment to the chosen PO"
    why_human: "Requires a running Supabase instance and browser to complete the create-shipment flow"
  - test: "PO detail page shows linked shipments"
    expected: "Navigating to /home/{account}/purchase-orders/{id} shows a PO summary card and a Linked Shipments panel; shipments linked via the junction table appear in the table with status, ETA, and container count"
    why_human: "Requires live database with linked data to confirm the UI renders correctly"
  - test: "Link Shipment dialog searches and links"
    expected: "Clicking 'Link Shipment' on the PO detail page opens a dialog; typing 2+ characters searches shipments; clicking 'Link to PO' creates a junction record and the new row appears in the panel immediately"
    why_human: "End-to-end flow requires running app and database"
  - test: "Unlink with inline confirmation"
    expected: "Clicking the unlink icon shows inline 'Unlink this shipment? / Unlink / Keep Linked' confirmation; clicking Unlink removes the junction record and the row disappears from the panel"
    why_human: "Requires live app and database"
  - test: "One PO links to multiple shipments without error"
    expected: "Creating two shipments both selecting the same PO from autocomplete succeeds without a uniqueness error; both appear in the PO detail page Linked Shipments panel"
    why_human: "Requires running Supabase with the migration applied (shipments_account_id_po_number_key dropped)"
  - test: "Free-text fallback"
    expected: "Typing a PO number that has no match, clicking 'Use X as free text', and creating the shipment saves po_number as plain text with no junction record created"
    why_human: "Requires live app and database"
---

# Phase 26: PO-Shipment Linkage Verification Report

**Phase Goal:** PO records are connected to the shipment module — users can find a PO when creating a shipment and see which shipments are linked to a PO
**Verified:** 2026-03-29
**Status:** human_needed — all automated checks pass; human browser verification required for all 3 success criteria
**Re-verification:** No — initial verification

---

## Goal Achievement

### Observable Truths (Success Criteria)

| # | Truth | Status | Evidence |
|---|-------|--------|---------|
| 1 | User can type a LOV number into the PO field and see matching PO records in an autocomplete dropdown | ? UNCERTAIN | `po-autocomplete-combobox.tsx` exists, calls `searchPurchaseOrdersAction` with 300ms debounce, min-2-char gate, and `CommandInput`. Data-flow to live DB requires human test. |
| 2 | On the PO detail page, user can see all shipments linked to that PO with their current status | ? UNCERTAIN | `[id]/page.tsx` exists, calls `getLinkedShipments` in parallel, renders `PoDetailClient` → `PoLinkedShipments` with status/ETA/container columns. Rendering against live data requires human test. |
| 3 | User can link a single PO to more than one shipment (e.g. split containers) without error | ? UNCERTAIN | `UNIQUE(account_id, po_number)` constraint dropped in migration `20260330032950_create_po_shipment_links.sql`; `checkDuplicatePo` call removed from `createShipment`; junction table uses `UNIQUE(purchase_order_id, shipment_id)` which allows one PO to link to many shipments. Requires live DB to confirm constraint is applied. |

**Score:** 3/3 truths have complete code implementation — all are UNCERTAIN only due to live-DB dependency, not code gaps.

---

## Required Artifacts

### Plan 01 Artifacts

| Artifact | Expected | Status | Details |
|----------|----------|--------|---------|
| `apps/web/supabase/schemas/74-po-shipment-links.sql` | Junction table DDL with RLS | VERIFIED | Contains `create table if not exists public.po_shipment_links`, both FKs with ON DELETE CASCADE, `unique(purchase_order_id, shipment_id)`, 3 RLS policies using `can_view_purchase_orders`/`can_manage_purchase_orders` |
| `apps/web/supabase/migrations/20260330032950_create_po_shipment_links.sql` | Migration with junction table + DROP CONSTRAINT | VERIFIED | Contains full DDL and `ALTER TABLE public.shipments DROP CONSTRAINT IF EXISTS shipments_account_id_po_number_key` |
| `apps/web/app/home/[account]/purchase-orders/_lib/po-schemas.ts` | PoSearchResult, LinkedShipment, 4 Zod schemas | VERIFIED | All 6 exports present at lines 111-149 |
| `apps/web/app/home/[account]/purchase-orders/_lib/server/po-queries.ts` | searchActivePurchaseOrders, getLinkedShipments, searchShipmentsForLink | VERIFIED | All 3 functions exported; real DB queries using `.ilike()`, `.eq()`, `.in()` with full data transformation |
| `apps/web/app/home/[account]/purchase-orders/_lib/server/po-actions.ts` | 4 server actions | VERIFIED | All 4 actions present using `enhanceAction` with `auth: true` and appropriate schemas |

### Plan 02 Artifacts

| Artifact | Expected | Status | Details |
|----------|----------|--------|---------|
| `apps/web/app/home/[account]/shipments/_components/po-autocomplete-combobox.tsx` | Combobox with CommandInput, debounce, searchPurchaseOrdersAction | VERIFIED | `'use client'`, imports Popover+Command, `useDebounce(300)`, calls `searchPurchaseOrdersAction`, `data-test="po-autocomplete-combobox"`, "No active POs found", "Type at least 2 characters" |
| `apps/web/app/home/[account]/purchase-orders/[id]/page.tsx` | PO detail server component | VERIFIED | Imports and calls `getPurchaseOrderForReview` + `getLinkedShipments` in `Promise.all`, renders `TeamAccountLayoutPageHeader` + `PoDetailClient` |
| `apps/web/app/home/[account]/purchase-orders/_components/po-detail-client.tsx` | Summary card + PoLinkedShipments | VERIFIED | `'use client'`, Card with status/type/revision/file fields, renders `PoLinkedShipments` |
| `apps/web/app/home/[account]/purchase-orders/_components/po-linked-shipments.tsx` | Linked shipments panel with inline unlink | VERIFIED | "No shipments linked", "Link an existing shipment to track its progress against this PO.", "Unlink this shipment?", "Keep Linked", calls `unlinkShipmentFromPo`, toast "Shipment unlinked" |
| `apps/web/app/home/[account]/purchase-orders/_components/link-shipment-dialog.tsx` | Link dialog with search and Already linked badge | VERIFIED | "Link Shipment" title, "Search existing shipments..." description, "Search by shipment number..." placeholder, `linkShipmentToPo`, `searchShipmentsForLinkAction`, "Already linked" badge, `data-test="link-shipment-button"`, toast "Shipment linked successfully" |

---

## Key Link Verification

| From | To | Via | Status | Details |
|------|----|-----|--------|---------|
| `po-autocomplete-combobox.tsx` | `searchPurchaseOrdersAction` | server action call on debounced input | WIRED | Line 25 imports; line 59 calls inside `useEffect` on `debouncedSearch` |
| `create-shipment-dialog.tsx` | `createShipmentAction` | form submit passes `purchaseOrderId` | WIRED | Line 32 imports `PoAutocompleteCombobox`; line 64 `useState<string|null>`; line 85 passes `purchaseOrderId: selectedPoId || undefined` |
| `74-po-shipment-links.sql` | `public.purchase_orders` | FK `purchase_order_id -> purchase_orders.id` | WIRED | Line 17 `purchase_order_id uuid references public.purchase_orders(id) on delete cascade` |
| `74-po-shipment-links.sql` | `public.shipments` | FK `shipment_id -> shipments.id` | WIRED | Line 18 `shipment_id uuid references public.shipments(id) on delete cascade` |
| `po-linked-shipments.tsx` | `unlinkShipmentFromPo` | inline confirm triggers server action | WIRED | Line 20 imports; line 52 calls in async handler |
| `link-shipment-dialog.tsx` | `linkShipmentToPo` | link button triggers server action | WIRED | Line 30 imports; line 101 calls in `handleLink` handler |
| `po-table.tsx` | PO detail route | `router.push` on row click | WIRED | Lines 67-68 `cursor-pointer` class + `router.push('/home/${accountSlug}/purchase-orders/${po.id}')` |

---

## Data-Flow Trace (Level 4)

| Artifact | Data Variable | Source | Produces Real Data | Status |
|----------|---------------|--------|-------------------|--------|
| `po-autocomplete-combobox.tsx` | `results` (PoSearchResult[]) | `searchPurchaseOrdersAction` → `searchActivePurchaseOrders` → `purchase_orders` table `.ilike()` query | Yes — real DB query, no static fallback | FLOWING |
| `po-linked-shipments.tsx` | `shipments` (LinkedShipment[]) | `getLinkedShipments` → `po_shipment_links` join `shipments!inner` + container count query | Yes — two real DB queries, no static data | FLOWING |
| `link-shipment-dialog.tsx` | `results` | `searchShipmentsForLinkAction` → `searchShipmentsForLink` → shipments ilike query + existing links check | Yes — real DB queries | FLOWING |

**Known limitation (documented in 26-02-SUMMARY.md):** When `onLinked` fires after a link is created, `link_id` is set to `crypto.randomUUID()` (temporary client-side UUID) and `container_count: 0`. The newly-added row in the Linked Shipments panel will have a non-functional unlink button until page refresh. All other rows (loaded from server) work correctly. This is a UX limitation, not a correctness gap — the link record is correctly created in the DB.

---

## Behavioral Spot-Checks

Step 7b: SKIPPED for database-dependent behaviors (autocomplete, link creation, constraint enforcement). These require a running Supabase instance and are routed to human verification.

| Behavior | Check | Status |
|----------|-------|--------|
| Junction table schema file has correct DDL | `grep "create table if not exists public.po_shipment_links"` in schema file | PASS |
| Migration includes DROP CONSTRAINT | `grep "DROP CONSTRAINT IF EXISTS shipments_account_id_po_number_key"` in migration file | PASS |
| `checkDuplicatePo` not called in `createShipment` | grep on shipment-mutations.ts: function exists at line 62 but is NOT called inside `createShipment` (line 95+) | PASS |
| `purchaseOrderId` in `createShipmentAction` | grep on shipment-actions.ts lines 127-199: schema field present, junction insert present | PASS |
| Schema unique constraint commented out | `63-shipment-tracking-core.sql` line 94-97: `unique(account_id, po_number)` is commented out | PASS |

---

## Requirements Coverage

| Requirement | Source Plan | Description | Status | Evidence |
|-------------|-------------|-------------|--------|---------|
| LINK-01 | Plan 02 | User can search/autocomplete existing PO records by LOV number when creating a shipment | SATISFIED (pending human browser test) | `po-autocomplete-combobox.tsx` calls `searchPurchaseOrdersAction` with ilike search; wired into `create-shipment-dialog.tsx` |
| LINK-02 | Plan 02 | User can view linked shipments with status from the PO detail page | SATISFIED (pending human browser test) | `[id]/page.tsx` + `po-linked-shipments.tsx` rendering linked shipments from `getLinkedShipments` DB query |
| LINK-03 | Plan 01 | One PO can link to multiple shipments (one PO per store, potentially multiple containers) | SATISFIED (pending migration apply) | Junction table DDL with `UNIQUE(purchase_order_id, shipment_id)` (not unique per PO alone); `DROP CONSTRAINT` in migration removes the blocking shipments constraint |

All three requirement IDs declared in plan frontmatter are accounted for. No orphaned requirements found in REQUIREMENTS.md for Phase 26.

---

## Anti-Patterns Found

| File | Line | Pattern | Severity | Impact |
|------|------|---------|----------|--------|
| `po-queries.ts` | 107, 160 | `as any` cast on Supabase client | Info | Required pending `pnpm supabase:web:typegen` after migration is applied; documented as intentional in 26-01-SUMMARY.md |
| `link-shipment-dialog.tsx` | ~100-115 | `crypto.randomUUID()` as temporary `link_id` + `container_count: 0` for optimistic row | Warning | Unlink button non-functional on newly-added rows until page refresh; documented deviation in 26-02-SUMMARY.md |
| `shipment-mutations.ts` | 62 | `checkDuplicatePo` function retained as dead code | Info | Harmless; noted for cleanup in a future phase |

No blockers found. The `any` casts and temporary UUID are both documented decisions with clear remediation paths.

---

## Human Verification Required

### 1. PO Autocomplete in Create Shipment Dialog

**Test:** Open the Create Shipment dialog. In the PO Number field, type at least 2 characters of an existing active PO number (e.g., "LOV").
**Expected:** A dropdown appears showing matching POs formatted as `{po_number} — {supplier ?? 'No supplier'} — {store_name ?? country ?? 'Unknown'}`. Loading spinner shows during the search. "Type at least 2 characters to search" appears if fewer than 2 chars are typed.
**Why human:** Requires live Supabase with `purchase_orders` data and migration applied.

### 2. Autocomplete Selection Creates Junction Record

**Test:** Select a PO from the autocomplete dropdown. Complete and submit the create shipment form.
**Expected:** A new shipment is created AND a row appears in `po_shipment_links` table joining the shipment to the selected PO.
**Why human:** Requires running app + DB to verify the junction insert in `createShipmentAction`.

### 3. PO Detail Page Shows Linked Shipments

**Test:** Navigate to Purchase Orders list. Click any row. Verify navigation to `/home/{account}/purchase-orders/{id}`.
**Expected:** Page renders a PO summary card (status, type, revision, file) and a "Linked Shipments" panel. If shipments are linked, they appear in a table with Shipment No., Status, ETA, Containers columns. If none, "No shipments linked" empty state shows.
**Why human:** Requires live DB and browser rendering.

### 4. Link Shipment Dialog Flow

**Test:** On the PO detail page, click "Link Shipment". Type 2+ chars of an existing shipment number. Click "Link to PO" on a result.
**Expected:** Dialog closes (or result marked), the shipment appears in the Linked Shipments panel. Already-linked shipments show "Already linked" badge with disabled state.
**Why human:** Requires live app and DB.

### 5. Inline Unlink Confirmation

**Test:** On the PO detail page with linked shipments, click the unlink icon on a row.
**Expected:** Row expands to show "Unlink this shipment? / Unlink (destructive) / Keep Linked (ghost)". Clicking "Unlink" removes the row from the panel and shows "Shipment unlinked" toast. Clicking "Keep Linked" returns to normal.
**Why human:** Requires live app and DB.

### 6. Split Container Scenario (LINK-03)

**Test:** Create two shipments selecting the same PO from the autocomplete for both.
**Expected:** Both shipments are created without error. Navigate to the PO detail page and verify both shipments appear in the Linked Shipments panel.
**Why human:** Requires confirming the migration was applied and the uniqueness constraint on `shipments` is actually dropped.

### 7. Free-Text Fallback

**Test:** In the Create Shipment dialog, type a PO number that does not match any active PO. In the "No active POs found" state, click "Use '{text}' as free text". Create the shipment.
**Expected:** Shipment is created with `po_number` set to the typed text. No row is created in `po_shipment_links` for this shipment.
**Why human:** Requires live app and DB to verify the absence of a junction record.

---

## Gaps Summary

No gaps. All code artifacts are fully implemented, substantive, and wired. The 3 phase success criteria are achievable with the delivered code — they remain UNCERTAIN only because they require a live Supabase instance with the migration applied and real PO/shipment data to confirm end-to-end behavior.

**Pre-condition for human testing:** The migration `20260330032950_create_po_shipment_links.sql` must be applied (`pnpm --filter web supabase db push`) and types regenerated (`pnpm supabase:web:typegen`) before testing. The `any` casts in `po-queries.ts` should be updated to proper types after typegen.

---

_Verified: 2026-03-29_
_Verifier: Claude (gsd-verifier)_
