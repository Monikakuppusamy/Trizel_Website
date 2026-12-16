---
slug: trz72-link-shipment-failure
status: fix_applied_pending_user_apply
trigger: |
  Clicking "Link to PO" in the Link Shipment modal returns a "Failed to link shipment. Please try again." error.
  The modal searches existing shipments and displays results correctly, but the actual link action fails.
  Likely a DB-level failure related to the Many-to-Many PO↔Shipment schema (TRZ-49).
  Branch: fix/trz72-link-shipment-error.
created: 2026-04-28
updated: 2026-04-28
---

# Debug Session: trz72-link-shipment-failure

## Symptoms

- **Expected behavior:** Clicking "Link to PO" in the Link Shipment modal should successfully associate the selected existing shipment with the PO and close/refresh the modal without error.
- **Actual behavior:** A toast/inline error appears: "Failed to link shipment. Please try again." The link is not created.
- **Error messages:** User-facing: "Failed to link shipment. Please try again." (Generic toast — hides underlying Postgres error.)
- **Timeline:** Bug surfaced on branch `fix/trz72-link-shipment-error` after the TRZ-49 Many-to-Many PO↔Shipment schema change.
- **Reproduction:** Open Link Shipment modal → search returns results correctly → select a shipment → click "Link to PO" → error displayed.
- **Working step (rules out wide failure):** Search/list of existing shipments returns data correctly — so the read path/RLS for shipments is fine. Failure is specifically in the *write* (link/insert) action.

## Suspected area (user hypothesis)

DB-level failure on the join/junction insert introduced by TRZ-49 (Many-to-Many PO↔Shipment).

## Current Focus

```yaml
hypothesis: BEFORE INSERT trigger po_shipment_links_set_user_tracking calls public.trigger_set_user_tracking(), which assigns NEW.updated_by — but po_shipment_links has no updated_by column.
test: Read trigger function body, read table DDL, confirm column list via generated database.types.ts.
expecting: Postgres error 42703 ("record \"new\" has no field \"updated_by\"") on every INSERT into po_shipment_links.
next_action: Root cause confirmed. Fix applied to schema + new migration. Awaiting user to run db push.
```

## Goal

`find_and_fix` — diagnose AND apply minimal fix preserving immutable-join-table contract.

## Evidence

- timestamp: 2026-04-28
  source: apps/web/app/home/[account]/purchase-orders/_components/link-shipment-dialog.tsx:98-128
  observation: |
    Client-side handler `handleLink` calls `linkShipmentToPo({ accountId, purchaseOrderId, shipmentId })` (line 101-105).
    On any thrown error from the server action, the catch block at line 123 fires `toast.error('Failed to link shipment. Please try again.')` — this is the generic message the user sees.

- timestamp: 2026-04-28
  source: apps/web/app/home/[account]/purchase-orders/_lib/server/po-actions.ts:43-68
  observation: |
    Server action `linkShipmentToPo` (enhanceAction, auth=true, schema=LinkShipmentToPoSchema) executes a single insert:
        client.from('po_shipment_links').insert({
          account_id: data.accountId,
          purchase_order_id: data.purchaseOrderId,
          shipment_id: data.shipmentId,
        }).select('id').single();
    On error it `throw error` — propagated up to the client and caught by the dialog's try/catch.

- timestamp: 2026-04-28
  source: apps/web/app/home/[account]/purchase-orders/_lib/po-schemas.ts:44-48
  observation: |
    LinkShipmentToPoSchema requires { accountId: uuid, purchaseOrderId: uuid, shipmentId: uuid } — payload from the dialog matches.
    Payload itself is well-formed; problem is downstream of validation.

- timestamp: 2026-04-28
  source: apps/web/supabase/schemas/74-po-shipment-links.sql:14-23
  observation: |
    CREATE TABLE public.po_shipment_links has columns:
      id, account_id, purchase_order_id, shipment_id, created_by, created_at.
    There is NO `updated_by` and NO `updated_at` (or `last_modified`) column on this table — by design, it is an immutable join table.

- timestamp: 2026-04-28
  source: apps/web/supabase/schemas/74-po-shipment-links.sql:45-47
  observation: |
    Trigger:
      create trigger po_shipment_links_set_user_tracking
        before insert on public.po_shipment_links
        for each row execute function public.trigger_set_user_tracking();

- timestamp: 2026-04-28
  source: apps/web/supabase/schemas/02-config.sql:103-121
  observation: |
    Function body of `public.trigger_set_user_tracking()`:
      if TG_OP = 'INSERT' then
          new.created_by = auth.uid();
          new.updated_by = auth.uid();      -- ← references column that doesn't exist on po_shipment_links
      else
          new.updated_by = auth.uid();
          new.created_by = old.created_by;
      end if;
    On INSERT into po_shipment_links, this assignment will raise Postgres error 42703 ("record \"new\" has no field \"updated_by\"").
    The error is thrown from the trigger before the row is committed, surfacing as a generic insert failure to the supabase-js client.

- timestamp: 2026-04-28
  source: apps/web/lib/database.types.ts:6994-7018
  observation: |
    Generated types confirm the deployed/typed shape:
      po_shipment_links Row:    { account_id, created_at, created_by, id, purchase_order_id, shipment_id }
      po_shipment_links Insert: { account_id, created_at?, created_by?, id?, purchase_order_id, shipment_id }
    No updated_by, no updated_at. Generator was last run after the TRZ-49 migrations, so deployed schema matches the file in schemas/.

- timestamp: 2026-04-28
  source: apps/web/supabase/migrations/20260330032950_create_po_shipment_links.sql:15-44
  observation: |
    Migration creates the table with the same column set (no updated_by) and attaches the user-tracking trigger:
      create or replace trigger po_shipment_links_set_user_tracking
        before insert on public.po_shipment_links
        for each row execute function public.trigger_set_user_tracking();
    The migration as deployed in production carries the same defect.

- timestamp: 2026-04-28
  source: apps/web/supabase/schemas/70-purchase-orders-core.sql:46-50, 101-105
  observation: |
    Reference comparison: purchase_orders and purchase_order_line_items both use trigger_set_user_tracking() and BOTH define `created_by` AND `updated_by` columns. That is why the trigger works on those tables but fails on po_shipment_links, which only defines `created_by`.

## Eliminated

- RLS rejecting the insert: po_shipment_links_insert policy uses `can_manage_purchase_orders(account_id)`. RLS would surface as a different error pattern (rows returned 0 / explicit RLS violation). Cannot fully rule out without runtime logs, but the trigger error fires *before* RLS WITH CHECK evaluation in PG ordering for BEFORE INSERT triggers — so even if RLS were also wrong, the trigger failure happens first and is the proximate cause.
- Schema validation (Zod): payload shape matches LinkShipmentToPoSchema; not the cause.
- Junction table missing: table exists in both schemas/ and migrations/; types include it.
- Unique constraint conflict: would only apply on re-link of same pair; reported failure occurs on first link attempt and the dialog already filters `already_linked` rows out of the insert path.
- enhanceAction auth: the search action (also auth: true) succeeds, so authentication is fine.

## Resolution

### Root Cause

`po_shipment_links` has a `BEFORE INSERT` trigger (`po_shipment_links_set_user_tracking`) that runs the shared helper `public.trigger_set_user_tracking()`. That helper unconditionally assigns `NEW.updated_by = auth.uid()` on INSERT — but `po_shipment_links` has **no `updated_by` column** (it is an immutable join table with only `created_by`). PostgreSQL therefore raises error 42703 ("record \"new\" has no field \"updated_by\"") on every insert, the server action throws, and the dialog shows the generic "Failed to link shipment. Please try again." toast.

### Failing DB call

```ts
// apps/web/app/home/[account]/purchase-orders/_lib/server/po-actions.ts:47-55
client
  .from('po_shipment_links')
  .insert({ account_id, purchase_order_id, shipment_id })
  .select('id')
  .single();
```
Error originates in trigger function `public.trigger_set_user_tracking()` (apps/web/supabase/schemas/02-config.sql:103-121) on line `new.updated_by = auth.uid();`.

### Schema/RLS mismatch

Mismatch is **schema-level, not RLS-level**: a shared trigger function presumes a column shape (created_by + updated_by) that the join-table DDL deliberately does not provide.

### specialist_hint

`postgres-expert` (Postgres trigger / RLS / migration domain).

## Specialist Review

- timestamp: 2026-04-28
  reviewer: postgres-expert
  verdict: LOOKS_GOOD (with refinements)
  notes: |
    - Diagnosis is correct. BEFORE INSERT triggers fire before RLS WITH CHECK, so the column-missing error is the proximate cause — the can_manage_purchase_orders policy is irrelevant to this failure path.
    - Endorse Option 1 (drop trigger, replace with minimal created_by trigger) — preserves immutable-join-table semantics.
    - Refinements adopted into the fix:
      * Place the helper function in the `kit` schema (`kit.set_created_by`) for consistency with other Makerkit internal helpers (kit.protect_account_fields, kit.handle_update_user_email).
      * Use `set search_path = ''` and fully qualify `auth.uid()` per project convention.
      * Use `drop trigger if exists` + `create or replace function` for idempotent migration.
      * Forward-only migration is fine (Supabase convention); no DOWN script.
      * Update BOTH the schema file (declarative source-of-truth) AND a NEW migration (do not edit 20260330032950 — already applied to prod).
    - No additional concerns: column shape is unchanged, so no typegen surprise; RLS unchanged; FKs unchanged.

## Fix

### Files changed

- **Updated** `apps/web/supabase/schemas/74-po-shipment-links.sql`
  - Added `kit.set_created_by()` minimal trigger function.
  - Replaced `po_shipment_links_set_user_tracking` trigger with `po_shipment_links_set_created_by` (which calls `kit.set_created_by`).
  - Schema file is now the declarative source-of-truth.

- **Created** `apps/web/supabase/migrations/20260428231009_fix_po_shipment_links_set_created_by_trigger.sql`
  - Creates `kit.set_created_by()` (idempotent: `create or replace function`).
  - Drops broken `po_shipment_links_set_user_tracking` trigger if it exists.
  - Creates new `po_shipment_links_set_created_by` trigger.
  - Original migration `20260330032950_create_po_shipment_links.sql` is **not** edited — it was already applied in production.

### Verification plan

1. User runs `pnpm --filter web supabase db push` to apply the migration.
2. Reload app in browser; open a PO and click "Link to PO" in the Link Shipment modal.
3. Select an existing shipment → click "Link to PO" → expect success toast and the shipment to appear under the PO's linked shipments.
4. Verify in DB:

   ```sql
   select trigger_name, event_manipulation, action_statement
     from information_schema.triggers
    where event_object_table = 'po_shipment_links';
   -- expect: po_shipment_links_set_created_by, INSERT, EXECUTE FUNCTION kit.set_created_by()
   -- absent: po_shipment_links_set_user_tracking
   ```
5. Confirm `created_by` is populated on a newly inserted row.
