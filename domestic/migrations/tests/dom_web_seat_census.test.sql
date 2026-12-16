-- ============================================================================================
-- TRZ-032 · domestic web seats: the role census, separation of duties, and the customer boundary
-- ============================================================================================
-- The acceptance criterion on TRZ-032 is that each of the ops, accounts, management and customer
-- seats "sees only what its role permits (census test)". This is that census. It asserts properties
-- of the role and permission matrix rather than restating a copy of it, because a copy drifts and a
-- property does not.
--
-- Six claims. Each was measured on a development database at migration 76 on 15 October 2026, and
-- the state found is recorded beside each one so a later reader can tell a regression from a thing
-- that was never true.
--
--  1. Every role lib/domestic-roles.ts can NAME exists in public.roles. Measured: all nine present.
--     This matters because `account_role` is `varchar(50) references public.roles (name)`, so the
--     role vocabulary is table data and NOT an enum. Nothing in database.types.ts constrains it and
--     a misspelled role in TypeScript is a silent false, not a type error.
--
--  2. Every domestic seat presents at least one persona. Measured: all nine non-empty. dom062 uses
--     an empty array to mean "not a domestic operational seat", so an accidentally empty arm would
--     quietly demote a seat rather than fail.
--
--  3. OPERATIONS CANNOT APPROVE MONEY. Measured: lsp_operations_manager holds none of
--     invoices.approve, invoices.admin, rate_cards.approve, billing.manage. This is the separation
--     that makes the ops desk safe to staff widely, and it is asserted here because nothing else
--     states it: it is a property of seeded data, so any later INSERT into role_permissions can
--     erase it without touching a line of code.
--
--  4. FINANCE CANNOT MOVE FREIGHT. Measured: lsp_accounts holds shipments.view,
--     purchase_orders.view and purchase_orders.manage, and no shipments write. Managing purchase
--     orders is deliberate, a PO is a financial commitment. Writing shipments is not.
--
--  5. THE CUSTOMER BOUNDARY. ADR-013 and DEC-23 say a customer principal holds `owner` on its OWN
--     account and must never hold a seat on the LSP's account at all.
--     **Measured on 15 Oct 2026: NOTHING ENFORCED THIS.** There was no CHECK constraint on
--     accounts_memberships pairing a role with an account kind, no trigger raised on a customer
--     membership, and `on_customer_team_member_added` explicitly accepts `account_role = 'customer'`
--     and proceeds to build the relationship. The rule lived in prose, and the platform's own "Invite
--     customer" action seats exactly that membership (customer-actions.ts), by design, for the PLATFORM
--     tables (rate cards, invoices, analytics, shipment views). Item 5 then asserted a vacuous zero
--     (0 customer memberships on an account the user does not own), which holds on any database that
--     has no such seat and says nothing about what the seat can reach.
--     **dom150 (TRZ-SEC) replaces the vacuity with the enforcement, at the only layer that can have it.**
--     The membership is NOT forbidden (the legacy shipper and LSP relationship needs it, and no platform
--     policy, trigger or role_permissions row was touched); instead every domestic tenant table carries a
--     RESTRICTIVE policy that refuses a caller holding an outside-party role on the row's account
--     (public.trz_outside_party_accounts over public.trz_outside_party_role, dom080). The full claim, for every
--     table, command and outside role, with a negative control beside each refusal, is
--     sec_outside_party_seat.test.sql. This item is the census-level restatement of it with a real
--     fixture: a customer seat on an LSP account reads none of the LSP's rows, writes none, and the
--     account's owner reads and writes the same rows (the control), so the boundary is asserted from
--     behaviour and not from an empty count.
--     The customer role carries invoices.approve and rate_cards.approve. On the customer's own account
--     that is the intended behaviour, a customer approving a quote and an invoice for payment. On an
--     LSP account it would have been a customer approving the LSP's own invoices; it now reaches no
--     domestic table there.
--
--  6. The drift census dom062 ships reports nothing. Measured: present and empty.
--
-- NOT PROVEN BY THIS FILE. It says nothing about production. Per house rule, security state is never
-- read off a clean room, and the numbers above come from a development database. A green run here
-- means the invariants hold where it ran.
-- ============================================================================================

begin;
select plan(8);

-- ── 1 · every nameable role exists ──────────────────────────────────────────────────────────
select is(
  (select count(*)::int from (values
      ('lsp_driver'),('lsp_airport_staff'),('lsp_delivery_staff'),('lsp_accounts'),
      ('lsp_billing_specialist'),('lsp_operations_manager'),('lsp_management'),
      ('lsp_account_manager'),('lsp_owner')
    ) as want(name)
   where not exists (select 1 from public.roles r where r.name = want.name)),
  0,
  'every role lib/domestic-roles.ts can name exists in public.roles'
);

-- ── 2 · every domestic seat presents a persona ───────────────────────────────────────────────
select is(
  (select count(*)::int from public.roles r
   where r.name like 'lsp\_%'
     and r.name <> 'lsp_viewer'
     and cardinality(public.trz_personas_for_role(r.name)) = 0),
  0,
  'every lsp_ seat except lsp_viewer presents at least one persona'
);

-- ── 3 · operations cannot approve money ──────────────────────────────────────────────────────
select is(
  (select count(*)::int from public.role_permissions
   where role = 'lsp_operations_manager'
     and permission::text in
       ('invoices.approve','invoices.admin','rate_cards.approve','billing.manage')),
  0,
  'lsp_operations_manager holds no money-approval permission'
);

-- ── 4 · finance cannot move freight ──────────────────────────────────────────────────────────
select is(
  (select count(*)::int from public.role_permissions
   where role = 'lsp_accounts'
     and permission::text in ('shipments.manage','shipments.admin')),
  0,
  'lsp_accounts holds no shipments write permission'
);

-- ── 5 · the customer boundary (ADR-013 / DEC-23), enforced by dom150 ───────────────────────────
-- The production-data signal the old item 5 carried, kept as a line that can never fail: how many outside-party seats (the
-- roles public.trz_outside_party_role names) sit on an account their holder does not own, on THIS database. On a database
-- with real traffic that number is the blast radius of the "Invite customer" action, i.e. how many people dom150 locks out of
-- the domestic tables of an account they were invited to. Before dom150 it was a vacuous zero on every clean room.
select diag(format('OUTSIDE-PARTY SEATS on accounts their holder does not own: %s total (%s with role customer), on %s accounts',
  count(*), count(*) filter (where m.account_role = 'customer'), count(distinct m.account_id)))
from public.accounts_memberships m
join public.accounts a on a.id = m.account_id
where public.trz_outside_party_role(m.account_role)
  and a.primary_owner_user_id <> m.user_id;

-- A real fixture, rolled back: an LSP account with an owner, a customer seat on it, and rows in a
-- domestic table the customer would have read and written before dom150.
select tests.create_supabase_user('cen_owner',    'cen_owner@test.com');
select tests.create_supabase_user('cen_customer', 'cen_customer@test.com');
set local role postgres;
select public.create_team_account('CenLsp'::text, tests.get_supabase_uid('cen_owner'));
insert into public.accounts_memberships (user_id, account_id, account_role)
values (tests.get_supabase_uid('cen_customer'), makerkit.get_account_id_by_slug('cenlsp'), 'customer')
on conflict (user_id, account_id) do nothing;
insert into public.master_shipments (account_id, flight_number)
values (makerkit.get_account_id_by_slug('cenlsp'), 'CEN-101');

-- control: the owner of the same account reads the row and may insert beside it
select makerkit.authenticate_as('cen_owner');
select is((select count(*)::int from public.master_shipments where flight_number = 'CEN-101'), 1,
  '5a: the account owner reads the LSP''s master shipment (the control for 5b and 5c)');

-- the customer seat: sees none of it, and is refused a write into the same table
select makerkit.authenticate_as('cen_customer');
select is((select count(*)::int from public.master_shipments where flight_number = 'CEN-101'), 0,
  '5b: a customer-role seat on the LSP account reads none of the LSP''s domestic rows');
select throws_ok(
  format($q$ insert into public.invoice_number_counters (account_id, financial_year) values (%L, '2026-27') $q$,
         makerkit.get_account_id_by_slug('cenlsp')),
  '42501', null,
  '5c: and cannot write the invoice number series, which the customer role''s invoices.create permission used to admit (row-level security refusal, 42501): the boundary the platform''s invite action never enforced');
-- back to a session with no end user: item 6 asks a question that is only answerable without one
select tests.clear_authentication();
set local role postgres;

-- ── 6 · dom062 reports no persona/role drift ─────────────────────────────────────────────────
select is(
  (select count(*)::int from public.trz_persona_role_drift()),
  0,
  'trz_persona_role_drift reports no drift'
);

select * from finish();
rollback;
