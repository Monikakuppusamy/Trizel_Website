-- dom126 · TRZ-180 · the numbering series, booking references, POD photo staging and the outbox claim: writes are gated.
--
-- MEASURED BEFORE THIS FILE EXISTED (clean-room trizel_cleanroom_20261016170207, 16 Oct 2026, dom001 to dom124
-- applied, seeded). Signed in as itself with RLS in force, every one of five seats tried was admitted to INSERT
-- into, and to UPDATE and DELETE every row of, the first five tables below: the read-only seat (platform role
-- lsp_viewer), a driver (lsp_driver), the management seat (lsp_management), the accounts seat (lsp_accounts) and the
-- ops desk (lsp_operations_manager). The same five were admitted to INSERT into and UPDATE every row of public.outbox
-- (DELETE on it is refused: authenticated holds no such privilege). The rows open to each, in the one seeded tenant,
--     invoice_number_counters 1 · credit_note_number_counters 0 (1 added for the measurement)
--     lr_number_sequences 1 · booking_customer_refs 6 · photo_upload_staging 0 (1 added) · outbox 146
-- The reason is the template every one of these tables carries,
--     using / with check (account_id = auth.uid() or public.has_role_on_account(account_id))
-- which is tenant isolation and nothing else. None of the six has a restrictive SELECT gate either, so every member
-- of the tenant reads them too.
--
-- HOW. The dom122 and dom125 pattern, unchanged: every policy is `as restrictive`, so it ANDs onto the permissive
-- tenant policies and takes access away without touching them; `to authenticated`, so service_role and the table
-- owner are untouched; one policy per command and no `for all`; the set is a text[] literal inside each policy;
-- `trz_may_see` is dom061's helper, which also admits a caller on their OWN personal account (the pgTAP suites
-- fin_isolation and ops_desktop_isolation call the numbering functions as seats on their personal accounts, which is
-- why a gate built on has_permission alone would have broken them). Nothing is revoked: the grants are as the
-- creating migrations left them.
--
-- THE SETS, AND WHERE EACH COMES FROM. The database is the floor under the services, so each set is the union of what
-- every code path that performs that command on that table asserts. writeGates.integration.test.ts keeps it so.
--
--   table                         insert                     update                     delete
--   invoice_number_counters       invoices.create|admin      same                       same
--   credit_note_number_counters   invoices.create|admin      same                       same
--   lr_number_sequences           shipments.manage           same                       same
--   booking_customer_refs         shipments.manage           same                       same
--   photo_upload_staging          shipments.deliver          same                       same
--   outbox                        (not gated here)           notifications.dispatch     (no privilege)
--
-- The three numbering tables are each written by ONE SECURITY INVOKER function that is ONE upsert, so the first number
-- of a series is an INSERT and every later number an UPDATE, both made by the seat that asks for the number. The
-- seat has to pass the INSERT policy on every call (the check is made on the proposed row before the conflict is
-- looked at) and the UPDATE policy on every call after the first, which is why the INSERT and UPDATE sets are the
-- same. num_write_gates.test.sql calls the real functions as seats on both paths: a seat that holds the permission is
-- admitted whether or not the series exists, so the two gates admit the same seats; a seat that does not is refused by
-- the INSERT check on both paths, because that check runs first. The UPDATE gate's own refusal is shown by the direct
-- UPDATE cases of the same suite.
--   * invoice_number_counters: next_invoice_seq (dom013). Its only caller is invoiceService.issue, whose first act is
--     assertCanCreate on CREATE_PERMISSIONS (invoices.create, invoices.admin); the registry (dom063) records the same
--     pair for the route. The same transaction already writes customer_invoices, spend_drawdown_ledger,
--     spend_authorisations, provision_entries and house_records under that pair (dom122, dom124), so the counter was the
--     one ungated write on the issue path.
--   * credit_note_number_counters: next_credit_note_seq (dom017), called only by creditNoteService.issue, whose
--     CREATE_PERMISSIONS is the same pair. The registry has no row for the credit-note POST routes (only a GET row),
--     so the pair comes from the service constant, which the census imports.
--   * lr_number_sequences: next_lr_number (dom032, latest dom096). Each pass of its loop is an upsert (the first number
--     of an account, branch and year inserts; every later number, and every number it skips because an LR already
--     holds it, updates). Its only caller is ops CreateDraftLR, which the registry records as requiring
--     shipments.manage and whose first gated write, house_records, is gated on it by dom124.
--   * booking_customer_refs: ops CreateBooking inserts one row per reference after inserting the booking, which
--     dom124 gates on shipments.manage; the registry records the same permission. The customer portal's booking
--     request writes the same table through submit_portal_booking, SECURITY DEFINER, which no policy to authenticated
--     applies to. Nothing updates or deletes a reference, so those two commands take the permission of the twin table
--     lr_customer_refs (dom124). The driver exception on that twin (a driver appends references on ConfirmPickup) has no
--     counterpart: no field command touches a booking reference.
--   * photo_upload_staging: POST /photos/chunk inserts the staging row on the first chunk, updates it on every chunk and
--     deletes it with the final chunk, in the transaction that stores the finished document, whose kind the handler
--     fixes as 'pod_photo'. The registry records shipments.deliver for the route, dom103 calls it gated on that, and
--     CapturePOD, the command that consumes the photo, requires the same permission. See the next section for what the
--     route itself checks.
--   * outbox UPDATE: the outbox processor claims unprocessed rows with SELECT ... FOR UPDATE SKIP LOCKED and then marks
--     them processed or records a failure, as the seat that runs it: POST /svc/outbox/run (registry:
--     notifications.dispatch; route: the operations and supervisor personas) or the CLI. The same run already writes
--     pre_alerts and notification_dispatches under notifications.dispatch (dom124). A row lock honours the UPDATE
--     policy by skipping a row it hides, so a seat without the permission that runs the processor claims nothing; it
--     does not fail. When this migration was written the claim had no account filter (outboxProcessor.ts routePass), so
--     the gate was what scoped it: a seat that is a member of two tenants and holds notifications.dispatch on one
--     claims, marks and dead-letters only that tenant's rows, however many it can read (num_write_gates.test.sql, group
--     XT, which keeps that unscoped claim as its model on purpose). TRZ-200 later made the claim name its tenant in the
--     code (runOutboxOnce's accountId), so for a run that names one the gate is a second line and not the only one; it
--     is still what scopes a claim that does not come from the processor. No privilege to DELETE exists on this table
--     (dom008), so there is no DELETE policy.
--
-- WHERE THE CODE AND THE REGISTRY DISAGREE, AND WHICH ONE THIS FILE FOLLOWS. The rule is dom125's: where a route names a
-- persona list the gate is the union of what that list implies and the registry's permission, so it never refuses what a
-- route offers; where a route asserts nothing there is nothing for the gate to be wider than, and it follows the
-- registry's required_permissions, which dom063's header calls "what the platform says". For /photos/chunk below the reason
-- is the flow downstream: the only thing the route produces is a pod_photo that CapturePOD consumes, and CapturePOD
-- already requires shipments.deliver.
--   * POST /photos/chunk checks nothing but a valid session: no persona set and no permission (dom120's header files
--     this among the findings held for a founder decision, and this file does not settle it). Seats that can open a
--     session and do not hold shipments.deliver (the driver, airport, finance and management personas) reach the route
--     today, and after this file the database refuses their first chunk. The refusal is a Postgres error inside the
--     handler's transaction, which its catch answers as HTTP 500, not 403; how the field app treats that response is
--     outside this repository. MEASURED with the demo API on a clean room carrying dom125 and dom126, one four-byte
--     photo in one chunk per seat: the delivery seat (suresh) got HTTP 200 and the document was stored; the driver
--     (ravi) and the airport seat (anita) each got HTTP 500 naming photo_upload_staging_write_gate_insert, and nothing
--     was staged or stored for that new operation. The only product of the route is a pod_photo document, and
--     CapturePOD refuses those personas, so no flow in the repository is affected.
--     AN UPLOAD ANOTHER SEAT HAS ALREADY STARTED. The staging row is readable by every member, and an UPDATE or DELETE the
--     gate refuses changes no row and raises nothing. When this file was written the handler did not count the rows, so
--     the chunk that a refused seat sent to complete another seat's upload was reported complete: the document stored
--     held the bytes staged so far and the staging row was left behind (measured with the demo API, driver and airport
--     seats, a 12-byte photo half staged by the delivery seat: HTTP 200, a 6-byte document). A later change, also part of
--     TRZ-180, makes the route require each write to the staging row to change exactly the one row it names; it answers a
--     refused chunk the way a refused first chunk is answered, and the same transaction rolls back, so no document is
--     stored. Still true, and not changed by that: a seat that holds shipments.deliver may resume an upload another seat
--     started. When this file was written, and when that change was made, the lr_documents INSERT of a pod_photo carried
--     no shipments.deliver gate (the upload service also writes pod_photo under documents.generate, so a gate there would
--     admit both); dom130 (TRZ-203) gates it on shipments.deliver or documents.generate.
--   * POST /fin/invoices/:id (issue) is registered with no persona gate while the route admits four personas;
--     operations and management pass the route, hold neither invoices permission, and are refused by the service (403)
--     before any write. The database now agrees with the service.
--   * CreateBooking, CreateDraftLR and /svc/outbox/run assert a persona in the route and the permission only in the
--     registry; the persona sets and the permission agree for every mapped role (dom062), and the writes they make
--     beside these tables were already gated by dom124.
--
-- NOT GATED HERE: THREE TABLES AND ONE COMMAND WHERE THE SET IS A DECISION. Each is still open to every member of the
-- tenant, each stays in UNGATED in writeGates.integration.test.ts with its reason updated, and the evidence and options
-- below are what a decision needs. Nothing in this section chooses. Role counts are from the live catalogue (25 platform
-- roles) on 17 Oct 2026.
--
--   devices (insert, update, delete). No application code reads or writes it: no route, no registry row, no function.
--     Its only writers in the repository are pgTAP fixtures running as postgres and the cross-tenant refusal probes
--     beside them. dom120 lists it among the findings held for a founder decision. The specification
--     (docs/programme/07 section 11; AT-MOBF-013 registration at sign-in; AT-MOBF-014 remote revocation) names no actor
--     for either act, and DEC-14, "Registration + remote revocation + minimum version floor, whichever path", is
--     recorded as OPEN (docs/programme/nerv/CONTROL-VIEW.md). Open today: INSERT, UPDATE and DELETE are tenant-level only,
--     in every column of the row.
--       D1  leave it. Inert today, because nothing reads the table; the exposure starts the day AT-MOBF-013/014 are built.
--       D2  gate on the field-leg permissions (shipments.pickup|weigh|flight|deliver|mawb: 7 roles). A handset can
--           register itself under its own JWT. A policy admits a row or refuses it, not a column, and a revoked
--           handset's seat still holds the permission, so revoked_at stays writable by that seat: this option cannot
--           back a revocation control.
--       D3  gate on an administrator set (members.manage|roles.manage: 6 roles; or reference_data.manage: 4 roles, the
--           fleet set). A handset cannot register itself under its own JWT, so registration needs a path that runs as an
--           administrator or a definer function.
--       D4  revoke DML from authenticated and write through SECURITY DEFINER functions that check explicitly (register
--           for user_id = auth.uid(); revoke for an administrator set), optionally with column grants so revoked_at is
--           writable only by the revoke function (the dom113 shape for field_personas). The only option that lets a
--           handset register itself and keeps revoked_at out of its reach. Costs new functions, tests and entries in the
--           UNGATED_DEFINER census; one assertion that matches the RLS error text (spend_auth_isolation DEV-NEG-02)
--           would fail on text.
--       D5  a gate with a row condition: an administrator set on any row, or any seat on rows where user_id = auth.uid().
--           Departs from the shape of every other gate (trz_may_see alone), and the census's spec parser reads only the
--           first ARRAY literal of a policy, so the row condition would be invisible to it. The same weakness as D2 for
--           revoked_at unless the own-row branch is limited to INSERT and the touch columns.
--
--   processed_operations (insert, update, delete), the command idempotency ledger. Two writers, both INSERT, both as the
--     calling seat: POST /commands and POST /ops/commands. A row is written for EVERY command, including one the
--     persona gate refused (a refusal is returned, not thrown, so the insert after it runs), and the suites pin that
--     (pltNegativePaths posts every command from six seats and expects a recorded REJECTED from each seat the registry
--     does not allow; ledgerTenantKey builds its wrong-tenant row from a persona refusal). So the seats that must be able
--     to insert include seats holding none of the command's permission, and the registry records no permission for
--     either endpoint. UPDATE and DELETE: nothing performs either, so there is no owning permission to take. Open today:
--     INSERT, UPDATE and DELETE are tenant-level only, and every member reads the stored command results of the account.
--       INSERT:
--       I1  leave it tenant-level.
--       I2  gate on the union of the six command permissions (shipments.pickup|weigh|mawb|flight|deliver|manage: 9
--           roles). The finance and management seats would get a Postgres error (HTTP 500) instead of a recorded
--           REJECTED, in every post pltNegativePaths makes as those seats, unless the handlers stop recording persona
--           refusals.
--       I3  key the policy on the row's own command_type through public.trz_may (dom063). Every persona refusal on an
--           LSP account becomes a 500 unless the handlers stop recording them; the assertions that pin the recording
--           (pltNegativePaths, demoApi, opsDesktop, ledgerTenantKey) change and CLEANROOM.md states the opposite
--           behaviour. trz_may has no personal-account clause.
--       I4  revoke INSERT and write through a SECURITY DEFINER function. The function cannot tell the demo API's call
--           from a hand-made one (the API itself runs as the seat), so it fixes the shape of a row, not the truth of
--           `result`.
--       I5  bind rows to their author with a user_id column defaulting to auth.uid(). A schema change on the ledger.
--       UPDATE and DELETE:
--       U1  leave them.
--       U2  revoke UPDATE and DELETE from authenticated (append-only, as domain_events and spend_drawdown_ledger).
--           The census then narrows the entry to insert. The RLS coverage audit counts policies and not privileges
--           (rls-coverage-audit.sql, MISSING_POLICY): revoking only the privileges leaves its count alone, and dropping
--           the permissive policies as well adds findings against the ceiling of 83 in cleanroom-verify.sh.
--       U3  gate on an administrator permission: there is no evidence for any set.
--       U4  freeze the identity columns by trigger, as outbox_guard_identity does. Does not stop DELETE.
--
--   domain_events INSERT, and outbox INSERT with it. public.emit_domain_event (dom112) is SECURITY INVOKER and inserts the
--     event and its outbox row in one call; domain_event_version.test.sql V-10 and V-29/V-30 pin both facts, so the outbox
--     INSERT set cannot differ from the domain_events one. Seven seat-run call sites: the field commands, the ops
--     commands, invoiceService, creditNoteService, provisionService, chargeLineService (GP_RESTATED) and the outbox
--     processor (PRE_ALERT_SENT); and paths no policy touches: submit_portal_booking and trz_apply_mawb_assignment (both
--     SECURITY DEFINER) and the seeds. The union of the permissions the seat-run sites assert is nine
--     (shipments.manage|pickup|weigh|flight|deliver, invoices.create|admin|process, notifications.dispatch), held by 14 of
--     the 25 roles; the other 11 hold none of them, so no seat-run call site admits those. event_type is free text with
--     no CHECK: the typed catalogue (events.ts) lists 31 types and the invoice, credit-note and receivables code writes
--     12 more through the SQL function directly. Open today: INSERT is tenant-level only, so the event type, the payload and
--     the columns the function derives are not constrained to what the function sets. Reads are a separate known hole
--     (dom113).
--       E0  leave it.
--       E1  one gate on that union of nine, the same for every event type. Refuses no seat-run call site (it is their
--           union), narrows by role and not by event type: a seat holding only shipments.pickup would still be admitted
--           to insert an event of any type, an invoice event included.
--           A trap for whoever builds it: the census requires every permission of a registry key to sit inside the policy
--           of each table that key's command writes, and the key re:/com/lrs/( carries shipments.view (the widest tier,
--           dom063), so mapping it to the event insert would force shipments.view into the set; the cost-line act
--           itself asserts only chargeLineService.LINE_PERMISSIONS, so that key's entry should leave domain_events out
--           and rely on the service-constant check.
--       E2  a gate keyed on event_type. Needs a map from the event types to permissions that exists nowhere in code or
--           migrations, and a spec parser that reads a computed set; this is the catalogue decision dom113 names for the
--           read side too. Keyed on entity_type instead (six values in code) it is coarser and still cannot separate
--           the writers of entity lr: the field commands, the invoice chain and the commercial seat all write it.
--       E3  revoke INSERT on both tables and make emit_domain_event SECURITY DEFINER with an explicit check. The only
--           option that also fixes provenance (actor, source, device); it contradicts V-10 and V-29/V-30 as written and
--           means a definer function that enforces tenant and permission itself.
--       E4  a BEFORE INSERT trigger that refuses a caller lacking the type's set. Best error text and can validate
--           provenance; the census reads pg_policy, so it would need extending, and the trigger also fires for owner and
--           definer inserts, which would need an explicit bypass.
--
-- WHAT THIS DOES NOT CLAIM.
--   * A seat that holds the permission can still write any column of any row of these tables it can see. RLS has no
--     column rule; a counter's value is as writable by an issuing seat as the function lets it be.
--   * The gates are keyed on permissions, and a permission is held per (account, role). A customer principal holds `owner`
--     on its OWN account, and `owner` holds invoices.admin, shipments.manage, shipments.deliver and notifications.dispatch,
--     so these gates do not separate such a principal from staff on that principal's own account. The account, not the
--     permission, is what separates them, as it is for every gate from dom122 on.
--   * The production outbox worker's identity is not settled in the repository (ADR-013 says it holds the service role;
--     notificationAdapters.ts says it runs as an authenticated session today). A service-role worker is outside these
--     policies; an authenticated one needs notifications.dispatch.
--   * Reads are unchanged, and so is the issued-invoice seal (dom121).
--   * This file adds no audit record of a refusal: a refused write is an ordinary Postgres error (42501) or a
--     statement that matched no row.
--
-- INVOICE SCHEMA FREEZE. invoice_number_counters is one of the four frozen tables (docs/database/02-invoice-schema-freeze.md),
-- whose change-control rule counts a changed RLS policy as a change. That record and docs/database/01-data-model.md are
-- updated in the same change.
--
-- TO TAKE THESE GATES OFF BY HAND. The per-file reverse of a migration that only alters tables an earlier file owns
-- declares the policies it leaves and drops none (dom064's does the same). Every policy this file creates is named
-- <table>_write_gate_insert, _update or _delete, so
--     select format('drop policy %I on public.%I;', policyname, tablename) from pg_policies
--      where schemaname = 'public' and policyname like '%\_write\_gate\_%' and tablename in (<the tables above>);
-- generates the statements. Nothing else changes: the tables, their grants and their permissive policies stay.

-- ── invoice_number_counters ──
-- next_invoice_seq, one upsert, called by invoiceService.issue as the issuing seat. Nothing deletes a counter; the delete is the same permission.
drop policy if exists "invoice_number_counters_write_gate_insert" on public.invoice_number_counters;
create policy "invoice_number_counters_write_gate_insert" on public.invoice_number_counters
  as restrictive for insert to authenticated
  with check ((select public.trz_may_see(account_id, array['invoices.create','invoices.admin'])));
drop policy if exists "invoice_number_counters_write_gate_update" on public.invoice_number_counters;
create policy "invoice_number_counters_write_gate_update" on public.invoice_number_counters
  as restrictive for update to authenticated
  using ((select public.trz_may_see(account_id, array['invoices.create','invoices.admin'])))
  with check ((select public.trz_may_see(account_id, array['invoices.create','invoices.admin'])));
drop policy if exists "invoice_number_counters_write_gate_delete" on public.invoice_number_counters;
create policy "invoice_number_counters_write_gate_delete" on public.invoice_number_counters
  as restrictive for delete to authenticated
  using ((select public.trz_may_see(account_id, array['invoices.create','invoices.admin'])));

-- ── credit_note_number_counters ──
-- next_credit_note_seq, one upsert, called by creditNoteService.issue as the issuing seat. Nothing deletes a counter; the delete is the same permission.
drop policy if exists "credit_note_number_counters_write_gate_insert" on public.credit_note_number_counters;
create policy "credit_note_number_counters_write_gate_insert" on public.credit_note_number_counters
  as restrictive for insert to authenticated
  with check ((select public.trz_may_see(account_id, array['invoices.create','invoices.admin'])));
drop policy if exists "credit_note_number_counters_write_gate_update" on public.credit_note_number_counters;
create policy "credit_note_number_counters_write_gate_update" on public.credit_note_number_counters
  as restrictive for update to authenticated
  using ((select public.trz_may_see(account_id, array['invoices.create','invoices.admin'])))
  with check ((select public.trz_may_see(account_id, array['invoices.create','invoices.admin'])));
drop policy if exists "credit_note_number_counters_write_gate_delete" on public.credit_note_number_counters;
create policy "credit_note_number_counters_write_gate_delete" on public.credit_note_number_counters
  as restrictive for delete to authenticated
  using ((select public.trz_may_see(account_id, array['invoices.create','invoices.admin'])));

-- ── lr_number_sequences ──
-- next_lr_number, an upsert in a loop, called by ops CreateDraftLR as the ops desk. Nothing deletes a sequence; the delete is the same permission.
drop policy if exists "lr_number_sequences_write_gate_insert" on public.lr_number_sequences;
create policy "lr_number_sequences_write_gate_insert" on public.lr_number_sequences
  as restrictive for insert to authenticated
  with check ((select public.trz_may_see(account_id, array['shipments.manage'])));
drop policy if exists "lr_number_sequences_write_gate_update" on public.lr_number_sequences;
create policy "lr_number_sequences_write_gate_update" on public.lr_number_sequences
  as restrictive for update to authenticated
  using ((select public.trz_may_see(account_id, array['shipments.manage'])))
  with check ((select public.trz_may_see(account_id, array['shipments.manage'])));
drop policy if exists "lr_number_sequences_write_gate_delete" on public.lr_number_sequences;
create policy "lr_number_sequences_write_gate_delete" on public.lr_number_sequences
  as restrictive for delete to authenticated
  using ((select public.trz_may_see(account_id, array['shipments.manage'])));

-- ── booking_customer_refs ──
-- INSERT by ops CreateBooking (shipments.manage); the portal request is submit_portal_booking, SECURITY DEFINER, and is not affected. Nothing updates or deletes a reference; those take the permission of the twin lr_customer_refs.
drop policy if exists "booking_customer_refs_write_gate_insert" on public.booking_customer_refs;
create policy "booking_customer_refs_write_gate_insert" on public.booking_customer_refs
  as restrictive for insert to authenticated
  with check ((select public.trz_may_see(account_id, array['shipments.manage'])));
drop policy if exists "booking_customer_refs_write_gate_update" on public.booking_customer_refs;
create policy "booking_customer_refs_write_gate_update" on public.booking_customer_refs
  as restrictive for update to authenticated
  using ((select public.trz_may_see(account_id, array['shipments.manage'])))
  with check ((select public.trz_may_see(account_id, array['shipments.manage'])));
drop policy if exists "booking_customer_refs_write_gate_delete" on public.booking_customer_refs;
create policy "booking_customer_refs_write_gate_delete" on public.booking_customer_refs
  as restrictive for delete to authenticated
  using ((select public.trz_may_see(account_id, array['shipments.manage'])));

-- ── photo_upload_staging ──
-- POST /photos/chunk: INSERT on the first chunk, UPDATE on every chunk, DELETE with the final one. One handler and one flow, so one set for the three commands.
drop policy if exists "photo_upload_staging_write_gate_insert" on public.photo_upload_staging;
create policy "photo_upload_staging_write_gate_insert" on public.photo_upload_staging
  as restrictive for insert to authenticated
  with check ((select public.trz_may_see(account_id, array['shipments.deliver'])));
drop policy if exists "photo_upload_staging_write_gate_update" on public.photo_upload_staging;
create policy "photo_upload_staging_write_gate_update" on public.photo_upload_staging
  as restrictive for update to authenticated
  using ((select public.trz_may_see(account_id, array['shipments.deliver'])))
  with check ((select public.trz_may_see(account_id, array['shipments.deliver'])));
drop policy if exists "photo_upload_staging_write_gate_delete" on public.photo_upload_staging;
create policy "photo_upload_staging_write_gate_delete" on public.photo_upload_staging
  as restrictive for delete to authenticated
  using ((select public.trz_may_see(account_id, array['shipments.deliver'])));

-- ── outbox ──
-- UPDATE only: the processor's claim (a row lock), markProcessed and recordFailure, as the seat that runs it. INSERT is the open decision above; there is no DELETE privilege, so no DELETE policy.
drop policy if exists "outbox_write_gate_update" on public.outbox;
create policy "outbox_write_gate_update" on public.outbox
  as restrictive for update to authenticated
  using ((select public.trz_may_see(account_id, array['notifications.dispatch'])))
  with check ((select public.trz_may_see(account_id, array['notifications.dispatch'])));
