-- dom134 · FIN · an issued credit note is sealed in the database, exactly as dom121 sealed an issued invoice.
--
-- THE DEFECT (finance audit A2, P1-7, found again by the review of dom131). dom121 seals an issued CUSTOMER INVOICE and says in
-- so many words that it "does not seal credit_notes once issued". A credit note is the instrument that corrects a sealed invoice,
-- and it was the one money document nothing protected. The write gate (dom122) admits any seat holding invoices.create to
-- UPDATE and DELETE a credit note, and the table's own triggers (dom017) only cap the amount at issue. Measured on the review
-- copy, as an accounts seat:
--   * after a full-value credit note and a re-bill, `update credit_notes set status = 'cancelled'` and `delete from
--     credit_notes` both succeeded, which un-reverses the first invoice: two live invoices for one slot and the customer owed
--     twice (dom131's rule reads the credit note, so a credit note that can be undone undoes the rule);
--   * a direct INSERT of a credit note already 'issued', scope 'full', every amount 0, was accepted;
--   * an issued credit note's amounts, invoice link and number could be edited in place.
--
-- WHAT THIS DOES, and it holds for every role (a trigger fires for service_role and the table owner too, which a policy does not).
--   credit_notes
--     INSERT  only as a DRAFT (FN015). A document is born a draft and becomes issued by one UPDATE, the way the service and the
--             seed do it, so every issued credit note has passed the issue checks below. (The dom017 triggers that cap the
--             amount and mirror the GST fire on that UPDATE; they do not fire on an INSERT of an already issued row, which is
--             how a phantom note got in.)
--     UPDATE  of an ISSUED or CANCELLED row is refused (FN015) unless the only change is last_modified, or irn going from NULL to
--             a value once (the reference a GSP returns after issue, as for invoices). The comparison is over the whole row
--             (to_jsonb), so a column added later is sealed by default. The service used to set documents_withdrawn in a second
--             UPDATE after issuing; it now sets it in the issuing UPDATE, which is the one place a draft may change anything.
--     UPDATE  draft -> issued is the issue transition. It runs credit_note_issue_checks() and is refused (FN017) unless ALL of:
--               1. it has at least one line, and its header (taxable, disbursement, CGST, SGST, IGST, grand total) equals the sum of
--                  its lines;
--               2. every line credits a line of THIS invoice (same shipment, same disbursement flag), a positive amount, at the
--                  SAME GST RATE the invoice line carried, with tax equal to the invoice's own arithmetic: the tax of that taxable
--                  value rounded per component at that rate, or, when the line is the one that FINISHES crediting that invoice
--                  line, exactly the tax the invoice line still has left (invoice line tax less tax already credited on it by
--                  issued notes). The remainder rule is what lets the last credit land on the invoice's own paisa: re-rounding the
--                  last piece can leave a reversal a paisa short of the invoice, or a paisa over the cap (FN008), so a full note
--                  that issues always ends exactly on the invoice (see the KNOWN LIMIT below for what it does not cure). dom017's FN007 mirrors only the HEADER (gst type, place of
--                  supply, route), which is why a draft line with the right taxable value and no tax used to get through;
--              3. scope decides coverage: a scope 'full' note must, with the issued notes before it, credit EVERY paisa of EVERY
--                  line of the invoice (taxable, and with rule 2 the tax and the disbursement that goes with it), and a scope
--                  'partial' note must not. A note that reverses the whole invoice is therefore always 'full' and always releases
--                  the LRs, and a note that releases the LRs always reversed the whole invoice. The service only releases links
--                  when cn.scope = 'full'; this is the check that makes that flag mean what it says;
--              4. nothing else issues against the same invoice at the same moment (a per-invoice advisory lock), and the
--                  transaction is READ COMMITTED (FN018 otherwise), because rules 2 and 3 read the notes issued before this one.
--             The cap guard (FN008 total, FN009 per line) and GST mirror (FN007) of dom017 run first and keep their codes.
--             draft -> cancelled, and any edit of a draft, are allowed.
--     DELETE  of anything but a draft is refused (FN016).
--     KNOWN LIMIT (stated plainly; the design fix is the FOLLOW-UP below, deliberately NOT implemented here). The remainder rule makes any
--     full note that CAN be issued end exactly on the invoice's own paisa. It does not make every invoice completable. A non-final
--     PARTIAL credit is taxed by rounding that piece alone, so if an invoice line is credited in several partial pieces at a rate
--     where each piece rounds its tax UP, the tax credited so far can exceed the tax the line has in total. The line's remainder tax
--     is then negative, the final full note cannot carry it (raw 23514 credit_notes_nonneg), and the invoice cannot be completed.
--     No money moves wrongly: credited equals the grand total and the customer owes nothing. But the last paise of taxable value can
--     never be credited, no full note releases the LRs, so they stay linked and the slot stays held. Reviewer examples: a 5-paise line
--     at 28% with partials of 2 and 2; a 10-paise line at 18% with three partials of 3; a 100003-paise line at IGST 18% with four
--     partials of 25003, 25003, 25003 and 24993. FOLLOW-UP: tax each partial on a CUMULATIVE basis (round(cumulative taxable x rate)
--     minus the tax already credited), in both creditNoteService and this check, so the pieces always add up to the line's own tax.
--   credit_note_lines
--     INSERT / UPDATE / DELETE only while the parent credit note is a draft (FN015, FN016 for a delete). The parent row is read
--             FOR SHARE, so an issue that commits between the check and the write cannot slip a line in. A line whose parent has
--             already been deleted (the cascade from deleting a DRAFT credit note) is simply not found and goes with it.
--
-- WHAT THE SEAL COSTS THE BUSINESS, plainly. After this migration NO seat can correct a mistaken issued credit note: not edit it,
-- not cancel it, not delete it, and not its lines. Only the database owner can, by DDL (disabling the trigger in a transaction).
-- There is no debit note and no supplementary invoice in the product (audit section 1), so:
--   * money over-credited on a PARTIAL credit note cannot be recovered through the product;
--   * a wrong FULL credit note can only be answered by re-billing the shipments it released.
-- That is the same bargain dom121 struck for invoices, and for the same reason (CGST Act s.34: a tax document is corrected by
-- another document, never by an edit), but invoices have the credit note as their corrector and credit notes do not yet have one.
-- The check above exists so that the commonest mistake, a note that credits something other than what the invoice charged, is
-- refused BEFORE it becomes unfixable.
--
-- WHAT IT DELIBERATELY LEAVES ALONE. Drafting and cancelling a draft; the dom017 cap guard (FN008, FN009) and GST mirror (FN007),
-- which fire first (trigger name order: credit_notes_cap_guard, credit_notes_mirror_invoice_gst, credit_notes_seal_guard), so
-- their errors keep their codes; the invoice_lr_links release, the PO ledger reversal and the document withdrawal that a full
-- credit note performs (separate tables, separate rules); cancelling or reversing an ISSUED credit note, which does not exist as
-- a document and is not invented here (a mistaken credit note is corrected by a debit note, which does not exist either: audit
-- section 1). DELETE FROM accounts cascades into credit_notes, so deleting a tenant that holds an issued credit note is refused
-- with FN016, as it already is for an issued invoice (FN014): a tax record the business is obliged to keep.
--
-- THE ESCAPE HATCH IS THE SAME AS dom121's, ON PURPOSE. The triggers are ordinary (origin) triggers, so a restore or a logical
-- replication apply (session_replication_role = replica) is not stopped by them, and the table owner can disable them in a
-- transaction to correct data. That is DDL. There is no GUC and no session flag a signed-in seat could set.
--
-- SECURITY. All three functions are SECURITY INVOKER with a pinned search_path. No table, no policy, no grant changes, so the
-- write-gate census (writeGates.integration.test.ts: credit_notes and credit_note_lines already carry per-command gates from
-- dom122) and the TRUNCATE census (dom129) have nothing new to cover. The error codes continue the FN0xx series after
-- dom121's FN013/FN014; FN018 is shared with dom131 (the isolation-level refusal).
-- credit_note_issue_checks() is granted EXECUTE to authenticated and service_role because the trigger calls it as the writer.
--
-- RE-RUNNABLE: create or replace, drop trigger if exists.
--
-- ORDER OF THIS FILE'S FUNCTIONS: credit_note_issue_checks() is called by credit_notes_seal_guard(); both are created before the trigger.
--
-- RANGE ORDER (rule 9): references public.credit_notes and public.credit_note_lines (017). Both LOWER than 134.
--
-- TO TAKE THIS OFF BY HAND: drop trigger credit_notes_seal_guard on public.credit_notes; drop trigger credit_note_lines_seal_guard
-- on public.credit_note_lines;

-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- 0 · WHAT A DRAFT MUST BE BEFORE IT BECOMES A TAX DOCUMENT
-- ─────────────────────────────────────────────────────────────────────────────────────────────
create or replace function public.credit_note_issue_checks(p_cn public.credit_notes)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_lines   record;
  r         record;
  v_prior   record;
  v_bp      int;
  v_cbp     int;
  v_sbp     int;
  v_ibp     int;
  v_e_cgst  bigint;
  v_e_sgst  bigint;
  v_e_igst  bigint;
  v_final   boolean;
  v_open    int;
begin
  -- rules 2 and 3 read the notes issued BEFORE this one, which needs a fresh snapshot after the lock below: READ COMMITTED only
  if current_setting('transaction_isolation') <> 'read committed' then
    raise exception 'A credit note can only be issued at READ COMMITTED, and this transaction runs at %; issue it at READ COMMITTED',
      current_setting('transaction_isolation') using errcode = 'FN018';
  end if;
  -- one issue per invoice at a time: two notes issued together would each see the other as not yet issued
  perform pg_advisory_xact_lock(hashtextextended('credit_note_issue|' || p_cn.customer_invoice_id::text, 0));

  -- rule 1 · it has lines, and the header is what the lines add up to
  select count(*)::int                                                              as n,
         coalesce(sum(l.taxable_paise)  filter (where not l.is_disbursement), 0)    as taxable,
         coalesce(sum(l.taxable_paise)  filter (where l.is_disbursement), 0)        as disbursement,
         coalesce(sum(l.cgst_paise), 0)                                             as cgst,
         coalesce(sum(l.sgst_paise), 0)                                             as sgst,
         coalesce(sum(l.igst_paise), 0)                                             as igst,
         coalesce(sum(l.line_total_paise), 0)                                       as total
    into v_lines
    from public.credit_note_lines l where l.credit_note_id = p_cn.id;
  if v_lines.n = 0
     or p_cn.taxable_paise      <> v_lines.taxable
     or p_cn.disbursement_paise <> v_lines.disbursement
     or p_cn.cgst_paise         <> v_lines.cgst
     or p_cn.sgst_paise         <> v_lines.sgst
     or p_cn.igst_paise         <> v_lines.igst
     or p_cn.grand_total_paise  <> v_lines.total then
    raise exception 'A credit note cannot be issued unless its lines are what its header says: % line(s) sum to % paise against a header of % paise.',
      v_lines.n, v_lines.total, p_cn.grand_total_paise using errcode = 'FN017';
  end if;

  -- rule 2 · each line mirrors the invoice line it credits
  for r in
    select l.line_no, l.taxable_paise, l.is_disbursement, l.gst_rate_pct, l.house_record_id,
           l.cgst_paise, l.sgst_paise, l.igst_paise, l.customer_invoice_line_id,
           il.id as il_id, il.customer_invoice_id as il_invoice, il.house_record_id as il_hr, il.is_disbursement as il_disb,
           il.gst_rate_pct as il_rate, il.taxable_paise as il_taxable,
           il.cgst_paise as il_cgst, il.sgst_paise as il_sgst, il.igst_paise as il_igst
      from public.credit_note_lines l
      left join public.customer_invoice_lines il on il.id = l.customer_invoice_line_id
     where l.credit_note_id = p_cn.id
     order by l.line_no
  loop
    if r.il_id is null or r.il_invoice <> p_cn.customer_invoice_id then
      raise exception 'Credit note line % credits a line that is not on invoice %.', r.line_no, p_cn.customer_invoice_id using errcode = 'FN017';
    end if;
    if r.house_record_id <> r.il_hr or r.is_disbursement <> r.il_disb then
      raise exception 'Credit note line % does not match the shipment or the disbursement flag of the invoice line it credits.', r.line_no using errcode = 'FN017';
    end if;
    if r.taxable_paise <= 0 then
      raise exception 'Credit note line % credits no value; a line that credits nothing is not a line.', r.line_no using errcode = 'FN017';
    end if;
    if r.gst_rate_pct <> r.il_rate then
      raise exception 'Credit note line % carries GST rate % but the invoice line carried %; a credit note reverses the tax that was charged.',
        r.line_no, r.gst_rate_pct, r.il_rate using errcode = 'FN017';
    end if;

    select coalesce(sum(x.taxable_paise), 0) as taxable, coalesce(sum(x.cgst_paise), 0) as cgst,
           coalesce(sum(x.sgst_paise), 0) as sgst, coalesce(sum(x.igst_paise), 0) as igst
      into v_prior
      from public.credit_note_lines x
      join public.credit_notes c on c.id = x.credit_note_id and c.status = 'issued'
     where x.customer_invoice_line_id = r.il_id and c.id <> p_cn.id;

    v_final := (v_prior.taxable + r.taxable_paise = r.il_taxable);
    if v_final then
      -- the last credit of this invoice line takes exactly the tax the line has left
      v_e_cgst := r.il_cgst - v_prior.cgst;
      v_e_sgst := r.il_sgst - v_prior.sgst;
      v_e_igst := r.il_igst - v_prior.igst;
    else
      -- the invoice's own arithmetic (gst.ts): basis points from the rate, the odd one on SGST, each component rounded half up
      v_bp  := round(r.il_rate * 100)::int;
      if p_cn.gst_type = 'cgst_sgst' then
        v_cbp := floor(v_bp / 2.0)::int; v_sbp := v_bp - v_cbp; v_ibp := 0;
      else
        v_cbp := 0; v_sbp := 0; v_ibp := v_bp;
      end if;
      v_e_cgst := round((r.taxable_paise * v_cbp)::numeric / 10000);
      v_e_sgst := round((r.taxable_paise * v_sbp)::numeric / 10000);
      v_e_igst := round((r.taxable_paise * v_ibp)::numeric / 10000);
    end if;
    if r.cgst_paise <> v_e_cgst or r.sgst_paise <> v_e_sgst or r.igst_paise <> v_e_igst then
      raise exception 'Credit note line % carries tax (cgst %, sgst %, igst %) but the invoice line''s own arithmetic gives (cgst %, sgst %, igst %)%.',
        r.line_no, r.cgst_paise, r.sgst_paise, r.igst_paise, v_e_cgst, v_e_sgst, v_e_igst,
        case when v_final then ' for the credit that finishes the line' else '' end using errcode = 'FN017';
    end if;
  end loop;

  -- rule 3 · scope decides coverage: how many invoice lines would still have something left once this note is counted
  select count(*)::int into v_open
    from public.customer_invoice_lines il
   where il.customer_invoice_id = p_cn.customer_invoice_id
     and il.taxable_paise <> (select coalesce(sum(x.taxable_paise), 0)
                                from public.credit_note_lines x
                                join public.credit_notes c on c.id = x.credit_note_id
                               where x.customer_invoice_line_id = il.id and (c.status = 'issued' or c.id = p_cn.id));
  if p_cn.scope = 'full' and v_open > 0 then
    raise exception 'A scope-full credit note must credit every line of the invoice to the last paisa; % line(s) would still have value left. Credit them, or issue a partial credit note.', v_open
      using errcode = 'FN017';
  end if;
  if p_cn.scope = 'partial' and v_open = 0 then
    raise exception 'This credit note, with those before it, credits the whole invoice, so its scope is full and not partial.' using errcode = 'FN017';
  end if;
end $$;
comment on function public.credit_note_issue_checks(public.credit_notes) is
  'dom134 · what a draft credit note must be before it is issued (FN017 unless all hold; FN018 above READ COMMITTED): lines that add up to the header; each line a positive credit of a line of THIS invoice at the invoice line''s own GST rate and tax (the rounded tax, or exactly the tax the line has left when this credit finishes it); scope full if and only if, with the notes issued before it, every line of the invoice is credited to the last paisa. Serialised per invoice by an advisory lock.';
grant execute on function public.credit_note_issue_checks(public.credit_notes) to authenticated, service_role;

-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- 1 · THE HEADER
-- ─────────────────────────────────────────────────────────────────────────────────────────────
create or replace function public.credit_notes_seal_guard()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_changed text;
begin
  if tg_op = 'DELETE' then
    if old.status <> 'draft' then
      raise exception 'Credit note % is % and cannot be deleted. It is a statutory record (CGST Act s.34).',
        coalesce(old.credit_note_number, old.id::text), old.status using errcode = 'FN016';
    end if;
    return old;
  end if;

  if tg_op = 'INSERT' then
    if new.status <> 'draft' then
      raise exception 'A credit note is raised as a draft and issued by an update, so that the issue checks run; it cannot be inserted as %.',
        new.status using errcode = 'FN015';
    end if;
    return new;
  end if;

  -- UPDATE
  if old.status in ('issued', 'cancelled') then
    select string_agg(n.k, ', ' order by n.k)
      into v_changed
      from jsonb_each(to_jsonb(new)) as n(k, v)
     where n.k <> 'last_modified'
       and not (n.k = 'irn' and old.irn is null and old.status = 'issued')
       and n.v is distinct from (to_jsonb(old) -> n.k);
    if v_changed is not null then
      raise exception 'Credit note % is % and is sealed: % cannot be changed.',
        coalesce(old.credit_note_number, old.id::text), old.status, v_changed using errcode = 'FN015';
    end if;
    return new;
  end if;

  -- old.status = 'draft'
  if new.status = 'issued' then
    perform public.credit_note_issue_checks(new);
  end if;
  return new;
end $$;
comment on function public.credit_notes_seal_guard() is
  'dom134 · an ISSUED or CANCELLED credit note cannot be edited or deleted, by anyone (only last_modified, and irn from null once on an issued one, are let through): FN015 = a change or an insert that is not a draft · FN016 = a delete · FN017 and FN018 come from credit_note_issue_checks() when a draft is issued. A draft may be edited, cancelled or deleted.';

drop trigger if exists credit_notes_seal_guard on public.credit_notes;
create trigger credit_notes_seal_guard
  before insert or update or delete on public.credit_notes
  for each row execute function public.credit_notes_seal_guard();

-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- 2 · THE LINES
-- ─────────────────────────────────────────────────────────────────────────────────────────────
create or replace function public.credit_note_lines_seal_guard()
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
  v_parents := case tg_op
                 when 'INSERT' then array[new.credit_note_id]
                 when 'DELETE' then array[old.credit_note_id]
                 when 'UPDATE' then case when old.credit_note_id = new.credit_note_id
                                         then array[old.credit_note_id]
                                         else array[old.credit_note_id, new.credit_note_id] end
               end;

  foreach v_id in array v_parents loop
    -- a parent that is already gone (the lines of a deleted DRAFT cascade after it) is simply not found
    v_status := null;
    select cn.status::text, cn.credit_note_number into v_status, v_number
      from public.credit_notes cn where cn.id = v_id
       for share;
    if v_status is not null and v_status <> 'draft' then
      raise exception 'Credit note % is %; its lines are sealed and a line cannot be %.',
        coalesce(v_number, v_id::text), v_status,
        case tg_op when 'INSERT' then 'added' when 'DELETE' then 'deleted' else 'changed' end
        using errcode = case tg_op when 'DELETE' then 'FN016' else 'FN015' end;
    end if;
  end loop;

  return case tg_op when 'DELETE' then old else new end;
end $$;
comment on function public.credit_note_lines_seal_guard() is
  'dom134 · a line of a credit note that is not a DRAFT cannot be added, changed or deleted. FN015 = added or changed · FN016 = deleted. The parent is read FOR SHARE, so a concurrent issue cannot interleave with the write.';

drop trigger if exists credit_note_lines_seal_guard on public.credit_note_lines;
create trigger credit_note_lines_seal_guard
  before insert or update or delete on public.credit_note_lines
  for each row execute function public.credit_note_lines_seal_guard();
