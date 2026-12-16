-- ============================================================================
-- dom191 · TRZ-095 · TRUNCATE, REFERENCES and TRIGGER, the table privileges row level security does not govern · pgTAP
-- ============================================================================
-- THE CLAIM. In a built database neither anon nor authenticated holds TRUNCATE, REFERENCES or TRIGGER on any table, view,
-- materialized view or foreign table of schema public, by any path. Before dom191, authenticated held all three on five
-- platform tables (discrepancy_resolutions and invoice_comments through 20250616120004; user_preferences,
-- user_dashboard_widgets and customer_email_preferences through `grant all`), and dom191 also withdraws REFERENCES and
-- TRIGGER on the 66 domestic tables, which only a hosted project's default privileges would give.
--
-- WHAT THIS FILE CAN AND CANNOT CATCH. It reads the final state from the catalogue (has_table_privilege, and
-- has_any_column_privilege for REFERENCES, which can be granted on a single column), so a grant by any path counts.
-- UT-01 and UT-02 assume the clean room's default privileges, as sec_anon_table_privileges AN-01 does; UT-03 and UT-04
-- name the tables dom191 revokes on and hold on any stack. UT-05 shows the revoke kept what the five tables are used
-- for. UT-06 and UT-07 restore one grant each inside this transaction and show the probe sees it, so deleting a revoke
-- from dom191, or a later migration that grants any of the three, turns this file red by name.
-- ============================================================================
BEGIN;

select plan(7);

create temporary view unscoped_table_privileges as
  select r.rol, c.relname::text as tbl, p.priv
    from pg_class c
    cross join (values ('anon'), ('authenticated')) as r(rol)
    cross join (values ('TRUNCATE'), ('REFERENCES'), ('TRIGGER')) as p(priv)
   where c.relnamespace = 'public'::regnamespace
     and c.relkind in ('r', 'p', 'v', 'm', 'f')
     and case when p.priv = 'REFERENCES' then has_any_column_privilege(r.rol, c.oid, p.priv)
              else has_table_privilege(r.rol, c.oid, p.priv) end;

create temporary table domestic_tables (tbl text);
insert into domestic_tables values
  ('booking_customer_refs'), ('bookings'), ('charge_tax_attributes'), ('credit_note_lines'), ('credit_note_number_counters'),
  ('credit_notes'), ('customer_contacts'), ('customer_invoice_lines'), ('customer_invoices'), ('customer_rate_cards'),
  ('customer_rate_lines'), ('customer_tax_identities'), ('cw1_charge_mappings'), ('cw1_ledger_mappings'), ('devices'),
  ('domain_events'), ('domestic_rate_weight_brackets'), ('drivers'), ('field_personas'), ('house_records'),
  ('invoice_lr_links'), ('invoice_number_counters'), ('invoice_receipts'), ('job_number_counters'), ('lr_charge_lines'),
  ('lr_cost_lines'), ('lr_customer_refs'), ('lr_documents'), ('lr_number_sequences'), ('lr_packages'),
  ('master_shipments'), ('notification_configs'), ('notification_dispatches'), ('outbox'), ('partner_vendors'),
  ('photo_upload_staging'), ('portal_booking_requests'), ('portal_credit_notes'), ('portal_documents'), ('portal_invoices'),
  ('portal_shipment_steps'), ('portal_shipments'), ('portal_spend_authorisations'), ('pre_alerts'), ('processed_operations'),
  ('provision_entries'), ('rpt_cost_facts'), ('rpt_invoice_facts'), ('rpt_invoice_lr_facts'), ('rpt_po_facts'),
  ('rpt_projection_state'), ('rpt_report_catalogue'), ('rpt_shipment_facts'), ('spend_authorisations'), ('spend_drawdown_ledger'),
  ('tenant_config'), ('transport_legs'), ('trz_customer_field_rules'), ('trz_domestic_roles'), ('trz_mawb_write_ticket'),
  ('trz_membership_audit'), ('trz_notifiable_events'), ('trz_portal_grants'), ('trz_write_paths'), ('vehicles'),
  ('vendor_rates');

select is_empty(
  $$ select tbl || ' ' || priv from unscoped_table_privileges where rol = 'authenticated' $$,
  'UT-01: authenticated holds no TRUNCATE, REFERENCES or TRIGGER on any public table or view');

select is_empty(
  $$ select tbl || ' ' || priv from unscoped_table_privileges where rol = 'anon' $$,
  'UT-02: anon holds no TRUNCATE, REFERENCES or TRIGGER on any public table or view');

select is_empty(
  $$ select tbl || ' ' || priv from unscoped_table_privileges
      where rol = 'authenticated'
        and tbl in ('discrepancy_resolutions', 'invoice_comments', 'user_preferences', 'user_dashboard_widgets',
                    'customer_email_preferences') $$,
  'UT-03: authenticated holds none of the three on the five platform tables dom191 names');

select is_empty(
  $$ select rol || ' ' || u.tbl || ' ' || priv from unscoped_table_privileges u join domestic_tables d using (tbl)
      where priv in ('REFERENCES', 'TRIGGER') $$,
  'UT-04: neither role holds REFERENCES or TRIGGER on any of the 66 domestic tables');

select is(
  (select count(*)::int
     from unnest(array['discrepancy_resolutions', 'invoice_comments', 'user_preferences', 'user_dashboard_widgets',
                       'customer_email_preferences']) as t(tbl)
     cross join (values ('SELECT'), ('INSERT'), ('UPDATE'), ('DELETE')) as p(priv)
    where has_table_privilege('authenticated', format('public.%I', t.tbl)::regclass, p.priv)),
  20,
  'UT-05: authenticated still holds SELECT, INSERT, UPDATE and DELETE on all five, which is what their callers use');

grant truncate on table public.user_preferences to authenticated;
select is(
  (select count(*)::int from unscoped_table_privileges where rol = 'authenticated' and tbl = 'user_preferences' and priv = 'TRUNCATE'),
  1,
  'UT-06: a TRUNCATE restored on user_preferences is seen by the probe (rolled back with this transaction)');

grant references (id) on table public.house_records to anon;
select is(
  (select count(*)::int from unscoped_table_privileges where rol = 'anon' and tbl = 'house_records' and priv = 'REFERENCES'),
  1,
  'UT-07: a column REFERENCES restored on a domestic table is seen by the probe (rolled back with this transaction)');

select * from finish();
ROLLBACK;
