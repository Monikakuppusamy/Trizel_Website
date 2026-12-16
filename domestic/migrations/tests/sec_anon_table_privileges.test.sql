-- ============================================================================
-- dom188 · TRZ-095 · what anon holds on the public tables and views · pgTAP
-- ============================================================================
-- THE CLAIM. In a built database anon holds exactly one privilege on the tables, views, materialized views and foreign
-- tables of schema public: SELECT on blog_posts (the public blog, 20260810120000). Nothing on
-- public.discrepancy_resolutions or public.invoice_comments, which platform migration 20250616120004 gave anon in full
-- and dom188 takes back.
--
-- WHAT THIS FILE CAN AND CANNOT CATCH. It reads the final state from the catalogue (has_any_column_privilege, which also
-- sees a grant on a single column, and has_table_privilege), so a privilege that reaches anon by any path (a direct
-- grant, PUBLIC, an inherited role) counts, whichever migration or harness step gave it. It does not look at sequences
-- (anon holds USAGE and SELECT on six public sequences in a built clean room, measured 24 Nov 2026 and left open on
-- TRZ-095), at functions (EXECUTE is the definer census's subject), or at schemas other than public. Deleting either revoke from dom188, or a later migration that grants anon a table privilege
-- anywhere in public, turns AN-01 red and names the table and the privilege. It says nothing about a hosted project,
-- whose default privileges this build does not have; the read-only statement in dom188's header answers that there.
-- AN-03 and AN-04 show the probe can see a privilege before its silence is trusted: one that anon legitimately holds,
-- and one granted inside this transaction and rolled back with it.
--
-- AN-01 ASSUMES THE CLEAN ROOM'S DEFAULT PRIVILEGES. On a Supabase stack, whose default privileges give anon SELECT on
-- most of public, AN-01 fails with or without dom188. AN-02, which names only the two tables, is the check that proves
-- the revoke anywhere.
-- ============================================================================
BEGIN;

select plan(4);

-- Table-level and column-level grants on tables, views, materialized views and foreign tables: has_any_column_privilege
-- is true for a table-level grant too, and for a grant on any one column.
create temporary view anon_table_privileges as
  select c.relname::text as tbl, p.priv
    from pg_class c
    cross join (values ('SELECT'), ('INSERT'), ('UPDATE'), ('DELETE'), ('TRUNCATE'), ('REFERENCES'), ('TRIGGER'))
      as p(priv)
   where c.relnamespace = 'public'::regnamespace
     and c.relkind in ('r', 'p', 'v', 'm', 'f')
     and case when p.priv in ('SELECT', 'INSERT', 'UPDATE', 'REFERENCES')
              then has_any_column_privilege('anon', c.oid, p.priv)
              else has_table_privilege('anon', c.oid, p.priv) end;

select set_eq(
  $$ select tbl || ' ' || priv from anon_table_privileges $$,
  $$ values ('blog_posts SELECT') $$,
  'AN-01: anon holds SELECT on blog_posts and no other privilege on any public table or view');

select is(
  (select count(*)::int from anon_table_privileges where tbl in ('discrepancy_resolutions', 'invoice_comments')),
  0,
  'AN-02: anon holds nothing on discrepancy_resolutions or invoice_comments (dom188)');

select is(has_table_privilege('anon', 'public.blog_posts', 'SELECT'), true,
  'AN-03: the probe sees a privilege anon does hold, so its silence above is a reading and not a blind spot');

grant truncate on table public.invoice_comments to anon;
select is(
  (select count(*)::int from anon_table_privileges where tbl = 'invoice_comments' and priv = 'TRUNCATE'),
  1,
  'AN-04: a grant restored on invoice_comments is seen by the probe (rolled back with this transaction)');

select * from finish();
ROLLBACK;
