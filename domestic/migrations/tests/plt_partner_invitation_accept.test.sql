-- ============================================================================
-- dom175 · TRZ-032 · accepting a partner invitation, and how far a renewal moves an invitation's expiry · pgTAP
-- ============================================================================
-- THE CLAIMS.
--   ACC   A person with no seat on the inviting account, signed in with the invited address, accepts: they are seated as
--         `partner`, the relationship is recorded and the invitation is marked accepted. The address is matched ignoring
--         case and surrounding spaces.
--   SEAT  A person who already holds a seat on the inviting account (an inside seat, an outside seat, the primary owner),
--         or who is its primary owner without a membership row, is refused, and nothing is written: the seat keeps its
--         role, the invitation stays pending, no relationship.
--   EM    A signed-in user whose email differs from the invited address, or who has no email at all, is refused and
--         gets no seat.
--   PI    An invitation that has expired, or that has been declined, cannot be accepted.
--   EXP   A signed-in seat allowed to update an invitation can renew it to now + 7 days, including one that has run out,
--         and can change its role without touching the expiry, including on an invitation that has already run out; it
--         cannot move the expiry further out than that, nor into the past.
--   FN    accept_partner_invitation keeps its signature, SECURITY DEFINER and its pinned search_path, the signed-in
--         role can still call it, and it locks the invitation row it reads (FOR UPDATE). The lock itself needs two
--         sessions to observe, which pgTAP in one transaction cannot open, so FN-03 pins it in the function's definition.
--
-- EVIDENCE THAT THE SUITE CAN GO RED. Measured on a clean-room database, 15 Nov 2026, each run inside the suite's own
-- rolled-back transaction:
--   with the definitions that preceded dom175 restored           20 of 35 red: ACC-05, ACC-06, SEAT-01 to SEAT-09, EM-01,
--                                                                EM-03, EM-04, EXP-03, EXP-04, EXP-05, EXP-07, EXP-09, FN-03
--   the expiry rule's "unchanged" clause removed                 EXP-08, EXP-09
--   the lookup's expiry condition removed                        PI-01, PI-02, FN-03
--   the lookup's pending-status condition removed                PI-03, PI-04
--   the primary-owner refusal removed                            SEAT-08, SEAT-09
--   FOR UPDATE removed from the lookup                           FN-03
-- ACC-01 to ACC-04, EM-02, EXP-01, EXP-02, EXP-06, FN-01 and FN-02 pin that ordinary use keeps working and pass in every
-- run.
-- ============================================================================
BEGIN;
create extension if not exists "basejump-supabase_test_helpers";

select plan(35);

select tests.create_supabase_user('pa_owner',  'pa_owner@test.com');    -- primary owner of the LSP account
select tests.create_supabase_user('pa_staff',  'pa_staff@test.com');    -- lsp_account_manager: an inside seat
select tests.create_supabase_user('pa_cust',   'pa_cust@test.com');     -- customer: an outside seat
select tests.create_supabase_user('pa_new',    'pa_new@test.com');      -- no seat: the normal acceptance
select tests.create_supabase_user('pa_case',   'pa_case@test.com');     -- invited as PA_Case@Test.COM
select tests.create_supabase_user('pa_other',  'pa_other@test.com');    -- holds somebody else's token
select tests.create_supabase_user('pa_nomail', 'pa_nomail@test.com');   -- email removed below (a phone sign-in)
select tests.create_supabase_user('pa_late',   'pa_late@test.com');     -- invitation already expired
select tests.create_supabase_user('pa_decl',   'pa_decl@test.com');     -- invitation declined
select tests.create_supabase_user('pa_bare',   'pa_bare@test.com');     -- primary owner of PaBare, with no membership row
set local role postgres;

update auth.users set email = null where id = tests.get_supabase_uid('pa_nomail');

select public.create_team_account('PaLsp'::text, tests.get_supabase_uid('pa_owner'));
update public.accounts set account_type = 'lsp' where slug = 'palsp';

insert into public.accounts_memberships (user_id, account_id, account_role) values
  (tests.get_supabase_uid('pa_staff'), makerkit.get_account_id_by_slug('palsp'), 'lsp_account_manager'),
  (tests.get_supabase_uid('pa_cust'),  makerkit.get_account_id_by_slug('palsp'), 'customer')
on conflict (user_id, account_id) do nothing;

-- An account whose primary owner holds no membership row, written directly as the table owner (no session, so no
-- membership trigger seats anybody).
insert into public.accounts (name, slug, is_personal_account, primary_owner_user_id, account_type)
values ('PaBare', 'pabare', false, tests.get_supabase_uid('pa_bare'), 'lsp');

-- One pending partner invitation per person, each with its own token and code.
insert into public.partner_invitations
  (primary_lsp_account_id, partner_email, partner_name, partner_code, invitation_token, created_by, status, expires_at)
values
  (makerkit.get_account_id_by_slug('palsp'), 'pa_new@test.com',      'New',     'PA-NEW',   'a1750000-0000-4000-8000-000000000001', tests.get_supabase_uid('pa_owner'), 'pending', now() + interval '3 days'),
  (makerkit.get_account_id_by_slug('palsp'), 'pa_staff@test.com',    'Staff',   'PA-STAFF', 'a1750000-0000-4000-8000-000000000002', tests.get_supabase_uid('pa_owner'), 'pending', now() + interval '3 days'),
  (makerkit.get_account_id_by_slug('palsp'), 'pa_cust@test.com',     'Cust',    'PA-CUST',  'a1750000-0000-4000-8000-000000000003', tests.get_supabase_uid('pa_owner'), 'pending', now() + interval '3 days'),
  (makerkit.get_account_id_by_slug('palsp'), 'pa_owner@test.com',    'Owner',   'PA-OWNER', 'a1750000-0000-4000-8000-000000000004', tests.get_supabase_uid('pa_owner'), 'pending', now() + interval '3 days'),
  (makerkit.get_account_id_by_slug('palsp'), ' PA_Case@Test.COM ',   'Case',    'PA-CASE',  'a1750000-0000-4000-8000-000000000005', tests.get_supabase_uid('pa_owner'), 'pending', now() + interval '3 days'),
  (makerkit.get_account_id_by_slug('palsp'), 'pa_someone@test.com',  'Someone', 'PA-SOME',  'a1750000-0000-4000-8000-000000000006', tests.get_supabase_uid('pa_owner'), 'pending', now() + interval '3 days'),
  (makerkit.get_account_id_by_slug('palsp'), 'pa_nomail@test.com',   'NoMail',  'PA-NOMAIL','a1750000-0000-4000-8000-000000000007', tests.get_supabase_uid('pa_owner'), 'pending', now() + interval '3 days'),
  (makerkit.get_account_id_by_slug('palsp'), 'pa_late@test.com',     'Late',    'PA-LATE',  'a1750000-0000-4000-8000-000000000008', tests.get_supabase_uid('pa_owner'), 'pending', now() - interval '1 day'),
  (makerkit.get_account_id_by_slug('palsp'), 'pa_decl@test.com',     'Decl',    'PA-DECL',  'a1750000-0000-4000-8000-000000000009', tests.get_supabase_uid('pa_owner'), 'declined', now() + interval '3 days'),
  (makerkit.get_account_id_by_slug('pabare'), 'pa_bare@test.com',    'Bare',    'PA-BARE',  'a1750000-0000-4000-8000-00000000000a', tests.get_supabase_uid('pa_bare'),  'pending', now() + interval '3 days');

-- ── ACC · the normal acceptance still seats the partner ──────────────────────────────────────────
select makerkit.authenticate_as('pa_new');
select lives_ok($$ select public.accept_partner_invitation('a1750000-0000-4000-8000-000000000001'::uuid) $$,
  'ACC-01: a person with no seat on the account, signed in with the invited address, accepts');
set local role postgres;
select is((select account_role::text from public.accounts_memberships
            where account_id = makerkit.get_account_id_by_slug('palsp') and user_id = tests.get_supabase_uid('pa_new')),
  'partner', 'ACC-02: and is seated as partner');
select is((select status from public.partner_relationships
            where primary_lsp_account_id = makerkit.get_account_id_by_slug('palsp')
              and partner_user_id = tests.get_supabase_uid('pa_new')),
  'active', 'ACC-03: and the partner relationship is recorded, active');
select is((select status from public.partner_invitations where partner_code = 'PA-NEW'), 'accepted',
  'ACC-04: and the invitation is marked accepted');

select makerkit.authenticate_as('pa_case');
select lives_ok($$ select public.accept_partner_invitation('a1750000-0000-4000-8000-000000000005'::uuid) $$,
  'ACC-05: an invited address that differs only in case and surrounding spaces is accepted');
set local role postgres;
select is((select account_role::text from public.accounts_memberships
            where account_id = makerkit.get_account_id_by_slug('palsp') and user_id = tests.get_supabase_uid('pa_case')),
  'partner', 'ACC-06: and that person is seated as partner');

-- ── SEAT · an existing seat is never re-roled by an acceptance ───────────────────────────────────
select makerkit.authenticate_as('pa_staff');
select throws_ok($$ select public.accept_partner_invitation('a1750000-0000-4000-8000-000000000002'::uuid) $$,
  '23505', 'You already hold a seat on this account, so a partner invitation cannot be accepted onto it. Your seat has not been changed. Ask the account to remove that seat first if you are meant to join as a partner.',
  'SEAT-01: an inside seat (lsp_account_manager) cannot accept a partner invitation onto the same account');
set local role postgres;
select is((select account_role::text from public.accounts_memberships
            where account_id = makerkit.get_account_id_by_slug('palsp') and user_id = tests.get_supabase_uid('pa_staff')),
  'lsp_account_manager', 'SEAT-02: and that seat keeps its role');
select is((select status from public.partner_invitations where partner_code = 'PA-STAFF')
            || '/' || (select count(*)::text from public.partner_relationships
                        where primary_lsp_account_id = makerkit.get_account_id_by_slug('palsp')
                          and partner_user_id = tests.get_supabase_uid('pa_staff')),
  'pending/0', 'SEAT-03: and nothing is written: the invitation stays pending and there is no relationship');

select makerkit.authenticate_as('pa_cust');
select throws_ok($$ select public.accept_partner_invitation('a1750000-0000-4000-8000-000000000003'::uuid) $$,
  '23505', null,
  'SEAT-04: an outside seat (customer) is refused too: such a seat is removed and invited again, never re-roled (dom141)');
set local role postgres;
select is((select account_role::text from public.accounts_memberships
            where account_id = makerkit.get_account_id_by_slug('palsp') and user_id = tests.get_supabase_uid('pa_cust')),
  'customer', 'SEAT-05: and keeps the customer role');

select makerkit.authenticate_as('pa_owner');
select throws_ok($$ select public.accept_partner_invitation('a1750000-0000-4000-8000-000000000004'::uuid) $$,
  '23505', null,
  'SEAT-06: the primary owner is refused as well');
set local role postgres;
select is((select account_role::text from public.accounts_memberships
            where account_id = makerkit.get_account_id_by_slug('palsp') and user_id = tests.get_supabase_uid('pa_owner')),
  'owner', 'SEAT-07: and is still the owner');

select makerkit.authenticate_as('pa_bare');
select throws_ok($$ select public.accept_partner_invitation('a1750000-0000-4000-8000-00000000000a'::uuid) $$,
  '23505', null,
  'SEAT-08: the primary owner of an account is refused even with no membership row on it');
set local role postgres;
select is((select count(*)::int from public.accounts_memberships
            where account_id = makerkit.get_account_id_by_slug('pabare') and user_id = tests.get_supabase_uid('pa_bare'))
          + (select count(*)::int from public.partner_relationships
              where primary_lsp_account_id = makerkit.get_account_id_by_slug('pabare')),
  0, 'SEAT-09: and no seat or relationship is written');

-- ── EM · the address must match, and must be there ───────────────────────────────────────────────
select makerkit.authenticate_as('pa_other');
select throws_ok($$ select public.accept_partner_invitation('a1750000-0000-4000-8000-000000000006'::uuid) $$,
  '42501', 'This invitation was sent to a different email address',
  'EM-01: a signed-in user holding a token sent to a different address is refused');
set local role postgres;
select is((select count(*)::int from public.accounts_memberships
            where account_id = makerkit.get_account_id_by_slug('palsp') and user_id = tests.get_supabase_uid('pa_other')),
  0, 'EM-02: and gets no seat');

select makerkit.authenticate_as('pa_nomail');
select throws_ok($$ select public.accept_partner_invitation('a1750000-0000-4000-8000-000000000007'::uuid) $$,
  '42501', 'This invitation was sent to a different email address',
  'EM-03: a signed-in user with no email address is refused, whatever the invitation says');
set local role postgres;
select is((select count(*)::int from public.accounts_memberships
            where account_id = makerkit.get_account_id_by_slug('palsp') and user_id = tests.get_supabase_uid('pa_nomail')),
  0, 'EM-04: and gets no seat');

-- ── PI · only a pending, unexpired invitation is accepted ─────────────────────────────────────────
select makerkit.authenticate_as('pa_late');
select throws_ok($$ select public.accept_partner_invitation('a1750000-0000-4000-8000-000000000008'::uuid) $$,
  'P0001', 'Invalid or expired invitation',
  'PI-01: an invitation whose expiry has passed cannot be accepted');
set local role postgres;
select is((select count(*)::int from public.accounts_memberships
            where account_id = makerkit.get_account_id_by_slug('palsp') and user_id = tests.get_supabase_uid('pa_late')),
  0, 'PI-02: and gives no seat');

select makerkit.authenticate_as('pa_decl');
select throws_ok($$ select public.accept_partner_invitation('a1750000-0000-4000-8000-000000000009'::uuid) $$,
  'P0001', 'Invalid or expired invitation',
  'PI-03: a declined invitation cannot be accepted');
set local role postgres;
select is((select count(*)::int from public.accounts_memberships
            where account_id = makerkit.get_account_id_by_slug('palsp') and user_id = tests.get_supabase_uid('pa_decl'))
          || '/' || (select status from public.partner_invitations where partner_code = 'PA-DECL'),
  '0/declined', 'PI-04: and gives no seat, and the invitation stays declined');

-- ── EXP · a renewal moves the expiry at most one lifetime ahead ───────────────────────────────────
-- Three team invitations the primary owner may update (invites.manage, and owner out-ranks lsp_driver): one current, and
-- two that ran out, one to renew and one whose role is changed without renewing it.
insert into public.invitations (email, account_id, invited_by, role, invite_token, expires_at) values
  ('pa_inv_live@test.com', makerkit.get_account_id_by_slug('palsp'), tests.get_supabase_uid('pa_owner'), 'lsp_driver', 'pa-token-live', now() + interval '2 days'),
  ('pa_inv_old@test.com',  makerkit.get_account_id_by_slug('palsp'), tests.get_supabase_uid('pa_owner'), 'lsp_driver', 'pa-token-old',  now() - interval '1 day'),
  ('pa_inv_exp@test.com',  makerkit.get_account_id_by_slug('palsp'), tests.get_supabase_uid('pa_owner'), 'lsp_driver', 'pa-token-exp',  now() - interval '2 days');

select makerkit.authenticate_as('pa_owner');
select lives_ok($$ update public.invitations set expires_at = now() + interval '7 days' where email = 'pa_inv_live@test.com' $$,
  'EXP-01: renewing to now + 7 days, what the Renew action writes, is admitted');
select lives_ok($$ update public.invitations set expires_at = now() + interval '7 days' where email = 'pa_inv_old@test.com' $$,
  'EXP-02: and so is renewing an invitation that has already run out, which is what Renew is for');
select throws_ok($$ update public.invitations set expires_at = now() + interval '30 days' where email = 'pa_inv_live@test.com' $$,
  '42501', null,
  'EXP-03: moving the expiry 30 days out is refused');
select throws_ok($$ update public.invitations set expires_at = now() + interval '8 days' where email = 'pa_inv_live@test.com' $$,
  '42501', null,
  'EXP-04: and so is 8 days, one day past the lifetime');
select throws_ok($$ update public.invitations set expires_at = now() - interval '1 hour' where email = 'pa_inv_live@test.com' $$,
  '42501', null,
  'EXP-05: and so is moving it into the past');
select lives_ok($$ update public.invitations set role = 'member' where email = 'pa_inv_live@test.com' $$,
  'EXP-06: a role change that leaves the expiry alone is not affected');
set local role postgres;
select is((select role::text || '/' || (expires_at > now() + interval '6 days' and expires_at <= now() + interval '7 days')::text
             from public.invitations where email = 'pa_inv_live@test.com'),
  'member/true', 'EXP-07: the renewal and the role change landed, and the refused writes did not');

select makerkit.authenticate_as('pa_owner');
select lives_ok($$ update public.invitations set role = 'member' where email = 'pa_inv_exp@test.com' $$,
  'EXP-08: a role change on an invitation that has already run out, with its expiry left as it is, is admitted');
set local role postgres;
select is((select role::text || '/' || (expires_at < now() - interval '1 day')::text
             from public.invitations where email = 'pa_inv_exp@test.com'),
  'member/true', 'EXP-09: the role changed and the expiry stayed where it was');

-- ── FN · the function's shape ───────────────────────────────────────────────────────────────────
select is((select p.prosecdef and p.proconfig @> array['search_path=""']
                  and pg_get_function_result(p.oid) = 'jsonb'
             from pg_proc p where p.oid = 'public.accept_partner_invitation(uuid)'::regprocedure),
  true, 'FN-01: accept_partner_invitation(uuid) returns jsonb, is SECURITY DEFINER and pins search_path');
select is(has_function_privilege('authenticated', 'public.accept_partner_invitation(uuid)', 'EXECUTE'), true,
  'FN-02: and the signed-in role can still call it, as the accept route does');
select is((select p.prosrc ~* 'expires_at\s*>\s*now\(\)\s*for\s+update'
             from pg_proc p where p.oid = 'public.accept_partner_invitation(uuid)'::regprocedure),
  true, 'FN-03: and it locks the pending invitation row it reads (FOR UPDATE), so a concurrent decline is not overwritten');

select * from finish();
ROLLBACK;
