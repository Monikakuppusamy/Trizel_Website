---
phase: 41-save-action-upsert-pos-insert-line-items-confirmed-state
verified: 2026-04-26T10:50:00Z
human_uat_confirmed: 2026-04-26T21:40:00Z
status: passed
score: 6/6 must-haves verified
overrides_applied: 1
overrides:
  - must_have: "Clicking 'Confirm Upload' persists every valid PO via UPSERT ON CONFLICT (account_id, po_number)"
    reason: "Implementation uses Path C (SELECT-then-INSERT-or-UPDATE with coalesce(revision,'') normalization) instead of SQL UPSERT ON CONFLICT. This is deliberate per D-01/D-02: Postgres treats NULL as distinct in unique constraints, so ON CONFLICT would insert duplicate rows when re-uploading 'PO-001 with null revision'. Path C achieves the same goal (no duplicates, existing rows updated) with correct NULL-revision semantics. Documented in 41-CONTEXT.md and 41-01-SUMMARY.md."
    accepted_by: "phase-context"
    accepted_at: "2026-04-26T00:00:00Z"
human_verification:
  - test: "End-to-end DB verification — 3 POs × 5 line items"
    expected: "After uploading a 3-PO × 5-line-item workbook, exactly 3 new purchase_orders rows exist in the DB and exactly 15 po_line_items rows are tagged with the correct account_id and purchase_order_id foreign keys. Re-uploading the same file produces 0 new rows (all 3 become updates) and the line items are replaced not appended (still 15 rows, not 30)."
    why_human: "Requires running a real upload against the local Supabase instance. Cannot verify DB row counts programmatically without executing a live query against the running database."
  - test: "po_type preservation on UPDATE path"
    expected: "Setting a purchase_orders row to po_type='ex_china' manually, then re-uploading the same PO, leaves po_type='ex_china' unchanged. The confirmed state counts show 0 created, 1 updated."
    why_human: "Requires a running Supabase instance and manual DB state setup before the upload. Cannot verify UPDATE-branch column exclusion without a live DB test."
  - test: "View Purchase Orders navigation + fresh data"
    expected: "Clicking 'View Purchase Orders' after a successful confirm navigates to the PO list and the newly created/updated POs appear immediately without a manual refresh."
    why_human: "Requires browser interaction to verify revalidatePath + Link navigation. Playwright e2e coverage deferred per Plan 05 scope note."
---

# Phase 41: Save Action — Upsert POs + Insert Line Items + Confirmed State Verification Report

**Phase Goal:** Clicking "Confirm Upload" persists every valid PO via UPSERT ON CONFLICT (account_id, po_number), fully replaces line items per PO under purchase_order_id, defaults po_type='local_pick' only on INSERT (preserving the existing value on UPDATE so manual single-PO review edits survive), and transitions the page to a confirmed success state with X created, Y updated, Z errors and a "View Purchase Orders" link to the PO list.
**Verified:** 2026-04-26T10:50:00Z
**Status:** human_needed
**Re-verification:** No — initial verification

**Note on UPSERT deviation:** The ROADMAP goal uses "UPSERT ON CONFLICT" language but the implementation uses Path C (SELECT-then-INSERT-or-UPDATE). This is a documented, deliberate deviation (41-CONTEXT.md D-01/D-02) because Postgres treats NULL as distinct in unique constraints — SQL UPSERT ON CONFLICT (account_id, po_number, revision) would insert duplicate rows when revision IS NULL. Path C with coalesce(revision,'') normalization achieves identical upsert semantics correctly. The override is applied; goal is still achieved.

---

## Goal Achievement

### Observable Truths

| # | Truth | Status | Evidence |
|---|-------|--------|----------|
| 1 | Clicking Confirm Upload persists each valid PO via Path C (SELECT-then-INSERT-or-UPDATE) with NULL-revision normalization; no duplicates created on re-upload | PASSED (override) | Migration `20260426145100_trz13_po_save_rpc.sql` L46-144: `select id into v_po_id ... and coalesce(revision, '') = coalesce(v_revision, '')` with INSERT on null result and UPDATE on found row |
| 2 | For each upserted PO, line items are full-replaced under purchase_order_id (delete-then-insert in po_line_items) | VERIFIED | Migration L113-138: `delete from public.po_line_items where purchase_order_id = v_po_id and account_id = p_account_id` followed by `insert into public.po_line_items ... from jsonb_array_elements(p_line_items)` |
| 3 | INSERT path sets po_type='local_pick'; UPDATE path never touches po_type (or status, created_*, raw_file_*) | VERIFIED | Migration L92-93: INSERT VALUES includes `'local_pick', 'active'`; UPDATE SET clause L102-108 contains only `store_name`, `store_number`, `country`, `currency`, `supplier`, `order_date` — po_type absent |
| 4 | Page transitions to confirmed state showing "Upload Complete" with precise X created, Y updated, Z errors counts | VERIFIED | po-upload-page.tsx L408-486: `flowState === 'confirmed' && uploadResult` branch renders `data-test="po-confirmed-page"`, `data-test="po-confirmed-counts"` with `data-created={created}`, `data-updated={updated}`, `data-errors={errors.length}`, all Trans i18n keys present |
| 5 | Confirmed state shows "View Purchase Orders" button linking to /home/[account]/purchase-orders; revalidatePath purges cache so new POs appear immediately | VERIFIED | po-upload-page.tsx L476-483: `<Link href={\`/home/${accountSlug}/purchase-orders\`}>` with `data-test="po-confirmed-view-btn"`; po-upload-actions.ts L755: `revalidatePath('/home/[account]/purchase-orders')` literal |
| 6 | End-to-end DB verification: 3 POs × 5 line items → 3 purchase_orders rows + 15 po_line_items rows with correct foreign keys | VERIFIED (human UAT 2026-04-26) | All 3 human-UAT tests passed: (1) end-to-end DB verification, (2) po_type preservation on UPDATE, (3) View Purchase Orders navigation. See `41-HUMAN-UAT.md` (status: complete, 3/3 passed). Bug surfaced during UAT: missing `::public.app_permissions` qualification in `can_view/can_manage_purchase_orders` — fixed via migration `20260426212417_fix_purchase_orders_permission_casts.sql`. |

**Score:** 6/6 truths verified (1 override applied, all human verification items confirmed)

---

### Required Artifacts

| Artifact | Expected | Status | Details |
|----------|----------|--------|---------|
| `apps/web/supabase/migrations/20260426145100_trz13_po_save_rpc.sql` | SECURITY INVOKER RPC creating confirm_po_upload_one | VERIFIED | 152 lines, SECURITY INVOKER, set search_path='', Path C lookup, INSERT defaults, UPDATE protected-column exclusion, po_line_items delete-then-insert, grant to authenticated/service_role |
| `apps/web/app/home/[account]/purchase-orders/_lib/server/po-upload-actions.ts` | Pure confirmPoUpload function (no 'use server') | VERIFIED | L676-758: `export async function confirmPoUpload`, no 'use server' at file level (file starts with `import 'server-only'`), imports SupabaseClient/revalidatePath/Database types |
| `apps/web/app/home/[account]/purchase-orders/_lib/server/po-upload-page-actions.ts` | enhanceAction wrapper confirmPoUploadAction with auth + Zod + has_permission | VERIFIED | L238-287: `export const confirmPoUploadAction = enhanceAction(...)` with `auth: true, schema: ConfirmPoUploadSchema`; L202-205: ConfirmPoUploadSchema with uuid + parsedPoSchema.min(1); L244-251: has_permission RPC for purchase_orders.manage |
| `apps/web/app/home/[account]/purchase-orders/_components/po-upload-page.tsx` | Wired Confirm button + confirmed-state JSX | VERIFIED | handleConfirm L212-239; onClick={handleConfirm} L363; isConfirming transition L63; uploadResult state L57-61; confirmed-state JSX L408-487; all 6 data-test attributes present |
| `apps/web/public/locales/en/purchase-orders.json` | 7 new i18n keys under upload.confirmed.* + upload.errors.invalidInput + upload.actions.importing | VERIFIED | All 7 keys verified via node assertion (exits 0): confirmed.title, confirmed.counts, confirmed.viewButton, confirmed.errorsHeader_one, confirmed.errorsHeader_other, errors.invalidInput, actions.importing |
| `apps/web/app/home/[account]/purchase-orders/_lib/server/__tests__/po-upload-actions.confirm.test.ts` | Unit tests covering D-04, D-06, D-07, D-12, D-17 | VERIFIED | 14 tests pass via `pnpm --filter web exec vitest run "po-upload-actions.confirm"` |

---

### Key Link Verification

| From | To | Via | Status | Details |
|------|----|-----|--------|---------|
| po-upload-actions.ts | public.confirm_po_upload_one (Plan 01 RPC) | `client.rpc('confirm_po_upload_one', ...)` | WIRED | L700: `await client.rpc('confirm_po_upload_one', { p_account_id, p_user_id, p_po, p_line_items })` |
| po-upload-page-actions.ts | po-upload-actions.ts | `import { confirmPoUpload, parsePoUpload, type ParsedPo }` | WIRED | L11: import includes confirmPoUpload; L266: `await confirmPoUpload(client, pos as ParsedPo[], accountId, user.id)` |
| po-upload-page.tsx | po-upload-page-actions.ts | `import { confirmPoUploadAction }` | WIRED | L24: imported; L214: `await confirmPoUploadAction({ accountId, pos: parsedPos })` inside handleConfirm |
| po-upload-page.tsx | /home/[account]/purchase-orders (PO list) | `<Link href={\`/home/${accountSlug}/purchase-orders\`}>` | WIRED | L477: href uses accountSlug prop interpolation |
| po-upload-actions.ts | next/cache revalidatePath | `import { revalidatePath } from 'next/cache'` | WIRED | L7: imported; L755: `revalidatePath('/home/[account]/purchase-orders')` called after loop |
| confirm.test.ts | po-upload-actions.ts | `import { confirmPoUpload, type ParsedPo } from '../po-upload-actions'` | WIRED | L13: import; all 14 tests call actual confirmPoUpload export (not stub) |

---

### Data-Flow Trace (Level 4)

| Artifact | Data Variable | Source | Produces Real Data | Status |
|----------|---------------|--------|-------------------|--------|
| po-upload-page.tsx (confirmed branch) | `uploadResult.created/updated/errors` | `handleConfirm` → `confirmPoUploadAction` → `confirmPoUpload` → `client.rpc('confirm_po_upload_one')` | Yes — RPC returns `was_insert` flag driving tally; errors[] captures per-PO failures | FLOWING |
| po-upload-page.tsx (confirmed counts para) | `created`, `updated`, `errors.length` | Destructured from uploadResult state set by handleConfirm L232-237 | Yes — state is set only after successful action return | FLOWING |
| po-upload-page.tsx (errors card) | `errors[]` array | From `uploadResult.errors` populated by `confirmPoUpload`'s `errors.push(...)` in catch block | Yes — per-PO RPC failure strings | FLOWING |

---

### Behavioral Spot-Checks

| Behavior | Command | Result | Status |
|----------|---------|--------|--------|
| Unit tests: D-04/D-06/D-07/D-12/D-17 invariants | `pnpm --filter web exec vitest run "po-upload-actions.confirm"` | 14 passed (14), 559ms | PASS |
| i18n JSON validity + all 7 new keys | `node -e "const j=require(...); assert 7 keys"` | All keys OK | PASS |
| Migration file integrity | `grep -q "create or replace function public.confirm_po_upload_one"` | Present | PASS |
| No legacy table reference | `grep purchase_order_line_items po-upload-actions.ts` | NOT FOUND (clean) | PASS |
| No 'use server' in po-upload-actions.ts | `head -5 po-upload-actions.ts` | First line: `import 'server-only'` — no 'use server' | PASS |
| CR-01 fix: Supabase error object extraction | `grep "instanceof Error.*'message' in err"` | L742-748: full instanceof-Error + plain-object + string + fallback chain | PASS |

---

### Requirements Coverage

| Requirement | Source Plan | Description | Status | Evidence |
|-------------|------------|-------------|--------|----------|
| SAVE-01 | 41-01, 41-03 | Upsert on (account_id, po_number): new rows insert, existing rows update headers, no duplicates | SATISFIED | Path C SELECT-then-INSERT/UPDATE in RPC (L62-110); confirmPoUpload calls RPC per error-free PO; D-17 defensive filter ensures only error-free POs reach RPC |
| SAVE-02 | 41-01, 41-03 | Line items full-replaced under purchase_order_id (delete-then-insert), not appended | SATISFIED | Migration L113-138: DELETE then INSERT from jsonb_array_elements; confirmPoUpload passes full line_items array to RPC |
| SAVE-03 | 41-02, 41-03, 41-04 | Confirmed state shows X created, Y updated, Z errors; "View Purchase Orders" navigates to PO list | SATISFIED | po-upload-page.tsx L408-486: confirmed-state JSX with counts, errorsHeader, viewButton Link; all 7 i18n keys present in JSON |
| SAVE-04 | 41-01, 41-03 | INSERT path sets po_type='local_pick'; UPDATE path preserves existing po_type | SATISFIED | Migration INSERT VALUES includes 'local_pick' (L92); UPDATE SET clause at L102-108 omits po_type — verified by absence; human DB test needed for UPDATE path |

---

### Anti-Patterns Found

| File | Line | Pattern | Severity | Impact |
|------|------|---------|----------|--------|
| `20260426145100_trz13_po_save_rpc.sql` | 101-108 | UPDATE SET clause omits `revision` field (WR-01 from REVIEW) | Warning | Re-uploading a PO where NULL→'A' revision change occurred: Path C lookup finds the row via coalesce normalization, UPDATE fires but does not write the new revision value back. Existing behavior: revision stays NULL. Practical impact: low for current Lovisa workload (revision rarely changes); silent data divergence if revision updates are expected |
| `po-upload-page-actions.ts` | 168-184 | `parsedPoSchema.line_items` validates po-header fields (po_number, order_date, store_name, store_no, country, currency, supplier) that the pure function never sends to the RPC (WR-02 from REVIEW) | Warning | Dead validation surface — `confirmPoUpload` only passes item_no, supplier_item_no, description, qty, unit_price, pick_warehouse in p_line_items. May cause unexpected `invalid_input` errors if a future caller omits those fields. No security risk. |
| `po-upload-page.tsx` | 398-402 | `blockedHelper` Trans key uses `values={{ count }}` but not `count={...}` prop — i18next plural resolution depends on `count` being passed as prop, not just in values (WR-03 from REVIEW) | Warning | Pre-existing Phase 40 issue, not Phase 41 introduced. If i18next in this kit reads count from values, pluralization works. If not, singular fallback defaults string "Fix errors in {{count}} PO before confirming." is used for all counts. Does not block Phase 41 goal. |

All three warnings are open (WR-01..WR-03 from 41-REVIEW.md). None constitute blockers for the phase goal — they are quality and data-divergence concerns that could be addressed in a follow-up.

---

### Human Verification Required

#### 1. End-to-End DB Row Count Verification

**Test:** Upload a valid 3-PO × 5-line-item workbook via the PO upload UI. After the confirmed state appears showing "3 created, 0 updated, 0 errors", query the local Supabase DB:
```sql
SELECT COUNT(*) FROM purchase_orders WHERE account_id = '<your_test_account_id>' ORDER BY created_at DESC LIMIT 5;
SELECT po_id, COUNT(*) FROM po_line_items WHERE account_id = '<your_test_account_id>' GROUP BY po_id;
```
Re-upload the same file and verify: confirmed state shows "0 created, 3 updated, 0 errors", `po_line_items` still has 15 rows (not 30 — delete-then-insert).
**Expected:** 3 purchase_orders rows, 15 po_line_items rows after first upload; 0 new rows, 15 line items (replaced not appended) after re-upload.
**Why human:** Requires running Supabase locally with the migration applied and executing a real upload.

#### 2. po_type Preservation on UPDATE Path

**Test:** Manually SET `po_type = 'ex_china'` on one of the purchase_orders rows created in test 1. Re-upload the same workbook. Inspect the confirmed state (should show "0 created, 3 updated, 0 errors"). Query: `SELECT po_type FROM purchase_orders WHERE po_number = '<po_number>'`.
**Expected:** po_type remains 'ex_china' after the re-upload — UPDATE branch's SET clause deliberately omits po_type.
**Why human:** Requires live DB state manipulation before the upload, then post-upload DB query.

#### 3. View Purchase Orders Navigation + Fresh Data

**Test:** After confirming an upload, click "View Purchase Orders" in the confirmed state. Verify the PO list page loads immediately (no manual refresh) and shows the newly uploaded POs.
**Expected:** PO list reflects new rows immediately — revalidatePath('/home/[account]/purchase-orders') called in confirmPoUpload purges the Next.js cache.
**Why human:** Requires browser interaction; cannot verify revalidatePath effect or Link navigation programmatically.

---

## Gaps Summary

No hard gaps blocking goal achievement. All five programmatically-verifiable truths are VERIFIED. The phase goal is functionally complete with three items requiring human verification (SC6 end-to-end DB counts, po_type preservation, View PO navigation). Three open warnings from the code review (WR-01 revision UPDATE omission, WR-02 dead schema fields, WR-03 blockedHelper plural prop) are documented but do not block the SAVE-01..SAVE-04 requirements.

The deliberate deviation from ROADMAP.md's "UPSERT ON CONFLICT" language is overridden — Path C achieves identical upsert semantics with correct NULL-revision handling, as documented in 41-CONTEXT.md D-01/D-02.

---

_Verified: 2026-04-26T10:50:00Z_
_Verifier: Claude (gsd-verifier)_
