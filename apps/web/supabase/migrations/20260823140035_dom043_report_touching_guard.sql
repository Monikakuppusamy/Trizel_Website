-- TRZ-RPT · 043 · the touching-guard (AT-WEBQ-010)
--
-- THE RULE THIS ENFORCES. A report query reads the reporting projection and never an operational
-- table (docs/06 §6.2). The reason is on the record: docs/03 §8, commit 479012b5 — a wide paging
-- query over an RLS-heavy operational table went quadratic, blew the 8-second statement timeout and
-- returned an EMPTY RESULT SET rather than an error. Nobody noticed, because a report that returns
-- nothing looks like a quiet day.
--
-- A rule that lives only in a comment is a rule that will be broken by the next person who needs one
-- more column and finds it two joins away. So this file makes it a test. Three layers, each catching
-- a different way of getting it wrong:
--
--   1. public.rpt_report_dependencies()          STRUCTURAL. Walks pg_depend TRANSITIVELY from every
--                                                view named in rpt_report_catalogue and reports every
--                                                relation it ultimately reads. pgTAP asserts that not
--                                                one of them is outside the projection. Catches a view
--                                                edited to join house_records, and catches it through
--                                                an innocent-looking intermediate view too.
--   2. public.rpt_assert_projection_only(sql)    QUERY-LEVEL. Probes an arbitrary SELECT by creating
--                                                it as a temporary view and walking the same
--                                                dependencies, then raises with the offending relation
--                                                named. Catches an endpoint that bypasses the views.
--   3. assertProjectionOnly() in TypeScript      ROUTE-LEVEL, packages/demo-api/routes/rpt.ts. Every
--                                                SQL string the report API builds passes through it
--                                                before execution; a vitest feeds it a query touching
--                                                house_records and asserts it throws.
--
-- WHAT COUNTS AS THE PROJECTION. Exactly the `public.rpt_*` relations created by 040 and 042. Stated
-- once, in rpt_is_projection_relation(), so the three layers cannot drift apart.

-- ─────────────────────────────────────────────────────────────────────────────────────────────────
-- the allow-list, in one place
-- ─────────────────────────────────────────────────────────────────────────────────────────────────
create or replace function public.rpt_is_projection_relation(p_schema text, p_relation text)
returns boolean language sql immutable set search_path = '' as $$
  select p_schema = 'public' and p_relation like 'rpt\_%'
$$;
comment on function public.rpt_is_projection_relation(text, text) is
  'AT-WEBQ-010 · the single definition of "a reporting projection relation". Every guard layer reads this and nothing else.';
grant execute on function public.rpt_is_projection_relation(text, text) to authenticated, service_role;

-- ─────────────────────────────────────────────────────────────────────────────────────────────────
-- transitive relation dependencies of a view
--
-- pg_depend records a view's references as dependencies of its REWRITE RULE, not of the view itself,
-- which is why the join goes through pg_rewrite. refclassid is pinned to pg_class: without it a
-- function oid (rpt_ist_date, used by the POD Pending view) can collide with a table oid and the
-- guard would report a relation that was never read. Recursion follows view-on-view chains, because
-- "my report only reads one clean view" is the most likely way this rule gets broken by accident.
-- ─────────────────────────────────────────────────────────────────────────────────────────────────
create or replace function public.rpt_relation_dependencies(p_relation regclass)
returns table (referenced_schema text, referenced_relation text, referenced_kind text, depth integer)
language sql stable security invoker set search_path = '' as $$
  with recursive walk (oid, depth) as (
    select p_relation::oid, 0
    union
    select d.refobjid, w.depth + 1
    from walk w
    join pg_catalog.pg_rewrite r on r.ev_class = w.oid
    join pg_catalog.pg_depend  d on d.objid = r.oid
                                and d.classid    = 'pg_catalog.pg_rewrite'::regclass
                                and d.refclassid = 'pg_catalog.pg_class'::regclass
    where d.refobjid <> w.oid
      and w.depth < 12                      -- a safety net, not an expected bound
  )
  select n.nspname::text, c.relname::text, c.relkind::text, w.depth
  from walk w
  join pg_catalog.pg_class c on c.oid = w.oid
  join pg_catalog.pg_namespace n on n.oid = c.relnamespace
  where w.depth > 0
$$;
comment on function public.rpt_relation_dependencies(regclass) is
  'AT-WEBQ-010 · every relation a view ultimately reads, following view-on-view chains.';
grant execute on function public.rpt_relation_dependencies(regclass) to authenticated, service_role;

-- ─────────────────────────────────────────────────────────────────────────────────────────────────
-- LAYER 1 · every catalogued report, every relation it reads
-- ─────────────────────────────────────────────────────────────────────────────────────────────────
create or replace function public.rpt_report_dependencies()
returns table (report_key text, view_name text, referenced_schema text, referenced_relation text,
               referenced_kind text, depth integer, is_projection boolean)
language sql stable security invoker set search_path = '' as $$
  select rc.report_key, rc.view_name, d.referenced_schema, d.referenced_relation,
         d.referenced_kind, d.depth,
         public.rpt_is_projection_relation(d.referenced_schema, d.referenced_relation)
  from public.rpt_report_catalogue rc
  cross join lateral public.rpt_relation_dependencies(('public.' || rc.view_name)::regclass) d
  order by rc.sort_order, d.depth, d.referenced_relation
$$;
comment on function public.rpt_report_dependencies() is
  'AT-WEBQ-010 layer 1 · the structural guard. pgTAP asserts every row has is_projection = true.';
grant execute on function public.rpt_report_dependencies() to authenticated, service_role;

-- The one-line verdict, for a test and for the API's own health line.
create or replace function public.rpt_report_guard_violations()
returns table (report_key text, view_name text, referenced_schema text, referenced_relation text, depth integer)
language sql stable security invoker set search_path = '' as $$
  select d.report_key, d.view_name, d.referenced_schema, d.referenced_relation, d.depth
  from public.rpt_report_dependencies() d
  where not d.is_projection
$$;
comment on function public.rpt_report_guard_violations() is
  'AT-WEBQ-010 · empty means every one of the 13 reports reads the projection and nothing else.';
grant execute on function public.rpt_report_guard_violations() to authenticated, service_role;

-- ─────────────────────────────────────────────────────────────────────────────────────────────────
-- LAYER 2 · probe an arbitrary SELECT
--
-- Creates the statement as a TEMPORARY VIEW and walks its dependencies, then drops it. A temp view is
-- used rather than EXPLAIN because dependencies are what the rule is about, and because EXPLAIN on a
-- parameterised statement needs the parameter values, which the rule does not care about.
--
-- SECURITY INVOKER, and it must stay that way: the function executes text it is given, so it runs as
-- the caller with the caller's privileges and can therefore do nothing the caller could not already
-- do directly. It is a guard, not a gateway. It additionally refuses anything that is not a single
-- SELECT/WITH statement, so a caller cannot smuggle a second statement past the CREATE VIEW.
-- ─────────────────────────────────────────────────────────────────────────────────────────────────
create or replace function public.rpt_assert_projection_only(p_sql text)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  v_sql   text;
  v_name  text;
  v_oid   oid;
  v_bad   text[];
  v_all   text[];
begin
  v_sql := btrim(coalesce(p_sql, ''));
  v_sql := regexp_replace(v_sql, ';\s*$', '');           -- one trailing semicolon is fine
  if v_sql = '' then
    raise exception 'rpt_assert_projection_only: no statement given' using errcode = 'RPT01';
  end if;
  if v_sql !~* '^(select|with)\M' then
    raise exception 'rpt_assert_projection_only: only a single SELECT (or WITH) may be a report query; got: %',
      left(v_sql, 60) using errcode = 'RPT02';
  end if;
  if v_sql ~ ';' then
    raise exception 'rpt_assert_projection_only: a report query is ONE statement; a semicolon was found'
      using errcode = 'RPT02';
  end if;

  v_name := 'rpt_guard_' || replace(extensions.uuid_generate_v4()::text, '-', '');
  begin
    execute format('create temporary view %I as %s', v_name, v_sql);
  exception when others then
    raise exception 'rpt_assert_projection_only: the statement could not be planned: %', sqlerrm
      using errcode = 'RPT03';
  end;

  v_oid := pg_catalog.to_regclass('pg_temp.' || quote_ident(v_name));

  select array_agg(distinct d.referenced_schema || '.' || d.referenced_relation),
         array_agg(distinct d.referenced_schema || '.' || d.referenced_relation)
           filter (where not public.rpt_is_projection_relation(d.referenced_schema, d.referenced_relation))
    into v_all, v_bad
  from public.rpt_relation_dependencies(v_oid) d
  where d.referenced_relation <> v_name;

  execute format('drop view pg_temp.%I', v_name);

  if v_bad is not null and array_length(v_bad, 1) > 0 then
    raise exception 'AT-WEBQ-010 · a report query may not read an operational table. It reads: %',
      array_to_string(v_bad, ', ')
      using errcode = 'RPT10',
            hint = 'Reports read public.rpt_* only (docs/06 §6.2; the incident is docs/03 §8). Add the column to the projection in migration 040 and to the projector in 041 instead of joining it here.';
  end if;

  return jsonb_build_object('ok', true, 'relations', coalesce(v_all, '{}'));
end $$;
comment on function public.rpt_assert_projection_only(text) is
  'AT-WEBQ-010 layer 2 · raises RPT10 naming the offending relation when a SELECT reads anything outside public.rpt_*.';
grant execute on function public.rpt_assert_projection_only(text) to authenticated, service_role;
