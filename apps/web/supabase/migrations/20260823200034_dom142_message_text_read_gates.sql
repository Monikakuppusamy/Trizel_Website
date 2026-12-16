-- dom142 · TRZ-297 · the stored text of a message (notification_dispatches and pre_alerts): reading it needs a messaging permission.
--
-- MEASURED BEFORE THIS FILE EXISTED (scratch PostgreSQL 15 built from empty on base 56384bd6, 8 Nov 2026, RLS in force,
-- signed in as the seat through makerkit.authenticate_as). One tenant, three dispatch rows and one pre-alert document, each
-- carrying the rendered subject and body sent to a recipient. A driver (lsp_driver) read all three dispatches and the
-- document, and so did the airport team, the delivery team and a read-only seat. The cause is the template again: the SELECT
-- policy of each table (notification_dispatches_select_policy and pre_alerts_select_policy, both dom021) is tenant isolation
-- and nothing else, account_id = auth.uid() or has_role_on_account(account_id), and no policy on either table asked for a
-- permission to READ. dom124 gated the writes (notifications.dispatch) and left the reads open, so the stored text of every
-- message the tenant has sent a customer, a destination agent or its own finance contact was readable by a handset: directly,
-- through GET /svc/pre-alerts and GET /svc/dispatches, and through GET /ops/masters/<id>, which returns both.
--
-- THE RULE. A seat reads a dispatch or a pre-alert only if it holds one of notifications.view, notifications.manage or
-- notifications.dispatch on the account (or acts on its own personal account, which is trz_may_see's first clause). That
-- is the notifications triple the other gates on this lane already use: dom064 notification_configs_read_gated and
-- customer_contacts_read_gated, dom065 and dom066 (trz_notification_settings) and dom115 (trz_notification_settings_owner).
-- It is narrower than those two read gates on purpose: dom064 also admits analytics.view and settings.manage there because
-- the platform's ordinary `member` role carries both and a configuration screen is not a message body. A rendered body is.
-- So here a `member` seat reads nothing unless it also holds a notifications permission.
--
--   seat                                                      reads
--   lsp_operations_manager, lsp_account_manager, lsp_owner,
--   owner                                                     all (view, manage, dispatch)
--   lsp_management                                            all (view, manage)
--   lsp_accounts, lsp_billing_specialist                      all (view)
--   lsp_driver, lsp_airport_staff, lsp_delivery_staff,
--   lsp_viewer, member, customer                              none
--
-- AS RESTRICTIVE, SO NOTHING IS REPLACED. Each policy ANDs onto the permissive tenant-isolation policies of its table, which
-- stay as they are: the tenant check still decides which account's rows are in scope, and this decides whether the caller may
-- see that kind of row at all. Scoped `to authenticated`, which is the only role the demo API and a signed-in session run as,
-- so service_role and the owner are untouched, and so is every SECURITY DEFINER writer of these tables (assign_mawb, the
-- portal projections). It is two policies, two comments and (section 2 at the foot) one trigger, no column and no grant moves.
--
-- THE GATE IS PER ACCOUNT, NOT PER USER. trz_may_see asks trz_has_any(account, permissions), which looks at the caller's role
-- ON THAT ACCOUNT. A person who holds notifications.view on tenant A and only a driver role on tenant B reads A's text and
-- reads nothing of B's; the test suite measures exactly that (RD-15 to RD-17, PA-12, PA-13).
--
-- THE OUTBOX AND THE WEBHOOK PATHS STILL WORK, and the reason is worth stating because a read gate can break a write path
-- that looks as if it only writes. outboxProcessor (packages/domain/src/outboxProcessor.ts) runs as a seat holding
-- notifications.dispatch, and everything it does to these two tables is a read as far as row security goes, as well as a write:
--   notification_dispatches: INSERT ... ON CONFLICT DO NOTHING (insertDispatch, which ends in `returning id`), the ranking read
--     of queued and failed dispatches, the FOR UPDATE read of their ids, the two outcome UPDATEs that end in `returning id`
--     (RETURNING and the WHERE clause are checked against the SELECT policy), and the per-pre-alert reads in the finalise stage.
--   pre_alerts: the route stage reads max(reference) to number the next document, then INSERT ... ON CONFLICT DO UPDATE ...
--     returning id, reference, (xmax = 0) (the conflict arm reads the existing row, so the SELECT policy applies to it too);
--     the finalise stage reads the generated ones FOR UPDATE SKIP LOCKED and flips one to sent with `update ... returning id`.
-- Every seat that holds notifications.dispatch also holds notifications.view and notifications.manage (dom061,
-- roles_permissions), so each gate admits it wherever the processor needs a row, and no processor change is needed for the
-- gate. svc_message_text_read_gate_dom142.test.sql runs each of those statements, in the processor's own shape, as the ops desk
-- and the account manager. A seat that holds notifications.view and not dispatch (the accounts seat, the management seat)
-- still READS both tables and is still refused the lock and the UPDATE by dom124, which is the situation
-- outboxSendGate.integration.test.ts (SG-01, seat lsp_management) already measures and is unchanged.
-- A webhook that records a provider's delivery report is a write by a service session or a SECURITY DEFINER function (neither is
-- subject to these policies); nothing in this repository updates a dispatch from a webhook as an `authenticated` seat.
--
-- WHAT THIS DOES NOT CLAIM, AND WHAT IT LEAVES.
--   1. A row policy admits or refuses the ROW for a seat; it cannot say which COLUMN. A seat holding one of the three reads
--      every column of every dispatch and pre-alert of its tenant, recipient and error included.
--   2. Screens that read these tables for a seat without a notifications permission now see nothing: the pre_alert_* columns of
--      the master-shipment list and the dispatch_count come back empty for such a seat (packages/demo-api/routes/ops.ts says so
--      with an explicit flag instead of a zero), and the dsr_rows view and the reporting projector read pre_alerts for their
--      reference and status (security invoker, so they see what the caller sees). The projector runs only as seats holding
--      reports.rebuild or invoices.process (dom125), and TWO of those roles hold none of the triple: the platform audit roles
--      invoice_admin and invoice_processor (20250616120002_inaudit_roles.sql) hold invoices.process and no notifications
--      permission. Left alone, such a seat calling rpt_refresh_reporting_projection (granted to authenticated, runs as the caller)
--      reads an empty pre_alerts inside rpt_project_shipment (the latest definition that reads pre_alerts is dom133, 20260823200025)
--      and its upsert overwrites pre_alert_reference, pre_alert_status and pre_alert_sent_at with null on every rpt_shipment_facts row of the tenant. Section 2 below stops that
--      without widening what any seat can read: a BEFORE INSERT OR UPDATE trigger keeps the three stored values (UPDATE) or writes
--      null (INSERT) when the caller is a session the gates apply to (authenticated or a member of it) that does not hold the triple. The values then stay as the last
--      messaging seat (or the service role) projected them, or are null, until one of those runs the projector again. The durable
--      fix, a narrow definer helper that projects the three values and no text, is not built. Two options for the owner, neither
--      built here: (a) grant the triple to invoice_admin and invoice_processor, which lets two audit roles read every stored
--      message of the tenant; (b) drop the invoices.process leg of dom125, which turns those seats' refresh into a refusal.
--   3. domain_events is not gated here, and the old payloads are REDACTED instead (decision recorded under TRZ-297). The PRE_ALERT_SENT
--      event used to copy every recipient address into its payload; the processor no longer writes the address (outboxProcessor.ts,
--      finalisePreAlerts). Events stored before that change held recipients[].recipient, readable from public.domain_events by any
--      signed-in member of the tenant whatever the role (its SELECT policy is tenant isolation and nothing else). They are cleaned by the
--      one-off data migration 20260823200129_dom189_redact_pre_alert_event_recipients.sql, which removes `recipient` from every element of
--      recipients[] in every stored PRE_ALERT_SENT payload and touches nothing else. TRZ-297 closes with that redaction, not with a read
--      gate on domain_events. Why a redaction and not a gate: the ledger holds the history of every entity and the timelines of the field
--      screens read it, so a gate would blind seats the gate here is not meant to blind, and the only message text the ledger ever held
--      was that one field. The address stays on notification_dispatches, behind notification_dispatches_read_gated, and the event keeps
--      dispatch_id as the key to it. The demo API still drops the address from every event payload it returns (ONE helper,
--      eventsForResponse in packages/demo-api/routes/ops.ts, on GET /ops/lrs/<id> and GET /ops/masters/<id>, the only two routes that return
--      a domain_events payload), as a second line behind the redaction.
--   4. DISPLAY INTEGRITY, a known limit. For a seat without the triple the master list cannot read the pre-alert row, so
--      mawb_state follows a COUNT of PRE_ALERT_SENT events on the master. Any member can write such an event: the INSERT policy
--      of domain_events is tenant-level only (dom126 E0). So for those seats the state "sent" can be forged by a colleague.
--      It is a display, not a decision, and no code here changes it.
--   5. THE CENSUS (pgTAP CN, and the TypeScript census in pltNegativePaths) looks for relations holding message text by column
--      name: rendered_subject, rendered_body, recipient, template_variables, template_data, subject, body_text, body_html,
--      message, email_body, payload, body, title, email_subject, email_sent_to, sender and headers. One PLATFORM table is a named exception and is NOT fixed here: public.incoming_emails
--      (the invoice-email import, `recipient`, `subject`, `body_text`, `body_html`) carries ONE `for all` policy to any member of
--      the tenant (has_role_on_account(account_id)), so a driver, airport or delivery seat can read, update and delete inbound
--      mail text. The suite lists it, and the other relations the wider names find (notifications, usage_email_log,
--      email_attachments and more), by name with the exact reason each is not gated. None is gated here: platform tables, the
--      owner's decision.

-- TO TAKE THE GATES OFF. The generated per-file reverse (domestic/scripts/generate-reverse.py, which cannot be hand-edited) drops two
-- functions with CASCADE: trz_may_read_message_text, which both read policies call, and rpt_keep_pre_alert_columns, which the trigger
-- executes. So one reverse takes away the two policies, the trigger and both functions together, and it can never leave the state that
-- never existed (the gates kept and the trigger gone, which makes an invoice_processor or invoice_admin refresh null the three
-- rpt_shipment_facts columns again). That is also why the policies call a helper of this file and not trz_may_see directly: the helper
-- is what ties their life to the reverse. By hand the three are still separable, and then ALL THREE come off together:
--     drop policy "notification_dispatches_read_gated" on public.notification_dispatches;
--     drop policy "pre_alerts_read_gated" on public.pre_alerts;
--     drop trigger "rpt_shipment_facts_keep_pre_alert" on public.rpt_shipment_facts;  (then its two functions)
-- The redaction migration of item 3 is a data change and its reverse restores nothing: the addresses it removed are not kept anywhere in the ledger.
-- DEPLOYING. This file keeps its domestic slot (20260823200034), which sorts BEFORE migrations an environment may already have applied, so a
-- plain `supabase db push` refuses it as out of order. Run `supabase db push --include-all --dry-run` first and read the list, then
-- `supabase db push --include-all` (docs/infra/01-devops.md, "Pushing a back-dated domestic migration").

-- The one place the triple is written down: both read policies below and the trigger of section 2 ask this, so they cannot drift apart.
-- SECURITY INVOKER, like trz_may_see which it wraps: the question is asked of the caller.
create or replace function public.trz_may_read_message_text(p_account uuid)
returns boolean language sql stable security invoker set search_path = '' as $$
  select public.trz_may_see(p_account, array['notifications.view','notifications.manage','notifications.dispatch'])
$$;
revoke all on function public.trz_may_read_message_text(uuid) from public, anon;
grant execute on function public.trz_may_read_message_text(uuid) to authenticated, service_role;
comment on function public.trz_may_read_message_text(uuid) is
  'dom142 · TRZ-297 · true when the caller holds notifications.view, .manage or .dispatch on the account (or acts on its own personal account): may the caller read the stored text of a message. Called by notification_dispatches_read_gated, pre_alerts_read_gated and rpt_keep_pre_alert_columns; the per-file reverse drops it with CASCADE, which takes all three with it.';

drop policy if exists "notification_dispatches_read_gated" on public.notification_dispatches;
create policy "notification_dispatches_read_gated" on public.notification_dispatches
  as restrictive for select to authenticated
  using ((select public.trz_may_read_message_text(account_id)));

comment on policy "notification_dispatches_read_gated" on public.notification_dispatches is
  'dom142 · TRZ-297 · reading a dispatch (its rendered subject, body and recipient) needs notifications.view, .manage or .dispatch on the account. Restrictive: ANDs onto the dom021 tenant-isolation SELECT policy and replaces nothing. Field seats (driver, airport, delivery) and the read-only seat hold none of the three and read zero rows.';

drop policy if exists "pre_alerts_read_gated" on public.pre_alerts;
create policy "pre_alerts_read_gated" on public.pre_alerts
  as restrictive for select to authenticated
  using ((select public.trz_may_read_message_text(account_id)));

comment on policy "pre_alerts_read_gated" on public.pre_alerts is
  'dom142 · TRZ-297 · reading a pre-alert document (its rendered subject and body) needs notifications.view, .manage or .dispatch on the account, the same triple as notification_dispatches_read_gated. Restrictive: ANDs onto the dom021 tenant-isolation SELECT policy and replaces nothing.';

-- ── 2 · the projector cannot write pre-alert columns it could not read ──
-- A BEFORE INSERT OR UPDATE trigger on rpt_shipment_facts, not a redefinition of rpt_project_shipment: dom133 (20260823200025) holds its latest
-- definition, a copy of its body here would drift, and the trigger also covers a direct write of the row by any seat the dom125 gate admits.
-- It acts only for a session the gates above apply to: authenticated and any role that is a member of it. The service role, the owner, a
-- superuser and a SECURITY DEFINER caller (which runs as its owner) are not subject to the pre_alerts policies and read the documents, so
-- they project the real values as before.
-- It asks the same question as the read gate (the same helper, trz_may_read_message_text), with three precautions: UPDATE asks it of OLD.account_id (a
-- seat that moves a row to its own personal account must not pass the check by doing so), `is not true` so a NULL answer does not
-- skip the guard, and INSERT is covered as well as UPDATE.
--   caller holds the triple                 nothing changes
--   caller does not, UPDATE                 pre_alert_reference, pre_alert_status, pre_alert_sent_at keep their stored (OLD) values
--   caller does not, INSERT                 the three are forced to null (a seat that deletes its fact rows and re-projects, or inserts
--                                           forged values, writes none)
-- WHAT THIS DOES NOT DO, stated plainly. It does not make the three columns right for such a seat, it stops the seat writing them.
-- Values stay stale (UPDATE) or are null (a row that seat inserted) until a seat holding the triple, or the service role, runs the
-- projector again. The durable fix is NOT built here: project reference, status and sent_at through a narrow SECURITY DEFINER helper
-- that returns only those three values and no text, then drop this trigger. The trigger sets no real value and reads nothing, so
-- it widens no read.
create or replace function public.rpt_keep_pre_alert_columns()
returns trigger language plpgsql security invoker set search_path = '' as $$
declare v_subject boolean;
begin
  -- WHO THE GATES APPLY TO. A policy written `to authenticated` applies to authenticated and to every role that has its privileges (a role
  -- made a member of it), and not to a superuser, a role with BYPASSRLS (service_role, the platform's owner) or the owner of pre_alerts: those
  -- read the documents and project the real values. So the test is membership of authenticated, not the name: `current_user = 'authenticated'`
  -- left a role under authenticated unguarded and its refresh nulled the three columns. pg_has_role(.., 'usage') is the same rule row
  -- security applies, and the two exclusions are the same two it applies.
  v_subject := pg_has_role(current_user, 'authenticated', 'usage')
               and not exists (select 1 from pg_catalog.pg_roles r where r.rolname = current_user and (r.rolsuper or r.rolbypassrls))
               and not pg_has_role(current_user, (select c.relowner from pg_catalog.pg_class c where c.oid = 'public.pre_alerts'::pg_catalog.regclass), 'usage');
  if v_subject
     and public.trz_may_read_message_text(case when tg_op = 'UPDATE' then old.account_id else new.account_id end) is not true then
    if tg_op = 'UPDATE' then
      new.pre_alert_reference := old.pre_alert_reference;
      new.pre_alert_status    := old.pre_alert_status;
      new.pre_alert_sent_at   := old.pre_alert_sent_at;
    else
      new.pre_alert_reference := null;
      new.pre_alert_status    := null;
      new.pre_alert_sent_at   := null;
    end if;
  end if;
  return new;
end $$;
revoke all on function public.rpt_keep_pre_alert_columns() from public;
comment on function public.rpt_keep_pre_alert_columns() is
  'dom142 · TRZ-297 · a caller that cannot read pre_alerts (an authenticated seat without notifications.view, .manage or .dispatch) must not write the pre_alert_reference, pre_alert_status and pre_alert_sent_at of rpt_shipment_facts: an UPDATE keeps the stored values, an INSERT writes null. The durable fix (a narrow definer helper that projects those three values) is not built.';

drop trigger if exists rpt_shipment_facts_keep_pre_alert on public.rpt_shipment_facts;
create trigger rpt_shipment_facts_keep_pre_alert
  before insert or update on public.rpt_shipment_facts
  for each row
  execute function public.rpt_keep_pre_alert_columns();
