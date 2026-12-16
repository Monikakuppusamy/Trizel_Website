-- TRZ-PLT lane fixtures · the five domestic operational roles, held by real people.
--
-- Runs LAST of the lane includes, after seed-demo-rpt.sql, for one reason: it MOVES seven existing
-- people off the platform default `member` and onto the role their job actually is. Every earlier
-- lane file creates its persona rows against whatever role exists at the time, so doing this first
-- would leave the later files racing a moving target.
--
-- WHAT IT CHANGES, AND WHY THAT IS SAFE. Before this file, `ravi` (driver), `anita` (airport),
-- `suresh` (delivery), `priya` and `ops` (operations desk), and the other tenant's `maya` and
-- `other_ops` were all platform `member`s. `member` carries analytics.view, purchase_orders.view,
-- rate_cards.view, settings.manage, shipments.view, tax_rates.view, vendors.view and
-- invites.manage — so on 23 Aug a DRIVER's authenticated session could read 4 vendor_rates, 122
-- lr_cost_lines and 8 customer_invoices, and has_permission(ravi, 'vendors.view') was true.
-- Nothing leaked because no route served him those rows. This file ends that.
--
-- ROLE ASSIGNMENT OWNERSHIP (a fourth allocation registry, on the same footing as the three in
-- scripts/seed-demo.sql). accounts_memberships.account_role is a shared namespace with STATE: two
-- files setting the same person's role means the later one silently wins, which is the wave-1
-- `priya` defect wearing a different hat. So:
--   · ONE file assigns a given person's account_role, and for every persona-bearing demo user that
--     file is THIS one. Another lane may CREATE a person with a role (seed-demo-com.sql creates
--     kavitha as lsp_account_manager, seed-demo-fin.sql creates meena as lsp_billing_specialist);
--     it may not re-assign somebody else's.
--   · Who this file assigns:  ravi · anita · suresh · priya · ops · maya · other_ops
--                             + the two seats it creates itself: deepa · raghav
--   · Who it deliberately leaves alone: meena (fin, lsp_billing_specialist — the accounts role's
--     platform ancestor, kept so FIN's 37 tests keep asserting against the seat they were written
--     for), kavitha (com, lsp_account_manager), the two account owners, and the portal customers
--     coastal / kaveri, who hold `owner` on their OWN accounts and no membership here at all.
--
-- PHONE ALLOCATION REGISTRY · claims +919840012352 (deepa) and +919840012353 (raghav).
--   Next free after this file: +919840012354.
-- DEMO_USERNAME ALLOCATION REGISTRY · claims `deepa` and `raghav`.
-- LR NUMBER / FLIGHT / CUSTOMER CODE / PO / INVOICE registries: this file claims NOTHING from any
--   of them. It creates no house record, no master shipment, no customer, no PO and no invoice.

do $$
declare
  v_team uuid; v_other uuid;
  v_deepa uuid; v_raghav uuid;
  v_moved int := 0;
begin
  v_team  := (select id from public.accounts where slug='broekman-demo');
  v_other := (select id from public.accounts where slug='other-lsp-demo');
  if v_team is null then raise exception 'PLT SEED: broekman-demo does not exist; seed-demo.sql must run first'; end if;

  -- ── 1 · the seven who already exist, onto the role their job is ────────────────────────────
  -- Keyed on demo_username (globally unique) and guarded on the role we are moving them OFF, so a
  -- re-run is a no-op and a person another file has since moved is left alone rather than yanked
  -- back. Guarding on the thing actually being asserted, not on "does the user exist" — that
  -- distinction is what the wave-1 post-mortem is about.
  update public.accounts_memberships m
     set account_role = v.role
    from (values
            ('ravi',      'lsp_driver'),
            ('anita',     'lsp_airport_staff'),
            ('suresh',    'lsp_delivery_staff'),
            ('priya',     'lsp_operations_manager'),
            ('ops',       'lsp_operations_manager'),
            ('maya',      'lsp_delivery_staff'),
            ('other_ops', 'lsp_operations_manager')
         ) as v(username, role)
    join public.field_personas fp on fp.demo_username = v.username
   where m.user_id = fp.user_id and m.account_id = fp.account_id
     and m.account_role = 'member';
  get diagnostics v_moved = row_count;

  -- ── 2 · the two seats the demo has never had ───────────────────────────────────────────────
  -- docs/01 §22 and the client's brief §21 name seven user types. Six of them had a person in the
  -- seed. MANAGEMENT had none at all — which is how packages/demo-api/routes/rpt.ts came to gate
  -- reports on a persona (`management`) that was not a value of the enum: nobody could ever hold it,
  -- so nobody noticed. ACCOUNTS existed only as `meena`, on the platform's older
  -- lsp_billing_specialist role, which carries no purchase_orders.manage and no reports.view.
  v_deepa  := coalesce((select id from auth.users where email='deepa@svaan.local'),
                       tests.create_supabase_user('deepa','deepa@svaan.local'));
  v_raghav := coalesce((select id from auth.users where email='raghav@svaan.local'),
                       tests.create_supabase_user('raghav','raghav@svaan.local'));

  -- `do nothing`, not `do update`: kit.prevent_memberships_update() RAISES when an UPDATE leaves
  -- account_role unchanged, so an upsert re-stating a role a row already holds turns a re-run of
  -- this idempotent seed into an error. Every role assignment in this file is therefore guarded on
  -- the role actually CHANGING - the UPDATE above on `= 'member'`, this one on absence.
  insert into public.accounts_memberships (user_id, account_id, account_role) values
    (v_deepa,  v_team, 'lsp_management'),
    (v_raghav, v_team, 'lsp_accounts')
  on conflict (user_id, account_id) do nothing;

  -- The persona rows go in AFTER the memberships on purpose: migration 062's trigger then has a
  -- role to check them against, so these two are proven consistent at INSERT rather than by the
  -- census afterwards. demo credentials: deepa/board · raghav/ledger
  insert into public.field_personas (account_id, user_id, persona, display_name, demo_username, demo_secret_hash, phone) values
    (v_team, v_deepa,  'management', 'Deepa Krishnan',  'deepa',  encode(digest('board','sha256'),'hex'),  '+919840012352'),
    (v_team, v_raghav, 'finance',    'Raghav Menon',    'raghav', encode(digest('ledger','sha256'),'hex'), '+919840012353')
  on conflict (demo_username) do nothing;

  -- ── 3 · reference data the admin screen has something to show ─────────────────────────────
  -- Charge codes already exist (seed_default_finance_config, migration 011). Weight brackets exist
  -- on the COM rate lines. Airports exist from migration 003. Nothing new is invented here: the
  -- screens read what the build already has, which is the point of an admin screen.

  -- ── 4 · the invariant this lane is FOR, asserted where it is created ──────────────────────
  -- Every active field persona on either tenant must now rest on a platform role. If this raises,
  -- the seed has produced a seat that the Supabase Auth swap (T-1602) would silently break, and it
  -- says which one instead of leaving it for a test to find on a later tree.
  if exists (select 1 from public.trz_persona_role_drift()) then
    raise exception 'PLT SEED: % persona(s) do not rest on a platform role: %',
      (select count(*) from public.trz_persona_role_drift()),
      (select string_agg(format('%s (persona %s, role %s: %s)', display_name, persona,
                                coalesce(account_role,'none'), problem), '; ')
         from public.trz_persona_role_drift());
  end if;

  raise notice 'PLT SEED: % membership(s) moved off `member`, roles=%, drift=0',
    v_moved,
    (select count(*) from public.accounts_memberships where account_id=v_team and account_role like 'lsp\_%');
end $$;
