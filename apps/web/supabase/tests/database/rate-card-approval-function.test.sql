BEGIN;
create extension "basejump-supabase_test_helpers" version '0.0.6';

select plan(153);

-- ============================================================
-- TS-014c: public.process_rate_card_approval and its grants.
--
-- 20250901115235_fix_rate_card_approval_column_conflicts.sql
-- left the function SECURITY DEFINER and executable by anon and
-- authenticated. Called with no JWT email (the server action
-- processRateCardApprovalAction calls it through the admin
-- client) it matched the token and a pending status only: no
-- expiry check and no sequence check, which only the signed-in
-- page applied.
--
-- 20261127130000_harden_rate_card_approval_function.sql
--   * revokes EXECUTE from PUBLIC, anon and authenticated, keeps
--     service_role (every caller in the app is the admin client);
--   * refuses a token past token_expires_at (NULL counts as past);
--   * pins search_path to the empty string (RC-04);
--   * refuses a decision while an earlier approval_sequence is not
--     approved;
--   * refuses a caller that carries a JWT email which is not the
--     named approver, and an anon or authenticated caller with no
--     email at all. This is a defensive check in the body, not a
--     guarantee as deployed: EXECUTE is service_role only and the
--     admin client carries no email, so identity is enforced in the
--     app. RC-33 to RC-42 grant EXECUTE back inside the transaction
--     to exercise the body;
--   * keeps the token-only path (service_role, no email) that the
--     emailed magic link uses, and a decided token is refused;
--   * refuses a decision on a card that is not awaiting one, ties the
--     final step to the data (no other approval still waiting), and
--     locks the card row first with a status condition on every card
--     UPDATE (PART 10 simulates the race in one transaction; the two
--     session lock-order runs are by hand, not in this file);
--   * a rejection expires the round's other pending rows (PART 14), and a trigger on rate_cards
--     does the same whatever moves a card from an awaiting state to rejected, approved, archived
--     or NULL, including the expiry job's first request (PART 15), and a one-time backfill
--     expires pending rows already sitting on cards that are not awaiting a decision (PART 16);
--   * submit_rate_card_for_approval: permission first with one
--     refusal text, rate_cards.manage for an own-account card, no
--     approved or archived card; update_rate_card_approvers and
--     submit keep decided approvals and replace only pending ones
--     (PARTS 11 and 12); the reissue function (PART 13), whose EXECUTE is service_role only until
--     a caller exists that delivers the new token (RC-128; PART 13 grants it back inside the
--     transaction to exercise the body).
--
-- This has to be a database test: the guarantee is the grant and
-- the function body, and a mocked client returns whatever it is
-- told to.
--
-- Fixture notes
--   * Every case has its OWN rate card and approval rows, so on the
--     old function one successful call cannot make a later
--     assertion fail for the wrong reason.
--   * Tokens are fixed dummy UUIDs of the form a0000000-...-00NN.
--   * The app calls the function as service_role with no email, so
--     "the magic link" and "the signed-in approver's screen" are
--     both service_role calls here. Body-level identity checks are
--     exercised by calling as service_role with an email claim, and
--     for anon and authenticated by granting EXECUTE back INSIDE
--     the transaction (it rolls back), so it is the function body
--     and not a missing grant that refuses them.
--   * anon is given USAGE on schema public inside the transaction (a Supabase project has it; the
--     harness does not), so the refusal asserted for anon is the function's grant, by message.
--   * The whole file is one transaction and rolls back.
-- ============================================================

-- ============================================================
-- PART 1: STRUCTURAL
-- ============================================================

select is(
  (select count(*)::int
     from pg_proc p
     join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'process_rate_card_approval'
      and (has_function_privilege('anon', p.oid, 'execute')
        or has_function_privilege('authenticated', p.oid, 'execute'))),
  0,
  'RC-01: no overload of process_rate_card_approval is executable by anon or authenticated'
);

select is(
  (select count(*)::int
     from pg_proc p
     join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'process_rate_card_approval'
      and (p.proacl is null
        or exists (select 1 from aclexplode(p.proacl) a where a.grantee = 0))),
  0,
  'RC-02: no overload of process_rate_card_approval is granted to PUBLIC, and none has the default (NULL) ACL, which would mean PUBLIC'
);

select ok(
  has_function_privilege('service_role', 'public.process_rate_card_approval(uuid, text, text)', 'execute'),
  'RC-03: service_role (the admin client the server action uses) can still execute it'
);

select ok(
  (select p.prosecdef and 'search_path=""' = any (p.proconfig)
     from pg_proc p
    where p.oid = 'public.process_rate_card_approval(uuid, text, text)'::regprocedure),
  'RC-04: it is still SECURITY DEFINER and pins search_path to the empty string'
);

select ok(
  not has_function_privilege('anon', 'public.submit_rate_card_for_approval(uuid, jsonb)', 'execute'),
  'RC-05: submit_rate_card_for_approval is not executable by anon'
);

select ok(
  has_function_privilege('authenticated', 'public.submit_rate_card_for_approval(uuid, jsonb)', 'execute')
  and has_function_privilege('service_role', 'public.submit_rate_card_for_approval(uuid, jsonb)', 'execute'),
  'RC-06: submit_rate_card_for_approval stays executable by authenticated and service_role (a signed-in user submits)'
);

-- ============================================================
-- FIXTURES
-- ============================================================

select tests.create_supabase_user('rc_owner', 'rc_owner@test.com');
select tests.create_supabase_user('rc_approver', 'rc_approver@test.com');
select tests.create_supabase_user('rc_second', 'rc_second@test.com');
select tests.create_supabase_user('rc_stranger', 'rc_stranger@test.com');

select public.create_team_account('RcApprovalFn'::text, tests.get_supabase_uid('rc_owner'));

select set_config('test.account_id', makerkit.get_account_id_by_slug('rcapprovalfn')::text, true);

-- one rate card per case
create function pg_temp.mk_card(p_name text) returns uuid
language sql as $$
  insert into public.rate_cards (account_id, rate_card_id, rate_card_name, approval_status, created_by)
  values (current_setting('test.account_id')::uuid, p_name, p_name, 'submitted',
          tests.get_supabase_uid('rc_owner'))
  returning id
$$;

-- one approval row; token n is a0000000-0000-0000-0000-0000000000nn
create function pg_temp.mk_appr(
  p_card uuid, p_email text, p_seq int, p_final boolean, p_tok int,
  p_expires timestamptz default now() + interval '7 days'
) returns void
language sql as $$
  insert into public.rate_card_approvals
    (rate_card_id, account_id, approver_email, approver_name, approval_sequence,
     is_final_approver, approval_status, approval_token, token_expires_at)
  values (p_card, current_setting('test.account_id')::uuid, p_email, 'Approver', p_seq,
          p_final, 'pending', ('a0000000-0000-0000-0000-0000000000' || lpad(p_tok::text, 2, '0'))::uuid,
          p_expires)
$$;

create function pg_temp.tok(p_tok int) returns uuid
language sql as $$ select ('a0000000-0000-0000-0000-0000000000' || lpad(p_tok::text, 2, '0'))::uuid $$;

create function pg_temp.appr_status(p_tok int) returns text
language sql as $$ select approval_status::text from public.rate_card_approvals where approval_token = pg_temp.tok(p_tok) $$;

create function pg_temp.card_status(p_name text) returns text
language sql as $$ select approval_status::text from public.rate_cards
                    where rate_card_id = p_name and account_id = current_setting('test.account_id')::uuid $$;

-- 01 direct grants (anon, authenticated attempts)
select pg_temp.mk_appr(pg_temp.mk_card('RC-DIRECT'), 'rc_approver@test.com', 1, true, 1);
-- 02 magic link, valid
select pg_temp.mk_appr(pg_temp.mk_card('RC-MAGIC'), 'rc_approver@test.com', 1, true, 2);
-- 03 magic link, reject with a comment
select pg_temp.mk_appr(pg_temp.mk_card('RC-REJECT'), 'rc_approver@test.com', 1, true, 3);
-- 04 expired by an hour
select pg_temp.mk_appr(pg_temp.mk_card('RC-EXPIRED'), 'rc_approver@test.com', 1, true, 4, now() - interval '1 hour');
-- 05 expiry NULL
select pg_temp.mk_appr(pg_temp.mk_card('RC-NOEXP'), 'rc_approver@test.com', 1, true, 5, null);
-- 06 two in sequence: tokens 6 (first), 7 (second, final)
select pg_temp.mk_appr(pg_temp.mk_card('RC-SEQ'), 'rc_approver@test.com', 1, false, 6);
select pg_temp.mk_appr((select id from public.rate_cards where rate_card_id = 'RC-SEQ'), 'rc_second@test.com', 2, true, 7);
-- 07 two in sequence, the first rejects: tokens 8 (first), 9 (second, final)
select pg_temp.mk_appr(pg_temp.mk_card('RC-SEQREJ'), 'rc_approver@test.com', 1, false, 8);
select pg_temp.mk_appr((select id from public.rate_cards where rate_card_id = 'RC-SEQREJ'), 'rc_second@test.com', 2, true, 9);
-- 08 two at the SAME sequence: tokens 10 and 11 (11 is final)
select pg_temp.mk_appr(pg_temp.mk_card('RC-PARALLEL'), 'rc_approver@test.com', 1, false, 10);
select pg_temp.mk_appr((select id from public.rate_cards where rate_card_id = 'RC-PARALLEL'), 'rc_second@test.com', 1, true, 11);
-- 09 JWT email equals the named approver
select pg_temp.mk_appr(pg_temp.mk_card('RC-JWT-OK'), 'rc_approver@test.com', 1, true, 12);
-- 10 JWT email is somebody else
select pg_temp.mk_appr(pg_temp.mk_card('RC-JWT-STRANGER'), 'rc_approver@test.com', 1, true, 13);
-- 11 anon with EXECUTE granted back
select pg_temp.mk_appr(pg_temp.mk_card('RC-ANON-BODY'), 'rc_approver@test.com', 1, true, 14);
-- 12 authenticated with no email, EXECUTE granted back
select pg_temp.mk_appr(pg_temp.mk_card('RC-AUTH-NOEMAIL'), 'rc_approver@test.com', 1, true, 15);
-- 13 authenticated with the right email, EXECUTE granted back
select pg_temp.mk_appr(pg_temp.mk_card('RC-AUTH-OK'), 'rc_approver@test.com', 1, true, 16);
-- 14 authenticated with the wrong email, EXECUTE granted back
select pg_temp.mk_appr(pg_temp.mk_card('RC-AUTH-WRONG'), 'rc_approver@test.com', 1, true, 17);

-- ============================================================
-- PART 2: anon and authenticated cannot execute it at all
-- ============================================================

-- A Supabase project lets anon use schema public; this harness does not. Without it the refusal
-- below would be "permission denied for schema public" and say nothing about the function.
grant usage on schema public to anon;

set local role anon;

select throws_ok(
  $$ select public.process_rate_card_approval('a0000000-0000-0000-0000-000000000001'::uuid, 'approve', null) $$,
  '42501',
  'permission denied for function process_rate_card_approval',
  'RC-07: anon holding a valid token is refused (permission denied for function)'
);

set local role postgres;
select makerkit.authenticate_as('rc_approver');

select throws_ok(
  $$ select public.process_rate_card_approval('a0000000-0000-0000-0000-000000000001'::uuid, 'approve', null) $$,
  '42501',
  'permission denied for function process_rate_card_approval',
  'RC-08: a signed-in user, even the named approver, cannot call the function as the user (the app uses the admin client)'
);

set local role postgres;
select makerkit.authenticate_as('rc_stranger');

select throws_ok(
  $$ select public.process_rate_card_approval('a0000000-0000-0000-0000-000000000001'::uuid, 'reject', 'x') $$,
  '42501',
  'permission denied for function process_rate_card_approval',
  'RC-09: a signed-in user who is not the named approver cannot call the function at all, so cannot use someone else''s token this way (EXECUTE is service_role only; the JWT email check in the body is not reached as deployed, see RC-33 to RC-42)'
);

set local role postgres;

select is(pg_temp.appr_status(1), 'pending', 'RC-10: after the three calls refused at the EXECUTE grant the approval is still pending');
select is(pg_temp.card_status('RC-DIRECT'), 'submitted', 'RC-11: and the rate card is untouched');

-- ============================================================
-- PART 3: the magic link (service_role, token only, no email)
-- ============================================================

set local role service_role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);

select is(
  public.process_rate_card_approval('a0000000-0000-0000-0000-000000000002'::uuid, 'approve', 'looks fine') ->> 'success',
  'true',
  'RC-12: a valid unexpired token still approves with no JWT email (the magic-link approver needs no account)'
);

set local role postgres;
select is(pg_temp.card_status('RC-MAGIC'), 'approved', 'RC-13: the rate card is approved');
select is(pg_temp.appr_status(2), 'approved', 'RC-14: the approval row is approved');

set local role service_role;
select is(
  public.process_rate_card_approval('a0000000-0000-0000-0000-000000000002'::uuid, 'reject', 'changed my mind') ->> 'success',
  'false',
  'RC-15: the same token cannot decide a second time (single use)'
);

set local role postgres;
select is(pg_temp.card_status('RC-MAGIC'), 'approved', 'RC-16: the second attempt changed nothing');

set local role service_role;
select is(
  public.process_rate_card_approval('a0000000-0000-0000-0000-000000000003'::uuid, 'reject', 'price too high') ->> 'success',
  'true',
  'RC-17: a valid token still rejects'
);

set local role postgres;
select is(pg_temp.card_status('RC-REJECT'), 'rejected', 'RC-18: the rate card is rejected');
select is(
  (select count(*)::int from public.rate_card_comments c
    join public.rate_cards rc on rc.id = c.rate_card_id
   where rc.rate_card_id = 'RC-REJECT' and c.comment_type = 'rejection' and c.comment_text = 'price too high'),
  1,
  'RC-19: the rejection comment is recorded'
);

set local role service_role;
select is(
  public.process_rate_card_approval('a0000000-0000-0000-0000-000000000004'::uuid, 'approve', null) ->> 'error',
  'This approval link has expired',
  'RC-20: a token past token_expires_at is refused, and says why'
);

set local role postgres;
select is(pg_temp.appr_status(4), 'pending', 'RC-21: the expired approval row did not change');
select is(pg_temp.card_status('RC-EXPIRED'), 'submitted', 'RC-22: the rate card with the expired token did not change');

set local role service_role;
select is(
  public.process_rate_card_approval('a0000000-0000-0000-0000-000000000005'::uuid, 'approve', null) ->> 'error',
  'This approval link has expired',
  'RC-23: a token with no expiry recorded is refused'
);

-- ============================================================
-- PART 4: sequence
-- ============================================================

select is(
  public.process_rate_card_approval('a0000000-0000-0000-0000-000000000007'::uuid, 'approve', null) ->> 'error',
  'A previous approver has not approved this rate card yet',
  'RC-24: the second approver cannot decide while the first has not'
);

set local role postgres;
select is(pg_temp.card_status('RC-SEQ'), 'submitted', 'RC-25: the out-of-turn final approval did not approve the card');
select is(pg_temp.appr_status(7), 'pending', 'RC-26: the out-of-turn approval row stays pending');

set local role service_role;
select is(
  public.process_rate_card_approval('a0000000-0000-0000-0000-000000000006'::uuid, 'approve', null) ->> 'success',
  'true',
  'RC-27: the first approver approves');

set local role postgres;
select is(pg_temp.card_status('RC-SEQ'), 'under_review', 'RC-28: and the card goes to under_review, not approved');

set local role service_role;
select is(
  public.process_rate_card_approval('a0000000-0000-0000-0000-000000000007'::uuid, 'approve', null) ->> 'success',
  'true',
  'RC-29: then the second (final) approver approves in turn');

set local role postgres;
select is(pg_temp.card_status('RC-SEQ'), 'approved', 'RC-30: and the card is approved');

set local role service_role;
select public.process_rate_card_approval('a0000000-0000-0000-0000-000000000008'::uuid, 'reject', 'no');
select is(
  public.process_rate_card_approval('a0000000-0000-0000-0000-000000000009'::uuid, 'approve', null) ->> 'error',
  'Invalid approval token or approval already processed',
  'RC-31: when the first approver rejected, the round is closed: the second approver''s link is refused');

select is(
  public.process_rate_card_approval('a0000000-0000-0000-0000-000000000011'::uuid, 'approve', null) ->> 'success',
  'true',
  'RC-32: approvers at the same sequence do not wait for each other (the final-flagged one may decide first)');

-- ============================================================
-- PART 5: identity, in the function body
-- ============================================================

-- service_role call whose JWT carries an email
select set_config('request.jwt.claims', '{"role":"service_role","email":"rc_stranger@test.com"}', true);
select is(
  public.process_rate_card_approval('a0000000-0000-0000-0000-000000000013'::uuid, 'approve', null) ->> 'error',
  'Invalid approval token or approval already processed',
  'RC-33: a JWT email that is not the named approver is refused');

set local role postgres;
select is(pg_temp.appr_status(13), 'pending', 'RC-34: and the approval row did not change');

set local role service_role;
select set_config('request.jwt.claims', '{"role":"service_role","email":"rc_approver@test.com"}', true);
select is(
  public.process_rate_card_approval('a0000000-0000-0000-0000-000000000012'::uuid, 'approve', null) ->> 'success',
  'true',
  'RC-35: a JWT email equal to the named approver is admitted');

-- give EXECUTE back inside the transaction so the function body is what decides
set local role postgres;
grant execute on function public.process_rate_card_approval(uuid, text, text) to anon, authenticated;
select set_config('request.jwt.claims', '', true);

set local role anon;
select is(
  public.process_rate_card_approval('a0000000-0000-0000-0000-000000000014'::uuid, 'approve', null) ->> 'error',
  'Invalid approval token or approval already processed',
  'RC-36: anon, with EXECUTE granted back, is refused by the function body');

set local role postgres;
select is(pg_temp.appr_status(14), 'pending', 'RC-37: and the approval row did not change');

select set_config('request.jwt.claims', '{"role":"authenticated","sub":"00000000-0000-0000-0000-00000000cafe"}', true);
set local role authenticated;
select is(
  public.process_rate_card_approval('a0000000-0000-0000-0000-000000000015'::uuid, 'approve', null) ->> 'error',
  'Invalid approval token or approval already processed',
  'RC-38: an authenticated caller with no email claim is refused by the body, not treated as a server call');

set local role postgres;
select is(pg_temp.appr_status(15), 'pending', 'RC-39: and the approval row did not change');

select set_config('request.jwt.claims', '{"role":"authenticated","email":"rc_stranger@test.com"}', true);
set local role authenticated;
select is(
  public.process_rate_card_approval('a0000000-0000-0000-0000-000000000017'::uuid, 'approve', null) ->> 'error',
  'Invalid approval token or approval already processed',
  'RC-40: an authenticated caller with another approver''s token is refused by the body');

set local role postgres;
select is(pg_temp.appr_status(17), 'pending', 'RC-41: and the approval row did not change');

select set_config('request.jwt.claims', '{"role":"authenticated","email":"rc_approver@test.com"}', true);
set local role authenticated;
select is(
  public.process_rate_card_approval('a0000000-0000-0000-0000-000000000016'::uuid, 'approve', null) ->> 'success',
  'true',
  'RC-42: an authenticated caller who is the named approver is admitted by the body (the check is identity, not blanket denial)');

set local role postgres;
select is(pg_temp.card_status('RC-AUTH-OK'), 'approved', 'RC-43: and the card is approved');

-- ============================================================
-- PART 6: the function is the only door for a decision
-- ============================================================

-- An approval that is neither pending nor in the table is a plain refusal, not an error.
set local role service_role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
select is(
  public.process_rate_card_approval('a0000000-0000-0000-0000-0000000000ff'::uuid, 'approve', null) ->> 'error',
  'Invalid approval token or approval already processed',
  'RC-44: an unknown token is refused');

set local role postgres;
select is(
  (select count(*)::int from public.rate_card_approvals where approval_status = 'approved'
     and rate_card_id in (select id from public.rate_cards where rate_card_id in
       ('RC-DIRECT','RC-EXPIRED','RC-NOEXP','RC-JWT-STRANGER','RC-ANON-BODY','RC-AUTH-NOEMAIL','RC-AUTH-WRONG'))),
  0,
  'RC-45: across every refused case no approval row was decided');

select is(
  (select count(*)::int from public.rate_cards
    where rate_card_id in ('RC-DIRECT','RC-EXPIRED','RC-NOEXP','RC-JWT-STRANGER','RC-ANON-BODY','RC-AUTH-NOEMAIL','RC-AUTH-WRONG')
      and approval_status <> 'submitted'),
  0,
  'RC-46: and none of those rate cards left submitted');

-- ============================================================
-- PART 7: the rate card must still be awaiting a decision
-- ============================================================

create function pg_temp.set_card(p_name text, p_status text) returns void
language sql as $$ update public.rate_cards set approval_status = p_status
                    where rate_card_id = p_name and account_id = current_setting('test.account_id')::uuid $$;

-- tokens 20-23: a pending approval whose card is rejected / approved / archived / draft
select pg_temp.mk_card('RC-ST-REJECTED');
select pg_temp.set_card('RC-ST-REJECTED', 'rejected');
select pg_temp.mk_appr((select id from public.rate_cards where rate_card_id = 'RC-ST-REJECTED'), 'rc_approver@test.com', 1, true, 20);
select pg_temp.mk_card('RC-ST-APPROVED');
select pg_temp.set_card('RC-ST-APPROVED', 'approved');
select pg_temp.mk_appr((select id from public.rate_cards where rate_card_id = 'RC-ST-APPROVED'), 'rc_approver@test.com', 1, true, 21);
select pg_temp.mk_card('RC-ST-ARCHIVED');
select pg_temp.set_card('RC-ST-ARCHIVED', 'archived');
select pg_temp.mk_appr((select id from public.rate_cards where rate_card_id = 'RC-ST-ARCHIVED'), 'rc_approver@test.com', 1, true, 22);
select pg_temp.mk_card('RC-ST-DRAFT');
select pg_temp.set_card('RC-ST-DRAFT', 'draft');
select pg_temp.mk_appr((select id from public.rate_cards where rate_card_id = 'RC-ST-DRAFT'), 'rc_approver@test.com', 1, true, 23);
-- tokens 24, 25: cards that are under_review / pending_approval can be decided
select pg_temp.mk_appr(pg_temp.mk_card('RC-ST-REVIEW'), 'rc_approver@test.com', 1, true, 24);
select pg_temp.set_card('RC-ST-REVIEW', 'under_review');
select pg_temp.mk_appr(pg_temp.mk_card('RC-ST-PENDAPP'), 'rc_approver@test.com', 1, true, 25);
select pg_temp.set_card('RC-ST-PENDAPP', 'pending_approval');
-- tokens 26, 27: two peers at one sequence; 26 rejects, then 27 is stale
select pg_temp.mk_appr(pg_temp.mk_card('RC-ST-PEERS'), 'rc_approver@test.com', 1, false, 26);
select pg_temp.mk_appr((select id from public.rate_cards where rate_card_id = 'RC-ST-PEERS'), 'rc_second@test.com', 1, true, 27);

set local role service_role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);

select is(
  public.process_rate_card_approval('a0000000-0000-0000-0000-000000000020'::uuid, 'approve', null) ->> 'error',
  'This rate card is no longer awaiting approval',
  'RC-47: a pending token cannot approve a rejected rate card (for example one the expiry job rejected)');
select is(
  public.process_rate_card_approval('a0000000-0000-0000-0000-000000000021'::uuid, 'approve', null) ->> 'error',
  'This rate card is no longer awaiting approval',
  'RC-48: a pending token cannot decide an already approved rate card');
select is(
  public.process_rate_card_approval('a0000000-0000-0000-0000-000000000022'::uuid, 'approve', null) ->> 'error',
  'This rate card is no longer awaiting approval',
  'RC-49: a pending token cannot approve an archived rate card');
select is(
  public.process_rate_card_approval('a0000000-0000-0000-0000-000000000023'::uuid, 'approve', null) ->> 'error',
  'This rate card is no longer awaiting approval',
  'RC-50: a pending token cannot approve a draft rate card');

set local role postgres;
select is(
  (select string_agg(pg_temp.card_status(n), ',' order by n)
     from (values ('RC-ST-REJECTED'), ('RC-ST-APPROVED'), ('RC-ST-ARCHIVED'), ('RC-ST-DRAFT')) v(n)),
  'approved,archived,draft,rejected',
  'RC-51: none of the four refused cards changed status');
select ok(
  not (select is_active from public.rate_cards where rate_card_id = 'RC-ST-REJECTED'
         and account_id = current_setting('test.account_id')::uuid),
  'RC-52: the rejected card was not made active');

set local role service_role;
select is(
  public.process_rate_card_approval('a0000000-0000-0000-0000-000000000024'::uuid, 'approve', null) ->> 'success',
  'true',
  'RC-53: an under_review card can still be decided');
select is(
  public.process_rate_card_approval('a0000000-0000-0000-0000-000000000025'::uuid, 'approve', null) ->> 'success',
  'true',
  'RC-54: a pending_approval card can still be decided');

select public.process_rate_card_approval('a0000000-0000-0000-0000-000000000026'::uuid, 'reject', 'no');
select is(
  public.process_rate_card_approval('a0000000-0000-0000-0000-000000000027'::uuid, 'approve', null) ->> 'error',
  'Invalid approval token or approval already processed',
  'RC-55: after one peer rejects, the other peer''s link (same sequence) is refused');

-- ============================================================
-- PART 8: the final step is decided by the data, not by the stored flag
-- ============================================================

set local role postgres;
-- tokens 30, 31: gap in the sequence (1 and 5); the flag sits on the WRONG row (1)
select pg_temp.mk_appr(pg_temp.mk_card('RC-GAP'), 'rc_approver@test.com', 1, true, 30);
select pg_temp.mk_appr((select id from public.rate_cards where rate_card_id = 'RC-GAP'), 'rc_second@test.com', 5, false, 31);
-- tokens 32, 33: two peers at the top sequence, both flagged final
select pg_temp.mk_appr(pg_temp.mk_card('RC-TWOFINAL'), 'rc_approver@test.com', 1, true, 32);
select pg_temp.mk_appr((select id from public.rate_cards where rate_card_id = 'RC-TWOFINAL'), 'rc_second@test.com', 1, true, 33);
-- tokens 34, 35, 36: three steps, the flag on the middle one only
select pg_temp.mk_appr(pg_temp.mk_card('RC-MID'), 'rc_approver@test.com', 1, false, 34);
select pg_temp.mk_appr((select id from public.rate_cards where rate_card_id = 'RC-MID'), 'rc_second@test.com', 2, true, 35);
select pg_temp.mk_appr((select id from public.rate_cards where rate_card_id = 'RC-MID'), 'rc_stranger@test.com', 3, false, 36);

set local role service_role;

select is(
  public.process_rate_card_approval('a0000000-0000-0000-0000-000000000030'::uuid, 'approve', null) ->> 'is_final',
  'false',
  'RC-56: a final-flagged approver at sequence 1 is not final while sequence 5 is pending');

set local role postgres;
select is(pg_temp.card_status('RC-GAP'), 'under_review', 'RC-57: so the card is under_review, not approved');

set local role service_role;
select is(
  public.process_rate_card_approval('a0000000-0000-0000-0000-000000000031'::uuid, 'approve', null) ->> 'is_final',
  'true',
  'RC-58: the top sequence is final although its stored flag is false');

set local role postgres;
select is(pg_temp.card_status('RC-GAP'), 'approved', 'RC-59: and it approves the card');

set local role service_role;
select is(
  public.process_rate_card_approval('a0000000-0000-0000-0000-000000000032'::uuid, 'approve', null) ->> 'is_final',
  'false',
  'RC-60: with two final-flagged peers at the top, the first to approve is not final');

set local role postgres;
select is(pg_temp.card_status('RC-TWOFINAL'), 'under_review', 'RC-61: the card waits for the second peer');

set local role service_role;
select is(
  public.process_rate_card_approval('a0000000-0000-0000-0000-000000000033'::uuid, 'approve', null) ->> 'is_final',
  'true',
  'RC-62: the second peer is final, so the final step fires once');

set local role postgres;
select is(pg_temp.card_status('RC-TWOFINAL'), 'approved', 'RC-63: and the card is approved');

set local role service_role;
select public.process_rate_card_approval('a0000000-0000-0000-0000-000000000034'::uuid, 'approve', null);
select public.process_rate_card_approval('a0000000-0000-0000-0000-000000000035'::uuid, 'approve', null);

set local role postgres;
select is(pg_temp.card_status('RC-MID'), 'under_review', 'RC-64: a flag on the middle step does not finish a three step chain');

set local role service_role;
select public.process_rate_card_approval('a0000000-0000-0000-0000-000000000036'::uuid, 'approve', null);
set local role postgres;
select is(pg_temp.card_status('RC-MID'), 'approved', 'RC-65: the last step finishes it');

-- tokens 40, 41: a decided token of a NON-final step is refused on replay (the card is still live,
-- so it is the pending-status predicate, not the card status, that refuses it)
select pg_temp.mk_appr(pg_temp.mk_card('RC-REPLAY'), 'rc_approver@test.com', 1, false, 40);
select pg_temp.mk_appr((select id from public.rate_cards where rate_card_id = 'RC-REPLAY'), 'rc_second@test.com', 2, true, 41);

set local role service_role;
select public.process_rate_card_approval('a0000000-0000-0000-0000-000000000040'::uuid, 'approve', null);
select is(
  public.process_rate_card_approval('a0000000-0000-0000-0000-000000000040'::uuid, 'reject', 'again') ->> 'error',
  'Invalid approval token or approval already processed',
  'RC-77: the decided token of a non-final step cannot be used again');

set local role postgres;
select is(pg_temp.card_status('RC-REPLAY') || ',' || pg_temp.appr_status(40), 'under_review,approved',
  'RC-78: and the replay changed nothing');

-- ============================================================
-- PART 9: submit_rate_card_for_approval, a user of another tenant
-- ============================================================
-- One card per shape, all owned by the RcApprovalFn account. The stranger belongs to a different
-- team account and names themselves as the approver, which is the shape of the attack.

select public.create_team_account('RcOtherTenant'::text, tests.get_supabase_uid('rc_stranger'));
select public.create_team_account('RcVendorAcct'::text, tests.get_supabase_uid('rc_approver'));
select set_config('test.vendor_account_id', makerkit.get_account_id_by_slug('rcvendoracct')::text, true);

with ins as (
  insert into public.partner_relationships (primary_lsp_account_id, partner_user_id, partner_code, status)
  values (current_setting('test.account_id')::uuid, tests.get_supabase_uid('rc_second'), 'RCP', 'active')
  returning id)
select set_config('test.partner_rel', id::text, true) from ins;

with ins as (
  insert into public.vendor_relationships (shipper_account_id, vendor_account_id, vendor_name)
  values (current_setting('test.account_id')::uuid, current_setting('test.vendor_account_id')::uuid, 'RC Vendor')
  returning id)
select set_config('test.vendor_rel', id::text, true) from ins;

-- partner card, vendor-relationship card, LSP-assigned card, own-account card (the shape with no branch)
insert into public.rate_cards (account_id, rate_card_id, rate_card_name, approval_status, created_by, partner_relationship_id)
values (current_setting('test.account_id')::uuid, 'RC-SUB-PARTNER', 'RC-SUB-PARTNER', 'draft',
        tests.get_supabase_uid('rc_owner'), current_setting('test.partner_rel')::uuid);
insert into public.rate_cards (account_id, rate_card_id, rate_card_name, approval_status, created_by, vendor_relationship_id, vendor_account_id)
values (current_setting('test.account_id')::uuid, 'RC-SUB-VENDOR', 'RC-SUB-VENDOR', 'draft',
        tests.get_supabase_uid('rc_owner'), current_setting('test.vendor_rel')::uuid, current_setting('test.vendor_account_id')::uuid);
insert into public.rate_cards (account_id, rate_card_id, rate_card_name, approval_status, created_by, vendor_account_id)
values (current_setting('test.account_id')::uuid, 'RC-SUB-LSP', 'RC-SUB-LSP', 'draft',
        tests.get_supabase_uid('rc_owner'), current_setting('test.vendor_account_id')::uuid);
insert into public.rate_cards (account_id, rate_card_id, rate_card_name, approval_status, created_by)
values (current_setting('test.account_id')::uuid, 'RC-SUB-NONE', 'RC-SUB-NONE', 'draft',
        tests.get_supabase_uid('rc_owner'));

create function pg_temp.card_uuid(p_name text) returns text
language sql as $$ select id::text from public.rate_cards
                    where rate_card_id = p_name and account_id = current_setting('test.account_id')::uuid $$;
select set_config('test.c_partner', pg_temp.card_uuid('RC-SUB-PARTNER'), true);
select set_config('test.c_vendor', pg_temp.card_uuid('RC-SUB-VENDOR'), true);
select set_config('test.c_lsp', pg_temp.card_uuid('RC-SUB-LSP'), true);
select set_config('test.c_none', pg_temp.card_uuid('RC-SUB-NONE'), true);

select makerkit.authenticate_as('rc_stranger');

select is(
  public.submit_rate_card_for_approval(current_setting('test.c_partner')::uuid,
    '[{"email":"rc_stranger@test.com","name":"S","role":"r","sequence":1,"is_final":true}]'::jsonb) ->> 'error',
  'You do not have permission to submit this rate card',
  'RC-66: a user of another tenant cannot submit a partner rate card');
select is(
  public.submit_rate_card_for_approval(current_setting('test.c_vendor')::uuid,
    '[{"email":"rc_stranger@test.com","name":"S","role":"r","sequence":1,"is_final":true}]'::jsonb) ->> 'error',
  'You do not have permission to submit this rate card',
  'RC-67: a user of another tenant cannot submit a vendor-relationship rate card');
select is(
  public.submit_rate_card_for_approval(current_setting('test.c_lsp')::uuid,
    '[{"email":"rc_stranger@test.com","name":"S","role":"r","sequence":1,"is_final":true}]'::jsonb) ->> 'error',
  'You do not have permission to submit this rate card',
  'RC-68: a user of another tenant cannot submit an LSP-assigned rate card');
select is(
  public.submit_rate_card_for_approval(current_setting('test.c_none')::uuid,
    '[{"email":"rc_stranger@test.com","name":"S","role":"r","sequence":1,"is_final":true}]'::jsonb) ->> 'error',
  'You do not have permission to submit this rate card',
  'RC-69: a user of another tenant cannot submit a rate card that has no partner, vendor relationship or vendor account');

set local role postgres;
select is(
  (select count(*)::int from public.rate_card_approvals a join public.rate_cards rc on rc.id = a.rate_card_id
    where rc.rate_card_id like 'RC-SUB-%'),
  0,
  'RC-70: the four refused submissions left no approval row, so no token was issued');
select is(
  (select count(*)::int from public.rate_cards where rate_card_id like 'RC-SUB-%' and approval_status <> 'draft'),
  0,
  'RC-71: and none of the four cards left draft');

-- the legitimate submitter of each shape still works
select makerkit.authenticate_as('rc_second');
select is(
  public.submit_rate_card_for_approval(current_setting('test.c_partner')::uuid,
    '[{"email":"rc_owner@test.com","name":"O","role":"r","sequence":1,"is_final":true}]'::jsonb) ->> 'success',
  'true',
  'RC-72: the partner still submits their own partner rate card');

set local role postgres;
select makerkit.authenticate_as('rc_approver');
select is(
  public.submit_rate_card_for_approval(current_setting('test.c_vendor')::uuid,
    '[{"email":"rc_owner@test.com","name":"O","role":"r","sequence":1,"is_final":true}]'::jsonb) ->> 'success',
  'true',
  'RC-73: a member of the vendor account still submits a vendor-relationship rate card');
select is(
  public.submit_rate_card_for_approval(current_setting('test.c_lsp')::uuid,
    '[{"email":"rc_owner@test.com","name":"O","role":"r","sequence":1,"is_final":true}]'::jsonb) ->> 'success',
  'true',
  'RC-74: a member of the LSP account still submits an LSP-assigned rate card');

set local role postgres;
select makerkit.authenticate_as('rc_owner');
select is(
  public.submit_rate_card_for_approval(current_setting('test.c_none')::uuid,
    '[{"email":"rc_owner@test.com","name":"O","role":"r","sequence":1,"is_final":true}]'::jsonb) ->> 'success',
  'true',
  'RC-75: a member of the owning account still submits an own-account rate card');

set local role postgres;
select is(
  (select count(*)::int from public.rate_card_approvals a join public.rate_cards rc on rc.id = a.rate_card_id
    where rc.rate_card_id like 'RC-SUB-%'),
  4,
  'RC-76: each of the four legitimate submissions created its approval row');

-- ============================================================
-- PART 10: a concurrent change to the card cannot be overwritten
-- ============================================================
-- Two sessions are needed to race for real; that was run by hand (see the commit notes). Here the
-- race is simulated inside one transaction: a trigger on the approval row changes the card's status
-- the moment the function writes the approval, which is exactly what a concurrent auto-reject or
-- rejection would have done just before the function's own card UPDATE. The function must notice
-- (the UPDATE carries the awaiting-states condition and changes no row) and refuse, and its own
-- decision is rolled back.

set local role postgres;

create function public.rc_test_simulate_concurrent_change() returns trigger
language plpgsql as $$
begin
  if coalesce(current_setting('test.sim_status', true), '') <> '' then
    update public.rate_cards set approval_status = current_setting('test.sim_status')
     where id = new.rate_card_id;
  end if;
  return new;
end $$;

create trigger rc_test_simulate_concurrent_change
  after update of approval_status on public.rate_card_approvals
  for each row execute function public.rc_test_simulate_concurrent_change();

create function pg_temp.set_appr(p_tok int, p_status text) returns void
language sql as $$ update public.rate_card_approvals set approval_status = p_status
                    where approval_token = pg_temp.tok(p_tok) $$;

-- A: one approver (final) approves while the card has just been rejected
select pg_temp.mk_appr(pg_temp.mk_card('RC-SIM-A'), 'rc_approver@test.com', 1, true, 50);
-- B: a non-final approval while the card has just been rejected
select pg_temp.mk_appr(pg_temp.mk_card('RC-SIM-B'), 'rc_approver@test.com', 1, false, 51);
select pg_temp.mk_appr((select id from public.rate_cards where rate_card_id = 'RC-SIM-B'), 'rc_second@test.com', 2, true, 52);
-- C: a rejection while the card has just been approved
select pg_temp.mk_appr(pg_temp.mk_card('RC-SIM-C'), 'rc_approver@test.com', 1, true, 53);

set local role service_role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);

select set_config('test.sim_status', 'rejected', true);
select is(
  public.process_rate_card_approval('a0000000-0000-0000-0000-000000000050'::uuid, 'approve', null) ->> 'error',
  'This rate card is no longer awaiting approval',
  'RC-79: a final approval cannot overwrite a card that was rejected at the same moment');
select is(
  public.process_rate_card_approval('a0000000-0000-0000-0000-000000000051'::uuid, 'approve', null) ->> 'error',
  'This rate card is no longer awaiting approval',
  'RC-80: a non-final approval cannot overwrite a rejection with under_review');
select set_config('test.sim_status', 'approved', true);
select is(
  public.process_rate_card_approval('a0000000-0000-0000-0000-000000000053'::uuid, 'reject', 'late') ->> 'error',
  'This rate card is no longer awaiting approval',
  'RC-81: a rejection cannot overwrite a card that was approved at the same moment');
select set_config('test.sim_status', '', true);

set local role postgres;
select is(
  pg_temp.appr_status(50) || ',' || pg_temp.appr_status(51) || ',' || pg_temp.appr_status(53),
  'pending,pending,pending',
  'RC-82: each refused decision was rolled back, so the three approvals are still pending');
select is(
  pg_temp.card_status('RC-SIM-A') || ',' || pg_temp.card_status('RC-SIM-B') || ',' || pg_temp.card_status('RC-SIM-C'),
  'submitted,submitted,submitted',
  'RC-83: and the three cards are as they were');
select ok(
  not (select is_active from public.rate_cards where rate_card_id = 'RC-SIM-A' and account_id = current_setting('test.account_id')::uuid),
  'RC-84: the card that lost the race was not activated');

-- ============================================================
-- PART 11: submit_rate_card_for_approval, who may submit and in which state
-- ============================================================

select tests.create_supabase_user('rc_member', 'rc_member@test.com');
insert into public.accounts_memberships (user_id, account_id, account_role)
values (tests.get_supabase_uid('rc_member'), current_setting('test.account_id')::uuid, 'member');

select pg_temp.mk_card('RC-OWN-1');
select pg_temp.mk_card('RC-OWN-NR');
update public.rate_cards set approval_metadata = '{"needs_review": true}'::jsonb
 where rate_card_id = 'RC-OWN-NR' and account_id = current_setting('test.account_id')::uuid;
select pg_temp.mk_card('RC-OWN-ARCH');
select pg_temp.set_card('RC-OWN-ARCH', 'archived');
select pg_temp.mk_card('RC-OWN-APPR');
select pg_temp.set_card('RC-OWN-APPR', 'approved');
select pg_temp.mk_card('RC-OWN-REJ');
select pg_temp.set_card('RC-OWN-REJ', 'rejected');
select set_config('test.c_own1', pg_temp.card_uuid('RC-OWN-1'), true);
select set_config('test.c_nr', pg_temp.card_uuid('RC-OWN-NR'), true);
select set_config('test.c_arch', pg_temp.card_uuid('RC-OWN-ARCH'), true);
select set_config('test.c_appr', pg_temp.card_uuid('RC-OWN-APPR'), true);
select set_config('test.c_rej', pg_temp.card_uuid('RC-OWN-REJ'), true);

select makerkit.authenticate_as('rc_member');
select is(
  public.submit_rate_card_for_approval(current_setting('test.c_own1')::uuid,
    '[{"email":"rc_member@test.com","name":"M","role":"r","sequence":1,"is_final":true}]'::jsonb) ->> 'error',
  'You do not have permission to submit this rate card',
  'RC-85: a plain member (no rate_cards.manage) of the owning account cannot submit an own-account rate card');

set local role postgres;
select makerkit.authenticate_as('rc_owner');
select is(
  public.submit_rate_card_for_approval(current_setting('test.c_own1')::uuid,
    '[{"email":"rc_owner@test.com","name":"O","role":"r","sequence":1,"is_final":true}]'::jsonb) ->> 'success',
  'true',
  'RC-86: the owner (rate_cards.manage) submits an own-account rate card');

select is(
  public.submit_rate_card_for_approval('00000000-0000-0000-0000-00000000dead'::uuid, '[]'::jsonb) ->> 'error',
  'You do not have permission to submit this rate card',
  'RC-87: a card id that does not exist gets the same refusal as a card that is not yours');

select is(
  public.submit_rate_card_for_approval(current_setting('test.c_nr')::uuid, '[]'::jsonb) ->> 'error_code',
  'NEEDS_REVIEW',
  'RC-88: the owner is still told when a card is flagged for review');
select is(
  public.submit_rate_card_for_approval(current_setting('test.c_arch')::uuid, '[]'::jsonb) ->> 'error',
  'This rate card cannot be submitted in its current state',
  'RC-89: an archived rate card cannot be submitted');
select is(
  public.submit_rate_card_for_approval(current_setting('test.c_appr')::uuid, '[]'::jsonb) ->> 'error',
  'This rate card cannot be submitted in its current state',
  'RC-90: an approved rate card cannot be submitted');
select is(
  public.submit_rate_card_for_approval(current_setting('test.c_rej')::uuid,
    '[{"email":"rc_owner@test.com","name":"O","role":"r","sequence":1,"is_final":true}]'::jsonb) ->> 'success',
  'true',
  'RC-91: a rejected rate card can be submitted again');

set local role postgres;
select makerkit.authenticate_as('rc_stranger');
select is(
  public.submit_rate_card_for_approval(current_setting('test.c_nr')::uuid, '[]'::jsonb) ->> 'error',
  'You do not have permission to submit this rate card',
  'RC-92: another tenant, holding the id of a card flagged for review, is not told so');
select is(
  public.submit_rate_card_for_approval(current_setting('test.c_appr')::uuid, '[]'::jsonb) ->> 'error',
  'You do not have permission to submit this rate card',
  'RC-93: another tenant is not told that a card is approved');

-- ============================================================
-- PART 12: decided approvals are kept, only pending ones are replaced
-- ============================================================

set local role postgres;
-- KEEP: seq 1 approved, seq 2 and 3 pending; card under_review
select pg_temp.mk_appr(pg_temp.mk_card('RC-KEEP'), 'rc_approver@test.com', 1, false, 60);
select pg_temp.set_appr(60, 'approved');
select pg_temp.mk_appr((select id from public.rate_cards where rate_card_id = 'RC-KEEP'), 'rc_second@test.com', 2, false, 61);
select pg_temp.mk_appr((select id from public.rate_cards where rate_card_id = 'RC-KEEP'), 'rc_stranger@test.com', 3, true, 62);
select pg_temp.set_card('RC-KEEP', 'under_review');
select set_config('test.c_keep', pg_temp.card_uuid('RC-KEEP'), true);

select makerkit.authenticate_as('rc_owner');
select is(
  public.update_rate_card_approvers(current_setting('test.c_keep')::uuid,
    '[{"email":"rc_stranger@test.com","name":"N","role":"r","sequence":1,"is_final":false}]'::jsonb) ->> 'success',
  'true',
  'RC-94: the approvers of a card in review can still be replaced');

set local role postgres;
select is(
  (select count(*)::int from public.rate_card_approvals
    where rate_card_id = current_setting('test.c_keep')::uuid and approval_status = 'approved' and approval_sequence = 1),
  1,
  'RC-95: the approved row is kept, unchanged and not renumbered');
select is(
  (select count(*)::int from public.rate_card_approvals
    where approval_token in (pg_temp.tok(61), pg_temp.tok(62))),
  0,
  'RC-96: the two old pending rows are gone, so their tokens no longer exist');
select is(
  (select string_agg(approval_sequence::text || ':' || is_final_approver::text, ',')
     from public.rate_card_approvals
    where rate_card_id = current_setting('test.c_keep')::uuid and approval_status = 'pending'),
  '2:true',
  'RC-97: the new approver is numbered after the highest decided sequence, and the stored final flag is derived (the caller said false)');
select set_config('test.keep_tok', (select approval_token::text from public.rate_card_approvals
    where rate_card_id = current_setting('test.c_keep')::uuid and approval_status = 'pending'), true);

set local role service_role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
select is(
  public.process_rate_card_approval('a0000000-0000-0000-0000-000000000061'::uuid, 'approve', null) ->> 'error',
  'Invalid approval token or approval already processed',
  'RC-98: an old pending token cannot be used after the approvers were replaced');
select is(
  public.process_rate_card_approval(current_setting('test.keep_tok')::uuid, 'approve', null) ->> 'is_final',
  'true',
  'RC-99: the new approver is final, the earlier approval still counting');

set local role postgres;
select is(pg_temp.card_status('RC-KEEP'), 'approved', 'RC-100: and the card is approved');

-- peers and numbering: decided row at sequence 4; the caller sends peers at 5 and 5 and one at 9
select pg_temp.mk_appr(pg_temp.mk_card('RC-KEEP2'), 'rc_approver@test.com', 4, false, 63);
select pg_temp.set_appr(63, 'approved');
select pg_temp.set_card('RC-KEEP2', 'under_review');
select set_config('test.c_keep2', pg_temp.card_uuid('RC-KEEP2'), true);

select makerkit.authenticate_as('rc_owner');
select public.update_rate_card_approvers(current_setting('test.c_keep2')::uuid,
  '[{"email":"a@test.com","name":"A","role":"r","sequence":5,"is_final":true},
    {"email":"b@test.com","name":"B","role":"r","sequence":5,"is_final":true},
    {"email":"c@test.com","name":"C","role":"r","sequence":9,"is_final":false}]'::jsonb);

set local role postgres;
select is(
  (select string_agg(approval_sequence::text || ':' || is_final_approver::text, ',' order by approver_email)
     from public.rate_card_approvals
    where rate_card_id = current_setting('test.c_keep2')::uuid and approval_status = 'pending'),
  '5:false,5:false,6:true',
  'RC-101: caller numbers are ranked after the decided sequence 4 (equal numbers stay peers) and only the last sequence is flagged final');

-- submit on a card in review: the same rules
select pg_temp.mk_card('RC-KEEP3');
select set_config('test.c_keep3', pg_temp.card_uuid('RC-KEEP3'), true);
select makerkit.authenticate_as('rc_owner');
select public.submit_rate_card_for_approval(current_setting('test.c_keep3')::uuid,
  '[{"email":"rc_approver@test.com","name":"A","role":"r","sequence":1,"is_final":true}]'::jsonb);
set local role postgres;
update public.rate_card_approvals set approval_status = 'approved'
 where rate_card_id = current_setting('test.c_keep3')::uuid;
update public.rate_cards set approval_status = 'under_review' where id = current_setting('test.c_keep3')::uuid;
select makerkit.authenticate_as('rc_owner');
select public.submit_rate_card_for_approval(current_setting('test.c_keep3')::uuid,
  '[{"email":"rc_second@test.com","name":"S","role":"r","sequence":1,"is_final":false}]'::jsonb);
set local role postgres;
select is(
  (select string_agg(approval_status || ':' || approval_sequence::text || ':' || is_final_approver::text, ',' order by approval_sequence)
     from public.rate_card_approvals where rate_card_id = current_setting('test.c_keep3')::uuid),
  'approved:1:true,pending:2:true',
  'RC-102: submitting again keeps the approved row and appends the new pending approver after it');

-- a rejected card: update is refused, submit starts a new round and keeps the history
select pg_temp.mk_appr(pg_temp.mk_card('RC-ROUND'), 'rc_approver@test.com', 1, false, 64);
select pg_temp.set_appr(64, 'approved');
select pg_temp.mk_appr((select id from public.rate_cards where rate_card_id = 'RC-ROUND'), 'rc_second@test.com', 2, false, 65);
select pg_temp.set_appr(65, 'rejected');
select pg_temp.mk_appr((select id from public.rate_cards where rate_card_id = 'RC-ROUND'), 'rc_stranger@test.com', 3, true, 66);
select pg_temp.set_card('RC-ROUND', 'rejected');
select set_config('test.c_round', pg_temp.card_uuid('RC-ROUND'), true);

select makerkit.authenticate_as('rc_owner');
select is(
  public.update_rate_card_approvers(current_setting('test.c_round')::uuid,
    '[{"email":"rc_owner@test.com","name":"O","role":"r","sequence":1,"is_final":true}]'::jsonb) ->> 'message',
  'Approvers cannot be changed for a rate card in its current state',
  'RC-103: a rejected card cannot be re-pointed at new approvers');

set local role postgres;
select is(
  (select count(*)::int from public.rate_card_approvals where rate_card_id = current_setting('test.c_round')::uuid),
  3,
  'RC-104: and the refused update changed no row');

select makerkit.authenticate_as('rc_owner');
select is(
  public.submit_rate_card_for_approval(current_setting('test.c_round')::uuid,
    '[{"email":"rc_approver@test.com","name":"A","role":"r","sequence":1,"is_final":false},
      {"email":"rc_second@test.com","name":"S","role":"r","sequence":2,"is_final":true}]'::jsonb) ->> 'success',
  'true',
  'RC-105: a rejected card is submitted again, which starts a new round');

set local role postgres;
select is(
  (select string_agg(approval_status || ':' || approval_sequence::text, ',' order by approval_sequence, approval_status)
     from public.rate_card_approvals where rate_card_id = current_setting('test.c_round')::uuid),
  'approved:1,rejected:2,expired:3,pending:4,pending:5',
  'RC-106: the old approved and rejected rows are kept as history, the stale pending row was expired by the rejection and is kept, the new approvers get sequences 4 and 5');
select set_config('test.round_t1', (select approval_token::text from public.rate_card_approvals
    where rate_card_id = current_setting('test.c_round')::uuid and approval_sequence = 4), true);
select set_config('test.round_t2', (select approval_token::text from public.rate_card_approvals
    where rate_card_id = current_setting('test.c_round')::uuid and approval_sequence = 5), true);

set local role service_role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
select is(
  public.process_rate_card_approval('a0000000-0000-0000-0000-000000000066'::uuid, 'approve', null) ->> 'error',
  'Invalid approval token or approval already processed',
  'RC-107: the stale pending token of the closed round is gone');
select is(
  public.process_rate_card_approval(current_setting('test.round_t1')::uuid, 'approve', null) ->> 'is_final',
  'false',
  'RC-108: in the new round the first approver is not blocked by the old rejected row, and is not final');
select is(
  public.process_rate_card_approval(current_setting('test.round_t2')::uuid, 'approve', null) ->> 'is_final',
  'true',
  'RC-109: the last approver of the new round is final although an old rejected row exists');

set local role postgres;
select is(pg_temp.card_status('RC-ROUND'), 'approved', 'RC-110: and the card is approved');

-- other refusals for update_rate_card_approvers
select pg_temp.mk_appr(pg_temp.mk_card('RC-UPD-APPR'), 'rc_approver@test.com', 1, true, 67);
select pg_temp.set_card('RC-UPD-APPR', 'approved');
select pg_temp.mk_appr(pg_temp.mk_card('RC-UPD-ARCH'), 'rc_approver@test.com', 1, true, 68);
select pg_temp.set_card('RC-UPD-ARCH', 'archived');
select set_config('test.c_upd_appr', pg_temp.card_uuid('RC-UPD-APPR'), true);
select set_config('test.c_upd_arch', pg_temp.card_uuid('RC-UPD-ARCH'), true);

select makerkit.authenticate_as('rc_owner');
select is(
  public.update_rate_card_approvers(current_setting('test.c_upd_appr')::uuid, '[]'::jsonb) ->> 'message',
  'Approvers cannot be changed for a rate card in its current state',
  'RC-111: the approvers of an approved card cannot be changed');
select is(
  public.update_rate_card_approvers(current_setting('test.c_upd_arch')::uuid, '[]'::jsonb) ->> 'message',
  'Approvers cannot be changed for a rate card in its current state',
  'RC-112: the approvers of an archived card cannot be changed');

set local role postgres;
select is(
  (select count(*)::int from public.rate_card_approvals where approval_token in (pg_temp.tok(67), pg_temp.tok(68))),
  2,
  'RC-113: and those two refusals left their approval rows alone');

select makerkit.authenticate_as('rc_stranger');
select is(
  public.update_rate_card_approvers(current_setting('test.c_keep3')::uuid, '[]'::jsonb) ->> 'message',
  'You do not have permission to manage approvers for this rate card',
  'RC-114: another tenant cannot change the approvers of a card');
select is(
  public.update_rate_card_approvers('00000000-0000-0000-0000-00000000dead'::uuid, '[]'::jsonb) ->> 'message',
  'You do not have permission to manage approvers for this rate card',
  'RC-115: a card that does not exist gets the same refusal');

set local role postgres;
select makerkit.authenticate_as('rc_member');
select is(
  public.update_rate_card_approvers(current_setting('test.c_keep3')::uuid, '[]'::jsonb) ->> 'message',
  'You do not have permission to manage approvers for this rate card',
  'RC-116: a plain member without rate_cards.manage cannot change the approvers of an own-account card');

-- ============================================================
-- PART 13: reissuing the token of a pending approval
-- ============================================================

set local role postgres;
-- an approval whose link expired an hour ago, on a card in review
select pg_temp.mk_appr(pg_temp.mk_card('RC-REISSUE'), 'rc_approver@test.com', 1, true, 70, now() - interval '1 hour');
select set_config('test.reissue_id', (select id::text from public.rate_card_approvals where approval_token = pg_temp.tok(70)), true);
-- a decided approval
select pg_temp.mk_appr(pg_temp.mk_card('RC-REISSUE-DONE'), 'rc_approver@test.com', 1, true, 71);
select pg_temp.set_appr(71, 'approved');
select set_config('test.reissue_done_id', (select id::text from public.rate_card_approvals where approval_token = pg_temp.tok(71)), true);
-- a pending approval on a rejected card
select pg_temp.mk_appr(pg_temp.mk_card('RC-REISSUE-REJ'), 'rc_approver@test.com', 1, true, 72);
select pg_temp.set_card('RC-REISSUE-REJ', 'rejected');
select set_config('test.reissue_rej_id', (select id::text from public.rate_card_approvals where approval_token = pg_temp.tok(72)), true);

-- As shipped, the reissue function is for service_role only (it sends nothing and has no caller yet);
-- update_rate_card_approvers stays executable by a signed-in user.
select ok(
  not has_function_privilege('anon', 'public.reissue_rate_card_approval_token(uuid)', 'execute')
  and not has_function_privilege('authenticated', 'public.reissue_rate_card_approval_token(uuid)', 'execute')
  and has_function_privilege('service_role', 'public.reissue_rate_card_approval_token(uuid)', 'execute')
  and not exists (select 1 from pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
                   where p.oid = 'public.reissue_rate_card_approval_token(uuid)'::regprocedure and a.grantee = 0)
  and not has_function_privilege('anon', 'public.update_rate_card_approvers(uuid, jsonb)', 'execute')
  and has_function_privilege('authenticated', 'public.update_rate_card_approvers(uuid, jsonb)', 'execute'),
  'RC-128: the reissue function is executable by service_role only; anon cannot execute the update-approvers function, a signed-in user can');

-- EXECUTE is given back inside the transaction so the function body is what decides below.
grant execute on function public.reissue_rate_card_approval_token(uuid) to authenticated;

select makerkit.authenticate_as('rc_member');
select is(
  public.reissue_rate_card_approval_token(current_setting('test.reissue_id')::uuid) ->> 'message',
  'You do not have permission to manage approvers for this rate card',
  'RC-117: a plain member without rate_cards.manage cannot reissue a token');

set local role postgres;
select makerkit.authenticate_as('rc_stranger');
select is(
  public.reissue_rate_card_approval_token(current_setting('test.reissue_id')::uuid) ->> 'message',
  'You do not have permission to manage approvers for this rate card',
  'RC-118: another tenant cannot reissue a token');
select is(
  public.reissue_rate_card_approval_token('00000000-0000-0000-0000-00000000dead'::uuid) ->> 'message',
  'You do not have permission to manage approvers for this rate card',
  'RC-119: an approval id that does not exist gets the same refusal');

set local role postgres;
select is(pg_temp.appr_status(70) || ',' || (select (token_expires_at < now())::text from public.rate_card_approvals where approval_token = pg_temp.tok(70)),
  'pending,true', 'RC-120: the refused attempts changed nothing (same token, still expired)');

select makerkit.authenticate_as('rc_owner');
select is(
  public.reissue_rate_card_approval_token(current_setting('test.reissue_done_id')::uuid) ->> 'message',
  'Only a pending approval can be reissued',
  'RC-121: a decided approval cannot be reissued');
select is(
  public.reissue_rate_card_approval_token(current_setting('test.reissue_rej_id')::uuid) ->> 'message',
  'Approvers cannot be changed for a rate card in its current state',
  'RC-122: nothing is reissued on a rejected card');

select is(
  (select r - 'token_expires_at' - 'approval_id' - 'success' from (select public.reissue_rate_card_approval_token(current_setting('test.reissue_id')::uuid) as r) q),
  '{}'::jsonb,
  'RC-123: the manager reissues the expired pending approval, and the response carries no token');

set local role postgres;
select ok(
  (select token_expires_at > now() + interval '6 days' from public.rate_card_approvals where id = current_setting('test.reissue_id')::uuid),
  'RC-124: the expiry is extended to seven days');
select is(
  (select count(*)::int from public.rate_card_approvals where approval_token = pg_temp.tok(70)),
  0,
  'RC-125: the old token no longer exists');
select set_config('test.reissue_tok', (select approval_token::text from public.rate_card_approvals where id = current_setting('test.reissue_id')::uuid), true);

set local role service_role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
select is(
  public.process_rate_card_approval('a0000000-0000-0000-0000-000000000070'::uuid, 'approve', null) ->> 'error',
  'Invalid approval token or approval already processed',
  'RC-126: the old link is refused');
select is(
  public.process_rate_card_approval(current_setting('test.reissue_tok')::uuid, 'approve', null) ->> 'success',
  'true',
  'RC-127: the new link approves, which the expired one could not');

set local role postgres;
-- ============================================================
-- PART 14: a rejection closes the round
-- ============================================================
-- A (sequence 1) approves, B (sequence 2) rejects, C (sequence 3) is still pending with a live link.
-- The card is then set back to submitted by a direct UPDATE as superuser, which is what the app does
-- in two places without going through submit. C's old link must not pass.

set local role postgres;
select pg_temp.mk_appr(pg_temp.mk_card('RC-CLOSE'), 'rc_approver@test.com', 1, false, 80);
select pg_temp.mk_appr((select id from public.rate_cards where rate_card_id = 'RC-CLOSE'), 'rc_second@test.com', 2, false, 81);
select pg_temp.mk_appr((select id from public.rate_cards where rate_card_id = 'RC-CLOSE'), 'rc_stranger@test.com', 3, true, 82);
select set_config('test.c_close', pg_temp.card_uuid('RC-CLOSE'), true);
select set_config('test.close_c_id', (select id::text from public.rate_card_approvals where approval_token = pg_temp.tok(82)), true);

set local role service_role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
select public.process_rate_card_approval('a0000000-0000-0000-0000-000000000080'::uuid, 'approve', null);
select public.process_rate_card_approval('a0000000-0000-0000-0000-000000000081'::uuid, 'reject', 'no');

set local role postgres;
select is(pg_temp.appr_status(82), 'expired',
  'RC-129: when B rejects, the still-pending row of C is marked expired in the same transaction');

update public.rate_cards set approval_status = 'submitted' where id = current_setting('test.c_close')::uuid;

set local role service_role;
select is(
  public.process_rate_card_approval('a0000000-0000-0000-0000-000000000082'::uuid, 'approve', null) ->> 'error',
  'Invalid approval token or approval already processed',
  'RC-130: after the card is set back to submitted directly, C''s old link is refused (it cannot approve over the rejection)');

set local role postgres;
select is(pg_temp.card_status('RC-CLOSE') || ',' || (select is_active::text from public.rate_cards where id = current_setting('test.c_close')::uuid),
  'submitted,false',
  'RC-131: and the card was not approved or activated');
select is(
  (select string_agg(approval_sequence::text || ':' || approval_status, ',' order by approval_sequence)
     from public.rate_card_approvals where rate_card_id = current_setting('test.c_close')::uuid),
  '1:approved,2:rejected,3:expired',
  'RC-132: all three rows are kept as history');

-- a resubmitted round is unaffected
select makerkit.authenticate_as('rc_owner');
select is(
  public.reissue_rate_card_approval_token(current_setting('test.close_c_id')::uuid) ->> 'message',
  'Only a pending approval can be reissued',
  'RC-133: an expired row of a closed round cannot be reissued');

select public.submit_rate_card_for_approval(current_setting('test.c_close')::uuid,
  '[{"email":"rc_approver@test.com","name":"A","role":"r","sequence":1,"is_final":false},
    {"email":"rc_second@test.com","name":"S","role":"r","sequence":2,"is_final":true}]'::jsonb);

set local role postgres;
select is(
  (select string_agg(approval_sequence::text || ':' || approval_status, ',' order by approval_sequence)
     from public.rate_card_approvals where rate_card_id = current_setting('test.c_close')::uuid),
  '1:approved,2:rejected,3:expired,4:pending,5:pending',
  'RC-134: a resubmitted round keeps the closed round as history and numbers its approvers after it');

-- update replaces the pending rows only, and keeps the expired row
select makerkit.authenticate_as('rc_owner');
select public.update_rate_card_approvers(current_setting('test.c_close')::uuid,
  '[{"email":"rc_second@test.com","name":"S","role":"r","sequence":1,"is_final":false}]'::jsonb);

set local role postgres;
select is(
  (select string_agg(approval_sequence::text || ':' || approval_status, ',' order by approval_sequence)
     from public.rate_card_approvals where rate_card_id = current_setting('test.c_close')::uuid),
  '1:approved,2:rejected,3:expired,4:pending',
  'RC-135: update_rate_card_approvers replaces only the pending rows and keeps the expired one');
select set_config('test.close_tok', (select approval_token::text from public.rate_card_approvals
    where rate_card_id = current_setting('test.c_close')::uuid and approval_status = 'pending'), true);

set local role service_role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
select is(
  public.process_rate_card_approval(current_setting('test.close_tok')::uuid, 'approve', null) ->> 'is_final',
  'true',
  'RC-136: the new round''s approver is not blocked by the expired or rejected rows and is final');

set local role postgres;
select is(pg_temp.card_status('RC-CLOSE'), 'approved', 'RC-137: and the card is approved');

-- ============================================================
-- PART 15: the trigger closes a round whatever closes the card
-- ============================================================
-- The expiry job rejects the card and then updates its pending approvals in a second request, which
-- matches no row once the trigger has marked them expired (the job keeps it as a belt for a deploy
-- of the app before this migration). Here the first request is a direct superuser UPDATE of the card
-- status and the second never happens.

set local role postgres;
select pg_temp.mk_appr(pg_temp.mk_card('RC-CRON'), 'rc_approver@test.com', 1, false, 90);
select pg_temp.mk_appr((select id from public.rate_cards where rate_card_id = 'RC-CRON'), 'rc_second@test.com', 2, true, 91);

update public.rate_cards set approval_status = 'rejected', rejected_at = now()
 where rate_card_id = 'RC-CRON' and account_id = current_setting('test.account_id')::uuid;

select is(pg_temp.appr_status(90) || ',' || pg_temp.appr_status(91), 'expired,expired',
  'RC-138: the card rejected by a direct update (the job''s first request) expires its pending approvals, with no second request');

update public.rate_cards set approval_status = 'submitted'
 where rate_card_id = 'RC-CRON' and account_id = current_setting('test.account_id')::uuid;

set local role service_role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
select is(
  public.process_rate_card_approval('a0000000-0000-0000-0000-000000000091'::uuid, 'approve', null) ->> 'error',
  'Invalid approval token or approval already processed',
  'RC-139: after the card is reset to submitted by a direct update, the old link of the last approver is refused');
select is(
  public.process_rate_card_approval('a0000000-0000-0000-0000-000000000090'::uuid, 'approve', null) ->> 'error',
  'Invalid approval token or approval already processed',
  'RC-140: and so is the old link of the first approver');

set local role postgres;
select is(pg_temp.card_status('RC-CRON') || ',' || (select is_active::text from public.rate_cards where rate_card_id = 'RC-CRON' and account_id = current_setting('test.account_id')::uuid),
  'submitted,false',
  'RC-141: and the card was not approved or activated');

-- archive and draft close the round too
select pg_temp.mk_appr(pg_temp.mk_card('RC-CLOSE-ARCH'), 'rc_approver@test.com', 1, true, 92);
select pg_temp.mk_appr(pg_temp.mk_card('RC-CLOSE-DRAFT'), 'rc_approver@test.com', 1, true, 93);
update public.rate_cards set approval_status = 'archived'
 where rate_card_id = 'RC-CLOSE-ARCH' and account_id = current_setting('test.account_id')::uuid;
update public.rate_cards set approval_status = 'draft'
 where rate_card_id = 'RC-CLOSE-DRAFT' and account_id = current_setting('test.account_id')::uuid;
select is(pg_temp.appr_status(92) || ',' || pg_temp.appr_status(93), 'expired,expired',
  'RC-142: archiving a card, and setting it back to draft, expire its pending approvals');

-- decided rows are never touched, only pending ones
select pg_temp.mk_appr(pg_temp.mk_card('RC-CLOSE-MIX'), 'rc_approver@test.com', 1, false, 94);
select pg_temp.set_appr(94, 'approved');
select pg_temp.mk_appr((select id from public.rate_cards where rate_card_id = 'RC-CLOSE-MIX'), 'rc_second@test.com', 2, false, 95);
select pg_temp.set_appr(95, 'rejected');
select pg_temp.mk_appr((select id from public.rate_cards where rate_card_id = 'RC-CLOSE-MIX'), 'rc_stranger@test.com', 3, true, 96);
update public.rate_cards set approval_status = 'archived'
 where rate_card_id = 'RC-CLOSE-MIX' and account_id = current_setting('test.account_id')::uuid;
select is(pg_temp.appr_status(94) || ',' || pg_temp.appr_status(95) || ',' || pg_temp.appr_status(96), 'approved,rejected,expired',
  'RC-143: approved and rejected rows are left alone, only the pending one is expired, nothing is deleted');

-- not a trigger case: awaiting to awaiting, and draft to submitted
select pg_temp.mk_appr(pg_temp.mk_card('RC-CLOSE-NOOP1'), 'rc_approver@test.com', 1, true, 97);
update public.rate_cards set approval_status = 'under_review'
 where rate_card_id = 'RC-CLOSE-NOOP1' and account_id = current_setting('test.account_id')::uuid;
select pg_temp.mk_card('RC-CLOSE-NOOP2');
select pg_temp.set_card('RC-CLOSE-NOOP2', 'draft');
select pg_temp.mk_appr((select id from public.rate_cards where rate_card_id = 'RC-CLOSE-NOOP2'), 'rc_approver@test.com', 1, true, 98);
update public.rate_cards set approval_status = 'submitted'
 where rate_card_id = 'RC-CLOSE-NOOP2' and account_id = current_setting('test.account_id')::uuid;
select is(pg_temp.appr_status(97) || ',' || pg_temp.appr_status(98), 'pending,pending',
  'RC-144: moving between awaiting states, or from draft to submitted, leaves pending approvals pending');

-- final approvals through the function (earlier parts) are unaffected: the trigger found nothing
-- pending, so none of those cards has an expired row and each one ended approved
select is(
  (select count(*)::int from public.rate_card_approvals a join public.rate_cards rc on rc.id = a.rate_card_id
    where rc.rate_card_id in ('RC-MAGIC', 'RC-SEQ', 'RC-GAP', 'RC-TWOFINAL', 'RC-MID', 'RC-KEEP', 'RC-REISSUE')
      and a.approval_status = 'expired'),
  0,
  'RC-145: final approvals through the function expire nothing (the trigger finds no pending row)');
select is(
  (select string_agg(approval_status::text, ',' order by rate_card_id)
     from public.rate_cards where rate_card_id in ('RC-MAGIC', 'RC-SEQ', 'RC-GAP', 'RC-TWOFINAL', 'RC-MID', 'RC-KEEP', 'RC-REISSUE')),
  'approved,approved,approved,approved,approved,approved,approved',
  'RC-146: and all of those cards ended approved');

-- ============================================================
-- PART 16: the backfill statement, and a move to NULL
-- ============================================================
-- The migration ends with one UPDATE that expires pending approvals sitting on cards that are not
-- awaiting a decision when it is applied. The statement below is a verbatim copy of it, run here
-- against rows built the way an earlier rejection (before the trigger existed) would have left them:
-- the card is closed first and the pending row is added afterwards, so the trigger cannot have
-- touched it. The migration file itself is applied to a database holding such rows by a separate
-- scripted run (see the notes with this change).

set local role postgres;
create function pg_temp.mk_lit(p_card text, p_email text, p_seq int, p_tok text) returns void
language sql as $$
  insert into public.rate_card_approvals
    (rate_card_id, account_id, approver_email, approver_name, approval_sequence,
     is_final_approver, approval_status, approval_token, token_expires_at)
  select rc.id, rc.account_id, p_email, 'Approver', p_seq, true, 'pending', p_tok::uuid, now() + interval '7 days'
    from public.rate_cards rc
   where rc.rate_card_id = p_card and rc.account_id = current_setting('test.account_id')::uuid
$$;

create function pg_temp.set_appr_lit(p_tok text, p_status text) returns void
language sql as $$ update public.rate_card_approvals set approval_status = p_status, approved_at = now() + interval '1 minute'
                    where approval_token = p_tok::uuid $$;

-- approver 1 (sequence 1) rejected, approver 2 (sequence 2) is still pending, the card is back to submitted
select pg_temp.mk_card('RC-BF-STALE');
select pg_temp.set_card('RC-BF-STALE', 'rejected');
select pg_temp.mk_lit('RC-BF-STALE', 'rc_approver@test.com', 1, 'a0000000-0000-0000-0000-000000000101');
select pg_temp.set_appr_lit('a0000000-0000-0000-0000-000000000101', 'rejected');
select pg_temp.mk_lit('RC-BF-STALE', 'rc_second@test.com', 2, 'a0000000-0000-0000-0000-000000000102');
select pg_temp.set_card('RC-BF-STALE', 'submitted');
-- a card that is rejected and keeps a pending row, one with a NULL status, and three awaiting cards
select pg_temp.mk_card('RC-BF-REJ');
select pg_temp.set_card('RC-BF-REJ', 'rejected');
select pg_temp.mk_lit('RC-BF-REJ', 'rc_approver@test.com', 1, 'a0000000-0000-0000-0000-000000000103');
select pg_temp.mk_card('RC-BF-NULL');
update public.rate_cards set approval_status = null where rate_card_id = 'RC-BF-NULL' and account_id = current_setting('test.account_id')::uuid;
select pg_temp.mk_lit('RC-BF-NULL', 'rc_approver@test.com', 1, 'a0000000-0000-0000-0000-000000000104');
select pg_temp.mk_card('RC-BF-A1');
select pg_temp.mk_lit('RC-BF-A1', 'rc_approver@test.com', 1, 'a0000000-0000-0000-0000-000000000105');
select pg_temp.mk_card('RC-BF-A2');
select pg_temp.set_card('RC-BF-A2', 'under_review');
select pg_temp.mk_lit('RC-BF-A2', 'rc_approver@test.com', 1, 'a0000000-0000-0000-0000-000000000106');
select pg_temp.mk_card('RC-BF-A3');
select pg_temp.set_card('RC-BF-A3', 'pending_approval');
select pg_temp.mk_lit('RC-BF-A3', 'rc_approver@test.com', 1, 'a0000000-0000-0000-0000-000000000107');

-- a live second round: the old rejected row is older than the new pending row, so it must stay pending
select pg_temp.mk_card('RC-BF-R2');
select pg_temp.mk_lit('RC-BF-R2', 'rc_approver@test.com', 1, 'a0000000-0000-0000-0000-000000000109');
select pg_temp.mk_lit('RC-BF-R2', 'rc_second@test.com', 2, 'a0000000-0000-0000-0000-000000000110');
update public.rate_card_approvals set approval_status = 'rejected', approved_at = now() - interval '1 hour'
 where approval_token = 'a0000000-0000-0000-0000-000000000109'::uuid;

-- before the backfill the stale row is live: it passes the card state, expiry and sequence checks
select set_config('request.jwt.claims', '{"role":"service_role"}', true);

-- ---- the backfill, verbatim from the migration ----
UPDATE public.rate_card_approvals a
SET approval_status = 'expired',
    updated_at = now()
WHERE a.approval_status = 'pending'
AND (
  NOT EXISTS (
    SELECT 1
    FROM public.rate_cards rc
    WHERE rc.id = a.rate_card_id
    AND rc.approval_status IN ('submitted', 'under_review', 'pending_approval')
  )
  OR EXISTS (
    SELECT 1
    FROM public.rate_card_approvals r
    WHERE r.rate_card_id = a.rate_card_id
    AND r.approval_status = 'rejected'
    AND r.approved_at > a.created_at
  )
);
-- ---------------------------------------------------

select is(
  (select string_agg(approval_status::text, ',' order by approval_token::text) from public.rate_card_approvals
    where approval_token::text between 'a0000000-0000-0000-0000-000000000101' and 'a0000000-0000-0000-0000-000000000107'),
  'rejected,expired,expired,expired,pending,pending,pending',
  'RC-147: the backfill expires the stale row of a card that was rejected and then set back to submitted, the row of a rejected card and the row of a NULL-status card, and leaves rows of awaiting cards (submitted, under_review, pending_approval) pending');
select is(
  (select approval_status::text from public.rate_card_approvals where approval_token = 'a0000000-0000-0000-0000-000000000110'::uuid),
  'pending',
  'RC-148: a live second round (its rows were created after the old rejection) is not touched by the backfill');

set local role service_role;
select is(
  public.process_rate_card_approval('a0000000-0000-0000-0000-000000000102'::uuid, 'approve', null) ->> 'error',
  'Invalid approval token or approval already processed',
  'RC-149: the stale link of approver 2 (card reset to submitted after the rejection) is now refused');
select is(
  public.process_rate_card_approval('a0000000-0000-0000-0000-000000000105'::uuid, 'approve', null) ->> 'success',
  'true',
  'RC-150: a row of an awaiting card still works after the backfill');

set local role postgres;
select is(pg_temp.card_status('RC-BF-STALE') || ',' || (select is_active::text from public.rate_cards where rate_card_id = 'RC-BF-STALE' and account_id = current_setting('test.account_id')::uuid),
  'submitted,false',
  'RC-151: and the card was not approved or activated');

with u as (
  UPDATE public.rate_card_approvals a
  SET approval_status = 'expired', updated_at = now()
  WHERE a.approval_status = 'pending'
  AND (
    NOT EXISTS (
      SELECT 1 FROM public.rate_cards rc
      WHERE rc.id = a.rate_card_id
      AND rc.approval_status IN ('submitted', 'under_review', 'pending_approval'))
    OR EXISTS (
      SELECT 1 FROM public.rate_card_approvals r
      WHERE r.rate_card_id = a.rate_card_id AND r.approval_status = 'rejected' AND r.approved_at > a.created_at))
  returning 1)
select is((select count(*)::int from u), 0, 'RC-152: running the backfill a second time changes nothing (idempotent)');

-- a move to NULL closes the round too
select pg_temp.mk_card('RC-NULLMOVE');
select pg_temp.mk_lit('RC-NULLMOVE', 'rc_approver@test.com', 1, 'a0000000-0000-0000-0000-000000000108');
update public.rate_cards set approval_status = null where rate_card_id = 'RC-NULLMOVE' and account_id = current_setting('test.account_id')::uuid;
select is(
  (select approval_status::text from public.rate_card_approvals where approval_token = 'a0000000-0000-0000-0000-000000000108'::uuid),
  'expired',
  'RC-153: moving an awaiting card to a NULL status expires its pending approvals (the trigger condition is NULL-safe)');

select * from finish();

ROLLBACK;
