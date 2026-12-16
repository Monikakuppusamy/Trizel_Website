-- TRZ-GST lane fixtures (AT-COM-001, wave 7) · promote the recipient block onto the real columns.
--
-- THIS FILE CREATES NOTHING. No customer code, no LR number, no phone, no demo_username, no invoice
-- number. It claims nothing from the five allocation registries in seed-demo.sql; it takes the GST
-- identity the fin, doc and fin2 files already wrote into `customer_relationships.customer_data` and
-- moves it onto `public.customer_tax_identities`, through the ONE function migration dom071 created.
-- (Registry note added in the same commit as this file, per wave 3's rule.)
--
-- WHY IT IS AN INCLUDE AND NOT AN EDIT TO THOSE FILES · a value stated in two places drifts. The
-- other lanes' seeds stay the only PRODUCER of Adyar Gearworks' GSTIN; this file is the only
-- PROMOTER of it, and the promotion is `public.promote_customer_gst_identity()`, the same function
-- the migration runs on an existing database. One implementation, two callers, one end state.
--
-- WHY IT RUNS LAST · seed-demo-fin.sql writes DEMO-C1/C2, seed-demo-doc.sql writes DEMO-C3/C4 and
-- seed-demo-fin2.sql writes DEMO-C7. Running before any of them would promote a subset and the
-- clean-room would be green with an invoice that cannot be issued.
--
-- WHAT IS DELIBERATELY LEFT WITHOUT A GST IDENTITY · DEMO-C5 (Palar Valley), DEMO-C6 (Salem Steel)
-- and the second tenant's OTH-C1 have none in the JSONB, so they get no row. Inventing a GSTIN for
-- them would put a fabricated statutory identifier on a tax document. They are the fixture that
-- proves the generator REFUSES rather than printing a blank recipient block.

do $$
declare
  v_team   uuid;
  v_result record;
  v_gstins integer;
  v_bad    integer;
begin
  select id into v_team from public.accounts where slug = 'broekman-demo';
  if v_team is null then raise notice 'GST SEED: no demo tenant, skipping'; return; end if;

  select * into v_result from public.promote_customer_gst_identity(null);
  raise notice 'GST SEED: promoted % customer GST identities, % customers have none on file',
    v_result.promoted, v_result.skipped;

  -- The claim this file is allowed to make, checked rather than asserted. Every customer whose
  -- customer_data carries a gstin must now have a row on the columns, in EVERY tenant (the second
  -- LSP's customers are promoted by the same call, which is what makes the isolation test's two
  -- sides real data rather than one tenant plus an empty table).
  select count(*) into v_gstins
    from public.customer_relationships cr where cr.customer_data->>'gstin' is not null;
  select count(*) into v_bad
    from public.customer_relationships cr
   where cr.customer_data->>'gstin' is not null
     and not exists (select 1 from public.customer_tax_identities t
                      where t.customer_id = cr.id and t.gstin = upper(btrim(cr.customer_data->>'gstin')));
  if v_bad > 0 then
    raise exception 'GST SEED: % of % customers with a GSTIN in customer_data did not reach customer_tax_identities', v_bad, v_gstins;
  end if;
  raise notice 'GST SEED: % customers carry a GSTIN in customer_data, all % on the columns', v_gstins, v_gstins;
end $$;
