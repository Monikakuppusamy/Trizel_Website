-- dom179 · custom role names cannot match a system role, and a custom role can only carry permissions its author holds.
--
-- ═════════════════════════════════════════════════════════════════════════════════════════════
-- WHAT A CUSTOM ROLE IS, read from the tree on 15 Nov 2026. 20250109000003_custom_roles_system.sql creates
-- public.account_custom_roles (one row per account and role_name) and public.account_role_permissions (the permissions
-- attached to it, keyed on account_id, role_name and permission, with a foreign key to the role). public.has_permission
-- answers from public.role_permissions for a seat's system role, and then asks public.has_custom_permission, which matches
-- the seat's account_role against account_role_permissions.role_name on the same account. A seat's account_role is a
-- foreign key to public.roles(name), so rules 1 and 4 below keep the custom role names apart from that catalogue. Both
-- tables' write policies ask for roles.manage on the row's account and nothing else; the server action
-- (settings/roles/_lib/server/role-actions.ts) adds a name check of its own. The rules below hold in the database
-- itself, whichever path a signed-in caller's write takes.
--
-- HOW NAMES ARE COMPARED (public.trz_role_name_key). Both sides are normalised at compare time and the stored value is
-- never changed. The key is lower(name), then every character in the POSIX [[:space:]] class and the listed Unicode
-- code points removed: U+00A0, U+1680, U+180E, U+2000 to U+200D, U+2028, U+2029, U+202F, U+205F, U+2060, U+3000 and
-- U+FEFF. lower() follows the database's LC_CTYPE: under C (the clean room) it folds ASCII letters only, under a UTF-8
-- locale it also folds other letters. Nothing else is normalised: hyphens, underscores, punctuation and look-alike
-- letters from other scripts are compared as they are. For signed-in callers rule 1a makes that moot for new names.
--
-- THE RULES NOW, for a write running as a signed-in caller (current_user authenticated or anon):
--   1. NAME. A custom role's role_name may not match any name in public.roles under the key above. It is asked on
--      INSERT, and on an UPDATE that changes role_name. It is also asked of account_role_permissions.role_name on INSERT
--      and on an UPDATE that changes role_name or permission, so no permission can be attached to a custom role that
--      carries a system role's name, including one written before this file.
--   1a. SHAPE. A new or renamed custom role's role_name must match ^[a-z0-9_]+$, the shape the settings screen already
--      requires. Seats and permission rows match role names by exact text, so a name the screen could not have produced
--      is refused rather than compared. Rows already present keep their names and can still be updated.
--   2. HOLD. A permission attached to a custom role (account_role_permissions INSERT, or an UPDATE that changes
--      role_name or permission) must be one the caller holds on that same account, as public.has_permission answers it
--      for (select auth.uid()). A caller with no auth.uid() is refused outright.
--   3. STAY. A signed-in caller may not move a row of either table to another account (an UPDATE that changes
--      account_id is refused). Within one account, a rename of a custom role is held to rules 1 and 1a, and a permission
--      row pointed at another role or permission is held to rules 1 and 2, exactly as an INSERT is.
-- A DELETE is not affected on either table: removing a role or a permission never widens what a seat holds.
--
-- AND FOR EVERY WRITER, migrations and service_role included:
--   4. CATALOGUE. A name added to public.roles (INSERT, or an UPDATE that changes name) may not match, under the same key,
--      any role_name in account_custom_roles or account_role_permissions on any account. Rules 1 to 3 are checked when a
--      custom role is written; this is the other side, so a custom role can never start answering for seats because a
--      system role of its name appeared later. The trigger function is SECURITY DEFINER, owned like the tables, so it
--      reads every account's rows whoever inserts. A future migration that deliberately adds a system role whose name
--      some account already uses for a custom role resolves those custom roles first (a decision about data, recorded
--      in that migration), or, if it must, wraps its INSERT in
--        alter table public.roles disable trigger trz_system_role_name_guard_trg; ... enable trigger ...;
--      in the same file, where review can see it.
--
-- WHY NO FURTHER LIST OF PERMISSIONS THAT MAY NEVER BE ATTACHED. Rule 2 bounds what a custom role carries to what its
-- author already holds on the account, so attaching roles.manage, members.manage or invites.manage hands on nothing the
-- author could not already do, and a later holder can in turn only hand on what they hold. The platform's super-admin
-- authority is a session claim read by public.is_super_admin, not a member of public.app_permissions, so it cannot be
-- attached at all. A refusal list would add no bound that rule 2 does not already give, and would refuse an owner
-- building an administrative custom role.
--
-- WHO IS BOUND BY RULES 1 TO 3, BY ROLE NAME. Like dom174's trz_protect_account_type and dom178's
-- trz_partner_invitation_issue_token, both trigger functions read current_user, the role the write runs as, and bind
-- authenticated and anon. They are SECURITY INVOKER so that current_user is the caller's role. service_role (the
-- application's admin client), the table owner, a migration and a SECURITY DEFINER function running as its owner are not
-- bound, and a service-role path that writes these tables from a caller's input must apply the same rules itself. On 15
-- Nov 2026 no SECURITY DEFINER function writes either table (the only definer function that reads them is
-- has_custom_permission, which writes nothing).
--
-- WHY TRIGGERS AND NOT CONSTRAINTS. A CHECK cannot read another table or the caller's permissions. A trigger applies to
-- new writes only, so rows already present are left exactly as they are: this file changes no row, and a row that
-- already breaks rule 1, 1a or 2 stays until someone decides what to do with it. The clean room holds no custom role rows.
--
-- THIS FILE'S REVERSE (generated). It drops the three triggers and the five functions, which puts public.roles and
-- both custom role tables back exactly as 20250109000003, 20260419053813 and dom174 left them.
--
-- NOT IN THIS FILE. Further changes to public.has_custom_permission are tracked separately.

-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- 1 · the key role names are compared by, and does a name match a system role
-- ─────────────────────────────────────────────────────────────────────────────────────────────
create or replace function public.trz_role_name_key(p_name text)
returns text
language sql
immutable
security invoker
set search_path = ''
as $$
  -- See "HOW NAMES ARE COMPARED" in the file header: lower(), then the POSIX space class and the listed code points removed.
  select regexp_replace(lower(p_name), '[[:space:]\u00a0\u1680\u180e\u2000-\u200d\u2028\u2029\u202f\u205f\u2060\u3000\ufeff]', '', 'g');
$$;

comment on function public.trz_role_name_key(text) is
  'dom179. The key role names are compared by: lower(name) with the POSIX space class and U+00A0, U+1680, U+180E, U+2000 to U+200D, U+2028, U+2029, U+202F, U+205F, U+2060, U+3000 and U+FEFF removed. Applied at compare time only; stored names are never changed.';

revoke all on function public.trz_role_name_key(text) from public, anon;
grant execute on function public.trz_role_name_key(text) to authenticated, service_role;

create or replace function public.trz_matches_system_role_name(p_name text)
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  -- Both sides through the same key. public.roles is readable by every signed-in caller (roles_read, using true), so the
  -- invoker sees the whole catalogue.
  select exists (
    select 1
      from public.roles r
     where public.trz_role_name_key(r.name) = public.trz_role_name_key(p_name)
  );
$$;

comment on function public.trz_matches_system_role_name(text) is
  'dom179. True when the name matches a name in public.roles under public.trz_role_name_key, applied to both sides. Used by the custom role triggers; the stored names are never changed.';

revoke all on function public.trz_matches_system_role_name(text) from public, anon;
grant execute on function public.trz_matches_system_role_name(text) to authenticated, service_role;

-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- 2 · public.account_custom_roles: rules 1, 1a and 3
-- ─────────────────────────────────────────────────────────────────────────────────────────────
create or replace function public.trz_custom_role_guard()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  -- Signed-in callers only, by role name (see the file header).
  if current_user not in ('authenticated', 'anon') then
    return new;
  end if;

  if (select auth.uid()) is null then
    raise exception using errcode = '42501',
      message = 'A custom role can only be written by a signed-in member of the account.';
  end if;

  if tg_op = 'UPDATE' and new.account_id is distinct from old.account_id then
    raise exception using errcode = '42501',
      message = 'A custom role stays on the account it was created on.';
  end if;

  if tg_op = 'INSERT' or new.role_name is distinct from old.role_name then
    if new.role_name is null or new.role_name !~ '^[a-z0-9_]+$' then
      raise exception using errcode = '42501',
        message = 'A custom role name may use only lower-case letters a to z, digits and underscores.';
    end if;
    if public.trz_matches_system_role_name(new.role_name) then
      raise exception using errcode = '42501',
        message = format('A custom role cannot be named %L: that name belongs to a system role.', new.role_name);
    end if;
  end if;

  return new;
end $$;

comment on function public.trz_custom_role_guard() is
  'dom179. BEFORE INSERT OR UPDATE on public.account_custom_roles, for writes running as authenticated or anon: on INSERT or a rename the role_name must match ^[a-z0-9_]+$ and may not match a system role (trz_matches_system_role_name), and account_id may not change. service_role, the table owner and definer functions running as their owner are not bound.';

revoke all on function public.trz_custom_role_guard() from public, anon, authenticated;

drop trigger if exists trz_custom_role_guard_trg on public.account_custom_roles;
create trigger trz_custom_role_guard_trg
  before insert or update on public.account_custom_roles
  for each row
  execute function public.trz_custom_role_guard();

-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- 3 · public.account_role_permissions: rules 1, 2 and 3
-- ─────────────────────────────────────────────────────────────────────────────────────────────
create or replace function public.trz_custom_role_permission_guard()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  -- Signed-in callers only, by role name (see the file header).
  if current_user not in ('authenticated', 'anon') then
    return new;
  end if;

  if (select auth.uid()) is null then
    raise exception using errcode = '42501',
      message = 'A custom role''s permissions can only be written by a signed-in member of the account.';
  end if;

  if tg_op = 'UPDATE' and new.account_id is distinct from old.account_id then
    raise exception using errcode = '42501',
      message = 'A custom role''s permission stays on the account it was attached on.';
  end if;

  -- An UPDATE that leaves the role and the permission as they were attaches nothing new.
  if tg_op = 'UPDATE'
     and new.role_name is not distinct from old.role_name
     and new.permission is not distinct from old.permission then
    return new;
  end if;

  if public.trz_matches_system_role_name(new.role_name) then
    raise exception using errcode = '42501',
      message = format('A permission cannot be attached to %L: that name belongs to a system role.', new.role_name);
  end if;

  if not coalesce(public.has_permission((select auth.uid()), new.account_id, new.permission), false) then
    raise exception using errcode = '42501',
      message = format('A custom role can only carry permissions you hold on this account, and you do not hold %s.', new.permission);
  end if;

  return new;
end $$;

comment on function public.trz_custom_role_permission_guard() is
  'dom179. BEFORE INSERT OR UPDATE on public.account_role_permissions, for writes running as authenticated or anon: on INSERT, or an UPDATE that changes role_name or permission, the role_name may not match a system role and the caller must hold the permission on that account (public.has_permission); account_id may not change. service_role, the table owner and definer functions running as their owner are not bound.';

revoke all on function public.trz_custom_role_permission_guard() from public, anon, authenticated;

drop trigger if exists trz_custom_role_permission_guard_trg on public.account_role_permissions;
create trigger trz_custom_role_permission_guard_trg
  before insert or update on public.account_role_permissions
  for each row
  execute function public.trz_custom_role_permission_guard();

-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- 4 · public.roles: a system role name may not match a custom role name, for every writer
-- ─────────────────────────────────────────────────────────────────────────────────────────────
create or replace function public.trz_system_role_name_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Every writer, by design: migrations, the table owner and service_role included. SECURITY DEFINER so the two
  -- custom role tables are read in full whoever inserts; it reads and raises, and writes nothing.
  if tg_op = 'INSERT' or new.name is distinct from old.name then
    if exists (select 1 from public.account_custom_roles c
                where public.trz_role_name_key(c.role_name) = public.trz_role_name_key(new.name))
       or exists (select 1 from public.account_role_permissions p
                   where public.trz_role_name_key(p.role_name) = public.trz_role_name_key(new.name)) then
      raise exception using errcode = '23505',
        message = format('A system role cannot be named %L: an account already uses that name for a custom role. Resolve those custom roles first.', new.name);
    end if;
  end if;
  return new;
end $$;

comment on function public.trz_system_role_name_guard() is
  'dom179. BEFORE INSERT OR UPDATE OF name on public.roles, for every writer: the name may not match, under public.trz_role_name_key, any role_name in public.account_custom_roles or public.account_role_permissions. SECURITY DEFINER so every account''s rows are read; it writes nothing. A deliberate exception disables trz_system_role_name_guard_trg around its INSERT in the same migration.';

revoke all on function public.trz_system_role_name_guard() from public, anon, authenticated;

drop trigger if exists trz_system_role_name_guard_trg on public.roles;
create trigger trz_system_role_name_guard_trg
  before insert or update of name on public.roles
  for each row
  execute function public.trz_system_role_name_guard();
