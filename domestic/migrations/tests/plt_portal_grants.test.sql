-- ============================================================================
-- dom182 · TRZ-319 part 1 · portal grants on a relationship · pgTAP
-- ============================================================================
-- THE CLAIMS.
--   TBL   public.trz_portal_grants exists with RLS on; `authenticated` may only SELECT it (no INSERT, UPDATE, DELETE or
--         TRUNCATE), and `anon` holds nothing.
--   FN    The eleven definer functions are SECURITY DEFINER with an empty search_path. Those that write or can look at
--         anyone are not executable by `authenticated`; the five a session needs are; `anon` executes none. The
--         vendor_relationships guard is SECURITY INVOKER, so it can read current_user (dom174's rule).
--   BF    The backfill gives every guest seat (customer, vendor, partner, subcontractor, on an account the person does not
--         own) the grant its relationship implies, with host and guest read from the relationship. It is idempotent, it
--         removes no membership, and a seat with no relationship gets no grant and is listed by
--         trz_guest_seats_without_grant.
--   HG    has_portal_grant answers only for the caller, for the one host and kind granted. trz_my_portal_grants returns
--         the caller's own grants. A guest still seated on the host cannot read grant rows through the table (dom150
--         containment), only through these two definers.
--   RLS   The host's owner (members.manage) reads the host's grants; host staff without members.manage read none; nobody
--         signed in can write the table directly.
--   SEAT  A person removed from their own company loses the portal at once, without anyone touching the grant. A GUEST
--         seat on a company is not working for it: someone holding only an outside role there gets no grant from the
--         backfill or from issue, and has_portal_grant is false for them (independent review, 16 Nov).
--   MIS   An LSP whose account_type was left 'shipper' (create_team_account's default): a shipper_* seat on it does not
--         make someone that LSP's person, so the backfill gives them no subcontractor grant; its owner gets one (Sai, 16 Nov).
--         The same for a customer grant, on an LSP that so far has only a partner (MIS-03, Sai's second read, 16 Nov).
--   ISS   Issuing is refused for a person who does not work for the guest company and for a relationship of an account
--         with itself; it is idempotent; the trigger takes host and guest from the relationship, not from the caller, and
--         refuses any insert, whoever writes it, for a person who does not work for the guest company.
--   IMM   A grant's person and kind cannot be changed by an update, even by a writer that bypasses RLS.
--   REV   Revoking is allowed to the grantee and to host staff holding members.manage who are not an outside party on the
--         host; refused to anyone else, including an outside seat holding members.manage and a signed-in session that
--         carries no user id, always with the same plain 'not permitted', also for a grant that does not exist; revoking
--         twice is a no-op; the backfill does not undo a revocation; a revoked grant can be issued again. Revoke decides
--         who is asking BEFORE it locks the row (REV-12; the two-session proof is scripts/portal-grant-lock-order.sh), and
--         the backfill reads its relationships FOR SHARE (BF-09; the same script).
--   FOL   A relationship re-pointed at another company REVOKES its grants, which keep the companies they were written for
--         (Sai, 16 Nov: a guest must not move its grant by re-pointing the relationship). Each kind is shown against an
--         ACTIVE grant. Re-pointed at the host itself, or a partner relationship at a user with no personal account, the
--         relationship's own update still succeeds. A re-point made by a BEFORE trigger (validate_vendor_relationship, on an
--         update that names vendor_status only) revokes too: the follow triggers name no columns.
--   VR    A guest vendor seat on the shipper cannot re-point its vendor relationship, change its status, insert one,
--         delete one, or rewrite another vendor's; it can still complete its own profile. The shipper's own staff are not
--         guests: a shipper_procurement_manager updates a vendor's status, inserts and deletes a vendor relationship.
--   VND   The case Sai named: a vendor relationship re-pointed at another account revokes the vendor's grant without moving
--         it. The person, who works for the new company too, can be granted there: the old row does not lock them out.
--   RM    The host's owner, signed in, removes a guest seat or changes its role away from the guest role: that person's
--         grant of that kind on that host is revoked, by the owner, and has_portal_grant is false. A seat of another
--         person, a staff seat, and deleting a user with a grant leave everything else as it was.
--   MRG   A vendor seated as a guest on the shipper can still merge into its own LSP (merge_vendor_rate_cards_to_lsp, a
--         definer function), while a direct update of vendor_account_id by that guest is still refused.
-- ============================================================================
BEGIN;
create extension if not exists "basejump-supabase_test_helpers";

select plan(102);

select tests.create_supabase_user('pg_lsp_owner',  'pg_lsp_owner@test.com');   -- primary owner of the LSP (host)
select tests.create_supabase_user('pg_lsp_staff',  'pg_lsp_staff@test.com');   -- lsp_operations_manager: no members.manage
select tests.create_supabase_user('pg_cust',       'pg_cust@test.com');        -- owner of PgCustCo, seated customer on the LSP
select tests.create_supabase_user('pg_cust2',      'pg_cust2@test.com');       -- member of PgCustCo, seated customer on the LSP
select tests.create_supabase_user('pg_orphan',     'pg_orphan@test.com');      -- seated customer on the LSP, no relationship
select tests.create_supabase_user('pg_ship_owner', 'pg_ship_owner@test.com');  -- primary owner of the shipper (host)
select tests.create_supabase_user('pg_vend',       'pg_vend@test.com');        -- owner of PgVendCo, seated vendor on the shipper
select tests.create_supabase_user('pg_part',       'pg_part@test.com');        -- seated partner on the LSP (a person relationship)
select tests.create_supabase_user('pg_sub',        'pg_sub@test.com');         -- owner of PgSubCo, seated subcontractor on the LSP
select tests.create_supabase_user('pg_sam',        'pg_sam@test.com');         -- shipper_account_manager on the LSP: outside, holds members.manage
select tests.create_supabase_user('pg_other',      'pg_other@test.com');       -- no seat anywhere relevant
select tests.create_supabase_user('pg_gonly',      'pg_gonly@test.com');       -- seated customer on the LSP, and only a GUEST (subcontractor) seat on PgCustCo
select tests.create_supabase_user('pg_iss',        'pg_iss@test.com');         -- member of PgCustCo with no guest seat (ISS-04)
select tests.create_supabase_user('pg_mis_owner',  'pg_mis_owner@test.com');   -- owner of PgMisLsp, an LSP left typed 'shipper'; seated subcontractor on the LSP
select tests.create_supabase_user('pg_mis_sam',    'pg_mis_sam@test.com');     -- shipper_account_manager on PgMisLsp; seated subcontractor on the LSP
select tests.create_supabase_user('pg_noacct',     'pg_noacct@test.com');      -- a user whose personal account is removed (FOL-05)
select tests.create_supabase_user('pg_mis2_owner', 'pg_mis2_owner@test.com');  -- owner of PgMisLsp2, an LSP left typed 'shipper' that has only a partner
select tests.create_supabase_user('pg_mis2_sam',   'pg_mis2_sam@test.com');    -- shipper_account_manager on PgMisLsp2; seated customer on the LSP
select tests.create_supabase_user('pg_mis2_part',  'pg_mis2_part@test.com');   -- PgMisLsp2's partner (no seat anywhere)
select tests.create_supabase_user('pg_ovend',      'pg_ovend@test.com');       -- owner of PgOtherVend, another vendor of the shipper
select tests.create_supabase_user('pg_pv',         'pg_pv@test.com');          -- a vendor of the shipper through their PERSONAL account (FOL-08)
set local role postgres;

select public.create_team_account('PgLsp'::text,     tests.get_supabase_uid('pg_lsp_owner'));
select public.create_team_account('PgCustCo'::text,  tests.get_supabase_uid('pg_cust'));
select public.create_team_account('PgShip'::text,    tests.get_supabase_uid('pg_ship_owner'));
select public.create_team_account('PgVendCo'::text,  tests.get_supabase_uid('pg_vend'));
select public.create_team_account('PgSubCo'::text,   tests.get_supabase_uid('pg_sub'));
select public.create_team_account('PgMisLsp'::text,  tests.get_supabase_uid('pg_mis_owner'));
select public.create_team_account('PgMisLsp2'::text, tests.get_supabase_uid('pg_mis2_owner'));
select public.create_team_account('PgOtherVend'::text, tests.get_supabase_uid('pg_ovend'));
update public.accounts set account_type = 'lsp' where slug in ('pglsp', 'pgvendco', 'pgsubco');
-- PgMisLsp and PgMisLsp2 are LSPs left with create_team_account's default account_type
update public.accounts set account_type = 'shipper' where slug in ('pgmislsp', 'pgmislsp2');

insert into public.accounts_memberships (user_id, account_id, account_role) values
  (tests.get_supabase_uid('pg_lsp_staff'), makerkit.get_account_id_by_slug('pglsp'),    'lsp_operations_manager'),
  (tests.get_supabase_uid('pg_cust2'),     makerkit.get_account_id_by_slug('pgcustco'), 'member'),
  (tests.get_supabase_uid('pg_cust'),      makerkit.get_account_id_by_slug('pglsp'),    'customer'),
  (tests.get_supabase_uid('pg_cust2'),     makerkit.get_account_id_by_slug('pglsp'),    'customer'),
  (tests.get_supabase_uid('pg_orphan'),    makerkit.get_account_id_by_slug('pglsp'),    'customer'),
  (tests.get_supabase_uid('pg_vend'),      makerkit.get_account_id_by_slug('pgship'),   'vendor'),
  (tests.get_supabase_uid('pg_part'),      makerkit.get_account_id_by_slug('pglsp'),    'partner'),
  (tests.get_supabase_uid('pg_sub'),       makerkit.get_account_id_by_slug('pglsp'),    'subcontractor'),
  (tests.get_supabase_uid('pg_sam'),       makerkit.get_account_id_by_slug('pglsp'),    'shipper_account_manager'),
  (tests.get_supabase_uid('pg_gonly'),     makerkit.get_account_id_by_slug('pglsp'),    'customer'),
  (tests.get_supabase_uid('pg_gonly'),     makerkit.get_account_id_by_slug('pgcustco'), 'subcontractor'),
  (tests.get_supabase_uid('pg_iss'),       makerkit.get_account_id_by_slug('pgcustco'), 'member'),
  (tests.get_supabase_uid('pg_mis_sam'),   makerkit.get_account_id_by_slug('pgmislsp'), 'shipper_account_manager'),
  (tests.get_supabase_uid('pg_mis_owner'), makerkit.get_account_id_by_slug('pglsp'),    'subcontractor'),
  (tests.get_supabase_uid('pg_mis_sam'),   makerkit.get_account_id_by_slug('pglsp'),    'subcontractor'),
  (tests.get_supabase_uid('pg_mis2_sam'),  makerkit.get_account_id_by_slug('pgmislsp2'), 'shipper_account_manager'),
  (tests.get_supabase_uid('pg_mis2_sam'),  makerkit.get_account_id_by_slug('pglsp'),    'customer')
on conflict (user_id, account_id) do nothing;

-- The platform's own seat triggers may already have written some of these relationships when the seats above went in
-- (the vendor seat does), so each insert keeps a row that is already there. Only the two customer relationships need a
-- fixed id, because the role-switched statements below name them.
insert into public.customer_relationships (id, lsp_account_id, customer_account_id, customer_name, customer_code) values
  ('b3190000-0000-4000-8000-0000000000c1', makerkit.get_account_id_by_slug('pglsp'), makerkit.get_account_id_by_slug('pgcustco'), 'PgCustCo', 'PG-C1'),
  ('b3190000-0000-4000-8000-0000000000c2', makerkit.get_account_id_by_slug('pglsp'), makerkit.get_account_id_by_slug('pglsp'),    'PgSelf',   'PG-SELF')
on conflict (lsp_account_id, customer_account_id) do update set id = excluded.id;
-- PgMisLsp2 acts as an LSP only through a partner relationship, and is a customer of PgLsp (MIS-03)
insert into public.customer_relationships (lsp_account_id, customer_account_id, customer_name, customer_code) values
  (makerkit.get_account_id_by_slug('pglsp'), makerkit.get_account_id_by_slug('pgmislsp2'), 'PgMisLsp2', 'PG-C3')
on conflict (lsp_account_id, customer_account_id) do nothing;
insert into public.vendor_relationships (shipper_account_id, vendor_account_id, vendor_name) values
  (makerkit.get_account_id_by_slug('pgship'), makerkit.get_account_id_by_slug('pgvendco'), 'PgVendCo'),
  (makerkit.get_account_id_by_slug('pgship'), makerkit.get_account_id_by_slug('pgothervend'), 'PgOtherVend'),
  -- pg_pv's PERSONAL account; no LSP of theirs exists yet, so validate_vendor_relationship keeps it (FOL-08)
  (makerkit.get_account_id_by_slug('pgship'), tests.get_supabase_uid('pg_pv'), 'PgPersonalVendor')
on conflict (shipper_account_id, vendor_account_id) do nothing;
insert into public.partner_relationships (primary_lsp_account_id, partner_user_id, partner_code, status) values
  (makerkit.get_account_id_by_slug('pglsp'), tests.get_supabase_uid('pg_part'), 'PG-P1', 'active'),
  (makerkit.get_account_id_by_slug('pgmislsp2'), tests.get_supabase_uid('pg_mis2_part'), 'PG-P2', 'active')
on conflict (primary_lsp_account_id, partner_user_id) do nothing;
insert into public.subcontractor_relationships (primary_lsp_account_id, subcontractor_account_id, subcontractor_code) values
  (makerkit.get_account_id_by_slug('pglsp'), makerkit.get_account_id_by_slug('pgsubco'),  'PG-S1'),
  (makerkit.get_account_id_by_slug('pglsp'), makerkit.get_account_id_by_slug('pgmislsp'), 'PG-S2')
on conflict (primary_lsp_account_id, subcontractor_account_id) do nothing;

-- ── TBL · the table and its privileges ──────────────────────────────────────────────────────────
select has_table('public', 'trz_portal_grants', 'TBL-01: public.trz_portal_grants exists');
select ok((select relrowsecurity from pg_class where oid = 'public.trz_portal_grants'::regclass), 'TBL-02: with row level security on');
select ok(has_table_privilege('authenticated', 'public.trz_portal_grants', 'select'), 'TBL-03: authenticated may read it');
select ok(not (has_table_privilege('authenticated', 'public.trz_portal_grants', 'insert')
            or has_table_privilege('authenticated', 'public.trz_portal_grants', 'update')
            or has_table_privilege('authenticated', 'public.trz_portal_grants', 'delete')
            or has_table_privilege('authenticated', 'public.trz_portal_grants', 'truncate')),
  'TBL-04: and may not insert, update, delete or truncate it: grants are written only by the two definer functions');
select ok(not has_table_privilege('anon', 'public.trz_portal_grants', 'select'), 'TBL-05: anon holds nothing on it');

-- ── FN · the functions ──────────────────────────────────────────────────────────────────────────
select is((select count(*)::int from pg_proc p where p.pronamespace = 'public'::regnamespace and p.prosecdef
            and p.proconfig @> array['search_path=""']
            and p.proname in ('trz_portal_grant_derive_accounts', 'trz_portal_grants_follow_relationship', 'trz_holds_seat_on',
                              'has_portal_grant', 'trz_my_portal_grants', 'trz_issue_portal_grant', 'trz_revoke_portal_grant',
                              'trz_backfill_portal_grants', 'trz_caller_is_vendor_of', 'trz_guest_seat_accounts',
                              'trz_portal_grants_follow_seat')),
  11, 'FN-01: the eleven definer functions are security definer with an empty search_path');
-- the vendor_relationships guard reads current_user, so it must run as the caller (dom174's rule)
select ok((select not prosecdef and proconfig @> array['search_path=""'] from pg_proc
            where oid = 'public.trz_vendor_relationship_outside_party_guard()'::regprocedure),
  'FN-03: the vendor_relationships guard is SECURITY INVOKER with an empty search_path, so current_user is the role the update runs as');
-- every function against anon, and every one that is not a session function against authenticated: the regression the
-- migration header measured (Supabase's default privileges grant EXECUTE on a new function to both)
select is(
  array[has_function_privilege('authenticated', 'public.trz_portal_grant_derive_accounts()', 'execute'),
        has_function_privilege('authenticated', 'public.trz_portal_grants_follow_relationship()', 'execute'),
        has_function_privilege('authenticated', 'public.trz_issue_portal_grant(text,uuid,uuid,uuid)', 'execute'),
        has_function_privilege('authenticated', 'public.trz_backfill_portal_grants()', 'execute'),
        has_function_privilege('authenticated', 'public.trz_holds_seat_on(uuid,uuid,text)', 'execute'),
        has_function_privilege('authenticated', 'public.has_portal_grant(uuid,text)', 'execute'),
        has_function_privilege('authenticated', 'public.trz_my_portal_grants()', 'execute'),
        has_function_privilege('authenticated', 'public.trz_revoke_portal_grant(uuid)', 'execute'),
        has_function_privilege('anon', 'public.trz_portal_grant_derive_accounts()', 'execute'),
        has_function_privilege('anon', 'public.trz_portal_grants_follow_relationship()', 'execute'),
        has_function_privilege('anon', 'public.trz_issue_portal_grant(text,uuid,uuid,uuid)', 'execute'),
        has_function_privilege('anon', 'public.trz_backfill_portal_grants()', 'execute'),
        has_function_privilege('anon', 'public.trz_holds_seat_on(uuid,uuid,text)', 'execute'),
        has_function_privilege('anon', 'public.has_portal_grant(uuid,text)', 'execute'),
        has_function_privilege('anon', 'public.trz_my_portal_grants()', 'execute'),
        has_function_privilege('anon', 'public.trz_revoke_portal_grant(uuid)', 'execute'),
        has_function_privilege('authenticated', 'public.trz_vendor_relationship_outside_party_guard()', 'execute'),
        has_function_privilege('authenticated', 'public.trz_caller_is_vendor_of(uuid)', 'execute'),
        has_function_privilege('anon', 'public.trz_vendor_relationship_outside_party_guard()', 'execute'),
        has_function_privilege('anon', 'public.trz_caller_is_vendor_of(uuid)', 'execute'),
        has_function_privilege('authenticated', 'public.trz_portal_grants_follow_seat()', 'execute'),
        has_function_privilege('authenticated', 'public.trz_guest_seat_accounts()', 'execute'),
        has_function_privilege('anon', 'public.trz_portal_grants_follow_seat()', 'execute'),
        has_function_privilege('anon', 'public.trz_guest_seat_accounts()', 'execute')],
  array[false, false, false, false, false, true, true, true,
        false, false, false, false, false, false, false, false,
        false, true, false, false,
        false, true, false, false],
  'FN-02: the four triggers, issue, backfill and the seat lookup are not executable by authenticated; the five session functions (the two vendor policy helpers among them) are; anon executes none of the twelve');

-- ── BF · the backfill ───────────────────────────────────────────────────────────────────────────
set local role service_role;
select is(public.trz_backfill_portal_grants(), 6,
  'BF-01: the backfill grants the six guest seats that have a relationship and whose person works for the guest company (two customers, a vendor, a partner, two subcontractors); none to pg_gonly (only a guest seat on the customer company), pg_mis_sam or pg_mis2_sam (only a shipper_* seat on an LSP)');
set local role postgres;

-- fixed ids, so the role-switched statements below can name a grant without reading the table
update public.trz_portal_grants set id = 'b3190000-0000-4000-8000-000000000101' where user_id = tests.get_supabase_uid('pg_cust');
update public.trz_portal_grants set id = 'b3190000-0000-4000-8000-000000000102' where user_id = tests.get_supabase_uid('pg_cust2');
update public.trz_portal_grants set id = 'b3190000-0000-4000-8000-000000000103' where user_id = tests.get_supabase_uid('pg_part');

select is((select array[account_id, guest_account_id] from public.trz_portal_grants where user_id = tests.get_supabase_uid('pg_cust')),
  array[makerkit.get_account_id_by_slug('pglsp'), makerkit.get_account_id_by_slug('pgcustco')],
  'BF-02: a customer seat on the LSP becomes a customer grant, host the LSP, guest the customer company');
select is((select array[kind, account_id::text, guest_account_id::text] from public.trz_portal_grants where user_id = tests.get_supabase_uid('pg_vend')),
  array['vendor', makerkit.get_account_id_by_slug('pgship')::text, makerkit.get_account_id_by_slug('pgvendco')::text],
  'BF-03: a vendor seat on the shipper becomes a vendor grant, host the shipper, guest the vendor company');
select is((select guest_account_id from public.trz_portal_grants where user_id = tests.get_supabase_uid('pg_part')),
  tests.get_supabase_uid('pg_part'),
  'BF-04: a partner seat becomes a partner grant whose guest is the partner''s own personal account');
select is((select array[kind, account_id::text] from public.trz_portal_grants where user_id = tests.get_supabase_uid('pg_sub')),
  array['subcontractor', makerkit.get_account_id_by_slug('pglsp')::text],
  'BF-05: a subcontractor seat becomes a subcontractor grant on the LSP');
select is((select count(*)::int from public.trz_portal_grants where user_id = tests.get_supabase_uid('pg_mis_sam')), 0,
  'MIS-01: on an LSP left typed ''shipper'', a shipper_* seat is not working for it: its holder gets no subcontractor grant');
select is((select guest_account_id from public.trz_portal_grants where user_id = tests.get_supabase_uid('pg_mis_owner')),
  makerkit.get_account_id_by_slug('pgmislsp'),
  'MIS-02: while that LSP''s owner, seated as its subcontractor, does get one');
select is((select count(*)::int from public.trz_portal_grants where user_id = tests.get_supabase_uid('pg_mis2_sam')), 0,
  'MIS-03: the customer kind too: on an LSP left typed ''shipper'' that has only a partner so far, a shipper_* seat is not working for it, so a customer seat of its holder elsewhere gets no customer grant naming it');
set local role service_role;
select is(public.trz_backfill_portal_grants(), 0, 'BF-06: running the backfill again adds nothing');
set local role postgres;
select is((select count(*)::int from public.accounts_memberships
            where account_id = makerkit.get_account_id_by_slug('pglsp') and account_role = 'customer'),
  5, 'BF-07: and no membership was removed: the five customer seats on the LSP are still there (part 4 removes them)');
select is((select array_agg(user_id order by user_id) from public.trz_guest_seats_without_grant
            where host_account_id in (makerkit.get_account_id_by_slug('pglsp'), makerkit.get_account_id_by_slug('pgship'))),
  (select array_agg(u order by u) from unnest(array[tests.get_supabase_uid('pg_orphan'), tests.get_supabase_uid('pg_gonly'),
                                                    tests.get_supabase_uid('pg_mis_sam'), tests.get_supabase_uid('pg_mis2_sam')]) u),
  'BF-08: the four guest seats the backfill could not match (pg_orphan, no relationship; pg_gonly, pg_mis_sam and pg_mis2_sam, not working for the guest company) get no grant and are the ones listed for a decision');

-- ── HG · the session-facing questions ───────────────────────────────────────────────────────────
select makerkit.authenticate_as('pg_cust');
select ok(public.has_portal_grant(makerkit.get_account_id_by_slug('pglsp'), 'customer'), 'HG-01: the customer holds a customer grant on the LSP');
select ok(not public.has_portal_grant(makerkit.get_account_id_by_slug('pglsp'), 'vendor'), 'HG-02: and no vendor grant there');
select ok(not public.has_portal_grant(makerkit.get_account_id_by_slug('pgship'), 'customer'), 'HG-03: and nothing on another host');
select is((select count(*)::int from public.trz_my_portal_grants()), 1, 'HG-04: trz_my_portal_grants returns the caller''s one grant');
select is((select count(*)::int from public.trz_portal_grants), 0,
  'HG-05: while still seated on the LSP the customer is an outside party there and reads no grant rows through the table (dom150)');
select makerkit.authenticate_as('pg_other');
select ok(not public.has_portal_grant(makerkit.get_account_id_by_slug('pglsp'), 'customer'), 'HG-06: somebody else holds no grant');

-- ── RLS · reading and writing the table ─────────────────────────────────────────────────────────
select makerkit.authenticate_as('pg_lsp_owner');
select is((select count(*)::int from public.trz_portal_grants where account_id = makerkit.get_account_id_by_slug('pglsp')), 5,
  'RLS-01: the LSP''s owner (members.manage) reads the five grants on the LSP');
select makerkit.authenticate_as('pg_lsp_staff');
select is((select count(*)::int from public.trz_portal_grants), 0, 'RLS-02: LSP staff without members.manage read none');
select makerkit.authenticate_as('pg_cust');
select throws_ok($$ insert into public.trz_portal_grants (kind, customer_relationship_id, account_id, guest_account_id, user_id)
                    values ('customer', 'b3190000-0000-4000-8000-0000000000c1', gen_random_uuid(), gen_random_uuid(), (select auth.uid())) $$,
  '42501', null, 'RLS-03: a signed-in session cannot insert a grant directly');
select makerkit.authenticate_as('pg_lsp_owner');
select throws_ok($$ update public.trz_portal_grants set status = 'revoked', revoked_at = now() where id = 'b3190000-0000-4000-8000-000000000101' $$,
  '42501', null, 'RLS-04: nor update one, even as the host''s owner (revoking goes through trz_revoke_portal_grant)');

-- ── SEAT · leaving your own company ends the portal ─────────────────────────────────────────────
set local role postgres;
delete from public.accounts_memberships
 where user_id = tests.get_supabase_uid('pg_cust2') and account_id = makerkit.get_account_id_by_slug('pgcustco');
select makerkit.authenticate_as('pg_cust2');
select ok(not public.has_portal_grant(makerkit.get_account_id_by_slug('pglsp'), 'customer'),
  'SEAT-01: removed from the customer company, the person no longer holds the LSP portal, though the grant row is untouched');
select is((select count(*)::int from public.trz_my_portal_grants()), 0, 'SEAT-02: and trz_my_portal_grants no longer lists it');
select makerkit.authenticate_as('pg_gonly');
select ok(not public.has_portal_grant(makerkit.get_account_id_by_slug('pglsp'), 'customer'),
  'SEAT-03: a person whose only seat on the customer company is a guest seat holds no portal on the LSP');
set local role service_role;
select throws_ok($$ select public.trz_issue_portal_grant('customer', 'b3190000-0000-4000-8000-0000000000c1', tests.get_supabase_uid('pg_gonly')) $$,
  '42501', null, 'SEAT-04: and cannot be issued one: a guest seat on the customer company is not working for it');

-- ── ISS · issuing ───────────────────────────────────────────────────────────────────────────────
set local role service_role;
select throws_ok($$ select public.trz_issue_portal_grant('customer', 'b3190000-0000-4000-8000-0000000000c1', tests.get_supabase_uid('pg_other')) $$,
  '42501', null, 'ISS-01: a grant is refused to someone who does not work for the guest company');
select is(public.trz_issue_portal_grant('customer', 'b3190000-0000-4000-8000-0000000000c1', tests.get_supabase_uid('pg_cust')),
  'b3190000-0000-4000-8000-000000000101'::uuid, 'ISS-02: issuing an existing grant again returns the same grant');
select throws_ok($$ select public.trz_issue_portal_grant('customer', 'b3190000-0000-4000-8000-0000000000c2', tests.get_supabase_uid('pg_lsp_owner')) $$,
  '23514', null, 'ISS-03: a relationship of an account with itself is never a portal (ADR-013 section 2.1)');
set local role postgres;
insert into public.trz_portal_grants (id, kind, customer_relationship_id, account_id, guest_account_id, user_id)
values ('b3190000-0000-4000-8000-000000000199', 'customer', 'b3190000-0000-4000-8000-0000000000c1',
        makerkit.get_account_id_by_slug('pgship'), makerkit.get_account_id_by_slug('pgship'), tests.get_supabase_uid('pg_iss'));
select is((select array[account_id, guest_account_id] from public.trz_portal_grants where id = 'b3190000-0000-4000-8000-000000000199'),
  array[makerkit.get_account_id_by_slug('pglsp'), makerkit.get_account_id_by_slug('pgcustco')],
  'ISS-04: host and guest come from the relationship, whatever the writer put in them');
delete from public.trz_portal_grants where id = 'b3190000-0000-4000-8000-000000000199';
-- as postgres, which bypasses RLS and every privilege: the derive trigger is the one place the rule lives
select throws_ok($$ insert into public.trz_portal_grants (kind, customer_relationship_id, account_id, guest_account_id, user_id)
                    values ('customer', 'b3190000-0000-4000-8000-0000000000c1', gen_random_uuid(), gen_random_uuid(),
                            tests.get_supabase_uid('pg_other')) $$,
  '42501', null, 'ISS-05: an insert for a person who does not work for the guest company is refused, whoever writes it');

-- ── IMM · what a grant is never changes ─────────────────────────────────────────────────────────
-- as postgres, which bypasses RLS and every grant: only the trigger stands in the way
select throws_ok($$ update public.trz_portal_grants set user_id = tests.get_supabase_uid('pg_other') where id = 'b3190000-0000-4000-8000-000000000101' $$,
  '55000', null, 'IMM-01: a grant cannot be handed to another person by an update (that would skip the seat check)');
select throws_ok($$ update public.trz_portal_grants set kind = 'vendor', customer_relationship_id = null,
                      vendor_relationship_id = (select id from public.vendor_relationships limit 1)
                    where id = 'b3190000-0000-4000-8000-000000000101' $$,
  '55000', null, 'IMM-02: nor turned into a grant of another kind on another relationship');

-- ── REV · revoking ──────────────────────────────────────────────────────────────────────────────
select makerkit.authenticate_as('pg_other');
select throws_ok($$ select public.trz_revoke_portal_grant('b3190000-0000-4000-8000-000000000101') $$,
  '42501', 'not permitted', 'REV-01: an unrelated person cannot revoke a grant, and is told only ''not permitted''');
select throws_ok($$ select public.trz_revoke_portal_grant('b3190000-0000-4000-8000-0000000001ff') $$,
  '42501', 'not permitted', 'REV-11: a grant id that does not exist gets exactly the same answer, so the refusal says nothing about which grants exist');
select makerkit.authenticate_as('pg_sam');
select throws_ok($$ select public.trz_revoke_portal_grant('b3190000-0000-4000-8000-000000000101') $$,
  '42501', null, 'REV-02: nor can an outside seat on the host that holds members.manage (shipper_account_manager on an LSP)');
select makerkit.authenticate_as('pg_lsp_staff');
select throws_ok($$ select public.trz_revoke_portal_grant('b3190000-0000-4000-8000-000000000101') $$,
  '42501', null, 'REV-03: nor host staff without members.manage');
select makerkit.authenticate_as('pg_cust');
select is(public.trz_revoke_portal_grant('b3190000-0000-4000-8000-000000000101'), true, 'REV-04: the grantee can end their own access');
select ok(not public.has_portal_grant(makerkit.get_account_id_by_slug('pglsp'), 'customer'), 'REV-05: and then holds no grant');
select makerkit.authenticate_as('pg_lsp_owner');
select is(array[public.trz_revoke_portal_grant('b3190000-0000-4000-8000-000000000103'),
                public.trz_revoke_portal_grant('b3190000-0000-4000-8000-000000000103')],
  array[true, false], 'REV-06: the host''s owner can revoke a partner''s grant, and revoking it again changes nothing');
-- a signed-in session with no user id in its claims: before 16 Nov the function read "no auth.uid()" as service_role
set local role authenticated;
select set_config('request.jwt.claims', '{"role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', '', true);
select throws_ok($$ select public.trz_revoke_portal_grant('b3190000-0000-4000-8000-000000000102') $$,
  '42501', null, 'REV-08: a signed-in session that carries no user id is refused, not taken for service_role');
set local role service_role;
select is(public.trz_backfill_portal_grants(), 0, 'REV-09: running the backfill after a revocation adds nothing');
set local role postgres;
select is((select status from public.trz_portal_grants where id = 'b3190000-0000-4000-8000-000000000103'), 'revoked',
  'REV-10: and the revoked partner grant stays revoked: the backfill never undoes a revocation');
set local role service_role;
select is(public.trz_issue_portal_grant('customer', 'b3190000-0000-4000-8000-0000000000c1', tests.get_supabase_uid('pg_cust')),
  'b3190000-0000-4000-8000-000000000101'::uuid, 'REV-07: a revoked grant can be issued again, on the same row');
set local role postgres;
-- Sai's review point 3: who is asking is decided before the row is locked. The behaviour (a refused caller does not wait
-- on a busy grant) needs two sessions and is proven by scripts/portal-grant-lock-order.sh (clean room step 6d); this pins
-- the order in the definition so a reshuffle fails here too.
select ok((select position('not permitted' in d) < position('for update' in d)
             and position('where g.id = p_grant_id;' in d) between 1 and position('not permitted' in d)
             from (select pg_get_functiondef('public.trz_revoke_portal_grant(uuid)'::regprocedure) d) x),
  'REV-12: revoke reads the grant without a lock, refuses a caller who may not, and only then locks the row');
-- Sai's review point 4: the backfill holds what it reads; the concurrent case is in scripts/portal-grant-lock-order.sh too
select is((select (length(d) - length(replace(d, 'for share of r, m', ''))) / length('for share of r, m')
             from (select pg_get_functiondef('public.trz_backfill_portal_grants()'::regprocedure) d) x),
  4, 'BF-09: each of the backfill''s four statements reads its relationship rows and the seat rows FOR SHARE');

-- the partner's grant was revoked at REV-06; issue it again, so FOL-06 below proves a revoke of an ACTIVE grant (Sai's
-- review, plain point 4)
set local role service_role;
select is(public.trz_issue_portal_grant('partner', (select id from public.partner_relationships where partner_code = 'PG-P1'),
                                        tests.get_supabase_uid('pg_part')),
  'b3190000-0000-4000-8000-000000000103'::uuid, 'REV-13: the partner''s revoked grant is issued again, on the same row, before the re-point below');

-- ── FOL · a re-pointed relationship revokes its grants, which stay where they were written ──────
set local role postgres;
select is((select status from public.trz_portal_grants where id = 'b3190000-0000-4000-8000-000000000103'), 'active',
  'FOL-00: (the partner''s grant is active going into FOL-05)');
update public.subcontractor_relationships set subcontractor_account_id = makerkit.get_account_id_by_slug('pgvendco')
 where primary_lsp_account_id = makerkit.get_account_id_by_slug('pglsp')
   and subcontractor_account_id = makerkit.get_account_id_by_slug('pgsubco');
select is((select array[status, guest_account_id::text] from public.trz_portal_grants where user_id = tests.get_supabase_uid('pg_sub')),
  array['revoked', makerkit.get_account_id_by_slug('pgsubco')::text],
  'FOL-01: the subcontractor relationship moved to PgVendCo; its grant is revoked and still names PgSubCo, it did not move');
select makerkit.authenticate_as('pg_sub');
select ok(not public.has_portal_grant(makerkit.get_account_id_by_slug('pglsp'), 'subcontractor'),
  'FOL-02: so the grantee no longer holds the portal');
set local role postgres;
select lives_ok($$ update public.subcontractor_relationships set subcontractor_account_id = makerkit.get_account_id_by_slug('pglsp')
                    where primary_lsp_account_id = makerkit.get_account_id_by_slug('pglsp')
                      and subcontractor_account_id = makerkit.get_account_id_by_slug('pgvendco') $$,
  'FOL-03: re-pointing a relationship at the host itself still succeeds');
select is((select array[account_id, guest_account_id] from public.trz_portal_grants where user_id = tests.get_supabase_uid('pg_sub')),
  array[makerkit.get_account_id_by_slug('pglsp'), makerkit.get_account_id_by_slug('pgsubco')],
  'FOL-04: and the grant still names the two companies it was written for, never the same account twice');
-- a partner relationship re-pointed at a user who has no personal account: before 16 Nov the trigger carried the grant
-- to that user's (missing) account and the relationship's own update failed on the foreign key
delete from public.accounts where id = tests.get_supabase_uid('pg_noacct') and is_personal_account;
select lives_ok($$ update public.partner_relationships set partner_user_id = tests.get_supabase_uid('pg_noacct')
                    where partner_code = 'PG-P1' $$,
  'FOL-05: a partner relationship can be re-pointed at a user with no personal account, as it could before dom182');
select is((select array[status, guest_account_id::text] from public.trz_portal_grants where id = 'b3190000-0000-4000-8000-000000000103'),
  array['revoked', tests.get_supabase_uid('pg_part')::text],
  'FOL-06: and the partner''s grant, active a moment before (FOL-00), is revoked, still naming the partner it was written for');
-- a customer re-point (Sai's review, plain point 4: the customer branch had never run against an active grant)
select is((select status from public.trz_portal_grants where id = 'b3190000-0000-4000-8000-000000000101'), 'active',
  'FOL-07a: (pg_cust''s customer grant is active, re-issued at REV-07)');
update public.customer_relationships set customer_account_id = makerkit.get_account_id_by_slug('pgsubco')
 where id = 'b3190000-0000-4000-8000-0000000000c1';
select is((select array[status, account_id::text, guest_account_id::text] from public.trz_portal_grants where id = 'b3190000-0000-4000-8000-000000000101'),
  array['revoked', makerkit.get_account_id_by_slug('pglsp')::text, makerkit.get_account_id_by_slug('pgcustco')::text],
  'FOL-07: a customer relationship re-pointed at another company revokes its active grant, which keeps naming PgCustCo');
-- Sai's review point 5: a BEFORE trigger that re-points the row. pg_pv is a vendor of the shipper through their personal
-- account; once they own an LSP, validate_vendor_relationship moves the relationship there on ANY update, here one that
-- names vendor_status only. The follow trigger must still see it.
set local role service_role;
select ok(public.trz_issue_portal_grant('vendor',
            (select id from public.vendor_relationships where vendor_account_id = tests.get_supabase_uid('pg_pv')),
            tests.get_supabase_uid('pg_pv')) is not null,
  'FOL-08a: (pg_pv holds a vendor grant on the shipper, its guest their personal account)');
set local role postgres;
select public.create_team_account('PgPvLsp'::text, tests.get_supabase_uid('pg_pv'));
update public.accounts set account_type = 'lsp' where slug = 'pgpvlsp';
update public.vendor_relationships set vendor_status = coalesce(vendor_status, 'active')
 where vendor_account_id = tests.get_supabase_uid('pg_pv');
select is((select array[status, guest_account_id::text] from public.trz_portal_grants where user_id = tests.get_supabase_uid('pg_pv')),
  array['revoked', tests.get_supabase_uid('pg_pv')::text],
  'FOL-08: an update of vendor_status that validate_vendor_relationship turns into a re-point (personal account to the same person''s LSP) revokes the grant');
select is((select count(*)::int from pg_trigger t
            where t.tgname = 'trz_portal_grants_follow' and not t.tgisinternal and t.tgattr <> ''::int2vector),
  0, 'FOL-09: none of the four follow triggers names columns, so a re-point by another trigger cannot slip past them');

-- ── VR · an outside party on the shipper and the shipper's vendor relationships (Sai's review point 1) ──
-- the ids, readable by the signed-in sessions below (the vendor cannot see the shipper's or another company's account row)
create temp table pg_vr_ids as
select makerkit.get_account_id_by_slug('pgship') as ship, makerkit.get_account_id_by_slug('pgsubco') as subco,
       makerkit.get_account_id_by_slug('pgvendco') as vendco, makerkit.get_account_id_by_slug('pgothervend') as othervend;
grant select on pg_vr_ids to authenticated;
select makerkit.authenticate_as('pg_vend');
select throws_ok($$ update public.vendor_relationships set vendor_account_id = (select subco from pg_vr_ids)
                    where vendor_account_id = (select vendco from pg_vr_ids) $$,
  '42501', null, 'VR-01: a guest vendor seat cannot re-point its own vendor relationship');
select throws_ok($$ update public.vendor_relationships set vendor_status = 'inactive'
                    where vendor_account_id = (select vendco from pg_vr_ids) $$,
  '42501', null, 'VR-02: nor change its status');
select lives_ok($$ update public.vendor_relationships set vendor_name = 'PgVendCo Ltd', primary_contact_email = 'ops@pgvendco.test',
                      vendor_data = '{"onboarding_completed": true}'::jsonb
                    where vendor_account_id = (select vendco from pg_vr_ids) $$,
  'VR-03: but may still complete its own profile, as the vendor onboarding and profile screens do');
update public.vendor_relationships set vendor_name = 'Rewritten'
 where vendor_account_id = (select othervend from pg_vr_ids);
delete from public.vendor_relationships where vendor_account_id = (select vendco from pg_vr_ids);
select throws_ok($$ insert into public.vendor_relationships (shipper_account_id, vendor_account_id, vendor_name)
                    values ((select ship from pg_vr_ids), (select auth.uid()), 'Planted') $$,
  '42501', null, 'VR-04: nor insert a vendor relationship on the shipper (here for an account it can see, its own, so the row reaches the policy)');
set local role postgres;
select is((select array_agg(vendor_name::text order by vendor_name) from public.vendor_relationships
            where shipper_account_id = makerkit.get_account_id_by_slug('pgship')
              and vendor_account_id in (makerkit.get_account_id_by_slug('pgvendco'), makerkit.get_account_id_by_slug('pgothervend'))),
  array['PgOtherVend', 'PgVendCo Ltd'],
  'VR-05: its profile change went in, another vendor''s row was not rewritten, and its own row was not deleted');
select makerkit.authenticate_as('pg_ship_owner');
select lives_ok($$ update public.vendor_relationships set vendor_status = vendor_status, notes = 'reviewed'
                    where vendor_account_id = (select othervend from pg_vr_ids) $$,
  'VR-06: the shipper''s own staff still manage their vendor relationships');
set local role postgres;
select is((select notes from public.vendor_relationships where vendor_account_id = makerkit.get_account_id_by_slug('pgothervend')),
  'reviewed', 'VR-07: (and the staff change went in)');

-- ── VND · the case Sai named: a vendor relationship re-pointed at another account ───────────────
select public.create_team_account('PgVend2'::text, tests.get_supabase_uid('pg_vend'));
update public.vendor_relationships set vendor_account_id = makerkit.get_account_id_by_slug('pgvend2')
 where shipper_account_id = makerkit.get_account_id_by_slug('pgship')
   and vendor_account_id = makerkit.get_account_id_by_slug('pgvendco');
select is((select array[status, account_id::text, guest_account_id::text] from public.trz_portal_grants
            where user_id = tests.get_supabase_uid('pg_vend') and kind = 'vendor'),
  array['revoked', makerkit.get_account_id_by_slug('pgship')::text, makerkit.get_account_id_by_slug('pgvendco')::text],
  'VND-01: re-pointing the vendor relationship at another account revokes the vendor''s grant; it keeps naming PgVendCo and does not move to PgVend2');
-- Sai's review, plain point 3: the person works for the new company too (they own PgVend2), so they can be granted there;
-- the old row does not lock them out, and stays revoked naming PgVendCo
set local role service_role;
create temp table pg_vnd2 as
select public.trz_issue_portal_grant('vendor',
         (select id from public.vendor_relationships where vendor_account_id = makerkit.get_account_id_by_slug('pgvend2')),
         tests.get_supabase_uid('pg_vend')) as id;
set local role postgres;
select is((select array_agg(status || ':' || (guest_account_id = makerkit.get_account_id_by_slug('pgvend2'))::text order by status)
             from public.trz_portal_grants where user_id = tests.get_supabase_uid('pg_vend') and kind = 'vendor'),
  array['active:true', 'revoked:false'],
  'VND-02: the person is granted again on the relationship for the new company (PgVend2), beside the old grant, which stays revoked naming PgVendCo');
set local role service_role;
select is(public.trz_issue_portal_grant('vendor',
            (select id from public.vendor_relationships where vendor_account_id = makerkit.get_account_id_by_slug('pgvend2')),
            tests.get_supabase_uid('pg_vend')),
  (select id from pg_vnd2), 'VND-03: and issuing it again returns that same new grant');
set local role postgres;


-- ── RM · the host removes a guest seat, or changes its role: the grant goes with it (Sai's third read) ──
-- Fixtures of their own, written after the backfill counts above. As the host's owner, signed in (RLS applies).
set local role postgres;
select tests.create_supabase_user('pg_rm_owner', 'pg_rm_owner@test.com');   -- owner of PgRmCo, a customer company
select tests.create_supabase_user('pg_rm_a',     'pg_rm_a@test.com');       -- member of PgRmCo, customer seat on the LSP (removed)
select tests.create_supabase_user('pg_rm_b',     'pg_rm_b@test.com');       -- member of PgRmCo, customer seat on the LSP (role changed)
select tests.create_supabase_user('pg_rm_c',     'pg_rm_c@test.com');       -- member of PgRmCo, customer seat on the LSP (untouched)
select tests.create_supabase_user('pg_rm_d',     'pg_rm_d@test.com');       -- member of PgRmCo, customer seat on the LSP (user deleted)
select tests.create_supabase_user('pg_rm_staff', 'pg_rm_staff@test.com');   -- LSP staff (lsp_operations_manager), seat removed
select public.create_team_account('PgRmCo'::text, tests.get_supabase_uid('pg_rm_owner'));
insert into public.accounts_memberships (user_id, account_id, account_role)
select tests.get_supabase_uid(u), makerkit.get_account_id_by_slug('pgrmco'), 'member'
  from unnest(array['pg_rm_a', 'pg_rm_b', 'pg_rm_c', 'pg_rm_d']) u
on conflict (user_id, account_id) do nothing;
insert into public.accounts_memberships (user_id, account_id, account_role)
select tests.get_supabase_uid(u), makerkit.get_account_id_by_slug('pglsp'), 'customer'
  from unnest(array['pg_rm_a', 'pg_rm_b', 'pg_rm_c', 'pg_rm_d']) u
on conflict (user_id, account_id) do nothing;
insert into public.accounts_memberships (user_id, account_id, account_role)
values (tests.get_supabase_uid('pg_rm_staff'), makerkit.get_account_id_by_slug('pglsp'), 'lsp_operations_manager')
on conflict (user_id, account_id) do nothing;
insert into public.customer_relationships (id, lsp_account_id, customer_account_id, customer_name, customer_code) values
  ('b3190000-0000-4000-8000-0000000000c9', makerkit.get_account_id_by_slug('pglsp'), makerkit.get_account_id_by_slug('pgrmco'), 'PgRmCo', 'PG-RM')
on conflict (lsp_account_id, customer_account_id) do update set id = excluded.id;
set local role service_role;
select public.trz_issue_portal_grant('customer', 'b3190000-0000-4000-8000-0000000000c9', tests.get_supabase_uid(u))
  from unnest(array['pg_rm_a', 'pg_rm_b', 'pg_rm_c', 'pg_rm_d']) u;
set local role postgres;
create temp table pg_rm as
select makerkit.get_account_id_by_slug('pglsp') as lsp, tests.get_supabase_uid('pg_rm_a') as a,
       tests.get_supabase_uid('pg_rm_b') as b, tests.get_supabase_uid('pg_rm_staff') as staff, tests.get_supabase_uid('pg_rm_d') as d,
       tests.get_supabase_uid('pg_lsp_owner') as owner;
grant select on pg_rm to authenticated;

select makerkit.authenticate_as('pg_lsp_owner');
select lives_ok($$ delete from public.accounts_memberships where user_id = (select a from pg_rm) and account_id = (select lsp from pg_rm) $$,
  'RM-01: the LSP''s owner, signed in, removes pg_rm_a''s customer seat');
select lives_ok($$ select public.update_account_member_role((select lsp from pg_rm), (select b from pg_rm), 'lsp_operations_manager') $$,
  'RM-02: and changes pg_rm_b''s seat from customer to an LSP staff role');
select lives_ok($$ delete from public.accounts_memberships where user_id = (select staff from pg_rm) and account_id = (select lsp from pg_rm) $$,
  'RM-03: and removes a staff seat (lsp_operations_manager) as well');

select makerkit.authenticate_as('pg_rm_a');
select ok(not public.has_portal_grant((select lsp from pg_rm), 'customer'),
  'RM-04: with the seat removed, pg_rm_a no longer holds the LSP''s customer portal');
select makerkit.authenticate_as('pg_rm_b');
select ok(not public.has_portal_grant((select lsp from pg_rm), 'customer'),
  'RM-05: with the seat changed away from customer, nor does pg_rm_b');
select makerkit.authenticate_as('pg_rm_c');
select ok(public.has_portal_grant((select lsp from pg_rm), 'customer'),
  'RM-06: control: pg_rm_c, of the same company and the same kind, whose seat nobody touched, still holds it');

set local role postgres;
select is((select array_agg(u || ':' || g.status || ':' || coalesce((g.revoked_by = tests.get_supabase_uid('pg_lsp_owner'))::text, '-') order by u)
             from unnest(array['pg_rm_a', 'pg_rm_b', 'pg_rm_c']) u
             join public.trz_portal_grants g on g.user_id = tests.get_supabase_uid(u) and g.kind = 'customer'),
  array['pg_rm_a:revoked:true', 'pg_rm_b:revoked:true', 'pg_rm_c:active:-'],
  'RM-07: the two grants are revoked, by the owner who removed or changed the seat, and the control grant stays active');
select is((select count(*)::int from public.trz_portal_grants g
            where g.account_id = makerkit.get_account_id_by_slug('pglsp') and g.status = 'active'
              and g.user_id = tests.get_supabase_uid('pg_rm_d')),
  1, 'RM-08: control: removing a staff seat on the same host revoked no guest''s grant (pg_rm_d''s is still active)');
select lives_ok($$ delete from auth.users where id = (select d from pg_rm) $$,
  'RM-09: deleting a user who holds a guest seat and a grant succeeds (the seat goes by cascade, and so does the grant)');
select is((select count(*)::int from public.trz_portal_grants where customer_relationship_id = 'b3190000-0000-4000-8000-0000000000c9'),
  3, 'RM-10: (and pg_rm_d''s grant went with the user)');

-- ── VR · the shipper's own staff are not guests (Sai's third read) ─────────────────────────────
set local role postgres;
select tests.create_supabase_user('pg_spm', 'pg_spm@test.com');    -- shipper_procurement_manager on the shipper (vendors.manage)
insert into public.accounts_memberships (user_id, account_id, account_role)
values (tests.get_supabase_uid('pg_spm'), makerkit.get_account_id_by_slug('pgship'), 'shipper_procurement_manager')
on conflict (user_id, account_id) do nothing;
create temp table pg_spm_ids as
select makerkit.get_account_id_by_slug('pgship') as ship, makerkit.get_account_id_by_slug('pgothervend') as othervend,
       tests.get_supabase_uid('pg_spm') as spm;
grant select on pg_spm_ids to authenticated;
select makerkit.authenticate_as('pg_spm');
select lives_ok($$ update public.vendor_relationships set vendor_status = 'inactive'
                    where shipper_account_id = (select ship from pg_spm_ids) and vendor_account_id = (select othervend from pg_spm_ids) $$,
  'VR-08: a shipper_procurement_manager on the shipper updates a vendor''s status');
-- its own personal account is one it can see, so the row reaches the policies past validate_vendor_relationship
select lives_ok($$ insert into public.vendor_relationships (shipper_account_id, vendor_account_id, vendor_name)
                    values ((select ship from pg_spm_ids), (select spm from pg_spm_ids), 'SpmVendor') $$,
  'VR-09: inserts a vendor relationship on the shipper');
select lives_ok($$ delete from public.vendor_relationships
                    where shipper_account_id = (select ship from pg_spm_ids) and vendor_account_id = (select spm from pg_spm_ids) $$,
  'VR-10: and deletes it');
set local role postgres;
select is((select array[(select vendor_status::text from public.vendor_relationships
                            where vendor_account_id = makerkit.get_account_id_by_slug('pgothervend')),
                         (select count(*)::text from public.vendor_relationships
                            where vendor_account_id = tests.get_supabase_uid('pg_spm'))]),
  array['inactive', '0'],
  'VR-11: the status change went in (not 0 rows), and the inserted row is gone again (the delete reached it)');

-- ── MRG · a vendor merging into its own LSP is not refused (Sai's third read) ──────────────────
-- pg_mv: a vendor of the shipper through a guest seat and their PERSONAL account, who then makes an LSP of their own
-- and merges into it through merge_vendor_rate_cards_to_lsp (lsp-merge-actions.ts, merge-vendor-rate-cards-action.ts).
-- (pg_pv, the other personal-account vendor, is FOL-08's.)
select tests.create_supabase_user('pg_mv', 'pg_mv@test.com');
insert into public.vendor_relationships (shipper_account_id, vendor_account_id, vendor_name)
values (makerkit.get_account_id_by_slug('pgship'), tests.get_supabase_uid('pg_mv'), 'PgMergeVendor')
on conflict (shipper_account_id, vendor_account_id) do nothing;
insert into public.accounts_memberships (user_id, account_id, account_role)
values (tests.get_supabase_uid('pg_mv'), makerkit.get_account_id_by_slug('pgship'), 'vendor')
on conflict (user_id, account_id) do nothing;
select public.create_team_account('PgMvLsp'::text, tests.get_supabase_uid('pg_mv'));
update public.accounts set account_type = 'lsp' where slug = 'pgmvlsp';
create temp table pg_mv_ids as
select tests.get_supabase_uid('pg_mv') as personal, makerkit.get_account_id_by_slug('pgmvlsp') as lsp,
       makerkit.get_account_id_by_slug('pgship') as ship;
grant select on pg_mv_ids to authenticated;
select makerkit.authenticate_as('pg_mv');
select is((public.merge_vendor_rate_cards_to_lsp((select personal from pg_mv_ids), (select lsp from pg_mv_ids)) ->> 'success'),
  'true', 'MRG-01: the vendor, signed in and seated as a guest on the shipper, merges into its own LSP');
select throws_ok($$ update public.vendor_relationships set vendor_account_id = (select personal from pg_mv_ids)
                    where shipper_account_id = (select ship from pg_mv_ids) and vendor_account_id = (select lsp from pg_mv_ids) $$,
  '42501', null, 'MRG-02: but a direct update of vendor_account_id by that guest vendor is still refused');
set local role postgres;
select is((select vendor_account_id from public.vendor_relationships
            where shipper_account_id = makerkit.get_account_id_by_slug('pgship') and vendor_name = 'PgMergeVendor'),
  makerkit.get_account_id_by_slug('pgmvlsp'), 'MRG-03: (the relationship now names the vendor''s LSP)');

-- ── SHP · on a SHIPPER host, its own shipper_* staff holding members.manage neither read nor revoke vendor grants ──
-- (Vishnu's review, 19 Nov, should-fix 1; ADR-021 D10). dom150 counts every shipper_* role as outside on every account,
-- so the containment policy and revoke's outside-party check refuse the shipper's own administrator. It fails closed:
-- only the primary owner can, until D10 is settled before Part 3. A fresh vendor company keeps this independent of the
-- re-points above.
select tests.create_supabase_user('pg_shp_sam', 'pg_shp_sam@test.com');   -- shipper_account_manager on the shipper (members.manage)
select tests.create_supabase_user('pg_shp_v',   'pg_shp_v@test.com');     -- owner of PgShpVend, seated vendor on the shipper
select public.create_team_account('PgShpVend'::text, tests.get_supabase_uid('pg_shp_v'));
insert into public.accounts_memberships (user_id, account_id, account_role) values
  (tests.get_supabase_uid('pg_shp_sam'), makerkit.get_account_id_by_slug('pgship'), 'shipper_account_manager'),
  (tests.get_supabase_uid('pg_shp_v'),   makerkit.get_account_id_by_slug('pgship'), 'vendor')
on conflict (user_id, account_id) do nothing;
insert into public.vendor_relationships (shipper_account_id, vendor_account_id, vendor_name)
values (makerkit.get_account_id_by_slug('pgship'), makerkit.get_account_id_by_slug('pgshpvend'), 'PgShpVend')
on conflict (shipper_account_id, vendor_account_id) do nothing;
select public.trz_issue_portal_grant('vendor',
         (select id from public.vendor_relationships where shipper_account_id = makerkit.get_account_id_by_slug('pgship')
             and vendor_account_id = makerkit.get_account_id_by_slug('pgshpvend')),
         tests.get_supabase_uid('pg_shp_v')) as shp_grant \gset
select makerkit.authenticate_as('pg_shp_sam');
select is((select count(*)::int from public.trz_portal_grants where id = :'shp_grant'::uuid), 0,
  'SHP-01: a shipper_account_manager on the shipper (members.manage) does not read its vendor''s grant');
select throws_ok(format($$ select public.trz_revoke_portal_grant(%L::uuid) $$, :'shp_grant'),
  '42501', 'not permitted', 'SHP-02: nor revoke it: the exception the docs and ADR-021 D10 state');
select makerkit.authenticate_as('pg_ship_owner');
select is((select count(*)::int from public.trz_portal_grants where id = :'shp_grant'::uuid), 1,
  'SHP-03: the shipper''s primary owner reads it');
select is(public.trz_revoke_portal_grant(:'shp_grant'::uuid), true, 'SHP-04: and revokes it');
set local role postgres;

-- ── MM · a NON-owner holding members.manage on an LSP reads and revokes (review nit 7) ──
-- RLS-01 and REV-06 use the owner; this is an lsp_account_manager, staff of the LSP and not its owner.
select tests.create_supabase_user('pg_lsp_acm', 'pg_lsp_acm@test.com');   -- lsp_account_manager on the LSP (members.manage)
select tests.create_supabase_user('pg_mm_c',    'pg_mm_c@test.com');      -- owner of PgMmCo, seated customer on the LSP
select public.create_team_account('PgMmCo'::text, tests.get_supabase_uid('pg_mm_c'));
insert into public.accounts_memberships (user_id, account_id, account_role) values
  (tests.get_supabase_uid('pg_lsp_acm'), makerkit.get_account_id_by_slug('pglsp'), 'lsp_account_manager'),
  (tests.get_supabase_uid('pg_mm_c'),    makerkit.get_account_id_by_slug('pglsp'), 'customer')
on conflict (user_id, account_id) do nothing;
insert into public.customer_relationships (lsp_account_id, customer_account_id, customer_name, customer_code)
values (makerkit.get_account_id_by_slug('pglsp'), makerkit.get_account_id_by_slug('pgmmco'), 'PgMmCo', 'PG-MM')
on conflict (lsp_account_id, customer_account_id) do nothing;
select public.trz_issue_portal_grant('customer',
         (select id from public.customer_relationships where lsp_account_id = makerkit.get_account_id_by_slug('pglsp')
             and customer_account_id = makerkit.get_account_id_by_slug('pgmmco')),
         tests.get_supabase_uid('pg_mm_c')) as mm_grant \gset
select makerkit.authenticate_as('pg_lsp_acm');
select is((select count(*)::int from public.trz_portal_grants where id = :'mm_grant'::uuid), 1,
  'MM-01: an lsp_account_manager (members.manage, not the owner) reads a customer grant on the LSP');
select is(public.trz_revoke_portal_grant(:'mm_grant'::uuid), true, 'MM-02: and revokes it');
set local role postgres;

-- ── CALL · issue and the backfill check the caller in their own body (review should-fix 2) ──
-- EXECUTE is granted to service_role only. Grant it to authenticated here, inside this rolled-back test, to show the
-- body refuses an API session by itself and does not rest on EXECUTE alone.
select (select id from public.customer_relationships where customer_code = 'PG-MM') as mm_rel,
       tests.get_supabase_uid('pg_mm_c') as mm_user \gset
grant execute on function public.trz_issue_portal_grant(text, uuid, uuid, uuid) to authenticated;
grant execute on function public.trz_backfill_portal_grants() to authenticated;
select makerkit.authenticate_as('pg_lsp_owner');
select throws_ok(format($$ select public.trz_issue_portal_grant('customer', %L::uuid, %L::uuid) $$, :'mm_rel', :'mm_user'),
  '42501', 'not permitted', 'CALL-01: trz_issue_portal_grant refuses a signed-in session even when EXECUTE is granted');
select throws_ok($$ select public.trz_backfill_portal_grants() $$,
  '42501', 'not permitted', 'CALL-02: and so does trz_backfill_portal_grants');
set local role postgres;
revoke execute on function public.trz_issue_portal_grant(text, uuid, uuid, uuid) from authenticated;
revoke execute on function public.trz_backfill_portal_grants() from authenticated;

-- ── NOACCT · a partner with no personal account is "no relationship", not a foreign-key failure (review nit 3) ──
-- PG-P1 was re-pointed at pg_noacct, whose personal account is gone (FOL-05).
select throws_ok(format($$ select public.trz_issue_portal_grant('partner', %L::uuid, %L::uuid) $$,
                        (select id from public.partner_relationships where partner_code = 'PG-P1'), tests.get_supabase_uid('pg_noacct')),
  'P0002', null, 'NOACCT-01: issuing a partner grant for a person with no personal account says portal_grant_relationship_not_found (P0002), not 23503');

select * from finish();
ROLLBACK;
