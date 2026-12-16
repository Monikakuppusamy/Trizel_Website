/*
 * Migration: fix_po_shipment_links_set_created_by_trigger
 * TRZ-72: Fix "Failed to link shipment" error.
 *
 * Background
 * ----------
 * `po_shipment_links` is an immutable join table — it has only `created_by`,
 * no `updated_by` / `updated_at`. The original migration
 * (20260330032950_create_po_shipment_links.sql) attached the shared trigger
 * `public.trigger_set_user_tracking()`, which assigns
 *
 *     NEW.updated_by := auth.uid();
 *
 * unconditionally on INSERT. Because the table has no `updated_by` column,
 * Postgres raises 42703 ("record \"new\" has no field \"updated_by\"") on
 * every insert, surfacing in the UI as the generic
 * "Failed to link shipment. Please try again." toast.
 *
 * Fix
 * ---
 * 1. Create a minimal helper `kit.set_created_by()` that only sets
 *    `NEW.created_by` (mirrors the immutable-join-table contract).
 * 2. Drop the broken `po_shipment_links_set_user_tracking` trigger.
 * 3. Attach the new `po_shipment_links_set_created_by` trigger.
 *
 * The trigger function is namespaced to `kit` for parity with other internal
 * Makerkit helpers (kit.protect_account_fields, kit.handle_update_user_email,
 * kit.set_slug_from_account_name).
 *
 * This migration is idempotent (uses `create or replace` and
 * `drop trigger if exists`). Forward-only — no DOWN script per Supabase
 * convention. Reversal would re-attach the broken trigger and is not desired.
 */

-- ========================================================
-- 1. Minimal trigger function: set created_by only
-- ========================================================

create or replace function kit.set_created_by () returns trigger
set
  search_path = '' as $$
begin
    new.created_by := auth.uid();
    return new;
end;
$$ language plpgsql;


-- ========================================================
-- 2. Replace the trigger on po_shipment_links
-- ========================================================

drop trigger if exists po_shipment_links_set_user_tracking on public.po_shipment_links;

create trigger po_shipment_links_set_created_by
  before insert on public.po_shipment_links
  for each row execute function kit.set_created_by();
