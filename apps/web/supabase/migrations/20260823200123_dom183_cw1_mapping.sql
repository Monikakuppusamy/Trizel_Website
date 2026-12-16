-- dom183 · TRZ-213 · 1A-FIN-026 · OQ-060 · the CargoWise One mapping, and the guard that refuses to finalise an unmapped invoice.
--
-- WHAT THE CLIENT DECIDED (OQ-060, 20 Oct 2026). Trizel pushes issued invoices, credit notes and approved vendor
-- invoices to CargoWise One (CW1), one way, "with charge code, GST and ledger mapping agreed in a joint session with
-- Broekman Finance". Every Trizel charge code needs its CW1 charge code, ledger and tax code before anything can be
-- posted (1A-FIN-026), and "an invoice carrying an unmapped code cannot be finalised" (TRZ-213, OQ-060).
--
-- WHAT THIS FILE IS, AND IS NOT. The place the signed mapping lives, and the guard. Not the mapping itself: every CW1
-- value is Broekman Finance's to give, in the joint session Sai arranges (domestic/docs/cw1-mapping-template.md is the
-- sheet they fill in, TRZ-251), and this file inserts no row. Not the feed either: the push is TRZ-212, settled at the
-- 11 Nov session (CR-59).
--
-- THE GUARD IS OFF UNTIL A TENANT SWITCHES IT ON. Today no tenant has a single mapping row, so a guard that applied
-- at once would refuse every invoice in the build. It reads tenant_config key cw1.mapping_enforced (registered in
-- packages/domain/src/finConfig.ts); absent or false, no document is refused for an unmapped code. (The helper checks the
-- caller's staff role before it reads the switch, so an API seat with no staff role on the account gets 42501 from it
-- even with the switch off; its own row policies refuse that seat anyway.) The order of go-live is: load
-- Broekman's signed rows, then set the key true. Writing tenant_config already needs tenant_settings.manage (dom075).
--
-- THE TABLES.
--   cw1_charge_mappings   one row per (account, side, Trizel code). side 'sell' maps a charge code of
--                         charge_tax_attributes (the codes on customer_invoice_lines and credit_note_lines); side 'buy'
--                         maps a cost code of lr_cost_lines, ready for the vendor invoice (TRZ-187). The CW1 columns are
--                         nullable on purpose: a blank is "not yet agreed", exactly as on the sheet, and the guard treats
--                         it as unmapped. agreed_by / agreed_on record who at Broekman Finance agreed the row.
--   cw1_ledger_mappings   the ledgers that are not per charge code: the output tax ledgers, the receivable (debtor
--                         control), round-off, credit-note treatment, and the buy-side input tax, reverse charge, TDS and
--                         payable (sheet sections 4 and 5). Configuration for TRZ-212; the guard does not read it.
--
-- WHAT "MAPPED" MEANS TO THE GUARD. For every charge code on the document, a 'sell' row with a CW1 charge code, a CW1
-- ledger, and the CW1 tax code for the document's own tax case: cw1_tax_code_cgst_sgst when gst_type is cgst_sgst,
-- cw1_tax_code_igst when it is igst (the sheet's "same state" and "other state" columns). A disbursement line is no
-- exception: CW1 still needs to know how to post it (sheet section 7, question 2).
--
-- WHERE IT BITES. A BEFORE INSERT OR UPDATE trigger on customer_invoices and on credit_notes, on the draft -> issued
-- transition, for every role. SQLSTATE FN019, naming the codes and the tax case. A row inserted already issued goes
-- through the same check, but it has no lines yet, and the seals (dom121, dom134) stop lines being added to an issued
-- row, so in practice that path never refuses.
-- The switch, the mappings and the document's lines are read in one place, public.trz_cw1_unmapped_on_document, a
-- definer helper with an account check, so the answer does not depend on which rows the caller's own policies show.
-- invoiceService and creditNoteService ask that same helper first so the finance desk gets a typed error before a
-- number is drawn; the trigger is the floor under them, for any other path. An issued document is never re-checked: the seal (dom121)
-- already freezes it, and a mapping changed later is a matter for the push, not for the invoice.
--
-- WHO MAY WRITE A MAPPING. reference_data.manage, the permission that already gates the charge-code catalogue the
-- mapping keys on (charge_tax_attributes, dom065): lsp_account_manager, lsp_owner, lsp_management and owner hold it.
-- The dom126-shape restrictive gates, one per command. Every member of the tenant may read the mapping (the finance
-- desk shows why an invoice is refused). TRUNCATE is revoked (isolation-convention 2.3).
--
-- WHO CHANGED A MAPPING, AND WHEN (review point 3). The database stamps every insert and update: updated_by is the
-- signed-in seat and updated_at the time of the write, whatever the client sends, and created_at cannot be rewritten
-- (section 5). A full history of earlier values is a separate decision (a history table or a domain event) and is
-- not in this file.
--
-- OUTSIDE PARTIES ARE CONTAINED (dom150). "Every member" means staff: a seat holding an outside-party role on the
-- tenant's account (customer, vendor, partner, subcontractor or a shipper_* role, public.trz_outside_party_role, dom080)
-- passes the base predicate, because has_role_on_account is true for any role, and it must not read how the LSP posts
-- its charges or which ledgers it keeps. So each table carries the four restrictive <table>_outside_party_<cmd>
-- policies dom150 puts on every tenant table, in exactly dom150's form:
--   not (account_id = any (((select public.trz_outside_party_accounts()))::uuid[]))
-- one per command a permissive policy allows (all four here). They are written out below rather than added to
-- dom150's generated list because this file sorts after dom150: dom150's DO block runs before these tables exist.
--
-- NUMBERING. This file was first written as dom140 (20260823200032), which sorts before dom150 and dom181. It is
-- renumbered to dom183 so it applies after the helper it uses. It has not been applied to any hosted environment.
--
-- Conventions: domestic/docs/isolation-convention.md sections 2.2, 2.3 and 2.4.

-- ── 1 · charge-code mappings ──────────────────────────────────────────────────────────────────────────────────────
create table if not exists public.cw1_charge_mappings (
  id                       uuid primary key default gen_random_uuid(),
  account_id               uuid not null references public.accounts(id) on delete cascade,
  side                     text not null,
  trizel_code              text not null,
  cw1_charge_code          text,
  cw1_ledger               text,
  cw1_tax_code_cgst_sgst   text,
  cw1_tax_code_igst        text,
  agreed_by                text,
  agreed_on                date,
  notes                    text,
  updated_by               uuid references auth.users(id) default auth.uid(),
  created_at               timestamptz not null default now(),
  updated_at               timestamptz not null default now(),
  constraint cw1_charge_mappings_side_chk check (side in ('sell', 'buy')),
  constraint cw1_charge_mappings_code_chk check (length(trim(trizel_code)) > 0),
  -- The same rule as charge_tax_attributes (dom011): a Trizel code is upper case, so a row loaded as 'Freight' is
  -- refused rather than kept as a mapping that never matches the 'FREIGHT' on a line.
  constraint cw1_charge_mappings_code_upper check (trizel_code = upper(trizel_code)),
  constraint cw1_charge_mappings_one_per_code unique (account_id, side, trizel_code)
);
comment on table public.cw1_charge_mappings is
  'TRZ-213 · 1A-FIN-026 · how each Trizel charge code (sell) or cost code (buy) posts in CargoWise One. A NULL CW1 column means not yet agreed. Loaded from the sheet Broekman Finance signs (domestic/docs/cw1-mapping-template.md).';

alter table public.cw1_charge_mappings enable row level security;
create policy "cw1_charge_mappings_select_policy" on public.cw1_charge_mappings
  for select using (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
create policy "cw1_charge_mappings_insert_policy" on public.cw1_charge_mappings
  for insert with check (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
create policy "cw1_charge_mappings_update_policy" on public.cw1_charge_mappings
  for update using (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
create policy "cw1_charge_mappings_delete_policy" on public.cw1_charge_mappings
  for delete using (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
grant select, insert, update, delete on table public.cw1_charge_mappings to authenticated, service_role;
revoke truncate on table public.cw1_charge_mappings from anon, authenticated;

drop policy if exists "cw1_charge_mappings_write_gate_insert" on public.cw1_charge_mappings;
create policy "cw1_charge_mappings_write_gate_insert" on public.cw1_charge_mappings
  as restrictive for insert to authenticated
  with check ((select public.trz_may_see(account_id, array['reference_data.manage'])));
drop policy if exists "cw1_charge_mappings_write_gate_update" on public.cw1_charge_mappings;
create policy "cw1_charge_mappings_write_gate_update" on public.cw1_charge_mappings
  as restrictive for update to authenticated
  using ((select public.trz_may_see(account_id, array['reference_data.manage'])))
  with check ((select public.trz_may_see(account_id, array['reference_data.manage'])));
drop policy if exists "cw1_charge_mappings_write_gate_delete" on public.cw1_charge_mappings;
create policy "cw1_charge_mappings_write_gate_delete" on public.cw1_charge_mappings
  as restrictive for delete to authenticated
  using ((select public.trz_may_see(account_id, array['reference_data.manage'])));

-- dom150 containment: an outside-party seat on the account reaches no row, for any command
drop policy if exists "cw1_charge_mappings_outside_party_select" on public.cw1_charge_mappings;
create policy "cw1_charge_mappings_outside_party_select" on public.cw1_charge_mappings
  as restrictive for select to authenticated
  using (not (account_id = any (((select public.trz_outside_party_accounts()))::uuid[])));
drop policy if exists "cw1_charge_mappings_outside_party_insert" on public.cw1_charge_mappings;
create policy "cw1_charge_mappings_outside_party_insert" on public.cw1_charge_mappings
  as restrictive for insert to authenticated
  with check (not (account_id = any (((select public.trz_outside_party_accounts()))::uuid[])));
drop policy if exists "cw1_charge_mappings_outside_party_update" on public.cw1_charge_mappings;
create policy "cw1_charge_mappings_outside_party_update" on public.cw1_charge_mappings
  as restrictive for update to authenticated
  using (not (account_id = any (((select public.trz_outside_party_accounts()))::uuid[])))
  with check (not (account_id = any (((select public.trz_outside_party_accounts()))::uuid[])));
drop policy if exists "cw1_charge_mappings_outside_party_delete" on public.cw1_charge_mappings;
create policy "cw1_charge_mappings_outside_party_delete" on public.cw1_charge_mappings
  as restrictive for delete to authenticated
  using (not (account_id = any (((select public.trz_outside_party_accounts()))::uuid[])));

-- ── 2 · ledger mappings (not per charge code) ─────────────────────────────────────────────────────────────────────
create table if not exists public.cw1_ledger_mappings (
  id           uuid primary key default gen_random_uuid(),
  account_id   uuid not null references public.accounts(id) on delete cascade,
  item         text not null,
  cw1_ledger   text,
  agreed_by    text,
  agreed_on    date,
  notes        text,
  updated_by   uuid references auth.users(id) default auth.uid(),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  constraint cw1_ledger_mappings_item_chk check (item in (
    'output_cgst', 'output_sgst', 'output_igst', 'receivable', 'round_off', 'credit_note',
    'input_cgst', 'input_sgst', 'input_igst', 'reverse_charge', 'tds', 'payable')),
  constraint cw1_ledger_mappings_one_per_item unique (account_id, item)
);
comment on table public.cw1_ledger_mappings is
  'TRZ-213 · 1A-FIN-026 · the CargoWise One ledgers that are not per charge code (sheet sections 4 and 5): output and input tax, receivable, round-off, credit-note treatment, reverse charge, TDS, payable. Configuration for the push (TRZ-212).';

alter table public.cw1_ledger_mappings enable row level security;
create policy "cw1_ledger_mappings_select_policy" on public.cw1_ledger_mappings
  for select using (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
create policy "cw1_ledger_mappings_insert_policy" on public.cw1_ledger_mappings
  for insert with check (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
create policy "cw1_ledger_mappings_update_policy" on public.cw1_ledger_mappings
  for update using (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
create policy "cw1_ledger_mappings_delete_policy" on public.cw1_ledger_mappings
  for delete using (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
grant select, insert, update, delete on table public.cw1_ledger_mappings to authenticated, service_role;
revoke truncate on table public.cw1_ledger_mappings from anon, authenticated;

drop policy if exists "cw1_ledger_mappings_write_gate_insert" on public.cw1_ledger_mappings;
create policy "cw1_ledger_mappings_write_gate_insert" on public.cw1_ledger_mappings
  as restrictive for insert to authenticated
  with check ((select public.trz_may_see(account_id, array['reference_data.manage'])));
drop policy if exists "cw1_ledger_mappings_write_gate_update" on public.cw1_ledger_mappings;
create policy "cw1_ledger_mappings_write_gate_update" on public.cw1_ledger_mappings
  as restrictive for update to authenticated
  using ((select public.trz_may_see(account_id, array['reference_data.manage'])))
  with check ((select public.trz_may_see(account_id, array['reference_data.manage'])));
drop policy if exists "cw1_ledger_mappings_write_gate_delete" on public.cw1_ledger_mappings;
create policy "cw1_ledger_mappings_write_gate_delete" on public.cw1_ledger_mappings
  as restrictive for delete to authenticated
  using ((select public.trz_may_see(account_id, array['reference_data.manage'])));

-- dom150 containment: an outside-party seat on the account reaches no row, for any command
drop policy if exists "cw1_ledger_mappings_outside_party_select" on public.cw1_ledger_mappings;
create policy "cw1_ledger_mappings_outside_party_select" on public.cw1_ledger_mappings
  as restrictive for select to authenticated
  using (not (account_id = any (((select public.trz_outside_party_accounts()))::uuid[])));
drop policy if exists "cw1_ledger_mappings_outside_party_insert" on public.cw1_ledger_mappings;
create policy "cw1_ledger_mappings_outside_party_insert" on public.cw1_ledger_mappings
  as restrictive for insert to authenticated
  with check (not (account_id = any (((select public.trz_outside_party_accounts()))::uuid[])));
drop policy if exists "cw1_ledger_mappings_outside_party_update" on public.cw1_ledger_mappings;
create policy "cw1_ledger_mappings_outside_party_update" on public.cw1_ledger_mappings
  as restrictive for update to authenticated
  using (not (account_id = any (((select public.trz_outside_party_accounts()))::uuid[])))
  with check (not (account_id = any (((select public.trz_outside_party_accounts()))::uuid[])));
drop policy if exists "cw1_ledger_mappings_outside_party_delete" on public.cw1_ledger_mappings;
create policy "cw1_ledger_mappings_outside_party_delete" on public.cw1_ledger_mappings
  as restrictive for delete to authenticated
  using (not (account_id = any (((select public.trz_outside_party_accounts()))::uuid[])));

-- ── 3 · the questions the guard and the services ask ──────────────────────────────────────────────────────────────
-- Is the guard on for this tenant? tenant_config cw1.mapping_enforced, a JSON boolean; anything else is off.
create or replace function public.cw1_mapping_enforced(p_account_id uuid)
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select coalesce((select tc.value = 'true'::jsonb from public.tenant_config tc
                    where tc.account_id = p_account_id and tc.key = 'cw1.mapping_enforced'), false)
$$;
comment on function public.cw1_mapping_enforced(uuid) is
  'TRZ-213 · whether the tenant refuses to finalise a document carrying an unmapped charge code (tenant_config cw1.mapping_enforced). Off unless set to true.';
revoke all on function public.cw1_mapping_enforced(uuid) from public;
grant execute on function public.cw1_mapping_enforced(uuid) to authenticated, service_role;

-- Which of these sell-side codes have no complete mapping for this tax case? Sorted, distinct; empty when all are mapped.
-- It answers whether or not the guard is on: the caller decides what to do with the answer.
create or replace function public.cw1_unmapped_charge_codes(p_account_id uuid, p_gst_type public.gst_type, p_codes text[])
returns text[]
language sql
stable
security invoker
set search_path = ''
as $$
  select coalesce(array_agg(c.code order by c.code), '{}'::text[])
    from (select distinct unnest(p_codes) as code) c
   where c.code is not null
     and not exists (
       select 1 from public.cw1_charge_mappings m
        where m.account_id = p_account_id and m.side = 'sell' and m.trizel_code = c.code
          and nullif(trim(m.cw1_charge_code), '') is not null
          and nullif(trim(m.cw1_ledger), '') is not null
          and nullif(trim(case when p_gst_type = 'igst' then m.cw1_tax_code_igst else m.cw1_tax_code_cgst_sgst end), '') is not null)
$$;
comment on function public.cw1_unmapped_charge_codes(uuid, public.gst_type, text[]) is
  'TRZ-213 · the codes among p_codes with no complete CargoWise One sell mapping (charge code, ledger and the tax code for p_gst_type) on the account. Runs as the caller.';
revoke all on function public.cw1_unmapped_charge_codes(uuid, public.gst_type, text[]) from public;
grant execute on function public.cw1_unmapped_charge_codes(uuid, public.gst_type, text[]) to authenticated, service_role;

-- One consistent reading for the guard and the services: the switch, the mappings and the document's lines, all read
-- here with the definer's rights, so the answer does not depend on which rows the caller's own policies show. Lines
-- are taken only through their document on the same account. An API seat (anon, authenticated) must hold a staff
-- role on the account: an outside party, or a seat with no role there, is refused, the same check dom186's
-- draw_down_spend_authorisation makes. The service role and owner sessions (seeds, fixtures) are admitted on purpose.
-- Returns the unmapped codes, sorted and distinct; empty when the tenant has not switched the check on.
create or replace function public.trz_cw1_unmapped_on_document(
  p_account_id  uuid,
  p_document    text,
  p_document_id uuid,
  p_gst_type    public.gst_type
)
returns text[]
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_api   boolean := current_setting('role', true) in ('anon', 'authenticated');
  v_codes text[];
begin
  if v_api and (coalesce(public.trz_is_outside_party(p_account_id), false)
                or not coalesce(public.has_role_on_account(p_account_id), false)) then
    raise exception 'trz_cw1_unmapped_on_document: reading the CW1 mapping check needs a staff seat on account %', p_account_id
      using errcode = '42501';
  end if;

  if not coalesce((select tc.value = 'true'::jsonb from public.tenant_config tc
                    where tc.account_id = p_account_id and tc.key = 'cw1.mapping_enforced'), false) then
    return '{}'::text[];
  end if;

  if p_document = 'invoice' then
    select array_agg(l.charge_code) into v_codes
      from public.customer_invoice_lines l
      join public.customer_invoices d on d.id = l.customer_invoice_id
     where l.customer_invoice_id = p_document_id and d.account_id = p_account_id;
  elsif p_document = 'credit note' then
    select array_agg(l.charge_code) into v_codes
      from public.credit_note_lines l
      join public.credit_notes d on d.id = l.credit_note_id
     where l.credit_note_id = p_document_id and d.account_id = p_account_id;
  else
    raise exception 'trz_cw1_unmapped_on_document: unknown document kind %', p_document using errcode = '22023';
  end if;

  return coalesce((
    select array_agg(c.code order by c.code)
      from (select distinct unnest(coalesce(v_codes, '{}'::text[])) as code) c
     where c.code is not null
       and not exists (
         select 1 from public.cw1_charge_mappings m
          where m.account_id = p_account_id and m.side = 'sell' and m.trizel_code = c.code
            and nullif(trim(m.cw1_charge_code), '') is not null
            and nullif(trim(m.cw1_ledger), '') is not null
            and nullif(trim(case when p_gst_type = 'igst' then m.cw1_tax_code_igst else m.cw1_tax_code_cgst_sgst end), '') is not null)
  ), '{}'::text[]);
end $$;
comment on function public.trz_cw1_unmapped_on_document(uuid, text, uuid, public.gst_type) is
  'TRZ-213 · the unmapped charge codes on one invoice or credit note, reading the switch (cw1.mapping_enforced), the mappings and the lines in one place as the definer; empty when the check is off. An API seat needs a staff role on the account (42501 otherwise).';
revoke all on function public.trz_cw1_unmapped_on_document(uuid, text, uuid, public.gst_type) from public, anon;
grant execute on function public.trz_cw1_unmapped_on_document(uuid, text, uuid, public.gst_type) to authenticated, service_role;

-- ── 4 · the guard ─────────────────────────────────────────────────────────────────────────────────────────────────
create or replace function public.trz_cw1_mapping_guard()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_unmapped text[];
  v_doc      text;
  v_number   text;
begin
  -- A document becomes issued by the draft -> issued transition. A row inserted already issued is checked too, but it has
  -- no lines yet (the seals stop lines being added to an issued row), so that branch cannot refuse in practice.
  if tg_op = 'UPDATE' and not (old.status::text = 'draft' and new.status::text = 'issued') then
    return new;
  end if;
  if tg_op = 'INSERT' and new.status::text <> 'issued' then
    return new;
  end if;

  if tg_table_name = 'customer_invoices' then
    v_doc := 'invoice';
    v_number := new.invoice_number;
  else
    v_doc := 'credit note';
    v_number := new.credit_note_number;
  end if;

  v_unmapped := public.trz_cw1_unmapped_on_document(new.account_id, v_doc, new.id, new.gst_type);
  if cardinality(v_unmapped) > 0 then
    raise exception using errcode = 'FN019',
      message = format('This %s cannot be finalised: charge code%s %s %s no CargoWise One mapping for %s tax.',
                       v_doc,
                       case when cardinality(v_unmapped) = 1 then '' else 's' end,
                       array_to_string(v_unmapped, ', '),
                       case when cardinality(v_unmapped) = 1 then 'has' else 'have' end,
                       case when new.gst_type::text = 'igst' then 'IGST (other state)' else 'CGST and SGST (same state)' end),
      detail = format('account %s, %s %s, unmapped: %s', new.account_id, v_doc, coalesce(v_number, new.id::text), array_to_string(v_unmapped, ',')),
      hint = 'TRZ-213: add the CW1 charge code, ledger and tax code for each code in the CW1 mapping (cw1_charge_mappings), then finalise again.';
  end if;
  return new;
end $$;
comment on function public.trz_cw1_mapping_guard() is
  'TRZ-213 · refuses an invoice or credit note becoming issued (draft -> issued, or inserted issued) while it carries a charge code with no complete CargoWise One mapping, when the tenant has switched cw1.mapping_enforced on. FN019. Every role. Reads through trz_cw1_unmapped_on_document.';
revoke all on function public.trz_cw1_mapping_guard() from public;

drop trigger if exists customer_invoices_cw1_mapping_guard on public.customer_invoices;
create trigger customer_invoices_cw1_mapping_guard
  before insert or update on public.customer_invoices
  for each row execute function public.trz_cw1_mapping_guard();

drop trigger if exists credit_notes_cw1_mapping_guard on public.credit_notes;
create trigger credit_notes_cw1_mapping_guard
  before insert or update on public.credit_notes
  for each row execute function public.trz_cw1_mapping_guard();

-- ── 5 · the stamp: who changed a mapping row, and when ────────────────────────────────────────────────────────────
-- Set by the database on every insert and update, so a write that skips the service (raw SQL, a future route) still
-- records it. A signed-in seat is always the recorded author; with no signed-in user (service_role, a data load) a
-- supplied updated_by is kept. created_at keeps its first value.
create or replace function public.trz_cw1_mapping_stamp()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.updated_at := now();
  new.updated_by := coalesce((select auth.uid()), new.updated_by);
  if tg_op = 'UPDATE' then
    new.created_at := old.created_at;
  end if;
  return new;
end $$;
comment on function public.trz_cw1_mapping_stamp() is
  'TRZ-213 · stamps a CargoWise One mapping row on insert and update: updated_at is the time of the write, updated_by the signed-in seat (a supplied value is kept only when no user is signed in), and created_at keeps its first value.';
revoke all on function public.trz_cw1_mapping_stamp() from public;

drop trigger if exists cw1_charge_mappings_stamp on public.cw1_charge_mappings;
create trigger cw1_charge_mappings_stamp
  before insert or update on public.cw1_charge_mappings
  for each row execute function public.trz_cw1_mapping_stamp();

drop trigger if exists cw1_ledger_mappings_stamp on public.cw1_ledger_mappings;
create trigger cw1_ledger_mappings_stamp
  before insert or update on public.cw1_ledger_mappings
  for each row execute function public.trz_cw1_mapping_stamp();
