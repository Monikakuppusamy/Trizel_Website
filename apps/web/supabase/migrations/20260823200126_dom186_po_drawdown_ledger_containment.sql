-- dom186 · the purchase-order drawdown ledger: outside seats are refused, a reversal stands on a real credit note, a draw names its invoice.
--
-- WHAT THIS CHANGES. dom144 made draw_down_spend_authorisation and reverse_spend_drawdown SECURITY DEFINER, so that the seat that
-- issues invoices (invoices.create or invoices.admin) draws a PO down and restores it without any direct write to the ledger. A definer
-- function runs as its owner, so none of dom150's restrictive outside-party policies apply inside it, and its own checks are the only
-- ones. This file completes those checks. The two functions are replaced; nothing else of them changes (the row lock, the balance, the
-- events, the status flips at zero and back, FN001, FN002, FN004 and FN005 keep their meaning).
--
-- 1 · AN OUTSIDE-PARTY SEAT IS REFUSED FIRST. Before either function takes a lock or reads a row, an API caller (anon or authenticated)
--     who is an outside party on the account (public.trz_is_outside_party, which is dom150's helper and so dom080's trz_outside_party_role:
--     customer, vendor, partner, subcontractor and the shipper_* roles) gets 42501. The permission check follows, with the same message, so
--     the two refusals read alike. Nothing about the authorisation, its PO number or its balance is in any refusal text: those are read
--     only after both checks have passed. The platform matrix gives the customer role invoices.create, so the outside-party refusal is a
--     rule of its own and comes ahead of the permission check.
--
-- 2 · A REVERSAL STANDS ON A REAL CREDIT NOTE. reverse_spend_drawdown now requires:
--       * a credit note (null is refused, FN002), of the same account and the same invoice as the reversal, that is a draft or issued
--         (a cancelled one is sealed for good and can never be issued);
--       * at most one reversal per credit note (FN005; unique index spend_drawdown_ledger_one_reverse_per_credit_note is the backstop);
--       * an amount no larger than that credit note's grand total (FN005).
--     The credit note is still a draft when creditNoteService.issue passes it: the service reverses first and then issues the note in
--     the same transaction. So the amount bound at the time of the call is not enough, and a note could be left a draft, cancelled or
--     have its amounts edited down afterwards. The reversal therefore also carries a DEFERRED CONSTRAINT TRIGGER on the ledger,
--     spend_drawdown_ledger_reverse_needs_issued_credit_note: when the transaction commits, every reverse row written in it must still
--     have a credit note that exists, is ISSUED, is of the same account and invoice, and has a grand total at least the reversal.
--     Chosen over doing the reversal inside a definer that issues the credit note because it leaves the application flow as it is (the
--     service keeps calling the same function with the same arguments, then issues the note, all in one transaction), and it holds for
--     every writer of the ledger, the table owner's direct inserts included. After the commit nothing can undo it: an issued credit
--     note is sealed (dom134: no edit, no cancel, no delete) and the ledger row references the credit note, so the note cannot be deleted
--     while the row exists (that reference was already there from dom017; a draft with a reverse row cannot be deleted either).
--     A ledger row cannot be deleted at all (append-only). A transaction that reverses and does not issue the note, or cancels it, or
--     edits its totals below the reversal, fails at COMMIT with FN005, and nothing is written.
--
-- 3 · A DRAW NAMES ITS INVOICE, AND STANDS ON IT AT COMMIT. A draw with no invoice is refused for every caller (FN002): no application
--     path, seed or fixture draws without one (the draws of invoiceService.issue, the demo seeds and the suites all name the invoice).
--     The invoice must be on the account and still a DRAFT (FN002: an invoice draws as it is issued, so one that is already issued has
--     had its draw, or never made one and cannot start now), its billing customer must be the customer of the authorisation (FN002), and
--     one invoice draws at most once across ALL authorisations (FN005; unique index spend_drawdown_ledger_one_draw_per_invoice is the
--     backstop, and decides between two sessions drawing one invoice on two authorisations at once, which hold different row locks).
--     At the database, for every writer, a draw row must name an invoice (check constraint spend_drawdown_ledger_draw_names_invoice,
--     NOT VALID so it governs new rows) and the commit check below covers every draw row. The invoice is still a draft when invoiceService.issue draws, because the service draws first and issues the invoice in the same
--     transaction, so these checks at the time of the call are not enough: a draft can be re-pointed to another customer, cancelled, or
--     have its totals edited afterwards. A second DEFERRED CONSTRAINT TRIGGER,
--     spend_drawdown_ledger_draw_needs_issued_invoice, therefore checks at commit that every draw row written in the transaction still
--     has an invoice that exists, is ISSUED, is on the same account, is billed to the authorisation's customer, and whose amount on
--     the tenant's drawdown basis (tenant_config invoice.drawdown_basis: taxable_value or, by default, grand_total, the choice
--     invoiceService.issue makes) is at least the drawn amount (FN005). An issued invoice is sealed (dom121), so after the commit it
--     cannot change.
--
-- 3b · THE AUTHORISATION IS THE ACCOUNT'S, AND NO ONE BUT THE TWO FUNCTIONS INSERTS. Both commit checks also require the row's
--     authorisation to exist on the row's own account, so a row cannot draw or restore another account's purchase order whatever
--     invoice or credit note it names. dom014 granted INSERT on the ledger to service_role as well as to authenticated, and dom144
--     withdrew it from authenticated only. Nothing legitimate inserts into the ledger as service_role (the application, the demo
--     seeds and the suites draw and reverse through the two functions, which run as their owner), so this file withdraws it from
--     service_role too: the ledger is then written by the two functions alone, and by the table owner. The constraints and the
--     commit checks above still bind the owner.
--
-- 4 · READ COMMITTED ONLY. Both functions refuse a transaction above READ COMMITTED (FN018, the refusal dom134 uses for issuing a
--     credit note), after the caller checks. They take the authorisation's row lock and then read the ledger: at READ COMMITTED the
--     reads after the lock see every draw and reversal committed before the lock was granted, so concurrent callers take turns and the
--     checks and the balance are exact. At a stricter level the reads would use the transaction's older snapshot and miss a concurrent
--     write. The unique indexes still stop a duplicate draw or reversal at any level, but nothing else would bound the balance, so the
--     level is refused instead of relying on them. The application runs at the default, READ COMMITTED.
--
-- WHAT IS UNCHANGED FOR THE APPLICATION. invoiceService.issue draws with the invoice it is issuing, for the authorisation of that
-- invoice's billing customer, once, and issues the invoice in the same transaction; creditNoteService.issue reverses with the credit note it is issuing, for the lesser of the credit
-- note's amount (on the tenant's drawdown basis) and what the invoice drew, in the same transaction as the issue. Both keep working with
-- the same arguments and the same results. Anything that issues a credit note and reverses its PO must now do both in one transaction,
-- which the service already does.
--
-- EXISTING ROWS. Nothing is changed. Two unique indexes need the existing rows to hold no duplicate: one reverse row per credit note, one
-- draw row per invoice across all authorisations. The first statement of this file counts both and stops with the counts if either is not zero,
-- rather than leaving it to the index build; nothing is modified. The constraint that a reverse row names a credit note is added NOT
-- VALID, so it governs new rows and does not read old ones (reverse rows written before this file may hold a null credit note).
-- To list them on a live database before applying:
--   select id from public.spend_drawdown_ledger where direction = 'reverse' and credit_note_id is null;
--
-- REVERSE. Generated (domestic/scripts/generate-reverse.py), and stated here as it really is. The file creates two functions of its
-- own, spend_drawdown_ledger_check_reverse and spend_drawdown_ledger_check_draw, and the generated reverse drops them with cascade, which
-- takes the two deferred triggers with it.
-- The two unique indexes and the two check constraints sit on spend_drawdown_ledger, which dom014 owns, so the generated reverse does not
-- drop them: they come off when dom014's reverse drops the table. The two replaced functions are dom014's and dom017's by name, and the
-- generated reverse does not put dom144's bodies back: their new bodies stay. A reverse of this file alone is therefore NOT the schema
-- as it was: the indexes, the constraints and the stricter function bodies remain, and the deferred checks are gone, so a reversal and a
-- draw are then no longer held at commit to an issued credit note and an issued invoice. The per-file rehearsal declares exactly that residue.
-- To return to the state before this file on a live database: drop triggers spend_drawdown_ledger_reverse_needs_issued_credit_note and
-- spend_drawdown_ledger_draw_needs_issued_invoice on public.spend_drawdown_ledger; drop the two unique indexes and the constraints spend_drawdown_ledger_reverse_names_credit_note and spend_drawdown_ledger_draw_names_invoice; then
-- re-run dom144's definitions of the two functions.

-- ── 0 · the existing rows must not already break the two unique indexes ──
-- (a draw row with no invoice, which an earlier file allowed, is not counted here and is not changed: the check constraint below is
-- NOT VALID and governs new rows only. To list them on a live database:
--   select id from public.spend_drawdown_ledger where direction = 'draw' and customer_invoice_id is null;)
do $$
declare
  v_reverse_dup bigint;
  v_draw_dup    bigint;
begin
  select count(*) into v_reverse_dup from (
    select credit_note_id from public.spend_drawdown_ledger
     where direction = 'reverse' and credit_note_id is not null
     group by credit_note_id having count(*) > 1) d;
  select count(*) into v_draw_dup from (
    select customer_invoice_id from public.spend_drawdown_ledger
     where direction = 'draw' and customer_invoice_id is not null
     group by customer_invoice_id having count(*) > 1) d;
  if v_reverse_dup > 0 or v_draw_dup > 0 then
    raise exception 'dom186: spend_drawdown_ledger holds % credit note(s) reversed more than once and % invoice(s) drawn more than once (on one authorisation or on several); review them before this file is applied (nothing was changed)',
      v_reverse_dup, v_draw_dup;
  end if;
end $$;

-- ── 1 · the constraints on the ledger ──
create unique index if not exists spend_drawdown_ledger_one_reverse_per_credit_note
  on public.spend_drawdown_ledger (credit_note_id)
  where direction = 'reverse' and credit_note_id is not null;
comment on index public.spend_drawdown_ledger_one_reverse_per_credit_note is
  'dom186 · a credit note restores a purchase order at most once';

create unique index if not exists spend_drawdown_ledger_one_draw_per_invoice
  on public.spend_drawdown_ledger (customer_invoice_id)
  where direction = 'draw' and customer_invoice_id is not null;
comment on index public.spend_drawdown_ledger_one_draw_per_invoice is
  'dom186 · an invoice draws on a purchase order at most once, across all authorisations';

do $$
begin
  if not exists (select 1 from pg_constraint
                  where conrelid = 'public.spend_drawdown_ledger'::regclass
                    and conname = 'spend_drawdown_ledger_reverse_names_credit_note') then
    alter table public.spend_drawdown_ledger
      add constraint spend_drawdown_ledger_reverse_names_credit_note
      check (direction <> 'reverse' or credit_note_id is not null) not valid;
  end if;
  if not exists (select 1 from pg_constraint
                  where conrelid = 'public.spend_drawdown_ledger'::regclass
                    and conname = 'spend_drawdown_ledger_draw_names_invoice') then
    alter table public.spend_drawdown_ledger
      add constraint spend_drawdown_ledger_draw_names_invoice
      check (direction <> 'draw' or customer_invoice_id is not null) not valid;
  end if;
end $$;

-- ── 1b · service_role no longer inserts into the ledger: the two functions (which run as their owner) are its writers ──
revoke insert on table public.spend_drawdown_ledger from service_role;

-- ── 2 · a reverse row must stand on an issued credit note when the transaction commits ──
create or replace function public.spend_drawdown_ledger_check_reverse()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_status  text;
  v_account uuid;
  v_invoice uuid;
  v_total   bigint;
begin
  select cn.status::text, cn.account_id, cn.customer_invoice_id, cn.grand_total_paise
    into v_status, v_account, v_invoice, v_total
    from public.credit_notes cn
   where cn.id = new.credit_note_id;
  if not found
     or not exists (select 1 from public.spend_authorisations sa
                     where sa.id = new.spend_authorisation_id and sa.account_id = new.account_id)
     or v_status <> 'issued'
     or v_account <> new.account_id
     or v_invoice is distinct from new.customer_invoice_id
     or v_total < new.amount_paise then
    raise exception 'spend_drawdown_ledger: a reversal of % paise on invoice % must stand on an issued credit note of that invoice for at least that amount; credit note % does not',
      new.amount_paise, new.customer_invoice_id, new.credit_note_id
      using errcode = 'FN005';
  end if;
  return null;
end $$;
comment on function public.spend_drawdown_ledger_check_reverse() is
  'dom186 · the deferred check behind spend_drawdown_ledger_reverse_needs_issued_credit_note: at commit, the credit note of a reverse row exists, is issued, is of the same account and invoice and is at least the reversed amount (FN005). Trigger function, not callable.';
revoke all on function public.spend_drawdown_ledger_check_reverse() from public, anon, authenticated, service_role;

drop trigger if exists spend_drawdown_ledger_reverse_needs_issued_credit_note on public.spend_drawdown_ledger;
create constraint trigger spend_drawdown_ledger_reverse_needs_issued_credit_note
  after insert on public.spend_drawdown_ledger
  deferrable initially deferred
  for each row when (new.direction = 'reverse')
  execute function public.spend_drawdown_ledger_check_reverse();

-- ── 2b · a draw row must stand on an issued invoice of the authorisation's customer when the transaction commits ──
create or replace function public.spend_drawdown_ledger_check_draw()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_status   text;
  v_account  uuid;
  v_customer uuid;
  v_taxable  bigint;
  v_total    bigint;
  v_basis    text;
  v_sa_cust  uuid;
  v_sa_ok    boolean := false;
  v_limit    bigint;
  v_seen     boolean;
begin
  select ci.status::text, ci.account_id, ci.billing_customer_id, ci.taxable_paise, ci.grand_total_paise
    into v_status, v_account, v_customer, v_taxable, v_total
    from public.customer_invoices ci
   where ci.id = new.customer_invoice_id;
  v_seen := found;
  if v_seen then
    select sa.customer_id into v_sa_cust from public.spend_authorisations sa
     where sa.id = new.spend_authorisation_id and sa.account_id = new.account_id;
    v_sa_ok := found;
    -- what an issued invoice draws, as invoiceService.issue chooses it: the taxable value or, by default, the grand total
    v_basis := coalesce((select tc.value #>> '{}' from public.tenant_config tc
                          where tc.account_id = new.account_id and tc.key = 'invoice.drawdown_basis'), 'grand_total');
    v_limit := case v_basis when 'taxable_value' then v_taxable else v_total end;
  end if;
  if not v_seen
     or not v_sa_ok
     or v_status <> 'issued'
     or v_account <> new.account_id
     or v_customer is distinct from v_sa_cust
     or v_limit < new.amount_paise then
    raise exception 'spend_drawdown_ledger: a draw of % paise by invoice % must stand on an issued invoice of the authorisation''s customer for at least that amount; the invoice does not',
      new.amount_paise, new.customer_invoice_id
      using errcode = 'FN005';
  end if;
  return null;
end $$;
comment on function public.spend_drawdown_ledger_check_draw() is
  'dom186 · the deferred check behind spend_drawdown_ledger_draw_needs_issued_invoice: at commit, the invoice of a draw row exists, is issued, is on the same account, is billed to the authorisation''s customer and is at least the drawn amount on the tenant''s drawdown basis (FN005). Trigger function, not callable.';
revoke all on function public.spend_drawdown_ledger_check_draw() from public, anon, authenticated, service_role;

drop trigger if exists spend_drawdown_ledger_draw_needs_issued_invoice on public.spend_drawdown_ledger;
create constraint trigger spend_drawdown_ledger_draw_needs_issued_invoice
  after insert on public.spend_drawdown_ledger
  deferrable initially deferred
  for each row when (new.direction = 'draw')
  execute function public.spend_drawdown_ledger_check_draw();

-- ── 3 · the two functions ──
create or replace function public.draw_down_spend_authorisation(
  p_account_id uuid,
  p_spend_authorisation_id uuid,
  p_customer_invoice_id uuid,
  p_amount_paise bigint,
  p_correlation_id uuid default null,
  p_source text default 'web'
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_sa            public.spend_authorisations%rowtype;
  v_inv_customer  uuid;
  v_inv_status    text;
  v_authorised    bigint;
  v_before        bigint;
  v_after         bigint;
  v_ledger_id     uuid;
  v_pct_before    numeric;
  v_pct_after     numeric;
  v_drawn_ev      bigint;
  v_threshold_ev  bigint;
  v_exhausted_ev  bigint;
  v_behaviour     text;
  v_trigger       jsonb;
  v_api           boolean := current_setting('role', true) in ('anon', 'authenticated');
begin
  -- This function runs as its owner, so it checks the caller itself, first, before it takes a lock or reads a row.
  -- An outside party on the account is refused whatever permission the role carries (dom150's helper: one definition of "outside").
  -- Then the permission: trz_may_see is null with no auth.uid(), and coalesce makes that a refusal. Both refusals say the same thing and
  -- neither names the authorisation. The service role and owner sessions (seeds, fixtures) are admitted on purpose, not by accident.
  if v_api and coalesce(public.trz_is_outside_party(p_account_id), false) then
    raise exception 'draw_down_spend_authorisation: drawing down a spend authorisation needs invoices.create or invoices.admin on account %', p_account_id
      using errcode = '42501';
  end if;
  if v_api and not coalesce(public.trz_may_see(p_account_id, array['invoices.create','invoices.admin']), false) then
    raise exception 'draw_down_spend_authorisation: drawing down a spend authorisation needs invoices.create or invoices.admin on account %', p_account_id
      using errcode = '42501';
  end if;
  -- The authorisation's row lock below is what makes the checks after it exact, and it only does at READ COMMITTED (see the header).
  if current_setting('transaction_isolation') <> 'read committed' then
    raise exception 'draw_down_spend_authorisation: a draw can only be made at READ COMMITTED, and this transaction runs at %; draw at READ COMMITTED',
      current_setting('transaction_isolation') using errcode = 'FN018';
  end if;
  -- A draw is made for an invoice, for every caller, and can then be reversed by a credit note of that invoice.
  if p_customer_invoice_id is null then
    raise exception 'draw_down_spend_authorisation: a draw must name the invoice it is for'
      using errcode = 'FN002';
  end if;
  select ci.billing_customer_id, ci.status::text into v_inv_customer, v_inv_status
    from public.customer_invoices ci
   where ci.id = p_customer_invoice_id and ci.account_id = p_account_id;
  if not found then
    raise exception 'draw_down_spend_authorisation: invoice % is not on account %', p_customer_invoice_id, p_account_id
      using errcode = 'FN002';
  end if;
  -- An invoice draws as it is issued (invoiceService.issue draws, then issues it in the same transaction), so it is a draft here.
  if v_inv_status <> 'draft' then
    raise exception 'draw_down_spend_authorisation: invoice % is %; only a draft invoice draws on a spend authorisation', p_customer_invoice_id, v_inv_status
      using errcode = 'FN002';
  end if;

  if p_amount_paise is null or p_amount_paise <= 0 then
    raise exception 'draw_down_spend_authorisation: amount must be a positive number of paise (got %)', p_amount_paise
      using errcode = 'FN004';
  end if;

  select * into v_sa from public.spend_authorisations
   where id = p_spend_authorisation_id and account_id = p_account_id
   for update;
  if not found then
    raise exception 'draw_down_spend_authorisation: spend authorisation % not visible on account %', p_spend_authorisation_id, p_account_id
      using errcode = 'FN002';
  end if;
  if v_sa.status <> 'active' then
    raise exception 'Spend authorisation % (PO %) is %; it cannot be drawn down. Billing is held until a new authorisation is entered (ASM-07).',
      v_sa.id, v_sa.po_number, v_sa.status
      using errcode = 'FN001';
  end if;
  -- The invoice is the authorisation's customer's, and draws once, on any authorisation (read after the lock, at READ COMMITTED).
  if v_inv_customer is distinct from v_sa.customer_id then
    raise exception 'draw_down_spend_authorisation: invoice % is not an invoice of the customer this spend authorisation is for', p_customer_invoice_id
      using errcode = 'FN002';
  end if;
  if exists (select 1 from public.spend_drawdown_ledger l
              where l.customer_invoice_id = p_customer_invoice_id and l.direction = 'draw') then
    raise exception 'draw_down_spend_authorisation: invoice % has already drawn on a spend authorisation', p_customer_invoice_id
      using errcode = 'FN005';
  end if;

  v_authorised := round(v_sa.authorised_amount * 100)::bigint;
  v_before := public.spend_authorisation_balance_paise(v_sa.id);
  v_after  := v_before - p_amount_paise;

  insert into public.spend_drawdown_ledger
    (account_id, spend_authorisation_id, customer_invoice_id, direction, amount_paise, balance_after_paise, correlation_id, created_by)
  values (p_account_id, v_sa.id, p_customer_invoice_id, 'draw', p_amount_paise, v_after, p_correlation_id, auth.uid())
  returning id into v_ledger_id;

  -- The invoice NUMBER is deliberately absent: it is assigned after this draw, because a draw
  -- that is refused must not burn a sequence number (Indian invoice numbering is gapless per FY).
  -- Consumers that want it join public.customer_invoices on invoice_id, which now exists.
  v_trigger := case when p_customer_invoice_id is null then null
                    else jsonb_build_object('invoice_id', p_customer_invoice_id) end;

  v_drawn_ev := public.emit_domain_event(p_account_id, 'spend_authorisation', v_sa.id, 'PO_CONSUMED',
    jsonb_build_object('spend_authorisation_id', v_sa.id, 'customer_id', v_sa.customer_id,
                       'po_number', v_sa.po_number, 'invoice_id', p_customer_invoice_id,
                       'amount', round(p_amount_paise / 100.0, 2),
                       'consumed_total', round((v_authorised - v_after) / 100.0, 2),
                       'remaining', round(v_after / 100.0, 2), 'currency', 'INR',
                       'amount_paise', p_amount_paise, 'balance_before_paise', v_before,
                       'balance_after_paise', v_after, 'ledger_id', v_ledger_id),
    p_source, null, p_correlation_id);

  -- consumption percentage before and after this draw; the alert fires on the crossing only
  v_pct_before := ((v_authorised - v_before)::numeric * 100) / v_authorised;
  v_pct_after  := ((v_authorised - v_after)::numeric * 100) / v_authorised;
  if v_pct_before < v_sa.alert_threshold_pct and v_pct_after >= v_sa.alert_threshold_pct then
    v_threshold_ev := public.emit_domain_event(p_account_id, 'spend_authorisation', v_sa.id, 'SPEND_THRESHOLD_REACHED',
      jsonb_build_object('spend_authorisation_id', v_sa.id, 'customer_id', v_sa.customer_id,
                         'po_number', v_sa.po_number,
                         'authorised_amount', round(v_authorised / 100.0, 2),
                         'consumed_amount', round((v_authorised - v_after) / 100.0, 2),
                         'consumed_pct', round(v_pct_after, 2),
                         'threshold_pct', v_sa.alert_threshold_pct, 'currency', 'INR',
                         'triggered_by', v_trigger,
                         'alert_threshold_pct', v_sa.alert_threshold_pct, 'balance_after_paise', v_after),
      p_source, null, p_correlation_id);
  end if;

  if v_after <= 0 then
    update public.spend_authorisations set status = 'exhausted', updated_at = now() where id = v_sa.id;
    -- ASM-07 label for the alert copy; the behaviour itself is enforced by invoiceService.issue().
    select coalesce((select value #>> '{}' from public.tenant_config
                      where account_id = p_account_id and key = 'po.exhaustion_behaviour'),
                    'continue_hold_billing') into v_behaviour;
    v_exhausted_ev := public.emit_domain_event(p_account_id, 'spend_authorisation', v_sa.id, 'SPEND_EXHAUSTED',
      jsonb_build_object('spend_authorisation_id', v_sa.id, 'customer_id', v_sa.customer_id,
                         'po_number', v_sa.po_number,
                         'authorised_amount', round(v_authorised / 100.0, 2),
                         'consumed_amount', round((v_authorised - v_after) / 100.0, 2),
                         'consumed_pct', round(v_pct_after, 2), 'currency', 'INR',
                         'behaviour', v_behaviour, 'triggered_by', v_trigger,
                         'balance_after_paise', v_after),
      p_source, null, p_correlation_id);
  end if;

  return jsonb_build_object(
    'ledger_id', v_ledger_id,
    'po_number', v_sa.po_number,
    'authorised_paise', v_authorised,
    'balance_before_paise', v_before,
    'balance_after_paise', v_after,
    'consumed_pct', round(v_pct_after, 2),
    'threshold_event_id', v_threshold_ev,
    'exhausted_event_id', v_exhausted_ev,
    'drawn_event_id', v_drawn_ev,
    'status_after', case when v_after <= 0 then 'exhausted' else 'active' end);
end $$;
comment on function public.draw_down_spend_authorisation(uuid, uuid, uuid, bigint, uuid, text) is
  'FIN-05 · ASM-05 drawdown at invoice issue. Appends the ledger row, emits PO_CONSUMED / SPEND_THRESHOLD_REACHED / SPEND_EXHAUSTED (docs/event-contracts.md payloads, customer_id included), flips status at zero. FN001 = refused (not active). SECURITY DEFINER; an outside-party seat is refused first, then a caller without invoices.create or invoices.admin on the account (42501). READ COMMITTED only (FN018). The caller names an invoice of the account whose customer is the authorisation''s, and a draft invoice draws once, on one authorisation; the invoice must be issued by the time the transaction commits (dom186).';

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
security definer
set search_path = ''
as $$
declare
  v_sa          public.spend_authorisations%rowtype;
  v_authorised  bigint;
  v_drawn       bigint;
  v_cn_total    bigint;
  v_before      bigint;
  v_after       bigint;
  v_ledger_id   uuid;
  v_reactivated boolean := false;
  v_blocked_by  uuid;
  v_event       bigint;
  v_api         boolean := current_setting('role', true) in ('anon', 'authenticated');
begin
  -- As in the draw: the caller is checked first, before a lock or a read, outside parties before the permission, with one message.
  if v_api and coalesce(public.trz_is_outside_party(p_account_id), false) then
    raise exception 'reverse_spend_drawdown: reversing a drawdown needs invoices.create or invoices.admin on account %', p_account_id
      using errcode = '42501';
  end if;
  if v_api and not coalesce(public.trz_may_see(p_account_id, array['invoices.create','invoices.admin']), false) then
    raise exception 'reverse_spend_drawdown: reversing a drawdown needs invoices.create or invoices.admin on account %', p_account_id
      using errcode = '42501';
  end if;
  if current_setting('transaction_isolation') <> 'read committed' then
    raise exception 'reverse_spend_drawdown: a reversal can only be made at READ COMMITTED, and this transaction runs at %; reverse at READ COMMITTED',
      current_setting('transaction_isolation') using errcode = 'FN018';
  end if;
  if not exists (select 1 from public.customer_invoices ci where ci.id = p_customer_invoice_id and ci.account_id = p_account_id) then
    raise exception 'reverse_spend_drawdown: invoice % is not on account %', p_customer_invoice_id, p_account_id
      using errcode = 'FN002';
  end if;
  -- A reversal is the effect of a credit note and stands on one: named, of this invoice and this account, and not a cancelled one.
  if p_credit_note_id is null then
    raise exception 'reverse_spend_drawdown: a reversal must name the credit note it stands on'
      using errcode = 'FN002';
  end if;
  select cn.grand_total_paise into v_cn_total
    from public.credit_notes cn
   where cn.id = p_credit_note_id and cn.account_id = p_account_id and cn.customer_invoice_id = p_customer_invoice_id
     and cn.status in ('draft', 'issued');
  if not found then
    raise exception 'reverse_spend_drawdown: credit note % is not a draft or issued credit note of invoice % on account %', p_credit_note_id, p_customer_invoice_id, p_account_id
      using errcode = 'FN002';
  end if;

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

  -- One reversal per credit note, and never more than the credit note itself.
  if exists (select 1 from public.spend_drawdown_ledger l where l.credit_note_id = p_credit_note_id and l.direction = 'reverse') then
    raise exception 'reverse_spend_drawdown: credit note % has already reversed a drawdown', p_credit_note_id
      using errcode = 'FN005';
  end if;
  if p_amount_paise > v_cn_total then
    raise exception 'reverse_spend_drawdown: % paise is more than credit note % is for (% paise)', p_amount_paise, p_credit_note_id, v_cn_total
      using errcode = 'FN005';
  end if;

  -- A reversal can never give back more than this invoice took FROM THIS AUTHORISATION. Without this cap the
  -- ledger's own balance becomes an opinion, and a credit note raised twice would inflate the PO. Counted
  -- per authorisation, so an invoice that drew on one PO cannot restore balance to another.
  v_drawn := coalesce((select sum(case l.direction when 'draw' then l.amount_paise else -l.amount_paise end)
                         from public.spend_drawdown_ledger l
                        where l.customer_invoice_id = p_customer_invoice_id
                          and l.spend_authorisation_id = v_sa.id), 0);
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
  'FIN-1B · the credit note''s effect on the blanket PO. Appends a `reverse` row (014), capped at what the invoice actually drew (FN005), and returns an exhausted authorisation to active only when the one-active-per-customer index permits it. SECURITY DEFINER; an outside-party seat is refused first, then a caller without invoices.create or invoices.admin on the account (42501). Needs a draft or issued credit note of the same invoice and account, used once and at least the reversed amount; the credit note must be issued by the time the transaction commits. READ COMMITTED only (FN018) (dom186).';
