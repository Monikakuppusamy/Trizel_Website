-- =====================================================================
-- Phase 43 (v1.12 ENH-ST-002) — PO Optional on Shipment Upload :: Schema Foundation
--
-- Mirrors schemas/63-shipment-tracking-core.sql (drop NOT NULL on
-- po_number), schemas/79-shipment-po-link-status.sql (new enum + two
-- columns), and schemas/78-shipment-po-auto-link-trigger.sql (NULL
-- guard added to existing trigger function body).
--
-- Idempotency (CONTEXT D-08):
--   - DO-block guard for enum create
--   - ALTER TABLE ... ADD COLUMN IF NOT EXISTS for both new columns
--   - ALTER TABLE ... DROP NOT NULL is always safe / no-op when already nullable
--   - CREATE OR REPLACE FUNCTION for the trigger function (signature unchanged)
--   - Backfill UPDATE filtered by current state — re-runnable as a no-op
--
-- No pre-flight RAISE EXCEPTION (CONTEXT D-11) — known Dev/QA/Prod drift
-- means assertions would block deploys; idempotent operators are the only
-- safety net, and the RAISE NOTICEs document the actual starting state
-- per environment.
--
-- Re-runnable on Dev (fdzlhlgcytfcmgyelgme) / QA (quphjipmrzdzfdjmktsb) /
-- Prod (kobqncidlxkzzsukdpzp) without manual intervention.
-- =====================================================================


-- ---------------------------------------------------------------------
-- 1. DROP NOT NULL on shipments.po_number (POOPT-SCHEMA-01)
-- ---------------------------------------------------------------------
alter table public.shipments
  alter column po_number drop not null;

do $$
begin
    raise notice '[phase43] po_number NOT NULL dropped';
end$$;


-- ---------------------------------------------------------------------
-- 2. CREATE ENUM shipment_po_link_status (POOPT-SCHEMA-03)
-- DO-block guard so re-runs are no-op even on Postgres versions where
-- CREATE TYPE IF NOT EXISTS is not native.
-- ---------------------------------------------------------------------
do $$
begin
    if not exists (
        select 1 from pg_type where typname = 'shipment_po_link_status'
    ) then
        create type public.shipment_po_link_status as enum (
            'matched',
            'unmatched',
            'no_po'
        );
    end if;
end$$;


-- ---------------------------------------------------------------------
-- 3. ADD COLUMNS raw_po_reference + po_link_status (POOPT-SCHEMA-02, POOPT-SCHEMA-03)
-- po_link_status defaults to 'matched' so existing rows immediately
-- inherit the correct state (per CONTEXT D-05); the no_po backfill in
-- step 4 flips the small minority of NULL-po_number rows.
-- ---------------------------------------------------------------------
alter table public.shipments
  add column if not exists raw_po_reference text;

alter table public.shipments
  add column if not exists po_link_status public.shipment_po_link_status
    not null default 'matched';

do $$
begin
    raise notice '[phase43] enum/columns added';
end$$;


-- ---------------------------------------------------------------------
-- 4. BACKFILL po_link_status (POOPT-SCHEMA-03)
-- Single UPDATE flips the no_po rows; matched rows already correct via
-- the column default. Idempotent: re-running once data is correct
-- updates 0 rows.
-- ---------------------------------------------------------------------
do $$
declare
    backfill_count bigint;
begin
    with backfill as (
        update public.shipments
           set po_link_status = 'no_po'
         where po_number is null
           and po_link_status = 'matched'
        returning 1
    )
    select count(*) into backfill_count from backfill;

    raise notice '[phase43] backfilled % rows to no_po', backfill_count;
end$$;


-- ---------------------------------------------------------------------
-- 5. EXTEND TRIGGER FUNCTION with NULL guard (POOPT-PARSE-05)
-- Mirrors schemas/78-shipment-po-auto-link-trigger.sql post-Phase-43.
-- Signature, language, security clause, search_path: UNCHANGED.
-- Trigger registration is NOT redeclared (still active from Phase 42).
-- ---------------------------------------------------------------------
create or replace function kit.trg_purchase_orders_auto_link_shipments()
  returns trigger
  language plpgsql
  security definer
  set search_path = '' as $$
begin
    -- Phase 43 (v1.12) NULL guard — POOPT-PARSE-05.
    -- A purchase_orders row inserted with NULL po_number cannot match
    -- any shipment by normalize(po_number); short-circuit explicitly.
    if NEW.po_number is null then
        return NEW;
    end if;

    -- SECURITY DEFINER + account_id equality guard (CLAUDE.md Safe Pattern).
    -- WHERE NOT EXISTS pre-filter + ON CONFLICT DO NOTHING jointly
    -- guarantee idempotency on no-op UPDATE OF po_number.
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

    return NEW;
end;
$$;

do $$
begin
    raise notice '[phase43] trigger NULL guard applied';
end$$;


-- ---------------------------------------------------------------------
-- 6. COMMENTS (mirrors schema 79)
-- ---------------------------------------------------------------------
comment on column public.shipments.raw_po_reference is
  'Verbatim PO reference as submitted by the LSP forwarder (no normalization, no trim). Populated for unmatched rows so Lovisa can see the original value when resolving in the mapping view. NULL for matched and no_po rows.';

comment on column public.shipments.po_link_status is
  'Shipment-side PO link resolution state. matched = po_number resolves to a real purchase_orders row in the same account. unmatched = LSP submitted a PO reference that does not match any known PO (raw value preserved in raw_po_reference). no_po = LSP submitted no PO reference at all. Distinct from purchase_orders.po_status (PO lifecycle).';

comment on type public.shipment_po_link_status is
  'Phase 43 (v1.12 ENH-ST-002) — shipment-side PO link state. Distinct from purchase_orders.po_status.';
