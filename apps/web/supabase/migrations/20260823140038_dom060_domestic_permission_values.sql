-- 060 · TRZ-PLT · AT-PLT-009 / AT-PLT-010 / AT-COM-017 · the permission VALUES only.
--
-- Why this file does nothing but `alter type ... add value`:
-- a value added to an enum cannot be USED until the transaction that added it commits. The
-- clean-room applies each migration with psql in autocommit, so a later FILE may use these, but a
-- later STATEMENT inside a `do $$ ... $$` block in this file could not. The platform's own schema
-- makes the same split (20250708231000_add_platform_permissions.sql adds the values,
-- 20250708232000_assign_platform_permissions_to_roles.sql grants them), and this follows it.
--
-- EVERY ONE OF THESE IS A VALUE ON public.app_permissions, the platform's own enum, read by the
-- platform's own public.has_permission(user, account, permission). There is no second permission
-- system in this build and there must never be: `role_permissions` is the table, `has_permission`
-- is the question, and these are additional answers to it.
--
-- WHAT WAS ALREADY THERE AND IS REUSED UNCHANGED (do not re-invent these):
--   shipments.view · shipments.create · shipments.manage · shipments.admin · shipments.track
--   invoices.view · invoices.create · invoices.process · invoices.approve · invoices.admin
--   purchase_orders.view · purchase_orders.manage
--   rate_cards.view · rate_cards.create · rate_cards.edit · rate_cards.approve · rate_cards.manage
--   vendors.view · vendors.manage · partners.manage
--   reports.view · reports.export · analytics.view · analytics.export
--   roles.manage · members.manage · invites.manage · settings.manage · billing.manage
--
-- WHAT IS NEW, AND WHY EACH ONE EXISTS RATHER THAN REUSING SOMETHING WIDER.

-- ── the five legs of a domestic shipment ─────────────────────────────────────────────────────
-- docs/01 §22 and the client's own brief §17.2-17.4 name driver, airport team and delivery team as
-- roles with no desktop analogue. Each does exactly one leg of the journey and must not be able to
-- do another's: a driver who held `shipments.manage` could depart a flight he is not at. So one
-- permission per leg, and the leg is the unit because the acts inside it are inseparable (a driver
-- who may confirm a pickup may enter the customer references he was handed at the same gate).
alter type public.app_permissions add value if not exists 'shipments.pickup';    -- ConfirmPickup, UpdateCustomerRefs, DepartForAirport
alter type public.app_permissions add value if not exists 'shipments.weigh';     -- ConfirmAirportArrival, ConfirmAirlineWeight
alter type public.app_permissions add value if not exists 'shipments.mawb';      -- AssignMAWB (which GENERATES the pre-alert)
alter type public.app_permissions add value if not exists 'shipments.flight';    -- DepartAirport, ArriveDestination
alter type public.app_permissions add value if not exists 'shipments.deliver';   -- DispatchForDelivery, ConfirmDelivery, CapturePOD, MarkPODReceived

-- ── the COM set, named by AT-COM-017 verbatim ────────────────────────────────────────────────
-- `costs.view` is the one that matters: the register's acceptance criterion is that it is FALSE for
-- every customer-facing role, and migrations/tests/plt_roles_permissions.test.sql asserts exactly
-- that over the whole role table rather than over a list someone typed.
alter type public.app_permissions add value if not exists 'customers.view';
alter type public.app_permissions add value if not exists 'customers.manage';
alter type public.app_permissions add value if not exists 'costs.view';

-- ── the surfaces that configure the system, which Broekman must own themselves ───────────────
-- A tenant that cannot maintain its own airports, charge codes, SAC mapping, weight brackets and
-- notification recipients is a tenant we administer for them. That is not a UAT.
alter type public.app_permissions add value if not exists 'reference_data.view';
alter type public.app_permissions add value if not exists 'reference_data.manage';
alter type public.app_permissions add value if not exists 'notifications.view';
alter type public.app_permissions add value if not exists 'notifications.manage';
-- Separate from `manage` on purpose: deciding who is notified and actually sending are different
-- acts, and the sending one runs the outbox against real recipients (SVC's Resend adapter).
alter type public.app_permissions add value if not exists 'notifications.dispatch';

-- ── documents ────────────────────────────────────────────────────────────────────────────────
-- Generating a tax invoice is an accounts act; reading the lorry receipt is an ops act. `documents`
-- rather than `invoices` because the same generator makes the LR and the air waybill record too.
alter type public.app_permissions add value if not exists 'documents.view';
alter type public.app_permissions add value if not exists 'documents.generate';

-- ── reports ──────────────────────────────────────────────────────────────────────────────────
-- reports.view / reports.export already exist. Rebuilding the reporting projection is maintenance,
-- not reading, and a viewer must not be able to make the numbers move under someone else.
alter type public.app_permissions add value if not exists 'reports.rebuild';

-- ── one value on an SVaaN-owned enum, for the same reason ────────────────────────────────────
-- public.field_persona (migration 010, extended by 011 with 'finance' and 033 with 'customer') has
-- no value for the management seat. packages/demo-api/routes/rpt.ts nonetheless gates the thirteen
-- reports on `REPORT_PERSONAS = {operations, supervisor, finance, management}` — a set containing a
-- persona the database cannot produce, so that fourth entry has never matched anything and the
-- management seat has been unable to read a report since RPT landed. Adding the value is the
-- smaller half of the fix; the role and its reports.view grant are in migration 061.
alter type public.field_persona add value if not exists 'management';
