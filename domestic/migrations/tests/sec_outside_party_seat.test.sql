-- ============================================================================================
-- TRZ-SEC · dom150 · an OUTSIDE party seated on an LSP account is refused by every domestic table
-- ============================================================================================
-- THE CLAIM. The platform seats `customer`, `vendor`, `partner` and `subcontractor` (and, by the same
-- mechanism, the shipper_* roles) on the LSP's OWN account (the "Invite customer" action does it for
-- customer), and that seat is intended for the PLATFORM tables. The roles that count as an OUTSIDE party
-- are the ones public.trz_outside_party_role (dom080) names: nine, pinned by REG-06. The domestic tables answer the base predicate `account_id = auth.uid() or
-- has_role_on_account(account_id)`, which is true for ANY role, so before dom150 such a seat read
-- every lorry receipt, booking, master shipment, driver phone, customer list, invoice and sell rate
-- of the LSP and wrote draft invoices, credit notes, provision entries, house records and charge
-- lines. dom_web_seat_census.test.sql item 5 said so ("NOTHING ENFORCES THIS") and passed vacuously.
--
-- WHAT THIS FILE ASSERTS, for EVERY tenant table (the 52 domestic tables that carry account_id) and
-- EACH of select, insert, update and delete, as one seat per outside role (nine):
--   · the outside seat sees 0 rows / is refused (an INSERT is a verbatim copy of an existing row with
--     ON CONFLICT DO NOTHING, so the only thing that can refuse it is a policy; a statement that
--     reaches a row and is then stopped by an FK or by the seal on an issued invoice counts as
--     ADMITTED, because the policy let it through);
--   · and, beside every refusal, a NEGATIVE CONTROL: the owner of the same account gets through the
--     same statement on the same table. A table the control cannot get through is a table whose
--     refusal proves nothing, and the suite fails loudly naming it (CTL-*).
-- Every probe ends in a deliberate exception, so it is undone and one command never changes what the
-- next one sees.
--
-- WHAT IT LIFTS, so that the containment policy is the only thing standing. Two pairs are refused to
-- STAFF too, for reasons that have nothing to do with outside parties: (a) a command for which the role
-- holds no table privilege (today public.field_personas, which grants authenticated nothing at table
-- level), and (b) the unconditional `no_hard_delete` policy dom085 puts on customer_tax_identities.
-- Inside this transaction only, the privilege is granted and that one policy is dropped, so the
-- control is not vacuous there and the containment is shown to hold even if a later migration grants
-- the privilege. A command with no permissive policy at all (the update and delete of the append-only
-- tables) is default-denied for everybody, carries no containment policy by the isolation convention,
-- and is outside the pairs asserted.
--
-- WHAT IT DELIBERATELY DOES NOT CONTAIN, each asserted rather than assumed:
--   · the 7 portal_* tables: keyed on the CUSTOMER's account, the surface a customer is meant to read;
--     asserted to carry no containment policy and to stay readable by a `customer` seat on its own
--     account, and the customer principal is shown to list its shipments and submit a booking;
--   · the 5 global reference tables (using (true), no account_id) and trz_mawb_write_ticket (no RLS,
--     no grant, by design, dom089): asserted by name.
--
-- THE LIST OF 66 TABLES is typed below, derived from the domestic migrations (every `create table` in a
-- _dom###_ file) and equal to the count in REVERSE.sql's header; the vitest census
-- packages/domain/tests/outsidePartyContainment.integration.test.ts re-derives it from the files, so a
-- table added next week without its containment fails there by name. What THIS file adds is behaviour:
-- it runs the statements.
--
-- LIMITS OF THE EVIDENCE, stated so nobody reads more into a green run than it says.
--   · LFT-01 ("none of the nine outside seats is admitted to insert a credit note or a receipt") is only
--     fully live for six of the nine. subcontractor, shipper_operations_coordinator and
--     shipper_procurement_manager lack invoices.view, so even with the parent's containment lifted the
--     read gate still hides the invoice from them and the guard raises FN007 or FN010, which LFT-01 accepts
--     as a refusal. The six live seats suffice, because the containment policy does not depend on the
--     role; LFT-02 shows the probe can see by removing the policy and getting the insert admitted.
--   · BARE-INSERT on credit_notes and invoice_receipts is attributable to the PARENT's containment (the
--     FN007 / FN010 guards still fire there), so the proof that those two tables' OWN insert policies
--     refuse is LFT-01 and LFT-02, not BARE.
--   · BARE-CTL-xx proves non-vacuity for SOME outside seat on every pair, not for every seat on every
--     pair (for example, on a built database before dom150, trz_membership_audit select is admitted to
--     only one of the nine, shipper_account_manager), and the containment policy is the same for all
--     nine, so one live seat per pair is the claim.
--
-- FIXTURES are this file's own and are rolled back (the suite runs before the demo seed in the clean
-- room and must also pass on a seeded copy). Nothing here is a migration.
-- ============================================================================================
begin;
create extension if not exists "basejump-supabase_test_helpers";

select plan(110);

-- ── the parties ──────────────────────────────────────────────────────────────────────────────
select tests.create_supabase_user('sec_owner',    'sec_owner@test.com');
select tests.create_supabase_user('sec_ownerb',   'sec_ownerb@test.com');
select tests.create_supabase_user('sec_ops',      'sec_ops@test.com');
select tests.create_supabase_user('sec_fin',      'sec_fin@test.com');
select tests.create_supabase_user('sec_customer', 'sec_customer@test.com');
select tests.create_supabase_user('sec_vendor',   'sec_vendor@test.com');
select tests.create_supabase_user('sec_partner',  'sec_partner@test.com');
select tests.create_supabase_user('sec_subc',     'sec_subc@test.com');
select tests.create_supabase_user('sec_dual',     'sec_dual@test.com');
select tests.create_supabase_user('sec_custowner','sec_custowner@test.com');
select tests.create_supabase_user('sec_custmate', 'sec_custmate@test.com');
-- one seat for every OTHER outside role the module names (the five shipper_* roles), found in the catalogue, not typed
select tests.create_supabase_user('sec_' || r.name, 'sec_' || r.name || '@test.com')
  from public.roles r
 where public.trz_outside_party_role(r.name) and r.name not in ('customer', 'vendor', 'partner', 'subcontractor')
 order by r.name;

set local role postgres;
select public.create_team_account('SecLsp'::text,  tests.get_supabase_uid('sec_owner'));
select public.create_team_account('SecLspB'::text, tests.get_supabase_uid('sec_ownerb'));
select public.create_team_account('SecCust'::text, tests.get_supabase_uid('sec_custowner'));

create temp table sec_ids (k text primary key, v uuid not null);
insert into sec_ids values
  ('A', makerkit.get_account_id_by_slug('seclsp')),
  ('B', makerkit.get_account_id_by_slug('seclspb')),
  ('C', makerkit.get_account_id_by_slug('seccust'));

-- A is the LSP. The outside seats are the four the platform seats on it; sec_dual is an operator at A and a
-- CUSTOMER of B; sec_custmate is seated as `customer` on the customer's OWN account C (a portal teammate).
insert into public.accounts_memberships (user_id, account_id, account_role)
select tests.get_supabase_uid(s.u), (select v from sec_ids where k = s.acct), s.role
from (values
  ('sec_ops',      'A', 'lsp_operations_manager'),
  ('sec_fin',      'A', 'lsp_billing_specialist'),
  ('sec_customer', 'A', 'customer'),
  ('sec_vendor',   'A', 'vendor'),
  ('sec_partner',  'A', 'partner'),
  ('sec_subc',     'A', 'subcontractor'),
  ('sec_dual',     'A', 'lsp_operations_manager'),
  ('sec_dual',     'B', 'customer'),
  ('sec_custmate', 'C', 'customer')
) as s(u, acct, role)
on conflict (user_id, account_id) do nothing;
insert into public.accounts_memberships (user_id, account_id, account_role)
select tests.get_supabase_uid('sec_' || r.name), (select v from sec_ids where k = 'A'), r.name
  from public.roles r
 where public.trz_outside_party_role(r.name) and r.name not in ('customer', 'vendor', 'partner', 'subcontractor')
on conflict (user_id, account_id) do nothing;

-- every outside seat on A: the four named ones and the shipper_* ones, with the role each holds
create temp table sec_outside (seat text primary key, role text not null);
insert into sec_outside values ('sec_customer', 'customer'), ('sec_vendor', 'vendor'), ('sec_partner', 'partner'), ('sec_subc', 'subcontractor');
insert into sec_outside select 'sec_' || r.name, r.name from public.roles r
 where public.trz_outside_party_role(r.name) and r.name not in ('customer', 'vendor', 'partner', 'subcontractor');

-- ── the LSP's rows: one or more in every tenant table ────────────────────────────────────────
insert into public.customer_relationships (lsp_account_id, customer_account_id, customer_name, customer_code)
values ((select v from sec_ids where k='A'), tests.get_supabase_uid('sec_owner'), 'Sec Customer', 'SEC-1'),
       ((select v from sec_ids where k='A'), (select v from sec_ids where k='C'), 'Sec Portal Customer', 'SEC-C');

insert into public.house_records (account_id, lr_number, billing_customer_id, consignor_name, consignee_name,
    mode, payment_mode, status, origin_state, destination_state, declared_pieces, gross_weight_declared, chargeable_weight)
select (select v from sec_ids where k='A'), 'SEC/MAA/26/' || (840000 + n), cr.id, 'Sec Shipper', 'Sec Receiver', 'air_a2a', 'to_be_billed', 'delivered',
       'Tamil Nadu', 'Karnataka', 3, 30, 30
  from public.customer_relationships cr, generate_series(1, 3) as g(n) where cr.customer_code = 'SEC-1';

-- one draft invoice (the specimen for header, lines and links) and one issued (the credit note and the receipt hang off it)
insert into public.customer_invoices (account_id, kind, status, invoice_number, financial_year, invoice_date, billing_customer_id,
    origin_state, destination_state, place_of_supply, gst_type, taxable_paise, igst_paise, total_tax_paise, grand_total_paise, issued_at)
select (select v from sec_ids where k='A'), 'individual', 'draft', v.num, v.fy, v.dt, cr.id, 'Tamil Nadu', 'Karnataka', 'Karnataka', 'igst',
       v.t, v.t * 18 / 100, v.t * 18 / 100, v.t * 118 / 100, v.iss
  from public.customer_relationships cr,
       (values (null::text, null::text, null::date, 310000, null::timestamptz),
               ('SEC/INV/26-27/00001', '2026-27', current_date, 100000, now())) as v(num, fy, dt, t, iss)
 where cr.customer_code = 'SEC-1';
insert into public.customer_invoice_lines (account_id, customer_invoice_id, house_record_id, line_no, charge_code, description, sac_code,
    quantity, unit, rate_paise, taxable_paise, is_disbursement, gst_rate_pct, igst_paise, line_total_paise)
select ci.account_id, ci.id, hr.id, 1, 'FREIGHT', 'Air freight', '996531', 1, 'SHIPMENT', ci.taxable_paise, ci.taxable_paise, false, 18,
       ci.taxable_paise * 18 / 100, ci.taxable_paise * 118 / 100
  from public.customer_invoices ci join public.house_records hr on hr.lr_number = case ci.taxable_paise when 310000 then 'SEC/MAA/26/840002' else 'SEC/MAA/26/840001' end
 where ci.account_id = (select v from sec_ids where k='A');
insert into public.invoice_lr_links (account_id, customer_invoice_id, house_record_id)
select ci.account_id, ci.id, hr.id
  from public.customer_invoices ci join public.house_records hr on hr.lr_number = case ci.taxable_paise when 310000 then 'SEC/MAA/26/840002' else 'SEC/MAA/26/840001' end
 where ci.account_id = (select v from sec_ids where k='A');
update public.customer_invoices set status = 'issued' where invoice_number = 'SEC/INV/26-27/00001';
insert into public.credit_notes (account_id, customer_invoice_id, billing_customer_id, status, scope, reason_code, reason,
    origin_state, destination_state, place_of_supply, gst_type, taxable_paise, disbursement_paise, igst_paise, total_tax_paise, grand_total_paise)
select ci.account_id, ci.id, ci.billing_customer_id, 'draft', 'partial', 'rate_error', 'Sec', ci.origin_state, ci.destination_state,
       ci.place_of_supply, ci.gst_type, 1000, 0, 180, 180, 1180 from public.customer_invoices ci where ci.invoice_number = 'SEC/INV/26-27/00001';
insert into public.credit_note_lines (account_id, credit_note_id, customer_invoice_line_id, house_record_id, line_no, charge_code, description, sac_code,
    quantity, unit, taxable_paise, is_disbursement, gst_rate_pct, igst_paise, line_total_paise)
select cn.account_id, cn.id, cil.id, cil.house_record_id, 1, cil.charge_code, cil.description, cil.sac_code, 1, 'SHIPMENT', 1000, false, 18, 180, 1180
  from public.credit_notes cn, public.customer_invoice_lines cil
 where cn.account_id = (select v from sec_ids where k='A') and cil.customer_invoice_id = cn.customer_invoice_id;
insert into public.invoice_receipts (account_id, customer_invoice_id, receipt_date, amount_paise, method, reference)
select ci.account_id, ci.id, current_date, 100, 'neft', 'UTR/SEC/1' from public.customer_invoices ci where ci.invoice_number = 'SEC/INV/26-27/00001';
insert into public.spend_authorisations (account_id, customer_id, po_number, authorised_amount, effective_date, expiry_date, status, alert_threshold_pct)
select (select v from sec_ids where k='A'), cr.id, 'SEC-PO-1', 1000.00, current_date - 30, current_date + 300, 'active', 80
  from public.customer_relationships cr where cr.customer_code = 'SEC-1';
insert into public.spend_drawdown_ledger (account_id, spend_authorisation_id, customer_invoice_id, direction, amount_paise, balance_after_paise)
select sa.account_id, sa.id, (select id from public.customer_invoices where invoice_number = 'SEC/INV/26-27/00001'), 'draw', 100, 99900
  from public.spend_authorisations sa where sa.po_number = 'SEC-PO-1';

insert into public.customer_rate_cards (account_id, customer_id, card_code, card_name, mode)
select (select v from sec_ids where k='A'), cr.id, 'SEC-RC-1', 'Sec card', 'air_a2a' from public.customer_relationships cr where cr.customer_code = 'SEC-1';
insert into public.customer_rate_lines (account_id, rate_card_id, charge_code, rate_basis, rate_paise)
select c.account_id, c.id, 'SEC-LINE-1', 'per_shipment', 1000 from public.customer_rate_cards c where c.card_code = 'SEC-RC-1';
insert into public.domestic_rate_weight_brackets (account_id, customer_rate_line_id, bracket_name, weight_from_kg, weight_to_kg, rate_paise)
select l.account_id, l.id, 'MIN', 0, 45, 9500 from public.customer_rate_lines l where l.charge_code = 'SEC-LINE-1';
insert into public.partner_vendors (account_id, vendor_code, vendor_name, category)
values ((select v from sec_ids where k='A'), 'SECAIR', 'Sec airline', 'airline');
insert into public.vendor_rates (account_id, vendor_id, cost_code, rate_basis, rate_paise)
select pv.account_id, pv.id, 'AIR_FREIGHT', 'per_kg', 5000 from public.partner_vendors pv where pv.vendor_code = 'SECAIR';
insert into public.charge_tax_attributes (account_id, charge_code, display_name, sac_code, gst_rate_pct)
values ((select v from sec_ids where k='A'), 'SECFRT', 'Sec freight', '996531', 18);
insert into public.customer_tax_identities (account_id, customer_id, legal_name, billing_address, state_of_supply, registration_type)
select cr.lsp_account_id, cr.id, 'Sec Customer Pvt Ltd', '1 Sec Road', 'Tamil Nadu', 'unregistered' from public.customer_relationships cr where cr.customer_code = 'SEC-1';
insert into public.customer_contacts (account_id, customer_id, kind, name, email, phone, is_default)
select cr.lsp_account_id, cr.id, 'ops', 'Sec Contact', 'sec.contact@test.local', '+919800000099', true from public.customer_relationships cr where cr.customer_code = 'SEC-1';
insert into public.notification_configs (account_id, customer_id, event_type, channel, contact_ids)
select cr.lsp_account_id, cr.id, 'LR_ASSIGNED', 'email', array[(select id from public.customer_contacts where name = 'Sec Contact')] from public.customer_relationships cr where cr.customer_code = 'SEC-1';

insert into public.lr_charge_lines (account_id, house_record_id, line_no, charge_code, description, rate_paise, amount_paise)
select hr.account_id, hr.id, 1, 'FREIGHT', 'Air freight', 100000, 100000 from public.house_records hr where hr.lr_number = 'SEC/MAA/26/840003';
insert into public.lr_cost_lines (account_id, house_record_id, line_no, cost_code, description, rate_paise, amount_paise)
select hr.account_id, hr.id, 1, 'AIR_FREIGHT', 'Airline', 60000, 60000 from public.house_records hr where hr.lr_number = 'SEC/MAA/26/840003';
insert into public.lr_packages (account_id, house_record_id, pieces, length_cm, breadth_cm, height_cm)
select hr.account_id, hr.id, 5, 10, 10, 10 from public.house_records hr where hr.lr_number = 'SEC/MAA/26/840003';
insert into public.lr_customer_refs (account_id, house_record_id, customer_invoice_number)
select hr.account_id, hr.id, 'SECREF-1' from public.house_records hr where hr.lr_number = 'SEC/MAA/26/840003';
insert into public.transport_legs (account_id, house_record_id, leg_kind, sequence)
select hr.account_id, hr.id, 'pickup', 1 from public.house_records hr where hr.lr_number = 'SEC/MAA/26/840003';
insert into public.bookings (account_id, customer_id, pieces)
select (select v from sec_ids where k='A'), cr.id, 7 from public.customer_relationships cr where cr.customer_code = 'SEC-1';
insert into public.booking_customer_refs (account_id, booking_id, customer_invoice_number, e_way_bill_number)
select b.account_id, b.id, 'SEC-BR-1', 'EWB-SEC-1' from public.bookings b where b.account_id = (select v from sec_ids where k='A') limit 1;
insert into public.master_shipments (account_id, flight_number) values ((select v from sec_ids where k='A'), 'SEC-101');
-- job_number_counters (dom139): the master above already drew its job number, so the LSP holds this year's counter. This row is a second,
-- older series of the same tenant, so the fixture does not lean on a trigger's side effect to be non-empty.
insert into public.job_number_counters (account_id, year_yy, last_seq) values ((select v from sec_ids where k='A'), '25', 7);
insert into public.pre_alerts (account_id, master_shipment_id, mawb_number, reference, rendered_subject, rendered_body)
select ms.account_id, ms.id, 'MAWB-SEC-1', 'PA/26/92001', 'probe', 'probe' from public.master_shipments ms where ms.flight_number = 'SEC-101';
select public.emit_domain_event((select v from sec_ids where k='A'), 'lr', (select id from public.house_records where lr_number = 'SEC/MAA/26/840003'), 'PICKUP_COMPLETED', '{}'::jsonb, 'web', null, null) as sec_event;
insert into public.notification_dispatches (account_id, outbox_id, event_id, event_type, entity_type, entity_id, channel, recipient, recipient_role, kind, dedupe_key, rendered_subject, rendered_body)
select e.account_id, e.id, e.id, 'PICKUP_COMPLETED', 'lr', e.entity_id, 'in_app', 'ops@example.test', 'customer', 'milestone', 'sec-nd-1', 'probe', 'probe'
  from public.domain_events e where e.account_id = (select v from sec_ids where k='A') order by e.id desc limit 1;
select public.next_invoice_seq((select v from sec_ids where k='A'), '2026-27') as sec_inv_seq;
select public.next_credit_note_seq((select v from sec_ids where k='A'), '2026-27') as sec_cn_seq;
select public.next_lr_number((select v from sec_ids where k='A'), 'SEC', 'SEC/{branch}/{yy}/{seq6}', '26') as sec_lr_no;
insert into public.photo_upload_staging (operation_id, account_id, house_record_id, total_bytes)
select gen_random_uuid(), hr.account_id, hr.id, 1000 from public.house_records hr where hr.lr_number = 'SEC/MAA/26/840003';
insert into public.lr_documents (account_id, house_record_id, kind, operation_id, byte_size, bytes)
select hr.account_id, hr.id, 'pod_photo', gen_random_uuid(), 4, decode('ffd8ffd9', 'hex') from public.house_records hr where hr.lr_number = 'SEC/MAA/26/840003';
select public.rpt_refresh_reporting_projection((select v from sec_ids where k='A')) as sec_projection;

insert into public.drivers (account_id, full_name, phone, licence_number) values ((select v from sec_ids where k='A'), 'Sec Driver', '+919800000011', 'SEC-LIC-1');
insert into public.vehicles (account_id, vehicle_number, vehicle_type) values ((select v from sec_ids where k='A'), 'TN 00 SEC 0001', 'LCV');
insert into public.devices (account_id, device_id, user_id, platform, app_version)
values ((select v from sec_ids where k='A'), 'sec-device-1', tests.get_supabase_uid('sec_ops'), 'android', '1.0.0');
insert into public.field_personas (account_id, user_id, persona, display_name)
values ((select v from sec_ids where k='A'), tests.get_supabase_uid('sec_ops'), 'operations', 'Sec Ops');
insert into public.tenant_config (account_id, key, value) values ((select v from sec_ids where k='A'), 'ops.exceptions.weight_variance_pct', '5'::jsonb);
insert into public.processed_operations (operation_id, account_id, command_type, result)
values (gen_random_uuid(), (select v from sec_ids where k='A'), 'SecProbe', '{}'::jsonb);
insert into public.trz_membership_audit (account_id, actor_user_id, action, to_role, note)
values ((select v from sec_ids where k='A'), tests.get_supabase_uid('sec_owner'), 'invited', 'lsp_driver', 'sec fixture');
-- trz_portal_grants (dom182, TRZ-319): the portal customer of A holds a grant on A through SEC-C. Written as the table owner;
-- the trigger fills the host and guest from the relationship.
insert into public.trz_portal_grants (kind, customer_relationship_id, account_id, guest_account_id, user_id)
select 'customer', cr.id, cr.lsp_account_id, cr.customer_account_id, tests.get_supabase_uid('sec_custowner')
  from public.customer_relationships cr where cr.customer_code = 'SEC-C';
-- dom183 · TRZ-213 · the CargoWise One mapping: one charge-code row and one ledger row
insert into public.cw1_charge_mappings (account_id, side, trizel_code, cw1_charge_code, cw1_ledger, cw1_tax_code_cgst_sgst, cw1_tax_code_igst)
values ((select v from sec_ids where k='A'), 'sell', 'SECFRT', 'SEC-FRT', '4100', 'GST18-L', 'IGST18-L');
insert into public.cw1_ledger_mappings (account_id, item, cw1_ledger)
values ((select v from sec_ids where k='A'), 'receivable', '1200');

-- a second LSP with a master shipment and a driver, for the person who is staff at A and a customer of B
insert into public.master_shipments (account_id, flight_number) values ((select v from sec_ids where k='B'), 'SEC-B-101');
insert into public.drivers (account_id, full_name, phone) values ((select v from sec_ids where k='B'), 'Sec Driver B', '+919800000012');

-- ── the 66 domestic tables (dom182 added trz_portal_grants, dom183 the two CW1 mapping tables), and what each is. Only the NAMES are typed; the kind is read from the catalogue. ──
create temp table sec_tables (name text primary key, kind text);
insert into sec_tables (name)
select unnest(array['booking_customer_refs','bookings','charge_tax_attributes','credit_note_lines','credit_note_number_counters','credit_notes','customer_contacts','customer_invoice_lines','customer_invoices','customer_rate_cards','customer_rate_lines','customer_tax_identities','cw1_charge_mappings','cw1_ledger_mappings','devices','domain_events','domestic_rate_weight_brackets','drivers','field_personas','house_records','invoice_lr_links','invoice_number_counters','invoice_receipts','job_number_counters','lr_charge_lines','lr_cost_lines','lr_customer_refs','lr_documents','lr_number_sequences','lr_packages','master_shipments','notification_configs','notification_dispatches','outbox','partner_vendors','photo_upload_staging','portal_booking_requests','portal_credit_notes','portal_documents','portal_invoices','portal_shipment_steps','portal_shipments','portal_spend_authorisations','pre_alerts','processed_operations','provision_entries','rpt_cost_facts','rpt_invoice_facts','rpt_invoice_lr_facts','rpt_po_facts','rpt_projection_state','rpt_report_catalogue','rpt_shipment_facts','spend_authorisations','spend_drawdown_ledger','tenant_config','transport_legs','trz_customer_field_rules','trz_domestic_roles','trz_mawb_write_ticket','trz_membership_audit','trz_notifiable_events','trz_portal_grants','trz_write_paths','vehicles','vendor_rates']);
update sec_tables t set kind = case
    when t.name like 'portal\_%' then 'portal'
    when exists (select 1 from pg_attribute a where a.attrelid = to_regclass('public.' || t.name) and a.attname = 'account_id' and not a.attisdropped) then 'tenant'
    when not (select c.relrowsecurity from pg_class c where c.oid = to_regclass('public.' || t.name)) then 'ticket'
    else 'reference' end
 where to_regclass('public.' || t.name) is not null;

-- one verbatim specimen per tenant table, held in a setting any role can read, so a seat that can no longer SEE
-- the row can still try to forge it. The DRAFT invoice (not the sealed one) is the specimen for the invoice chain.
create temp table sec_spec (tbl text primary key, n_rows int not null, has_specimen boolean not null);
do $$
declare r record; v_json text; v_filter text; v_n int;
begin
  for r in select name from sec_tables where kind = 'tenant' loop
    v_filter := case r.name
      when 'customer_invoices' then ' and t.invoice_number is null'
      when 'customer_invoice_lines' then ' and exists (select 1 from public.customer_invoices i where i.id = t.customer_invoice_id and i.invoice_number is null)'
      when 'invoice_lr_links' then ' and exists (select 1 from public.customer_invoices i where i.id = t.customer_invoice_id and i.invoice_number is null)'
      else '' end;
    execute format('select to_jsonb(t)::text from public.%I t where t.account_id = %L%s limit 1', r.name, (select v from sec_ids where k = 'A'), v_filter) into v_json;
    execute format('select count(*) from public.%I where account_id = %L', r.name, (select v from sec_ids where k = 'A')) into v_n;
    perform set_config('trz_sec.s_' || r.name, coalesce(v_json, ''), true);
    insert into sec_spec values (r.name, v_n, v_json is not null);
  end loop;
end $$;

-- ── the pairs the suite asserts: a tenant table and a command somebody can perform at all (a permissive policy exists) ──
create temp table sec_pairs (tbl text, cmd text, primary key (tbl, cmd));
insert into sec_pairs
select t.name, c.cmd
  from sec_tables t cross join (values ('select', 'r'), ('insert', 'a'), ('update', 'w'), ('delete', 'd')) as c(cmd, letter)
 where t.kind = 'tenant'
   and exists (select 1 from pg_policy p where p.polrelid = to_regclass('public.' || t.name) and p.polpermissive and p.polcmd in (c.letter::"char", '*'));

insert into sec_pairs select tbl, 'updateall' from sec_pairs where cmd = 'update';
insert into sec_pairs select tbl, 'deleteall' from sec_pairs where cmd = 'delete';

-- ── lift the two refusals that are not the containment's (see the header). Transaction-local. ──
create temp table sec_lifted (what text);
do $$
declare r record;
begin
  for r in select tbl, cmd from sec_pairs where cmd in ('select', 'insert', 'update', 'delete') and not has_table_privilege('authenticated', ('public.' || tbl)::regclass, cmd) loop
    execute format('grant %s on public.%I to authenticated', r.cmd, r.tbl);
    insert into sec_lifted values ('grant ' || r.cmd || ' on ' || r.tbl);
  end loop;
end $$;
drop policy if exists customer_tax_identities_no_hard_delete on public.customer_tax_identities;
insert into sec_lifted values ('drop policy customer_tax_identities_no_hard_delete');

-- ── the probes. Everything below runs as postgres and becomes a seat for one statement at a time. ──
create schema trz_sec;

-- Columns a BEFORE INSERT trigger issues itself and refuses to take from a signed-in seat, so the insert probe must not copy them from the
-- specimen. Today only master_shipments.job_number (dom139: "A master shipment's job number is issued by the system; it cannot be supplied",
-- 42501 for authenticated). Leaving the column out lets the trigger run as the seat, which is the real path. Everything else is still copied.
create temp table sec_trigger_issued (tbl text, col text, primary key (tbl, col));
insert into sec_trigger_issued values ('master_shipments', 'job_number');

/** One statement as one seat, undone: 'rows:N' · 'refused' (42501) · 'error:<SQLSTATE>'. A select is counted; any other statement is rolled back. */
create or replace function trz_sec.try(p_seat text, p_sql text)
returns text language plpgsql as $$
declare v_n bigint; v_out text;
begin
  perform makerkit.authenticate_as(p_seat);
  begin
    if p_sql ~* '^\s*select' then
      execute 'select count(*) from (' || p_sql || ') q' into v_n;
      v_out := 'rows:' || v_n;
    else
      execute p_sql;
      get diagnostics v_n = row_count;
      raise exception using errcode = 'SEC00', message = 'rows:' || v_n;
    end if;
  exception when others then
    v_out := case when sqlstate = 'SEC00' then sqlerrm when sqlstate = '42501' then 'refused' else 'error:' || sqlstate end;
  end;
  execute 'set local role postgres';
  return v_out;
end $$;

/** One command on every tenant table, for one tenant, as one seat. */
create or replace function trz_sec.probe(p_seat text, p_cmd text, p_account uuid)
returns table (tbl text, outcome text)
language plpgsql as $$
declare v_t text; v_sql text; v_cols text;
begin
  for v_t in select name from sec_tables where kind = 'tenant' order by name loop
    v_cols := (select string_agg(quote_ident(a.attname), ', ' order by a.attnum) from pg_attribute a
                where a.attrelid = ('public.' || v_t)::regclass and a.attnum > 0 and not a.attisdropped
                  and a.attgenerated = '' and a.attidentity <> 'a'
                  and not exists (select 1 from sec_trigger_issued i where i.tbl = v_t and i.col = a.attname));
    v_sql := case p_cmd
      when 'select' then format('select 1 from public.%I where account_id = %L', v_t, p_account)
      when 'insert' then format('insert into public.%I (%s) select %s from jsonb_populate_record(null::public.%I, current_setting(%L)::jsonb) on conflict do nothing',
                                v_t, v_cols, v_cols, v_t, 'trz_sec.s_' || v_t)
      when 'update' then format('update public.%I set account_id = account_id where account_id = %L', v_t, p_account)
      when 'delete' then format('delete from public.%I where account_id = %L', v_t, p_account)
      -- the WHERE-less forms. A statement with a WHERE on account_id needs the SELECT policy to see its rows first, so a missing UPDATE or
      -- DELETE containment policy hides behind the SELECT one; with no WHERE the only thing between the seat and the rows is the policy itself.
      -- (the assignment is a CONSTANT: `set account_id = account_id` reads the column, which makes PostgreSQL apply the SELECT policy to the row as well)
      when 'updateall' then format('update public.%I set account_id = %L', v_t, p_account)
      when 'deleteall' then format('delete from public.%I', v_t) end;
    tbl := v_t; outcome := trz_sec.try(p_seat, v_sql); return next;
  end loop;
end $$;

/** Did the policies let the statement through? A select, update or delete is refused by seeing no row or by 42501; an insert only by 42501 or by the parent-visibility guards of the credit note and the receipt (FN007, FN010) which an admitted seat never meets. Anything else, an FK or the seal on an issued invoice included, was admitted by the policy and stopped later. */
create or replace function trz_sec.admitted(p_cmd text, p_outcome text)
returns boolean language sql immutable as $$
  select case when p_cmd = 'insert' then p_outcome not in ('refused', 'error:FN007', 'error:FN010')
              else p_outcome not in ('rows:0', 'refused') end;
$$;

-- ── run the whole matrix: four staff seats and nine outside seats, four commands, every tenant table ──
create temp table sec_res (seat text, cmd text, tbl text, outcome text);
do $$
declare s text; c text;
begin
  foreach s in array array['sec_owner', 'sec_ops', 'sec_fin', 'sec_dual'] || (select array_agg(seat order by seat) from sec_outside) loop
    foreach c in array array['select', 'insert', 'update', 'delete', 'updateall', 'deleteall'] loop
      insert into sec_res select s, c, p.tbl, p.outcome from trz_sec.probe(s, c, (select v from sec_ids where k = 'A')) p;
    end loop;
  end loop;
  execute 'set local role postgres';
end $$;

-- a leak or a control failure, listed by table, restricted to the pairs that exist
create or replace function trz_sec.admitted_tables(p_seat text, p_cmd text)
returns text language sql stable as $$
  select coalesce(string_agg(r.tbl, ', ' order by r.tbl), '')
    from sec_res r join sec_pairs p on p.tbl = r.tbl and p.cmd = r.cmd
   where r.seat = p_seat and r.cmd = p_cmd and trz_sec.admitted(r.cmd, r.outcome);
$$;
create or replace function trz_sec.refused_tables(p_seat text, p_cmd text)
returns text language sql stable as $$
  select coalesce(string_agg(r.tbl, ', ' order by r.tbl), '')
    from sec_res r join sec_pairs p on p.tbl = r.tbl and p.cmd = r.cmd
   where r.seat = p_seat and r.cmd = p_cmd and not trz_sec.admitted(r.cmd, r.outcome);
$$;
create or replace function trz_sec.n(p_list text) returns int language sql immutable as $$
  select case when p_list = '' then 0 else cardinality(string_to_array(p_list, ', ')) end;
$$;

/**
 * The two inserts the plain probe cannot judge. credit_notes and invoice_receipts each carry a BEFORE INSERT guard that reads the invoice the
 * row points at (FN007, FN010) AS THE CALLER. Once customer_invoices is contained, an outside seat cannot see that invoice, the guard raises
 * first, and the row is "refused" before its own policy is ever consulted: a missing credit_notes_outside_party_insert would go unseen. So,
 * inside a block that is always undone, the containment of the PARENT is lifted and the same insert is run again; the guard then passes and
 * the only thing left to refuse is the table's own policy. With p_also_drop_own the table's own insert policy is removed as well, which is
 * the probe's proof that it can see: the very same statement must then be ADMITTED.
 */
create or replace function trz_sec.lifted_insert(p_seat text, p_also_drop_own boolean default false)
returns text language plpgsql as $$
declare v_out text := ''; v_t text; v_cols text;
begin
  begin
    drop policy customer_invoices_outside_party_select on public.customer_invoices;
    foreach v_t in array array['credit_notes', 'invoice_receipts'] loop
      if p_also_drop_own then execute format('drop policy %I on public.%I', v_t || '_outside_party_insert', v_t); end if;
      v_cols := (select string_agg(quote_ident(a.attname), ', ' order by a.attnum) from pg_attribute a
                  where a.attrelid = ('public.' || v_t)::regclass and a.attnum > 0 and not a.attisdropped
                    and a.attgenerated = '' and a.attidentity <> 'a');
      v_out := v_out || case when v_out = '' then '' else ' ' end || v_t || '='
        || trz_sec.try(p_seat, format('insert into public.%I (%s) select %s from jsonb_populate_record(null::public.%I, current_setting(%L)::jsonb) on conflict do nothing',
                                      v_t, v_cols, v_cols, v_t, 'trz_sec.s_' || v_t));
    end loop;
    raise exception using errcode = 'SEC01', message = v_out;
  exception when others then
    return case when sqlstate = 'SEC01' then sqlerrm else 'error:' || sqlstate end;
  end;
end $$;

/**
 * The insert on master_shipments the plain probe cannot attribute. dom139's BEFORE INSERT trigger issues the job number by calling
 * next_job_number AS THE SEAT, which writes public.job_number_counters. That table is contained too, so an outside seat is refused on the
 * counter before master_shipments' own policy is ever consulted: a missing master_shipments_outside_party_insert would go unseen, the same
 * shape as the credit note and the receipt above. So, inside a block that is always undone, every restrictive policy on the counter is lifted
 * and so is every restrictive insert policy on master_shipments except the containment; the number is then issued, and the only thing left to
 * refuse is the table's own containment. With p_also_drop_own that policy is removed as well, which is the probe's proof that it can see: the
 * same statement must then be ADMITTED. The job number is not supplied (sec_trigger_issued), exactly as in the plain probe.
 */
create or replace function trz_sec.lifted_master_insert(p_seat text, p_also_drop_own boolean default false)
returns text language plpgsql as $$
declare r record; v_cols text;
begin
  begin
    for r in select c.relname as tbl, p.polname from pg_policy p join pg_class c on c.oid = p.polrelid
              where c.relnamespace = 'public'::regnamespace and not p.polpermissive
                and ((c.relname = 'job_number_counters')
                  or (c.relname = 'master_shipments' and p.polcmd in ('a', '*') and p.polname <> 'master_shipments_outside_party_insert')) loop
      execute format('drop policy %I on public.%I', r.polname, r.tbl);
    end loop;
    if p_also_drop_own then drop policy master_shipments_outside_party_insert on public.master_shipments; end if;
    v_cols := (select string_agg(quote_ident(a.attname), ', ' order by a.attnum) from pg_attribute a
                where a.attrelid = 'public.master_shipments'::regclass and a.attnum > 0 and not a.attisdropped
                  and a.attgenerated = '' and a.attidentity <> 'a'
                  and not exists (select 1 from sec_trigger_issued i where i.tbl = 'master_shipments' and i.col = a.attname));
    raise exception using errcode = 'SEC01',
      message = trz_sec.try(p_seat, format('insert into public.master_shipments (%s) select %s from jsonb_populate_record(null::public.master_shipments, current_setting(%L)::jsonb) on conflict do nothing',
                                           v_cols, v_cols, 'trz_sec.s_master_shipments'));
  exception when others then
    return case when sqlstate = 'SEC01' then sqlerrm else 'error:' || sqlstate end;
  end;
end $$;

-- ════════════════════════════════════════════════════════════════════════════════════════════
-- HLP · the helper
-- ════════════════════════════════════════════════════════════════════════════════════════════
select is(
  (select format('%s|%s|search_path=%s',
                 case when prosecdef then 'security definer' else 'security invoker' end,
                 case provolatile when 's' then 'stable' when 'i' then 'immutable' else 'volatile' end,
                 (select regexp_replace(c, '^search_path=', '') from unnest(proconfig) c where c like 'search_path=%'))
     from pg_proc where oid = to_regprocedure('public.trz_outside_party_accounts()')),
  'security definer|stable|search_path=""',
  'HLP-01: trz_outside_party_accounts (the list the policies ask once per statement) is stable, security definer and pins search_path to the empty string');
select is(
  (select format('%s|%s|search_path=%s',
                 case when prosecdef then 'security definer' else 'security invoker' end,
                 case provolatile when 's' then 'stable' when 'i' then 'immutable' else 'volatile' end,
                 (select regexp_replace(c, '^search_path=', '') from unnest(proconfig) c where c like 'search_path=%'))
     from pg_proc where oid = to_regprocedure('public.trz_is_outside_party(uuid)')),
  'security invoker|stable|search_path=""',
  'HLP-01b: trz_is_outside_party, the scalar form, holds no privilege of its own: it is security invoker and only asks the definer function');

select is(
  (select string_agg(case when to_regprocedure(f) is null then f || '=missing'
          else format('%s: authenticated=%s service_role=%s anon=%s public=%s', f,
                 has_function_privilege('authenticated', f, 'execute'),
                 has_function_privilege('service_role', f, 'execute'),
                 has_function_privilege('anon', f, 'execute'),
                 coalesce((select bool_or(a.grantee = 0) from pg_proc p, aclexplode(p.proacl) a where p.oid = to_regprocedure(f)), false)) end, ' | ' order by f)
     from (values ('public.trz_is_outside_party(uuid)'), ('public.trz_outside_party_accounts()')) as v(f)),
  'public.trz_is_outside_party(uuid): authenticated=t service_role=t anon=f public=f | public.trz_outside_party_accounts(): authenticated=t service_role=t anon=f public=f',
  'HLP-02: EXECUTE on both goes to authenticated and service_role and to nobody else, PUBLIC included');

select is(
  (select string_agg(distinct trz_sec.try(o.seat, format('select 1 where public.trz_is_outside_party(%L)', (select v from sec_ids where k = 'A'))), ',') || ' x' || count(*) from sec_outside o),
  'rows:1 x9',
  'HLP-03: on the LSP account the helper is true for every one of the nine outside roles (customer, vendor, partner, subcontractor and the five shipper_* roles)');
select is(
  (select string_agg(s.seat || '=' || trz_sec.try(s.seat, format('select 1 where public.trz_is_outside_party(%L)', (select v from sec_ids where k = 'A'))), ' ' order by s.seat)
     from (values ('sec_owner'), ('sec_ops'), ('sec_fin'), ('sec_dual')) as s(seat)),
  'sec_dual=rows:0 sec_fin=rows:0 sec_ops=rows:0 sec_owner=rows:0',
  'HLP-03b: and false for the owner, operations, finance and the dual-seat operator');

select is(
  trz_sec.try('sec_dual', format('select 1 where public.trz_is_outside_party(%L)', (select v from sec_ids where k = 'B')))
  || ' ' || trz_sec.try('sec_customer', format('select 1 where public.trz_is_outside_party(%L)', tests.get_supabase_uid('sec_customer')))
  || ' ' || trz_sec.try('sec_customer', format('select 1 where public.trz_is_outside_party(%L)', (select v from sec_ids where k = 'B'))),
  'rows:1 rows:0 rows:0',
  'HLP-04: it is asked PER ACCOUNT (the operator of A is an outside party at B), is false for the caller''s own personal account, and false where the caller holds no seat at all');

-- ════════════════════════════════════════════════════════════════════════════════════════════
-- REG · what is contained and what is not, from the catalogue
-- ════════════════════════════════════════════════════════════════════════════════════════════
select is(
  (select string_agg(kind || '=' || n, ' ' order by kind)
     from (select kind, count(*) n from sec_tables group by kind) k),
  'portal=7 reference=5 tenant=53 ticket=1',
  'REG-01: the 66 domestic tables are 53 tenant tables, 7 portal projection tables, 5 global reference tables and the one write ticket (66 = the count in REVERSE.sql''s header)');

select is(
  (select string_agg(name, ', ' order by name) from sec_tables where kind in ('reference', 'ticket')),
  'rpt_report_catalogue, trz_customer_field_rules, trz_domestic_roles, trz_mawb_write_ticket, trz_notifiable_events, trz_write_paths',
  'REG-02: the tables with no tenant column are exactly the five reference tables and trz_mawb_write_ticket (no RLS, no grant, by design)');

select is(
  (select coalesce(string_agg(t.tbl || '.' || t.cmd || ' ' || why, '; ' order by t.tbl, t.cmd), '')
     from (
       -- every pair that has a permissive policy must have exactly one correctly shaped restrictive containment policy ...
       select p.tbl, p.cmd, 'missing or malformed' as why
         from sec_pairs p
        where p.cmd in ('select', 'insert', 'update', 'delete') and not exists (
          select 1 from pg_policy x
           where x.polrelid = to_regclass('public.' || p.tbl)
             and x.polname = p.tbl || '_outside_party_' || p.cmd
             and not x.polpermissive
             and x.polcmd = (case p.cmd when 'select' then 'r' when 'insert' then 'a' when 'update' then 'w' else 'd' end)::"char"
             and (select array_agg(r.rolname::text) from pg_roles r where r.oid = any (x.polroles)) = array['authenticated']
             and regexp_replace(coalesce(pg_get_expr(case when p.cmd = 'insert' then x.polwithcheck else x.polqual end, x.polrelid), ''), 'public\.', '', 'g')
                   = '(NOT (account_id = ANY (( SELECT trz_outside_party_accounts() AS trz_outside_party_accounts)::uuid[])))'
             and (p.cmd <> 'update' or regexp_replace(coalesce(pg_get_expr(x.polwithcheck, x.polrelid), ''), 'public\.', '', 'g') = '(NOT (account_id = ANY (( SELECT trz_outside_party_accounts() AS trz_outside_party_accounts)::uuid[])))'))
       union all
       -- ... and a containment policy for a command nobody can perform would break the append-only convention
       select c.relname, 'x', 'containment policy ' || x.polname || ' for a command with no permissive policy'
         from pg_policy x join pg_class c on c.oid = x.polrelid
        where c.relnamespace = 'public'::regnamespace and x.polname like '%\_outside\_party\_%'
          and not exists (select 1 from sec_pairs p where p.cmd in ('select', 'insert', 'update', 'delete') and p.tbl = c.relname and x.polname = p.tbl || '_outside_party_' || p.cmd)
     ) t),
  '',
  'REG-03: every command somebody can perform on a tenant table carries one restrictive, authenticated-only `not (account_id = any (outside-party accounts))` policy, and no command nobody can perform carries one');

select is(
  (select coalesce(string_agg(distinct c.relname, ', ' order by c.relname), '')
     from pg_policy x join pg_class c on c.oid = x.polrelid
    where c.relnamespace = 'public'::regnamespace and x.polname like '%\_outside\_party\_%'
      and c.relname in (select name from sec_tables where kind <> 'tenant')),
  '',
  'REG-04: none of the 7 portal tables, the 5 reference tables or the write ticket carries a containment policy (the portal is the customer''s own surface, the rest hold no tenant row)');

select is(
  (select coalesce(string_agg(distinct c.relname, ', ' order by c.relname), '')
     from pg_policy x join pg_class c on c.oid = x.polrelid
    where c.relnamespace = 'public'::regnamespace
      and (coalesce(pg_get_expr(x.polqual, x.polrelid), '') || coalesce(pg_get_expr(x.polwithcheck, x.polrelid), '')) ~ 'trz_(may_see|has_any)'
      -- customer_relationships is the PLATFORM's table; dom085 added the customer write gates to it, and it is outside this list on purpose
      and c.relname not in (select name from sec_tables union select 'customer_relationships')),
  '',
  'REG-05: no table outside the 66 (and the platform''s customer_relationships, which dom085 gated) uses the domestic gate helpers, so a domestic table that this list forgot cannot hide behind a gate it already carries');

select is(
  (select string_agg(name, ', ' order by name) from public.roles where public.trz_outside_party_role(name)),
  'customer, partner, shipper_account_manager, shipper_auditor, shipper_finance_controller, shipper_operations_coordinator, shipper_procurement_manager, subcontractor, vendor',
  'REG-06: the outside roles are the nine public.trz_outside_party_role names, and this file contains exactly those: changing that definition is a decision that changes this census');

-- ════════════════════════════════════════════════════════════════════════════════════════════
-- FIX · the fixture is real: every pair is probed against a row that exists
-- ════════════════════════════════════════════════════════════════════════════════════════════
select is(
  (select coalesce(string_agg(tbl, ', ' order by tbl), '') from sec_spec where n_rows = 0 or not has_specimen),
  '',
  'FIX-01: every one of the 53 tenant tables holds a row for the LSP and has a specimen, so no refusal below is a statement about an empty table');

-- ════════════════════════════════════════════════════════════════════════════════════════════
-- CTL · the NEGATIVE CONTROL, one per command: the owner of the account gets through on every pair
-- ════════════════════════════════════════════════════════════════════════════════════════════
select is(trz_sec.refused_tables('sec_owner', 'select'), '', 'CTL-SELECT: the owner of the LSP account reads at least one row of every tenant table (otherwise a zero below proves nothing)');
select is(trz_sec.refused_tables('sec_owner', 'insert'), '', 'CTL-INSERT: the owner of the LSP account is admitted to insert on every tenant table');
select is(trz_sec.refused_tables('sec_owner', 'update'), '', 'CTL-UPDATE: the owner of the LSP account reaches a row on every tenant table to update');
select is(trz_sec.refused_tables('sec_owner', 'delete'), '', 'CTL-DELETE: the owner of the LSP account reaches a row on every tenant table to delete');
select is(trz_sec.refused_tables('sec_owner', 'updateall'), '', 'CTL-UPDATEALL: and an UPDATE with no WHERE reaches rows on every tenant table (the form that meets the UPDATE policy without the SELECT policy in front of it)');
select is(trz_sec.refused_tables('sec_owner', 'deleteall'), '', 'CTL-DELETEALL: and so does a DELETE with no WHERE');

-- ════════════════════════════════════════════════════════════════════════════════════════════
-- OUT · the claim: no outside seat gets through on any tenant table, any command
-- ════════════════════════════════════════════════════════════════════════════════════════════
select is(trz_sec.admitted_tables(o.seat, c.cmd), '',
          format('OUT-%s-%s: the %s seat on the LSP account sees no row of, and is admitted to no %s on, any tenant table', upper(c.cmd), upper(o.role), o.role,
                 case c.cmd when 'updateall' then 'UPDATE with no WHERE' when 'deleteall' then 'DELETE with no WHERE' else c.cmd end))
  from sec_outside o
 cross join (values ('select'), ('insert'), ('update'), ('delete'), ('updateall'), ('deleteall')) as c(cmd)
 order by c.cmd, o.role;

-- how many tables each outside seat reaches, for the record (a failing run shows the base's numbers here)
select diag(format('OUTSIDE-SEAT REACH (tables reached, of %s select pairs, %s insert, %s update, %s delete): %s',
                   (select count(*) from sec_pairs where cmd = 'select'), (select count(*) from sec_pairs where cmd = 'insert'),
                   (select count(*) from sec_pairs where cmd = 'update'), (select count(*) from sec_pairs where cmd = 'delete'),
                   (select string_agg(o.role || ' select=' || trz_sec.n(trz_sec.admitted_tables(o.seat, 'select'))
                                      || ' insert=' || trz_sec.n(trz_sec.admitted_tables(o.seat, 'insert'))
                                      || ' update=' || trz_sec.n(trz_sec.admitted_tables(o.seat, 'update'))
                                      || ' delete=' || trz_sec.n(trz_sec.admitted_tables(o.seat, 'delete'))
                                      || ' update-no-where=' || trz_sec.n(trz_sec.admitted_tables(o.seat, 'updateall'))
                                      || ' delete-no-where=' || trz_sec.n(trz_sec.admitted_tables(o.seat, 'deleteall'))
                                      || ' any-command=' || (select count(distinct r.tbl) from sec_res r join sec_pairs p on p.tbl = r.tbl and p.cmd = r.cmd
                                                              where r.seat = o.seat and trz_sec.admitted(r.cmd, r.outcome)), ' | ' order by o.role)
                      from sec_outside o)));

-- ════════════════════════════════════════════════════════════════════════════════════════════
-- LFT · the two inserts whose guard fires before the policy (credit_notes, invoice_receipts)
-- ════════════════════════════════════════════════════════════════════════════════════════════
select is(
  (select coalesce(string_agg(o.seat, ', ' order by o.seat), '') from sec_outside o
    where trz_sec.lifted_insert(o.seat) ~ '=rows:' or trz_sec.lifted_insert(o.seat) ~ '=error:(?!FN007|FN010)'),
  '',
  'LFT-01: with the parent invoice made visible so that the guard passes, none of the nine outside seats is admitted to insert a credit note or a receipt: the table''s own containment policy refuses');
select is(
  trz_sec.lifted_insert('sec_customer', true),
  'credit_notes=rows:0 invoice_receipts=rows:0',
  'LFT-02: the probe can see: with the table''s own insert policy also removed, the same customer seat is ADMITTED (rows:0 is ON CONFLICT DO NOTHING on the copied row), so LFT-01''s refusal is the policy''s and not a guard''s');
select is(
  trz_sec.lifted_insert('sec_owner'),
  'credit_notes=rows:0 invoice_receipts=rows:0',
  'LFT-03: and the owner, the control, is admitted under the same lift');
select is(
  (select coalesce(string_agg(o.seat, ', ' order by o.seat), '') from sec_outside o where trz_sec.lifted_master_insert(o.seat) <> 'refused'),
  '',
  'LFT-04: with the job number counter''s policies lifted so that the number can be issued, none of the nine outside seats is admitted to insert a master shipment: master_shipments'' own containment refuses, not the counter''s');
select is(
  trz_sec.lifted_master_insert('sec_customer', true) || ' ' || trz_sec.lifted_master_insert('sec_owner'),
  'rows:0 rows:0',
  'LFT-05: the probe can see: with master_shipments'' own insert containment also removed the same customer seat is ADMITTED (rows:0 is ON CONFLICT DO NOTHING on the copied row, after the trigger has issued its number), and the owner, the control, is admitted under the same lift');

-- ════════════════════════════════════════════════════════════════════════════════════════════
-- FNC · the definer functions that gate on a permission an outside role holds (dom152)
-- ════════════════════════════════════════════════════════════════════════════════════════════
-- shipper_account_manager holds members.manage and roles.manage. Every membership definer goes through trz_require_membership_admin, which
-- refuses an outside role first; trz_persona_role_drift used trz_require_any and so handed that seat the persona census that dom150 hides at the table.
select is(
  (select coalesce(string_agg(o.seat || ' ' || f.fn, ', ' order by o.seat, f.fn), '')
     from sec_outside o
    cross join (values ('trz_persona_role_drift'), ('trz_account_members'), ('trz_account_invitations'), ('trz_assignable_roles')) as f(fn)
    where trz_sec.try(o.seat, format('select * from public.%I(%L::uuid)', f.fn, (select v from sec_ids where k = 'A'))) <> 'refused'),
  '',
  'FNC-01: none of the nine outside roles can read the persona-role census, the member directory, the invitations or the assignable roles of the LSP account (members.manage is not enough for an outside seat)');
select is(
  (select string_agg(f.fn || '=' || trz_sec.try('sec_owner', format('select * from public.%I(%L::uuid)', f.fn, (select v from sec_ids where k = 'A'))), ' ' order by f.fn)
     from (values ('trz_persona_role_drift'), ('trz_account_members'), ('trz_account_invitations'), ('trz_assignable_roles')) as f(fn)),
  'trz_account_invitations=rows:0 trz_account_members=rows:13 trz_assignable_roles=rows:25 trz_persona_role_drift=rows:0',
  'FNC-02: and the LSP''s owner is admitted to all four (the control)');

-- ════════════════════════════════════════════════════════════════════════════════════════════
-- STF · staff behave exactly as they did
-- ════════════════════════════════════════════════════════════════════════════════════════════
select is(trz_sec.refused_tables('sec_ops', 'select'), 'trz_membership_audit, trz_portal_grants',
  'STF-01: the operations seat reads every tenant table except the membership audit and the portal grants (both need members.manage; dom182 added the second), the same answer as before dom150');
select is(trz_sec.refused_tables('sec_fin', 'select'), 'trz_membership_audit, trz_portal_grants',
  'STF-02: the finance seat reads every tenant table except the membership audit and the portal grants (both need members.manage), the same answer as before dom150');
select is(trz_sec.refused_tables('sec_dual', 'select'), trz_sec.refused_tables('sec_ops', 'select'),
  'STF-03: the person who is an operator at A and a customer at B reads A exactly as an operator does');
select is(
  (select count(*)::int from sec_res r join sec_pairs p on p.tbl = r.tbl and p.cmd = r.cmd
    where r.seat = 'sec_ops' and r.cmd in ('insert', 'update', 'delete') and trz_sec.admitted(r.cmd, r.outcome)),
  (select count(*)::int from sec_res r join sec_pairs p on p.tbl = r.tbl and p.cmd = r.cmd
    where r.seat = 'sec_dual' and r.cmd in ('insert', 'update', 'delete') and trz_sec.admitted(r.cmd, r.outcome)),
  'STF-04: and writes on A exactly as an operator does (the same number of admitted insert, update and delete pairs)');

-- ════════════════════════════════════════════════════════════════════════════════════════════
-- DUAL · the same person, two accounts
-- ════════════════════════════════════════════════════════════════════════════════════════════
select is(
  trz_sec.try('sec_ownerb', format('select 1 from public.master_shipments where account_id = %L', (select v from sec_ids where k = 'B')))
  || ' ' || trz_sec.try('sec_dual', format('select 1 from public.master_shipments where account_id = %L', (select v from sec_ids where k = 'B')))
  || ' ' || trz_sec.try('sec_dual', format('select 1 from public.drivers where account_id = %L', (select v from sec_ids where k = 'B')))
  || ' ' || trz_sec.try('sec_dual', format('update public.drivers set full_name = full_name where account_id = %L', (select v from sec_ids where k = 'B')))
  || ' ' || trz_sec.try('sec_dual', format('delete from public.master_shipments where account_id = %L', (select v from sec_ids where k = 'B'))),
  'rows:1 rows:0 rows:0 rows:0 rows:0',
  'DUAL-01: the operator of A, as a customer of B, sees nothing of B''s master shipments or drivers and changes none (B''s owner sees them: the control)');
select is(
  trz_sec.try('sec_dual', format('insert into public.invoice_number_counters (account_id, financial_year) values (%L, ''2026-27'')', (select v from sec_ids where k = 'B')))
  || ' ' || trz_sec.try('sec_ownerb', format('insert into public.invoice_number_counters (account_id, financial_year) values (%L, ''2026-27'')', (select v from sec_ids where k = 'B')))
  || ' ' || trz_sec.try('sec_dual', format('insert into public.master_shipments (account_id, flight_number) values (%L, ''SEC-DUAL-1'')', (select v from sec_ids where k = 'A'))),
  'refused rows:1 rows:1',
  'DUAL-02: and cannot write B''s invoice number series although the customer role holds the invoicing permission (B''s owner can), while the same person still writes A''s master shipments as an operator');

-- ════════════════════════════════════════════════════════════════════════════════════════════
-- OWN · the caller's own personal account behaves as it always did, whatever seat they hold elsewhere
-- ════════════════════════════════════════════════════════════════════════════════════════════
select is(
  trz_sec.try('sec_customer', format('insert into public.drivers (account_id, full_name, phone) values (%L, ''Own'', ''+919800000016'')', tests.get_supabase_uid('sec_customer')))
  || ' ' || trz_sec.try('sec_vendor', format('insert into public.master_shipments (account_id, flight_number) values (%L, ''OWN-1'')', tests.get_supabase_uid('sec_vendor')))
  || ' ' || trz_sec.try('sec_customer', format('insert into public.drivers (account_id, full_name, phone) values (%L, ''Forged'', ''+919800000017'')', (select v from sec_ids where k = 'A'))),
  'rows:1 rows:1 refused',
  'OWN-01: a customer or vendor seat on the LSP still writes into its own personal account (trz_may_see''s first clause), and is refused on the LSP''s');

-- ════════════════════════════════════════════════════════════════════════════════════════════
-- PLT · the platform seat is untouched: this file changes no platform policy
-- ════════════════════════════════════════════════════════════════════════════════════════════
select is(
  trz_sec.try('sec_customer', format('select 1 from public.customer_relationships where lsp_account_id = %L', (select v from sec_ids where k = 'A')))
  || ' ' || trz_sec.try('sec_vendor', format('select 1 from public.accounts_memberships where account_id = %L', (select v from sec_ids where k = 'A'))),
  'rows:2 rows:13',
  'PLT-01: the customer seat still reads the LSP''s customer relationships and a vendor seat still reads the account''s memberships: platform tables are as they were');

-- ════════════════════════════════════════════════════════════════════════════════════════════
-- POR · the customer portal on the customer's OWN account keeps working
-- ════════════════════════════════════════════════════════════════════════════════════════════
-- a shipment billed to the portal customer, the projection built as the LSP's operator, exactly as the demo API does
insert into public.house_records (account_id, lr_number, billing_customer_id, consignor_name, consignee_name,
    mode, payment_mode, status, origin_state, destination_state, declared_pieces, gross_weight_declared, chargeable_weight)
select (select v from sec_ids where k = 'A'), 'SEC/MAA/26/849001', cr.id, 'Portal Consignor', 'Portal Consignee', 'air_a2a', 'prepaid', 'assigned',
       'Tamil Nadu', 'Delhi', 2, 20, 20
  from public.customer_relationships cr where cr.customer_code = 'SEC-C';
select makerkit.authenticate_as('sec_owner');
select public.refresh_portal_projection((select id from public.customer_relationships where customer_code = 'SEC-C')) as sec_portal_refresh;
set local role postgres;

select is(
  trz_sec.try('sec_custowner', 'select 1 from public.portal_shipments')
  || ' ' || trz_sec.try('sec_custowner', 'select 1 from public.portal_shipment_steps')
  || ' ' || trz_sec.try('sec_custowner', 'select 1 from public.portal_documents'),
  'rows:1 rows:6 rows:4',
  'POR-01: the customer principal (owner of its own account) lists its shipment, its six milestones and its four document rows through the portal tables');
select is(
  trz_sec.try('sec_custmate', 'select 1 from public.portal_shipments')
  || ' ' || trz_sec.try('sec_custmate', 'select 1 from public.portal_shipment_steps'),
  'rows:1 rows:6',
  'POR-02: a teammate seated as `customer` on the customer''s OWN account keeps reading the same tables, which is why the portal tables are not contained');
select is(
  trz_sec.try('sec_custowner', 'select 1 from public.house_records')
  || ' ' || trz_sec.try('sec_custowner', 'select 1 from public.customer_invoices')
  || ' ' || trz_sec.try('sec_custmate', 'select 1 from public.house_records'),
  'rows:0 rows:0 rows:0',
  'POR-03: and neither reads a single lorry receipt or invoice of the LSP directly: the portal is a projection, not a window');
-- submitted and KEPT (this is not a probe), by the customer principal, through the same definer function the demo API calls
create temp table sec_booking_result (r jsonb);
grant all on sec_booking_result to authenticated;
select makerkit.authenticate_as('sec_custowner');
insert into sec_booking_result
select public.submit_portal_booking((select id from public.customer_relationships where customer_code = 'SEC-C'),
  '{"consignor_name":"Sec Consignor","consignee_name":"Sec Consignee","pieces":3}'::jsonb);
set local role postgres;
select is((select r->>'status' from sec_booking_result), 'requested',
  'POR-04: the customer principal submits a booking through submit_portal_booking (a definer function the policies do not touch) and it is accepted as a request');
select is(
  trz_sec.try('sec_owner', format('select 1 from public.bookings where account_id = %L and source = ''portal'' and consignor_name = ''Sec Consignor''', (select v from sec_ids where k = 'A')))
  || ' ' || trz_sec.try('sec_custowner', 'select 1 from public.portal_booking_requests'),
  'rows:1 rows:1',
  'POR-05: that booking lands in the LSP''s own bookings table, where the LSP''s owner reads it, and in the customer''s portal_booking_requests');

-- ════════════════════════════════════════════════════════════════════════════════════════════
-- MFA · the containment does not depend on the caller being able to read their own membership
-- ════════════════════════════════════════════════════════════════════════════════════════════
-- accounts_memberships carries a restrictive `restrict_mfa_accounts_memberships` policy: a user with a verified factor whose session is
-- aal1 reads NO membership row. A containment written as SECURITY INVOKER would see an empty list for exactly that session and fail
-- OPEN. The seat below has a verified factor and an aal1 session; its own membership is unreadable (the premise), and it is still refused.
insert into auth.mfa_factors (user_id, status, factor_type) values (tests.get_supabase_uid('sec_customer'), 'verified', 'totp');
select is(
  trz_sec.try('sec_customer', format('select 1 from public.accounts_memberships where account_id = %L', (select v from sec_ids where k = 'A')))
  || ' ' || trz_sec.try('sec_customer', format('select 1 from public.house_records where account_id = %L', (select v from sec_ids where k = 'A')))
  || ' ' || trz_sec.try('sec_customer', format('insert into public.invoice_number_counters (account_id, financial_year) values (%L, ''2026-28'')', (select v from sec_ids where k = 'A')))
  || ' ' || trz_sec.try('sec_owner', format('select 1 from public.house_records where account_id = %L', (select v from sec_ids where k = 'A'))),
  'rows:0 rows:0 refused rows:4',
  'MFA-01: an outside seat whose session fails the MFA policy (its own membership row is unreadable) is still refused every domestic row, while the owner reads them');

-- ── the three portal functions that decide "is the caller staff of this LSP" (dom151) ──────────────────────────
-- portal_is_lsp_staff was `has_role_on_account`, so a customer seat on the LSP account could rebuild every customer's projection and
-- was handed the LSP's whole customer list (code, relationship id, invoice, shipment and booking counts) by refresh_portal_projection_for_lsp.
select is(
  (select string_agg(distinct trz_sec.try(o.seat, format('select public.refresh_portal_projection_for_lsp(%L::uuid)', (select v from sec_ids where k = 'A'))), ',') || ' x' || count(*) from sec_outside o),
  'refused x9',
  'POR-06: none of the nine outside roles, seated on the LSP account, may rebuild the LSP''s customer views or read the customer list it returns');
select is(
  trz_sec.try('sec_owner', format('select public.refresh_portal_projection_for_lsp(%L::uuid)', (select v from sec_ids where k = 'A')))
  || ' ' || trz_sec.try('sec_ops', format('select public.refresh_portal_projection_for_lsp(%L::uuid)', (select v from sec_ids where k = 'A'))),
  'rows:1 rows:1',
  'POR-07: and the LSP''s own owner and operator still may (the control)');
select is(
  (select string_agg(distinct trz_sec.try(o.seat, format('select public.refresh_portal_projection(%L::uuid)', (select id from public.customer_relationships where customer_code = 'SEC-C'))), ',') || ' x' || count(*) from sec_outside o)
  || ' ' || trz_sec.try('sec_custowner', format('select public.refresh_portal_projection(%L::uuid)', (select id from public.customer_relationships where customer_code = 'SEC-C')))
  || ' ' || trz_sec.try('sec_custmate', format('select public.refresh_portal_projection(%L::uuid)', (select id from public.customer_relationships where customer_code = 'SEC-C'))),
  'refused x9 rows:1 rows:1',
  'POR-08: an outside seat on the LSP account may not refresh a customer''s view, while the customer principal and a teammate seated as `customer` on the customer''s OWN account still refresh their own');
select is(
  (select string_agg(distinct trz_sec.try(o.seat, format('select 1 from public.portal_document_bytes(%L::uuid)', (select pd.id from public.portal_documents pd join public.portal_shipments ps on ps.id = pd.portal_shipment_id where ps.lsp_account_id = (select v from sec_ids where k = 'A') order by pd.id limit 1))), ',') || ' x' || count(*) from sec_outside o)
  || ' ' || case when trz_sec.try('sec_owner', format('select 1 from public.portal_document_bytes(%L::uuid)', (select pd.id from public.portal_documents pd join public.portal_shipments ps on ps.id = pd.portal_shipment_id where ps.lsp_account_id = (select v from sec_ids where k = 'A') order by pd.id limit 1))) <> 'refused'
                 then 'passes-the-gate' else 'refused' end,
  'refused x9 passes-the-gate',
  'POR-09: nor open a customer''s document by its id (the LSP''s owner passes the gate, and is then either handed the bytes or told the document is not available yet, depending on which of the four document rows is picked)');

-- ════════════════════════════════════════════════════════════════════════════════════════════
-- BARE · the containment standing ALONE, on every pair
-- ════════════════════════════════════════════════════════════════════════════════════════════
-- Most tables already refuse some outside roles through a write gate or a read gate (the customer role does not hold shipments.manage, say),
-- so a containment policy that is missing on such a table changes no outcome above and only REG-03 would notice. This section removes the
-- reason to be refused, in the transaction only and at the very end: every restrictive policy that is not a containment policy is dropped from
-- the 52 tenant tables, and the matrix is run again for the nine outside seats. What stops them now is the containment or nothing.
--   BARE-xx      with the containment in place nobody is admitted, on any pair of any command (the claim, with nothing else in the way)
--   BARE-CTL-xx  the SAME matrix with the containment removed too admits an outside seat on EVERY pair, so a zero in BARE-xx cannot come
--                from a statement that was never going to be admitted (the non-vacuity proof, per command)
do $$
declare r record;
begin
  for r in select c.relname as tbl, p.polname from pg_policy p join pg_class c on c.oid = p.polrelid
            where c.relnamespace = 'public'::regnamespace and not p.polpermissive and p.polname not like '%\_outside\_party\_%'
              and c.relname in (select name from sec_tables where kind = 'tenant') loop
    execute format('drop policy %I on public.%I', r.polname, r.tbl);
  end loop;
end $$;

-- One more barrier that is not a policy: the BEFORE DELETE triggers on drivers and vehicles call trz_driver_history / trz_vehicle_history, whose own
-- permission gate (reference_data) raises 42501 for any seat without that permission, so a delete by an outside seat is refused there before any
-- policy would have been the reason. They are switched off here (this transaction only) so that the containment is what is being measured.
alter table public.drivers disable trigger trz_drivers_no_erase_trg;
alter table public.vehicles disable trigger trz_vehicles_no_erase_trg;

create temp table sec_bare (phase text, seat text, cmd text, tbl text, outcome text);
do $$
declare s text; c text;
begin
  foreach s in array (select array_agg(seat order by seat) from sec_outside) loop
    foreach c in array array['select', 'insert', 'update', 'delete', 'updateall', 'deleteall'] loop
      insert into sec_bare select 'with', s, c, p.tbl, p.outcome from trz_sec.probe(s, c, (select v from sec_ids where k = 'A')) p;
    end loop;
  end loop;
  execute 'set local role postgres';
end $$;
do $$
declare r record;
begin
  for r in select c.relname as tbl, p.polname from pg_policy p join pg_class c on c.oid = p.polrelid
            where c.relnamespace = 'public'::regnamespace and p.polname like '%\_outside\_party\_%' loop
    execute format('drop policy %I on public.%I', r.polname, r.tbl);
  end loop;
end $$;
do $$
declare s text; c text;
begin
  foreach s in array (select array_agg(seat order by seat) from sec_outside) loop
    foreach c in array array['select', 'insert', 'update', 'delete', 'updateall', 'deleteall'] loop
      insert into sec_bare select 'without', s, c, p.tbl, p.outcome from trz_sec.probe(s, c, (select v from sec_ids where k = 'A')) p;
    end loop;
  end loop;
  execute 'set local role postgres';
end $$;

select is(
  (select coalesce(string_agg(distinct b.tbl || ' (' || o.role || ')', ', ' order by b.tbl || ' (' || o.role || ')'), '')
     from sec_bare b join sec_pairs p on p.tbl = b.tbl and p.cmd = b.cmd join sec_outside o on o.seat = b.seat
    where b.phase = 'with' and b.cmd = c.cmd and trz_sec.admitted(b.cmd, b.outcome)),
  '',
  format('BARE-%s: with every other gate removed, no outside seat is admitted to %s on any tenant table: the containment policy alone refuses', upper(c.cmd),
         case c.cmd when 'updateall' then 'UPDATE with no WHERE' when 'deleteall' then 'DELETE with no WHERE' else c.cmd end))
  from (values ('select'), ('insert'), ('update'), ('delete'), ('updateall'), ('deleteall')) as c(cmd)
 order by c.cmd;

select is(
  (select coalesce(string_agg(p.tbl, ', ' order by p.tbl), '')
     from sec_pairs p
    where p.cmd = c.cmd
      and not exists (select 1 from sec_bare b where b.phase = 'without' and b.tbl = p.tbl and b.cmd = p.cmd and trz_sec.admitted(b.cmd, b.outcome))),
  '',
  format('BARE-CTL-%s: and with the containment removed as well, some outside seat IS admitted to %s on every tenant table, so each zero above is the policy''s doing', upper(c.cmd),
         case c.cmd when 'updateall' then 'UPDATE with no WHERE' when 'deleteall' then 'DELETE with no WHERE' else c.cmd end))
  from (values ('select'), ('insert'), ('update'), ('delete'), ('updateall'), ('deleteall')) as c(cmd)
 order by c.cmd;

select * from finish();
rollback;
