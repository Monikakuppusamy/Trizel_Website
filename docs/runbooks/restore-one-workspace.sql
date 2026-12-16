-- TRZ-325 · Extract one workspace from a restored copy of an environment.
--
-- Run ONLY in the scratch project a snapshot or point-in-time backup was restored into
-- (docs/runbooks/restore-one-workspace.md, step 4). Never in Dev, staging or production: it creates a schema and
-- copies rows into it. It reads public and writes only to the schema restore_extract.
--
--   psql "<the scratch project's connection string>" -v workspace=<the workspace's account id> -v scratch=yes \
--        -v ON_ERROR_STOP=1 -f docs/runbooks/restore-one-workspace.sql
--
-- What it takes: the workspace's own public.accounts row, then every row in public that references an extracted row
-- through a foreign key, repeated until nothing new is found. That follows the schema itself, so a table added later
-- is covered without editing this file. What it does not take: other accounts (members' personal accounts, the other
-- party of a relationship), reference data nothing of the workspace points down to (locations, currencies), auth.*
-- (the users still exist in the live project) and stored files (a database backup holds storage.objects rows, not
-- the files; see the runbook).
--
-- At the end it prints one line per table: rows extracted, and how many of them are shared: they name ANOTHER account
-- in a column that references public.accounts, or were reached through a row that does. Shared rows belong to two
-- workspaces and are never copied back without Sai's decision, row by row. It then lists, as notices, the tables with
-- an account_id column and no foreign key to accounts, which the walk cannot follow, with this workspace's row count.

-- Refuses unless the caller confirms, with -v scratch=yes, that this is a scratch project.
\if :{?scratch}
\else
  \set scratch no
\endif
\set QUIET on
select (:'scratch' = 'yes') as restore_scratch_confirmed \gset
\if :restore_scratch_confirmed
\else
  do $$ begin raise exception 'Refusing: pass -v scratch=yes to confirm this database is a scratch project (docs/runbooks/restore-one-workspace.md, step 4)'; end $$;
  \quit
\endif
select set_config('restore.workspace', :'workspace', false);
\set QUIET off

do $$
declare
  ws uuid := current_setting('restore.workspace')::uuid;
begin
  if not exists (select 1 from public.accounts where id = ws and not is_personal_account) then
    raise exception 'No team account % in this database', ws;
  end if;

  if exists (select 1 from pg_namespace where nspname = 'restore_extract') then
    raise exception 'Schema restore_extract already exists: drop it first (drop schema restore_extract cascade)';
  end if;
end;
$$;

create schema restore_extract;

-- Every foreign key between two public tables, as (child, parent, child columns, parent columns).
create table restore_extract._fk as
select cc.relname as child,
       pc.relname as parent,
       array(select a.attname from unnest(c.conkey) with ordinality k(n, i)
               join pg_attribute a on a.attrelid = c.conrelid and a.attnum = k.n order by k.i) as child_cols,
       array(select a.attname from unnest(c.confkey) with ordinality k(n, i)
               join pg_attribute a on a.attrelid = c.confrelid and a.attnum = k.n order by k.i) as parent_cols
  from pg_constraint c
  join pg_class cc on cc.oid = c.conrelid
  join pg_namespace cn on cn.oid = cc.relnamespace
  join pg_class pc on pc.oid = c.confrelid
  join pg_namespace pn on pn.oid = pc.relnamespace
 where c.contype = 'f' and cn.nspname = 'public' and pn.nspname = 'public';

create table restore_extract._log (pass int, child text, via text, added bigint);

do $$
declare
  ws uuid := current_setting('restore.workspace')::uuid;
  fk record;
  pass int := 0;
  added bigint;
  total bigint;
  pk text[];
  key_match text;
  dedupe text;
begin
  execute 'create table restore_extract.accounts as select * from public.accounts where id = $1' using ws;

  loop
    pass := pass + 1;
    total := 0;

    for fk in
      select * from restore_extract._fk
       where to_regclass(format('restore_extract.%I', parent)) is not null
         -- Other accounts are never part of this workspace, whatever points at them.
         and child <> 'accounts'
       order by child, parent
    loop
      -- The extracted copy of a table is named after it, in restore_extract.
      if to_regclass(format('restore_extract.%I', fk.child)) is null then
        execute format('create table restore_extract.%I as select * from public.%I where false', fk.child, fk.child);
      end if;

      select string_agg(format('p.%I = c.%I', fk.parent_cols[i], fk.child_cols[i]), ' and ')
        into key_match
        from generate_subscripts(fk.child_cols, 1) i;

      -- Skip rows already extracted, by primary key when the table has one, else by every column.
      select array_agg(a.attname order by k.i)
        into pk
        from pg_index x
        cross join unnest(x.indkey) with ordinality k(n, i)
        join pg_attribute a on a.attrelid = x.indrelid and a.attnum = k.n
       where x.indrelid = format('public.%I', fk.child)::regclass and x.indisprimary;

      if pk is not null then
        select string_agg(format('e.%I = c.%I', col, col), ' and ') into dedupe from unnest(pk) col;
      else
        dedupe := 'e::text = c::text';
      end if;

      execute format(
        'insert into restore_extract.%1$I
           select c.* from public.%1$I c
            where exists (select 1 from restore_extract.%2$I p where %3$s)
              and not exists (select 1 from restore_extract.%1$I e where %4$s)',
        fk.child, fk.parent, key_match, dedupe);

      get diagnostics added = row_count;

      if added > 0 then
        insert into restore_extract._log values (pass, fk.child, fk.parent || '(' || array_to_string(fk.child_cols, ',') || ')', added);
        total := total + added;
      end if;
    end loop;

    exit when total = 0;

    if pass > 50 then
      raise exception 'Extraction did not settle after 50 passes';
    end if;
  end loop;

  -- Drop the tables nothing was found for.
  for fk in select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
             where n.nspname = 'restore_extract' and c.relkind = 'r' and c.relname not like '\_%' loop
    execute format('select count(*) from restore_extract.%I', fk.relname) into added;
    if added = 0 then
      execute format('drop table restore_extract.%I', fk.relname);
    end if;
  end loop;
end;
$$;

-- Shared rows. A row is shared when it names another account in a column that references public.accounts, or when
-- it was reached through a shared row (an audit row under another company's invoice that names this workspace is that
-- company's as much as this one's). Marked by the row's ctid in its extracted table, which nothing here changes.
create table restore_extract._shared (table_name text, row_ctid tid, primary key (table_name, row_ctid));

do $$
declare
  ws uuid := current_setting('restore.workspace')::uuid;
  t record;
  fk record;
  other_account text;
  key_match text;
  added bigint;
  total bigint;
  pass int := 0;
begin
  -- 1. the rows that name another account themselves
  for t in select c.relname from pg_class c join pg_namespace s on s.oid = c.relnamespace
            where s.nspname = 'restore_extract' and c.relkind = 'r' and c.relname not like '\_%' and c.relname <> 'accounts' loop
    select string_agg(format('(e.%I is not null and e.%I <> %L)', f.child_cols[1], f.child_cols[1], ws), ' or ')
      into other_account
      from restore_extract._fk f
     where f.child = t.relname and f.parent = 'accounts' and array_length(f.child_cols, 1) = 1;

    if other_account is not null then
      execute format('insert into restore_extract._shared select %L, e.ctid from restore_extract.%I e where %s on conflict do nothing',
                     t.relname, t.relname, other_account);
    end if;
  end loop;

  -- 2. the rows reached through a shared row, until nothing new turns up
  loop
    pass := pass + 1;
    total := 0;

    for fk in
      select * from restore_extract._fk
       where child <> 'accounts' and parent <> 'accounts'
         and to_regclass(format('restore_extract.%I', child)) is not null
         and to_regclass(format('restore_extract.%I', parent)) is not null
    loop
      select string_agg(format('p.%I = c.%I', fk.parent_cols[i], fk.child_cols[i]), ' and ')
        into key_match
        from generate_subscripts(fk.child_cols, 1) i;

      execute format(
        'insert into restore_extract._shared
           select %1$L, c.ctid from restore_extract.%2$I c
            where exists (select 1 from restore_extract.%3$I p
                            join restore_extract._shared sp on sp.table_name = %4$L and sp.row_ctid = p.ctid
                           where %5$s)
           on conflict do nothing',
        fk.child, fk.child, fk.parent, fk.parent, key_match);

      get diagnostics added = row_count;
      total := total + added;
    end loop;

    exit when total = 0;

    if pass > 50 then
      raise exception 'Shared rows did not settle after 50 passes';
    end if;
  end loop;
end;
$$;

-- The summary: rows per table, and how many of them are shared.
create table restore_extract._summary (table_name text primary key, extracted_rows bigint, shared_rows bigint);

do $$
declare
  t record;
  n bigint;
  shared bigint;
begin
  for t in select c.relname from pg_class c join pg_namespace s on s.oid = c.relnamespace
            where s.nspname = 'restore_extract' and c.relkind = 'r' and c.relname not like '\_%' loop
    execute format('select count(*) from restore_extract.%I', t.relname) into n;
    select count(*) into shared from restore_extract._shared where table_name = t.relname;
    insert into restore_extract._summary values (t.relname, n, shared);
  end loop;
end;
$$;

select table_name, extracted_rows, shared_rows from restore_extract._summary order by table_name;
select count(*) as tables, sum(extracted_rows) as rows, sum(shared_rows) as shared_rows from restore_extract._summary;

-- Not followed: tables with an account_id column and no foreign key to public.accounts (made with CREATE TABLE AS, for
-- example). Their rows for this workspace are listed here and are not in the extract.
do $$
declare
  ws uuid := current_setting('restore.workspace')::uuid;
  t record;
  n bigint;
begin
  for t in
    select c.table_name
      from information_schema.columns c
      join information_schema.tables tb on tb.table_schema = c.table_schema and tb.table_name = c.table_name
     where c.table_schema = 'public' and c.column_name = 'account_id' and tb.table_type = 'BASE TABLE'
       and c.data_type = 'uuid'
       and not exists (select 1 from restore_extract._fk f where f.child = c.table_name and f.parent = 'accounts'
                         and f.child_cols = array['account_id']::name[])
     order by 1
  loop
    execute format('select count(*) from public.%I where account_id = $1', t.table_name) using ws into n;
    raise notice 'not followed: public.% has an account_id and no foreign key to accounts; % row(s) for this workspace', t.table_name, n;
  end loop;
end;
$$;
