-- dom122 · TRZ-179 · 1A-IAM-015 / GAP-S11 · the invoice chain: writes are gated at the database.
--
-- MEASURED BEFORE THIS FILE EXISTED (clean-room trizel_cleanroom_20261016153146, 16 Oct 2026, base
-- b54f197, seeded). Signed in as itself with RLS in force, a seat holding only read permissions (platform
-- role lsp_viewer: analytics.view, reports.view, shipments.view) was not refused an UPDATE on any of these
-- tables, and the rows open to it were
--     spend_authorisations 6 · customer_invoices 13 · customer_invoice_lines 72 · invoice_lr_links 19
--     credit_notes 1 · credit_note_lines 3 · provision_entries 11
-- It was not refused a DELETE on invoice_lr_links, credit_note_lines or provision_entries either, and it was
-- admitted to INSERT into spend_drawdown_ledger. The reason is the template every one of these tables carries:
--     using / with check (account_id = auth.uid() or public.has_role_on_account(account_id))
-- which is tenant isolation and nothing else. dom064 gated what these tables SHOW; it did not gate what
-- anyone may WRITE. The services assert the permission (invoiceService.CREATE_PERMISSIONS,
-- creditNoteService.CREATE_PERMISSIONS, provisionService.RECORD_PERMISSIONS, spendAuthService.PERMISSION),
-- and a service can be called wrongly, a new route can forget, and none of that gets past a policy.
--
-- HOW. The dom064 pattern, unchanged: every policy is `as restrictive`, so it ANDs onto the permissive
-- tenant policies and takes access away without touching them; `to authenticated`, so service_role and the
-- table owner are untouched, which keeps the SECURITY DEFINER paths working; one policy per command and no
-- `for all` (a `for all` restrictive policy would also restrict SELECT). The sets are text[] literals
-- inside each policy so the expression stays inlinable, and `trz_may_see` is dom061's helper, which also
-- admits a caller on their OWN personal account (no membership row, no role).
--
-- THE SETS, AND WHERE EACH COMES FROM. The database is the floor under the services, so each set is the
-- union of what every code path that performs that command on that table asserts, and not a new opinion.
-- domestic/packages/domain/tests/writeGates.integration.test.ts keeps it so: it imports the service constants and
-- fails if a service ever asks for a permission the policy does not admit.
--
--   table                    insert                       update                        delete
--   customer_invoices        invoices.create|admin        same                          same
--   customer_invoice_lines   same                         same                          same
--   invoice_lr_links         same                         same (a credit note releases) same (cancelDraft)
--   credit_notes             same                         same (issue, cancel)          same
--   credit_note_lines        same                         same                          same
--   invoice_receipts         process|create|admin         (append-only: none)           (append-only: none)
--   provision_entries        create|admin (issue trigger) process|create|admin          create|admin
--   spend_authorisations     purchase_orders.manage       manage|invoices.create|admin  purchase_orders.manage
--   spend_drawdown_ledger    invoices.create|admin        (append-only: none)           (append-only: none)
--
-- Three of the rows are not obvious and each is the same fact: draw_down_spend_authorisation,
-- reverse_spend_drawdown (dom014, dom017) and provision_entry_for_issued_invoice (dom018) are SECURITY
-- INVOKER, so they write the ledger, the authorisation and the tracker AS THE SEAT THAT ISSUES, who holds
-- invoices.create or invoices.admin. That is why the issuing permission is on the ledger insert, on the
-- tracker insert and on the authorisation UPDATE (an authorisation flips to exhausted inside the draw).
-- A set that left it off would refuse the issue of an invoice. invoices.process records receipts and
-- tracker acts (RECORD_PERMISSIONS) and cannot issue, so it is on those two and nowhere else.
--
-- CORRECTION TO THE BRIEF THIS WAS WRITTEN FROM. spend_drawdown_ledger and invoice_receipts are NOT
-- `grant select, insert, update, delete`: dom014 and dom018 grant them select and insert only, and give
-- them no permissive UPDATE or DELETE policy either, so they are append-only twice over (a cheque that
-- bounces is a `reversal` row, not an edit). That is the convention for an append-only table
-- (domestic/docs/isolation-convention.md section 2: the policies are "not always false, simply absent"), and
-- this file keeps to it: these two tables get an INSERT gate and NOTHING for UPDATE or DELETE. A deny-all
-- policy would change no outcome and would contradict the convention. What replaces it is a test:
-- fin_write_gates.test.sql asserts that authenticated holds no UPDATE or DELETE privilege on either, that no
-- permissive UPDATE or DELETE policy exists, and that every seat is refused, so the append-only rule breaks a
-- test the day a GRANT or a permissive policy appears. The audit's MISSING_POLICY count (83) is unchanged.
--
-- WHAT THIS DOES NOT CLAIM.
--   * A seat that holds the permission can still write any column of any row it can see. RLS has no
--     column rule; that is what the triggers are for. An ISSUED invoice is sealed by dom121.
--   * invoice_number_counters and credit_note_number_counters are written by next_invoice_seq and
--     next_credit_note_seq (SECURITY INVOKER) and are NOT gated here; they were not in scope. They are
--     listed as known open in writeGates.integration.test.ts, so closing them has to edit that list.
--   * Nothing is logged by this file, and a refusal is not always an error. An INSERT the gate refuses raises
--     42501. An UPDATE or DELETE it refuses raises nothing: the policy hides the row, the statement changes no
--     row and returns success, and only its row count says so. (Until 18 Oct 2026 this paragraph said the
--     database log already records a refusal where "no row matched"; it does not, because nothing is raised.
--     Corrected under TRZ-201, which also makes the demo API's command handlers count the rows their UPDATEs
--     change; see domestic/docs/isolation-convention.md section 2.2 rule 7.) There is no separate audit table
--     of refusals.
--   * A seat that cannot READ an invoice is stopped by the dom017 and dom018 BEFORE INSERT guards (FN007,
--     FN010) before a policy is reached, because a BEFORE trigger runs ahead of the row-level check. It is
--     still a refusal; it is just not this file's.
--
-- TO TAKE THESE GATES OFF BY HAND. The per-file reverse of a migration that only alters tables an earlier file
-- owns declares the policies it leaves and drops none (dom064's does the same). Every policy this file creates
-- is named <table>_write_gate_insert, _update or _delete, so
--     select format('drop policy %I on public.%I;', policyname, tablename) from pg_policies
--      where schemaname = 'public' and policyname like '%\_write\_gate\_%' and tablename in (<the tables above>);
-- generates the statements. Nothing else changes: the tables, their grants and their permissive policies stay.

-- ── customer_invoices ──
-- invoiceService: generate, issue, cancelDraft (CREATE_PERMISSIONS). An issued row is sealed by dom121 on top of this.
drop policy if exists "customer_invoices_write_gate_insert" on public.customer_invoices;
create policy "customer_invoices_write_gate_insert" on public.customer_invoices
  as restrictive for insert to authenticated
  with check ((select public.trz_may_see(account_id, array['invoices.create','invoices.admin'])));
drop policy if exists "customer_invoices_write_gate_update" on public.customer_invoices;
create policy "customer_invoices_write_gate_update" on public.customer_invoices
  as restrictive for update to authenticated
  using ((select public.trz_may_see(account_id, array['invoices.create','invoices.admin'])))
  with check ((select public.trz_may_see(account_id, array['invoices.create','invoices.admin'])));
drop policy if exists "customer_invoices_write_gate_delete" on public.customer_invoices;
create policy "customer_invoices_write_gate_delete" on public.customer_invoices
  as restrictive for delete to authenticated
  using ((select public.trz_may_see(account_id, array['invoices.create','invoices.admin'])));

-- ── customer_invoice_lines ──
-- invoiceService.insertDraft. Never written after issue (dom121).
drop policy if exists "customer_invoice_lines_write_gate_insert" on public.customer_invoice_lines;
create policy "customer_invoice_lines_write_gate_insert" on public.customer_invoice_lines
  as restrictive for insert to authenticated
  with check ((select public.trz_may_see(account_id, array['invoices.create','invoices.admin'])));
drop policy if exists "customer_invoice_lines_write_gate_update" on public.customer_invoice_lines;
create policy "customer_invoice_lines_write_gate_update" on public.customer_invoice_lines
  as restrictive for update to authenticated
  using ((select public.trz_may_see(account_id, array['invoices.create','invoices.admin'])))
  with check ((select public.trz_may_see(account_id, array['invoices.create','invoices.admin'])));
drop policy if exists "customer_invoice_lines_write_gate_delete" on public.customer_invoice_lines;
create policy "customer_invoice_lines_write_gate_delete" on public.customer_invoice_lines
  as restrictive for delete to authenticated
  using ((select public.trz_may_see(account_id, array['invoices.create','invoices.admin'])));

-- ── invoice_lr_links ──
-- invoiceService inserts at generation and deletes at cancelDraft; creditNoteService UPDATES released_at / release_reason on a full credit note.
drop policy if exists "invoice_lr_links_write_gate_insert" on public.invoice_lr_links;
create policy "invoice_lr_links_write_gate_insert" on public.invoice_lr_links
  as restrictive for insert to authenticated
  with check ((select public.trz_may_see(account_id, array['invoices.create','invoices.admin'])));
drop policy if exists "invoice_lr_links_write_gate_update" on public.invoice_lr_links;
create policy "invoice_lr_links_write_gate_update" on public.invoice_lr_links
  as restrictive for update to authenticated
  using ((select public.trz_may_see(account_id, array['invoices.create','invoices.admin'])))
  with check ((select public.trz_may_see(account_id, array['invoices.create','invoices.admin'])));
drop policy if exists "invoice_lr_links_write_gate_delete" on public.invoice_lr_links;
create policy "invoice_lr_links_write_gate_delete" on public.invoice_lr_links
  as restrictive for delete to authenticated
  using ((select public.trz_may_see(account_id, array['invoices.create','invoices.admin'])));

-- ── credit_notes ──
-- creditNoteService: create, issue, cancel (CREATE_PERMISSIONS).
drop policy if exists "credit_notes_write_gate_insert" on public.credit_notes;
create policy "credit_notes_write_gate_insert" on public.credit_notes
  as restrictive for insert to authenticated
  with check ((select public.trz_may_see(account_id, array['invoices.create','invoices.admin'])));
drop policy if exists "credit_notes_write_gate_update" on public.credit_notes;
create policy "credit_notes_write_gate_update" on public.credit_notes
  as restrictive for update to authenticated
  using ((select public.trz_may_see(account_id, array['invoices.create','invoices.admin'])))
  with check ((select public.trz_may_see(account_id, array['invoices.create','invoices.admin'])));
drop policy if exists "credit_notes_write_gate_delete" on public.credit_notes;
create policy "credit_notes_write_gate_delete" on public.credit_notes
  as restrictive for delete to authenticated
  using ((select public.trz_may_see(account_id, array['invoices.create','invoices.admin'])));

-- ── credit_note_lines ──
-- creditNoteService.create.
drop policy if exists "credit_note_lines_write_gate_insert" on public.credit_note_lines;
create policy "credit_note_lines_write_gate_insert" on public.credit_note_lines
  as restrictive for insert to authenticated
  with check ((select public.trz_may_see(account_id, array['invoices.create','invoices.admin'])));
drop policy if exists "credit_note_lines_write_gate_update" on public.credit_note_lines;
create policy "credit_note_lines_write_gate_update" on public.credit_note_lines
  as restrictive for update to authenticated
  using ((select public.trz_may_see(account_id, array['invoices.create','invoices.admin'])))
  with check ((select public.trz_may_see(account_id, array['invoices.create','invoices.admin'])));
drop policy if exists "credit_note_lines_write_gate_delete" on public.credit_note_lines;
create policy "credit_note_lines_write_gate_delete" on public.credit_note_lines
  as restrictive for delete to authenticated
  using ((select public.trz_may_see(account_id, array['invoices.create','invoices.admin'])));

-- ── invoice_receipts ──
-- provisionService.recordReceipt / reverseReceipt (RECORD_PERMISSIONS). Append-only by grant and by the absence of a permissive UPDATE or DELETE policy, so there is nothing to gate beyond the INSERT.
drop policy if exists "invoice_receipts_write_gate_insert" on public.invoice_receipts;
create policy "invoice_receipts_write_gate_insert" on public.invoice_receipts
  as restrictive for insert to authenticated
  with check ((select public.trz_may_see(account_id, array['invoices.process','invoices.create','invoices.admin'])));

-- ── provision_entries ──
-- INSERT by the dom018 issue trigger, as the issuing seat; UPDATE by provisionService (RECORD_PERMISSIONS); DELETE only by cascade from a deleted draft invoice.
drop policy if exists "provision_entries_write_gate_insert" on public.provision_entries;
create policy "provision_entries_write_gate_insert" on public.provision_entries
  as restrictive for insert to authenticated
  with check ((select public.trz_may_see(account_id, array['invoices.create','invoices.admin'])));
drop policy if exists "provision_entries_write_gate_update" on public.provision_entries;
create policy "provision_entries_write_gate_update" on public.provision_entries
  as restrictive for update to authenticated
  using ((select public.trz_may_see(account_id, array['invoices.process','invoices.create','invoices.admin'])))
  with check ((select public.trz_may_see(account_id, array['invoices.process','invoices.create','invoices.admin'])));
drop policy if exists "provision_entries_write_gate_delete" on public.provision_entries;
create policy "provision_entries_write_gate_delete" on public.provision_entries
  as restrictive for delete to authenticated
  using ((select public.trz_may_see(account_id, array['invoices.create','invoices.admin'])));

-- ── spend_authorisations ──
-- spendAuthService (purchase_orders.manage) for create / edit / supersede; draw_down_spend_authorisation and reverse_spend_drawdown UPDATE it as the issuing seat.
drop policy if exists "spend_authorisations_write_gate_insert" on public.spend_authorisations;
create policy "spend_authorisations_write_gate_insert" on public.spend_authorisations
  as restrictive for insert to authenticated
  with check ((select public.trz_may_see(account_id, array['purchase_orders.manage'])));
drop policy if exists "spend_authorisations_write_gate_update" on public.spend_authorisations;
create policy "spend_authorisations_write_gate_update" on public.spend_authorisations
  as restrictive for update to authenticated
  using ((select public.trz_may_see(account_id, array['purchase_orders.manage','invoices.create','invoices.admin'])))
  with check ((select public.trz_may_see(account_id, array['purchase_orders.manage','invoices.create','invoices.admin'])));
drop policy if exists "spend_authorisations_write_gate_delete" on public.spend_authorisations;
create policy "spend_authorisations_write_gate_delete" on public.spend_authorisations
  as restrictive for delete to authenticated
  using ((select public.trz_may_see(account_id, array['purchase_orders.manage'])));

-- ── spend_drawdown_ledger ──
-- draw_down_spend_authorisation and reverse_spend_drawdown INSERT as the issuing seat. Append-only by grant and by the absence of a permissive UPDATE or DELETE policy, so there is nothing to gate beyond the INSERT.
drop policy if exists "spend_drawdown_ledger_write_gate_insert" on public.spend_drawdown_ledger;
create policy "spend_drawdown_ledger_write_gate_insert" on public.spend_drawdown_ledger
  as restrictive for insert to authenticated
  with check ((select public.trz_may_see(account_id, array['invoices.create','invoices.admin'])));
