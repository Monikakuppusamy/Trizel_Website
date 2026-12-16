-- =============================================================================================
-- TRZ-179 · the write-gate case runner
-- =============================================================================================
-- Five suites (fin_write_gates, com_write_gates, ops_write_gates, rpt_write_gates, num_write_gates) each ask the same
-- question about up to a dozen tables: "when THIS seat runs THIS statement directly against the database, what happens?"
-- Written out, that is hundreds of near-identical assertions. Written as DATA it is a table of cases
-- and one runner, and a reviewer reads the table.
--
-- ── HOW TO USE IT ────────────────────────────────────────────────────────────────────────────
--
--   BEGIN;
--   create extension if not exists "basejump-supabase_test_helpers";
--   \ir ../testlib/write_gate.sql                 -- \ir, so it resolves relative to THIS file
--   select plan(...);
--   ... create the users, the team and the fixture rows (as postgres) ...
--   insert into trz_wg_cases (id, seat, expect, stmt, note) values
--     ('IN-01', 'gw_view', 'refused', $$ insert into public.t ... $$, 'a read-only seat is refused'),
--     ('IN-02', 'gw_fin',  'rows:1',  $$ insert into public.t ... $$, 'the finance seat is admitted');
--   select * from trz_wg.run('IN-');              -- one TAP line per case whose id starts with IN-
--   ...
--   select * from finish();
--   ROLLBACK;
--
-- ── WHAT A CASE'S EXPECTATION MEANS ──────────────────────────────────────────────────────────
--   'refused'   the statement raised 42501. For an INSERT that is the restrictive WITH CHECK, or a
--               missing table privilege. It is the only error an RLS refusal of an INSERT produces.
--   'rows:0'    the statement ran and touched nothing. That is how an UPDATE or a DELETE is refused by
--               a restrictive USING policy: the row is simply not there for that seat. It is also
--               what a statement that matches nothing at all does, so EVERY 'rows:0' in a suite sits
--               beside a case that runs the same statement shape as an admitted seat and gets 'rows:1'.
--               A refusal with no such control proves nothing; it is the shape of every finding in
--               nerv/SESSIONS.md rule 12.
--   'rows:N'    admitted, and N rows changed.
--   'error:CODE' admitted by the policy and stopped later by something else (a trigger, a constraint): the
--               seal on an issued invoice (FN013, FN014) is how a seat the gate ADMITS is still refused.
--
-- ── WHY THE RUNNER IS A FUNCTION AND NOT A HUNDRED HAND-WRITTEN ASSERTIONS ───────────────────
-- Each case switches to the seat through makerkit.authenticate_as (real JWT claims, the
-- authenticated role: NOT tests.authenticate_as, which leaves auth.uid() null and makes a policy
-- assertion pass for the wrong reason, nerv/SESSIONS.md wave 8), runs the statement in an exception
-- block, and switches back to postgres before the next case. The statement therefore runs under the
-- seat's own RLS and column privileges, exactly as the demo API's asUser does.
--
-- Nothing here persists: the schema and the functions are created inside the suite's own transaction
-- and disappear with its ROLLBACK, so this file is not a migration and adds nothing to the deployed schema.
-- =============================================================================================

create schema if not exists trz_wg;

create temp table trz_wg_cases (
  ord    int generated always as identity,
  id     text not null,
  seat   text not null,       -- a name passed to tests.create_supabase_user
  expect text not null,
  stmt   text not null,
  note   text not null
);

/** What the CURRENT role gets for this statement: 'rows:N' · 'refused' (42501) · 'error:<SQLSTATE>'. */
create or replace function trz_wg.try(p_sql text)
returns text language plpgsql as $$
declare n bigint;
begin
  execute p_sql;
  get diagnostics n = row_count;
  return 'rows:' || n;
exception when others then
  if sqlstate = '42501' then return 'refused'; end if;
  return 'error:' || sqlstate;
end $$;

/** Run every case whose id starts with p_prefix, in insertion order; one TAP line each. */
create or replace function trz_wg.run(p_prefix text default '')
returns setof text language plpgsql as $$
declare c record; v text;
begin
  for c in select * from trz_wg_cases where id like p_prefix || '%' order by ord loop
    perform makerkit.authenticate_as(c.seat);
    v := trz_wg.try(c.stmt);
    execute 'set local role postgres';
    return next is(v, c.expect, c.id || ': ' || c.note);
  end loop;
end $$;

grant usage on schema trz_wg to authenticated, anon, service_role;
grant execute on all functions in schema trz_wg to authenticated, anon, service_role;
