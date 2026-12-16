-- 063 · TRZ-PLT · AT-PLT-015 · the write-path registry.
--
-- AT-PLT-015 asks for a negative suite proving "every write path that matters per-role rejects a
-- spoofed role claim, and that persona resolution + RLS agree (no path where API allows what RLS
-- denies or vice versa)". A suite that lists a few endpoints proves the endpoints it lists. The
-- standard this build already set is TRZ-COM's AT-COM-014: DERIVE the surface from the source and
-- fail when something new appears unclassified.
--
-- So the surface lives here, as data, and three things are compared against it:
--   1. the HTTP paths, scanned out of packages/demo-api/*.ts by the vitest census;
--   2. the mobile command catalogue, scanned out of server.ts's ALLOWED map and its switch;
--   3. the ops command catalogue, scanned out of routes/ops.ts's OPS_ALLOWED map and its switch.
-- A path in the source and not here, or here and not in the source, is a failure. A command whose
-- persona list disagrees with the permissions named here is a failure. That is the property that
-- makes this survive the next lane.
--
-- IT IS ALSO THE ONE PLACE THE TWO AUTHORISATION LAYERS ARE STATED TOGETHER. Today the demo API
-- gates on a persona string; the database gates on has_permission. `required_permissions` is what
-- the platform says, `personas_today` is what the running code says, and
-- packages/domain/tests/pltNegativePaths.integration.test.ts asserts they agree for every row.
-- When they stop agreeing, that is a defect in whichever one moved, and it is named.

create table if not exists public.trz_write_paths (
  path_key             text        not null,   -- EXACTLY what the source census emits for this route
  method               text        not null check (method in ('GET','POST','PATCH','PUT','DELETE','*')),
  command              text        not null default '',   -- for /commands and /ops/commands: the command_type; '' = the route itself
  surface              text        not null check (surface in ('field_app','ops_desktop','finance','commercial','documents','services','reports','portal','admin','platform')),
  audience             text        not null check (audience in ('public','staff','customer')),
  is_write             boolean     not null,
  required_permissions text[]      not null default '{}',   -- caller needs ANY of these; {} = none required
  personas_today       text[]      not null default '{}',   -- what the RUNNING demo API allows today
  note                 text        not null,
  primary key (path_key, method, command)
);
comment on table public.trz_write_paths is
  'AT-PLT-015 · every route and command this system serves, what permission it requires, and which demo personas the running code lets through today. The vitest census derives the same set from source and fails when the two disagree.';
comment on column public.trz_write_paths.personas_today is
  'The demo API''s CURRENT persona gate, recorded so the negative suite can assert it agrees with required_permissions. Empty means the route has no persona gate at all - which is itself a finding, not an omission.';

alter table public.trz_write_paths enable row level security;
drop policy if exists "trz_write_paths_select_policy" on public.trz_write_paths;
create policy "trz_write_paths_select_policy" on public.trz_write_paths for select to authenticated using (true);
grant select on table public.trz_write_paths to authenticated, service_role;

-- ─────────────────────────────────────────────────────────────────────────────────────────────
insert into public.trz_write_paths (path_key, method, command, surface, audience, is_write, required_permissions, personas_today, note) values

-- ── unauthenticated ──────────────────────────────────────────────────────────────────────────
('/version',           'GET', '', 'platform', 'public', false, '{}', '{}', 'Contract negotiation. No session exists yet.'),
('/auth/login',        'POST', '', 'platform', 'public', true,  '{}', '{}', 'DEMO ONLY sign-in against field_personas.demo_secret_hash. Replaced by Supabase Auth (T-1602).'),
('/auth/refresh',      'POST', '', 'platform', 'public', true,  '{}', '{}', 'Refresh-token exchange. Demo in-memory store.'),
('/auth/otp/request',  'POST', '', 'platform', 'public', true,  '{}', '{}', 'DEC-19 phone + one-time code. Answers identically for a known and an unknown number so a phone cannot be probed.'),
('/auth/otp/verify',   'POST', '', 'platform', 'public', true,  '{}', '{}', 'DEC-19 code verification. Issues the session; the persona is server-resolved, never asserted.'),

-- ── the mobile engine ────────────────────────────────────────────────────────────────────────
('/changes',      'GET', '', 'field_app', 'staff', false, '{shipments.view}', '{}',
  'Cursor-paged projection of domain_events into LrCards. RLS scopes it to the caller''s account; no persona gate.'),
('/commands',     'POST', '', 'field_app', 'staff', true,  '{}', '{driver,airport,delivery,supervisor,operations}',
  'The command dispatcher. Authorisation is per COMMAND - the rows below - not on the endpoint.'),
('/photos/chunk', 'POST', '', 'field_app', 'staff', true,  '{shipments.deliver}', '{}',
  'Resumable POD photo upload. The only body-bearing write in the field app; a POD belongs to the delivery leg.'),
('/photos/status','GET', '', 'field_app', 'staff', false, '{documents.view}', '{}', 'Upload progress for one operation_id.'),
('/photos/file',  'GET', '', 'field_app', 'staff', false, '{documents.view}', '{}', 'The stored POD bytes. RLS answers 403 for another account.'),
('/debug/net',    'POST', '', 'platform', 'staff', true, '{settings.manage}', '{}',
  'Latency and drop-rate injection for the offline walkthroughs. Demo harness only; it must not exist in production and is registered so that statement is checkable.'),

-- the eight field commands, one row each: the catalogue in server.ts is a literal, and this is what
-- it must equal. shipments.pickup covers the whole driver leg because the acts inside it are
-- inseparable - a driver who may confirm a pickup enters the customer references at the same gate.
('/commands','POST','ConfirmPickup',         'field_app','staff',true,'{shipments.pickup}', '{driver,supervisor,operations}','Driver: actual pieces, actual gross weight, customer references, timestamp.'),
('/commands','POST','UpdateCustomerRefs',    'field_app','staff',true,'{shipments.pickup}', '{driver,supervisor,operations}','Driver: invoice / E-Way Bill / part numbers after the fact.'),
('/commands','POST','ConfirmAirportArrival', 'field_app','staff',true,'{shipments.weigh}',  '{airport,supervisor,operations}','Airport team: the truck arrived; LR becomes at_airport.'),
('/commands','POST','ConfirmAirlineWeight',  'field_app','staff',true,'{shipments.weigh}',  '{airport,supervisor,operations}','Airport team: the airline-confirmed weight, which outranks the driver''s (ASM-03) and re-derives the chargeable weight.'),
('/commands','POST','AssignMAWB',            'field_app','staff',true,'{shipments.mawb}',   '{airport,supervisor,operations}','Airport team: the MAWB. This is what GENERATES the pre-alert, so it is its own permission and not part of the weight leg.'),
('/commands','POST','ConfirmDelivery',       'field_app','staff',true,'{shipments.deliver}','{delivery,supervisor,operations}','Delivery team: delivered, with recipient name and date.'),
('/commands','POST','CapturePOD',            'field_app','staff',true,'{shipments.deliver}','{delivery,supervisor,operations}','Delivery team: the POD photo is bound to the LR.'),
('/commands','POST','MarkPODReceived',       'field_app','staff',true,'{shipments.deliver}','{delivery,supervisor,operations}','Delivery team: the signed paper is in hand.'),

-- ── the ops desktop ──────────────────────────────────────────────────────────────────────────
('/ops/*',         'GET', '', 'ops_desktop','staff',false,'{shipments.view}','{}','Prefix guard. The rows below are the routes it covers.'),
('/ops/board',     'GET', '', 'ops_desktop','staff',false,'{shipments.view}','{}','The control tower: flights, their LRs, and the exceptions tenant config says need a decision.'),
('/ops/bookings',  'GET', '', 'ops_desktop','staff',false,'{shipments.view}','{}','The booking inbox.'),
('/ops/lrs',       'GET', '', 'ops_desktop','staff',false,'{shipments.view}','{}','LR list.'),
('/ops/reference', 'GET', '', 'ops_desktop','staff',false,'{shipments.view}','{}','Pick-lists and thresholds for the desktop forms.'),
('/ops/commands',  'POST', '', 'ops_desktop','staff',true, '{}','{operations,supervisor,airport,delivery,driver}','The ops dispatcher. Authorisation is per COMMAND, below.'),
('re:/ops/bookings/','GET', '','ops_desktop','staff',false,'{shipments.view}','{}','One booking. Matched by an inline regex literal in ops.ts, not by new RegExp - see the census note in the vitest file.'),
('re:/ops/lrs/',   'GET', '', 'ops_desktop','staff',false,'{shipments.view}','{}','One LR: detail plus its event timeline.'),

('/ops/commands','POST','CreateBooking',       'ops_desktop','staff',true,'{shipments.manage}','{operations,supervisor}','Ops records a request that arrived by phone or mail.'),
('/ops/commands','POST','DeclineBooking',      'ops_desktop','staff',true,'{shipments.manage}','{operations,supervisor}','Requested -> declined, with the customer-facing reason.'),
('/ops/commands','POST','CreateDraftLR',       'ops_desktop','staff',true,'{shipments.manage}','{operations,supervisor}','Booking -> numbered draft LR, auto-rated from the rate card.'),
('/ops/commands','POST','AssignDriver',        'ops_desktop','staff',true,'{shipments.manage}','{operations,supervisor}','Draft -> assigned; emits the vehicle-number notification REQ-OPS-12 asks for.'),
('/ops/commands','POST','LinkToMaster',        'ops_desktop','staff',true,'{shipments.manage}','{operations,supervisor}','Puts the LR on a flight; re-pointing is the ASM-02 reroute.'),
('/ops/commands','POST','DepartForAirport',    'ops_desktop','staff',true,'{shipments.pickup,shipments.manage}','{operations,supervisor,driver}','The driver''s own leg ends here, so the driver''s permission reaches it as well as the desk''s.'),
('/ops/commands','POST','DepartAirport',       'ops_desktop','staff',true,'{shipments.flight,shipments.manage}','{operations,supervisor,airport}','The flight left. Airport staff witness it; the desk records it.'),
('/ops/commands','POST','ArriveDestination',   'ops_desktop','staff',true,'{shipments.flight,shipments.manage}','{operations,supervisor,airport}','The flight arrived.'),
('/ops/commands','POST','DispatchForDelivery', 'ops_desktop','staff',true,'{shipments.deliver,shipments.manage}','{operations,supervisor,delivery}','Arrived -> out for delivery.'),
('/ops/commands','POST','CloseLR',             'ops_desktop','staff',true,'{shipments.manage}','{operations,supervisor}','Invoiced -> closed.'),

-- ── finance ──────────────────────────────────────────────────────────────────────────────────
('/fin/*',            'GET', '','finance','staff',false,'{invoices.view}','{}','Prefix guard.'),
('/fin/invoices',     'GET', '','finance','staff',false,'{invoices.view}','{}','Invoice list.'),
-- Added by TRZ-FIN2 (wave 5). Both are READ paths on the finance desk's own registers: the AR
-- register carries what every customer of the tenant owes, and a credit note is a finance-desk act.
-- routes/fin2.ts gates them on the desk personas the way /rpt/reports does, and migration 064's
-- cost-visibility policy answers a session without the permission with zero rows regardless.
('re:/fin/provision/(',   'GET', '','finance','staff',false,'{invoices.view}','{}','One customer''s provision and AR detail.'),
('re:/fin/credit-notes/(','GET', '','finance','staff',false,'{invoices.view}','{}','One credit note, and the invoice it corrects.'),
('/fin/invoices',     'POST', '','finance','staff',true, '{invoices.create,invoices.admin}','{}','Generate an individual or consolidated draft. invoiceService asserts this itself (CREATE_PERMISSIONS).'),
('re:/fin/invoices/(','GET', '','finance','staff',false,'{invoices.view}','{}','The print model of one invoice.'),
('re:/fin/invoices/(','POST', '','finance','staff',true, '{invoices.create,invoices.admin}','{}','Issue a draft: it takes its number and becomes a document.'),

-- ── commercial ───────────────────────────────────────────────────────────────────────────────
('/com/*',              'GET', '','commercial','staff',false,'{rate_cards.view,rate_cards.create,rate_cards.edit,rate_cards.manage}','{}','Prefix guard.'),
('/com/rate-cards',     'GET', '','commercial','staff',false,'{rate_cards.view,rate_cards.create,rate_cards.edit,rate_cards.manage}','{}','Sell-side catalogue.'),
('/com/rate-cards',     'POST', '','commercial','staff',true, '{rate_cards.create,rate_cards.edit,rate_cards.manage}','{}','Create a customer rate card.'),
('re:/com/rate-cards/(','GET', '','commercial','staff',false,'{rate_cards.view,rate_cards.create,rate_cards.edit,rate_cards.manage}','{}','A card''s lines.'),
('re:/com/rate-cards/(','POST', '','commercial','staff',true, '{rate_cards.create,rate_cards.edit,rate_cards.manage}','{}','Add a line, with its weight brackets.'),
('/com/vendors',        'GET', '','commercial','staff',false,'{vendors.view,vendors.manage,partners.manage}','{}','BUY SIDE. CONF-07: no customer-reachable path may enter this file.'),
('/com/vendors',        'POST', '','commercial','staff',true, '{vendors.manage,partners.manage}','{}','Create a partner vendor.'),
('/com/vendor-rates',   'GET', '','commercial','staff',false,'{vendors.view,vendors.manage,partners.manage}','{}','BUY SIDE.'),
('/com/vendor-rates',   'POST', '','commercial','staff',true, '{vendors.manage,partners.manage}','{}','Create a buy rate.'),
('/com/resolve-preview','POST', '','commercial','staff',false,'{rate_cards.view,rate_cards.create,rate_cards.edit,rate_cards.manage}','{}','A dry run of the resolver. POST because it takes a body; it writes nothing.'),
('re:/com/lrs/(',       'GET', '','commercial','staff',false,'{costs.view,vendors.view,vendors.manage,partners.manage}','{}','One LR''s priced sell and buy lines, with GP. Buy side: costs.view.'),
('re:/com/lrs/(',       'POST', '','commercial','staff',true, '{shipments.view,shipments.manage,invoices.create,invoices.admin}','{}','Apply the rate card, or apply vendor rates. Applying an APPROVED rate is deliberately the widest of the three tiers (DEC-22): it cannot invent a number.'),

-- ── documents ────────────────────────────────────────────────────────────────────────────────
('/doc/*',             'GET', '','documents','staff',false,'{documents.view}','{}','Prefix guard.'),
('re:/doc/lr/(',       'GET', '','documents','staff',false,'{documents.view}','{}','The documents generated for one LR.'),
('re:/doc/lr/(',       'POST', '','documents','staff',true, '{documents.generate}','{}','Generate the lorry receipt.'),
('re:/doc/mawb/(',     'POST', '','documents','staff',true, '{documents.generate}','{}','Generate the air waybill record.'),
('re:/doc/invoices/(', 'GET', '','documents','staff',false,'{documents.view}','{}','Preview the tax invoice.'),
('re:/doc/invoices/(', 'POST', '','documents','staff',true, '{documents.generate}','{}','Generate the tax invoice.'),
('re:/doc/documents/(','GET', '','documents','staff',false,'{documents.view}','{}','The bytes.'),
('/doc/backfill',      'POST', '','documents','staff',true, '{documents.generate}','{}','Generate every missing document for the tenant.'),

-- ── services ─────────────────────────────────────────────────────────────────────────────────
('/svc/dsr',        'GET', '','services','staff',false,'{shipments.view}','{}','The Daily Status Report.'),
('/svc/dispatches', 'GET', '','services','staff',false,'{notifications.view}','{}','What was dispatched, to whom, and what was skipped and why.'),
('/svc/pre-alerts', 'GET', '','services','staff',false,'{notifications.view}','{}','Rendered pre-alert documents.'),
('/svc/outbox/run', 'POST', '','services','staff',true, '{notifications.dispatch}','{operations,supervisor}','Drains the outbox. This is the one route that would put a message in front of a real person, so it is its own permission and not part of notifications.manage.'),

-- ── reports ──────────────────────────────────────────────────────────────────────────────────
('/rpt/*',                 'GET', '','reports','staff',false,'{reports.view}','{}','Prefix guard.'),
('/rpt/reports',           'GET', '','reports','staff',false,'{reports.view}','{operations,supervisor,finance,management}','The catalogue of the thirteen.'),
('re:/rpt/reports/(',      'GET', '','reports','staff',false,'{reports.view}','{operations,supervisor,finance,management}','Run one report. Carries cost and GP, so no field role and no customer may reach it.'),
('/rpt/guard',             'GET', '','reports','staff',false,'{reports.view}','{}','The touching-guard verdict.'),
('/rpt/projection/refresh','POST', '','reports','staff',true, '{reports.rebuild}','{operations,supervisor,finance}','Rebuild the reporting projection.'),
('/rpt/projection/consume','POST', '','reports','staff',true, '{reports.rebuild}','{operations,supervisor,finance}','Consume events incrementally.'),

-- ── the customer portal ──────────────────────────────────────────────────────────────────────
-- audience customer, and required_permissions deliberately EMPTY: a customer principal is the
-- customer side of a customer_relationships row and holds `owner` on its OWN account (ADR-013,
-- DEC-23). It holds no membership on the LSP''s account at all, so has_permission on the LSP''s
-- account is the wrong question - the gate is the relationship check inside migration 035''s
-- SECURITY DEFINER functions plus a projection that structurally has no money in it.
('/portal/*',              'GET', '','portal','customer',false,'{}','{customer}','Prefix guard.'),
('/portal/me',             'GET', '','portal','customer',false,'{}','{customer}','Who the caller is and which carriers they are a customer of.'),
('/portal/shipments',      'GET', '','portal','customer',false,'{}','{customer}','The customer''s own shipments, from the projection.'),
('re:/portal/shipments/(', 'GET', '','portal','customer',false,'{}','{customer}','One shipment. Another customer''s id answers 404, not 403: an id is not an oracle.'),
('re:/portal/documents/(', 'GET', '','portal','customer',false,'{}','{customer}','Document bytes, through public.portal_document_bytes.'),
('/portal/bookings',       'GET', '','portal','customer',false,'{}','{customer}','The customer''s own requests.'),
-- Added by TRZ-FIN2 (wave 5). P4, and the ONLY customer-reachable thing that lane built. Served
-- from routes/portal.ts and not routes/fin2.ts on purpose, so a customer never enters a file that
-- also answers staff questions. What it returns is SELL-side money the customer has already been
-- sent on paper (ADR-015); it introduced no buy-side column anywhere (asserted in ST-01).
('/portal/finance',        'GET', '','portal','customer',false,'{}','{customer}','The customer''s own invoices, credit notes, receipts and blanket-PO balance.'),
('/portal/bookings',       'POST', '','portal','customer',true, '{}','{customer}','Submit a booking request into the carrier''s inbox, through public.submit_portal_booking.'),
('/portal/reference',      'GET', '','portal','customer',false,'{}','{customer}','The airports pick-list the booking form needs.'),

-- ── the admin surfaces this lane adds ────────────────────────────────────────────────────────
('/plt/*',                    'GET', '','admin','staff',false,'{}','{}','Prefix guard.'),
('/plt/whoami',               'GET', '','admin','staff',false,'{}','{}','The caller''s role, projected persona and permission set, resolved from the PLATFORM tables (trz_session_authority). Any signed-in session may ask about itself.'),
('/plt/roles',                'GET', '','admin','staff',false,'{}','{}','The permission matrix. Readable by any staff session: knowing the rules is not a privilege.'),
('/plt/write-paths',          'GET', '','admin','staff',false,'{}','{}','This registry, with the caller''s own allow/deny against every row.'),
('/plt/reference',            'GET', '','admin','staff',false,'{reference_data.view}','{}','AT-PLTX-005 · airports, cities, states, charge codes with their SAC mapping, weight brackets.'),
('/plt/reference/airports',   'POST', '','admin','staff',true, '{reference_data.manage}','{}','AT-WEBQ-013 · create or update a domestic airport. public.locations is GLOBAL, so writes go through a function that refuses anything but an Indian airport row.'),
('/plt/reference/charge-codes','POST', '','admin','staff',true, '{reference_data.manage}','{}','AT-PLTX-005 · a charge code with its SAC and GST rate. Per account (charge_tax_attributes).'),
('/plt/reference/brackets',   'POST', '','admin','staff',true, '{reference_data.manage}','{}','AT-WEBQ-013 · edit an existing weight bracket. Not create: domestic_rate_weight_brackets_one_parent makes every bracket belong to exactly one rate line or vendor rate, so creating one is creating a rate line, which is POST /com/rate-cards/:id/lines.'),
('/plt/notification-settings','GET', '','admin','staff',false,'{notifications.view}','{}','AT-SVC-010 · every event type x channel x recipient, per customer.'),
('/plt/notification-settings','POST', '','admin','staff',true, '{notifications.manage}','{}','AT-SVC-010 · toggle one config, or set its recipients.'),
('/plt/vendors',              'GET', '','admin','staff',false,'{vendors.view,vendors.manage,partners.manage}','{}','AT-COM-006 · the vendor list, filterable by the four categories. BUY SIDE.'),
('re:/plt/vendors/(',         'GET', '','admin','staff',false,'{vendors.view,vendors.manage,partners.manage}','{}','AT-COM-006 · one vendor: its rates and their validity windows. BUY SIDE.'),
('re:/plt/vendors/(',         'PATCH', '','admin','staff',true, '{vendors.manage,partners.manage}','{}','AT-COM-006 · edit a vendor''s validity window, or a rate''s.')
on conflict do nothing;

-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- May THIS caller reach a registered path on this account? One question, one answer, used by
-- routes/plt.ts, by the admin screen, and by the negative suite.
create or replace function public.trz_may(p_account uuid, p_path_key text, p_method text, p_command text default null)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when w.required_permissions = '{}'::text[] then true
    else public.trz_has_any(p_account, w.required_permissions)
  end
    from public.trz_write_paths w
   where w.path_key = p_path_key and w.method = p_method
     and w.command = coalesce(p_command, '');
$$;
comment on function public.trz_may(uuid, text, text, text) is
  'AT-PLT-015 · the registry asked as a question. Returns NULL for an unregistered path, which the negative suite treats as a failure rather than a deny: an unregistered path is one nobody classified.';
revoke all on function public.trz_may(uuid, text, text, text) from public;
grant execute on function public.trz_may(uuid, text, text, text) to authenticated, service_role;

-- The whole registry crossed with every role: what the matrix ACTUALLY grants, computed rather
-- than asserted. This is what the admin screen renders and what the pgTAP suite reads.
create or replace view public.trz_write_path_matrix
with (security_invoker = true) as
  select w.path_key, w.method, w.command, w.surface, w.audience, w.is_write,
         w.required_permissions, w.personas_today,
         r.name as role_name,
         (w.required_permissions = '{}'::text[]
          or exists (select 1 from public.role_permissions rp
                      where rp.role = r.name and rp.permission::text = any (w.required_permissions))) as allowed
    from public.trz_write_paths w
   cross join public.roles r;
comment on view public.trz_write_path_matrix is
  'AT-PLT-015 · every registered path x every platform role, with the verdict the matrix produces. No membership involved: this is the RULE, not one person''s access.';
grant select on public.trz_write_path_matrix to authenticated, service_role;
