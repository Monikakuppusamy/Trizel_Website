-- 075 · TRZ-CFG · AT-PLTX-008 · only a management seat may CHANGE configuration, and every
--                               change records who made it.
--
-- MEASURED BEFORE THIS FILE EXISTED, on a clean-room database with RLS in force. `tenant_config`
-- (migration 002) carries the four-verb isolation template and nothing else:
--     using (account_id = (select auth.uid()) or public.has_role_on_account(account_id))
-- on select, insert, update AND delete. `has_role_on_account` is true for ANY membership. So the
-- driver `ravi`, from a handset, could
--     update public.tenant_config set value='"BLIS/XX/{yy}/{seq6}"' where key='lr.number_format'
-- and change the format of every LR number the tenant issues from then on; or set
-- `volumetric_divisor.AIR_A2A` to 1 and move every chargeable weight in the tenant; or rewrite the
-- supplier GSTIN that goes on the tax invoice. Migration 064 closed the equivalent hole for cost
-- and GP ROWS. It did not touch this table, and configuration is the row that decides what all the
-- other rows mean.
--
-- THE SHAPE, copied from 064 because it is the one that does not disturb another lane's work.
-- Every policy below is `as restrictive`, so it ANDs onto 002's permissive four rather than
-- replacing them: the tenant check still decides which account's rows are in scope, and this
-- decides whether the caller may WRITE one at all. `to authenticated` only, so the SECURITY
-- DEFINER seed functions (seed_default_tenant_config, seed_default_finance_config,
-- seed_default_supplier_identity in 076) and the service_role outbox are untouched.
--
-- SELECT IS DELIBERATELY NOT GATED, and this is the decision in the file worth arguing with.
-- Configuration is READ under every seat in the product, by design:
--   packages/demo-api/server.ts:164        the mobile engine resolves volumetric_divisor.* as the
--                                          DRIVER, to recompute a chargeable weight at the door
--   packages/demo-api/routes/ops.ts:85     the ops desktop resolves lr.number_format
--   packages/domain/src/documentService.ts the document generator resolves supplier.* as whoever
--                                          holds documents.generate
--   packages/domain/src/rateCardService.ts the rate resolver, tenantContext.ts, outboxProcessor.ts
-- Gating SELECT on `settings.manage` would mean a driver cannot compute a weight, which is not a
-- security improvement, it is an outage. Nothing in `tenant_config` is a secret: no credential, no
-- token, no key material lives here (SECRETS.md is where those go), and the supplier GSTIN is
-- printed on every invoice the tenant sends. What is dangerous about configuration is CHANGING it,
-- and that is exactly what this gates.
-- The cross-account half is unchanged and still the permissive policy's job: account A's seats
-- read none of account B's config. migrations/tests/cfg_tenant_settings.test.sql asserts both
-- halves - ISO-* for the account boundary, WR-* for this gate.

-- ── who holds it, and who deliberately does not ──────────────────────────────────────────────
-- THREE roles. `owner` because a tenant whose own owner cannot configure it is a tenant we
-- administer; `lsp_owner` for the same reason on an LSP account; `lsp_management`, the domestic
-- management role migration 061 created, because that is the seat the client's brief §21 describes
-- as running the business.
--
-- NOT `lsp_operations_manager` and NOT `lsp_account_manager`, both of which hold the older
-- `settings.manage`. The ops desk creates shipments, edits rate cards and manages notification
-- recipients; none of that is the same act as changing the LR number format the whole tenant
-- numbers off, or the GSTIN on its invoices. Reversible in one row if Broekman says the supervisor
-- seat should hold it - which is a decision about the seat, not a change to this module.
--
-- NOT `member`, NOT `vendor`, NOT `subcontractor`. This is the whole reason 074 exists.
insert into public.role_permissions (role, permission) values
  ('owner',          'tenant_settings.manage'),
  ('lsp_owner',      'tenant_settings.manage'),
  ('lsp_management', 'tenant_settings.manage')
on conflict (role, permission) do nothing;

alter table public.tenant_config enable row level security;

drop policy if exists "tenant_config_insert_needs_tenant_settings_manage" on public.tenant_config;
create policy "tenant_config_insert_needs_tenant_settings_manage" on public.tenant_config
  as restrictive for insert to authenticated
  with check ((select public.trz_may_see(account_id, array['tenant_settings.manage'])));

drop policy if exists "tenant_config_update_needs_tenant_settings_manage" on public.tenant_config;
create policy "tenant_config_update_needs_tenant_settings_manage" on public.tenant_config
  as restrictive for update to authenticated
  using ((select public.trz_may_see(account_id, array['tenant_settings.manage'])))
  with check ((select public.trz_may_see(account_id, array['tenant_settings.manage'])));

drop policy if exists "tenant_config_delete_needs_tenant_settings_manage" on public.tenant_config;
create policy "tenant_config_delete_needs_tenant_settings_manage" on public.tenant_config
  as restrictive for delete to authenticated
  using ((select public.trz_may_see(account_id, array['tenant_settings.manage'])));

comment on table public.tenant_config is
  'Account-scoped key/value configuration store (AT-PLTX-006 / PLT-07). Readable by any seat on the account (every service resolves config under the caller''s own session); WRITABLE only by a seat holding tenant_settings.manage (AT-PLTX-008, migrations 074-075).';

-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- AND EVERY CHANGE RECORDS WHO MADE IT.
-- ─────────────────────────────────────────────────────────────────────────────────────────────
--
-- MEASURED BEFORE THIS FILE EXISTED. `public.tenant_config` (migration 002) carries
-- `updated_by uuid references auth.users(id)` and `updated_at timestamptz not null default now()`.
-- The default fires on INSERT only. Nothing in the build ever wrote either column: every writer is
-- a seed function or a test, and each one either omits `updated_at` or sets it by hand
--     update public.tenant_config set value=$3::jsonb, updated_at=now() where ...
-- (packages/demo-api/opsDesktop.integration.test.ts:519, demoApi.integration.test.ts:155). So
-- `updated_by` is NULL on every row in the demo tenant, and `updated_at` on an updated row is
-- whatever the writer remembered.
--
-- A settings screen that says "changed by X on Y" off those columns would be printing a guess.
-- Rather than ask every future caller to remember, the table stamps itself.
--
-- WHY A TRIGGER AND NOT A DEFAULT. `default now()` cannot fire on UPDATE, and there is no
-- `default auth.uid()` on this table (nor should there be: an INSERT by a seed function running as
-- postgres has no auth.uid(), and a NULL there is honest). The trigger sets both on both verbs and
-- COALESCEs the actor, so a service-role or superuser write leaves the previous actor rather than
-- blanking it - migrations and seeds are not people.
--
-- WHAT IT DELIBERATELY DOES NOT DO. It keeps no history. One row per (account_id, key) is the
-- table's shape (tenant_config_account_key_unique) and a second table of prior values is a bigger
-- decision than this lane owns. `updated_by` / `updated_at` answer "who last touched this", which
-- is the question a settings screen asks.

create or replace function public.trz_stamp_tenant_config()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  -- clock_timestamp(), not now(). `now()` is the TRANSACTION timestamp, so two rows written in one
  -- transaction carry the same instant and a settings screen showing "changed at" would say the
  -- same thing about a row seeded at the start and a row a person edited at the end. The pgTAP
  -- suite is what forced this: AUD-04 ("updated_at moved on the row that changed") failed with
  -- have '2026-08-23 14:47:59.523436+05:30' > want '2026-08-23 14:47:59.523436+05:30' - the same
  -- value on both sides, because pgTAP runs inside one transaction. An audit stamp answers when the
  -- row changed, not when the statement's transaction opened.
  new.updated_at := clock_timestamp();
  -- auth.uid() is NULL for postgres/service_role writes (migrations, seed functions, the outbox).
  -- On UPDATE keep whoever last set it rather than erasing a real person with a NULL.
  new.updated_by := coalesce((select auth.uid()),
                             case when tg_op = 'UPDATE' then old.updated_by else null end);
  return new;
end $$;

comment on function public.trz_stamp_tenant_config() is
  'AT-PLTX-008 · stamps tenant_config.updated_at/updated_by on every insert and update, with clock_timestamp() so two rows written in one transaction are distinguishable. auth.uid() is NULL for postgres and service_role writes, so an UPDATE keeps the previous actor instead of blanking it: a migration is not a person.';

drop trigger if exists trz_tenant_config_stamp_trg on public.tenant_config;
create trigger trz_tenant_config_stamp_trg
  before insert or update on public.tenant_config
  for each row execute function public.trz_stamp_tenant_config();

-- The screen reads "who last changed this" as a NAME, not a uuid. accounts.name is the platform's
-- own display name for a personal account (Makerkit creates one per user, id = user_id), which is
-- the only user-facing label reachable from public without touching auth.users.
create or replace function public.trz_config_actor(p_user uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case
           when p_user is null then null
           else coalesce((select a.name from public.accounts a
                           where a.id = p_user and a.is_personal_account),
                         (select fp.display_name from public.field_personas fp
                           where fp.user_id = p_user limit 1))
         end;
$$;
comment on function public.trz_config_actor(uuid) is
  'AT-PLTX-008 · a display name for a tenant_config.updated_by uuid: the personal account name, falling back to the field persona. NULL for a write with no auth.uid() (a migration or a seed), which the screen shows as "system".';
revoke all on function public.trz_config_actor(uuid) from public;
grant execute on function public.trz_config_actor(uuid) to authenticated, service_role;
