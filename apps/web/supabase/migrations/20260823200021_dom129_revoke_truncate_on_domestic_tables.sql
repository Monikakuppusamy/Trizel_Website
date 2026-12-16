-- dom129 · TRZ-095 · TRUNCATE is withdrawn from anon and authenticated on the 62 domestic tables.
--
-- WHAT THIS DOES. Sixty-two plain statements, one per table, each `revoke truncate on table public.<t> from anon,
-- authenticated`. The 62 are every ordinary table that a domestic migration (dom000 to dom127) creates, and all 62
-- exist when this file runs. Nothing else changes: no policy, no function, no other privilege, no other role. A REVOKE
-- of a privilege the role does not hold is a no-op, so the file is idempotent and a second apply changes nothing.
--
-- WHY. TRUNCATE is a table privilege and row level security does not apply to it. The tenant policies and the
-- restrictive gates (the 13 migrations that create `as restrictive` policies: dom064, dom075, dom084, dom085, dom093,
-- dom102, dom113 and dom122 to dom127) decide which ROWS a statement may read or write; none
-- of them is consulted by a TRUNCATE, so where a role holds the privilege no policy can refuse it. This is finding 5 of the
-- post-hoc review of PR 182 (TRZ-179), which measured the clean room and left production open. No domestic migration
-- ever revoked the privilege, so on a domestic table it is whatever the project's default privileges or a hand-applied
-- grant gave it (SEC-finding-missing-grants.md concludes that production must hold grants applied outside the migrations).
-- A search of the migrations, of the function bodies in a built clean room, of the services and of the scripts found
-- no statement that issues a TRUNCATE as either role, so withdrawing it takes nothing a caller uses.
--
-- WHAT WAS MEASURED, AND WHAT WAS NOT (18 Oct 2026, base 1464880).
--   CLEAN ROOM        anon and authenticated hold TRUNCATE on 0 of the 62 tables. The clean room sets no default
--                     privileges on tables, so this says what the migrations grant and not what a project's defaults add.
--   SIMULATED         a scratch database built with default privileges that grant ALL on new tables to anon,
--                     authenticated and service_role: TRUNCATE held on 62 of 62 by anon and on 62 of 62 by
--                     authenticated before this file, 0 and 0 after it. A simulation, not a reading of any project.
--   HOSTED PROJECT    NOT READ. The session that wrote this file had no route to the hosted database, so whether any
--                     hosted table holds the privilege today is NOT KNOWN. Run this read-only statement on it before and
--                     after the push; it lists every public table, platform ones included, where either role holds it:
--
--                       select c.relname, r.rolname
--                         from pg_class c cross join (values ('anon'), ('authenticated')) as r(rolname)
--                        where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p')
--                          and has_table_privilege(r.rolname, c.oid, 'TRUNCATE')
--                        order by 1, 2;
--
-- WHAT THIS DOES NOT DO, with the measurement beside each.
--   * service_role keeps what it holds (0 of 62 in the clean room, 62 of 62 under the simulated defaults, before and
--     after): it is the server-side key and is trusted by design.
--   * Platform tables are not touched. In a built clean room authenticated holds TRUNCATE on five of them and anon on
--     two: discrepancy_resolutions and invoice_comments (platform migration 20250616120004 gives anon, authenticated and
--     service_role all seven table privileges on both), and user_preferences, user_dashboard_widgets and
--     customer_email_preferences (`grant all ... to authenticated` in 20250708120001 and 20250724230831). No domestic
--     migration grants ALL on a domestic table. The platform tables belong to the platform lane.
--   * REFERENCES and TRIGGER, the other table privileges that row security does not govern, are not changed here. The
--     clean room grants neither to either role on these 62 tables; under the simulated defaults both arrive with
--     TRUNCATE, on 62 of 62. Whether to withdraw them too is a decision for the reviewer.
--   * Default privileges are not changed. A domestic table created later on a project whose defaults grant the
--     privilege carries it again until its own migration says `revoke truncate on table public.<t> from anon,
--     authenticated`. The census (domestic/packages/domain/tests/writeGates.integration.test.ts) fails by name when a
--     domestic table has no such statement on record. Changing the defaults themselves would apply to every table the
--     migration role creates, platform tables included, and scripts/generate-reverse.py does not track it, so it
--     would have no per-file reverse: a decision for the founder, not a line in this file.
--
-- THE FILE CHECKS ITS OWN RESULT. After the revokes it asks the catalogue whether either role still holds TRUNCATE on any
-- of the 62 and stops the migration, naming them, if so. A REVOKE issued by a role that does not own the table, or against
-- a privilege held through PUBLIC or through another role, can leave the privilege in place without an error (a warning
-- at most), and a hardening that silently did not take effect is worse than one that refuses to apply. The list in the check
-- restates the list of statements on purpose: two statements of the same set that have to agree.
--
-- ROLLING IT BACK. This file creates nothing, so scripts/generate-reverse.py gives it a declared no-op per-file reverse,
-- as it does dom117 and dom118. No statement can put the privilege back correctly, because a reverse would have to
-- guess which of the two roles held it on which table, and a rollback may be wrong only in the direction of too little
-- access. Nothing in the repository uses the privilege, so no caller needs it back.

revoke truncate on table public.booking_customer_refs from anon, authenticated;
revoke truncate on table public.bookings from anon, authenticated;
revoke truncate on table public.charge_tax_attributes from anon, authenticated;
revoke truncate on table public.credit_note_lines from anon, authenticated;
revoke truncate on table public.credit_note_number_counters from anon, authenticated;
revoke truncate on table public.credit_notes from anon, authenticated;
revoke truncate on table public.customer_contacts from anon, authenticated;
revoke truncate on table public.customer_invoice_lines from anon, authenticated;
revoke truncate on table public.customer_invoices from anon, authenticated;
revoke truncate on table public.customer_rate_cards from anon, authenticated;
revoke truncate on table public.customer_rate_lines from anon, authenticated;
revoke truncate on table public.customer_tax_identities from anon, authenticated;
revoke truncate on table public.devices from anon, authenticated;
revoke truncate on table public.domain_events from anon, authenticated;
revoke truncate on table public.domestic_rate_weight_brackets from anon, authenticated;
revoke truncate on table public.drivers from anon, authenticated;
revoke truncate on table public.field_personas from anon, authenticated;
revoke truncate on table public.house_records from anon, authenticated;
revoke truncate on table public.invoice_lr_links from anon, authenticated;
revoke truncate on table public.invoice_number_counters from anon, authenticated;
revoke truncate on table public.invoice_receipts from anon, authenticated;
revoke truncate on table public.lr_charge_lines from anon, authenticated;
revoke truncate on table public.lr_cost_lines from anon, authenticated;
revoke truncate on table public.lr_customer_refs from anon, authenticated;
revoke truncate on table public.lr_documents from anon, authenticated;
revoke truncate on table public.lr_number_sequences from anon, authenticated;
revoke truncate on table public.lr_packages from anon, authenticated;
revoke truncate on table public.master_shipments from anon, authenticated;
revoke truncate on table public.notification_configs from anon, authenticated;
revoke truncate on table public.notification_dispatches from anon, authenticated;
revoke truncate on table public.outbox from anon, authenticated;
revoke truncate on table public.partner_vendors from anon, authenticated;
revoke truncate on table public.photo_upload_staging from anon, authenticated;
revoke truncate on table public.portal_booking_requests from anon, authenticated;
revoke truncate on table public.portal_credit_notes from anon, authenticated;
revoke truncate on table public.portal_documents from anon, authenticated;
revoke truncate on table public.portal_invoices from anon, authenticated;
revoke truncate on table public.portal_shipment_steps from anon, authenticated;
revoke truncate on table public.portal_shipments from anon, authenticated;
revoke truncate on table public.portal_spend_authorisations from anon, authenticated;
revoke truncate on table public.pre_alerts from anon, authenticated;
revoke truncate on table public.processed_operations from anon, authenticated;
revoke truncate on table public.provision_entries from anon, authenticated;
revoke truncate on table public.rpt_cost_facts from anon, authenticated;
revoke truncate on table public.rpt_invoice_facts from anon, authenticated;
revoke truncate on table public.rpt_invoice_lr_facts from anon, authenticated;
revoke truncate on table public.rpt_po_facts from anon, authenticated;
revoke truncate on table public.rpt_projection_state from anon, authenticated;
revoke truncate on table public.rpt_report_catalogue from anon, authenticated;
revoke truncate on table public.rpt_shipment_facts from anon, authenticated;
revoke truncate on table public.spend_authorisations from anon, authenticated;
revoke truncate on table public.spend_drawdown_ledger from anon, authenticated;
revoke truncate on table public.tenant_config from anon, authenticated;
revoke truncate on table public.transport_legs from anon, authenticated;
revoke truncate on table public.trz_customer_field_rules from anon, authenticated;
revoke truncate on table public.trz_domestic_roles from anon, authenticated;
revoke truncate on table public.trz_mawb_write_ticket from anon, authenticated;
revoke truncate on table public.trz_membership_audit from anon, authenticated;
revoke truncate on table public.trz_notifiable_events from anon, authenticated;
revoke truncate on table public.trz_write_paths from anon, authenticated;
revoke truncate on table public.vehicles from anon, authenticated;
revoke truncate on table public.vendor_rates from anon, authenticated;

do $$
declare
  still text;
begin
  select string_agg(format('%s for %s', t.tbl, r.rolname), ', ' order by t.tbl, r.rolname)
    into still
    from unnest(array[
      'booking_customer_refs', 'bookings', 'charge_tax_attributes', 'credit_note_lines',
      'credit_note_number_counters', 'credit_notes', 'customer_contacts', 'customer_invoice_lines',
      'customer_invoices', 'customer_rate_cards', 'customer_rate_lines', 'customer_tax_identities', 'devices',
      'domain_events', 'domestic_rate_weight_brackets', 'drivers', 'field_personas', 'house_records',
      'invoice_lr_links', 'invoice_number_counters', 'invoice_receipts', 'lr_charge_lines', 'lr_cost_lines',
      'lr_customer_refs', 'lr_documents', 'lr_number_sequences', 'lr_packages', 'master_shipments',
      'notification_configs', 'notification_dispatches', 'outbox', 'partner_vendors', 'photo_upload_staging',
      'portal_booking_requests', 'portal_credit_notes', 'portal_documents', 'portal_invoices',
      'portal_shipment_steps', 'portal_shipments', 'portal_spend_authorisations', 'pre_alerts',
      'processed_operations', 'provision_entries', 'rpt_cost_facts', 'rpt_invoice_facts',
      'rpt_invoice_lr_facts', 'rpt_po_facts', 'rpt_projection_state', 'rpt_report_catalogue',
      'rpt_shipment_facts', 'spend_authorisations', 'spend_drawdown_ledger', 'tenant_config', 'transport_legs',
      'trz_customer_field_rules', 'trz_domestic_roles', 'trz_mawb_write_ticket', 'trz_membership_audit',
      'trz_notifiable_events', 'trz_write_paths', 'vehicles', 'vendor_rates'
    ]) as t(tbl)
    cross join (values ('anon'), ('authenticated')) as r(rolname)
   where has_table_privilege(r.rolname, format('public.%I', t.tbl)::regclass, 'TRUNCATE');
  if still is not null then
    raise exception 'dom129: TRUNCATE is still held after the revoke: % (held through PUBLIC or another role, or the table is owned by a role other than the one running this file)', still;
  end if;
end $$;
