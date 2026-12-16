-- dom125 · TRZ-180 · the reporting projection: writes are gated.
--
-- MEASURED BEFORE THIS FILE EXISTED (clean-room trizel_cleanroom_20261016170207, 16 Oct 2026, dom001 to dom124
-- applied, seeded). Signed in as itself with RLS in force, every one of four seats tried was admitted to INSERT
-- into, and to UPDATE and DELETE every row of, all six of these tables: the read-only seat (platform role lsp_viewer,
-- which holds seven permissions, every one of them a .view), the accounts seat (lsp_accounts), the management seat
-- (lsp_management) and the ops desk (lsp_operations_manager). The rows open to each, in the one seeded tenant, were
--     rpt_shipment_facts 65 · rpt_invoice_facts 13 · rpt_invoice_lr_facts 19 · rpt_cost_facts 126
--     rpt_po_facts 6 · rpt_projection_state 1
-- The reason is the template dom040 gave all six, plus a full DML grant to authenticated:
--     using / with check (account_id = auth.uid() or public.has_role_on_account(account_id))
-- which is tenant isolation and nothing else. dom064 and dom113 gate what these tables SHOW (rpt_shipment_facts and
-- rpt_cost_facts by cost and GP visibility, the other three facts tables by the invoice and PO sets); nothing gated
-- what anyone may WRITE. rpt_projection_state has no visibility gate at all, so any member of the tenant reads and
-- writes it. The thirteen report views (dom042) read the five fact tables, and dom043's guard fails when a report
-- reads anything else; rpt_projection_state is the cursor the report index endpoint reports on.
--
-- HOW. The dom122 pattern, unchanged: every policy is `as restrictive`, so it ANDs onto the permissive tenant
-- policies and takes access away without touching them; `to authenticated`, so service_role and the table owner are
-- untouched; one policy per command and no `for all`; the set is a text[] literal inside each policy so the
-- expression stays inlinable; `trz_may_see` is dom061's helper, which also admits a caller on their OWN personal
-- account. Nothing is revoked: the grants are as dom040 left them.
--
-- THE SET, AND WHERE IT COMES FROM. Two permissions on every command of every table: reports.rebuild and
-- invoices.process. Every writer of these tables is one of five functions from dom041 (rpt_project_shipment was
-- redefined by dom098), all SECURITY INVOKER by dom041's own decision, so they write AS THE SEAT THAT CALLS THEM, and the
-- permission of that seat is what the policies have to admit. Outside the tests and the seeds the only callers are the two
-- staff routes /rpt/projection/refresh and /rpt/projection/consume (packages/demo-api/routes/rpt.ts). The registry (dom063)
-- records reports.rebuild as the required permission of both; the routes themselves admit the personas operations,
-- supervisor and finance (PROJECTION_PERSONAS), which is wider than the registry on one point (next section). The gate is
-- the UNION of the two, because the database is the floor under the routes and a floor that refuses what its route offers
-- breaks the route (isolation-convention section 2.2, rule 2). The seeds (seed-demo-rpt.sql, seed-demo-fin2.sql) call the
-- same functions as the connecting role, not as authenticated, and these policies apply to authenticated only.
--
--   table                    insert   update   delete   written by
--   rpt_shipment_facts       yes      yes      yes      rpt_project_shipment (upsert); refresh deletes facts whose LR is gone
--   rpt_invoice_facts        yes      yes      yes      rpt_project_invoice (upsert); refresh deletes facts whose invoice is gone
--   rpt_invoice_lr_facts     yes      no       yes      rpt_project_invoice deletes then inserts; refresh deletes orphans
--   rpt_cost_facts           yes      no       yes      rpt_project_shipment deletes then inserts; refresh deletes orphans
--   rpt_po_facts             yes      yes      yes      rpt_project_po (upsert); refresh deletes facts whose PO is gone
--   rpt_projection_state     yes      yes      no       rpt_refresh_reporting_projection (upsert), rpt_consume_events
--
-- Where the table says "no", no code performs that command, so it takes the same set: a command nothing performs belongs
-- to the narrowest owning set (isolation-convention section 2.2, rule 2), and the owner of the projection is the seat that
-- rebuilds it. The projector updates four of the tables and deletes from five, which is why the gate covers UPDATE and
-- DELETE and not only INSERT.
-- Who holds them, in the live catalogue at the time of writing, of the 25 platform roles: reports.rebuild is held by
-- lsp_account_manager, lsp_management, lsp_operations_manager, lsp_owner and owner; invoices.process by lsp_account_manager,
-- lsp_accounts, lsp_billing_specialist, lsp_owner, owner and the platform audit roles invoice_admin and invoice_processor.
-- Together that is nine roles; the other sixteen, among them the read-only seat (lsp_viewer, seven permissions, every one a
-- .view) and the driver, airport and delivery seats, hold neither.
--
-- WHERE THE ROUTES AND THE REGISTRY DISAGREE, AND WHAT THIS FILE DOES ABOUT IT. Seat by seat, through
-- public.trz_personas_for_role (dom062):
--     lsp_accounts, lsp_billing_specialist  (persona finance)    route admits it, reports.rebuild is not held
--     lsp_management                        (persona management) route refuses it, reports.rebuild is held
-- Every other role that presents a persona agrees. pltNegativePaths.integration.test.ts compares the persona gate to the
-- permission matrix for the COMMAND rows of the registry only, so this difference has not been in a test.
-- For the two finance roles the route is the wider of the two, so the gate admits them through invoices.process, which
-- both hold: the route's flow is unchanged, and the seats that hold neither permission are the ones that lose the ability to
-- write these tables. For lsp_management the route is the narrower, which is the normal direction for a service on top of a
-- floor: the database admits it, the route refuses it. A database floor that kept the finance seats out would turn their
-- click on "Catch up" or "Rebuild" in the reports shell from an HTTP 200 into a Postgres 42501 answered as HTTP 500.
-- Whether finance should rebuild at all is a decision about the matrix, grant reports.rebuild to the finance roles or narrow
-- the route and the registry rows, and either answer settles it; once it is taken the invoices.process leg can be dropped
-- from these policies in one migration. rpt_reports.test.sql rebuilds as the tenant owner and plt_role_isolation.test.sql as
-- postgres, so neither depends on the finance seats.
--
-- WHAT THIS DOES NOT CLAIM.
--   * A seat that holds either permission can still write any column of any row of these tables it can see. RLS has no
--     column rule. What changes is that a seat holding neither can no longer write the tables the reports read; the
--     projector rewrites a row from its sources each time it projects it.
--   * The projector runs with RLS in force (dom041's header), so what a rebuild reads is what the calling seat can
--     read under dom064 and dom113. That is dom041's design and is not changed here; this file only narrows who
--     may start a rebuild.
--   * Reads are unchanged. Who may SEE these tables is dom064 and dom113.
--   * This file adds no audit record of a refusal: a refused write is an ordinary Postgres error (42501) or a
--     statement that matched no row.
--
-- TO TAKE THESE GATES OFF BY HAND. The per-file reverse of a migration that only alters tables an earlier file owns
-- declares the policies it leaves and drops none (dom064's does the same). Every policy this file creates is named
-- <table>_write_gate_insert, _update or _delete, so
--     select format('drop policy %I on public.%I;', policyname, tablename) from pg_policies
--      where schemaname = 'public' and policyname like '%\_write\_gate\_%' and tablename in (<the tables above>);
-- generates the statements. Nothing else changes: the tables, their grants and their permissive policies stay.

-- ── rpt_shipment_facts ──
-- rpt_project_shipment upserts one row per LR; rpt_refresh_reporting_projection deletes a fact whose LR is gone.
drop policy if exists "rpt_shipment_facts_write_gate_insert" on public.rpt_shipment_facts;
create policy "rpt_shipment_facts_write_gate_insert" on public.rpt_shipment_facts
  as restrictive for insert to authenticated
  with check ((select public.trz_may_see(account_id, array['reports.rebuild', 'invoices.process'])));
drop policy if exists "rpt_shipment_facts_write_gate_update" on public.rpt_shipment_facts;
create policy "rpt_shipment_facts_write_gate_update" on public.rpt_shipment_facts
  as restrictive for update to authenticated
  using ((select public.trz_may_see(account_id, array['reports.rebuild', 'invoices.process'])))
  with check ((select public.trz_may_see(account_id, array['reports.rebuild', 'invoices.process'])));
drop policy if exists "rpt_shipment_facts_write_gate_delete" on public.rpt_shipment_facts;
create policy "rpt_shipment_facts_write_gate_delete" on public.rpt_shipment_facts
  as restrictive for delete to authenticated
  using ((select public.trz_may_see(account_id, array['reports.rebuild', 'invoices.process'])));

-- ── rpt_invoice_facts ──
-- rpt_project_invoice upserts one row per invoice; refresh deletes a fact whose invoice is gone.
drop policy if exists "rpt_invoice_facts_write_gate_insert" on public.rpt_invoice_facts;
create policy "rpt_invoice_facts_write_gate_insert" on public.rpt_invoice_facts
  as restrictive for insert to authenticated
  with check ((select public.trz_may_see(account_id, array['reports.rebuild', 'invoices.process'])));
drop policy if exists "rpt_invoice_facts_write_gate_update" on public.rpt_invoice_facts;
create policy "rpt_invoice_facts_write_gate_update" on public.rpt_invoice_facts
  as restrictive for update to authenticated
  using ((select public.trz_may_see(account_id, array['reports.rebuild', 'invoices.process'])))
  with check ((select public.trz_may_see(account_id, array['reports.rebuild', 'invoices.process'])));
drop policy if exists "rpt_invoice_facts_write_gate_delete" on public.rpt_invoice_facts;
create policy "rpt_invoice_facts_write_gate_delete" on public.rpt_invoice_facts
  as restrictive for delete to authenticated
  using ((select public.trz_may_see(account_id, array['reports.rebuild', 'invoices.process'])));

-- ── rpt_invoice_lr_facts ──
-- rpt_project_invoice deletes the (invoice, LR) rows of one invoice and inserts them again; refresh deletes orphans. Nothing updates a row; the UPDATE gate is the same permission.
drop policy if exists "rpt_invoice_lr_facts_write_gate_insert" on public.rpt_invoice_lr_facts;
create policy "rpt_invoice_lr_facts_write_gate_insert" on public.rpt_invoice_lr_facts
  as restrictive for insert to authenticated
  with check ((select public.trz_may_see(account_id, array['reports.rebuild', 'invoices.process'])));
drop policy if exists "rpt_invoice_lr_facts_write_gate_update" on public.rpt_invoice_lr_facts;
create policy "rpt_invoice_lr_facts_write_gate_update" on public.rpt_invoice_lr_facts
  as restrictive for update to authenticated
  using ((select public.trz_may_see(account_id, array['reports.rebuild', 'invoices.process'])))
  with check ((select public.trz_may_see(account_id, array['reports.rebuild', 'invoices.process'])));
drop policy if exists "rpt_invoice_lr_facts_write_gate_delete" on public.rpt_invoice_lr_facts;
create policy "rpt_invoice_lr_facts_write_gate_delete" on public.rpt_invoice_lr_facts
  as restrictive for delete to authenticated
  using ((select public.trz_may_see(account_id, array['reports.rebuild', 'invoices.process'])));

-- ── rpt_cost_facts ──
-- rpt_project_shipment deletes the cost facts of one LR and inserts them again; refresh deletes orphans. Nothing updates a row; the UPDATE gate is the same permission.
drop policy if exists "rpt_cost_facts_write_gate_insert" on public.rpt_cost_facts;
create policy "rpt_cost_facts_write_gate_insert" on public.rpt_cost_facts
  as restrictive for insert to authenticated
  with check ((select public.trz_may_see(account_id, array['reports.rebuild', 'invoices.process'])));
drop policy if exists "rpt_cost_facts_write_gate_update" on public.rpt_cost_facts;
create policy "rpt_cost_facts_write_gate_update" on public.rpt_cost_facts
  as restrictive for update to authenticated
  using ((select public.trz_may_see(account_id, array['reports.rebuild', 'invoices.process'])))
  with check ((select public.trz_may_see(account_id, array['reports.rebuild', 'invoices.process'])));
drop policy if exists "rpt_cost_facts_write_gate_delete" on public.rpt_cost_facts;
create policy "rpt_cost_facts_write_gate_delete" on public.rpt_cost_facts
  as restrictive for delete to authenticated
  using ((select public.trz_may_see(account_id, array['reports.rebuild', 'invoices.process'])));

-- ── rpt_po_facts ──
-- rpt_project_po upserts one row per blanket PO; refresh deletes a fact whose PO is gone.
drop policy if exists "rpt_po_facts_write_gate_insert" on public.rpt_po_facts;
create policy "rpt_po_facts_write_gate_insert" on public.rpt_po_facts
  as restrictive for insert to authenticated
  with check ((select public.trz_may_see(account_id, array['reports.rebuild', 'invoices.process'])));
drop policy if exists "rpt_po_facts_write_gate_update" on public.rpt_po_facts;
create policy "rpt_po_facts_write_gate_update" on public.rpt_po_facts
  as restrictive for update to authenticated
  using ((select public.trz_may_see(account_id, array['reports.rebuild', 'invoices.process'])))
  with check ((select public.trz_may_see(account_id, array['reports.rebuild', 'invoices.process'])));
drop policy if exists "rpt_po_facts_write_gate_delete" on public.rpt_po_facts;
create policy "rpt_po_facts_write_gate_delete" on public.rpt_po_facts
  as restrictive for delete to authenticated
  using ((select public.trz_may_see(account_id, array['reports.rebuild', 'invoices.process'])));

-- ── rpt_projection_state ──
-- rpt_refresh_reporting_projection upserts the per-tenant cursor and rpt_consume_events creates it if absent and advances it. Nothing deletes a row; the DELETE gate is the same permission.
drop policy if exists "rpt_projection_state_write_gate_insert" on public.rpt_projection_state;
create policy "rpt_projection_state_write_gate_insert" on public.rpt_projection_state
  as restrictive for insert to authenticated
  with check ((select public.trz_may_see(account_id, array['reports.rebuild', 'invoices.process'])));
drop policy if exists "rpt_projection_state_write_gate_update" on public.rpt_projection_state;
create policy "rpt_projection_state_write_gate_update" on public.rpt_projection_state
  as restrictive for update to authenticated
  using ((select public.trz_may_see(account_id, array['reports.rebuild', 'invoices.process'])))
  with check ((select public.trz_may_see(account_id, array['reports.rebuild', 'invoices.process'])));
drop policy if exists "rpt_projection_state_write_gate_delete" on public.rpt_projection_state;
create policy "rpt_projection_state_write_gate_delete" on public.rpt_projection_state
  as restrictive for delete to authenticated
  using ((select public.trz_may_see(account_id, array['reports.rebuild', 'invoices.process'])));
