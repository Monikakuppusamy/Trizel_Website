-- 017 · FIN-1B · credit notes: the correction instrument for an issued tax invoice
--
--   credit_notes                the header, its own statutory number series, mirrored GST
--   credit_note_lines           what is being credited, line by line, at the invoice's own rates
--   credit_note_number_counters per account + Indian financial year, exactly as invoices
--   reverse_spend_drawdown()    the ledger reversal that gives the blanket PO its balance back
--   withdraw_invoice_documents() the stored copy a customer must stop being able to download
--
-- WHY A CREDIT NOTE AND NOT AN EDIT. Migration 013 shipped `customer_invoices.status = cancelled`
-- and invoiceService.cancelDraft() refuses to use it on an issued invoice, with the note "an issued
-- invoice needs a credit note". This file is that credit note. Section 34 of the CGST Act is the
-- reason it cannot be an edit: once a tax invoice is issued the tax on it has been charged, and the
-- only lawful way to reduce it is a separate document that references the original. An UPDATE would
-- leave the recipient holding a paper that no longer matches the supplier's books, which is the
-- exact state the six-year retention rule exists to prevent.
--
-- ── THE FIVE PROPERTIES THIS FILE ASSERTS IN SCHEMA ──────────────────────────────────────────────
--
-- 1 · ITS OWN NUMBER SERIES. A credit note is a document of its own kind and takes a consecutive
--     serial of its own, per account and per Indian financial year — the same construction 013 used
--     for invoices, deliberately NOT the same counter. Sharing one counter would make the invoice
--     series non-consecutive, which is the defect the series rule exists to prevent.
--
-- 2 · THE GST FOLLOWS THE ORIGINAL SUPPLY, IT IS NOT RE-DECIDED. A credit note reverses tax that
--     was actually charged. So gst_type, place_of_supply and the route are COPIED from the invoice
--     and a trigger refuses any row where they differ (FN007), and each line credits at the
--     `gst_rate_pct` its invoice line carried. Re-running determineGst() here would silently
--     re-decide intra vs inter-state from today's master data and reverse a different amount of tax
--     than was charged. A disbursement line credits zero tax, the same control 013 carries.
--
-- 3 · A CREDIT NOTE CANNOT EXCEED WHAT WAS INVOICED. Cumulative across every issued credit note
--     against one invoice, and per line (FN008/FN009). Partial credits are the normal case — a rate
--     corrected on one charge line — so the limit has to be cumulative rather than per document.
--
-- 4 · IT GIVES THE PO ITS BALANCE BACK, THROUGH THE LEDGER. 014 created `direction = 'reverse'` and
--     left it unused. This is its user. The reversal is an APPEND to spend_drawdown_ledger, never an
--     update of the draw, and it is capped at what this invoice actually drew, so a reversal can
--     never restore more than was taken. An authorisation that had gone `exhausted` returns to
--     `active` if the reversal puts it back above zero AND no other authorisation has since become
--     the customer's active one — because `spend_authorisations_one_active_per_customer` allows
--     exactly one, and quietly breaking it is worse than leaving the old PO exhausted.
--
-- 5 · A DOCUMENT FOR AN INVOICE THAT NO LONGER STANDS IS WITHDRAWN. See the header of §5 below.
--
-- RANGE ORDER (nerv/SESSIONS.md rule 9). Tables and constraints here reference 001 spend
-- authorisations, 011 charge tax attributes, 013 customer invoices and 014 the drawdown ledger —
-- all LOWER. `withdraw_invoice_documents()` reads `lr_documents.source_invoice_id`, a column
-- migration 037 adds, and is therefore a FUNCTION: a function body is resolved when it runs, after
-- every range is applied. Migration 022 lost a clean-room run to the view version of this mistake.

-- ─────────────────────────────────────────────────────────────────────────────
-- 1 · THE HEADER
-- ─────────────────────────────────────────────────────────────────────────────
do $$ begin
  if not exists (select 1 from pg_type t join pg_namespace n on n.oid=t.typnamespace
                 where t.typname='credit_note_status' and n.nspname='public') then
    create type public.credit_note_status as enum ('draft','issued','cancelled');
  end if;
end $$;

create table if not exists public.credit_notes (
  id                      uuid primary key default extensions.uuid_generate_v4(),
  account_id              uuid not null references public.accounts(id) on delete cascade,
  customer_invoice_id     uuid not null references public.customer_invoices(id),
  billing_customer_id     uuid not null references public.customer_relationships(id),
  status                  public.credit_note_status not null default 'draft',
  scope                   text not null check (scope in ('full','partial')),
  credit_note_number      text,                                   -- assigned at issue, own series
  financial_year          text,
  credit_note_date        date,
  reason_code             text not null check (reason_code in
                            ('rate_error','quantity_error','service_not_rendered','duplicate_invoice',
                             'post_supply_discount','tax_error','other')),
  reason                  text,
  -- mirrored from the invoice, never re-decided (property 2)
  origin_state            text not null,
  destination_state       text not null,
  place_of_supply         text not null,
  gst_type                public.gst_type not null,
  currency                char(3) not null default 'INR',
  taxable_paise           bigint not null default 0,
  disbursement_paise      bigint not null default 0,
  cgst_paise              bigint not null default 0,
  sgst_paise              bigint not null default 0,
  igst_paise              bigint not null default 0,
  total_tax_paise         bigint not null default 0,
  grand_total_paise       bigint not null default 0,
  total_in_words          text,
  irn                     text,                                   -- null until a GSP is integrated (ASM-08)
  -- what the reversal actually gave back, recorded rather than recomputed
  spend_authorisation_id  uuid references public.spend_authorisations(id),
  po_reference            text,
  drawdown_reversed_paise bigint not null default 0,
  documents_withdrawn     int not null default 0,
  correlation_id          uuid,
  issued_at               timestamptz,
  issued_by               uuid references auth.users(id),
  cancelled_at            timestamptz,
  cancel_reason           text,
  notes                   text,
  created_by              uuid references auth.users(id),
  created_at              timestamptz not null default now(),
  last_modified           timestamptz not null default now(),
  constraint credit_notes_inr_only check (currency = 'INR'),
  constraint credit_notes_issued_shape check (
    status <> 'issued' or (credit_note_number is not null and credit_note_date is not null and issued_at is not null)),
  constraint credit_notes_totals_tie check (
    total_tax_paise = cgst_paise + sgst_paise + igst_paise
    and grand_total_paise = taxable_paise + disbursement_paise + total_tax_paise),
  constraint credit_notes_gst_type_split check (
    (gst_type = 'igst' and cgst_paise = 0 and sgst_paise = 0) or (gst_type = 'cgst_sgst' and igst_paise = 0)),
  constraint credit_notes_nonneg check (
    taxable_paise >= 0 and disbursement_paise >= 0 and cgst_paise >= 0 and sgst_paise >= 0
    and igst_paise >= 0 and grand_total_paise >= 0 and drawdown_reversed_paise >= 0)
);
comment on table public.credit_notes is
  'FIN-1B · the correction instrument for an issued tax invoice (CGST Act s.34). Own consecutive number series per account + financial year; GST mirrored from the invoice, never re-decided; capped at what was invoiced. Money in paise.';
comment on column public.credit_notes.scope is
  'full = the invoice is reversed in its entirety, its LR links are released so the shipment can be re-billed, and its stored document copies are withdrawn · partial = the invoice still stands, reduced.';
comment on column public.credit_notes.drawdown_reversed_paise is
  'What this credit note actually restored to the blanket PO, capped at what the invoice drew. Zero when the invoice drew on no authorisation. The ledger (014) remains the source of truth; this is the printed snapshot.';

create index if not exists credit_notes_account_status_idx   on public.credit_notes (account_id, status, created_at);
create index if not exists credit_notes_account_invoice_idx  on public.credit_notes (account_id, customer_invoice_id);
create index if not exists credit_notes_account_customer_idx on public.credit_notes (account_id, billing_customer_id, credit_note_date);
create unique index if not exists credit_notes_account_number_uq
  on public.credit_notes (account_id, credit_note_number) where credit_note_number is not null;
-- An invoice is reversed in full at most once. A second full credit note against the same invoice
-- is not a correction, it is a double credit, and it must fail loudly rather than net out.
create unique index if not exists credit_notes_one_full_per_invoice
  on public.credit_notes (account_id, customer_invoice_id) where scope = 'full' and status <> 'cancelled';

alter table public.credit_notes enable row level security;
create policy "credit_notes_select_policy" on public.credit_notes
  for select using (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
create policy "credit_notes_insert_policy" on public.credit_notes
  for insert with check (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
create policy "credit_notes_update_policy" on public.credit_notes
  for update using (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
create policy "credit_notes_delete_policy" on public.credit_notes
  for delete using (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
grant select, insert, update, delete on table public.credit_notes to authenticated, service_role;

-- ─────────────────────────────────────────────────────────────────────────────
-- 2 · THE LINES · same shape and same controls as customer_invoice_lines (013)
-- ─────────────────────────────────────────────────────────────────────────────
create table if not exists public.credit_note_lines (
  id                       uuid primary key default extensions.uuid_generate_v4(),
  account_id               uuid not null references public.accounts(id) on delete cascade,
  credit_note_id           uuid not null references public.credit_notes(id) on delete cascade,
  customer_invoice_line_id uuid not null references public.customer_invoice_lines(id),
  house_record_id          uuid not null references public.house_records(id),
  line_no                  int not null,
  charge_code              text not null,
  description              text not null,
  sac_code                 text,
  quantity                 numeric(12,3) not null default 1,
  unit                     text not null default 'SHIPMENT',
  taxable_paise            bigint not null,                     -- the amount being credited on this line
  is_disbursement          boolean not null default false,
  gst_rate_pct             numeric(5,2) not null,               -- the rate the INVOICE line carried
  cgst_paise               bigint not null default 0,
  sgst_paise               bigint not null default 0,
  igst_paise               bigint not null default 0,
  line_total_paise         bigint not null,
  created_at               timestamptz not null default now(),
  unique (credit_note_id, line_no),
  unique (credit_note_id, customer_invoice_line_id),
  constraint credit_note_lines_disbursement_zero_gst check (not is_disbursement or gst_rate_pct = 0),
  constraint credit_note_lines_disbursement_zero_tax check (not is_disbursement or (cgst_paise = 0 and sgst_paise = 0 and igst_paise = 0)),
  constraint credit_note_lines_taxable_needs_sac check (is_disbursement or sac_code is not null),
  constraint credit_note_lines_total_tie check (line_total_paise = taxable_paise + cgst_paise + sgst_paise + igst_paise),
  constraint credit_note_lines_nonneg check (taxable_paise >= 0 and cgst_paise >= 0 and sgst_paise >= 0 and igst_paise >= 0 and quantity > 0)
);
comment on table public.credit_note_lines is
  'One row per credited invoice line, at the rate that invoice line carried. customer_invoice_line_id is unique per credit note, so one document cannot credit the same line twice.';
create index if not exists credit_note_lines_account_note_idx on public.credit_note_lines (account_id, credit_note_id, line_no);
create index if not exists credit_note_lines_account_invline_idx on public.credit_note_lines (account_id, customer_invoice_line_id);

alter table public.credit_note_lines enable row level security;
create policy "credit_note_lines_select_policy" on public.credit_note_lines
  for select using (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
create policy "credit_note_lines_insert_policy" on public.credit_note_lines
  for insert with check (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
create policy "credit_note_lines_update_policy" on public.credit_note_lines
  for update using (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
create policy "credit_note_lines_delete_policy" on public.credit_note_lines
  for delete using (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
grant select, insert, update, delete on table public.credit_note_lines to authenticated, service_role;

-- ─────────────────────────────────────────────────────────────────────────────
-- 3 · THE NUMBER SERIES · same construction as 013, its own counter (property 1)
-- ─────────────────────────────────────────────────────────────────────────────
create table if not exists public.credit_note_number_counters (
  account_id      uuid not null references public.accounts(id) on delete cascade,
  financial_year  text not null,
  last_seq        int not null default 0,
  last_modified   timestamptz not null default now(),
  primary key (account_id, financial_year)
);
comment on table public.credit_note_number_counters is
  'Per account + Indian financial year sequence behind credit_note.number_format. Separate from invoice_number_counters by design: sharing one counter would put gaps in the invoice series.';

alter table public.credit_note_number_counters enable row level security;
create policy "credit_note_number_counters_select_policy" on public.credit_note_number_counters
  for select using (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
create policy "credit_note_number_counters_insert_policy" on public.credit_note_number_counters
  for insert with check (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
create policy "credit_note_number_counters_update_policy" on public.credit_note_number_counters
  for update using (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
create policy "credit_note_number_counters_delete_policy" on public.credit_note_number_counters
  for delete using (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
grant select, insert, update, delete on table public.credit_note_number_counters to authenticated, service_role;

create or replace function public.next_credit_note_seq(p_account_id uuid, p_financial_year text)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare v_seq integer;
begin
  insert into public.credit_note_number_counters (account_id, financial_year, last_seq)
  values (p_account_id, p_financial_year, 1)
  on conflict (account_id, financial_year) do update
    set last_seq = public.credit_note_number_counters.last_seq + 1, last_modified = now()
  returning last_seq into v_seq;
  return v_seq;
end $$;
grant execute on function public.next_credit_note_seq(uuid, text) to authenticated, service_role;

-- ─────────────────────────────────────────────────────────────────────────────
-- 4 · THE CAPS · what an issued credit note may not exceed (property 3)
--
-- Both are triggers rather than CHECK constraints because both are cross-table sums, and both fire
-- on the transition to `issued` rather than on every draft edit: a draft is scratch, an issued
-- credit note is a statutory document and is the thing that must be arithmetically impossible to
-- get wrong.
-- ─────────────────────────────────────────────────────────────────────────────
create or replace function public.credit_notes_mirror_invoice_gst()
returns trigger language plpgsql security invoker set search_path = '' as $$
declare v_inv record;
begin
  select ci.status::text as status, ci.gst_type, ci.place_of_supply, ci.origin_state, ci.destination_state,
         ci.billing_customer_id, ci.account_id
    into v_inv
    from public.customer_invoices ci where ci.id = new.customer_invoice_id;
  if not found then
    raise exception 'credit_notes: invoice % does not exist', new.customer_invoice_id using errcode = 'FN007';
  end if;
  if v_inv.account_id <> new.account_id then
    raise exception 'credit_notes: invoice % belongs to another account', new.customer_invoice_id using errcode = 'FN007';
  end if;
  if new.billing_customer_id <> v_inv.billing_customer_id then
    raise exception 'credit_notes: a credit note is raised on the party the invoice was raised on' using errcode = 'FN007';
  end if;
  -- property 2 · the tax being reversed is the tax that was charged
  if new.gst_type is distinct from v_inv.gst_type
     or new.place_of_supply is distinct from v_inv.place_of_supply
     or new.origin_state is distinct from v_inv.origin_state
     or new.destination_state is distinct from v_inv.destination_state then
    raise exception 'credit_notes: GST treatment must mirror invoice % (% / place of supply %), got % / %',
      new.customer_invoice_id, v_inv.gst_type, v_inv.place_of_supply, new.gst_type, new.place_of_supply
      using errcode = 'FN007';
  end if;
  if new.status = 'issued' and v_inv.status <> 'issued' then
    raise exception 'credit_notes: only an ISSUED invoice can be credited (invoice is %). A draft is discarded, not credited.', v_inv.status
      using errcode = 'FN007';
  end if;
  return new;
end $$;
comment on function public.credit_notes_mirror_invoice_gst() is
  'FIN-1B property 2 · a credit note reverses the tax that was charged, so its gst_type, place of supply and route are the invoice''s. FN007 = they are not.';

drop trigger if exists credit_notes_mirror_invoice_gst on public.credit_notes;
create trigger credit_notes_mirror_invoice_gst
  before insert or update on public.credit_notes
  for each row execute function public.credit_notes_mirror_invoice_gst();

-- Cumulative credit against one invoice, over every credit note that is not cancelled.
create or replace function public.invoice_credited_paise(p_customer_invoice_id uuid)
returns bigint language sql stable security invoker set search_path = '' as $$
  select coalesce(sum(cn.grand_total_paise), 0)::bigint
    from public.credit_notes cn
   where cn.customer_invoice_id = p_customer_invoice_id and cn.status = 'issued'
$$;
comment on function public.invoice_credited_paise(uuid) is
  'FIN-1B · the total credited against one invoice by ISSUED credit notes. Visible only through RLS (security invoker).';
grant execute on function public.invoice_credited_paise(uuid) to authenticated, service_role;

create or replace function public.credit_notes_cap_guard()
returns trigger language plpgsql security invoker set search_path = '' as $$
declare v_invoice_total bigint; v_credited bigint; v_over record;
begin
  if new.status <> 'issued' then return new; end if;
  if tg_op = 'UPDATE' and old.status = 'issued' then return new; end if;

  select ci.grand_total_paise into v_invoice_total
    from public.customer_invoices ci where ci.id = new.customer_invoice_id;

  -- every OTHER issued credit note against this invoice, plus this one
  select coalesce(sum(cn.grand_total_paise), 0)::bigint into v_credited
    from public.credit_notes cn
   where cn.customer_invoice_id = new.customer_invoice_id and cn.status = 'issued' and cn.id <> new.id;

  if v_credited + new.grand_total_paise > v_invoice_total then
    raise exception 'credit_notes: crediting % paise would take the total credited to % against an invoice of % paise',
      new.grand_total_paise, v_credited + new.grand_total_paise, v_invoice_total
      using errcode = 'FN008';
  end if;

  -- and per line, because a document whose total fits can still credit one line twice over
  select cil.line_no, cil.charge_code, cil.taxable_paise as invoiced, sums.credited
    into v_over
    from public.customer_invoice_lines cil
    join lateral (
      -- every credit note already ISSUED against this line, plus THIS one, which is on its way to
      -- issued and whose own row still reads `draft` inside a BEFORE trigger
      select coalesce(sum(cnl.taxable_paise), 0)::bigint as credited
        from public.credit_note_lines cnl
        join public.credit_notes cn on cn.id = cnl.credit_note_id
       where cnl.customer_invoice_line_id = cil.id
         and (cn.status = 'issued' or cn.id = new.id)
    ) sums on true
   where cil.customer_invoice_id = new.customer_invoice_id
     and sums.credited > cil.taxable_paise
   limit 1;
  if found then
    raise exception 'credit_notes: line % (%) was invoiced at % paise and would be credited % paise in total',
      v_over.line_no, v_over.charge_code, v_over.invoiced, v_over.credited
      using errcode = 'FN009';
  end if;
  return new;
end $$;
comment on function public.credit_notes_cap_guard() is
  'FIN-1B property 3 · cumulative across every issued credit note: FN008 = the invoice total would be exceeded, FN009 = one invoice line would be.';

drop trigger if exists credit_notes_cap_guard on public.credit_notes;
create trigger credit_notes_cap_guard
  before insert or update on public.credit_notes
  for each row execute function public.credit_notes_cap_guard();

-- ─────────────────────────────────────────────────────────────────────────────
-- 5 · THE DOCUMENT A CUSTOMER MUST STOP BEING ABLE TO DOWNLOAD
--
-- TRZ-DOC (037) stores one rendered tax invoice per LR at a DETERMINISTIC operation_id and left the
-- lifecycle question here: a stored copy survives its invoice ceasing to stand. Two ways that can
-- happen, and they get different answers:
--
--   a FULL credit note      the invoice is reversed in its entirety and its LRs are released for
--                           re-billing. Until the replacement invoice is rendered over the same
--                           deterministic id, the customer's link still serves a document for an
--                           amount nobody owes. The copy is WITHDRAWN.
--   a PARTIAL credit note   the invoice still stands, reduced. The copy stays; the credit note is a
--                           second document beside it, which is what the recipient's books need.
--
-- WITHDRAWN, NOT DELETED. The bytes stay, because a tax invoice is a statutory record under six-year
-- retention and destroying the evidence of what was sent is a worse failure than serving it. What
-- changes is reachability: migration 035's `portal_document_bytes` refuses a withdrawn row and
-- migration 037's binding trigger will not mark it available, so the CUSTOMER cannot download it
-- while the LSP's own finance seat can still see what was issued and when it was pulled.
-- ─────────────────────────────────────────────────────────────────────────────
alter table public.lr_documents add column if not exists withdrawn_at     timestamptz;
alter table public.lr_documents add column if not exists withdrawn_reason text;
comment on column public.lr_documents.withdrawn_at is
  'Set when the document stopped standing (017): the invoice behind it was fully credited or cancelled. The bytes are retained for the statutory record; the customer''s doors (035, 037) refuse a withdrawn row.';

create index if not exists lr_documents_withdrawn_idx
  on public.lr_documents (account_id, house_record_id, kind) where withdrawn_at is null;

create or replace function public.withdraw_invoice_documents(
  p_account_id uuid, p_customer_invoice_id uuid, p_reason text
) returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare v_n integer;
begin
  -- source_invoice_id is migration 037's column; this is a function precisely so that the reference
  -- is resolved when it runs rather than when the file is applied (rule 9).
  update public.lr_documents d
     set withdrawn_at = now(), withdrawn_reason = p_reason
   where d.account_id = p_account_id
     and d.source_invoice_id = p_customer_invoice_id
     and d.kind = 'tax_invoice'
     and d.withdrawn_at is null;
  get diagnostics v_n = row_count;
  return v_n;
end $$;
comment on function public.withdraw_invoice_documents(uuid, uuid, text) is
  'FIN-1B · marks the stored tax-invoice copies of one invoice withdrawn. Bytes retained (statutory record); reachability removed. Called on a full credit note and on an invoice cancellation.';
grant execute on function public.withdraw_invoice_documents(uuid, uuid, text) to authenticated, service_role;

-- ─────────────────────────────────────────────────────────────────────────────
-- 6 · THE INVOICE LIFECYCLE, WRITTEN DOWN IN THE DATABASE
--
-- invoiceService.cancelDraft() already refuses to cancel an issued invoice. That is a rule in one
-- code path. This is the same rule where nothing can route around it: a direct UPDATE, a future
-- service, a fix typed into psql at midnight. FN006 names the instrument the caller should be using.
-- ─────────────────────────────────────────────────────────────────────────────
create or replace function public.customer_invoices_lifecycle_guard()
returns trigger language plpgsql security invoker set search_path = '' as $$
begin
  if old.status = 'issued' and new.status = 'cancelled' then
    raise exception 'Invoice % has been issued and cannot be cancelled. Raise a credit note against it (CGST Act s.34).',
      coalesce(old.invoice_number, old.id::text) using errcode = 'FN006';
  end if;
  if old.status = 'cancelled' and new.status <> 'cancelled' then
    raise exception 'Invoice % is cancelled; a cancelled invoice does not come back.',
      coalesce(old.invoice_number, old.id::text) using errcode = 'FN006';
  end if;
  return new;
end $$;
comment on function public.customer_invoices_lifecycle_guard() is
  'FIN-1B · issued -> cancelled is refused in the DATABASE, not only in the service: the instrument for an issued invoice is a credit note. FN006.';

drop trigger if exists customer_invoices_lifecycle_guard on public.customer_invoices;
create trigger customer_invoices_lifecycle_guard
  before update of status on public.customer_invoices
  for each row when (old.status is distinct from new.status)
  execute function public.customer_invoices_lifecycle_guard();

-- A DRAFT that is discarded has no stored copy by construction (documentService refuses to store
-- one). This runs anyway, because "by construction" is a claim about today's callers.
create or replace function public.customer_invoices_withdraw_on_cancel()
returns trigger language plpgsql security invoker set search_path = '' as $$
begin
  perform public.withdraw_invoice_documents(new.account_id, new.id,
    'The invoice this document was rendered from was cancelled.');
  return null;
end $$;

drop trigger if exists customer_invoices_withdraw_on_cancel on public.customer_invoices;
create trigger customer_invoices_withdraw_on_cancel
  after update of status on public.customer_invoices
  for each row when (new.status = 'cancelled' and old.status is distinct from 'cancelled')
  execute function public.customer_invoices_withdraw_on_cancel();

-- ─────────────────────────────────────────────────────────────────────────────
-- 6b · AN LR RELEASED BY A FULL REVERSAL, WITHOUT LOSING WHAT THE INVOICE BILLED
--
-- 013 put `unique (account_id, house_record_id)` on invoice_lr_links to mean "an LR is billed at
-- most once". A full credit note has to free the LR so the shipment can be re-billed, and the
-- obvious way to do that — delete the link — also deletes the invoice's record of what it covered.
-- The invoice is a statutory document that stays on file for six years; an invoice whose LR list is
-- empty because the LRs were later released is a worse record than no system at all.
--
-- So the link is RELEASED, not deleted, and the uniqueness becomes partial: at most one LIVE link
-- per LR, any number of released ones behind it. The invoice keeps its shipment list; the LR is
-- billable again; nothing has to be reconstructed from an audit trail.
-- ─────────────────────────────────────────────────────────────────────────────
alter table public.invoice_lr_links add column if not exists released_at     timestamptz;
alter table public.invoice_lr_links add column if not exists release_reason  text;
comment on column public.invoice_lr_links.released_at is
  'Set when a FULL credit note reversed the invoice (017). The row stays, so the invoice keeps the list of shipments it billed; the partial unique index below stops it blocking a re-bill.';

alter table public.invoice_lr_links drop constraint if exists invoice_lr_links_account_id_house_record_id_key;
create unique index if not exists invoice_lr_links_one_live_per_lr
  on public.invoice_lr_links (account_id, house_record_id) where released_at is null;
create index if not exists invoice_lr_links_account_lr_all_idx
  on public.invoice_lr_links (account_id, house_record_id);

-- ─────────────────────────────────────────────────────────────────────────────
-- 7 · THE LEDGER REVERSAL · 014's `direction = 'reverse'` finally has a user (property 4)
-- ─────────────────────────────────────────────────────────────────────────────
alter table public.spend_drawdown_ledger add column if not exists credit_note_id uuid references public.credit_notes(id);
comment on column public.spend_drawdown_ledger.credit_note_id is
  'The credit note a `reverse` row came from (017). Null on every `draw`. The ledger stays append-only: a reversal is a new row, never an edit of the draw.';
create index if not exists spend_drawdown_ledger_account_cn_idx
  on public.spend_drawdown_ledger (account_id, credit_note_id) where credit_note_id is not null;

-- What one invoice has actually drawn, net of reversals already made. The cap on any reversal.
create or replace function public.invoice_net_drawn_paise(p_customer_invoice_id uuid)
returns bigint language sql stable security invoker set search_path = '' as $$
  select coalesce(sum(case l.direction when 'draw' then l.amount_paise else -l.amount_paise end), 0)::bigint
    from public.spend_drawdown_ledger l
   where l.customer_invoice_id = p_customer_invoice_id
$$;
grant execute on function public.invoice_net_drawn_paise(uuid) to authenticated, service_role;

create or replace function public.reverse_spend_drawdown(
  p_account_id uuid,
  p_spend_authorisation_id uuid,
  p_customer_invoice_id uuid,
  p_credit_note_id uuid,
  p_amount_paise bigint,
  p_correlation_id uuid default null,
  p_source text default 'web'
) returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_sa          public.spend_authorisations%rowtype;
  v_authorised  bigint;
  v_drawn       bigint;
  v_before      bigint;
  v_after       bigint;
  v_ledger_id   uuid;
  v_reactivated boolean := false;
  v_blocked_by  uuid;
  v_event       bigint;
begin
  if p_amount_paise is null or p_amount_paise <= 0 then
    raise exception 'reverse_spend_drawdown: amount must be a positive number of paise (got %)', p_amount_paise
      using errcode = 'FN004';
  end if;

  select * into v_sa from public.spend_authorisations
   where id = p_spend_authorisation_id and account_id = p_account_id
   for update;
  if not found then
    raise exception 'reverse_spend_drawdown: spend authorisation % not visible on account %', p_spend_authorisation_id, p_account_id
      using errcode = 'FN002';
  end if;

  -- A reversal can never give back more than this invoice took. Without this cap the ledger's own
  -- balance becomes an opinion, and a credit note raised twice would inflate the PO.
  v_drawn := public.invoice_net_drawn_paise(p_customer_invoice_id);
  if p_amount_paise > v_drawn then
    raise exception 'reverse_spend_drawdown: invoice % has % paise outstanding against PO %; % paise cannot be reversed',
      p_customer_invoice_id, v_drawn, v_sa.po_number, p_amount_paise
      using errcode = 'FN005';
  end if;

  v_authorised := round(v_sa.authorised_amount * 100)::bigint;
  v_before := public.spend_authorisation_balance_paise(v_sa.id);
  v_after  := v_before + p_amount_paise;

  insert into public.spend_drawdown_ledger
    (account_id, spend_authorisation_id, customer_invoice_id, credit_note_id, direction, amount_paise,
     balance_after_paise, correlation_id, created_by)
  values (p_account_id, v_sa.id, p_customer_invoice_id, p_credit_note_id, 'reverse', p_amount_paise,
          v_after, p_correlation_id, auth.uid())
  returning id into v_ledger_id;

  -- An authorisation that went `exhausted` comes back only if it can: one ACTIVE per customer is a
  -- unique index, and quietly violating it is worse than leaving the old PO exhausted and saying so.
  if v_sa.status = 'exhausted' and v_after > 0 then
    select sa2.id into v_blocked_by from public.spend_authorisations sa2
     where sa2.account_id = p_account_id and sa2.customer_id = v_sa.customer_id
       and sa2.status = 'active' and sa2.id <> v_sa.id limit 1;
    if v_blocked_by is null and v_sa.expiry_date >= (now() at time zone 'Asia/Kolkata')::date then
      update public.spend_authorisations set status = 'active', updated_at = now() where id = v_sa.id;
      v_reactivated := true;
    end if;
  end if;

  v_event := public.emit_domain_event(p_account_id, 'spend_authorisation', v_sa.id, 'PO_CREDIT_RESTORED',
    jsonb_build_object('spend_authorisation_id', v_sa.id, 'customer_id', v_sa.customer_id,
                       'po_number', v_sa.po_number, 'invoice_id', p_customer_invoice_id,
                       'credit_note_id', p_credit_note_id,
                       'amount', round(p_amount_paise / 100.0, 2),
                       'consumed_total', round((v_authorised - v_after) / 100.0, 2),
                       'remaining', round(v_after / 100.0, 2), 'currency', 'INR',
                       'amount_paise', p_amount_paise, 'balance_before_paise', v_before,
                       'balance_after_paise', v_after, 'ledger_id', v_ledger_id,
                       'reactivated', v_reactivated,
                       'still_exhausted_because', case when v_blocked_by is not null then v_blocked_by end),
    p_source, null, p_correlation_id);

  return jsonb_build_object(
    'ledger_id', v_ledger_id,
    'po_number', v_sa.po_number,
    'authorised_paise', v_authorised,
    'balance_before_paise', v_before,
    'balance_after_paise', v_after,
    'reversed_paise', p_amount_paise,
    'net_drawn_before_paise', v_drawn,
    'reactivated', v_reactivated,
    'blocked_by_active_authorisation', v_blocked_by,
    'restored_event_id', v_event,
    'status_after', (select status::text from public.spend_authorisations where id = v_sa.id));
end $$;
comment on function public.reverse_spend_drawdown(uuid, uuid, uuid, uuid, bigint, uuid, text) is
  'FIN-1B · the credit note''s effect on the blanket PO. Appends a `reverse` row (014), capped at what the invoice actually drew (FN005), and returns an exhausted authorisation to active only when the one-active-per-customer index permits it.';
grant execute on function public.reverse_spend_drawdown(uuid, uuid, uuid, uuid, bigint, uuid, text) to authenticated, service_role;
