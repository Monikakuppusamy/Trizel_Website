#!/bin/bash
# ONE definition of "the schema", shared by every script that needs to compare two databases.
#
# It lived inside schema-snapshot.sh until 23-Aug, when apply-reverse-rehearsal.sh needed the
# same comparison against an EXISTING database rather than one built from scratch. Two copies
# of this query set would drift, and a drifted snapshot diffs clean against another snapshot
# with the same gap - which is rule 12 in miniature. So there is one copy, and both callers
# source it.
#
#   source scripts/lib/schema-dump.sh
#   dump_schema <database> <outfile>      # returns non-zero if any query errored
#
# Nothing it emits depends on the database name, wall-clock time, or a random identifier, so a
# clean diff between two outputs is a fact and not an opinion.

dump_schema() {
  local _db="$1" _out="$2"
  qfail=0
  # ON_ERROR_STOP, and a hard failure if any query errors: a snapshot missing a section would
  # diff clean against another snapshot missing the same section, which is rule 12 in miniature.
  Q() { local o; o=$(psql -At -F '|' -v ON_ERROR_STOP=1 -d "$_db" -c "$1" 2>&1) || { echo "SNAPSHOT QUERY FAILED: $o" >&2; qfail=1; }; printf '%s\n' "$o"; }
  NS="n.nspname not like 'pg_%' and n.nspname <> 'information_schema'"

  {
  echo "── SCHEMAS"
  Q "select n.nspname from pg_namespace n where $NS order by 1"

  echo "── TABLES (schema.name|relkind|rls_enabled|rls_forced)"
  Q "select n.nspname||'.'||c.relname||'|'||c.relkind::text||'|'||c.relrowsecurity||'|'||c.relforcerowsecurity
     from pg_class c join pg_namespace n on n.oid=c.relnamespace
     where c.relkind in ('r','p','v','m','f') and $NS order by 1"

  echo "── COLUMNS (schema.table.column|ordinal|type|nullable|default)"
  Q "select n.nspname||'.'||c.relname||'.'||a.attname||'|'||a.attnum||'|'||format_type(a.atttypid,a.atttypmod)||'|'||(not a.attnotnull)||'|'||coalesce(pg_get_expr(d.adbin,d.adrelid),'')
     from pg_attribute a
     join pg_class c on c.oid=a.attrelid
     join pg_namespace n on n.oid=c.relnamespace
     left join pg_attrdef d on d.adrelid=a.attrelid and d.adnum=a.attnum
     where a.attnum>0 and not a.attisdropped and c.relkind in ('r','p','v','m','f') and $NS
     order by 1, a.attnum"

  echo "── ENUM LABELS (type|sortorder|label)"
  Q "select n.nspname||'.'||t.typname||'|'||e.enumsortorder||'|'||e.enumlabel
     from pg_enum e join pg_type t on t.oid=e.enumtypid join pg_namespace n on n.oid=t.typnamespace
     where $NS order by 1, e.enumsortorder"

  echo "── CONSTRAINTS (schema.table|name|definition)"
  Q "select n.nspname||'.'||c.relname||'|'||con.conname||'|'||pg_get_constraintdef(con.oid)
     from pg_constraint con join pg_class c on c.oid=con.conrelid
     join pg_namespace n on n.oid=c.relnamespace where $NS order by 1"

  echo "── INDEXES"
  Q "select schemaname||'.'||tablename||'|'||indexname||'|'||indexdef from pg_indexes
     where schemaname not like 'pg_%' and schemaname <> 'information_schema' order by 1"

  echo "── POLICIES (schema.table|name|permissive|roles|cmd|md5(qual)|md5(with_check))"
  Q "select schemaname||'.'||tablename||'|'||policyname||'|'||permissive||'|'||roles::text||'|'||cmd||'|'||md5(coalesce(qual,''))||'|'||md5(coalesce(with_check,''))
     from pg_policies where schemaname not like 'pg_%' order by 1"

  echo "── TRIGGERS"
  Q "select n.nspname||'.'||c.relname||'|'||t.tgname||'|'||pg_get_triggerdef(t.oid)
     from pg_trigger t join pg_class c on c.oid=t.tgrelid join pg_namespace n on n.oid=c.relnamespace
     where not t.tgisinternal and $NS order by 1"

  echo "── VIEWS (schema.name|md5(definition))"
  Q "select n.nspname||'.'||c.relname||'|'||md5(pg_get_viewdef(c.oid))
     from pg_class c join pg_namespace n on n.oid=c.relnamespace
     where c.relkind in ('v','m') and $NS order by 1"

  echo "── FUNCTIONS (schema.name(args)|md5(definition))"
  Q "select n.nspname||'.'||p.proname||'('||pg_get_function_identity_arguments(p.oid)||')|'||md5(pg_get_functiondef(p.oid))
     from pg_proc p join pg_namespace n on n.oid=p.pronamespace
     where p.prokind in ('f','p') and $NS order by 1"

  echo "── SEQUENCES"
  Q "select n.nspname||'.'||c.relname from pg_class c join pg_namespace n on n.oid=c.relnamespace
     where c.relkind='S' and $NS order by 1"

  echo "── TABLE GRANTS (grantee|schema.table|privilege)"
  Q "select grantee||'|'||table_schema||'.'||table_name||'|'||privilege_type
     from information_schema.role_table_grants
     where table_schema not like 'pg_%' and table_schema <> 'information_schema' order by 1"

  echo "── COLUMN GRANTS (grantee|schema.table.column|privilege), only where NOT implied by a table grant"
  # role_table_grants above shows table level privileges ONLY, so a privilege narrowed to named
  # COLUMNS is invisible to it, and a fingerprint that cannot see a privilege cannot prove a
  # reverse removed it. dom106 grants `select (id, account_id, provider, is_active, created_at,
  # updated_at, created_by)` on public.ai_provider_api_keys to authenticated, deliberately
  # withholding encrypted_api_key, and none of that appeared in any diff before this section.
  #
  # The anti-join is the whole trick. role_column_grants EXPANDS a table level grant into one row
  # per column per privilege (measured 9 Oct 2026: a plain `grant select, insert` on a 3 column
  # table produces six rows there), so dumping it raw would add tens of thousands of lines that
  # restate the section above. Excluding every privilege the grantee already holds table-wide
  # leaves exactly the column-narrowed ones, which is the set this was blind to.
  Q "select cg.grantee||'|'||cg.table_schema||'.'||cg.table_name||'.'||cg.column_name||'|'||cg.privilege_type
     from information_schema.role_column_grants cg
     where cg.table_schema not like 'pg_%' and cg.table_schema <> 'information_schema'
       and not exists (select 1 from information_schema.role_table_grants tg
                        where tg.table_schema = cg.table_schema and tg.table_name = cg.table_name
                          and tg.grantee = cg.grantee and tg.privilege_type = cg.privilege_type)
     order by 1"

  echo "── COUNTS"
  Q "select 'tables='||count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace where c.relkind in ('r','p') and $NS"
  Q "select 'views='||count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace where c.relkind in ('v','m') and $NS"
  Q "select 'columns='||count(*) from pg_attribute a join pg_class c on c.oid=a.attrelid join pg_namespace n on n.oid=c.relnamespace where a.attnum>0 and not a.attisdropped and c.relkind in ('r','p','v','m','f') and $NS"
  Q "select 'policies='||count(*) from pg_policies where schemaname not like 'pg_%'"
  Q "select 'indexes='||count(*) from pg_indexes where schemaname not like 'pg_%' and schemaname <> 'information_schema'"
  Q "select 'constraints='||count(*) from pg_constraint con join pg_class c on c.oid=con.conrelid join pg_namespace n on n.oid=c.relnamespace where $NS"
  Q "select 'enum_labels='||count(*) from pg_enum e join pg_type t on t.oid=e.enumtypid join pg_namespace n on n.oid=t.typnamespace where $NS"
  Q "select 'functions='||count(*) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where p.prokind in ('f','p') and $NS"
  Q "select 'triggers='||count(*) from pg_trigger t join pg_class c on c.oid=t.tgrelid join pg_namespace n on n.oid=c.relnamespace where not t.tgisinternal and $NS"
  } > "$_out"
  return $qfail
}
