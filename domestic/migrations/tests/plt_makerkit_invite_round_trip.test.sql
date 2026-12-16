-- ============================================================================================
-- the platform's own invitation path seats an operations person, end to end
-- ============================================================================================
-- The web invites a person through the platform's server action: it checks the inviter's
-- invites.manage itself, then calls public.add_invitations_to_account with the service role, and
-- the person who follows the emailed link is seated by public.accept_invitation, also under the
-- service role. Neither function knows anything about the domestic personas. This file proves the
-- round trip lands a seat the domestic side reads correctly: the membership carries the invited
-- role, has_permission answers from the role matrix for that role, and dom062's
-- trz_personas_for_role gives the operations persona for it.
--
-- The role is lsp_operations_manager, a seat inside the operator's own family. Outside-party roles
-- are not exercised here; their refusals have their own suites.
--
--  1. The inviter is the account's owner and holds invites.manage there (the server action's check).
--  2. add_invitations_to_account writes one pending invitation, with the role it was given and a
--     token, and an expiry in the future.
--  3. accept_invitation seats the invitee on that account, in that role, and consumes the invitation.
--  4. has_permission for the new seat: shipments.manage is allowed (the ops desk moves freight) and
--     invoices.approve is refused (operations cannot approve money). Both read from the matrix.
--  5. trz_personas_for_role on the seated role gives the operations persona.
--  6. An expired token is refused, seats nobody, and leaves the invitation in place.
--
-- NOT PROVEN BY THIS FILE. That the emailed link reaches the person, and anything about the web
-- screens. The signed token half of the round trip is demo-api/makerkitInviteSeat.integration.test.ts.
-- ============================================================================================

begin;
select plan(13);

select tests.create_supabase_user('mir_owner',   'mir_owner@test.com');
select tests.create_supabase_user('mir_ops',     'mir_ops@test.com');
select tests.create_supabase_user('mir_late',    'mir_late@test.com');
set local role postgres;
select public.create_team_account('MirLsp'::text, tests.get_supabase_uid('mir_owner'));
update public.accounts set account_type = 'lsp' where slug = 'mirlsp';

-- ── 1 · the inviter may invite ───────────────────────────────────────────────────────────────
select ok(
  public.has_permission(tests.get_supabase_uid('mir_owner'), makerkit.get_account_id_by_slug('mirlsp'),
                        'invites.manage'),
  '1: the account owner holds invites.manage on the account, which is what the server action checks'
);

-- ── 2 · the platform writes the invitation ───────────────────────────────────────────────────
set local role service_role;
select lives_ok(
  $q$ select public.add_invitations_to_account(
        'mirlsp',
        array[row('mir_ops@test.com', 'lsp_operations_manager')::public.invitation,
              row('mir_late@test.com', 'lsp_operations_manager')::public.invitation],
        tests.get_supabase_uid('mir_owner')) $q$,
  '2a: add_invitations_to_account runs under the service role, as the server action calls it'
);
set local role postgres;

select is(
  (select i.role::text || '/' || (i.invited_by = tests.get_supabase_uid('mir_owner'))::text
                       || '/' || (i.expires_at > now())::text
                       || '/' || (length(i.invite_token) > 0)::text
     from public.invitations i
    where i.email = 'mir_ops@test.com' and i.account_id = makerkit.get_account_id_by_slug('mirlsp')),
  'lsp_operations_manager/true/true/true',
  '2b: one pending invitation with the invited role, the inviter, a future expiry and a token'
);

-- ── 3 · the invitee accepts ──────────────────────────────────────────────────────────────────
select set_config('mir.ops_token',
  (select invite_token from public.invitations where email = 'mir_ops@test.com'), true);

set local role service_role;
select is(
  public.accept_invitation(current_setting('mir.ops_token'), tests.get_supabase_uid('mir_ops')),
  makerkit.get_account_id_by_slug('mirlsp'),
  '3a: accept_invitation returns the account it seated the invitee on'
);
set local role postgres;

select is(
  (select account_role::text from public.accounts_memberships
    where user_id = tests.get_supabase_uid('mir_ops')
      and account_id = makerkit.get_account_id_by_slug('mirlsp')),
  'lsp_operations_manager',
  '3b: the membership carries the invited role'
);

select is(
  (select count(*)::int from public.invitations where invite_token = current_setting('mir.ops_token')),
  0,
  '3c: and the invitation is consumed, so the link cannot seat a second person'
);

-- ── 4 · the permission matrix answers for the new seat ───────────────────────────────────────
select is(
  public.has_permission(tests.get_supabase_uid('mir_ops'), makerkit.get_account_id_by_slug('mirlsp'),
                        'shipments.manage'),
  (select exists (select 1 from public.role_permissions
                   where role = 'lsp_operations_manager' and permission = 'shipments.manage')),
  '4a: has_permission for shipments.manage agrees with the matrix for the role'
);
select ok(
  public.has_permission(tests.get_supabase_uid('mir_ops'), makerkit.get_account_id_by_slug('mirlsp'),
                        'shipments.manage'),
  '4b: and it is allowed: the operations seat moves freight'
);
select is(
  public.has_permission(tests.get_supabase_uid('mir_ops'), makerkit.get_account_id_by_slug('mirlsp'),
                        'invoices.approve'),
  false,
  '4c: invoices.approve is refused: operations cannot approve money'
);

-- the signed-in session asks the same question and gets the same answer
select makerkit.authenticate_as('mir_ops');
select is(
  public.has_permission(auth.uid(), makerkit.get_account_id_by_slug('mirlsp'), 'shipments.manage')::text
    || '/' ||
  public.has_permission(auth.uid(), makerkit.get_account_id_by_slug('mirlsp'), 'invoices.approve')::text,
  'true/false',
  '4d: asked as the invitee''s own signed-in session, the answers are the same'
);
select tests.clear_authentication();
set local role postgres;

-- ── 5 · the seat presents the operations persona ─────────────────────────────────────────────
select is(
  (select public.trz_personas_for_role(account_role)::text[]
     from public.accounts_memberships
    where user_id = tests.get_supabase_uid('mir_ops')
      and account_id = makerkit.get_account_id_by_slug('mirlsp')),
  array['operations'],
  '5: trz_personas_for_role on the seated role gives the operations persona'
);

-- ── 6 · an expired token is refused ──────────────────────────────────────────────────────────
update public.invitations set expires_at = now() - interval '1 minute' where email = 'mir_late@test.com';
select set_config('mir.late_token',
  (select invite_token from public.invitations where email = 'mir_late@test.com'), true);

set local role service_role;
select throws_ok(
  $q$ select public.accept_invitation(current_setting('mir.late_token'), tests.get_supabase_uid('mir_late')) $q$,
  'P0001', 'Invalid or expired invitation token',
  '6a: accept_invitation refuses an expired token'
);
set local role postgres;

select is(
  (select count(*)::int from public.accounts_memberships
    where user_id = tests.get_supabase_uid('mir_late')
      and account_id = makerkit.get_account_id_by_slug('mirlsp'))
  || '/' ||
  (select count(*)::int from public.invitations where invite_token = current_setting('mir.late_token')),
  '0/1',
  '6b: and seats nobody, leaving the expired invitation where it was'
);

select * from finish();
rollback;
