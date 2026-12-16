-- =============================================================================================
-- AT-PLT-005 · the reusable cross-tenant RLS harness
-- =============================================================================================
-- Seventeen pgTAP suites each hand-roll the same two-account setup. That is 682 assertions of real
-- value and a great deal of duplication, and it means a NEW table's isolation test is written from
-- scratch every time - which is exactly the moment someone forgets a policy. This file is the
-- setup, the role switching and the four isolation claims, written once.
--
-- ── HOW TO USE IT ────────────────────────────────────────────────────────────────────────────
--
--   BEGIN;
--   create extension if not exists "basejump-supabase_test_helpers";
--   \ir ../testlib/rls_harness.sql            -- \ir, so it resolves relative to THIS file, not cwd
--   select plan(4);
--
--   select trz_rls.two_tenants('mine');       -- users mine_a / mine_b, personal accounts
--   set local role postgres;
--   insert into public.my_table (account_id, ...) values (trz_rls.account('mine','a'), ...);
--
--   select trz_rls.act_as('mine','a');
--   select * from trz_rls.control('mine', array['public.my_table']);        -- 1 assertion
--   select trz_rls.act_as('mine','b');
--   select * from trz_rls.reads_nothing('mine', array['public.my_table']);  -- 1 assertion
--   select * from trz_rls.cannot_write('mine', array['public.my_table']);   -- 1 assertion
--   select * from trz_rls.structural(array['public.my_table']);             -- 1 assertion
--
--   select * from finish();
--   ROLLBACK;
--
-- A new table's isolation test is four lines. It was a page.
--
-- ── ONE ASSERTION PER RELATION PER FAMILY, AND WHY THAT SHAPE ────────────────────────────────
-- The families are separate functions rather than one `isolation()` that emits five lines, because
-- pgTAP's plan is a number a human writes down. A suite that says `plan(8)` must be able to reach
-- exactly 8, and it can only do that if it chooses which families it wants. Every function below
-- emits EXACTLY `cardinality(p_relations)` TAP lines, so the arithmetic is `families x relations`
-- and never a surprise. (`cleanroom-verify.sh` fails a suite whose ok-count differs from its plan,
-- so a harness that emitted a variable number of lines would be a rule-12 defect of its own.)
--
-- ── THE CONTROL IS NOT OPTIONAL ──────────────────────────────────────────────────────────────
-- `control()` runs as tenant A and asserts the relation returns AT LEAST ONE ROW. A cross-tenant
-- suite whose fixtures silently failed to insert anything reports "B sees zero rows" and passes,
-- from an empty table, for ever. That is the shape of every finding in nerv/SESSIONS.md rule 12,
-- and it is why `reads_nothing()` REFUSES to run for a relation `control()` has not seen a row in:
-- the harness will not let a suite claim absence without first proving presence.
--
-- ── THE FORGED WRITE IS A VERBATIM COPY, AND THAT IS MEASURED, NOT ASSUMED ───────────────────
-- `cannot_write()` re-inserts, as tenant B, the EXACT row `control()` saw as tenant A - same
-- primary key and all. That works because PostgreSQL evaluates an RLS `WITH CHECK` violation
-- BEFORE index maintenance, so the answer is 42501 (insufficient_privilege) and not 23505
-- (unique_violation). Verified directly against this schema before the harness relied on it:
--
--     as another tenant:  insert into public.tenant_config
--                           select * from jsonb_populate_record(null::public.tenant_config, <A's row>)
--     ->  ERROR: new row violates row-level security policy for table "tenant_config"
--
-- If that ever changes, `cannot_write` reports 23505 and the assertion fails naming the wrong
-- code, which is the right failure: it means the test stopped testing what it says.
--
-- ── MADE TO GO RED ON PURPOSE BEFORE BEING TRUSTED (rule 12) ─────────────────────────────────
--   1. A REAL LEAK · `alter table public.devices disable row level security` mid-suite. The harness
--      went red at NEG-02 and NEG-W-02 - the same two positions, in the same order, as the
--      hand-rolled suite it replaces, run against the same injected leak. That is the "identical
--      outcome" claim proven in the direction that matters, not only in green.
--   2. NO FIXTURE AT ALL · the three fixture inserts removed. `control()` went red three times and
--      `reads_nothing()` then REFUSED to run, naming why. Without that refusal the suite would have
--      reported "tenant B sees zero rows" over three empty tables and passed.
--   3. `structural()` WAS BROKEN WHEN FIRST WRITTEN, and only red-teaming found it: the expected
--      string was hand-written as 'rls=true ...' while format('%s', true) renders 't', so every
--      assertion failed, the green ones included. Both sides now come from one format() call, and
--      `plt_rls_harness_guards.test.sql` asserts the family so it cannot rot again.
--   4. The three refusals (no tenant column, no control, no specimen) are asserted with throws_ok
--      in that same guards suite, so the safety rails are themselves tested.
--
-- ── STATE LIVES IN TRANSACTION-LOCAL GUCs, NOT IN A TABLE ────────────────────────────────────
-- The registry (which account is A, what row was seen in each relation) is held in `set_config(...,
-- is_local => true)` settings. A temp table would need grants for the `authenticated` role, which
-- these functions run as; a GUC needs none, is transaction-scoped by construction, and disappears
-- with the ROLLBACK every suite ends with. Nothing here persists: this file creates its schema and
-- its functions INSIDE the suite's own transaction, so it is not a migration and adds nothing to
-- the deployed schema.
-- =============================================================================================

create schema if not exists trz_rls;

-- ── the registry ─────────────────────────────────────────────────────────────────────────────

create or replace function trz_rls.slot(p_prefix text, p_key text)
returns text language sql immutable as $$
  -- 'k' first: a custom GUC name's parts must be simple identifiers, and an md5 beginning with a
  -- digit is not one. Found by running it.
  select 'trz_rls.k' || md5(p_prefix || '/' || p_key);
$$;

/**
 * Two tenants, two users, ready to act as. `p_kind`:
 *   'personal' (default) · Makerkit auto-creates a personal account whose id IS the user id. This
 *                          is what fifteen of the seventeen existing suites use.
 *   'team'                · a team account with the user as owner. Required whenever the claim
 *                          involves has_role_on_account() or a role, because a personal account
 *                          carries NO accounts_memberships row at all (ADR-013 §2.2, and the same
 *                          fact that made migration 061 introduce trz_may_see).
 * Must be called BEFORE any `set role`: tests.create_supabase_user writes auth.users.
 */
create or replace function trz_rls.two_tenants(p_prefix text, p_kind text default 'personal')
returns void language plpgsql as $$
declare
  v_side text;
  v_user text;
  v_uid  uuid;
  v_acct uuid;
begin
  if p_kind not in ('personal', 'team') then
    raise exception 'trz_rls.two_tenants: p_kind must be personal or team, got %', p_kind;
  end if;

  foreach v_side in array array['a', 'b'] loop
    v_user := p_prefix || '_' || v_side;
    perform tests.create_supabase_user(v_user, v_user || '@test.com');
    v_uid := tests.get_supabase_uid(v_user);

    if p_kind = 'team' then
      perform public.create_team_account((p_prefix || v_side)::text, v_uid);
      select makerkit.get_account_id_by_slug(lower(p_prefix || v_side)) into v_acct;
    else
      v_acct := v_uid;   -- personal account: id = user id
    end if;

    perform set_config(trz_rls.slot(p_prefix, 'user_' || v_side), v_user, true);
    perform set_config(trz_rls.slot(p_prefix, 'acct_' || v_side), v_acct::text, true);
  end loop;
end $$;

/** Tenant A's or B's account id. Raises rather than returning null for an unseeded prefix. */
create or replace function trz_rls.account(p_prefix text, p_side text)
returns uuid language plpgsql stable as $$
declare v text;
begin
  v := current_setting(trz_rls.slot(p_prefix, 'acct_' || p_side), true);
  if v is null or v = '' then
    raise exception 'trz_rls: no tenant "%" for prefix "%". Call trz_rls.two_tenants(%L) first.',
      p_side, p_prefix, p_prefix;
  end if;
  return v::uuid;
end $$;

/** Become tenant A or B: real JWT claims, the authenticated role, aal1. */
create or replace function trz_rls.act_as(p_prefix text, p_side text)
returns void language plpgsql as $$
declare v text;
begin
  v := current_setting(trz_rls.slot(p_prefix, 'user_' || p_side), true);
  if v is null or v = '' then
    raise exception 'trz_rls: no tenant "%" for prefix "%".', p_side, p_prefix;
  end if;
  perform makerkit.authenticate_as(v);
  perform set_config('trz_rls.acting', p_prefix || '/' || p_side, true);
end $$;

-- ── the four families · each emits EXACTLY one TAP line per relation ─────────────────────────

/**
 * STRUCTURAL · RLS is on, the relation carries the isolation column, and it has exactly
 * `p_policies` permissive policies. Default 4, the four-verb template in docs/isolation-convention
 * §2; pass 2 for an append-only table (invoice_receipts) or 1 for a read model
 * (portal_documents). Needs no tenant and may run at any point.
 */
create or replace function trz_rls.structural(
  p_relations text[], p_policies int default 4, p_label text default 'ST', p_column text default 'account_id')
returns setof text language plpgsql as $$
declare
  v_rel text; v_i int := 0; v_rls bool; v_n int; v_col bool; v_schema text; v_table text;
begin
  foreach v_rel in array p_relations loop
    v_i := v_i + 1;
    v_schema := coalesce(nullif(split_part(v_rel, '.', 2), ''), 'public');
    v_table  := coalesce(nullif(split_part(v_rel, '.', 2), ''), v_rel);
    if position('.' in v_rel) > 0 then v_schema := split_part(v_rel, '.', 1); v_table := split_part(v_rel, '.', 2); end if;

    select c.relrowsecurity into v_rls
      from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = v_schema and c.relname = v_table;

    select count(*)::int into v_n
      from pg_policies where schemaname = v_schema and tablename = v_table and permissive = 'PERMISSIVE';

    select exists (select 1 from pg_attribute a
                    where a.attrelid = v_rel::regclass and a.attname = p_column
                      and a.attnum > 0 and not a.attisdropped) into v_col;

    -- BOTH sides built by the SAME format() call. A first draft wrote the expected string by hand
    -- as 'rls=true ...' while format('%s', true) renders 't', so every assertion failed - including
    -- the ones that should have been green. Found by red-teaming the harness before trusting it.
    return next is(
      format('rls=%s policies=%s %s=%s', coalesce(v_rls, false), coalesce(v_n, 0), p_column, coalesce(v_col, false)),
      format('rls=%s policies=%s %s=%s', true, p_policies, p_column, true),
      format('%s-%02s: %s has RLS enabled, %s permissive policies and an %s column',
             p_label, v_i, v_rel, p_policies, p_column));
  end loop;
end $$;

/**
 * CONTROL · acting as tenant A, every named relation returns at least one row belonging to A.
 *
 * This is the assertion that makes every other one mean something, and it has a second job: it
 * RECORDS the row it saw, so cannot_write() can forge exactly that row rather than a made-up one.
 * A relation with no row of A's fails here and is refused by reads_nothing() afterwards, so a suite
 * cannot accidentally prove isolation over an empty table.
 */
create or replace function trz_rls.control(p_prefix text, p_relations text[], p_label text default 'POS')
returns setof text language plpgsql as $$
declare
  v_rel text; v_i int := 0; v_n int; v_row jsonb; v_a uuid; v_col text;
begin
  v_a := trz_rls.account(p_prefix, 'a');
  foreach v_rel in array p_relations loop
    v_i := v_i + 1;
    v_col := trz_rls.tenant_column(v_rel);
    execute format('select count(*)::int from %s where %I = $1', v_rel, v_col) into v_n using v_a;
    execute format('select to_jsonb(t.*) from %s t where %I = $1 limit 1', v_rel, v_col) into v_row using v_a;
    perform set_config(trz_rls.slot(p_prefix, 'specimen_' || v_rel), coalesce(v_row::text, ''), true);

    return next cmp_ok(v_n, '>', 0,
      format('%s-%02s: tenant A reads its own rows in %s (the probe can find something)', p_label, v_i, v_rel));
  end loop;
end $$;

/**
 * NEGATIVE READ · acting as tenant B, every named relation yields zero rows belonging to any
 * account but B's. Stronger than "B sees nothing": a suite where B legitimately owns rows still
 * gets a real isolation claim out of it.
 *
 * REFUSES to run for a relation control() saw no row in - see the header. Absence is only evidence
 * when presence was proven first.
 */
create or replace function trz_rls.reads_nothing(p_prefix text, p_relations text[], p_label text default 'NEG')
returns setof text language plpgsql as $$
declare
  v_rel text; v_i int := 0; v_n int; v_b uuid; v_col text; v_specimen text;
begin
  v_b := trz_rls.account(p_prefix, 'b');
  foreach v_rel in array p_relations loop
    v_i := v_i + 1;
    v_specimen := current_setting(trz_rls.slot(p_prefix, 'specimen_' || v_rel), true);
    if v_specimen is null or v_specimen = '' then
      raise exception 'trz_rls.reads_nothing(%): trz_rls.control() saw no row of tenant A in this relation, so "tenant B sees nothing" would pass over an empty table. Insert a fixture, or drop the relation from the list.', v_rel;
    end if;
    v_col := trz_rls.tenant_column(v_rel);
    execute format('select count(*)::int from %s where %I is distinct from $1', v_rel, v_col) into v_n using v_b;

    return next is(v_n, 0,
      format('%s-%02s: tenant B reads zero rows of any other account in %s', p_label, v_i, v_rel));
  end loop;
end $$;

/**
 * NEGATIVE WRITE · acting as tenant B, re-inserting tenant A's own row verbatim is refused with
 * 42501. Generated and identity columns are excluded from the column list; everything else,
 * including the primary key, is copied exactly, because the RLS check fires first (see header).
 */
create or replace function trz_rls.cannot_write(p_prefix text, p_relations text[], p_label text default 'NEG-W')
returns setof text language plpgsql as $$
declare
  v_rel text; v_i int := 0; v_specimen text; v_cols text; v_sql text;
begin
  foreach v_rel in array p_relations loop
    v_i := v_i + 1;
    v_specimen := current_setting(trz_rls.slot(p_prefix, 'specimen_' || v_rel), true);
    if v_specimen is null or v_specimen = '' then
      raise exception 'trz_rls.cannot_write(%): no specimen row. Call trz_rls.control() as tenant A first.', v_rel;
    end if;

    select string_agg(quote_ident(attname), ', ' order by attnum) into v_cols
      from pg_attribute
     where attrelid = v_rel::regclass and attnum > 0 and not attisdropped
       and attgenerated = '' and attidentity = '';

    v_sql := format('insert into %s (%s) select %s from jsonb_populate_record(null::%s, %L::jsonb)',
                    v_rel, v_cols, v_cols, v_rel, v_specimen);

    return next throws_ok(v_sql, '42501', null,
      format('%s-%02s: tenant B cannot write tenant A''s own row back into %s', p_label, v_i, v_rel));
  end loop;
end $$;

-- ── support ──────────────────────────────────────────────────────────────────────────────────

/**
 * The isolation column. `account_id` on every domestic table by convention; `lsp_account_id` on
 * the platform's customer_relationships. Resolved from the catalogue rather than assumed, so a
 * relation that carries neither fails with a sentence instead of a syntax error inside dynamic SQL.
 */
create or replace function trz_rls.tenant_column(p_relation text)
returns text language plpgsql stable as $$
declare v text;
begin
  select a.attname into v
    from pg_attribute a
   where a.attrelid = p_relation::regclass and a.attnum > 0 and not a.attisdropped
     and a.attname in ('account_id', 'lsp_account_id')
   order by (a.attname = 'account_id') desc
   limit 1;
  if v is null then
    raise exception 'trz_rls: % carries neither account_id nor lsp_account_id, so it has no tenant to isolate. Assert its reachability some other way.', p_relation;
  end if;
  return v;
end $$;

-- Every assertion family runs UNDER `set role authenticated` (that is the point - RLS must apply),
-- so the role needs usage and execute. Test-transaction only; nothing here survives the ROLLBACK.
grant usage on schema trz_rls to authenticated, anon, service_role;
grant execute on all functions in schema trz_rls to authenticated, anon, service_role;
