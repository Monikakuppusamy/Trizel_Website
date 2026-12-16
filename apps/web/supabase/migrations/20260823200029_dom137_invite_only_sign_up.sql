-- dom137 · TRZ-316 · a new account is created only for an address that holds a valid invitation.
--
-- WHY THE GATE IS HERE AND NOT IN THE PAGE. The sign-up form calls Supabase Auth from the browser with the public anon key, so
-- anybody can create an account by calling the Auth API directly, whatever /auth/sign-up renders. The `enableSignup` flag only
-- hides links. Supabase's own "Allow new users to sign up" switch cannot be turned off either: the partner and vendor
-- invitations send a new invitee through that same public sign-up, so turning it off would break both.
--
-- HOW. Supabase Auth's `before_user_created` hook calls this function before it inserts any user, and refuses the request when the
-- function returns an `error` object. Read in the Auth source, not run (supabase/auth, 30 Oct 2026), the hook runs for email and phone
-- sign-up, OTP and magic-link sign-in that would create a user, OAuth/OIDC/SAML/web3 first sign-in, anonymous sign-in, and the
-- admin `generateLink` (signup/invite/magiclink) and `invite` endpoints. It MAY NOT run for the admin `createUser` endpoint, the
-- super-admin "create user" action; that is a reading of the source and has not been run against Auth, and the repository does
-- not depend on it. Every place that creates a user through the admin API records an invitation for the address first, with
-- allowSignUpFor (packages/supabase/src/sign-up-allowance.ts): createUserAction in
-- packages/features/admin/src/lib/server/admin-server-actions.ts and bootstrapUser in apps/e2e/tests/authentication/auth.po.ts.
--
-- WHAT COUNTS AS A VALID INVITATION. The address (trimmed, case-insensitive) must match one of:
--   * public.invitations          team, customer and claim-business (account_owner) invitations; not yet expired. Accepting a team
--                                 invitation deletes the row. Claiming a business does not: claim_business_account_ownership only
--                                 sets updated_at, so that row stays open until it expires.
--   * public.partner_invitations  status 'pending', not yet expired.
--   * public.vendor_invitations   status 'pending', not yet expired.
-- public.subcontractor_invitations is the table partner_invitations replaced; no code writes it, so it is not consulted.
--
-- SECURITY DEFINER, and who may call it. The hook runs as supabase_auth_admin, which holds no grant on these tables and is not
-- exempt from their RLS. The function runs as its owner instead, reads only the three tables above, writes nothing, and answers
-- allow or refuse. EXECUTE is revoked from PUBLIC, anon and authenticated and granted to supabase_auth_admin alone, and the DO
-- block at the end checks that, so no API caller can use it to ask whether an address has been invited.
--
-- THE HOSTED SETTING. This file creates the function; the hook is switched on per environment in the Supabase dashboard
-- (Authentication -> Hooks -> Before User Created -> Postgres function public.trz_before_user_created), and locally by
-- [auth.hook.before_user_created] in apps/web/supabase/config.toml. docs/infra/01-devops.md records the setting for each
-- environment. Until it is switched on there, this function changes nothing.
--
-- REVERSE. Drops the function. Do that only after switching the hook off: Auth refuses every sign-up while the hook points at a
-- function that does not exist. It leaves supabase_auth_admin's USAGE on schema public in place, which grants no object.

create or replace function public.trz_before_user_created(event jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_email text := lower(btrim(coalesce(event -> 'user' ->> 'email', '')));
begin
  if v_email <> '' and (
       exists (select 1
                 from public.invitations i
                where lower(btrim(i.email)) = v_email
                  and i.expires_at > now())
    or exists (select 1
                 from public.partner_invitations p
                where lower(btrim(p.partner_email)) = v_email
                  and p.status = 'pending'
                  and p.expires_at > now())
    or exists (select 1
                 from public.vendor_invitations v
                where lower(btrim(v.vendor_email::text)) = v_email
                  and v.status = 'pending'
                  and v.expires_at > now())
  ) then
    return '{}'::jsonb;
  end if;

  return jsonb_build_object(
    'error', jsonb_build_object(
      'http_code', 403,
      'message', 'Sign-up is by invitation only'));
end;
$$;

comment on function public.trz_before_user_created(jsonb) is
  'TRZ-316 (dom137). Supabase Auth before_user_created hook: refuses a new user unless the address holds an open team, customer, '
  'claim-business, partner or vendor invitation. Callable by supabase_auth_admin only.';

revoke all on function public.trz_before_user_created(jsonb) from public, anon, authenticated, service_role;
-- USAGE on the schema is needed to reach any function in it (measured in the clean room: without it the call fails with
-- "permission denied for schema public"). Supabase's own hook examples grant the same. It gives supabase_auth_admin no table
-- privilege, and this file grants it EXECUTE on this one function only.
grant usage on schema public to supabase_auth_admin;
grant execute on function public.trz_before_user_created(jsonb) to supabase_auth_admin;

do $$
begin
  if not has_schema_privilege('supabase_auth_admin', 'public', 'USAGE') then
    raise exception 'dom137: supabase_auth_admin has no USAGE on schema public, so the hook cannot reach the function';
  end if;

  if has_function_privilege('anon', 'public.trz_before_user_created(jsonb)', 'EXECUTE')
     or has_function_privilege('authenticated', 'public.trz_before_user_created(jsonb)', 'EXECUTE') then
    raise exception 'dom137: anon or authenticated can still execute public.trz_before_user_created';
  end if;

  if not has_function_privilege('supabase_auth_admin', 'public.trz_before_user_created(jsonb)', 'EXECUTE') then
    raise exception 'dom137: supabase_auth_admin cannot execute public.trz_before_user_created';
  end if;
end;
$$;
