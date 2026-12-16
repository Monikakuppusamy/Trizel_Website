/*
 * -------------------------------------------------------
 * ROLLBACK for migration:
 *   20260610191246_create_po_lsp_assignments.sql
 *
 * Reverses ONLY what that migration added, in reverse dependency order.
 * Does NOT touch any pre-existing object, column, policy, or data on
 * purchase_orders / purchase_order_line_items (only drops the two NEW
 * named policies this feature added).
 *
 * This file is intentionally OUTSIDE supabase/migrations/ so it is never
 * auto-applied. Run it manually via psql or the Supabase SQL editor if you
 * need to back the feature out:
 *
 *   psql "$DATABASE_URL" -f docs/migrations-rollback/20260610191246_create_po_lsp_assignments.down.sql
 *
 * After running, regenerate types:  pnpm supabase:web:typegen
 * -------------------------------------------------------
 */

-- 1. Additive read policies added to existing tables (drop by name only).
drop policy if exists "purchase_orders_select_assigned_lsp" on public.purchase_orders;
drop policy if exists "po_line_items_select_assigned_lsp" on public.purchase_order_line_items;

-- 2. The new table. CASCADE removes its own indexes, triggers, FKs and policies.
drop table if exists public.po_lsp_assignments cascade;

-- 3. The new enum (only after the table that depends on it is gone).
drop type if exists public.po_lsp_assignment_status;
