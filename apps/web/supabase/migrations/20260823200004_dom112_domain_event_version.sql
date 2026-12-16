-- 112 · SVC-01 · the event envelope gets its tenth field: a schema `version`.
--
-- Solution Architecture v0.3 section 9.2 specifies a ten-field event envelope, and Amendment 1 (A3)
-- adopts it. The amendment maps nine of the ten onto columns of public.domain_events. `version` has
-- no column, and this migration adds it.
--
-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- WHY IT IS NEEDED
-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- A consumer reads an event payload by its shape, and until now the only thing that told it the
-- shape was event_type. That is safe exactly as long as no payload ever changes in a way a reader
-- cannot tolerate. The log is append-only (no UPDATE, no DELETE, by design), so the day a payload
-- must change, the old rows and the new rows sit in one table and nothing on a row says which kind
-- it is. `version` says. A producer that changes what MAWB_ASSIGNED means publishes it as version 2,
-- every row already written stays version 1, and a consumer dispatches on (event_type, version).
-- Without it there is no safe order in which to deploy a payload change, and the catalogue only
-- gets more expensive to retrofit.
--
-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- THE COLUMN
-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- `integer not null default 1`, plus a CHECK that it is at least 1.
--
--   integer      a schema version is a small counter. The spec example is `"version": 1`.
--   not null     an event that does not say which shape it carries is the problem being solved.
--   default 1    every existing row IS version 1 (nothing has ever bumped it), and every producer
--                that bypasses the TypeScript publisher (the FIN2 services, the seeds, the SQL
--                commands) must keep working without being edited and must land on 1, not on null.
--                On postgres 11 and later a constant default is metadata only: no table rewrite.
--   check >= 1   the one addition to the obvious shape, and it is here because of the table, not
--                because of taste. The log can never be corrected after the fact, so a version of
--                0 or -3 written by a buggy producer would sit in it for good and misdirect every
--                consumer that ever reads that row. A constraint turns that into a refused insert.
--
-- It is the version of ONE event type's payload, not of the row and not of the catalogue. It is
-- also not the sync cursor: the field API calls domain_events.id `server_version`, and that is a
-- different thing that happens to share a word.
--
-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- HOW emit_domain_event() TAKES IT, AND WHY THE OLD FUNCTION IS DROPPED
-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- p_version integer default 1 goes LAST, after the eight arguments that exist today.
--
-- `create or replace function` cannot do this on its own. Postgres identifies a function by its name
-- AND its input argument types, so a replacement with a ninth argument is a different function and
-- the eight-argument one stays behind. Both would then be callable with the same four to eight
-- arguments, and every such call would fail with `function public.emit_domain_event(...) is not
-- unique`: the four SQL functions that call it (draw_down_spend_authorisation,
-- reverse_spend_drawdown, submit_portal_booking, trz_apply_mawb_assignment), the services that call
-- it by SQL string, and the pgTAP suites. So the eight-argument function is dropped first, by its
-- exact signature, exactly as dom041 drops the superseded rpt_submission_status(text) "rather than
-- left behind to be called by mistake". There is one emit_domain_event after this file, and a
-- pgTAP assertion (domain_event_version.test.sql) holds it to one.
--
-- Nothing is lost by the drop. No object depends on the function: pg_depend records none on the
-- clean-room database, because plpgsql resolves a name at call time and tracks no dependency. The
-- drop is deliberately NOT cascaded, so that had anything depended on it the migration would fail
-- loudly instead of silently dropping the dependent. Every call written against the old signature,
-- positional from four arguments to eight, resolves to the new one because the added argument has a
-- default. Not one existing call site is edited by this migration.
--
-- The body is the dom008 body with `version` added to the insert, and nothing else. In particular
-- the load-bearing property is untouched: the event row and its outbox row are still written by
-- ONE call, in the CALLER transaction, so they commit with the business mutation or not at all.
-- The function is still security invoker with an empty search_path, so row level security on
-- domain_events and outbox is still what decides who may write, and the grant is the same one
-- dom008 made.
--
-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- DEPLOY ORDER, AND TAKING IT BACK
-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- Migration first, code second. The code that passes a ninth argument needs this function; the
-- code that does not keeps working against it. To retreat, retreat in the opposite order.
--
-- scripts/generate-reverse.py gives this file a no-op per-file reverse: the table and the function
-- name belong to dom008, and the generator attributes an object to the first file that creates it.
-- That is the generator's known limit for a migration that only alters what an earlier one owns,
-- and not a claim that nothing needs undoing. The combined REVERSE.sql does cover it, because it
-- drops the table and every public.emit_domain_event whatever its signature. To take this file
-- back ALONE, in this order:
--
--     drop function if exists public.emit_domain_event(uuid, text, uuid, text, jsonb, text, text, uuid, integer);
--     -- re-run the create statement and the grant for the eight-argument form from dom008, then:
--     alter table public.domain_events drop column version;
--
-- Dropping the column discards the stamped versions. Today that is nothing: all of them are 1.

alter table public.domain_events
  add column if not exists version integer not null default 1
  constraint domain_events_version_positive check (version >= 1);

comment on column public.domain_events.version is
  'Schema version of THIS event payload (Solution Architecture v0.3 section 9.2, `version`). Starts at 1 and is bumped, per event_type, when the payload changes in a way an existing consumer cannot read; consumers dispatch on (event_type, version), so old rows stay readable beside new ones. It is not a row version, not the sync cursor (server_version is domain_events.id) and not a revision of the event catalogue. Fixed at write time: the table is append-only, so an event version is never rewritten to match a newer shape.';

-- The eight-argument signature is dropped so that the nine-argument one below REPLACES it instead of
-- sitting beside it. See the header: two overloads would make every existing call ambiguous.
drop function if exists public.emit_domain_event(uuid, text, uuid, text, jsonb, text, text, uuid);

-- One call writes the event AND its outbox row in the caller transaction.
create or replace function public.emit_domain_event(
  p_account_id uuid, p_entity_type text, p_entity_id uuid, p_event_type text,
  p_payload jsonb default '{}'::jsonb, p_source text default 'web',
  p_device_id text default null, p_correlation_id uuid default null,
  p_version integer default 1
) returns bigint language plpgsql security invoker set search_path = '' as $$
declare v_id bigint;
begin
  insert into public.domain_events (account_id, entity_type, entity_id, event_type, actor_user_id, device_id, source, correlation_id, version, payload)
  values (p_account_id, p_entity_type, p_entity_id, p_event_type, auth.uid(), p_device_id, p_source, p_correlation_id, p_version, coalesce(p_payload,'{}'::jsonb))
  returning id into v_id;
  insert into public.outbox (event_id, account_id) values (v_id, p_account_id);
  return v_id;
end $$;
grant execute on function public.emit_domain_event(uuid,text,uuid,text,jsonb,text,text,uuid,integer) to authenticated, service_role;

comment on function public.emit_domain_event(uuid,text,uuid,text,jsonb,text,text,uuid,integer) is
  'ADR-008 · writes the event AND its outbox row in the CALLER transaction, so both commit with the business mutation or neither does. p_version is the schema version of p_payload (dom112, default 1). Every argument after p_event_type has a default, so a call written before p_version existed resolves to this one function unchanged.';
