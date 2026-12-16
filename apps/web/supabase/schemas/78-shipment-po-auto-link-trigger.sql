/*
 * -------------------------------------------------------
 * Section: Shipment ↔ PO Auto-Link Trigger
 * Phase 42 (v1.11) — Shipment Upload PO Optional + Deferred Auto-Linking
 *
 * When a purchase_orders row is INSERTed (or its po_number is UPDATEd),
 * automatically create po_shipment_links rows for every shipment in the
 * same account whose normalized po_number matches the new PO's normalized
 * po_number. The trigger is row-level (per CONTEXT D-06) and SECURITY
 * DEFINER (so it can write into po_shipment_links regardless of the
 * triggering session's RLS context) — with a mandatory account_id equality
 * guard inside the function body (per CONTEXT D-06, CLAUDE.md "Safe
 * Pattern", and SHIP-06).
 *
 * Idempotency: the function uses both WHERE NOT EXISTS pre-filtering AND
 * ON CONFLICT (purchase_order_id, shipment_id) DO NOTHING (relies on the
 * existing unique constraint declared in schema 74).
 *
 * Why schema 78 (not 77 as CONTEXT D-04 originally proposed):
 * 77-po-upload-history.sql already exists (TRZ-61). 78 is the next free
 * number and preserves load order (70 PO core → 71 perms → 72 RLS → 73
 * storage → 74 po_shipment_links → 75 perm seeding → 76 bulk RPC → 77
 * upload history → 78 this file).
 * -------------------------------------------------------
 */


-- ========================================================
-- HELPER: kit.normalize_po_number(text)
-- ========================================================
-- Single source of truth for po_number normalization. Used by the trigger
-- below, by the eager-resolve path in apps/web/.../upload-actions.ts (via
-- mirroring this rule in TS), and by the deploy-time backfill in the
-- Phase 42 migration. Three callsites — same rule everywhere.

create or replace function kit.normalize_po_number(po text)
  returns text
  language sql
  immutable
  set search_path = '' as $$
    select upper(trim(po));
$$;

grant execute on function kit.normalize_po_number(text) to authenticated, service_role;


-- ========================================================
-- TRIGGER FUNCTION: kit.trg_purchase_orders_auto_link_shipments()
-- ========================================================

create or replace function kit.trg_purchase_orders_auto_link_shipments()
  returns trigger
  language plpgsql
  security definer
  set search_path = '' as $$
declare
    v_shipment record;
begin
    -- Phase 43 (v1.12) NULL guard — POOPT-PARSE-05.
    -- A purchase_orders row inserted with NULL po_number cannot match any
    -- shipment by normalize(po_number); short-circuit explicitly so the
    -- intent is documented in source. Without this guard the SELECT below
    -- is still safe (kit.normalize_po_number(NULL) = NULL, NULL = NULL is
    -- NULL, and the SELECT returns zero rows), but explicit > implicit.
    if NEW.po_number is null then
        return NEW;
    end if;

    -- ===============================================================
    -- Block 1 (Phase 42 — eager-link path).
    -- Existing shipments whose po_number already equals NEW.po_number
    -- (e.g., shipment created via Phase 42 upsert before its PO row).
    -- SECURITY DEFINER + account_id equality guard (CLAUDE.md Safe Pattern).
    -- WHERE NOT EXISTS pre-filter + ON CONFLICT DO NOTHING jointly
    -- guarantee idempotency on no-op UPDATE OF po_number (AC-11 part 1).
    -- ===============================================================
    insert into public.po_shipment_links (account_id, purchase_order_id, shipment_id)
    select NEW.account_id, NEW.id, s.id
      from public.shipments s
     where s.account_id = NEW.account_id
       and kit.normalize_po_number(s.po_number) = kit.normalize_po_number(NEW.po_number)
       and not exists (
         select 1 from public.po_shipment_links l
          where l.purchase_order_id = NEW.id
            and l.shipment_id = s.id
       )
    on conflict (purchase_order_id, shipment_id) do nothing;

    -- ===============================================================
    -- Block 2 (Phase 47 — Path A auto-link).
    -- Unmatched shipments whose raw_po_reference normalizes to
    -- NEW.po_number. Each qualifying shipment is mutated by the shared
    -- helper kit.apply_po_mapping (schema 81): UPDATE shipment
    -- (po_number, po_link_status='matched', raw_po_reference=NULL),
    -- INSERT po_shipment_links idempotently.
    -- Ambiguity guard (D-08): skip a shipment if its raw_po_reference
    -- also normalize-matches another PO in the same account — the row
    -- stays Unmatched for manual resolution via the mapping view.
    -- (The literal "single PO matches" case is fail-safe by accident:
    -- when two normalize-equivalent POs are inserted in the same
    -- statement, the first row's trigger fires before the second is
    -- visible; once the shipment is matched, the second trigger's
    -- po_link_status='unmatched' filter excludes it. PgTAP covers this.)
    -- ===============================================================
    for v_shipment in
      select s.id
        from public.shipments s
       where s.account_id = NEW.account_id
         and s.po_link_status = 'unmatched'::public.shipment_po_link_status
         and kit.normalize_po_number(s.raw_po_reference) = kit.normalize_po_number(NEW.po_number)
         and not exists (
           select 1
             from public.purchase_orders po
            where po.account_id = NEW.account_id
              and po.id <> NEW.id
              and kit.normalize_po_number(po.po_number) = kit.normalize_po_number(s.raw_po_reference)
         )
    loop
        perform kit.apply_po_mapping(NEW.account_id, v_shipment.id, NEW.id);
    end loop;

    return NEW;
end;
$$;


-- ========================================================
-- TRIGGER REGISTRATION
-- ========================================================
-- AFTER INSERT OR UPDATE OF po_number — per CONTEXT D-06.
-- Row-level — per CONTEXT D-06 (current PO upload volumes acceptable per
-- CONTEXT.md "Risks / Watch-Outs"; statement-level optimization is a
-- documented follow-up).
--
-- AC-11 part 2: Postgres `UPDATE OF po_number` semantics structurally
-- prevent the trigger from firing on UPDATEs to other columns. The PgTAP
-- regression test for AC-11 part 2 verifies this contract.

drop trigger if exists trg_purchase_orders_auto_link_shipments on public.purchase_orders;

create trigger trg_purchase_orders_auto_link_shipments
  after insert or update of po_number on public.purchase_orders
  for each row execute function kit.trg_purchase_orders_auto_link_shipments();
