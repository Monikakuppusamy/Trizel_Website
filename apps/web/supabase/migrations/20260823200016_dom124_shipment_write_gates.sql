-- dom124 · TRZ-179 · 1A-IAM-015 / GAP-S11 · the shipment and the notification record: writes are gated.
--
-- MEASURED BEFORE THIS FILE EXISTED (clean-room trizel_cleanroom_20261016153146, 16 Oct 2026, base
-- b54f197, seeded). Signed in as itself with RLS in force, BOTH a read-only seat (lsp_viewer) and a field
-- seat (lsp_driver) were admitted to write these tables, and the rows open to each were
--     house_records 66 · lr_packages 57 · lr_customer_refs 32 · bookings 8
--     master_shipments 11 · pre_alerts 8 · notification_dispatches 48
-- (UPDATE on all of them; DELETE too on lr_packages, lr_customer_refs, pre_alerts and notification_dispatches).
-- The driver seat reads no money table (dom064), which is why the invoice chain is not in its column, but
-- nothing stopped it writing the shipment, the booking and the notification log. transport_legs held no
-- row to probe. The reason is the template again: tenant isolation and nothing else.
--
-- HOW, AND WHY THE SETS ARE THESE: see dom122. The same pattern, the same helper, the same rule that the
-- database is the floor under the services.
--
--   table                     insert               update                                          delete
--   house_records             shipments.manage     manage|pickup|weigh|flight|deliver,             shipments.manage
--                                                  invoices.create|admin
--   lr_packages               shipments.manage     same                                            same
--   lr_customer_refs          manage|pickup        shipments.manage                                shipments.manage
--   transport_legs            shipments.manage     same                                            same
--   bookings                  shipments.manage     same                                            same
--   master_shipments          shipments.manage     shipments.manage|flight                         shipments.manage
--   pre_alerts                notifications.dispatch   same                                        same
--   notification_dispatches   notifications.dispatch   same                                        same
--
-- WHERE EACH COMES FROM. The ops desk creates the LR with its packages and customer references, the booking and
-- the master shipment (the registry in dom063 records shipments.manage for every one of those commands). A field
-- seat advances the LR through its own leg: shipments.pickup, shipments.weigh, shipments.deliver and
-- shipments.flight each update house_records, which is why the UPDATE set is the union of five. invoiceService
-- moves an LR to invoiced and creditNoteService moves it back, as the seat that issues, so invoices.create
-- and invoices.admin are on that UPDATE too. A driver also APPENDS customer references (ConfirmPickup,
-- UpdateCustomerRefs only ever insert), so shipments.pickup is on the lr_customer_refs INSERT and nowhere
-- else: nothing updates or deletes a reference, so those two commands are the desk's alone and a driver seat can
-- no longer wipe the references of every LR on the tenant. The flight legs update the master
-- (DepartAirport, ArriveDestination: shipments.flight). pre_alerts and notification_dispatches are written
-- by outboxProcessor, which runs as the seat that holds notifications.dispatch; the pre-alert is an upsert,
-- so it needs UPDATE as well as INSERT.
--
-- NOT AFFECTED, AND WHY. submit_portal_booking (the customer portal's booking request) and
-- trz_apply_mawb_assignment (the MAWB write path) are SECURITY DEFINER, so they write as their owner and a
-- policy `to authenticated` does not apply to them. The MAWB columns of master_shipments stay behind the
-- dom090 ticket guard, which is a trigger and unchanged. transport_legs has no writer in the code today; the
-- set is the ops desk because the desk owns the LR, and a field-leg writer widens it on purpose.
--
-- WHAT THIS DOES NOT CLAIM. A policy admits or refuses the ROW for a seat; it cannot say which COLUMN. A
-- seat that holds shipments.pickup (a driver) can still update any column of an LR it can see, status
-- included, directly in SQL; the legal transitions are lrStateMachine's, enforced in the services. What
-- changes is that a seat holding none of the permissions in the table above can no longer write these
-- tables at all: a read-only seat and the management seat on every table here, and an accounts seat on every
-- table here except the LR row itself, which it moves to invoiced and back.
--
-- TO TAKE THESE GATES OFF BY HAND. The per-file reverse of a migration that only alters tables an earlier file
-- owns declares the policies it leaves and drops none (dom064's does the same). Every policy this file creates
-- is named <table>_write_gate_insert, _update or _delete, so
--     select format('drop policy %I on public.%I;', policyname, tablename) from pg_policies
--      where schemaname = 'public' and policyname like '%\_write\_gate\_%' and tablename in (<the tables above>);
-- generates the statements. Nothing else changes: the tables, their grants and their permissive policies stay.

-- ── house_records ──
-- INSERT / DELETE: the ops desk (CreateDraftLR). UPDATE: every leg a seat performs (pickup, weigh, flight, deliver, manage) and the invoiced / credited status moves invoiceService and creditNoteService make.
drop policy if exists "house_records_write_gate_insert" on public.house_records;
create policy "house_records_write_gate_insert" on public.house_records
  as restrictive for insert to authenticated
  with check ((select public.trz_may_see(account_id, array['shipments.manage'])));
drop policy if exists "house_records_write_gate_update" on public.house_records;
create policy "house_records_write_gate_update" on public.house_records
  as restrictive for update to authenticated
  using ((select public.trz_may_see(account_id, array['shipments.manage','shipments.pickup','shipments.weigh','shipments.flight','shipments.deliver','invoices.create','invoices.admin'])))
  with check ((select public.trz_may_see(account_id, array['shipments.manage','shipments.pickup','shipments.weigh','shipments.flight','shipments.deliver','invoices.create','invoices.admin'])));
drop policy if exists "house_records_write_gate_delete" on public.house_records;
create policy "house_records_write_gate_delete" on public.house_records
  as restrictive for delete to authenticated
  using ((select public.trz_may_see(account_id, array['shipments.manage'])));

-- ── lr_packages ──
-- ops CreateDraftLR.
drop policy if exists "lr_packages_write_gate_insert" on public.lr_packages;
create policy "lr_packages_write_gate_insert" on public.lr_packages
  as restrictive for insert to authenticated
  with check ((select public.trz_may_see(account_id, array['shipments.manage'])));
drop policy if exists "lr_packages_write_gate_update" on public.lr_packages;
create policy "lr_packages_write_gate_update" on public.lr_packages
  as restrictive for update to authenticated
  using ((select public.trz_may_see(account_id, array['shipments.manage'])))
  with check ((select public.trz_may_see(account_id, array['shipments.manage'])));
drop policy if exists "lr_packages_write_gate_delete" on public.lr_packages;
create policy "lr_packages_write_gate_delete" on public.lr_packages
  as restrictive for delete to authenticated
  using ((select public.trz_may_see(account_id, array['shipments.manage'])));

-- ── lr_customer_refs ──
-- INSERT: ops CreateDraftLR (shipments.manage) and the driver commands ConfirmPickup / UpdateCustomerRefs (shipments.pickup), which only ever append. Nothing updates or deletes a reference, so those two commands are the desk alone.
drop policy if exists "lr_customer_refs_write_gate_insert" on public.lr_customer_refs;
create policy "lr_customer_refs_write_gate_insert" on public.lr_customer_refs
  as restrictive for insert to authenticated
  with check ((select public.trz_may_see(account_id, array['shipments.manage','shipments.pickup'])));
drop policy if exists "lr_customer_refs_write_gate_update" on public.lr_customer_refs;
create policy "lr_customer_refs_write_gate_update" on public.lr_customer_refs
  as restrictive for update to authenticated
  using ((select public.trz_may_see(account_id, array['shipments.manage'])))
  with check ((select public.trz_may_see(account_id, array['shipments.manage'])));
drop policy if exists "lr_customer_refs_write_gate_delete" on public.lr_customer_refs;
create policy "lr_customer_refs_write_gate_delete" on public.lr_customer_refs
  as restrictive for delete to authenticated
  using ((select public.trz_may_see(account_id, array['shipments.manage'])));

-- ── transport_legs ──
-- No code writes this table today. The ops desk owns the LR, so shipments.manage; a field-leg writer widens this on purpose.
drop policy if exists "transport_legs_write_gate_insert" on public.transport_legs;
create policy "transport_legs_write_gate_insert" on public.transport_legs
  as restrictive for insert to authenticated
  with check ((select public.trz_may_see(account_id, array['shipments.manage'])));
drop policy if exists "transport_legs_write_gate_update" on public.transport_legs;
create policy "transport_legs_write_gate_update" on public.transport_legs
  as restrictive for update to authenticated
  using ((select public.trz_may_see(account_id, array['shipments.manage'])))
  with check ((select public.trz_may_see(account_id, array['shipments.manage'])));
drop policy if exists "transport_legs_write_gate_delete" on public.transport_legs;
create policy "transport_legs_write_gate_delete" on public.transport_legs
  as restrictive for delete to authenticated
  using ((select public.trz_may_see(account_id, array['shipments.manage'])));

-- ── bookings ──
-- ops CreateBooking, DeclineBooking, CreateDraftLR. The portal request goes through submit_portal_booking, which is SECURITY DEFINER and not affected.
drop policy if exists "bookings_write_gate_insert" on public.bookings;
create policy "bookings_write_gate_insert" on public.bookings
  as restrictive for insert to authenticated
  with check ((select public.trz_may_see(account_id, array['shipments.manage'])));
drop policy if exists "bookings_write_gate_update" on public.bookings;
create policy "bookings_write_gate_update" on public.bookings
  as restrictive for update to authenticated
  using ((select public.trz_may_see(account_id, array['shipments.manage'])))
  with check ((select public.trz_may_see(account_id, array['shipments.manage'])));
drop policy if exists "bookings_write_gate_delete" on public.bookings;
create policy "bookings_write_gate_delete" on public.bookings
  as restrictive for delete to authenticated
  using ((select public.trz_may_see(account_id, array['shipments.manage'])));

-- ── master_shipments ──
-- ops CreateMasterShipment (shipments.manage); the flight legs DepartAirport / ArriveDestination (shipments.flight). The MAWB columns stay behind the dom090 ticket guard.
drop policy if exists "master_shipments_write_gate_insert" on public.master_shipments;
create policy "master_shipments_write_gate_insert" on public.master_shipments
  as restrictive for insert to authenticated
  with check ((select public.trz_may_see(account_id, array['shipments.manage'])));
drop policy if exists "master_shipments_write_gate_update" on public.master_shipments;
create policy "master_shipments_write_gate_update" on public.master_shipments
  as restrictive for update to authenticated
  using ((select public.trz_may_see(account_id, array['shipments.manage','shipments.flight'])))
  with check ((select public.trz_may_see(account_id, array['shipments.manage','shipments.flight'])));
drop policy if exists "master_shipments_write_gate_delete" on public.master_shipments;
create policy "master_shipments_write_gate_delete" on public.master_shipments
  as restrictive for delete to authenticated
  using ((select public.trz_may_see(account_id, array['shipments.manage'])));

-- ── pre_alerts ──
-- outboxProcessor, run by a seat holding notifications.dispatch (/svc/outbox/run); the pre-alert is an upsert, so UPDATE is needed as well as INSERT.
drop policy if exists "pre_alerts_write_gate_insert" on public.pre_alerts;
create policy "pre_alerts_write_gate_insert" on public.pre_alerts
  as restrictive for insert to authenticated
  with check ((select public.trz_may_see(account_id, array['notifications.dispatch'])));
drop policy if exists "pre_alerts_write_gate_update" on public.pre_alerts;
create policy "pre_alerts_write_gate_update" on public.pre_alerts
  as restrictive for update to authenticated
  using ((select public.trz_may_see(account_id, array['notifications.dispatch'])))
  with check ((select public.trz_may_see(account_id, array['notifications.dispatch'])));
drop policy if exists "pre_alerts_write_gate_delete" on public.pre_alerts;
create policy "pre_alerts_write_gate_delete" on public.pre_alerts
  as restrictive for delete to authenticated
  using ((select public.trz_may_see(account_id, array['notifications.dispatch'])));

-- ── notification_dispatches ──
-- outboxProcessor, same seat; it inserts a dispatch and later flips it sent or failed.
drop policy if exists "notification_dispatches_write_gate_insert" on public.notification_dispatches;
create policy "notification_dispatches_write_gate_insert" on public.notification_dispatches
  as restrictive for insert to authenticated
  with check ((select public.trz_may_see(account_id, array['notifications.dispatch'])));
drop policy if exists "notification_dispatches_write_gate_update" on public.notification_dispatches;
create policy "notification_dispatches_write_gate_update" on public.notification_dispatches
  as restrictive for update to authenticated
  using ((select public.trz_may_see(account_id, array['notifications.dispatch'])))
  with check ((select public.trz_may_see(account_id, array['notifications.dispatch'])));
drop policy if exists "notification_dispatches_write_gate_delete" on public.notification_dispatches;
create policy "notification_dispatches_write_gate_delete" on public.notification_dispatches
  as restrictive for delete to authenticated
  using ((select public.trz_may_see(account_id, array['notifications.dispatch'])));
