-- dom181 · an active custom role carries only permissions its writer holds, and public.has_custom_permission refuses a signed-in database role that carries no user id.
--
-- ═════════════════════════════════════════════════════════════════════════════════════════════
-- WHAT THE DATABASE DOES NOW, for two things.
--
-- 1 · AN ACTIVE CUSTOM ROLE. dom179 makes a signed-in caller attach to a custom role only permissions the caller holds on the
-- account (trz_custom_role_permission_guard, on public.account_role_permissions). A role's permission rows and its is_active
-- flag are separate, and a permission row is tied to a role by its name, so a role can come to be active and carry
-- permissions without any permission row being written by the caller: it is switched on after being off, or a name moves
-- onto permission rows that already exist. For a write running as a signed-in caller (current_user authenticated or anon), a
-- statement may not END with an active row of public.account_custom_roles that is new, or has just been switched on
-- (is_active changed from false or NULL to true), or has just been renamed (role_name changed), when
--   (a) its name matches a system role under public.trz_matches_system_role_name (dom179's helper, so the comparison is the
--       one dom179 uses), or
--   (b) its name carries, in public.account_role_permissions on that account, a permission the caller does not hold, or
--   (c) the row cannot be read back by the caller when the statement ends, or
--   (d) the transaction is not READ COMMITTED.
-- A row that was already active under the same name is not asked again, so editing its other columns, switching it off, or
-- setting true on a role that is already true are not affected. "Holds" is judged exactly as dom179 judges it:
-- coalesce(public.has_permission(auth.uid(), account_id, permission), false). dom179 has no helper for that expression, so it
-- is written here rather than a second definition invented. The refusal is SQLSTATE 42501 and says which of (a) to (c) applies;
-- for (b) it names the first permission the caller does not hold.
--   WHY (a). A seat's account_role is a foreign key to public.roles(name), so a seat can only be on a role whose name is in
--   that catalogue. A custom role under such a name would be the very role that gives a seated caller their permissions, and
--   a caller judged by it would be vouching for itself. dom179 already refuses to create or rename a custom role into a
--   system role's name; this refuses to switch one on, so an older row of that name stays off. A custom role under any other
--   name has no seat, so the permissions the caller holds are never the ones being judged.
--   WHY AN AFTER TRIGGER. The key from public.account_role_permissions to public.account_custom_roles is on
--   (account_id, role_name) with no action on update, and Postgres checks it at the end of the statement. One statement can
--   therefore rename an off role carrying permissions and, in the same statement, give another row the name it left: the
--   key is satisfied and the new holder of the name carries the permissions. This covers an UPDATE that swaps two names, an
--   INSERT of the name together with a rename of the old row, and an INSERT ... ON CONFLICT DO UPDATE whose update swaps
--   names. The check is therefore made by an AFTER ROW trigger, which Postgres runs once the whole statement has been
--   applied, so it reads the rows as the statement leaves them and the order of rows inside the statement cannot matter. The
--   trigger is an ordinary one, not a constraint trigger, so a caller cannot defer it with SET CONSTRAINTS.
--   WHY THE ROW IS READ BACK AND LOCKED. The trigger runs as the caller, so it reads the role and its permission rows as the
--   caller sees them. One statement can remove the caller's own seat as it ends (a data-modifying WITH), after which the
--   caller can see neither the role nor, with it, its permission rows; the row then cannot be read back and the write is
--   refused (c). Before judging, the trigger locks the role row FOR UPDATE, which conflicts with the KEY SHARE lock that
--   another session's insert of a permission row takes on the role it names: a permission row attached by a session that has
--   not committed yet is waited for, and so is a permission row another session is moving onto the role (that also takes
--   KEY SHARE on the role row). A permission row that another session is changing in place (its permission column, which is
--   part of the row's unique key, so that update takes a stronger lock on the row) is not stopped by the role row lock, so
--   the trigger also locks the role's permission rows FOR KEY SHARE, which does conflict with it. In a READ COMMITTED
--   transaction the permission rows are then read in a fresh statement, so a change that commits while this write waits is
--   seen. Without that lock a non-key update of the role row (switching it on)
--   does not wait for such an insert, and the role could end active carrying a permission row the switching caller never
--   saw. Under REPEATABLE READ or SERIALIZABLE the permission rows would be read with a snapshot taken before the wait and
--   would not show it, so a signed-in write that makes a role active (new, switched on or renamed) is refused unless its
--   transaction is READ COMMITTED, the default level (rule (d)). No function callable by a signed-in caller reads a role
--   row on the caller's behalf without row-level security.
--   Two sessions that each wait for the other can deadlock; Postgres aborts one with an error, which refuses its write. The
--   lock needs UPDATE on the table, which a caller allowed to write a role holds; a caller without it is refused with a
--   permission error.
--   Not changed: an update that leaves an already active role under the same name, a write by the table owner, service_role
--   or a definer function running as its owner, and DELETE. A permission row written on its own (INSERT, or an UPDATE of
--   role_name or permission) is held to the hold rule by dom179, so pointing a permission row at another role is not a
--   route round this one. A role row that is deleted takes its permission rows with it (ON DELETE CASCADE), so a new role of
--   the same name starts empty. A caller with no auth.uid() never reaches the trigger: dom179's trigger on the same table
--   refuses that write first, and should it be reached, has_permission is false for a null user and (b) refuses.
--
-- 2 · public.has_custom_permission FOR A SIGNED-IN DATABASE ROLE WITH NO USER ID. dom180 makes the function answer a signed-in
-- caller (auth.uid() not null) only about themself. When the request runs as the authenticated or anon database role and
-- carries no user id (auth.uid() is null), the answer is false, for whichever p_user_id is asked about. Unchanged: a call
-- with no signed-in database role and no user id (the table owner, a migration, a scheduled job), a call as service_role, and
-- a signed-in caller asking about themself. Signature, SECURITY DEFINER, search_path '', STABLE, the grants, the
-- never-NULL answer and the is_active-is-true rule are as dom180 sets them, and the body still reads auth.uid().
--   WHICH SIGNAL. Inside a SECURITY DEFINER function current_user is the function's owner, so it cannot say which role the
--   request runs as, and auth.role() reads a request claim the session itself can set. The role the session was switched to
--   (current_setting('role')) is still the request's role in a definer function, and a session cannot set it to a role it
--   may not take. It reads 'none' when no role has been switched to, and then the role the session logged in as
--   (session_user) is the one that applies. So the signal is coalesce(nullif(current_setting('role', true), 'none'),
--   session_user).
--
-- WHO IS BOUND BY RULE 1. Like dom179's two triggers, the trigger function is SECURITY INVOKER and reads current_user, so it
-- binds writes running as authenticated and anon.
--
-- NOT IN THIS FILE. No row is changed. No other trigger, function or policy is touched, and no grant changes.
--
-- THIS FILE'S REVERSE (generated). It drops the trigger and its function, so an active role is no longer asked about the
-- hold rule. It does not put public.has_custom_permission back to its dom180 body: like the reverse of every file that
-- re-defines a function an earlier migration owns, it declares the function as left alone, and the body stays as this file
-- leaves it until dom180's or a later file's definition is applied again.

-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- 1 · public.account_custom_roles: an active role carries only permissions its writer holds, judged as the statement ends
-- ─────────────────────────────────────────────────────────────────────────────────────────────
create or replace function public.trz_custom_role_active_permission_guard()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_account uuid;
  v_role text;
  v_active boolean;
  v_unheld text;
begin
  -- Signed-in callers only, by role name (see the file header).
  if current_user not in ('authenticated', 'anon') then
    return new;
  end if;

  -- Only a row that is new, switched on or renamed is asked. An update that leaves an active role under its name is not.
  if tg_op = 'UPDATE'
     and old.is_active is not distinct from true
     and new.role_name is not distinct from old.role_name then
    return new;
  end if;

  -- The row as the statement left it, read back by the caller and locked FOR UPDATE, which waits for a session that is
  -- attaching a permission row to it and has not committed yet.
  select r.account_id, r.role_name, r.is_active
    into v_account, v_role, v_active
    from public.account_custom_roles r
   where r.id = new.id
     for update;

  if not found then
    raise exception using errcode = '42501',
      message = 'This custom role could not be read back after the write, so the write was refused.';
  end if;

  -- A role that is not active is not asked.
  if v_active is not true then
    return new;
  end if;

  -- The permission rows are read below with a fresh snapshot, which only READ COMMITTED gives (see the file header).
  if current_setting('transaction_isolation') <> 'read committed' then
    raise exception using errcode = '42501',
      message = 'A custom role can only be made active in a read committed transaction.';
  end if;

  if public.trz_matches_system_role_name(v_role) then
    raise exception using errcode = '42501',
      message = format('A custom role cannot be active under the name %L: that name belongs to a system role.', v_role);
  end if;

  -- A permission row that another session is changing in place holds a lock that FOR KEY SHARE waits for.
  perform 1
     from public.account_role_permissions p
    where p.account_id = v_account
      and p.role_name = v_role
      for key share;

  -- The first permission carried by that name that the caller does not hold, judged as dom179 judges an attach. A new
  -- statement, so a permission row committed while the locks above were waited for is seen.
  select p.permission::text
    into v_unheld
    from public.account_role_permissions p
   where p.account_id = v_account
     and p.role_name = v_role
     and not coalesce(public.has_permission((select auth.uid()), p.account_id, p.permission), false)
   order by p.permission::text
   limit 1;

  if v_unheld is not null then
    raise exception using errcode = '42501',
      message = format('A custom role can only be active while you hold every permission it carries, and you do not hold %s.', v_unheld);
  end if;

  return new;
end $$;

comment on function public.trz_custom_role_active_permission_guard() is
  'dom181. AFTER INSERT OR UPDATE ROW trigger on public.account_custom_roles, for writes running as authenticated or anon: a row that is new, switched on (is_active to true) or renamed is read back and locked, with its permission rows, as the statement ends, and the write is refused when the transaction is not read committed, when the row cannot be read back, when its name matches a system role (public.trz_matches_system_role_name), or when it is active and carries a permission the caller does not hold on the account (public.has_permission). service_role, the table owner and definer functions running as their owner are not bound.';

revoke all on function public.trz_custom_role_active_permission_guard() from public, anon, authenticated;

drop trigger if exists trz_custom_role_active_permission_guard_trg on public.account_custom_roles;
create trigger trz_custom_role_active_permission_guard_trg
  after insert or update on public.account_custom_roles
  for each row
  execute function public.trz_custom_role_active_permission_guard();

-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- 2 · public.has_custom_permission: a signed-in database role with no user id answers false
-- ─────────────────────────────────────────────────────────────────────────────────────────────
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
  -- The role the request runs as. current_user is the function's owner here, and auth.role() is a claim the session can set;
  -- the role switched to is neither (see the file header). 'none' means no role was switched to: the login role applies.
  v_request_role text := coalesce(nullif(current_setting('role', true), 'none'), session_user::text);
begin
  -- A signed-in database role holds no seat without a user id.
  if v_caller is null and v_request_role in ('authenticated', 'anon') then
    return false;
  end if;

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
