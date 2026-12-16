-- dom188 · TRZ-095 · anon holds no table privilege on public.discrepancy_resolutions and public.invoice_comments.
--
-- WHAT THIS DOES. Two plain statements, `revoke all on table public.<t> from anon`, one per table. Nothing else changes:
-- no policy, no function, no other table, and no other role (authenticated and service_role keep what they hold). A
-- REVOKE of a privilege the role does not hold is a no-op, so the file is idempotent and a second apply changes nothing.
--
-- WHY. Platform migration 20250616120004 (invoice comments) grants all seven table privileges on both tables to anon,
-- authenticated and service_role, as `supabase db diff` writes them. Every policy on both tables is `to authenticated`,
-- and every caller in the repository reads or writes them as a signed-in session (apps/web/app/home/[account]: the
-- invoice loaders and actions, the comment and resolution actions, the tasks loader) or as service_role. Nothing runs as
-- anon against them, so anon's grant was never a decision and nothing needs it. In this build anon also holds no USAGE on
-- schema public (20221215192558_schema.sql); this file does not rely on that and does not change it.
--
-- WHAT WAS MEASURED, AND WHAT WAS NOT (24 Nov 2026, base 8fa6e243, a built clean room).
--   CLEAN ROOM        anon holds SELECT on 3 public tables or views (blog_posts and these two) and INSERT, UPDATE,
--                     DELETE, TRUNCATE, REFERENCES and TRIGGER on exactly these two. After this file: SELECT on
--                     blog_posts only, and nothing else on any public table or view.
--   HOSTED PROJECT    NOT READ. Whether a hosted project's default privileges give anon more than the migrations do is
--                     not known here; this file changes only what anon holds on these two tables. The read-only
--                     statement that lists anon's table privileges on a project, to run before and after the push:
--
--                       select c.relname, p.priv
--                         from pg_class c cross join (values ('SELECT'), ('INSERT'), ('UPDATE'), ('DELETE'),
--                                                            ('TRUNCATE'), ('REFERENCES'), ('TRIGGER')) as p(priv)
--                        where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p', 'v', 'm')
--                          and has_table_privilege('anon', c.oid, p.priv)
--                        order by 1, 2;
--
-- WHAT THIS DOES NOT DO, each one left open on TRZ-095.
--   * authenticated keeps TRUNCATE, REFERENCES and TRIGGER on these two tables and on user_preferences,
--     user_dashboard_widgets and customer_email_preferences (`grant all ... to authenticated` in 20250708120001 and
--     20250724230831).
--   * REFERENCES and TRIGGER on the domestic tables are not changed (held by neither role in a clean room; see
--     domestic/docs/isolation-convention.md section 2.3).
--   * Default privileges are not changed (a decision for the founder, as dom129 records).
--
-- THE FILE CHECKS ITS OWN RESULT. After the revokes it asks the catalogue whether anon still holds any table privilege on
-- either table, by any path (a direct grant, PUBLIC, an inherited role), and stops the migration, naming them, if so.
--
-- THE CENSUS. domestic/migrations/tests/sec_anon_table_privileges.test.sql asks the database which privileges anon holds
-- on any table, view, materialized view or foreign table in public, at table or column level, and fails by
-- name on anything beyond SELECT on blog_posts. Restoring either grant turns it red.
--
-- ROLLING IT BACK. This file creates nothing, so scripts/generate-reverse.py gives it a declared no-op per-file reverse,
-- as it does dom117, dom118 and dom129. Nothing in the repository uses the privileges as anon, so no caller needs them
-- back; a hand rollback would be `grant all on table public.<t> to anon` for each table.

revoke all on table public.discrepancy_resolutions from anon;
revoke all on table public.invoice_comments from anon;

do $$
declare
  still text;
begin
  select string_agg(format('%s %s', t.tbl, p.priv), ', ' order by t.tbl, p.priv)
    into still
    from unnest(array['discrepancy_resolutions', 'invoice_comments']) as t(tbl)
    cross join (values ('SELECT'), ('INSERT'), ('UPDATE'), ('DELETE'), ('TRUNCATE'), ('REFERENCES'), ('TRIGGER'))
      as p(priv)
   where has_table_privilege('anon', format('public.%I', t.tbl)::regclass, p.priv);
  if still is not null then
    raise exception 'dom188: anon still holds after the revoke: % (held through PUBLIC or another role, or the table is owned by a role other than the one running this file)', still;
  end if;
end $$;
