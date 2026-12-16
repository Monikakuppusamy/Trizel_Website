-- dom121 · TRZ-179 · 1A-IAM-015 / GAP-P16 · an issued invoice is sealed in the database.
--
-- MEASURED BEFORE THIS FILE EXISTED (clean-room trizel_cleanroom_20261016153146, 16 Oct 2026, base
-- b54f197, seeded). A seat holding only read permissions (platform role lsp_viewer: analytics.view,
-- reports.view, shipments.view, no write permission of any kind), signed in as itself with RLS in force,
-- was not refused when it changed the amounts of an ISSUED invoice, nor when it deleted one: 13 invoices
-- and 72 invoice lines were open to it in that database. It passes the SELECT gate of dom064
-- (analytics.view is on its list) and the permissive UPDATE policy only asks for membership.
--
-- WHAT EXISTED. customer_invoices_lifecycle_guard (dom017, FN006) refuses issued -> cancelled and
-- cancelled -> anything. That is one transition. It does not stop issued -> draft, which re-opens the
-- document, and it says nothing about amounts, tax, the party, the place of supply, the number, the date,
-- the lines under the header, or deletion. Protection of an issued invoice rested on invoiceService and
-- on permissions the database does not check for these tables (GAP-S11, GAP-P16).
--
-- WHAT THIS DOES, AND IT HOLDS FOR EVERY ROLE (a trigger fires for service_role and the table owner too,
-- where a policy would not, which is the point of putting this one in a trigger):
--   1. UPDATE of an issued customer_invoices row is refused (FN013) unless the only change is
--        last_modified          a bookkeeping touch
--        irn                    from NULL to a value, once: the e-invoice reference a GSP returns AFTER
--                               issue (dom013 says "null until a GSP is integrated", ASM-08)
--      Everything else is refused, and that includes any column added to the table later: the comparison
--      is over the whole row (to_jsonb), so a new column is sealed by default and has to be allowed here
--      by name. The message names the columns that changed.
--   2. DELETE of an issued customer_invoices row is refused (FN014).
--   3. INSERT, UPDATE or DELETE of a customer_invoice_lines row whose invoice is issued is refused
--      (FN013, FN014 for a delete). An UPDATE that moves a line from one invoice to another checks both.
--      The parent row is read FOR SHARE, so an issue that commits between the check and the write cannot
--      slip a line in: the issue waits for the writer, or the writer sees `issued` and is refused.
--
-- WHAT IT DELIBERATELY LEAVES ALONE (each is the way an issued invoice legitimately keeps living):
--   the issue transition itself   draft -> issued is an UPDATE of a DRAFT row; the guard fires only
--                                 when OLD.status = 'issued'. Number, date, PO, words and issued_at are
--                                 all written by that one UPDATE, before the seal exists.
--   customer_invoices_lifecycle_guard   unchanged. It sorts BEFORE the new trigger (triggers fire in name
--                                 order, 'lifecycle' < 'seal'), so issued -> cancelled still raises FN006,
--                                 the code the tests and the screens already expect.
--   credit notes                  they read an issued invoice and never write it. A full credit note
--                                 releases invoice_lr_links and moves house_records, neither of which is
--                                 touched here.
--   receipts and provision tracking   invoice_receipts and provision_entries are separate tables.
--   cancellation of a DRAFT       a draft is not issued; its lines and links go as before.
--   a cancelled invoice           not issued, so not sealed. The existing guard already stops it coming back.
--
-- WHAT IT DOES NOT DO. It does not seal invoice_lr_links (a full credit note UPDATES them, to release
-- the LR, so a blanket seal would break it; protecting the link rows needs a column-level rule of its own),
-- it does not seal credit_notes once issued, and it does not stop a row being INSERTED already issued: the
-- fixtures and seeds do that, and an invoice born issued simply has no lines it can still be given.
--
-- THE ESCAPE HATCH IS DELIBERATE. The triggers are ordinary (origin) triggers, so a restore or a
-- logical-replication apply, which run with session_replication_role = replica, are not stopped by them. A
-- person with the table owner's rights can still `alter table ... disable trigger customer_invoices_seal_guard`
-- in a transaction to correct data. That is DDL, and it is recorded only where log_statement or an audit
-- extension is set to record DDL, which this change does not configure. There is no GUC and no
-- session flag that a signed-in seat could set: a bypass a caller can switch on is not a seal.
--
-- DELETE FROM accounts. customer_invoices.account_id references accounts ON DELETE CASCADE, and the cascade
-- deletes the invoices through this trigger, so deleting a tenant that holds an issued invoice is refused
-- with FN014. That is the intended behaviour for a tax record the business is obliged to keep. A tenant with
-- issued invoices is removed by disabling the trigger on purpose, not by accident.
--
-- SECURITY INVOKER, like every guard in dom017 and dom018. The lines guard reads customer_invoices as the
-- caller. Any seat that can write a line also passes the write gate dom122 puts on customer_invoices
-- (same permissions, invoices.create or invoices.admin), so it can read the parent; a seat that cannot
-- read the parent is refused by that gate in the same statement. FN013 / FN014 continue the FN0xx series
-- (FN012 was the last).

-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- 1 · THE HEADER
-- ─────────────────────────────────────────────────────────────────────────────────────────────
create or replace function public.customer_invoices_seal_guard()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_changed text;
begin
  if tg_op = 'DELETE' then
    raise exception 'Invoice % has been issued and cannot be deleted. It is a statutory record; correct it with a credit note (CGST Act s.34).',
      coalesce(old.invoice_number, old.id::text) using errcode = 'FN014';
  end if;

  -- every column that differs, except the two the seal lets through. `irn` only while it is still null.
  select string_agg(n.k, ', ' order by n.k)
    into v_changed
    from jsonb_each(to_jsonb(new)) as n(k, v)
   where n.k <> 'last_modified'
     and not (n.k = 'irn' and old.irn is null)
     and n.v is distinct from (to_jsonb(old) -> n.k);

  if v_changed is not null then
    raise exception 'Invoice % has been issued and is sealed: % cannot be changed. Correct it with a credit note (CGST Act s.34), not an edit.',
      coalesce(old.invoice_number, old.id::text), v_changed using errcode = 'FN013';
  end if;
  return new;
end $$;
comment on function public.customer_invoices_seal_guard() is
  'dom121 · an ISSUED invoice cannot be edited or deleted, by anyone. FN013 = a change (only last_modified, and irn from null, are let through) · FN014 = a delete. The instrument for correcting an issued invoice is a credit note.';

drop trigger if exists customer_invoices_seal_guard on public.customer_invoices;
create trigger customer_invoices_seal_guard
  before update on public.customer_invoices
  for each row when (old.status = 'issued')
  execute function public.customer_invoices_seal_guard();

drop trigger if exists customer_invoices_seal_guard_delete on public.customer_invoices;
create trigger customer_invoices_seal_guard_delete
  before delete on public.customer_invoices
  for each row when (old.status = 'issued')
  execute function public.customer_invoices_seal_guard();

-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- 2 · THE LINES
-- ─────────────────────────────────────────────────────────────────────────────────────────────
create or replace function public.customer_invoice_lines_seal_guard()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_parents uuid[];
  v_id      uuid;
  v_status  text;
  v_number  text;
begin
  -- the invoice(s) whose status decides: the one the line is on and, when an UPDATE moves it, the one it moves to
  v_parents := case tg_op
                 when 'INSERT' then array[new.customer_invoice_id]
                 when 'DELETE' then array[old.customer_invoice_id]
                 when 'UPDATE' then case when old.customer_invoice_id = new.customer_invoice_id
                                         then array[old.customer_invoice_id]
                                         else array[old.customer_invoice_id, new.customer_invoice_id] end
               end;

  foreach v_id in array v_parents loop
    -- a parent that is already gone (the lines of a deleted DRAFT cascade after it) is simply not found
    select ci.status::text, ci.invoice_number into v_status, v_number
      from public.customer_invoices ci where ci.id = v_id
       for share;
    if v_status = 'issued' then
      raise exception 'Invoice % has been issued; its lines are sealed and a line cannot be %. Correct it with a credit note (CGST Act s.34).',
        coalesce(v_number, v_id::text),
        case tg_op when 'INSERT' then 'added' when 'DELETE' then 'deleted' else 'changed' end
        using errcode = case tg_op when 'DELETE' then 'FN014' else 'FN013' end;
    end if;
  end loop;

  return case tg_op when 'DELETE' then old else new end;
end $$;
comment on function public.customer_invoice_lines_seal_guard() is
  'dom121 · a line of an ISSUED invoice cannot be added, changed or deleted. FN013 = added or changed · FN014 = deleted. The parent is read FOR SHARE, so a concurrent issue cannot interleave with the write.';

drop trigger if exists customer_invoice_lines_seal_guard on public.customer_invoice_lines;
create trigger customer_invoice_lines_seal_guard
  before insert or update or delete on public.customer_invoice_lines
  for each row execute function public.customer_invoice_lines_seal_guard();
