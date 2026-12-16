-- ============================================================================
-- AT-WEBQ-005 (SEC-01) -- RLS Coverage Audit
-- ============================================================================
-- Pure read-only audit. Queries pg_catalog / information_schema only.
-- NO DDL. NO writes. NO INSERT/UPDATE/DELETE. Safe to run against a live
-- database at any time, by any role that can read system catalogs.
--
--   psql "$DATABASE_URL" -f scripts/rls-coverage-audit.sql
--
-- Scope: every ordinary table in the `public` schema that carries an
-- `account_id` column -- the tenancy isolation column this codebase uses
-- (see docs/05-domain-and-data-architecture.md §3.2, DEC-01: "reuse the
-- existing account model as the isolation boundary").
--
-- Check f's scope is different and deliberately so: FUNCTIONS, not tables. A SECURITY DEFINER
-- function is the one object that can answer across tenants with RLS fully enabled on every table
-- it reads, because it reads them as its owner. Checks a..e can all be green while a definer
-- function hands any signed-in session another operator's rows, and they were -- four times.
--
-- Six checks, each producing zero or more finding rows of the shape
-- (check_name, table_name, detail). FOUR of them live in the one big query below and share its
-- SUMMARY union; checks e (MISSING_GRANT) and f (UNGATED_DEFINER) are separate statements at the
-- foot of this file, each with its own comment block, because each needs a shape the big query
-- cannot carry -- e reads information_schema grant views, f needs WITH RECURSIVE. Both emit their
-- own SUMMARY row in the same spelling, so cleanroom-verify.sh step 4b reads all six the same way.
-- (Check f's row count is the DOMESTIC half; see its block for why, and for what it does with the
-- platform's.)
--
--   RLS_DISABLED              -- table has account_id but RLS is OFF
--   MISSING_POLICY             -- table lacks a policy for one of the four
--                                 verbs (SELECT / INSERT / UPDATE / DELETE),
--                                 counting a FOR ALL policy as covering all four
--                                 verbs, except a documented exemption (the
--                                 documented_policy_exemptions list in check b: a
--                                 (table, verb) that no seat may perform because the
--                                 privilege is withdrawn, valid only while it is)
--   POLICY_PATTERN_MISMATCH    -- an existing PERMISSIVE policy's USING/WITH CHECK
--                                 does not reference BOTH public.has_role_on_account(...)
--                                 AND a scalar (SELECT auth.uid()) -- the
--                                 canonical pattern:
--                                   account_id = (SELECT auth.uid())
--                                     OR public.has_role_on_account(account_id)
--                                 RESTRICTIVE policies are not judged: tenant isolation is
--                                 what the permissive set grants, and a restrictive policy
--                                 can only take access AWAY (migrations dom064, dom093 and
--                                 dom113 add permission gates in exactly that shape). Before
--                                 13 Oct they were counted, which made 58 of the 249 findings
--                                 noise and made every new permission gate raise the number.
--   MISSING_ACCOUNT_ID_INDEX   -- table has no index whose FIRST column is
--                                 account_id
--
-- The result set ends with one SUMMARY row per check giving its finding
-- count (0 = clean). Zero rows overall = fully compliant database.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- SELF-TEST (commented out -- do not run against a database you care about)
-- ----------------------------------------------------------------------------
-- This audit must be provably able to FIND something, not just return empty
-- by construction. To prove that, deliberately break one already-compliant
-- table in a disposable/local database, run this script, confirm the
-- expected finding row appears, then revert. Substitute any real
-- account_id-scoped table for `purchase_orders` below.
--
--   -- (a) RLS_DISABLED
--   ALTER TABLE public.purchase_orders DISABLE ROW LEVEL SECURITY;
--   -- run this script -> expect one RLS_DISABLED row for purchase_orders
--   ALTER TABLE public.purchase_orders ENABLE ROW LEVEL SECURITY;
--
--   -- (b) MISSING_POLICY
--   DROP POLICY IF EXISTS "purchase_orders_delete_policy" ON public.purchase_orders;
--   -- run this script -> expect one MISSING_POLICY row for purchase_orders / DELETE
--   CREATE POLICY "purchase_orders_delete_policy" ON public.purchase_orders
--     FOR DELETE USING (
--       account_id = (SELECT auth.uid()) OR public.has_role_on_account(account_id)
--     );
--
--   -- (b2) a documented exemption holds only while the privilege is withdrawn
--   --      (taken on a scratch copy of a migrated database, 16 Nov 2026: 83 findings with the exemption; 84 and one row
--   --      naming spend_drawdown_ledger / INSERT after the grant below; 83 again after the revoke)
--   GRANT INSERT ON public.spend_drawdown_ledger TO authenticated;
--   -- run this script -> expect MISSING_POLICY to rise by one: spend_drawdown_ledger has no policy covering INSERT
--   REVOKE INSERT ON public.spend_drawdown_ledger FROM authenticated;
--   GRANT INSERT (account_id) ON public.spend_drawdown_ledger TO authenticated;   -- a column-level grant counts too
--   -- run this script -> the same one more finding
--   REVOKE INSERT (account_id) ON public.spend_drawdown_ledger FROM authenticated;
--   (cleanroom-verify.sh step 4b runs both grants in a rolled-back transaction on every run and fails unless the count rises by one)
--
--   -- (c) POLICY_PATTERN_MISMATCH
--   ALTER POLICY "purchase_orders_select_policy" ON public.purchase_orders
--     USING (true);
--   -- run this script -> expect one POLICY_PATTERN_MISMATCH row for
--   -- purchase_orders / SELECT (no has_role_on_account, no auth.uid())
--   ALTER POLICY "purchase_orders_select_policy" ON public.purchase_orders
--     USING (
--       account_id = (SELECT auth.uid()) OR public.has_role_on_account(account_id)
--     );
--
--   -- (d) MISSING_ACCOUNT_ID_INDEX
--   -- (only if purchase_orders' only account_id-leading index is dropped;
--   -- substitute the table's actual index name)
--   DROP INDEX IF EXISTS ix_purchase_orders_account_id;
--   -- run this script -> expect one MISSING_ACCOUNT_ID_INDEX row for purchase_orders
--   CREATE INDEX ix_purchase_orders_account_id ON public.purchase_orders (account_id);
--
--   -- (e) MISSING_GRANT sees a COLUMN-level SELECT as a grant, and still finds a table with neither
--   --     (both run on a scratch copy of a migrated database on 13 Oct, 2026)
--   CREATE TABLE public.zz_ungranted   (id uuid PRIMARY KEY, account_id uuid NOT NULL, secret text);
--   CREATE TABLE public.zz_column_only (id uuid PRIMARY KEY, account_id uuid NOT NULL, secret text);
--   ALTER TABLE public.zz_ungranted   ENABLE ROW LEVEL SECURITY;
--   ALTER TABLE public.zz_column_only ENABLE ROW LEVEL SECURITY;
--   CREATE POLICY zz_sel1 ON public.zz_ungranted   FOR SELECT USING (true);
--   CREATE POLICY zz_sel2 ON public.zz_column_only FOR SELECT USING (true);
--   REVOKE ALL ON public.zz_ungranted, public.zz_column_only FROM authenticated;
--   GRANT SELECT (id, account_id) ON public.zz_column_only TO authenticated;
--   -- run this script -> expect ONE MISSING_GRANT row, for zz_ungranted, and none for zz_column_only
--
--   -- (f) POLICY_PATTERN_MISMATCH judges PERMISSIVE policies only: a restrictive policy can only take
--   --     access away, so it cannot be a tenant-isolation hole. Measured on the same copy: 191 findings.
--   CREATE POLICY zz_restrictive ON public.drivers AS RESTRICTIVE FOR SELECT TO authenticated USING (true);
--   -- run this script -> still 191 (a restrictive policy does not move it)
--   CREATE POLICY zz_permissive_open ON public.drivers FOR SELECT TO authenticated USING (true);
--   -- run this script -> 192, with one row naming zz_permissive_open on public.drivers
--
--   -- (g) UNGATED_DEFINER sees a planted hole, does NOT see a planted gate, and refuses to
--   --     answer at all once the test harness's blanket grant has run. The six measurements
--   --     below were taken on 13 Oct 2026 on throwaway `createdb -T` copies of a database at the
--   --     state step 4b sees (shim + 576 migrations + GRANT-BRIDGE, and NOT step 5).
--   --
--   --     Pass the provenance list every time, or the check refuses to scope and says so:
--   --       DOM=$(python3 scripts/domestic-function-names.py --join)
--   --       psql -X -tAq -d "$DB" -v dom_funcs="$DOM" -f scripts/rls-coverage-audit.sql
--   --
--   --     1 BASELINE, nothing planted
--   --         -> UNGATED_DEFINER 7, UNGATED_DEFINER_PLATFORM 91, UNMEASURABLE 0
--   --     2 A PLANTED HOLE: definer, granted to authenticated, never consults the caller. Add it
--   --       to the provenance list the way a new _dom###_ migration would (the proof of that half
--   --       is to drop the file into a copy of the migrations directory and run
--   --       domestic-function-names.py --migrations on it: 125 names become 127).
--   CREATE OR REPLACE FUNCTION public.trz_planted_hole(p_account uuid)
--     RETURNS TABLE (account_id uuid, secret text)
--     LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
--       SELECT a.id, a.name::text FROM public.accounts a WHERE a.id = p_account; $$;
--   REVOKE ALL ON FUNCTION public.trz_planted_hole(uuid) FROM public;
--   GRANT EXECUTE ON FUNCTION public.trz_planted_hole(uuid) TO authenticated, service_role;
--   --         -> UNGATED_DEFINER 8, naming trz_planted_hole(p_account uuid); step 4b's ceiling of
--   --            7 is exceeded and the run FAILS
--   --     3 A PLANTED GATE: the same function, same grants, calling trz_require_any. This is the
--   --       measurement that says the check discriminates rather than counting definer functions.
--   CREATE OR REPLACE FUNCTION public.trz_planted_gated(p_account uuid)
--     RETURNS TABLE (account_id uuid, secret text)
--     LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
--     BEGIN
--       PERFORM public.trz_require_any(p_account, array['members.manage'], 'read the planted thing');
--       RETURN QUERY SELECT a.id, a.name::text FROM public.accounts a WHERE a.id = p_account;
--     END $$;
--   REVOKE ALL ON FUNCTION public.trz_planted_gated(uuid) FROM public;
--   GRANT EXECUTE ON FUNCTION public.trz_planted_gated(uuid) TO authenticated, service_role;
--   --         -> UNGATED_DEFINER 7, unmoved, and no row names it
--   --     4 THE HARNESS BLANKET GRANT, which is what step 5 does and what makes this check
--   --       unmeasurable afterwards:
--   GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO authenticated, anon, service_role;
--   --         -> UNGATED_DEFINER 12 and PLATFORM 135, both meaningless, AND
--   --            DEFINER_CENSUS_UNMEASURABLE 44 ("harness blanket grant"), which is pinned at 0,
--   --            so the gate refuses the inflated number rather than reporting it as a finding
--   --     5 NO `authenticated` ROLE. Not reproducible on a cluster that has one, since roles are
--   --       cluster-wide and the shim's survives every dropdb - so the two halves were measured
--   --       against a name that does not exist, on the same database:
--   SELECT count(*) FROM pg_proc p WHERE has_function_privilege('zz_no_such_role', p.oid, 'EXECUTE');
--   --         -> ERROR: role "zz_no_such_role" does not exist. That is what the NAME form does,
--   --            and it aborts the whole FILE, taking checks a..e down on a database where they
--   --            work. Which is why check f uses the OID form through the auth_role CTE:
--   --            `coalesce((select has_function_privilege(r.oid, f.oid, 'EXECUTE') from auth_role r), false)`
--   --            -> 0 rows, no error, and DEFINER_CENSUS_UNMEASURABLE emits "no authenticated
--   --            role", which is pinned at 0, so the gate fails rather than reading the 0 as clean
--   --     6 WITH dom114 APPLIED (one migration on top of the same base)
--   --         -> UNGATED_DEFINER 4: exactly trz_persona_role_drift, trz_config_actor and
--   --            trz_customer_dependents drop out, which are precisely the three dom114 found by
--   --            hand, and the four this census found on its own first run remain
--   --            (promote_customer_gst_identity, trz_driver_history, trz_vehicle_history,
--   --            trz_notification_settings_owner)
-- ----------------------------------------------------------------------------

with account_scoped_tables as (
  -- every public-schema, ordinary table (relkind = 'r') that carries an
  -- account_id column
  select
    c.oid            as table_oid,
    c.relname        as table_name,
    c.relrowsecurity as rls_enabled
  from pg_catalog.pg_class c
  join pg_catalog.pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public'
    and c.relkind = 'r'
    and exists (
      select 1
      from information_schema.columns col
      where col.table_schema = 'public'
        and col.table_name = c.relname
        and col.column_name = 'account_id'
    )
),

-- ----------------------------------------------------------------------------
-- (a) RLS_DISABLED
-- ----------------------------------------------------------------------------
check_rls_disabled as (
  select
    'RLS_DISABLED'::text as check_name,
    ast.table_name,
    'RLS is not enabled on public.' || ast.table_name
      || ' though it carries account_id' as detail
  from account_scoped_tables ast
  where ast.rls_enabled = false
),

-- ----------------------------------------------------------------------------
-- (b) MISSING_POLICY -- one row per (table, missing verb)
-- ----------------------------------------------------------------------------
required_verbs as (
  select unnest(array['SELECT', 'INSERT', 'UPDATE', 'DELETE']) as verb
),
-- DOCUMENTED EXEMPTIONS, one row per (table, verb), and a row is an exemption only while the privilege
-- it relies on is really absent. A table that no seat may write by that verb needs no policy for it:
-- Postgres refuses the command before any policy is read, and a policy written only to satisfy this
-- audit would be a promise that a seat may write, which the write-gate census reads as exactly that.
-- The test is positive evidence, not the absence of a finding: the exemption holds only while
-- `authenticated` has NO privilege of that verb on the table, at table level or on any column
-- (has_any_column_privilege answers true for either, and counts what the role holds through PUBLIC;
-- it does not accept DELETE, which is a table-level privilege only, so a DELETE row is tested with has_table_privilege;
-- has_table_privilege alone does not see a column-level grant). If a later change grants the
-- privilege back, or the role is missing, the exemption lapses and the finding returns. Add a row here only with the
-- migration that withdraws the privilege and drops the policy, and say which one.
documented_policy_exemptions as (
  select * from (values
    ('spend_drawdown_ledger', 'INSERT',
     'dom144 withdrew INSERT from authenticated and dropped both INSERT policies: the ledger is written only by the SECURITY DEFINER functions draw_down_spend_authorisation and reverse_spend_drawdown'),
    ('rate_card_uploads', 'DELETE',
     '20261116130000_rate_card_uploads.sql (TRZ-356) grants authenticated no DELETE and writes no DELETE policy: an upload is history and goes only with its account (on delete cascade)'),
    ('trz_portal_grants', 'INSERT',
     'dom182 grants authenticated SELECT only and writes no INSERT policy: a grant is written only by the SECURITY DEFINER functions trz_issue_portal_grant and trz_backfill_portal_grants (service_role)'),
    ('trz_portal_grants', 'UPDATE',
     'dom182 grants authenticated SELECT only and writes no UPDATE policy: a grant changes only through the SECURITY DEFINER functions trz_issue_portal_grant, trz_revoke_portal_grant and the relationship trigger trz_portal_grants_follow'),
    ('trz_portal_grants', 'DELETE',
     'dom182 grants authenticated SELECT only and writes no DELETE policy: a grant is never deleted by a session; it goes only with its relationship (on delete cascade)')
  ) as e(table_name, verb, reason)
),
existing_policy_verbs as (
  select
    ast.table_name,
    upper(p.cmd) as cmd
  from account_scoped_tables ast
  join pg_catalog.pg_policies p
    on p.schemaname = 'public'
   and p.tablename = ast.table_name
),
check_missing_policy as (
  select
    'MISSING_POLICY'::text as check_name,
    ast.table_name,
    'public.' || ast.table_name || ' has no policy covering ' || rv.verb as detail
  from account_scoped_tables ast
  cross join required_verbs rv
  where not exists (
    select 1
    from existing_policy_verbs epv
    where epv.table_name = ast.table_name
      and epv.cmd in (rv.verb, 'ALL')
  )
    and not exists (
      select 1
      from documented_policy_exemptions ex
      where ex.table_name = ast.table_name
        and ex.verb = rv.verb
        and coalesce((select not (case when ex.verb = 'DELETE'
                                       then pg_catalog.has_table_privilege(r.oid, ast.table_oid, ex.verb)
                                       else pg_catalog.has_any_column_privilege(r.oid, ast.table_oid, ex.verb) end)
                        from pg_catalog.pg_roles r
                       where r.rolname = 'authenticated'), false)
    )
),

-- ----------------------------------------------------------------------------
-- (c) POLICY_PATTERN_MISMATCH -- an existing policy whose relevant expression
--     (with_check for INSERT, qual for everything else) does not reference
--     BOTH has_role_on_account(...) and a scalar (SELECT auth.uid()).
-- ----------------------------------------------------------------------------
policy_expressions as (
  select
    ast.table_name,
    p.policyname,
    p.cmd,
    p.permissive,
    case when upper(p.cmd) = 'INSERT' then p.with_check else p.qual end as expr
  from account_scoped_tables ast
  join pg_catalog.pg_policies p
    on p.schemaname = 'public'
   and p.tablename = ast.table_name
),
check_policy_pattern as (
  select
    'POLICY_PATTERN_MISMATCH'::text as check_name,
    pe.table_name,
    'policy "' || pe.policyname || '" (' || pe.cmd || ') on public.' || pe.table_name
      || ' does not match the canonical'
      || ' "account_id = (SELECT auth.uid()) OR public.has_role_on_account(account_id)"'
      || ' pattern' as detail
  from policy_expressions pe
  -- The auth. prefix is optional here: Postgres omits a function's schema qualifier when
  -- that schema is on the CONNECTING ROLE's search_path at deparse time. supabase_admin's
  -- role-level search_path includes auth on a real Supabase image (pg_roles.rolconfig), so
  -- a fully conformant policy would otherwise be reported as POLICY_PATTERN_MISMATCH.
  where pe.permissive = 'PERMISSIVE'
    and (pe.expr is null
      or pe.expr !~* 'has_role_on_account'
      or pe.expr !~* '\(\s*select\s+(?:auth\.)?uid\(\)')
),

-- ----------------------------------------------------------------------------
-- (d) MISSING_ACCOUNT_ID_INDEX -- no index whose FIRST column is account_id
-- ----------------------------------------------------------------------------
account_id_attnum as (
  select
    ast.table_oid,
    ast.table_name,
    a.attnum
  from account_scoped_tables ast
  join pg_catalog.pg_attribute a
    on a.attrelid = ast.table_oid
   and a.attname = 'account_id'
   and not a.attisdropped
),
leading_account_id_indexes as (
  select distinct aia.table_name
  from account_id_attnum aia
  join pg_catalog.pg_index idx
    on idx.indrelid = aia.table_oid
   and idx.indisvalid
  where idx.indkey[0] = aia.attnum
),
check_missing_index as (
  select
    'MISSING_ACCOUNT_ID_INDEX'::text as check_name,
    ast.table_name,
    'public.' || ast.table_name || ' has no valid index whose first column is account_id' as detail
  from account_scoped_tables ast
  where ast.table_name not in (select table_name from leading_account_id_indexes)
),

all_findings as (
  select * from check_rls_disabled
  union all
  select * from check_missing_policy
  union all
  select * from check_policy_pattern
  union all
  select * from check_missing_index
),

findings_with_sort as (
  select 1 as sort_group, check_name, table_name, detail
  from all_findings
),

summary as (
  select
    2 as sort_group,
    'SUMMARY: ' || v.check_name as check_name,
    null::text as table_name,
    count(af.check_name)::text || ' finding(s)' as detail
  from (values
    ('RLS_DISABLED'),
    ('MISSING_POLICY'),
    ('POLICY_PATTERN_MISMATCH'),
    ('MISSING_ACCOUNT_ID_INDEX')
  ) as v(check_name)
  left join all_findings af on af.check_name = v.check_name
  group by v.check_name
)

select check_name, table_name, detail
from (
  select * from findings_with_sort
  union all
  select * from summary
) results
order by sort_group, check_name, table_name nulls first;

-- KNOWN BLIND SPOT (22-Aug): check e keys on a column literally named account_id.
-- Tables using role-specific isolation columns (customer_relationships:
-- lsp_account_id/customer_account_id) escape it — and that exact table is what
-- breaks authenticated reads of accounts. A complete check would also walk
-- pg_policies.qual of every table for referenced relations lacking grants.
-- ── check e · MISSING_GRANT ──────────────────────────────────────────────────
-- RLS filters on top of table privileges; a table with policies but no grant to
-- authenticated fails with "permission denied" before RLS is consulted. Added
-- 22-Aug after exactly this class survived four migrations (superuser test runs
-- masked it).
--
-- 13-Oct: a COLUMN-level SELECT is a grant. information_schema.role_table_grants does not
-- show column privileges at all, so a table deliberately made readable column by column
-- (dom106's ai_provider_api_keys, dom113's field_personas, both withholding the columns that
-- are credentials) was reported as readable NOT AT ALL. GRANT-BRIDGE.sql already reads
-- role_column_grants for the same reason and this now agrees with it. A table that is
-- granted at neither level is still reported (the gate proves that on every run it can).
SELECT 'MISSING_GRANT' AS check_name, c.relname AS table_name,
       'public.' || c.relname || ' carries account_id and RLS policies but no SELECT grant to authenticated' AS detail
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname='public' AND c.relkind='r'
  AND EXISTS (SELECT 1 FROM pg_attribute a WHERE a.attrelid=c.oid AND a.attname='account_id' AND NOT a.attisdropped)
  AND EXISTS (SELECT 1 FROM pg_policies p WHERE p.schemaname='public' AND p.tablename=c.relname)
  AND NOT EXISTS (
    SELECT 1 FROM information_schema.role_table_grants g
    WHERE g.table_schema='public' AND g.table_name=c.relname
      AND g.grantee='authenticated' AND g.privilege_type='SELECT')
  AND NOT EXISTS (
    SELECT 1 FROM information_schema.role_column_grants g
    WHERE g.table_schema='public' AND g.table_name=c.relname
      AND g.grantee='authenticated' AND g.privilege_type='SELECT')
ORDER BY c.relname;

-- ── check f · UNGATED_DEFINER ────────────────────────────────────────────────
-- A SECURITY DEFINER function that `authenticated` may EXECUTE and that never consults the
-- caller. It runs as its owner, so every table it reads is read with RLS satisfied; if it also
-- never asks who is calling, it answers for every tenant on the database. RLS being green on all
-- 69 account-scoped tables says nothing about it, which is why checks a..e can be clean while
-- this is open.
--
-- Added 13 Oct 2026. FOUR live cross-tenant holes of exactly this shape had been found by hand by
-- then, and nothing in this repository asked the question:
--
--   trz_fleet_identity_drift()   dom093 -> gated by dom113, found by accident while closing a
--                                different hole in the same file
--   trz_persona_role_drift()     dom062 -> gated by dom114, every tenant's staff names and roles
--   trz_config_actor(uuid)       dom075 -> gated by dom114, a display name for ANY user id
--   trz_customer_dependents(uuid, uuid)
--                                dom085 -> gated by dom114, another tenant's billing counts
--
-- dom114's own header says what was missing and asks for it here by name: "It does not add the
-- CENSUS that would have found these three without a person reading 125 function bodies." The
-- only detector was a human reading every body, twice, and both times it found something.
--
-- ── WHAT DISCRIMINATES, because a naive rule is red on dozens of correct functions ──────────
-- The honest property is "takes a caller-supplied account or entity id and does not constrain it
-- to the caller", and it cannot be read off a signature. The three dom114 functions prove both
-- failure directions of an argument-based rule: trz_customer_dependents takes two ids and
-- constrains neither, while trz_persona_role_drift TAKES NO ARGUMENT AT ALL and was the worst of
-- the four, returning the whole database's census. A rule keyed on arguments misses the worst
-- case. So this check is argument-agnostic and asks one thing instead:
--
--     does this function, or anything it calls, consult the caller's identity?
--
-- A function that reaches `auth.uid()` is gating or scoping itself somehow. It may be doing it
-- badly - that is a different question, and a pgTAP suite's job - but it is asking. A function
-- that cannot reach `auth.uid()` on any path is not asking, and if it is DEFINER and callable by
-- `authenticated` it is answering for everybody.
--
-- IT IS A TRANSITIVE CLOSURE, NOT A LIST OF HELPER NAMES, and that was measured rather than
-- chosen. The brief for this check named four signals to look for in a body -
-- `trz_require_any`, `trz_has_any`, `trz_may_see`, `auth.uid()` - and that list is INCOMPLETE on
-- this repository today: `public.trz_account_invitations` gates itself perfectly well through
-- `trz_require_membership_admin`, which is not on it, and `public.portal_carriers` scopes itself
-- through `portal_customer_relationships()`, which is not a gate helper by name at all. Measured
-- 13 Oct 2026, a direct-mention rule over those four names reported 14 domestic findings where
-- the closure reports 7, and SIX of the seven extra were correctly-gated functions:
-- portal_carriers, portal_document_bytes, refresh_portal_projection,
-- refresh_portal_projection_for_lsp, submit_portal_booking and trz_account_invitations. Six
-- false positives on a set of fourteen is a gate that gets switched off in a week, which is this
-- file's own stated failure mode for check c.
--
-- The closure costs nothing in maintenance for the same reason: the day someone writes
-- `trz_require_fleet`, no list here has to learn its name. Both known gate chains are two hops,
-- so one hop would not have been enough either: trz_require_any and trz_may reach `auth.uid()`
-- only through trz_has_any.
--
-- THE GATE HELPERS THEMSELVES ARE NOT FLAGGED, which they must not be - they are definer and
-- granted to `authenticated` by design, and five of them are the thing every other gate is built
-- from. They come out clean for the right reason rather than by exemption: trz_has_any,
-- trz_may_see and trz_require_membership_admin read `auth.uid()` in their own bodies, and
-- trz_require_any and trz_may reach it through trz_has_any. There is no allow-list in this check
-- and there must never be one; an allow-list is where a real hole goes to hide.
-- (trz_membership_admin_permissions never enters the census at all: it is INVOKER, because it is
-- a constant array of permission names and not an authorisation decision.)
--
-- ── WHAT DOES NOT FIGURE IN THE VERDICT, stated rather than left to inference ───────────────
-- `search_path` DOES NOT. An unpinned search_path on a definer function is a real hazard and a
-- well-known one - the caller prepends a schema, the body resolves to objects they control, and
-- their code runs as the owner - but it is a DIFFERENT hazard with a different fix, and a function
-- can be perfectly pinned and still answer for every tenant (all four holes above pinned
-- `search_path = ''`). Folding the two together would produce one number that means two things,
-- which is the defect that forced check c's ceiling down from 249 to 191 on this same day. It is
-- measured and reported as context instead, below: DEFINER_SEARCH_PATH_UNPINNED. Measured 13 Oct
-- 2026, every unpinned definer function in `public` is a PLATFORM one, and every one of the 44
-- domestic ones pins it (43 to the empty string, 1 - promote_customer_gst_identity - to
-- `public, extensions`). The COUNT is deliberately not written here: it was 30 before this check
-- stopped reporting unreachable trigger functions and 25 after, so a number typed in this comment
-- would already be wrong. Step 4b prints the measured one on every run.
--
-- VOLATILITY DOES NOT, and nothing is lost by that. `stable` and `volatile` are a contract with
-- the planner about caching and inlining, not about authorisation: a `stable` function discloses
-- exactly what a `volatile` one discloses. It is not even a tie-break on severity in the right
-- direction - `trz_persona_role_drift` was `stable` and read the whole database, while
-- `promote_customer_gst_identity` is `volatile` and WRITES to every tenant - so the census
-- reports the volatility in each finding's detail and judges on neither.
--
-- ── WHY THIS IS SQL AGAINST A DATABASE AND NOT A SCAN OF THE MIGRATION FILES ────────────────
-- Because the files do not know the answer. dom097 makes seed_default_supplier_identity INVOKER
-- with `alter function public.seed_default_supplier_identity(uuid) security invoker;` and never
-- re-defines it, so the last `create or replace` in the whole set still reads `security definer`.
-- A prototype of this check that read the files reported it as an eighth open hole on 13 Oct; the
-- database reports seven, and the database is right. `pg_proc.prosecdef` is the end state after
-- every create AND every alter. The file knows who wrote a function; only the database knows what
-- it currently is.
--
-- ── SCOPE: TWO HALVES, COUNTED SEPARATELY, PINNED DIFFERENTLY ───────────────────────────────
-- The domestic half is UNGATED_DEFINER and is asserted at ZERO: every one that ever existed is
-- gated (dom113, dom114, dom115).
--
-- The platform half is UNGATED_DEFINER_PLATFORM, counted separately because the fix is not ours to
-- make - Malvin's 495 migrations are immutable and already applied in production, and a domestic
-- migration re-defining one of their functions is how a merge becomes a production incident, which
-- is the rule scripts/check-stale-redefinition.py states for the same reason. A gate that went RED
-- on them would be noise nobody can act on, so it does not.
--
-- IT IS STILL PINNED AS A CEILING, from 13 Oct, and the distinction is the point: a ceiling does
-- not ask anybody to fix the set, only that it never GROW. The platform layer is not frozen -
-- Makerkit migrations get pulled in and dependabot bumps land - so an 85th arriving would
-- otherwise be a silent increment in a line nobody diffs, which is the defect this whole file
-- exists to object to. Proven both ways on 13 Oct: the measured set passes at its ceiling, and a
-- planted definer function granted to `authenticated` takes it one over and fails the run.
--
-- The count is not written here on purpose. It was 91 before this check stopped reporting
-- unreachable trigger functions, is 84 after, and the triage of what the 84 actually are - 2 pure
-- computation, 3 argument-free, a dozen global reference-data lookups that are unscoped BY DESIGN,
-- and 23 that WRITE - is docs/SEC-finding-platform-definer-functions.md. cleanroom-verify.sh step
-- 4b holds the ceiling and prints the measured number every run.
--
-- Provenance comes from the migration directory, because a database cannot answer "which file
-- created this function": pg_proc has no such column and the clean room applies migrations with
-- `psql -f`, so supabase_migrations.schema_migrations is not even populated. It arrives as the
-- psql variable `dom_funcs`, from scripts/domestic-function-names.py, which reads the directory
-- through the shared comment-safe scanner. That script's header records the three in-database
-- substitutes that were measured and rejected, and why the obvious one - the `trz_` prefix - would
-- have hidden both of the WRITE holes in this set while reporting all five reads.
--
-- WHEN PROVENANCE IS ABSENT THIS CHECK REFUSES TO ANSWER. An unset `dom_funcs` would scope the
-- failing set to the empty set and report 0 findings on any database for ever, which is the one
-- output a gate must never produce. It emits DEFINER_CENSUS_UNMEASURABLE instead, pinned at 0 in
-- step 4b, and reports every finding as platform-side context so a standalone
-- `psql -f scripts/rls-coverage-audit.sql` still shows the census and says plainly that it could
-- not scope it.
--
-- ── THE OTHER WAY THIS NUMBER CAN LIE, AND THE TRIPWIRE FOR IT ──────────────────────────────
-- "EXECUTE is held by authenticated" is read from pg_proc.proacl, and cleanroom-verify.sh step 5
-- runs `grant execute on all functions in schema public to authenticated, anon, service_role` as
-- test-harness plumbing (its own comment calls it a known defect and explains why it stays). After
-- that statement EVERY function in `public` is executable by `authenticated`, so this check's
-- predicate is satisfied by all 468 of them and its number means nothing. Step 4b runs BEFORE
-- step 5, so in the gate the grants are the real ones - but a human running this file by hand
-- against a kept clean-room database is looking at the polluted state, and would read 284 definer
-- functions as a catastrophe.
--
-- The fingerprint is exact rather than a heuristic, and it is self-deriving: the 110
-- `grant execute on function` statements in the domestic migrations grant to exactly one role set,
-- `authenticated, service_role`, and NOT ONE grants `anon`. So a DIRECT `anon=` entry in the
-- proacl of a domestic definer function cannot have come from a migration, and the only thing that
-- puts one there is step 5. That raises DEFINER_CENSUS_UNMEASURABLE too, because a count nobody
-- can trust is worse than no count: it is the "a detector nobody runs is not a control" lesson in
-- the version where the detector runs, answers, and is believed.
-- (A PUBLIC grant is NOT the fingerprint. 51 of the 110 grants are not preceded by a revoke from
-- PUBLIC, so `anon` can legitimately hold EXECUTE through PUBLIC; `has_function_privilege` sees
-- that and so does the census, correctly, since PUBLIC includes `authenticated`. The tripwire
-- tests for a direct grant and therefore does not fire on it.)

\if :{?dom_funcs}
\else
  -- Deliberately empty rather than absent: the query below distinguishes the two, and an empty
  -- scope is what raises DEFINER_CENSUS_UNMEASURABLE instead of silently reporting nothing.
  \set dom_funcs ''
\endif

with recursive fn as (
  select p.oid,
         p.proname,
         p.prosecdef,
         p.provolatile,
         p.proacl,
         pg_catalog.pg_get_function_identity_arguments(p.oid) as args,
         -- THE DEFINITION WITH ITS COMMENTS REMOVED, and the removal is the point. Everything
         -- below matches names and `auth.uid()` against this text, and pg_get_functiondef returns
         -- the body's comments along with its code - so a body carrying the line
         -- `-- deliberately no trz_require_any here` would be read as gated, by its own
         -- disclaimer. That is the defect lib/migration_scan.py exists for one layer up ("a regex
         -- over a .sql file that does not skip comments is reading prose as instructions", and it
         -- has been a real bug in generate-reverse.py twice), applied inside the database. Block
         -- comments first, then line comments, so a `--` inside a /* */ cannot strand a fragment.
         --
         -- Measured 13 Oct 2026 before being relied on: on the migrated clean room the census is
         -- IDENTICAL either way (98 findings, 7 domestic, not one function changing side), and 0
         -- functions mention `auth.uid()`, `request.jwt.claim` or any of the five gate helpers
         -- only in a comment. So this closes a latent false negative at no cost today rather than
         -- changing today's answer, which is why the number above is the same number as the gate's.
         pg_catalog.regexp_replace(
           pg_catalog.regexp_replace(pg_catalog.pg_get_functiondef(p.oid), '/\*.*?\*/', ' ', 'g'),
           '--[^' || chr(10) || ']*', ' ', 'g')                as def,
         -- Pinned to the empty string, to anything else, or not at all. Reported, never judged.
         (select c from unnest(coalesce(p.proconfig, '{}'::text[])) c
           where c like 'search\_path=%')                     as searchpath
  from pg_catalog.pg_proc p
  join pg_catalog.pg_namespace n on n.oid = p.pronamespace
  -- prokind 'f' and 'p' only: pg_get_functiondef RAISES on an aggregate or a window function, and
  -- an error here would take down the whole audit rather than skip one row. Measured 13 Oct 2026:
  -- 0 of the 468 public routines are either.
  where n.nspname = 'public'
    and p.prokind in ('f', 'p')
    -- A `returns trigger` function is NOT REACHABLE by a caller, whatever its grants, so counting
    -- one is inventing a finding. Measured on 13 Oct 2026 rather than argued from the docs: as
    -- `authenticated`, `select public.track_rate_card_usage();` answers
    --   ERROR: trigger functions can only be called as triggers
    -- and that is postgres refusing at compile time, before the body runs, so no gate inside one
    -- could ever fire and no absence of a gate can be exploited. Seven of the platform's functions
    -- are this shape and were being reported; none of ours is, so this moves the platform's
    -- context number and not the domestic ceiling. The write path these functions guard is the
    -- TRIGGER's, and whether the right triggers exist on the right tables is a different question
    -- that this check does not ask and should not pretend to.
    and p.prorettype <> 'pg_catalog.trigger'::pg_catalog.regtype
),

-- A callee's name is interpolated into a regex below, so a name carrying regex metacharacters
-- would silently match the wrong thing (or nothing). Measured 13 Oct 2026: 0 of 468 public
-- function names fall outside this class. Reported rather than assumed, in the house style - a
-- scanner that guesses is a gate that is quietly wrong.
plain_named as (select * from fn where proname ~ '^[a-z_][a-z0-9_]*$'),
odd_named   as (select * from fn where proname !~ '^[a-z_][a-z0-9_]*$'),

-- Resolved to an OID ONCE, and used in the OID form of has_function_privilege below, because the
-- NAME form raises `role "authenticated" does not exist` and an error here would abort the whole
-- file - taking checks a..e down with it, on a database where they work perfectly well. This is
-- the same file that promises in its header to be "safe to run against a live database at any
-- time". An absent role is reported as a reason the census cannot be measured instead, which is
-- where it belongs: it is a third way this check's number can be a lie, beside the missing
-- provenance and the harness blanket grant.
auth_role as (select oid from pg_catalog.pg_roles where rolname = 'authenticated'),

-- The seed of the closure: a function that consults the CALLER in its own body. `auth.uid()`
-- reads the JWT's sub claim; request.jwt.claim(s) is the setting it comes from, which a handful
-- of functions read directly.
identity_reader as (
  select oid from fn where def ~* 'auth\.uid\s*\(\s*\)|request\.jwt\.claim'
),

-- caller -> callee, by the callee's name appearing as a WORD in the caller's definition. \m and
-- \M are postgres's word boundaries, and they matter: without them `trz_may` would match inside
-- every mention of `trz_may_see` and half the call graph would be invented.
edge as (
  select a.oid as caller, b.oid as callee
  from fn a
  join plain_named b on b.oid <> a.oid
  where a.def ~ ('\m' || b.proname || '\M')
),

-- Walked BACKWARDS from the seed: who can reach a function that consults the caller.
reaches as (
  select oid from identity_reader
  union
  select e.caller from edge e join reaches r on r.oid = e.callee
),

census as (
  select f.oid, f.proname, f.args, f.provolatile, f.searchpath,
         f.proname = any (string_to_array(:'dom_funcs', ',')) as domestic
  from fn f
  where f.prosecdef
    -- coalesce, not a join: an absent `authenticated` makes the scalar subquery NULL, and
    -- defaulting that to FALSE would report a clean census on a database where the question was
    -- never asked. It is false here so no finding is invented, and `unmeasurable` below says why
    -- the count is 0, so the gate fails instead of believing it.
    and coalesce((select pg_catalog.has_function_privilege(r.oid, f.oid, 'EXECUTE')
                  from auth_role r), false)
    and not exists (select 1 from reaches r where r.oid = f.oid)
),

-- The three ways this check's number can be a lie, as findings of their own rather than as a
-- caveat in a comment nobody reads. All three are pinned at 0 by step 4b together, so any of them
-- fails the run rather than letting a count through that nobody should believe.
unmeasurable as (
  select 'no domestic provenance'::text as which,
         'the psql variable dom_funcs was not supplied, so no finding can be attributed to a'
         || ' domestic migration; run this through cleanroom-verify.sh step 4b, or pass'
         || ' -v dom_funcs="$(python3 scripts/domestic-function-names.py --join)"' as detail
  where :'dom_funcs' = ''
  union all
  select 'no authenticated role',
         'this database has no `authenticated` role, so "EXECUTE is held by authenticated" could'
         || ' not be evaluated and the census below is empty for that reason rather than because'
         || ' it is clean'
  where not exists (select 1 from auth_role)
  union all
  -- TWO INDEPENDENT SIGNALS for one claim: "step 5 has already run, so the grants on this
  -- database are the harness's and not the product's, and this census cannot be measured here."
  --
  -- TWO INDEPENDENT SIGNALS for one claim: "step 5 has already run, so the public-schema grants
  -- on this database are the harness's and not the product's, and this census cannot be measured
  -- here."
  --
  -- (a) THE STEP 5 SENTINEL. Founder's decision, 13 Oct 2026. cleanroom-verify.sh step 5 stamps a
  --     comment on the database it built, and this reads it back. A sentinel rather than a
  --     catalogue inference, because every inference tried first was wrong: the previous leg
  --     fingerprinted a direct anon= entry on a domestic definer function, which only step 5's
  --     blanket `grant execute on all functions in schema public to authenticated, anon,
  --     service_role` could leave, and the change that bounded that grant removed the only thing
  --     that could trigger it. Extension presence was tried as the replacement and MEASURED FIRING
  --     AT STEP 4b TWICE before the cause was found: migrations/shim/supabase-shim.sql creates both
  --     pgtap and basejump-supabase_test_helpers at step 1, lines 125 and 132, so neither can date
  --     a database after step 5. A deliberate stamp cannot drift that way: it says what it means,
  --     the step that knows writes it, and nothing else in the build touches it.
  select 'harness has already run',
         'this database carries cleanroom-verify.sh step 5''s sentinel, so the harness grants have'
         || ' been applied here and the public-schema grants are the harness''s rather than the'
         || ' product''s. This census cannot be measured. Use a database at step 4b.'
  where coalesce(shobj_description(
          (select d.oid from pg_catalog.pg_database d where d.datname = current_database()),
          'pg_database'), '') like 'trizel-cleanroom: step 5 has run%'
  union all
  -- (b) THE anon= FINGERPRINT, kept. It can no longer be left by this harness, but it is still
  --     exact about what it detects: not one of the domestic migrations' `grant execute on
  --     function` statements names anon, so a DIRECT anon= entry on a domestic definer function
  --     came from outside them. If a blanket grant is ever reinstated, here or on a developer's
  --     database, this still fires.
  select 'direct anon= grant on a domestic definer function',
         'public.' || f.proname || ' is a domestic SECURITY DEFINER function carrying a DIRECT'
         || ' anon= grant, which no migration in this repository issues. Something granted'
         || ' EXECUTE to anon on this database, so this census cannot be measured. Use a'
         || ' database at step 4b.'
  from fn f
  where f.prosecdef
    and f.proname = any (string_to_array(:'dom_funcs', ','))
    and array_to_string(f.proacl, ' ') ~ '(^| )anon='
),

findings as (
  select 1 as sort_group,
         case when c.domestic then 'UNGATED_DEFINER' else 'UNGATED_DEFINER_PLATFORM' end as check_name,
         c.proname || '(' || c.args || ')' as object_name,
         'public.' || c.proname || '(' || c.args || ') is SECURITY DEFINER, EXECUTE is held by'
         || ' authenticated, and neither its body nor anything it calls reaches auth.uid():'
         || ' it answers for every tenant. '
         || case c.provolatile when 'v' then 'VOLATILE (it may write)'
                               when 's' then 'stable' else 'immutable' end
         || ', ' || coalesce(c.searchpath, 'search_path NOT pinned') as detail
  from census c
  union all
  select 1,
         'DEFINER_CENSUS_UNMEASURABLE',
         u.which,
         u.detail
  from unmeasurable u
  union all
  -- Context, not a finding to act on here: a different hazard, measured so the sentence in the
  -- header above stays true without anyone re-deriving it.
  select 1,
         'DEFINER_SEARCH_PATH_UNPINNED',
         f.proname || '(' || f.args || ')',
         'public.' || f.proname || ' is SECURITY DEFINER with no search_path pinned. Not judged by'
         || ' check f (see its header): a separate hazard, reported so the count is visible.'
  from fn f
  where f.prosecdef and f.searchpath is null
  union all
  select 1,
         'DEFINER_CENSUS_UNREADABLE_NAME',
         o.proname,
         'public.' || o.proname || ' has a name this check cannot safely use as a regex, so calls'
         || ' TO it were not traced and some function may be reported as ungated when it is not.'
  from odd_named o
),

summary as (
  select 2 as sort_group,
         'SUMMARY: ' || v.check_name as check_name,
         null::text as object_name,
         count(f.check_name)::text || ' finding(s)' as detail
  from (values
    ('UNGATED_DEFINER'),
    ('UNGATED_DEFINER_PLATFORM'),
    ('DEFINER_CENSUS_UNMEASURABLE'),
    ('DEFINER_SEARCH_PATH_UNPINNED'),
    ('DEFINER_CENSUS_UNREADABLE_NAME')
  ) as v(check_name)
  left join findings f on f.check_name = v.check_name
  group by v.check_name
)

select check_name, object_name, detail
from (select * from findings union all select * from summary) r
order by sort_group, check_name, object_name nulls first;
