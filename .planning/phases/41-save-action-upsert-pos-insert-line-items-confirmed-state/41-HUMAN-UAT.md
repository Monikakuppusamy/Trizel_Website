---
status: complete
phase: 41-save-action-upsert-pos-insert-line-items-confirmed-state
source:
  - 41-VERIFICATION.md
started: 2026-04-26T10:50:00Z
updated: 2026-04-26T21:40:00Z
---

## Current Test

[testing complete]

## Tests

### 1. End-to-end DB verification — 3 POs × 5 line items

**Setup**
- Local Supabase running with the new `20260426145100_trz13_po_save_rpc` migration applied (operator confirmed in Plan 41-01 Task 2).
- Logged in as a team-account user with `purchase_orders.manage` permission.
- A 3-PO × 5-line-item workbook ready (matches the PO Upload Template).

**Steps (first upload — INSERT path)**
1. Visit `/home/[account]/purchase-orders/upload`.
2. Drop the 3-PO workbook; preview state shows 3 POs, 15 line items, 0 errors.
3. Click `Confirm Upload`.
4. Wait for the confirmed state to render.
5. Open Supabase Studio (or run a SQL query) and verify:
   ```sql
   select count(*) from public.purchase_orders where account_id = '<your account_id>';
   -- expected: 3 new rows
   select count(*) from public.po_line_items where account_id = '<your account_id>';
   -- expected: 15 rows
   select po.po_number, count(li.*)
     from public.purchase_orders po
     join public.po_line_items li on li.purchase_order_id = po.id
    where po.account_id = '<your account_id>'
    group by po.po_number;
   -- expected: each PO has exactly 5 line items
   ```

**Steps (re-upload — UPDATE + full-replace path)**
1. Without leaving the page, navigate back to `/home/[account]/purchase-orders/upload`.
2. Drop the SAME workbook.
3. Click `Confirm Upload`.
4. Confirmed state should show: `0 created, 3 updated, 0 errors`.
5. Re-run the SQL queries — totals should still be `3 purchase_orders` and `15 po_line_items` (NOT 30).

**Expected**
- First upload: 3 created, 0 updated, 0 errors.
- Second upload: 0 created, 3 updated, 0 errors. Line item count stays at 15.

**Result:** pass

---

### 2. po_type preservation on UPDATE path

**Setup**
- One of the POs from Test 1 already exists in the DB with `po_type='local_pick'`.

**Steps**
1. Manually update one row to `po_type='ex_china'` via SQL:
   ```sql
   update public.purchase_orders
      set po_type = 'ex_china'
    where account_id = '<your account_id>'
      and po_number = '<one of the uploaded PO numbers>';
   ```
2. Re-upload the same workbook.
3. Confirmed state should show `0 created, 3 updated, 0 errors`.
4. Verify the manually-edited row's `po_type`:
   ```sql
   select po_number, po_type from public.purchase_orders
    where account_id = '<your account_id>'
      and po_number = '<the same PO number>';
   ```

**Expected**
- The row's `po_type` is still `ex_china` — NOT reset to `local_pick`.
- The other two POs unchanged.

**Result:** pass

---

### 3. View Purchase Orders navigation + fresh data

**Steps**
1. After a successful upload (from Test 1), the confirmed state shows the `View Purchase Orders` button.
2. Click it.
3. Browser should navigate to `/home/[account]/purchase-orders`.
4. The PO list should immediately show the newly created/updated POs without requiring a hard refresh.

**Expected**
- Navigation works.
- New POs visible immediately (revalidatePath purged the list-page cache).

**Result:** pass

## Summary

total: 3
passed: 3
issues: 0
pending: 0
skipped: 0
blocked: 0
