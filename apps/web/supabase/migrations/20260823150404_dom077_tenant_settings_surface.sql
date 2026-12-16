-- 077 · TRZ-CFG · AT-PLTX-008 · the server half of the tenant Settings screen.
--
-- Three functions, mirroring migration 065's shape for the other admin surfaces (read function,
-- write function, permission demanded inside the function so the caller gets a sentence rather
-- than an empty result). The screen is packages/ui-harness/src/admin/Settings.tsx; the routes are
-- packages/demo-api/routes/cfg.ts.
--
-- WHAT THIS FILE IS NOT. It is not a registry. The registry - which keys exist, what type each one
-- is, what it defaults to and what it is FOR - lives in packages/domain/src/configService.ts and
-- the per-module files that call `registerKey` (finConfig, docConfig, opsConfig, settingsConfig).
-- That is the extension point the ConfigService was built around: "a new client specific never
-- needs a migration or a release". Duplicating it here in SQL would create a second answer to the
-- same question, which is the failure the authorisation lane spent a whole wave undoing.
--
-- So the split is: SQL owns STORAGE and PERMISSION; TypeScript owns SCHEMA. The screen renders the
-- union - every registered key (typed, described, editable) and every stored key that is NOT
-- registered (shown, and flagged, because a value the product stores without declaring is worth
-- seeing). Neither side can hide a key the other knows about.

-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- 1 · THE READ
-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- SECURITY INVOKER: the rows come back under the caller's own policies, so migration 002's tenant
-- isolation is what decides which account's configuration is in scope - not this function's
-- argument. Passing another account's uuid returns nothing, and the permission check below refuses
-- first with a sentence. Both, on purpose: see routes/plt.ts on why the two layers are not
-- redundant.
create or replace function public.trz_tenant_settings(p_account uuid)
returns jsonb
language plpgsql
stable
security invoker
as $$
declare out jsonb;
begin
  if not public.trz_has_any(p_account, array['tenant_settings.manage']) then
    raise exception using errcode = '42501',
      message = 'You need tenant_settings.manage on this account to read or change its configuration. The account owner and the management role hold it (migration 075); settings.manage is NOT it - ten roles hold that one, including vendor and subcontractor.';
  end if;

  select jsonb_build_object(
    'account_id', p_account,
    'can_manage', true,
    'rows', coalesce((
      select jsonb_agg(jsonb_build_object(
               'key', c.key,
               'value', c.value,
               'updated_at', c.updated_at,
               'updated_by', c.updated_by,
               'updated_by_name', public.trz_config_actor(c.updated_by))
             order by c.key)
        from public.tenant_config c where c.account_id = p_account), '[]'::jsonb),
    -- The supplier block gets its own entry because it is the one group whose CORRECTNESS is a
    -- question and not just a value: the screen shows the banner verdict beside the fields.
    'supplier', public.trz_supplier_identity(p_account)
  ) into out;
  return out;
end $$;
comment on function public.trz_tenant_settings(uuid) is
  'AT-PLTX-008 · every stored configuration row for one account, with who last changed it, plus the supplier identity and its placeholder verdict. Refuses without tenant_settings.manage. SECURITY INVOKER, so migration 002''s tenant isolation decides the rows.';
grant execute on function public.trz_tenant_settings(uuid) to authenticated, service_role;

-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- 2 · THE WRITE
-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- Also SECURITY INVOKER, and that is the load-bearing choice in this file: migration 075's
-- restrictive policy is the authority, and this function cannot route around it. The explicit
-- check below only exists so an operator reads a sentence instead of
-- "new row violates row-level security policy". Delete the check and the write still fails.
create or replace function public.trz_set_tenant_config(p_account uuid, p_key text, p_value jsonb)
returns table (key text, value jsonb, updated_at timestamptz, updated_by_name text)
language plpgsql
security invoker
as $$
-- The OUT columns are named `key`, `value` and `updated_at` because that is what a caller wants to
-- read, and those are also column names on tenant_config - so `on conflict (account_id, key)` below
-- is ambiguous between the OUT parameter and the column, and Postgres says so:
--     ERROR: column reference "key" is ambiguous
-- Found by running the pgTAP suite, which is the point of writing it before believing the function.
-- `use_column` resolves a bare name to the column, which is what every reference in this body means.
#variable_conflict use_column
begin
  if not public.trz_has_any(p_account, array['tenant_settings.manage']) then
    raise exception using errcode = '42501',
      message = format('You need tenant_settings.manage on this account to change %L.', p_key);
  end if;
  if p_key is null or btrim(p_key) = '' or p_key <> btrim(p_key) or length(p_key) > 200 then
    raise exception using errcode = '23514',
      message = format('%L is not a configuration key: non-empty, no surrounding whitespace, at most 200 characters.', p_key);
  end if;
  if p_value is null then
    raise exception using errcode = '23514',
      message = format('A value is required for %L. To restore the registered default, remove the row (trz_unset_tenant_config) rather than storing null.', p_key);
  end if;
  -- The placeholder MARKER is not a setting. It records which identity the tenant shipped with, and
  -- trz_supplier_identity() compares the live values against it to decide the red banner. Editable
  -- from the settings screen, it would become the one-click way to clear the banner while still
  -- printing an invented GSTIN - the exact accident migration 076 exists to close. Change the
  -- IDENTITY; the marker stops matching on its own.
  if p_key = 'supplier.identity_placeholder' then
    raise exception using errcode = '42501',
      message = 'supplier.identity_placeholder records what this tenant shipped with and is not editable. Set the real supplier.gstin / supplier.pan / supplier.cin instead; the placeholder stops matching by itself.';
  end if;

  return query
  insert into public.tenant_config as t (account_id, key, value)
  values (p_account, p_key, p_value)
  on conflict (account_id, key) do update set value = excluded.value
  returning t.key, t.value, t.updated_at, public.trz_config_actor(t.updated_by);
end $$;
comment on function public.trz_set_tenant_config(uuid, text, jsonb) is
  'AT-PLTX-008 · set one configuration key for one account. Demands tenant_settings.manage for the message; migration 075''s restrictive policy is what actually refuses, and SECURITY INVOKER is what keeps that true. Refuses supplier.identity_placeholder, which is a record of what shipped, not a setting.';
grant execute on function public.trz_set_tenant_config(uuid, text, jsonb) to authenticated, service_role;

-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- 3 · THE UNSET
-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- "Use the default" is a real day-one answer for a second tenant, and the ConfigService already
-- distinguishes a STORED value from a registry default (`get` falls back, `getRequired` refuses).
-- Deleting the row is how a tenant says "whatever the product decided". A key read with
-- getRequired - lr.number_format, the divisors - will then fail loudly, which is correct and is
-- what the screen warns about before it removes one.
create or replace function public.trz_unset_tenant_config(p_account uuid, p_key text)
returns boolean
language plpgsql
security invoker
as $$
declare v_removed integer;
begin
  if not public.trz_has_any(p_account, array['tenant_settings.manage']) then
    raise exception using errcode = '42501',
      message = format('You need tenant_settings.manage on this account to remove %L.', p_key);
  end if;
  if p_key = 'supplier.identity_placeholder' then
    raise exception using errcode = '42501',
      message = 'supplier.identity_placeholder records what this tenant shipped with and is not removable. Removing it would clear the red banner without changing a single invented number.';
  end if;

  delete from public.tenant_config where account_id = p_account and key = p_key;
  get diagnostics v_removed = row_count;
  return v_removed > 0;
end $$;
comment on function public.trz_unset_tenant_config(uuid, text) is
  'AT-PLTX-008 · remove one configuration row so the registered default applies again. Returns whether a row was removed. Same permission and the same refusal on the placeholder marker as trz_set_tenant_config.';
grant execute on function public.trz_unset_tenant_config(uuid, text) to authenticated, service_role;

-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- 4 · THE WRITE-PATH REGISTRY · AT-PLT-015
-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- Migration 063 records every route this system serves with the permission it needs, and
-- packages/domain/tests/pltNegativePaths.integration.test.ts derives the same set from the SOURCE
-- and fails when the two disagree, in BOTH directions. It caught these four the first time this
-- lane ran the clean-room, which is the census doing exactly its job: a route landed and the
-- registry did not know about it.
--
-- The rows go here rather than in a new migration because 077 > 063 (SESSIONS.md rule 9: only
-- reference a LOWER range) and because a route's registration belongs beside the functions it
-- calls, not in a file of its own.
--
-- `personas_today` is EMPTY for all four, and that is a statement, not an omission: these routes
-- have no persona gate at all. They gate on `settings.manage`, a PERMISSION, which is what
-- migration 061 made possible and what every route written after it should do. The persona-vs-
-- permission agreement assertion only runs on rows with a command, so nothing here is exempted
-- from a check it should face.
insert into public.trz_write_paths (path_key, method, command, surface, audience, is_write, required_permissions, personas_today, note) values
('/cfg/*',                 '*',     '','admin','staff',true, '{tenant_settings.manage}','{}',
  'Prefix guard for the tenant Settings surface. Every path below is management-only (tenant_settings.manage, migration 074).'),
('/cfg/settings',          'GET',   '','admin','staff',false,'{tenant_settings.manage}','{}',
  'AT-PLTX-008 · every registered configuration key with its stored value, grouped, plus every stored key no module registered. Refused without tenant_settings.manage by public.trz_tenant_settings itself.'),
('/cfg/settings',          'POST',  '','admin','staff',true, '{tenant_settings.manage}','{}',
  'AT-PLTX-008 · set one key. The value is parsed by the key''s own registered parser before SQL sees it; an unregistered key cannot be created through this route at all.'),
('/cfg/settings',          'DELETE','','admin','staff',true, '{tenant_settings.manage}','{}',
  'AT-PLTX-008 · remove one key so the registered default applies again. Warns first for a key read with getRequired, which does not fall back.'),
('/cfg/supplier-identity', 'GET',   '','documents','staff',false,'{}','{}',
  'AT-PLTX-008 · the supplier block and whether a generated document still carries the placeholder banner. Deliberately NOT tenant_settings.manage: this is what the document generator asks, and it runs as whoever holds documents.generate.')
on conflict (path_key, method, command) do nothing;
