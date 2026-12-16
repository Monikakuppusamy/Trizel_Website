/*
 * -------------------------------------------------------
 * Section: Add 'cancelled' to shipment_status (Model 2 — Section 6)
 *
 * Re-assignment / cancel-after-accept needs a terminal "voided" state for a
 * shipment whose PO→LSP assignment was cancelled after acceptance. We add a new
 * enum value 'cancelled' to public.shipment_status.
 *
 * SAFETY: PURELY ADDITIVE. `add value if not exists` is idempotent and cannot
 * affect existing rows. It is intentionally in ITS OWN migration: PostgreSQL
 * does not allow a newly-added enum value to be USED in the same transaction
 * that adds it, so the column/function/trigger that reference 'cancelled' live
 * in the following migration.
 *
 * Rollback: docs/migrations-rollback/20260612154813_add_cancelled_shipment_status.down.sql
 * -------------------------------------------------------
 */

alter type public.shipment_status add value if not exists 'cancelled';
