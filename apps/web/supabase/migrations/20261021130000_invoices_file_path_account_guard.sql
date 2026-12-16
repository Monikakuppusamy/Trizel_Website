-- =====================================================
-- FIX: confused deputy on invoice files (public.invoices.file_path)
--
-- invoices_insert and invoices_update (20250617120013_comprehensive_schema_fixes.sql)
-- are membership-only:
--
--   account_id = auth.uid() OR has_role_on_account(account_id)
--
-- and neither says anything about file_path. So any member of tenant B, with no
-- invoices permission at all, could
--
--   1. INSERT a row of its own, status 'received', whose file_path is tenant A's
--      object path in the invoices bucket, or
--   2. UPDATE file_path on a row it can already see.
--
-- The process-invoice edge function (and the process-pending-invoices batch that
-- forwards file_path of every 'received' row of every tenant) then downloaded that
-- object with the SERVICE ROLE and wrote the AI extraction into the row tenant B can
-- read. Object paths reach an attacker through the invoices_vendor_view RLS policy on
-- public.invoices (it is a policy, not a view: to_regclass of that name is NULL; an LSP
-- reads file_path on the shipper rows it is linked to) and through
-- system_audit_log (fixed in 20261021130100).
--
-- This migration closes the database half. The function half (derive the path from
-- the row, check the path, authenticate the caller) ships in
-- apps/web/supabase/functions/process-invoice. The storage bucket policies are scoped
-- by a separate change and are not touched here.
--
-- THE GUARD. A BEFORE INSERT OR UPDATE OF file_path, account_id trigger. For an
-- END-USER session (current_user is authenticated or anon) it enforces:
--
--   PATH SHAPE (an ALLOW-LIST):
--       {account_id}/{segment}[/{segment}...]
--     * the first segment equals the row's account_id. The comparison is
--       case-insensitive; the CANONICAL form is lowercase uuid text (what
--       account_id::text produces), so an upper-case prefix of the own id is
--       accepted and names a different object from the lowercase one.
--     * every further segment matches [A-Za-z0-9_-][A-Za-z0-9._-]*, which means no
--       '%', no backslash, no space, no unicode, no segment that starts with '.',
--       no empty segment and no trailing '/'. At least one further segment, so the
--       last (file) segment is never empty.
--     The real shapes pass: the upload action writes
--     {account_id}/{yyyy-mm-dd}/{ts}-{rand}.{ext} and the extension is now
--     restricted to [A-Za-z0-9]{1,10} in the action.
--     An earlier version refused only a literal '..' segment. That was bypassed by
--     %2e%2e, .%2E and backslash forms, which a WHATWG URL parser (the one Deno's
--     fetch uses) collapses exactly like '..', so the rule is an allow-list.
--
--   INSERT  file_path NULL                      allowed
--           file_path set                       must have the shape above
--   UPDATE  file_path and account_id unchanged  allowed (ordinary updates of any row,
--                                               including legacy path shapes)
--           file_path NULL -> value             must have the shape above
--           file_path value -> anything else    refused (including NULL): once set, an
--                                               end-user session cannot change it
--           account_id changed, file_path set   the existing path is re-tested against
--                                               the NEW account_id. The update policy
--                                               has no account_id guard of its own, and
--                                               this stops a member re-homing an A row
--                                               with A's path into another account.
--
-- service_role, the table owner and any other non-end-user role are not constrained,
-- so backfills and repairs stay possible. SECURITY DEFINER code owned by a privileged
-- role is likewise not constrained; none writes file_path today.
--
-- WHY A TRIGGER AND NOT A CHECK CONSTRAINT. A CHECK validates every existing row when
-- it is added and on every later write of that row. Rows written before the upload
-- action settled on its current shape may have another one, and a CHECK would turn
-- every ordinary status update of such a row into an error. The trigger only looks at
-- file_path when it, or account_id, is being set or changed.
--
-- LEGACY ROWS. A row whose path does not pass the shape test keeps working for every
-- update that changes neither file_path nor account_id. The edge function, however,
-- applies the same shape test before it downloads, so such a row cannot be (re)processed
-- until its path is repaired as service_role. Measure first: see the read-only
-- queries in the PR description.
--
-- RETRY WAS ALREADY NON-FUNCTIONAL. retryProcessingAction writes processing_error and
-- processing_progress, which exist on no table, so it fails before it ever invokes the
-- function. This change only stops it sending storagePath and accountId and otherwise
-- leaves it exactly as it was. Reviving it is a separate decision that needs a status
-- restriction (received/partial only, never an approved or validated invoice) and a
-- restore-on-failure design (enforce_invoice_status_rules raises P0001 when a status is
-- put back to some values).
--
-- NOT CLOSED BY THIS CHANGE (separate follow-ups):
--   * process-pending-invoices and process-incoming-emails are deployed with
--     --no-verify-jwt and perform no caller check, so anyone can trigger AI processing
--     of every tenant's pending items (cost and denial of service, not disclosure).
--   * public.email_attachments has no database guard: a member can write any
--     storage_path on their own email. process-incoming-emails now refuses a path that
--     is not under the email's account and email id, but the Next.js
--     shipment-email-processor.service (~lines 178-180) downloads
--     email_attachments.storage_path with the admin client and no path check. That is
--     the SAME confused-deputy shape as this change fixes and it is NOT covered here.
--   * system_audit_log INSERT stays caller-controlled (see 20261021130100).
--   * The background queue is global and ordered by created_at: a member who can
--     backdate created_at could jump it, and a member can set or clear the HALTED
--     marker in processing_notes on their own tenant's rows.
--   * Gemini and parse failures that return 500 are not halted, and the extraction
--     request hard-codes the application/pdf mime type.
--
-- OPEN ITEMS THAT NEED A STAGING RUN (could not be checked here):
--   * The storage download classifier and the PostgREST filter shapes were checked only
--     against storage-js 2.93.1 on disk (download() wraps every HTTP error as
--     StorageUnknownError with originalError = the Response) and against the PostgREST
--     documentation. The functions import supabase-js 2.39.3 from esm.sh, whose bundle
--     could not be inspected, so its error shapes, FunctionsHttpError.context.status and
--     the quoted filter processing_notes.not.like."HALTED:*" are unconfirmed. A misparsed
--     filter would fail the pending SELECT for every tenant.
--   * Any email attachment skipped by the email path rule is now recorded: the email
--     row's error_message names the skipped files and the email is marked 'failed' when
--     nothing else in it succeeded. It used to be skipped silently.
--
-- RECOVERING A HALTED ROW. The in-app retry is dead (above), so a row whose
-- processing_notes starts with 'HALTED:' can be recovered only by a direct authenticated
-- call to process-invoice (which overwrites the note when it starts) or by service-role
-- SQL that clears the note.
-- =====================================================

create or replace function public.guard_invoice_file_path()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- Only end-user sessions are constrained. current_user is the role the statement
  -- runs as: PostgREST switches to authenticated or anon for a signed-in or anonymous
  -- caller, service_role for the platform's own admin client, and the table owner for
  -- migrations and the SQL editor.
  if current_user not in ('authenticated', 'anon') then
    return new;
  end if;

  if tg_op = 'UPDATE' then
    -- Nothing this guard looks at has changed: ordinary update, any row shape.
    if new.file_path is not distinct from old.file_path
       and new.account_id is not distinct from old.account_id then
      return new;
    end if;

    if new.file_path is distinct from old.file_path and old.file_path is not null then
      raise exception 'invoices.file_path cannot be changed once set'
        using errcode = '42501';
    end if;
    -- here: the path is NULL -> value, or the path is unchanged and account_id moved.
  end if;

  if new.file_path is null then
    return new;
  end if;

  if lower(split_part(new.file_path, '/', 1)) is distinct from new.account_id::text
     or new.file_path !~ '^[0-9A-Fa-f-]{36}(/[A-Za-z0-9_-][A-Za-z0-9._-]*)+$'
  then
    raise exception 'invoices.file_path must be the owning account id followed by plain path segments'
      using errcode = '42501';
  end if;

  return new;
end;
$$;

comment on function public.guard_invoice_file_path() is
  'BEFORE INSERT OR UPDATE OF file_path, account_id on public.invoices. For authenticated/anon sessions: file_path must be {account_id}/{plain segments} (allow-list, lowercase canonical account id) when set or when account_id moves, and once set it cannot be changed. service_role and the owner are exempt. See 20261021130000_invoices_file_path_account_guard.sql.';

drop trigger if exists invoices_guard_file_path on public.invoices;

create trigger invoices_guard_file_path
  before insert or update of file_path, account_id on public.invoices
  for each row
  execute function public.guard_invoice_file_path();
