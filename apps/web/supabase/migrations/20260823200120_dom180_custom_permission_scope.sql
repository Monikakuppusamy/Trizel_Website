-- dom180 · public.has_custom_permission answers for the signed-in caller only, and only for an active custom role.
--
-- ═════════════════════════════════════════════════════════════════════════════════════════════
-- WHAT THE FUNCTION IS. public.has_custom_permission(p_user_id, p_account_id, p_permission) is the last step of
-- public.has_permission. After the system role permissions (public.role_permissions) have been looked at, it asks whether
-- the seat's account_role names a custom role of that account (public.account_custom_roles) that carries the permission
-- (public.account_role_permissions). It is SECURITY DEFINER with search_path = '', so it reads those tables whoever calls.
--
-- WHAT IT DOES NOW. Same signature, same return type, same SECURITY DEFINER and empty search_path. The function is now
-- marked STABLE, and always returns true or false, never NULL.
--   1. WHO MAY ASK. When the request carries a signed-in user (auth.uid() is not null), p_user_id has to be that user:
--      a signed-in caller may ask only about themself, and any other p_user_id answers false. When the request role is
--      anon (auth.role() = 'anon') the answer is false. A call with no signed-in user (the table owner, a migration, a
--      scheduled job) and a call as service_role are answered as before, for whichever p_user_id is given.
--   2. ACTIVE ONLY. The answer is true only when the user's seat on p_account_id names a row of account_custom_roles on that
--      same account whose is_active is true, and an account_role_permissions row of that account and role carries
--      p_permission. A role with is_active false, or with is_active NULL, answers false. No seat, an unknown account and a
--      NULL argument answer false.
--
-- WHO CALLS IT. public.has_permission, which the policies and the application ask with (select auth.uid()) as the user, and
-- the two dom179 triggers through it. This file changes none of them. The body reads auth.uid(), so the definer census in
-- scripts/rls-coverage-audit.sql (check f) counts it as asking who is calling.
--
-- EXECUTE. Read from the clean room before this file: the owner, authenticated and service_role held it, and PUBLIC and
-- anon did not. This file states that end state outright: REVOKE ALL from PUBLIC and anon, GRANT EXECUTE to authenticated
-- and service_role. The owner keeps its own privilege. authenticated has to keep it because public.has_permission is not
-- SECURITY DEFINER and runs as the caller.
--
-- NOT IN THIS FILE. No row is changed. No other function, trigger or policy is touched.
--
-- THIS FILE'S REVERSE (generated). Like the reverse of every file that re-defines a function an earlier migration owns, it
-- declares the function as left alone: it does not put the earlier body back.

create or replace function public.has_custom_permission(
  p_user_id uuid,
  p_account_id uuid,
  p_permission public.app_permissions
) returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_caller uuid := (select auth.uid());
begin
  -- A signed-in caller may ask only about themself.
  if v_caller is not null and p_user_id is distinct from v_caller then
    return false;
  end if;

  -- The anon request role holds no seat.
  if (select auth.role()) = 'anon' then
    return false;
  end if;

  -- An active custom role of the same account, carrying the permission. exists() is never NULL.
  return exists (
    select 1
      from public.accounts_memberships m
      join public.account_custom_roles r
        on r.account_id = m.account_id
       and r.role_name = m.account_role
      join public.account_role_permissions p
        on p.account_id = r.account_id
       and p.role_name = r.role_name
     where m.user_id = p_user_id
       and m.account_id = p_account_id
       and r.is_active is true
       and p.permission = p_permission
  );
end;
$$;

revoke all on function public.has_custom_permission(uuid, uuid, public.app_permissions) from public, anon;
grant execute on function public.has_custom_permission(uuid, uuid, public.app_permissions) to authenticated, service_role;
