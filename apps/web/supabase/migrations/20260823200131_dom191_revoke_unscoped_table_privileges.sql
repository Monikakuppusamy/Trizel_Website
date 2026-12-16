-- dom191 · TRZ-095 · the table privileges row level security does not govern: the last over-broad ones.
--
-- WHAT THIS DOES. Plain REVOKE statements, and a check of its own result. Nothing else changes: no policy, no function,
-- no other privilege. A REVOKE of a privilege the role does not hold is a no-op, so the file is idempotent.
--   1. authenticated loses TRUNCATE, REFERENCES and TRIGGER on five PLATFORM tables, and keeps SELECT, INSERT, UPDATE and
--      DELETE: discrepancy_resolutions and invoice_comments (granted all seven by 20250616120004, as `supabase db diff`
--      writes them), user_preferences and user_dashboard_widgets (`grant all` in 20250708120001) and
--      customer_email_preferences (`grant all` in 20250724230831).
--   2. anon and authenticated lose REFERENCES and TRIGGER on the 66 DOMESTIC tables, the same set dom129, dom139, dom182
--      and dom183 withdrew TRUNCATE on.
--
-- WHY. TRUNCATE, REFERENCES and TRIGGER are table privileges that row level security does not govern: TRUNCATE empties
-- every tenant's rows at once, REFERENCES lets a session add a foreign key that probes another tenant's keys, and TRIGGER
-- lets it attach a trigger that runs on every tenant's writes. Every caller of the five platform tables is a signed-in
-- session doing row-level reads and writes through the policies (dom188 lists them for the first two; the preference and
-- widget tables are read and written by the settings and dashboard screens) or service_role. Nothing needs the three.
-- `grant all` and the db-diff grants were conveniences, not decisions. These were the items dom188 and
-- domestic/docs/isolation-convention.md section 2.3 left open on TRZ-095.
--
-- WHAT WAS MEASURED, AND WHAT WAS NOT (30 Nov 2026, a built clean room).
--   CLEAN ROOM        authenticated holds TRUNCATE, REFERENCES and TRIGGER on exactly these five public tables and on no
--                     other; neither role holds REFERENCES or TRIGGER on any domestic table (they arrive only under a
--                     hosted project's default privileges, dom129's header). After this file: none, on any public table.
--   HOSTED PROJECT    NOT READ. Part 2 only bites there, which is why it is written: it makes the clean room's answer the
--                     hosted one for these tables. The read-only statement in dom129's header answers it per project.
--
-- WHAT THIS DOES NOT DO.
--   * Default privileges are not changed (a decision for the founder, as dom129 and dom188 record): a table created after
--     this file can arrive holding the three again, and the census below says so by name.
--   * service_role is not touched.
--   * Sequence privileges are not changed. anon's USAGE and SELECT on six public sequences in a clean room come from the
--     harness (cleanroom-verify.sh step 5), not from a migration: the bootstrap (20221215192558) revokes every sequence
--     privilege from anon and no migration grants one back.
--
-- THE CENSUS. domestic/migrations/tests/sec_unscoped_table_privileges.test.sql asks the database whether anon or
-- authenticated holds TRUNCATE, REFERENCES or TRIGGER on any table, view, materialized view or foreign table in public,
-- by any path, and fails by name on each. A control grants one back inside the test and shows the probe sees it, so
-- restoring any grant this file revokes turns the census red.
--
-- ROLLING IT BACK. This file creates nothing, so scripts/generate-reverse.py gives it a per-file reverse that puts nothing
-- back and says so, as it does dom117, dom118, dom129 and dom188. A hand rollback, should a caller turn out to need one
-- of the three, is `grant <privilege> on table public.<t> to <role>` for that table only.

-- 1 · the five platform tables, authenticated
revoke truncate, references, trigger on table public.discrepancy_resolutions from authenticated;
revoke truncate, references, trigger on table public.invoice_comments from authenticated;
revoke truncate, references, trigger on table public.user_preferences from authenticated;
revoke truncate, references, trigger on table public.user_dashboard_widgets from authenticated;
revoke truncate, references, trigger on table public.customer_email_preferences from authenticated;

-- 2 · the 66 domestic tables, anon and authenticated
revoke references, trigger on table public.booking_customer_refs from anon, authenticated;
revoke references, trigger on table public.bookings from anon, authenticated;
revoke references, trigger on table public.charge_tax_attributes from anon, authenticated;
revoke references, trigger on table public.credit_note_lines from anon, authenticated;
revoke references, trigger on table public.credit_note_number_counters from anon, authenticated;
revoke references, trigger on table public.credit_notes from anon, authenticated;
revoke references, trigger on table public.customer_contacts from anon, authenticated;
revoke references, trigger on table public.customer_invoice_lines from anon, authenticated;
revoke references, trigger on table public.customer_invoices from anon, authenticated;
revoke references, trigger on table public.customer_rate_cards from anon, authenticated;
revoke references, trigger on table public.customer_rate_lines from anon, authenticated;
revoke references, trigger on table public.customer_tax_identities from anon, authenticated;
revoke references, trigger on table public.cw1_charge_mappings from anon, authenticated;
revoke references, trigger on table public.cw1_ledger_mappings from anon, authenticated;
revoke references, trigger on table public.devices from anon, authenticated;
revoke references, trigger on table public.domain_events from anon, authenticated;
revoke references, trigger on table public.domestic_rate_weight_brackets from anon, authenticated;
revoke references, trigger on table public.drivers from anon, authenticated;
revoke references, trigger on table public.field_personas from anon, authenticated;
revoke references, trigger on table public.house_records from anon, authenticated;
revoke references, trigger on table public.invoice_lr_links from anon, authenticated;
revoke references, trigger on table public.invoice_number_counters from anon, authenticated;
revoke references, trigger on table public.invoice_receipts from anon, authenticated;
revoke references, trigger on table public.job_number_counters from anon, authenticated;
revoke references, trigger on table public.lr_charge_lines from anon, authenticated;
revoke references, trigger on table public.lr_cost_lines from anon, authenticated;
revoke references, trigger on table public.lr_customer_refs from anon, authenticated;
revoke references, trigger on table public.lr_documents from anon, authenticated;
revoke references, trigger on table public.lr_number_sequences from anon, authenticated;
revoke references, trigger on table public.lr_packages from anon, authenticated;
revoke references, trigger on table public.master_shipments from anon, authenticated;
revoke references, trigger on table public.notification_configs from anon, authenticated;
revoke references, trigger on table public.notification_dispatches from anon, authenticated;
revoke references, trigger on table public.outbox from anon, authenticated;
revoke references, trigger on table public.partner_vendors from anon, authenticated;
revoke references, trigger on table public.photo_upload_staging from anon, authenticated;
revoke references, trigger on table public.portal_booking_requests from anon, authenticated;
revoke references, trigger on table public.portal_credit_notes from anon, authenticated;
revoke references, trigger on table public.portal_documents from anon, authenticated;
revoke references, trigger on table public.portal_invoices from anon, authenticated;
revoke references, trigger on table public.portal_shipment_steps from anon, authenticated;
revoke references, trigger on table public.portal_shipments from anon, authenticated;
revoke references, trigger on table public.portal_spend_authorisations from anon, authenticated;
revoke references, trigger on table public.pre_alerts from anon, authenticated;
revoke references, trigger on table public.processed_operations from anon, authenticated;
revoke references, trigger on table public.provision_entries from anon, authenticated;
revoke references, trigger on table public.rpt_cost_facts from anon, authenticated;
revoke references, trigger on table public.rpt_invoice_facts from anon, authenticated;
revoke references, trigger on table public.rpt_invoice_lr_facts from anon, authenticated;
revoke references, trigger on table public.rpt_po_facts from anon, authenticated;
revoke references, trigger on table public.rpt_projection_state from anon, authenticated;
revoke references, trigger on table public.rpt_report_catalogue from anon, authenticated;
revoke references, trigger on table public.rpt_shipment_facts from anon, authenticated;
revoke references, trigger on table public.spend_authorisations from anon, authenticated;
revoke references, trigger on table public.spend_drawdown_ledger from anon, authenticated;
revoke references, trigger on table public.tenant_config from anon, authenticated;
revoke references, trigger on table public.transport_legs from anon, authenticated;
revoke references, trigger on table public.trz_customer_field_rules from anon, authenticated;
revoke references, trigger on table public.trz_domestic_roles from anon, authenticated;
revoke references, trigger on table public.trz_mawb_write_ticket from anon, authenticated;
revoke references, trigger on table public.trz_membership_audit from anon, authenticated;
revoke references, trigger on table public.trz_notifiable_events from anon, authenticated;
revoke references, trigger on table public.trz_portal_grants from anon, authenticated;
revoke references, trigger on table public.trz_write_paths from anon, authenticated;
revoke references, trigger on table public.vehicles from anon, authenticated;
revoke references, trigger on table public.vendor_rates from anon, authenticated;

do $$
declare
  still text;
begin
  select string_agg(format('%s %s %s', r.rol, t.tbl, p.priv), ', ' order by t.tbl, r.rol, p.priv)
    into still
    from unnest(array[
          'discrepancy_resolutions', 'invoice_comments', 'user_preferences', 'user_dashboard_widgets', 'customer_email_preferences',
          'booking_customer_refs', 'bookings', 'charge_tax_attributes', 'credit_note_lines', 'credit_note_number_counters', 'credit_notes',
          'customer_contacts', 'customer_invoice_lines', 'customer_invoices', 'customer_rate_cards', 'customer_rate_lines', 'customer_tax_identities',
          'cw1_charge_mappings', 'cw1_ledger_mappings', 'devices', 'domain_events', 'domestic_rate_weight_brackets', 'drivers',
          'field_personas', 'house_records', 'invoice_lr_links', 'invoice_number_counters', 'invoice_receipts', 'job_number_counters',
          'lr_charge_lines', 'lr_cost_lines', 'lr_customer_refs', 'lr_documents', 'lr_number_sequences', 'lr_packages',
          'master_shipments', 'notification_configs', 'notification_dispatches', 'outbox', 'partner_vendors', 'photo_upload_staging',
          'portal_booking_requests', 'portal_credit_notes', 'portal_documents', 'portal_invoices', 'portal_shipment_steps', 'portal_shipments',
          'portal_spend_authorisations', 'pre_alerts', 'processed_operations', 'provision_entries', 'rpt_cost_facts', 'rpt_invoice_facts',
          'rpt_invoice_lr_facts', 'rpt_po_facts', 'rpt_projection_state', 'rpt_report_catalogue', 'rpt_shipment_facts', 'spend_authorisations',
          'spend_drawdown_ledger', 'tenant_config', 'transport_legs', 'trz_customer_field_rules', 'trz_domestic_roles', 'trz_mawb_write_ticket',
          'trz_membership_audit', 'trz_notifiable_events', 'trz_portal_grants', 'trz_write_paths', 'vehicles', 'vendor_rates']) as t(tbl)
    cross join (values ('anon'), ('authenticated')) as r(rol)
    cross join (values ('TRUNCATE'), ('REFERENCES'), ('TRIGGER')) as p(priv)
   where to_regclass(format('public.%I', t.tbl)) is not null
     and has_table_privilege(r.rol, format('public.%I', t.tbl)::regclass, p.priv);
  if still is not null then
    raise exception 'dom191: still held after the revoke: % (held through PUBLIC or another role, or the table is owned by a role other than the one running this file)', still;
  end if;
end $$;
