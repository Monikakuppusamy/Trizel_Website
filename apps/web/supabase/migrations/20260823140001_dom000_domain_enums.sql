-- AT-OPS-001 · blueprint migration 1 · domain enums (docs/05 §6.2)
--
-- ADDITIVE ONLY — never DROP TYPE, never remove a value. The 12-value lr_status
-- is the contract the mobile state machine (lrStateMachine.ts, 166 tests) and
-- the command catalogue are built against.
--
-- Gate note: BLK-05 was CLOSED 22-Aug (the duplicate schema generation is inert;
-- hand-written-migrations rule adopted), so this authoring+local-apply is
-- ungated; LANDING in the platform repo remains D-GIT.
--
-- Reconciliation: the blueprint names the spend-auth enum `spend_auth_status`,
-- but migration 001 already shipped `spend_authorisation_status` (applied,
-- acceptance-tested, one-active rule proven on it). The implemented name wins;
-- docs/05 updated rather than minting a twin enum.

do $$ begin
  if not exists (select 1 from pg_type t join pg_namespace n on n.oid=t.typnamespace
                 where t.typname='lr_status' and n.nspname='public') then
    create type public.lr_status as enum (
      'draft','assigned','picked_up','in_transit_airport','at_airport','departed',
      'arrived','out_for_delivery','delivered','pod_received','invoiced','closed');
  end if;
  if not exists (select 1 from pg_type t join pg_namespace n on n.oid=t.typnamespace
                 where t.typname='payment_mode' and n.nspname='public') then
    create type public.payment_mode as enum ('prepaid','to_be_billed','to_pay');
  end if;
  if not exists (select 1 from pg_type t join pg_namespace n on n.oid=t.typnamespace
                 where t.typname='gst_type' and n.nspname='public') then
    create type public.gst_type as enum ('cgst_sgst','igst');
  end if;
  if not exists (select 1 from pg_type t join pg_namespace n on n.oid=t.typnamespace
                 where t.typname='invoice_type' and n.nspname='public') then
    create type public.invoice_type as enum ('individual','consolidated');
  end if;
  if not exists (select 1 from pg_type t join pg_namespace n on n.oid=t.typnamespace
                 where t.typname='leg_kind' and n.nspname='public') then
    create type public.leg_kind as enum ('pickup','line_haul','delivery','interbranch');
  end if;
end $$;

-- Existing platform enum gains the two domestic air service levels.
-- ADD VALUE is idempotent-guarded and must not run where the value is consumed
-- in the same transaction; psql executes these as top-level statements.
alter type public.transport_mode add value if not exists 'air_a2a';
alter type public.transport_mode add value if not exists 'air_d2d';
