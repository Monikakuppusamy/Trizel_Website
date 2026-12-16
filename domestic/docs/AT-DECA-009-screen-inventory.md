# AT-DECA-009 · screen inventory and demo run sheet

**6 Sep 2026 · every screen that exists, derived from the code at this commit, not from memory or
from an earlier evidence README.** Five harnesses, five demo-API seats, one shared `main` process.
Read this cold: it is written so a person who has never opened this repository can start every
harness and reach every screen from this document alone.

Rule 14 governs every number below: it is produced by a command run against this checkout, and the
command is given so a reader can reproduce it rather than trust it. Two of the six things `HANDOFF.md`
(23 Aug) says are still missing have in fact closed since it was written — §"What has changed since
the last handoff" at the bottom says which, and how this was checked.

## How every harness is started, in general

Each of the five UI harnesses is a Vite dev server that proxies specific path prefixes to **one**
shared demo API process (`domestic/packages/demo-api/server.ts`) — the same Express-style server,
just told to answer on the port that harness's Vite config expects by default. The three commands
are always, from the repository root:

```bash
# 1. Get a seeded, throwaway database. Run interactively (has a terminal on stdin/stdout), this
#    keeps the database by default and writes its name to /tmp/cleanroom_db (cleanroom-verify.sh,
#    the CLEANROOM_KEEP_DB case block). Unattended, pass CLEANROOM_KEEP_DB=1 explicitly.
bash domestic/scripts/cleanroom-verify.sh
DB=$(cat /tmp/cleanroom_db)

# 2. Start the demo API for the seat you want, on ITS port (table below — every seat has its own,
#    nerv/SESSIONS.md rule 4: lanes kill each other's servers if a default is shared).
cd domestic && TRIZEL_DEMO_MODE=1 TRIZEL_TEST_DB="$DB" PORT=<seat-port> npx tsx packages/demo-api/server.ts

# 3. In a second terminal, start that seat's Vite harness. It opens the browser itself.
cd domestic && npx vite --config packages/ui-harness/vite.<seat>.config.ts
```

If a seat's default port is already held by another lane's demo API, override the Vite proxy target
with that seat's `TRIZEL_<SEAT>_API` env var (see the per-seat tables) and start the demo API on the
matching alternate port, e.g. `TRIZEL_PLT_API=http://127.0.0.1:8798 npx vite --config
packages/ui-harness/vite.admin.config.ts` paired with `PORT=8798` on the demo API side.

All mutations in this system go through the demo API's routes as a real authenticated session with
RLS in force — no mock, no fixture layer, and no service-role bypass.

---

## OPS — the operations desktop

**Harness:** `domestic/packages/ui-harness/vite.ops.config.ts` · port **5273** · entry `ops.html` →
`src/ops/main.tsx` → `src/ops/App.tsx`
**Demo API:** `TRIZEL_OPS_API`, default `http://127.0.0.1:8790`
**Proxies:** `^/ops/`, `^/svc/`, `^/com/`, `^/auth/`, `^/changes(\?.*)?$`, `^/version$` — all four
non-auth prefixes go to the same API process (confirmed against the file; `^/svc/` and `^/com/` are
routes the ops screens read into but do not own, added by later lanes TRZ-OPS10 and TRZ-MONEY).

**Sign-in:** `POST /auth/login`. The form defaults to `priya` / `ops` (persona `operations`,
`src/ops/App.tsx:35-36`) and this is the only credential the sign-in screen itself documents. Other
personas seeded with the `operations` persona (`kavitha`/`rates`, `ops`/`control`, `other_ops`/
`control`) can authenticate against the same `/auth/login` route but are not the ones this harness's
own copy names.

Screens are the `View` union at `src/ops/App.tsx:23-30` — **7**, not the 4 the file's own 2026
header comment still claims (stale since AT-DECA-002 added `takebooking`; verify by counting the
union's members):

| Screen | Reached via | Reads (GET) | Writes |
|---|---|---|---|
| Control tower | default view / nav `board` | `/ops/board`, `/ops/reference` | — |
| Bookings (inbox) | nav `bookings` | `/ops/bookings[?status=]` | — |
| Take a booking | nav `takebooking` (AT-DECA-002, the phone-in booking) | `/ops/reference` | `POST /ops/commands` (`CreateBooking`) |
| New LR (draft) | nav `draft`, or "Convert" from a booking row | `/ops/reference` | `POST /ops/commands` (`CreateDraftLR`, `AssignDriver`) |
| LR detail | drill-in from a board/inbox row, no nav button | `/ops/lrs/:id`, `/com/lrs/:id/rating` | `POST /ops/commands` (per-action, e.g. state transitions) |
| Master shipments | nav `masters` | `/ops/masters` | — |
| Master detail | drill-in from a masters row, no nav button | `/ops/masters/:id`, `/svc/pre-alerts?master=`, `/svc/dispatches?mawb=` | `POST /ops/commands` (`AssignMAWB`) |

Live refresh on every screen: `GET /changes?cursor=&limit=50`, polled by `useLiveRefresh`; every
mutating action re-syncs the cursor to the command's own `server_version` rather than waiting for
the next poll.

---

## ADMIN — the administration desk

**Harness:** `domestic/packages/ui-harness/vite.admin.config.ts` · port **5276** · entry
`admin.html` → `src/admin/main.tsx` → `src/admin/App.tsx`
**Demo API:** `TRIZEL_PLT_API`, default `http://127.0.0.1:8797`
**Proxies:** `^/plt/`, `^/cfg/`, `^/rol/`, `^/flt/`, `^/cus/`, `^/rpt/`, `^/auth/`, `^/version$` — all
to the same `TRIZEL_PLT_API` target; `^/cus/` and `^/rpt/` are shared-surface additions from later
lanes (TRZ-CUS, TRZ-PLT), not separate services.

**Sign-in:** default `deepa` / `board` (`src/admin/App.tsx:60-61`, persona `management`). The
in-app sign-in note (`App.tsx:92-97`) also documents `raghav`/`ledger` (accounts), `priya`/`ops`
(operations) and `ravi`/`pickup` (driver) as seats that can sign in but see most tabs disabled —
the 2026-08-23 admin evidence folder additionally exercised `anita`/`airport` and `suresh`/`deliver`
against the same harness (`domestic/docs/evidence/2026-08-23-admin/README.md:29-30`).

Screens are the `TABS` array at `src/admin/App.tsx:32-46` — **8** (count with
`grep -c "key:" src/admin/App.tsx` inside the array literal, or just read the eight `{ key: ... }`
rows below). Each tab is gated on a `needs` permission list and disabled (not hidden) when the
signed-in role holds none of them:

| Screen | Reached via | Reads (GET) | Writes | Gate (`needs`, code as written) |
|---|---|---|---|---|
| Roles | tab `roles` (always enabled) | `/plt/whoami`, `/plt/roles` | — | none |
| People | tab `members` | `/rol/members`, `/rol/invitations`, `/rol/audit` | `POST /rol/members/role`, `POST /rol/invitations`, `POST /rol/invitations/revoke` | `members.manage` or `roles.manage` |
| Customers | tab `customers` | `/cus/reference`, `/cus/customers[?q=&status=]`, `/cus/customers/:id` | `POST /cus/customers`, `PATCH /cus/customers/:id`, `POST /cus/customers/status`, `DELETE /cus/customers/:id` (always refused, no hard delete) | `customers.view` or `customers.manage` |
| Reference data | tab `reference` | `/plt/reference` | `POST /plt/reference/airports`, `/plt/reference/charge-codes`, `/plt/reference/brackets` | `reference_data.view` or `.manage` |
| Notifications | tab `notifications` | `/plt/notification-settings` | `POST /plt/notification-settings` | `notifications.view` or `.manage` |
| Vendors | tab `vendors` | `/plt/vendors[?category=]`, `/plt/vendors/:id` | `PATCH /plt/vendors/:id` | `vendors.view`, `.manage`, or `partners.manage` |
| Fleet | tab `fleet` | `/flt/fleet` | `POST /flt/drivers`, `/flt/drivers/update`, `/flt/drivers/active`, `/flt/drivers/login`, `/flt/drivers/login/remove`, `/flt/vehicles`, `/flt/vehicles/update`, `/flt/vehicles/active` | `reference_data.view` or `.manage` (code comment at `App.tsx:39-41`: deliberately not `settings.manage`, which ten roles hold including `vendor` and `subcontractor`) |
| Settings | tab `settings` | `/cfg/settings` | `POST /cfg/settings`, `DELETE /cfg/settings?key=` | `tenant_settings.manage` (code comment at `App.tsx:43-45`: deliberately not `settings.manage`, same reason) |

Customers screen note: `src/admin/cusApi.ts`'s own header comment (line 10) says its calls go to
"the demo API on 8802" — that is stale. The calls are relative paths (`/cus/...`) that ride the
harness's own Vite proxy, which routes `^/cus/` to `TRIZEL_PLT_API` (default 8797) exactly like
every other admin tab. 8802 is not this harness's default for any proxied prefix as configured
today; verify by reading `vite.admin.config.ts`'s `proxy` object yourself before trusting either
number.

---

## PORTAL — the customer portal

**Harness:** `domestic/packages/ui-harness/vite.portal.config.ts` · port **5274** · entry
`portal.html` → `src/portal/main.tsx` → `src/portal/App.tsx`
**Demo API:** `TRIZEL_PORTAL_API`, default `http://127.0.0.1:8791`
**Proxies:** `^/portal/`, `^/auth/`, `^/version$`

**Sign-in:** default `coastal` / `portal` (`src/portal/App.tsx:34-35`, customer "Coastal Polymers
Pvt Ltd"). No in-app note lists alternates, but the 2026-08-22 customer-portal evidence README
(line 124) and the 2026-08-23 finance-desk evidence (screen 07) both exercised further credentials
against this same harness: `kaveri` / `portal` (customer "Kaveri Instruments Pvt Ltd", used to prove
one customer cannot see another's shipments) and `nilgiri` / `nilgiri` (customer "Nilgiri Precision",
DEMO-C7, used specifically to reach the Account tab).

Screens are the `View` union at `src/portal/App.tsx:28-29` — **5**:

| Screen | Reached via | Reads (GET) | Writes |
|---|---|---|---|
| Shipments | default view / nav `shipments` | `/portal/me`, `/portal/shipments?scope=&q=` | — |
| Shipment detail | drill-in from a shipments row, no nav button | `/portal/shipments/:id` (steps, documents, request); document download `/portal/documents/:id/file` | — |
| Requests | nav `requests` | `/portal/bookings` | — |
| New request | nav `new` | `/portal/reference` | `POST /portal/bookings` |
| Account | nav `account` | `/portal/finance` | — |

The Account screen is sell-side only by design (ADR-015 §5): the response carries no cost, buy-rate
or gross-profit field, verified by reading `Finance.tsx` and the `PortalFinance` shape in `api.ts`
rather than assumed.

---

## RPT — reports

**Harness:** `domestic/packages/ui-harness/vite.rpt.config.ts` · port **5275** · entry `rpt.html` →
`src/rpt/main.tsx` → `src/rpt/App.tsx`
**Demo API:** `TRIZEL_RPT_API`, default `http://127.0.0.1:8794`
**Proxies:** `^/rpt/`, `^/auth/`, `^/version$`

**Sign-in:** default `ops` / `control` (`src/rpt/App.tsx:43-44`, persona `operations`). The in-app
note says reports are "read by the operations, accounts and management desks" without naming
further credentials; in practice any seeded persona can authenticate, since `/rpt/reports` gating is
by permission, not by identity.

Screens: **2 screen types** over one `View`-less shell (`selected: string | null` picks between
them, `src/rpt/App.tsx:47`):

| Screen | Reached via | Reads (GET) | Writes |
|---|---|---|---|
| Report index ("All thirteen") | default, or clicking the rail-home button | `/rpt/reports` | in-screen actions: `POST /rpt/projection/refresh` ("Rebuild"), `POST /rpt/projection/consume` ("Catch up") |
| Report viewer | selecting any report from the rail or an index card | `/rpt/reports/:key?<filters>` | — |

**The report count is 13**, sourced from the catalogue migration
`apps/web/supabase/migrations/20260823140034_dom042_report_definitions.sql`, not from this document
or from `docs/15`'s promise — reproduce with:

```bash
grep -cE "^  \('[a-z_]+', '[A-Za-z ]+', '(operational|financial|management)'," \
  apps/web/supabase/migrations/20260823140034_dom042_report_definitions.sql
# -> 13
```

or, against a running demo API, `curl` the seat's own endpoint and count the array:
`curl -s -H "authorization: Bearer <token>" http://127.0.0.1:8794/rpt/reports | jq '.reports | length'`.
The index screen itself also renders `index.events_behind` and a guard-violation count, both read
live from the same response — do not hardcode either from this document.

---

## FIN — the finance desk

**Harness:** `domestic/packages/ui-harness/vite.fin.config.ts` · port **5277** · entry `fin.html` →
`src/fin/main.tsx` → `src/fin/App.tsx`
**Demo API:** `TRIZEL_FIN_API`, default `http://127.0.0.1:8792` — **the file's own header comment
(line 4) says 8794; that is wrong.** 8794 is RPT's default (rule 4: one port per lane). The inline
comment at lines 12-16 of the same file and every finance-desk evidence README agree on 8792;
verify by reading the `const API = ...` line yourself rather than the header prose above it.
**Proxies:** `^/fin/`, `^/cfg/`, `^/auth/`, `^/version$`, `^/doc/`

**Sign-in:** default `meena` / `invoice` (`src/fin/App.tsx:31-32`, persona `finance`, platform role
`lsp_billing_specialist`). This desk is staff-only: the in-app note says a customer principal is
refused at the door by the server, not by the app, and the 2026-08-23 finance-desk evidence
(screen 06) proves it by attempting it.

Screens are the `Tab` type plus one drill-in at `src/fin/App.tsx:26` — **4**:

| Screen | Reached via | Reads (GET) | Writes |
|---|---|---|---|
| Invoices | nav `nav-invoices` (default) | `/fin/invoices[?customer=&status=]`; `/cfg/supplier-identity` is loaded once at the App shell level and shown on every tab as the placeholder-identity banner | `POST /fin/invoices` (raise: `kind: 'individual'` by LR id, or `kind: 'consolidated'` by customer id + period), `POST /fin/invoices/:id/issue` |
| Invoice detail | drill-in from an invoices row, no nav button | `/fin/invoices/:id/print-model`, `/fin/invoices/:id/creditable`, `/fin/provision/:id/receipts`; if issued and individual, `/doc/lr/:lrId/documents` then `/doc/documents/:id/file` to open the stored PDF | `POST /fin/invoices/:id/issue`, `POST /fin/invoices/:id/cancel` (draft only — issued invoices cannot be cancelled, DB-enforced, migration 017 FN006; the screen offers a credit note instead) |
| Credit notes | nav `nav-credit-notes` | `/fin/credit-notes[?customer=&invoice=&status=]` | `POST /fin/credit-notes`, `POST /fin/credit-notes/:id/issue` |
| AR register | nav `nav-ar` ("AR register") | `/fin/provision[?filters]`, `/fin/provision/summary[?filters]` | `POST /fin/provision/:id/submit`, `/courier`, `/receipt`, `/reverse-receipt` |

Two things worth checking against the code rather than trusting this row: the raise form
(`Invoices.tsx`) still takes a free-text "house record id" / "customer relationship id" rather than
a picker (`data-testid="raise-lr-id"`, `raise-customer-id"`) — that gap is real and unchanged since
23 Aug. The PDF gap `HANDOFF.md` names ("nothing on it renders the stored PDF") has closed since
that note was written: `InvoiceDetail.tsx` now calls `GET /doc/lr/:lrId/documents` and opens
`GET /doc/documents/:id/file` for any issued individual invoice with a stored `tax_invoice` document
— confirmed by reading the component, not by re-reading the handoff note.

---

## Demo credential roster (cross-seat reference)

Every persona below is a row in `public.field_personas`, seeded across
`domestic/scripts/seed-demo*.sql`. Not every persona is a documented sign-in for every seat above —
this table is who exists, not who a given harness's own screen tells you to use. Reproduce with
`grep -n "encode(digest(" domestic/scripts/seed-demo*.sql` against this checkout.

| Username | Password | Persona | Seeded in | Note |
|---|---|---|---|---|
| `ravi` | `pickup` | driver | `seed-demo.sql` | also usable at the admin harness (disabled tabs) |
| `anita` | `airport` | airport | `seed-demo.sql` | |
| `suresh` | `deliver` | delivery | `seed-demo.sql` | |
| `maya` | `other` | delivery | `seed-demo.sql` | other tenant, for cross-tenant isolation checks |
| `priya` | `ops` | operations | `seed-demo-ops.sql` | ops harness default |
| `kavitha` | `rates` | operations | `seed-demo-com.sql` | commercial/pricing desk |
| `meena` | `invoice` | finance | `seed-demo-fin.sql` | fin harness default |
| `nilgiri` | `nilgiri` | customer | `seed-demo-fin2.sql` | DEMO-C7; portal Account tab evidence |
| `selvam` | `haul` | driver | `seed-demo-flt.sql` | seeded with no linked handset, for Fleet's link flow |
| `deepa` | `board` | management | `seed-demo-plt.sql` | admin harness default |
| `raghav` | `ledger` | finance | `seed-demo-plt.sql` | accounts seat |
| `coastal` | `portal` | customer | `seed-demo-portal.sql` | portal harness default |
| `kaveri` | `portal` | customer | `seed-demo-portal.sql` | |
| `bala` | `route` | driver | `seed-demo-rol.sql` | re-seatable fixture, owned by ROL's suite |
| `nithya` | `dock` | airport | `seed-demo-rol.sql` | re-seatable fixture, owned by ROL's suite |
| `ops` | `control` | operations | `seed-demo-svc.sql` | rpt harness default |
| `other_ops` | `control` | operations | `seed-demo-svc.sql` | other tenant |

`supervisor` is checked for in the demo API's role logic but no seed file creates one — do not sign
in as it and expect a seeded account.

---

## Evidence folders behind this inventory

One representative folder per seat, each with its own "Reproduce" block confirming the port and
command sequence above. Screenshot counts below are computed, not typed — reproduce with
`ls domestic/docs/evidence/<folder>/*.png | wc -l`:

| Seat | Folder | Screenshots |
|---|---|---|
| Ops | `2026-08-22-ops-desktop/` | 7 |
| Admin | `2026-08-23-admin/` | 6 |
| Portal | `2026-08-22-customer-portal/` | 5 |
| Rpt | `2026-08-23-reports/` | 6 |
| Fin | `2026-08-23-finance-desk/` | 7 (6 of the finance desk, 1 of the portal's Account tab reached through this seat's investigation) |

Several other evidence folders exist under `domestic/docs/evidence/` for narrower slices (customers,
fleet, master shipments, role management, tenant settings, ops-money, pre-alert/booking) — they are
not separate seats, they exercise screens already listed above. `ls domestic/docs/evidence/ | wc -l`
gives the current total folder count if you need it; do not copy a number from this paragraph into
anything that needs to stay accurate, since new evidence folders are added most waves.

---

## Not a sixth seat

`domestic/packages/ui-harness/index.html` + `vite.config.ts` + `src/PORegister.tsx` + `server.mjs`
is a pre-existing, separate harness (AT-FIN-004, the PO Register) that talks to its own bespoke
`server.mjs` on port 8907 — not the shared demo API this document otherwise describes. It exists in
the same directory as the five seats above, so it is named here to stop a reader who browses the
folder from mistaking it for a sixth seat, but it has no sign-in/endpoint table of its own in this
document.

---

## What has changed since the last handoff (`HANDOFF.md`, 23 Aug)

Checked while building this inventory, against the code rather than against that document's prose:

1. **Ops has 7 screens, not the 4 its own header comment claims.** The comment predates AT-DECA-002
   (the phone-in "Take a booking" screen, merged as PR #24 per this branch's own git log) and was
   never updated after `masters` / `master` were added either. Confirmed by counting the `View`
   union in `src/ops/App.tsx`, not by trusting the comment above it.
2. **The finance desk's "nothing renders the stored PDF" gap (named in `HANDOFF.md` item 5) has
   closed.** `InvoiceDetail.tsx` now looks up and opens the stored `tax_invoice` document for any
   issued individual invoice. The other named gap — the raise form taking identifiers instead of
   pickers — has not closed; both are described in the FIN section above with the exact lines that
   prove it either way.
