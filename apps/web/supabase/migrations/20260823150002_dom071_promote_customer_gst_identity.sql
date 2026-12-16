-- 071 · AT-COM-001 (TRZ-GST, wave 7) · move the seed's JSONB onto the columns, and keep one producer.
-- Lane range 070-073. References 070 (this lane) and dom020 `customer_contacts` — both LOWER than
-- this file, per nerv/SESSIONS.md rule 9.
--
-- THE PROBLEM THIS SOLVES · migration 070 gave the recipient block real columns. On a database that
-- already exists, five customers' GST identity is sitting in `customer_relationships.customer_data`
-- (DEMO-C1, C2 from scripts/seed-demo-fin.sql; C3, C4 from seed-demo-doc.sql; C7 from
-- seed-demo-fin2.sql). Creating the columns and leaving that behind would strand it, and the
-- invoice generator — which from this wave reads the COLUMN — would find nothing.
--
-- WHY A FUNCTION AND NOT AN UPDATE · because there are two callers and there must be exactly one
-- implementation:
--   1. THIS MIGRATION calls it once, for every account, so an existing database loses nothing.
--   2. scripts/seed-demo-gst.sql calls it after every other lane's include, so a FRESH database
--      ends up in the same state. The clean-room applies migrations to an EMPTY database and seeds
--      afterwards, so the backfill in (1) has nothing to find there; without (2) the fresh path and
--      the existing path would diverge, and only one of them would be tested.
-- The alternative — editing scripts/seed-demo-fin.sql and seed-demo-doc.sql to write the columns
-- directly — is not taken: those files belong to other lanes, and a value stated in two places is
-- the exact shape that cost waves 1 and 2 five merge runs. The seeds remain the one PRODUCER of the
-- values; this function is the one PROMOTER of them.
--
-- WHAT IT DOES NOT DO · it does not delete `customer_data`. The JSONB keeps other keys (the portal
-- and the platform's own customer profile screen write there), and dropping a column of a PLATFORM
-- table from a domestic migration is not this lane's to do. What changes is which of the two the
-- invoice believes: from this wave, the columns.

create or replace function public.promote_customer_gst_identity(p_account_id uuid default null)
returns table (promoted integer, skipped integer)
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_promoted integer := 0;
  v_skipped  integer := 0;
  r          record;
begin
  for r in
    select cr.id, cr.lsp_account_id, cr.customer_code, cr.customer_name,
           coalesce(cr.customer_data, '{}'::jsonb) as d
      from public.customer_relationships cr
     where (p_account_id is null or cr.lsp_account_id = p_account_id)
     order by cr.lsp_account_id, cr.customer_code
  loop
    -- Nothing to promote is not a failure: DEMO-C5, DEMO-C6 and the second tenant's OTH-C1 have no
    -- GST identity in the JSONB at all, and inventing one for them would be a fabricated identifier
    -- on a tax document. They are counted, and the generator refuses to invoice them.
    if r.d->>'gstin' is null and r.d->>'billing_address' is null then
      v_skipped := v_skipped + 1;
      continue;
    end if;
    -- billing_address is NOT NULL on the target and there is no honest default for it.
    if r.d->>'billing_address' is null or btrim(r.d->>'billing_address') = '' then
      raise notice 'promote_customer_gst_identity: % has a GSTIN but no billing_address; skipped', r.customer_code;
      v_skipped := v_skipped + 1;
      continue;
    end if;
    if public.gst_state_code(r.d->>'state') is null then
      raise exception 'promote_customer_gst_identity: customer % has state "%" which is not a GST state',
        r.customer_code, coalesce(r.d->>'state', '<null>');
    end if;

    -- The CHECKs on the target are what make this a promotion rather than a copy: a JSONB value
    -- that is not a GSTIN raises HERE, naming the customer, instead of reaching an invoice.
    begin
      insert into public.customer_tax_identities
        (account_id, customer_id, legal_name, gstin, pan, billing_address, billing_city, billing_pin,
         state_of_supply, registration_type, invoice_format)
      values (
        r.lsp_account_id, r.id,
        nullif(btrim(coalesce(r.d->>'legal_name', r.customer_name)), ''),
        nullif(btrim(upper(coalesce(r.d->>'gstin',''))), ''),
        nullif(btrim(upper(coalesce(r.d->>'pan',''))), ''),
        btrim(r.d->>'billing_address'),
        nullif(btrim(coalesce(r.d->>'city','')), ''),
        nullif(btrim(coalesce(r.d->>'pin','')), ''),
        btrim(r.d->>'state'),
        case when nullif(btrim(coalesce(r.d->>'gstin','')), '') is null then 'unregistered' else 'regular' end,
        coalesce(nullif(btrim(coalesce(r.d->>'invoice_format','')), ''), 'individual'))
      on conflict (account_id, customer_id) do update set
        legal_name      = excluded.legal_name,
        gstin           = excluded.gstin,
        pan             = excluded.pan,
        billing_address = excluded.billing_address,
        billing_city    = excluded.billing_city,
        billing_pin     = excluded.billing_pin,
        state_of_supply = excluded.state_of_supply,
        registration_type = excluded.registration_type,
        invoice_format  = excluded.invoice_format,
        last_modified   = now();
    exception when check_violation then
      raise exception 'promote_customer_gst_identity: customer % carries an invalid GST identity in customer_data (%): %',
        r.customer_code, r.d - 'notes', sqlerrm;
    end;
    v_promoted := v_promoted + 1;

    -- THE CONTACTS STRUCTURE · `finance_contact_email` was the last identity field still living as a
    -- loose string. It does not become a column here: dom020 already built `public.customer_contacts`
    -- with a `finance` kind, an account_id, RLS and a one-default-per-kind unique index, and a second
    -- place to put a finance contact would be a second answer to the same question. Guarded on the
    -- CONTACT existing rather than on the customer existing — guarding on the wrong thing is how a
    -- lane silently loses a value (docs/08, 22 Aug) — so the portal seed's own finance contacts for
    -- DEMO-C3 and DEMO-C4 stand and are not duplicated.
    if nullif(btrim(coalesce(r.d->>'finance_contact_email','')), '') is not null
       and not exists (select 1 from public.customer_contacts c
                        where c.account_id = r.lsp_account_id and c.customer_id = r.id and c.kind = 'finance') then
      insert into public.customer_contacts (account_id, customer_id, kind, name, email, is_default, is_active)
      values (r.lsp_account_id, r.id, 'finance', 'Accounts · ' || r.customer_name,
              btrim(r.d->>'finance_contact_email'), true, true);
    end if;
  end loop;

  promoted := v_promoted;
  skipped  := v_skipped;
  return next;
end;
$$;

comment on function public.promote_customer_gst_identity(uuid) is
  'AT-COM-001 · promote customer_relationships.customer_data GST identity onto public.customer_tax_identities (and the finance contact onto customer_contacts). Idempotent. Called once by migration dom071 for existing data and once by scripts/seed-demo-gst.sql for a freshly seeded database, so both paths reach one state through one implementation.';

revoke all on function public.promote_customer_gst_identity(uuid) from public;
grant execute on function public.promote_customer_gst_identity(uuid) to authenticated, service_role;

-- ── the one-time backfill ────────────────────────────────────────────────────
-- On a clean-room build this finds zero rows: migrations run against an EMPTY database and the seed
-- has not run yet. That is not a reason to leave it out — on the developer and demo databases that
-- already carry the seed, this is the statement that stops the data being stranded.
do $$
declare v record;
begin
  select * into v from public.promote_customer_gst_identity(null);
  raise notice 'dom071 backfill: promoted % customer GST identities, skipped % with none on file', v.promoted, v.skipped;
end $$;
