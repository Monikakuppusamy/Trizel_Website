-- ============================================================================
-- dom142 · TRZ-297 · the stored text of a message (notification_dispatches, pre_alerts) is readable only by the messaging permissions · pgTAP
-- ============================================================================
-- THE CLAIM. Inside ONE tenant, on ONE set of rows, a seat that holds none of notifications.view, .manage or
-- .dispatch reads ZERO of them, and a seat that holds one of the three reads ALL of them. The rows carry the rendered
-- subject and body of what went to each recipient (a customer's contact, a destination agent, the tenant's finance
-- contact) and of the pre-alert document itself, so a field seat reading them reads other people's mail.
--
-- SAME ROWS, DIFFERENT ANSWER, AND EVERY REFUSAL HAS TWO CONTROLS. A read that is refused returns no row and raises
-- nothing, exactly like an UPDATE the write gate hides, and it is also what a query that matches nothing returns. So
--   (1) every refusal sits beside the same statement run by an admitted seat that gets the rows, and
--   (2) every refused FIELD seat is shown to be a live member of the tenant: the same seat reads that tenant's
--       domain_events row (RD-05 to RD-08). Without (2) a refusal could mean "this seat was never in the tenant".
-- A refusal with no control proves nothing (testlib/write_gate.sql, nerv/SESSIONS.md rule 12).
--
-- WHICH ASSERTIONS DEPEND ON THE GATE, STATED HONESTLY. The suite was run with both policies dropped. Cases named
-- GATE below FAIL without the gate (the refusals, the numbering read OP-02, the policy shape in ST, the census in CN).
-- Cases named CONTROL pass with or without it: they are there to show the gate does not break the path or the seat that
-- should keep working (the admitted seats, the outbox statements, tenant isolation, dom124's write gates), not to prove the
-- gate. The header of each group says which kind it holds; the count is in the pull request.
--
-- THE OUTBOX PATH. outboxProcessor runs as a seat holding notifications.dispatch. On notification_dispatches it does an
-- INSERT ... ON CONFLICT (account_id, dedupe_key) DO NOTHING ... returning id, a ranking read of the queued and failed
-- dispatches, a locking read of the ids that came back, two outcome UPDATEs that end in `returning id`, and per-pre-alert
-- reads. On pre_alerts it reads max(reference) to number the next document, upserts ... returning id, reference,
-- (xmax = 0), then locks the generated ones that have a sent dispatch and no queued one, and flips one to sent. Each is run
-- below, in the processor's own shape, as the ops desk and as the account manager (the two seats that hold dispatch):
-- RETURNING and the WHERE clause of an UPDATE are READS as far as row security is concerned, which is why a read gate can
-- break a write path that looks like it only writes.
--
-- THE SEATS are the platform's real roles:
--   rg_ops lsp_operations_manager · rg_acm lsp_account_manager · rg_owner owner · rg_mgmt lsp_management (view, manage)
--   rg_fin lsp_accounts (view) · rg_bill lsp_billing_specialist (view)
--   rg_drv lsp_driver · rg_air lsp_airport_staff · rg_dlv lsp_delivery_staff · rg_view lsp_viewer   (none of the three)
--   rg_other the owner of a DIFFERENT tenant (tenant isolation is the permissive policy, unchanged here)
--   rg_split lsp_accounts (view) on rg-ops and ONLY lsp_driver on rg-other: one person, two tenants, two answers
--   rg_ipr invoice_processor · rg_iad invoice_admin: platform audit roles that hold invoices.process (so dom125 lets them run the
--   reporting projector) and none of the notifications triple (PR group)
-- ============================================================================
BEGIN;
create extension if not exists "basejump-supabase_test_helpers";
\ir ../testlib/write_gate.sql

select plan(96);

select tests.create_supabase_user('rg_owner', 'rg_owner@test.com');
select tests.create_supabase_user('rg_acm',   'rg_acm@test.com');
select tests.create_supabase_user('rg_ops',   'rg_ops@test.com');
select tests.create_supabase_user('rg_mgmt',  'rg_mgmt@test.com');
select tests.create_supabase_user('rg_fin',   'rg_fin@test.com');
select tests.create_supabase_user('rg_bill',  'rg_bill@test.com');
select tests.create_supabase_user('rg_drv',   'rg_drv@test.com');
select tests.create_supabase_user('rg_air',   'rg_air@test.com');
select tests.create_supabase_user('rg_dlv',   'rg_dlv@test.com');
select tests.create_supabase_user('rg_view',  'rg_view@test.com');
select tests.create_supabase_user('rg_other', 'rg_other@test.com');
select tests.create_supabase_user('rg_split', 'rg_split@test.com');
select tests.create_supabase_user('rg_ipr',   'rg_ipr@test.com');
select tests.create_supabase_user('rg_iad',   'rg_iad@test.com');
set local role postgres;

select public.create_team_account('Rg Ops'::text,   tests.get_supabase_uid('rg_owner'));
select public.create_team_account('Rg Other'::text, tests.get_supabase_uid('rg_other'));
insert into public.accounts_memberships (user_id, account_id, account_role) values
  (tests.get_supabase_uid('rg_owner'), makerkit.get_account_id_by_slug('rg-ops'), 'owner'),
  (tests.get_supabase_uid('rg_acm'),   makerkit.get_account_id_by_slug('rg-ops'), 'lsp_account_manager'),
  (tests.get_supabase_uid('rg_ops'),   makerkit.get_account_id_by_slug('rg-ops'), 'lsp_operations_manager'),
  (tests.get_supabase_uid('rg_mgmt'),  makerkit.get_account_id_by_slug('rg-ops'), 'lsp_management'),
  (tests.get_supabase_uid('rg_fin'),   makerkit.get_account_id_by_slug('rg-ops'), 'lsp_accounts'),
  (tests.get_supabase_uid('rg_bill'),  makerkit.get_account_id_by_slug('rg-ops'), 'lsp_billing_specialist'),
  (tests.get_supabase_uid('rg_drv'),   makerkit.get_account_id_by_slug('rg-ops'), 'lsp_driver'),
  (tests.get_supabase_uid('rg_air'),   makerkit.get_account_id_by_slug('rg-ops'), 'lsp_airport_staff'),
  (tests.get_supabase_uid('rg_dlv'),   makerkit.get_account_id_by_slug('rg-ops'), 'lsp_delivery_staff'),
  (tests.get_supabase_uid('rg_view'),  makerkit.get_account_id_by_slug('rg-ops'), 'lsp_viewer'),
  (tests.get_supabase_uid('rg_split'), makerkit.get_account_id_by_slug('rg-ops'), 'lsp_accounts'),
  (tests.get_supabase_uid('rg_split'), makerkit.get_account_id_by_slug('rg-other'), 'lsp_driver'),
  (tests.get_supabase_uid('rg_ipr'),   makerkit.get_account_id_by_slug('rg-ops'), 'invoice_processor'),
  (tests.get_supabase_uid('rg_iad'),   makerkit.get_account_id_by_slug('rg-ops'), 'invoice_admin'),
  (tests.get_supabase_uid('rg_other'), makerkit.get_account_id_by_slug('rg-other'), 'owner')
on conflict (user_id, account_id) do nothing;

-- one domain event with its outbox row per tenant, through the real function (it is also the row the field seats are shown to
-- read in RD-05 to RD-08), one master shipment and one pre-alert document per tenant, and dispatches hanging off them. The text
-- is what a field seat must not read; rg-nd-q and rg-nd-u belong to the pre-alert, so the processor's finalise stage has a
-- document to work on once they are sent.
select public.emit_domain_event(makerkit.get_account_id_by_slug('rg-ops'), 'lr', gen_random_uuid(), 'PICKUP_COMPLETED', '{}'::jsonb, 'web', null, null);
insert into public.master_shipments (account_id, flight_number)
select makerkit.get_account_id_by_slug('rg-ops'), 'RG-101';
insert into public.pre_alerts (account_id, master_shipment_id, mawb_number, reference, rendered_subject, rendered_body)
select ms.account_id, ms.id, 'MAWB-RG-1', 'PA/26/90001', 'rg pre-alert subject', 'rg pre-alert body for the customer'
  from public.master_shipments ms where ms.account_id = makerkit.get_account_id_by_slug('rg-ops') and ms.flight_number = 'RG-101';
insert into public.notification_dispatches (account_id, outbox_id, event_id, event_type, entity_type, entity_id, channel, recipient, recipient_role, kind, dedupe_key, status, rendered_subject, rendered_body, pre_alert_id)
select e.account_id, e.id, e.id, 'PICKUP_COMPLETED', 'lr', e.entity_id, 'in_app', 'customer@example.test', 'customer', 'milestone', v.k, 'queued', 'rg subject ' || v.k, 'rg body for the customer ' || v.k,
       case when v.k in ('rg-nd-q', 'rg-nd-u') then (select pa.id from public.pre_alerts pa where pa.account_id = e.account_id and pa.mawb_number = 'MAWB-RG-1') end
  from public.domain_events e, (values ('rg-nd-q'), ('rg-nd-u'), ('rg-nd-d')) as v(k)
 where e.account_id = makerkit.get_account_id_by_slug('rg-ops');
-- the other tenant's own rows, so "3" and "1" for the seats above are also statements that the other tenant's rows are not among them
select public.emit_domain_event(makerkit.get_account_id_by_slug('rg-other'), 'lr', gen_random_uuid(), 'PICKUP_COMPLETED', '{}'::jsonb, 'web', null, null);
insert into public.master_shipments (account_id, flight_number)
select makerkit.get_account_id_by_slug('rg-other'), 'RG-201';
insert into public.pre_alerts (account_id, master_shipment_id, mawb_number, reference, rendered_subject, rendered_body)
select ms.account_id, ms.id, 'MAWB-RG-O', 'PA/26/90001', 'other pre-alert subject', 'other pre-alert body'
  from public.master_shipments ms where ms.account_id = makerkit.get_account_id_by_slug('rg-other') and ms.flight_number = 'RG-201';
insert into public.notification_dispatches (account_id, outbox_id, event_id, event_type, entity_type, entity_id, channel, recipient, recipient_role, kind, dedupe_key, status, rendered_subject, rendered_body)
select e.account_id, e.id, e.id, 'PICKUP_COMPLETED', 'lr', e.entity_id, 'in_app', 'other@example.test', 'customer', 'milestone', 'rg-nd-other', 'queued', 'other subject', 'other body'
  from public.domain_events e where e.account_id = makerkit.get_account_id_by_slug('rg-other');

-- ═════════ RD · notification_dispatches, reading: GATE for the refusals, CONTROL for the admitted seats and the other tenant ═════════
-- Each statement counts only one tenant's rows, so a seat's answer is about the policy and not about the other tenant.
insert into trz_wg_cases (id, seat, expect, stmt, note) values
  ('RD-01', 'rg_drv',   'rows:1', $$select count(*) from public.notification_dispatches where account_id = makerkit.get_account_id_by_slug('rg-ops') having count(*) = 0$$, 'GATE: a driver (lsp_driver) reads ZERO dispatches of its own tenant (the statement returns its one row only when the count is 0)'),
  ('RD-02', 'rg_air',   'rows:1', $$select count(*) from public.notification_dispatches where account_id = makerkit.get_account_id_by_slug('rg-ops') having count(*) = 0$$, 'GATE: the airport team (lsp_airport_staff) reads ZERO'),
  ('RD-03', 'rg_dlv',   'rows:1', $$select count(*) from public.notification_dispatches where account_id = makerkit.get_account_id_by_slug('rg-ops') having count(*) = 0$$, 'GATE: the delivery team (lsp_delivery_staff) reads ZERO'),
  ('RD-04', 'rg_view',  'rows:1', $$select count(*) from public.notification_dispatches where account_id = makerkit.get_account_id_by_slug('rg-ops') having count(*) = 0$$, 'GATE: a read-only seat (lsp_viewer) reads ZERO'),
  ('RD-05', 'rg_drv',   'rows:1', $$select count(*) from public.domain_events where account_id = makerkit.get_account_id_by_slug('rg-ops') having count(*) >= 1$$, 'CONTROL for RD-01: the same driver reads this tenant''s domain_events row, so it is a live member and the zero above is the gate'),
  ('RD-06', 'rg_air',   'rows:1', $$select count(*) from public.domain_events where account_id = makerkit.get_account_id_by_slug('rg-ops') having count(*) >= 1$$, 'CONTROL for RD-02: the airport team reads this tenant''s domain_events row'),
  ('RD-07', 'rg_dlv',   'rows:1', $$select count(*) from public.domain_events where account_id = makerkit.get_account_id_by_slug('rg-ops') having count(*) >= 1$$, 'CONTROL for RD-03: the delivery team reads this tenant''s domain_events row'),
  ('RD-08', 'rg_view',  'rows:1', $$select count(*) from public.domain_events where account_id = makerkit.get_account_id_by_slug('rg-ops') having count(*) >= 1$$, 'CONTROL for RD-04: the read-only seat reads this tenant''s domain_events row'),
  ('RD-09', 'rg_ops',   'rows:1', $$select count(*) from public.notification_dispatches where account_id = makerkit.get_account_id_by_slug('rg-ops') having count(*) = 3$$, 'CONTROL: the ops desk (view, manage, dispatch) reads all THREE'),
  ('RD-10', 'rg_acm',   'rows:1', $$select count(*) from public.notification_dispatches where account_id = makerkit.get_account_id_by_slug('rg-ops') having count(*) = 3$$, 'CONTROL: the account manager reads all three'),
  ('RD-11', 'rg_owner', 'rows:1', $$select count(*) from public.notification_dispatches where account_id = makerkit.get_account_id_by_slug('rg-ops') having count(*) = 3$$, 'CONTROL: the owner reads all three'),
  ('RD-12', 'rg_mgmt',  'rows:1', $$select count(*) from public.notification_dispatches where account_id = makerkit.get_account_id_by_slug('rg-ops') having count(*) = 3$$, 'CONTROL: the management seat (view, manage; no dispatch) reads all three'),
  ('RD-13', 'rg_fin',   'rows:1', $$select count(*) from public.notification_dispatches where account_id = makerkit.get_account_id_by_slug('rg-ops') having count(*) = 3$$, 'CONTROL: the accounts seat (view only) reads all three'),
  ('RD-14', 'rg_bill',  'rows:1', $$select count(*) from public.notification_dispatches where account_id = makerkit.get_account_id_by_slug('rg-ops') having count(*) = 3$$, 'CONTROL: the billing specialist (view only) reads all three'),
  ('RD-15', 'rg_split', 'rows:1', $$select count(*) from public.notification_dispatches where account_id = makerkit.get_account_id_by_slug('rg-ops') having count(*) = 3$$, 'CONTROL: one person, two tenants: holding notifications.view on rg-ops it reads all three of rg-ops'),
  ('RD-16', 'rg_split', 'rows:1', $$select count(*) from public.notification_dispatches where account_id = makerkit.get_account_id_by_slug('rg-other') having count(*) = 0$$, 'GATE: the same person, holding only lsp_driver on rg-other, reads ZERO of rg-other''s dispatch (the permission is asked per account)'),
  ('RD-17', 'rg_split', 'rows:1', $$select count(*) from public.domain_events where account_id = makerkit.get_account_id_by_slug('rg-other') having count(*) >= 1$$, 'CONTROL for RD-16: and it is a live member of rg-other, reading its domain_events row'),
  ('RD-18', 'rg_other', 'rows:1', $$select count(*) from public.notification_dispatches where account_id = makerkit.get_account_id_by_slug('rg-ops') having count(*) = 0$$, 'CONTROL (not the gate: tenant isolation is dom021''s permissive policy and passes with the gate dropped): another tenant''s owner reads none of this tenant''s dispatches'),
  ('RD-19', 'rg_other', 'rows:1', $$select count(*) from public.notification_dispatches where account_id = makerkit.get_account_id_by_slug('rg-other') having count(*) = 1$$, 'CONTROL for RD-18: and reads its own one'),
  ('RD-20', 'rg_drv',   'rows:0', $$select rendered_subject, rendered_body, recipient from public.notification_dispatches$$, 'GATE: the text itself: a driver selecting the rendered subject, body and recipient gets no row from any tenant (its control is RD-09, the same columns for the ops desk)'),
  ('RD-21', 'rg_ops',   'rows:3', $$select rendered_subject, rendered_body, recipient from public.notification_dispatches where account_id = makerkit.get_account_id_by_slug('rg-ops')$$, 'CONTROL for RD-20: the ops desk selecting the same three columns gets the three rows');
select * from trz_wg.run('RD-');

-- ═════════ PA · pre_alerts, reading: the same triple, the same controls ═════════
insert into trz_wg_cases (id, seat, expect, stmt, note) values
  ('PA-01', 'rg_drv',   'rows:1', $$select count(*) from public.pre_alerts where account_id = makerkit.get_account_id_by_slug('rg-ops') having count(*) = 0$$, 'GATE: a driver reads ZERO pre-alert documents of its own tenant (live member: RD-05)'),
  ('PA-02', 'rg_air',   'rows:1', $$select count(*) from public.pre_alerts where account_id = makerkit.get_account_id_by_slug('rg-ops') having count(*) = 0$$, 'GATE: the airport team reads ZERO (live member: RD-06)'),
  ('PA-03', 'rg_dlv',   'rows:1', $$select count(*) from public.pre_alerts where account_id = makerkit.get_account_id_by_slug('rg-ops') having count(*) = 0$$, 'GATE: the delivery team reads ZERO (live member: RD-07)'),
  ('PA-04', 'rg_view',  'rows:1', $$select count(*) from public.pre_alerts where account_id = makerkit.get_account_id_by_slug('rg-ops') having count(*) = 0$$, 'GATE: a read-only seat reads ZERO (live member: RD-08)'),
  ('PA-05', 'rg_drv',   'rows:0', $$select rendered_subject, rendered_body from public.pre_alerts$$, 'GATE: the text itself: a driver selecting the rendered subject and body of the pre-alert gets no row from any tenant (the GET /svc/pre-alerts and GET /ops/masters/<id> shape)'),
  ('PA-06', 'rg_ops',   'rows:1', $$select rendered_subject, rendered_body from public.pre_alerts where account_id = makerkit.get_account_id_by_slug('rg-ops')$$, 'CONTROL for PA-05: the ops desk selecting the same two columns gets the document'),
  ('PA-07', 'rg_acm',   'rows:1', $$select count(*) from public.pre_alerts where account_id = makerkit.get_account_id_by_slug('rg-ops') having count(*) = 1$$, 'CONTROL: the account manager reads the document'),
  ('PA-08', 'rg_owner', 'rows:1', $$select count(*) from public.pre_alerts where account_id = makerkit.get_account_id_by_slug('rg-ops') having count(*) = 1$$, 'CONTROL: the owner reads it'),
  ('PA-09', 'rg_mgmt',  'rows:1', $$select count(*) from public.pre_alerts where account_id = makerkit.get_account_id_by_slug('rg-ops') having count(*) = 1$$, 'CONTROL: the management seat (view, manage) reads it'),
  ('PA-10', 'rg_fin',   'rows:1', $$select count(*) from public.pre_alerts where account_id = makerkit.get_account_id_by_slug('rg-ops') having count(*) = 1$$, 'CONTROL: the accounts seat (view only) reads it'),
  ('PA-11', 'rg_bill',  'rows:1', $$select count(*) from public.pre_alerts where account_id = makerkit.get_account_id_by_slug('rg-ops') having count(*) = 1$$, 'CONTROL: the billing specialist (view only) reads it'),
  ('PA-12', 'rg_split', 'rows:1', $$select count(*) from public.pre_alerts where account_id = makerkit.get_account_id_by_slug('rg-ops') having count(*) = 1$$, 'CONTROL: one person, two tenants: it reads rg-ops''s document through notifications.view'),
  ('PA-13', 'rg_split', 'rows:1', $$select count(*) from public.pre_alerts where account_id = makerkit.get_account_id_by_slug('rg-other') having count(*) = 0$$, 'GATE: and reads ZERO of rg-other''s, where it is only a driver (live member: RD-17; the document exists: PA-14)'),
  ('PA-14', 'rg_other', 'rows:1', $$select count(*) from public.pre_alerts where account_id = makerkit.get_account_id_by_slug('rg-other') having count(*) = 1$$, 'CONTROL for PA-13: rg-other''s owner reads rg-other''s one document'),
  ('PA-15', 'rg_other', 'rows:1', $$select count(*) from public.pre_alerts where account_id = makerkit.get_account_id_by_slug('rg-ops') having count(*) = 0$$, 'CONTROL (not the gate: tenant isolation passes with the gate dropped): another tenant''s owner reads none of rg-ops''s documents');
select * from trz_wg.run('PA-');

-- ═════════ OB · notification_dispatches: the outbox path still works for the seats that hold dispatch (CONTROL: passes with or without the gate) ═════════
-- These do not prove the gate. They prove it breaks nothing the processor does: each is the processor's own statement shape,
-- including the `returning id` that insertDispatch ends in (RETURNING is checked against the SELECT policy).
insert into trz_wg_cases (id, seat, expect, stmt, note) values
  ('OB-01', 'rg_ops', 'rows:1', $$insert into public.notification_dispatches (account_id, outbox_id, event_id, event_type, entity_type, entity_id, channel, recipient, recipient_role, kind, dedupe_key, rendered_subject, rendered_body)
select e.account_id, e.id, e.id, 'PICKUP_COMPLETED', 'lr', e.entity_id, 'in_app', 'customer@example.test', 'customer', 'milestone', 'rg-nd-new', 'probe', 'probe'
  from public.domain_events e where e.account_id = makerkit.get_account_id_by_slug('rg-ops') and e.event_type = 'PICKUP_COMPLETED' limit 1
on conflict (account_id, dedupe_key) do nothing
returning id$$, 'CONTROL: the ops desk ADMITTED: the route stage inserts a dispatch (ON CONFLICT DO NOTHING ... returning id, the processor''s own statement)'),
  ('OB-02', 'rg_ops', 'rows:0', $$insert into public.notification_dispatches (account_id, outbox_id, event_id, event_type, entity_type, entity_id, channel, recipient, recipient_role, kind, dedupe_key, rendered_subject, rendered_body)
select e.account_id, e.id, e.id, 'PICKUP_COMPLETED', 'lr', e.entity_id, 'in_app', 'customer@example.test', 'customer', 'milestone', 'rg-nd-new', 'probe', 'probe'
  from public.domain_events e where e.account_id = makerkit.get_account_id_by_slug('rg-ops') and e.event_type = 'PICKUP_COMPLETED' limit 1
on conflict (account_id, dedupe_key) do nothing
returning id$$, 'CONTROL: and the same insert a second time returns nothing: dedupe still holds, so the processor stays idempotent'),
  ('OB-03', 'rg_ops', 'rows:1', $$select id from public.notification_dispatches where status in ('queued','failed') and dedupe_key = 'rg-nd-q' for update$$, 'CONTROL: the ops desk ADMITTED: the send pass''s locking read of a queued dispatch finds it'),
  ('OB-04', 'rg_ops', 'rows:1', $$update public.notification_dispatches set status = 'sent', sent_at = now(), attempts = attempts + 1, provider = 'in_app', error = null, last_modified = now() where dedupe_key = 'rg-nd-u' and status in ('queued','failed') returning id$$, 'CONTROL: the ops desk ADMITTED: the sent outcome UPDATE ... returning id changes and returns its one row'),
  ('OB-05', 'rg_acm', 'rows:1', $$update public.notification_dispatches set status = 'failed', attempts = attempts + 1, provider = 'in_app', error = 'probe', last_modified = now() where dedupe_key = 'rg-nd-q' and status in ('queued','failed') returning id$$, 'CONTROL: the account manager ADMITTED: the failed outcome UPDATE ... returning id changes and returns its one row'),
  ('OB-06', 'rg_acm', 'rows:1', $$select d.id from public.notification_dispatches d where d.status = 'sent' and d.dedupe_key = 'rg-nd-u'$$, 'CONTROL: the account manager ADMITTED: the finalise stage reads the dispatches that were sent'),
  ('OB-07', 'rg_ops', 'rows:1', $$delete from public.notification_dispatches where dedupe_key = 'rg-nd-d' returning id$$, 'CONTROL: the ops desk ADMITTED: delete ... returning still works (dom124, unchanged)'),
  ('OB-08', 'rg_drv', 'refused', $$insert into public.notification_dispatches (account_id, outbox_id, event_id, event_type, entity_type, entity_id, channel, recipient, recipient_role, kind, dedupe_key, rendered_subject, rendered_body)
select e.account_id, e.id, e.id, 'PICKUP_COMPLETED', 'lr', e.entity_id, 'in_app', 'customer@example.test', 'customer', 'milestone', 'rg-nd-drv', 'probe', 'probe'
  from public.domain_events e where e.account_id = makerkit.get_account_id_by_slug('rg-ops') limit 1$$, 'CONTROL (dom124, passes with the gate dropped): a driver is still REFUSED the insert'),
  ('OB-09', 'rg_drv', 'rows:0', $$update public.notification_dispatches set rendered_body = 'rewritten' where account_id = makerkit.get_account_id_by_slug('rg-ops')$$, 'CONTROL (dom124): a driver''s UPDATE still touches nothing'),
  ('OB-10', 'rg_drv', 'rows:0', $$delete from public.notification_dispatches where account_id = makerkit.get_account_id_by_slug('rg-ops') returning id$$, 'CONTROL (dom124): a driver''s DELETE still touches nothing');
select * from trz_wg.run('OB-');

-- ═════════ OP · pre_alerts: the outbox path still works (CONTROL), and the numbering read shows what the gate takes away (GATE) ═════════
-- OP-02 depends on the gate and OP-01 is its control: the next document number is max(reference) + 1 read as the seat, so a seat
-- that could not read the documents would number from 1. The ops desk reads 90001 and numbers 90002; a driver, were it ever the
-- seat, would read nothing. The processor runs as dispatch seats, which read, so OP-01 is the line that matters to it.
insert into trz_wg_cases (id, seat, expect, stmt, note) values
  ('OP-01', 'rg_ops', 'rows:1', $$select s.seq from (select coalesce(max(nullif(split_part(reference, '/', 3), '')::int), 0) + 1 as seq from public.pre_alerts where reference like 'PA/26/%') s where s.seq = 90002$$, 'CONTROL for OP-02: the ops desk numbers the next document 90002 (the route stage''s max(reference) read sees the existing one)'),
  ('OP-02', 'rg_drv', 'rows:1', $$select s.seq from (select coalesce(max(nullif(split_part(reference, '/', 3), '')::int), 0) + 1 as seq from public.pre_alerts where reference like 'PA/26/%') s where s.seq = 1$$, 'GATE: a driver reads no document, so the same read would number from 1; the processor never runs as a seat like this'),
  ('OP-03', 'rg_ops', 'rows:1', $$insert into public.pre_alerts (account_id, master_shipment_id, mawb_number, reference, house_record_ids, source_event_ids, correlation_id, rendered_subject, rendered_body)
select ms.account_id, ms.id, 'MAWB-RG-1B', 'PA/26/90002', '{}'::uuid[], '{}'::bigint[], null, 'probe', 'probe'
  from public.master_shipments ms where ms.account_id = makerkit.get_account_id_by_slug('rg-ops') and ms.flight_number = 'RG-101'
on conflict (account_id, master_shipment_id, mawb_number)
do update set source_event_ids = (select array(select distinct e from unnest(public.pre_alerts.source_event_ids || excluded.source_event_ids) as t(e) order by e)),
              last_modified = now()
returning id, reference, (xmax = 0) as inserted$$, 'CONTROL: the ops desk ADMITTED: the route stage upserts the document and gets id, reference and inserted back (the processor''s own statement)'),
  ('OP-04', 'rg_ops', 'rows:1', $$insert into public.pre_alerts (account_id, master_shipment_id, mawb_number, reference, house_record_ids, source_event_ids, correlation_id, rendered_subject, rendered_body)
select ms.account_id, ms.id, 'MAWB-RG-1B', 'PA/26/90002', '{}'::uuid[], '{}'::bigint[], null, 'probe', 'probe'
  from public.master_shipments ms where ms.account_id = makerkit.get_account_id_by_slug('rg-ops') and ms.flight_number = 'RG-101'
on conflict (account_id, master_shipment_id, mawb_number)
do update set source_event_ids = (select array(select distinct e from unnest(public.pre_alerts.source_event_ids || excluded.source_event_ids) as t(e) order by e)),
              last_modified = now()
returning id, reference, (xmax = 0) as inserted$$, 'CONTROL: and the same upsert again takes the conflict arm and still returns its row (the existing row is read through the SELECT policy)'),
  ('OP-05', 'rg_ops', 'rows:1', $$select pa.id from public.pre_alerts pa
 where pa.status = 'generated'
   and exists (select 1 from public.notification_dispatches d where d.pre_alert_id = pa.id and d.status = 'sent')
   and not exists (select 1 from public.notification_dispatches d where d.pre_alert_id = pa.id and d.status = 'queued')
 for update skip locked$$, 'CONTROL: the ops desk ADMITTED: the finalise stage finds the one document whose dispatches were sent (OB-04, OB-05 made it ready) and locks it'),
  ('OP-06', 'rg_acm', 'rows:1', $$update public.pre_alerts set status = 'sent', sent_at = now(), last_modified = now() where mawb_number = 'MAWB-RG-1' and status = 'generated' returning id$$, 'CONTROL: the account manager ADMITTED: the flip to sent ... returning id changes and returns its one row'),
  ('OP-07', 'rg_ops', 'rows:0', $$update public.pre_alerts set status = 'sent', sent_at = now(), last_modified = now() where mawb_number = 'MAWB-RG-1' and status = 'generated' returning id$$, 'CONTROL: and a second finaliser finds nothing left to flip (the processor reads that as "raced" and emits no second event)'),
  ('OP-08', 'rg_drv', 'rows:0', $$update public.pre_alerts set status = 'generated', sent_at = null where account_id = makerkit.get_account_id_by_slug('rg-ops') returning id$$, 'CONTROL (dom124): a driver''s UPDATE of the document still touches nothing'),
  ('OP-09', 'rg_drv', 'rows:0', $$delete from public.pre_alerts where account_id = makerkit.get_account_id_by_slug('rg-ops') returning id$$, 'CONTROL (dom124): a driver''s DELETE of the document still touches nothing');
select * from trz_wg.run('OP-');

-- ═════════ ST · the policies are what is claimed, and nothing that was there is gone ═════════
select is((select count(*)::int from pg_policies
            where schemaname = 'public' and tablename = 'notification_dispatches' and policyname = 'notification_dispatches_read_gated'
              and permissive = 'RESTRICTIVE' and cmd = 'SELECT' and roles = '{authenticated}'), 1,
  'ST-01: GATE: ONE restrictive SELECT policy named notification_dispatches_read_gated, to authenticated');
select is((select count(*)::int from pg_policies
            where schemaname = 'public' and tablename = 'pre_alerts' and policyname = 'pre_alerts_read_gated'
              and permissive = 'RESTRICTIVE' and cmd = 'SELECT' and roles = '{authenticated}'), 1,
  'ST-02: GATE: ONE restrictive SELECT policy named pre_alerts_read_gated, to authenticated');
select is((select array_agg(distinct m[1] collate "C" order by m[1] collate "C")
             from regexp_matches(pg_get_functiondef('public.trz_may_read_message_text(uuid)'::regprocedure), '''([a-z_]+\.[a-z_]+)''', 'g') as m),
  array['notifications.dispatch','notifications.manage','notifications.view'],
  'ST-03: GATE: the permission set the two read policies ask, written once in trz_may_read_message_text, is exactly the notifications triple, no analytics.view or settings.manage riding along');
select is((select count(*)::int from pg_policies
            where schemaname = 'public' and tablename in ('notification_dispatches', 'pre_alerts') and policyname like '%\_read\_gated' and qual like '%trz_may_read_message_text(%'), 2,
  'ST-04: GATE: and both read policies ask that one helper, so the two cannot drift apart');
select is((select count(*)::int from pg_proc p
            where p.oid = 'public.trz_may_read_message_text(uuid)'::regprocedure and not p.prosecdef
              and pg_get_functiondef(p.oid) like '%public.trz_may_see(p_account,%'), 1,
  'ST-05: GATE: and the helper is SECURITY INVOKER and asks public.trz_may_see, the helper every other gate in this lane asks (the personal-account clause included)');
select is((select count(*)::int from pg_policies
            where schemaname = 'public' and tablename = 'notification_dispatches' and permissive = 'PERMISSIVE'), 4,
  'ST-06: CONTROL: the four permissive tenant-isolation policies of notification_dispatches are all still there; the read gate replaces none');
select is((select count(*)::int from pg_policies
            where schemaname = 'public' and tablename = 'pre_alerts' and permissive = 'PERMISSIVE'), 4,
  'ST-07: CONTROL: and the four of pre_alerts');
select is((select count(*)::int from pg_policies
            where schemaname = 'public' and tablename in ('notification_dispatches', 'pre_alerts') and policyname like '%\_write\_gate\_%'), 6,
  'ST-08: CONTROL: and dom124''s three write gates on each table are untouched');
select is((select count(*)::int from pg_class where oid in ('public.notification_dispatches'::regclass, 'public.pre_alerts'::regclass) and relrowsecurity), 2,
  'ST-09: CONTROL: row security is on for both');
-- The restrictive SELECT policies of the two tables are pinned BY NAME and not counted: this suite's own gate is exactly one of them per table
-- (counted in ST-01 and ST-02), and the others are policies that other migrations add to the same tables as they land (the outside-party
-- containment policies of dom150 are the two besides ours today). A count here went stale the day dom150 landed (2 became 4); a named list
-- fails on a change too, but says which policy moved, and a new restrictive read policy is a decision somebody should see.
select is((select array_agg(policyname::text order by policyname collate "C") from pg_policies
            where schemaname = 'public' and tablename in ('notification_dispatches', 'pre_alerts') and cmd = 'SELECT' and permissive = 'RESTRICTIVE'),
  array['notification_dispatches_outside_party_select', 'notification_dispatches_read_gated', 'pre_alerts_outside_party_select', 'pre_alerts_read_gated'],
  'ST-10: GATE: the restrictive read policies of the two tables are exactly the four named here, our read_gated one and the outside-party containment one on each table');

-- ═════════ PR · the reporting projector run by a seat that cannot read pre_alerts keeps the stored pre-alert columns ═════════
-- invoice_processor and invoice_admin hold invoices.process (dom125 admits them to rpt_refresh_reporting_projection, which runs as the
-- caller) and none of the triple, so inside rpt_project_shipment (latest definition dom133) their pre_alerts lateral reads NOTHING. Without the trigger the
-- upsert then overwrites pre_alert_reference, pre_alert_status and pre_alert_sent_at with null on every fact of the tenant. The fact is
-- first set to the literal 'STALE' (as postgres, which the trigger does not touch), so that "kept" cannot be mistaken for "recomputed
-- to the same value"; the seats with the triple are the CONTROL that the same refresh still recomputes it from the documents.
insert into public.house_records (account_id, lr_number, consignor_name, consignee_name, master_shipment_id)
select ms.account_id, 'RG/LR/1', 'rg consignor', 'rg consignee', ms.id
  from public.master_shipments ms where ms.account_id = makerkit.get_account_id_by_slug('rg-ops') and ms.flight_number = 'RG-101';
select public.rpt_project_shipment(h.account_id, h.id) from public.house_records h where h.lr_number = 'RG/LR/1';
select isnt((select pre_alert_reference from public.rpt_shipment_facts where lr_number = 'RG/LR/1'), null,
  'PR-01: CONTROL: the service role (postgres, not subject to the policies) projects the real pre-alert reference onto the fact');
update public.rpt_shipment_facts set pre_alert_reference = 'STALE', pre_alert_status = 'stale', pre_alert_sent_at = '2001-01-01 00:00+00', consignor_name = 'TAMPERED' where lr_number = 'RG/LR/1';

select makerkit.authenticate_as('rg_ipr');
select is((select count(*)::int from public.pre_alerts), 0,
  'PR-02: PREMISE: an invoice_processor seat reads ZERO pre_alerts, so the projection it runs has nothing to read there');
select lives_ok($$select public.rpt_refresh_reporting_projection(makerkit.get_account_id_by_slug('rg-ops'))$$,
  'PR-03: CONTROL: the invoice_processor seat is admitted to the projector and it runs to the end (dom125)');
set local role postgres;
select is((select consignor_name from public.rpt_shipment_facts where lr_number = 'RG/LR/1'), 'rg consignor',
  'PR-04: CONTROL: the refresh really re-projected this fact (a tampered consignor_name is rewritten from the LR), so what follows is not an untouched row');
select is((select pre_alert_reference = 'STALE' and pre_alert_status = 'stale' and pre_alert_sent_at = '2001-01-01 00:00+00'::timestamptz from public.rpt_shipment_facts where lr_number = 'RG/LR/1'),
  true,
  'PR-05: GATE: after the invoice_processor refresh the stored pre_alert_reference, status and sent_at are exactly what they were (not null)');

update public.rpt_shipment_facts set pre_alert_reference = 'STALE', pre_alert_status = 'stale', pre_alert_sent_at = '2001-01-01 00:00+00', consignor_name = 'TAMPERED' where lr_number = 'RG/LR/1';
select makerkit.authenticate_as('rg_iad');
select is((select count(*)::int from public.pre_alerts), 0, 'PR-06: PREMISE: and an invoice_admin seat reads ZERO pre_alerts');
select lives_ok($$select public.rpt_refresh_reporting_projection(makerkit.get_account_id_by_slug('rg-ops'))$$, 'PR-07: CONTROL: the invoice_admin seat is admitted to the projector too');
set local role postgres;
select is((select pre_alert_reference = 'STALE' and pre_alert_status = 'stale' and pre_alert_sent_at = '2001-01-01 00:00+00'::timestamptz from public.rpt_shipment_facts where lr_number = 'RG/LR/1'),
  true,
  'PR-08: GATE: after the invoice_admin refresh the stored pre-alert columns are kept as well');
select is((select consignor_name from public.rpt_shipment_facts where lr_number = 'RG/LR/1'), 'rg consignor',
  'PR-08b: CONTROL: and that refresh re-projected the fact as well');

select makerkit.authenticate_as('rg_ops');
select lives_ok($$select public.rpt_refresh_reporting_projection(makerkit.get_account_id_by_slug('rg-ops'))$$, 'PR-09: CONTROL: the ops desk (holds the triple) refreshes the projection');
set local role postgres;
select is((select pre_alert_reference is not null and pre_alert_reference <> 'STALE' and pre_alert_status <> 'stale' from public.rpt_shipment_facts where lr_number = 'RG/LR/1'), true,
  'PR-10: CONTROL: and the same refresh recomputes the columns from the documents, so the trigger does not freeze them for a seat that can read');
update public.rpt_shipment_facts set pre_alert_reference = 'STALE', pre_alert_status = 'stale' where lr_number = 'RG/LR/1';
select public.rpt_project_shipment(h.account_id, h.id) from public.house_records h where h.lr_number = 'RG/LR/1';
select is((select pre_alert_reference <> 'STALE' from public.rpt_shipment_facts where lr_number = 'RG/LR/1'), true,
  'PR-11: CONTROL: and the service role still recomputes them (the trigger acts only for an authenticated session)');

-- PR-12 to PR-16 · the other ways in. A seat without the triple must not WRITE the three columns either: not by deleting its fact rows
-- and re-projecting them, not by inserting a row with forged values, and not by moving a row to its own personal account (where the
-- seat passes trz_may_see by the personal-account clause) while setting forged values in the same UPDATE.
create temp table pr_ids (tag text primary key, id uuid);
update public.rpt_shipment_facts set pre_alert_reference = 'STALE', pre_alert_status = 'stale', pre_alert_sent_at = '2001-01-01 00:00+00' where lr_number = 'RG/LR/1';
insert into pr_ids select 'before', id from public.rpt_shipment_facts where lr_number = 'RG/LR/1';
select makerkit.authenticate_as('rg_ipr');
delete from public.rpt_shipment_facts where lr_number = 'RG/LR/1';
select lives_ok($$select public.rpt_refresh_reporting_projection(makerkit.get_account_id_by_slug('rg-ops'))$$, 'PR-12: CONTROL: the invoice_processor seat deletes its fact row and re-projects it');
set local role postgres;
select is((select (f.id <> (select id from pr_ids where tag = 'before')) and f.pre_alert_reference is null and f.pre_alert_status is null and f.pre_alert_sent_at is null and f.consignor_name = 'rg consignor'
             from public.rpt_shipment_facts f where f.lr_number = 'RG/LR/1'), true,
  'PR-13: the fact is a NEW row (the delete happened) and the re-projection by that seat left the three columns null: nothing forged, nothing read');
select makerkit.authenticate_as('rg_ipr');
insert into public.rpt_shipment_facts (account_id, source_house_record_id, lr_number, source_created_at, created_date_ist, mode, status, is_open, pre_alert_reference, pre_alert_status, pre_alert_sent_at)
select makerkit.get_account_id_by_slug('rg-ops'), gen_random_uuid(), 'RG/FORGED', now(), current_date, 'air_a2a', 'draft', true, 'FORGED', 'forged', '2002-02-02 00:00+00';
set local role postgres;
select is((select count(*)::int || '/' || count(*) filter (where pre_alert_reference is null and pre_alert_status is null and pre_alert_sent_at is null)::int
             from public.rpt_shipment_facts where lr_number = 'RG/FORGED'), '1/1',
  'PR-14: GATE: a row the invoice_processor seat INSERTS with forged pre-alert values is stored with all three null');
update public.rpt_shipment_facts set pre_alert_reference = 'STALE', pre_alert_status = 'stale', pre_alert_sent_at = '2001-01-01 00:00+00' where lr_number = 'RG/LR/1';
select makerkit.authenticate_as('rg_ipr');
update public.rpt_shipment_facts set account_id = tests.get_supabase_uid('rg_ipr'), pre_alert_reference = 'FORGED', pre_alert_status = 'forged', pre_alert_sent_at = '2003-03-03 00:00+00' where lr_number = 'RG/LR/1';
set local role postgres;
select is((select account_id = tests.get_supabase_uid('rg_ipr') from public.rpt_shipment_facts where lr_number = 'RG/LR/1'), true,
  'PR-15: PREMISE: the UPDATE really moved the row to the seat''s own personal account (so PR-16 is not vacuous)');
select is((select pre_alert_reference = 'STALE' and pre_alert_status = 'stale' and pre_alert_sent_at = '2001-01-01 00:00+00'::timestamptz from public.rpt_shipment_facts where lr_number = 'RG/LR/1'), true,
  'PR-16: GATE: and the forged pre-alert values set in the same UPDATE did not get through (the triple is asked of the OLD account)');

-- PR-17 · a role UNDER authenticated. The read policies are `to authenticated`, which applies to every role that has authenticated's
-- privileges, so a session running as such a role is subject to the gate (it reads zero pre_alerts without the triple) and must be subject
-- to the trigger as well. The trigger once tested `current_user = 'authenticated'`, which left this session unguarded. The role is created
-- here, inside the suite's transaction, as a member of authenticated; the JWT claims are rg_ipr's (an invoice_processor seat, none of the
-- triple), and the session then switches to the member role, so auth.uid() is rg_ipr and current_user is not 'authenticated'.
create role rg_under_auth nologin in role authenticated;
update public.rpt_shipment_facts set pre_alert_reference = 'STALE', pre_alert_status = 'stale', pre_alert_sent_at = '2001-01-01 00:00+00' where lr_number = 'RG/FORGED';
select makerkit.authenticate_as('rg_ipr');
set local role rg_under_auth;
select is((select count(*)::int from public.pre_alerts)::text || '/' || (current_user <> 'authenticated')::text, '0/true',
  'PR-17a: PREMISE: the session under authenticated is subject to the read gate (zero pre_alerts) and its current_user is not authenticated');
do $$ declare n int; begin
  update public.rpt_shipment_facts set pre_alert_reference = 'FORGED2', pre_alert_status = 'forged', pre_alert_sent_at = '2004-04-04 00:00+00' where lr_number = 'RG/FORGED';
  get diagnostics n = row_count;
  perform set_config('rg.pr17_rows', n::text, true);
end $$;
set local role postgres;
select is(current_setting('rg.pr17_rows')::int, 1,
  'PR-17b: PREMISE: the UPDATE by the member role reached its one row (so PR-17c is not vacuous)');
select is((select pre_alert_reference = 'STALE' and pre_alert_status = 'stale' and pre_alert_sent_at = '2001-01-01 00:00+00'::timestamptz from public.rpt_shipment_facts where lr_number = 'RG/FORGED'), true,
  'PR-17c: GATE: and the forged pre-alert values written by the role under authenticated did not get through');

-- ═════════ ST (trigger) ═════════
select is((select count(*)::int from pg_trigger t where t.tgrelid = 'public.rpt_shipment_facts'::regclass and t.tgname = 'rpt_shipment_facts_keep_pre_alert'
              and not t.tgisinternal and t.tgenabled = 'O' and (t.tgtype & 2) = 2 and (t.tgtype & 4) = 4 and (t.tgtype & 16) = 16 and (t.tgtype & 1) = 1), 1,
  'ST-11: GATE: ONE enabled BEFORE INSERT OR UPDATE row trigger, rpt_shipment_facts_keep_pre_alert, on rpt_shipment_facts');
select is((select p.prosecdef from pg_proc p where p.oid = 'public.rpt_keep_pre_alert_columns()'::regprocedure), false,
  'ST-12: GATE: its function is SECURITY INVOKER, so it asks the question as the caller and widens no read');

-- ═════════ CN · the census: every table or view holding message text is gated, closed or named, and one that is not is flagged ═════════
-- Nothing is listed by hand to FIND a relation. The relations are the ones the catalogue says have a column named rendered_subject,
-- rendered_body, recipient, template_variables, template_data, subject, body_text, body_html, message, email_body, payload, body,
-- title, email_subject, email_sent_to, sender or headers (and email_attachments, which has none of those and hangs off incoming_emails),
-- and a relation nobody thought about fails by name the day it is added. The same device as the money census in
-- pltNegativePaths.integration.test.ts (section 6), in SQL so it runs here and in the clean room's pgTAP step.
-- Each relation is then one of three things:
--   GATED  a TABLE with a restrictive SELECT policy that applies to authenticated or public (polroles is read: a restrictive policy
--          `to service_role` that carries the triple's text does not count) and asks the notifications triple, either by writing
--          trz_may_see with the three permissions in the policy or by calling trz_may_read_message_text, the one helper of this file
--          that does (ST-03 pins what the helper asks).
--          A VIEW is never GATED: whether a security_invoker view is safe depends on its base tables, so every view that holds such
--          a column is NAMED, with the table it reads.
--   CLOSED row security is on and no policy admits any role but service_role, so a signed-in seat reads nothing.
--   NAMED  a relation that is neither, listed below with the exact reason. Adding to this list is a decision, which is the point of it.
-- NAMED, and none of it gated here (platform tables, the owner's decision). The smallest follow-up for each is in the PR report.
--   incoming_emails           PLATFORM inbound-mail schema (recipient, sender, subject, body_text, body_html, headers). ONE `for all`
--                             policy to public, has_role_on_account(account_id): any member, a driver included, can READ, UPDATE
--                             and DELETE inbound mail text.
--   email_attachments         PLATFORM, child of incoming_emails (file_name, storage_path): ONE `for all` policy to public through the
--                             parent row's has_role_on_account, so the same members read, update and delete the attachment records.
--   shipment_email_imports    PLATFORM (sender): select to authenticated, has_role_on_account(account_id): any member reads the sender
--                             address of every imported shipment email.
--   usage_email_log           PLATFORM subscription-usage emails (email_subject, email_sent_to, email_body): select to authenticated for
--                             the account's primary owner and EVERY member of the account.
--   usage_email_sequences     PLATFORM (email_subject): one `for all` policy to authenticated, is_super_admin(); a platform super admin only.
--   notifications             PLATFORM in-app notifications (title, body): select to authenticated when it is the caller's own, or when
--                             account_id is set and the caller is any member of the account whose role is not `vendor`, so a
--                             driver, airport or delivery seat reads the account's notifications. A separate change (trizel-ai #466, the
--                             notifications read gate) gates it with its own policies; CN-02b below holds with or without that change,
--                             so this name stays on the list either way.
--   rate_card_upload_items    PLATFORM (TRZ-356), `payload` is the parsed rate card of an uploaded file (a card's name, lanes and rates), not
--                             message text, and nothing in it is mail, a recipient or a rendered body. The census names it only because
--                             the column is called payload. It is not gated by the triple and is not closed: select to authenticated
--                             through its upload, for the uploader or for staff of the account (a seat that is an outside party on the
--                             account reads only what it uploaded itself, dom150's list). Decided to NAME it, not gate it: a notifications
--                             permission has nothing to do with who may read a rate card, and a triple gate here would hide an
--                             uploader's own file from the account's rate-card staff.
--   invoices                  PLATFORM (email_subject, the subject of the email an invoice was imported from): tenant isolation only
--                             (any member), plus the vendor's own view.
--   invoice_summary_view      security_invoker view over invoices (email_subject): readable exactly as invoices is.
--   invoices_with_validation  security_invoker view over invoices (email_subject): readable exactly as invoices is.
--   domain_events             the event ledger (payload). Tenant isolation only, by design. The PRE_ALERT_SENT payloads stored before TRZ-297
--                             carried recipients[].recipient and are redacted by 20260823200129_dom189_redact_pre_alert_event_recipients.sql
--                             (suite svc_pre_alert_event_redaction_trz297); the processor no longer writes the address.
--   invoice_approval_requests PLATFORM invoice approvals (message): a note between requester and approver, read by account members and the approver.
--   partner_rate_notifications PLATFORM rate-card notices (message): read by the partner user it is addressed to.
--   trz_customer_field_rules  domestic reference data (message): the validation hint a form shows; a handset needs it, it is not sent mail.
--   blog_posts, customer_activities, portal_documents, rpt_report_catalogue   `title` is a heading, not message text: a blog post title
--                             (published ones are public, drafts need blog membership), the title of a CRM activity (LSP members), the
--                             title of a portal document (tenant isolation) and a report's name (select true, reference data).
create function pg_temp.cn_census() returns table (relname text, relkind text, gated boolean, closed boolean) language sql as $q$
  select c.relname::text, c.relkind::text,
         c.relkind in ('r', 'p')
           and exists (select 1 from pg_policy p
                        where p.polrelid = c.oid and not p.polpermissive and p.polcmd in ('r', '*')
                          and (p.polroles = '{0}'::oid[] or exists (select 1 from pg_roles r where r.oid = any (p.polroles) and r.rolname = 'authenticated'))
                          and (pg_get_expr(p.polqual, p.polrelid) like '%trz_may_read_message_text(%'
                               or (pg_get_expr(p.polqual, p.polrelid) like '%trz_may_see%'
                                   and pg_get_expr(p.polqual, p.polrelid) like '%notifications.view%'
                                   and pg_get_expr(p.polqual, p.polrelid) like '%notifications.manage%'
                                   and pg_get_expr(p.polqual, p.polrelid) like '%notifications.dispatch%'))),
         c.relkind in ('r', 'p') and c.relrowsecurity
           and not exists (select 1 from pg_policy p
                            where p.polrelid = c.oid and p.polpermissive
                              and (p.polroles = '{0}'::oid[] or exists (select 1 from pg_roles r where r.oid = any (p.polroles) and r.rolname <> 'service_role')))
    from pg_class c
   where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p', 'v', 'm')
     and (c.relname = 'email_attachments'
          or exists (select 1 from pg_attribute a where a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped
                    and a.attname in ('rendered_subject', 'rendered_body', 'recipient', 'template_variables', 'template_data', 'subject',
                                      'body_text', 'body_html', 'message', 'email_body', 'payload', 'body', 'title', 'email_subject',
                                      'email_sent_to', 'sender', 'headers')))
$q$;
create temp table cn_named (relname text primary key);
insert into cn_named values ('incoming_emails'), ('email_attachments'), ('shipment_email_imports'), ('usage_email_log'), ('usage_email_sequences'),
  ('notifications'), ('rate_card_upload_items'), ('invoices'), ('invoice_summary_view'), ('invoices_with_validation'), ('domain_events'), ('invoice_approval_requests'),
  ('partner_rate_notifications'), ('trz_customer_field_rules'), ('blog_posts'), ('customer_activities'), ('portal_documents'), ('rpt_report_catalogue');
select is((select array_agg(relname order by relname collate "C") from pg_temp.cn_census()),
  array['blog_posts', 'customer_activities', 'domain_events', 'email_attachments', 'email_queue', 'incoming_emails', 'invoice_approval_requests',
        'invoice_summary_view', 'invoices', 'invoices_with_validation', 'migration_log', 'notification_dispatches', 'notifications',
        'partner_rate_notifications', 'portal_documents', 'pre_alerts', 'rate_card_upload_items', 'rpt_report_catalogue', 'shipment_email_imports',
        'trz_customer_field_rules', 'usage_email_log', 'usage_email_sequences'],
  'CN-01: the census finds the relations that hold message text under the wider names: the two domestic message tables, the event ledger and the platform tables, rate_card_upload_items (a parsed rate card in a column called payload) among them (a new one is a decision, not a surprise)');
select is((select coalesce(array_agg(relname order by relname collate "C"), '{}') from pg_temp.cn_census()
            where not gated and not closed and relname not in (select relname from cn_named)), '{}'::text[],
  'CN-02: GATE: every relation holding message text is gated, closed to signed-in seats, or on the named list with its reason');
-- The platform table `notifications` is gated by a separate change (the notifications read gate). Whether that has landed is not this
-- suite's business, so the platform table is set aside by name and the assertion is about everything else: the gated set, without it, is
-- exactly the two domestic message tables. A different table that later gets a gate is still noticed here.
select is((select array_agg(relname order by relname collate "C") from pg_temp.cn_census() where gated and relname <> 'notifications'),
  array['notification_dispatches', 'pre_alerts'],
  'CN-02b: GATE: the gated tables are exactly the two domestic message tables, whether or not the platform notifications table has its own gate (a named exception that later gets a gate is noticed here)');
select is((select array_agg(relname order by relname collate "C") from pg_temp.cn_census() where closed), array['email_queue', 'migration_log'],
  'CN-02c: and exactly email_queue and migration_log are closed to signed-in seats (service_role-only policy, or row security with no policy)');
-- every role that can run the projector (dom125: reports.rebuild or invoices.process), ALL roles, not only those with a persona. Those
-- holding none of the triple read an empty pre_alerts inside the projector; the trigger of section 2 is what keeps their refresh from
-- overwriting the stored pre-alert columns (PR group). The exact set is pinned: a new role in it is a decision, not a surprise.
select is((select coalesce(array_agg(distinct rp.role::text collate "C" order by rp.role::text collate "C"), '{}')
             from public.role_permissions rp
            where rp.permission in ('reports.rebuild', 'invoices.process')
              and not exists (select 1 from public.role_permissions r2
                               where r2.role = rp.role and r2.permission in ('notifications.view', 'notifications.manage', 'notifications.dispatch'))),
  array['invoice_admin', 'invoice_processor'],
  'CN-03: GATE: every role that can run the reporting projector and holds none of the notifications triple is exactly invoice_admin and invoice_processor, the two the PR group covers');
-- the census can fail: plant a table and a view that hold message text with no gate, and it must name both
create table public.cn_probe_table (id int, template_variables jsonb);
alter table public.cn_probe_table enable row level security;
create policy cn_probe_open on public.cn_probe_table for select to authenticated using (true);
create view public.cn_probe_view as select pa.rendered_body from public.pre_alerts pa;
create table public.cn_probe_html (id int, body_html text);
-- a restrictive policy `to service_role` that carries the triple's text must NOT count as the gate
create table public.cn_probe_svc (id int, sender text);
alter table public.cn_probe_svc enable row level security;
create policy cn_probe_svc_open on public.cn_probe_svc for select to authenticated using (true);
create policy cn_probe_svc_fake on public.cn_probe_svc as restrictive for select to service_role
  using ((select public.trz_may_see(null::uuid, array['notifications.view','notifications.manage','notifications.dispatch'])));
-- and a security_invoker view over a gated table is still not GATED: it must be named
create view public.cn_probe_inv_view with (security_invoker = true) as select pa.rendered_body from public.pre_alerts pa;
select is((select array_agg(relname order by relname collate "C") from pg_temp.cn_census()
            where not gated and not closed and relname not in (select relname from cn_named)),
  array['cn_probe_html', 'cn_probe_inv_view', 'cn_probe_svc', 'cn_probe_table', 'cn_probe_view'],
  'CN-04: GATE: planted, all flagged by name: an ungated table (template_variables), a table with no row security (body_html), a view that is not security_invoker, a security_invoker view (never GATED), and a table whose only triple policy is restrictive to service_role');

-- ═════════ ST (reverse) · the two functions are what ties the gates to the per-file reverse ═════════
-- The generated per-file reverse drops trz_may_read_message_text and rpt_keep_pre_alert_columns, each with CASCADE (it cannot be
-- hand-edited). That must take BOTH read policies and the trigger with it, so a reverse can never leave the gates without the trigger
-- (a state that never existed: an invoice_processor refresh would null the three fact columns again). Measured here by doing exactly
-- that inside a savepoint, reading the answer into psql variables, and rolling the drop back.
set local role postgres;
savepoint st_reverse_probe;
drop function public.trz_may_read_message_text(uuid) cascade;
drop function public.rpt_keep_pre_alert_columns() cascade;
select (select count(*) from pg_policy where polname in ('notification_dispatches_read_gated', 'pre_alerts_read_gated')) as st_pol,
       (select count(*) from pg_trigger where tgname = 'rpt_shipment_facts_keep_pre_alert') as st_trg \gset
rollback to savepoint st_reverse_probe;
select is(:st_pol::int, 0, 'ST-13: GATE: dropping the helper with CASCADE (what the per-file reverse does) takes both read policies with it');
select is(:st_trg::int, 0, 'ST-14: GATE: and dropping the trigger function with CASCADE takes the trigger, so the reverse takes the gates and the trigger together');
select is((select count(*)::int from pg_policy where polname in ('notification_dispatches_read_gated', 'pre_alerts_read_gated'))
          + (select count(*)::int from pg_trigger where tgname = 'rpt_shipment_facts_keep_pre_alert'), 3,
  'ST-15: CONTROL: and the probe was rolled back, the two policies and the trigger are all still there');

select * from finish();
ROLLBACK;
