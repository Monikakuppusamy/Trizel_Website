-- 083 · TRZ-ROL · AT-PLT-013 · the six routes of the role-management surface, registered.
--
-- Migration 063 made public.trz_write_paths the census the negative suite compares SOURCE against,
-- in both directions: a path served by packages/demo-api that is not here fails
-- pltNegativePaths.integration.test.ts, and a row here for a path nobody serves fails it too. So
-- this is not documentation, it is the thing that makes "no unclassified endpoint" checkable - and
-- it is why this lane's routes cannot ship without their permissions being written down.
--
-- The path_key column holds EXACTLY what the source scanner emits. `/rol/*` is the prefix guard
-- (routes/rol.ts opens with url.pathname.startsWith('/rol/')), the rest are literal comparisons.
-- No `re:` row: this lane deliberately has no path parameter, so the scanner needs no new shape -
-- the reason is in routes/rol.ts's header.
--
-- personas_today is '{}' for every row, and that is a statement rather than an omission. These
-- routes have NO persona gate at all: they ask public.trz_has_any() for a permission, and the
-- SECURITY DEFINER functions underneath ask it again. There is nothing here for the demo persona to
-- decide, which is the direction the whole build is moving in (migration 062, T-1602).

insert into public.trz_write_paths (path_key, method, command, surface, audience, is_write, required_permissions, personas_today, note) values

('/rol/*', 'GET', '', 'admin', 'staff', false, '{members.manage,roles.manage}', '{}',
  'Prefix guard for the role-management surface. Every route under it is management-only; no field role holds members.manage, roles.manage or invites.manage (migration 061).'),

('/rol/members', 'GET', '', 'admin', 'staff', false, '{members.manage,roles.manage}', '{}',
  'AT-PLT-013 · the seat directory: who holds which role, the persona it projects to, and the platform''s own can_action_account_member verdict per person - plus every role with this caller''s verdict on whether they may assign it, DERIVED from the hierarchy rather than hard-coded as packages/features/team-accounts roles-data-provider.tsx does.'),

('/rol/members/role', 'POST', '', 'admin', 'staff', true, '{members.manage,roles.manage}', '{}',
  'AT-PLT-013 · change one member''s role, through public.trz_set_member_role. Four gates: the permission, the platform''s can_action_account_member on the TARGET, this module''s trz_role_grant_refusal on the NEW ROLE, and the persona migration 062 binds to the role.'),

('/rol/invitations', 'GET', '', 'admin', 'staff', false, '{members.manage,roles.manage}', '{}',
  'AT-PLT-013 · outstanding invitations, WITHOUT invite_token. Narrower than the platform''s own invitations_read_self policy, which lets any seat on the account - a driver included - read every pending invitation and its role.'),

('/rol/invitations', 'POST', '', 'admin', 'staff', true, '{invites.manage}', '{}',
  'AT-PLT-013 · invite an email address into a named role. Writes the PLATFORM''s public.invitations row so public.accept_invitation consumes it unchanged, and restores in the database the role-hierarchy predicate migration 20260107093634 moved out of RLS into a server action.'),

('/rol/invitations/revoke', 'POST', '', 'admin', 'staff', true, '{invites.manage}', '{}',
  'AT-PLT-013 · revoke an outstanding invitation. POST rather than DELETE /:id so the source census needs no fifth path shape; the id is in the body.'),

('/rol/audit', 'GET', '', 'admin', 'staff', false, '{members.manage,roles.manage}', '{}',
  'AT-PLT-013 · every role change and invitation with who made it. Read through the TABLE, so migration 081''s RLS policy is what answers a caller without the permission - not this route.')

on conflict (path_key, method, command) do nothing;

-- The census asserts a registry row for every path AND a path for every registry row. Seven rows
-- went in above; if a later edit deletes a route without deleting its row, this raises at APPLY
-- time rather than waiting for the suite - the same shape as migration 061's AT-COM-017 guard.
do $$
declare n int;
begin
  select count(*) into n from public.trz_write_paths where path_key like '/rol/%';
  if n <> 7 then
    raise exception 'AT-PLT-013: expected 7 registered /rol/ paths, found %', n;
  end if;
end $$;
