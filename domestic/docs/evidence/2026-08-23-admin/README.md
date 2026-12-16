# Evidence · the authorisation model and the administration screens · 23 August 2026

TRZ-PLT (wave 5). Six lanes had built an operations platform on top of an authorisation model that
did not exist: **every persona in this system was a row in `field_personas`, a table migration 010
labels DEMO ONLY**, and the five domestic operational roles the client's brief §21 names had never
been created as platform roles at all. This folder is the browser half of the claim that they now
are. Each screenshot is paired with the Postgres rows behind it.

> **The working database was reclaimed on 23 Aug**, after the lanes merged, along with eleven others.
> It held `tables=208 policies=624 house_records=49 field_personas=13 lsp_roles=10 lsp_grants=177`.
> It was built from empty by the steps below, so it rebuilds; nothing here depended on it surviving.

**How these were produced.** Working database `trizel_plt_101753`, built from empty by the
clean-room's own steps (Supabase shim → 493 platform migrations → 41 SVaaN migrations → grant
bridge → makerkit helpers → `scripts/seed-demo.sql`). Demo API on port 8797
(`packages/demo-api/routes/plt.ts`), administration harness on 5276
(`packages/ui-harness/vite.admin.config.ts`). Every screen ran as an authenticated session with RLS
in force — never service-role, and every read passed through migration 064's permission-gated
policies.

**Reproduce:**

```bash
bash scripts/cleanroom-verify.sh                              # verdict + a seeded database
TRIZEL_DEMO_MODE=1 TRIZEL_TEST_DB=<db> PORT=8797 npx tsx packages/demo-api/server.ts
npx vite --config packages/ui-harness/vite.admin.config.ts    # http://localhost:5276/admin.html
```

**Seats:** `deepa/board` (management), `raghav/ledger` (accounts), `priya/ops` (operations),
`ravi/pickup` (driver), `anita/airport`, `suresh/deliver`.

---

## The measurement this lane exists for

Taken on a clean-room database on 23 August, **before** migrations 060-066, with RLS in force:

```
select count(*) from public.vendor_rates      as the driver ravi  ->   4
select count(*) from public.lr_cost_lines     as the driver ravi  -> 122
select count(*) from public.customer_invoices as the driver ravi  ->   8
select public.has_permission(ravi, broekman, 'vendors.view')      -> true
```

A field seat was a platform `member`, and the platform's `member` role carries `vendors.view` and
`rate_cards.view`. Nothing had ever leaked, because no **route** served a handset those rows — a
coincidence of routing, not an authorisation model. Verified the same day by query: **zero** SVaaN
policies in the whole build referenced `has_permission`.

The same probe, after, on the same account and the same rows:

| Seat | Platform role | cost lines | buy rates | invoices | charge lines | GP facts | shipments |
|---|---|---:|---:|---:|---:|---:|---:|
| ravi (driver) | `lsp_driver` | **0** | **0** | **0** | **0** | **0** | 48 |
| anita (airport) | `lsp_airport_staff` | **0** | **0** | **0** | **0** | **0** | 48 |
| suresh (delivery) | `lsp_delivery_staff` | **0** | **0** | **0** | **0** | **0** | 48 |
| raghav (accounts) | `lsp_accounts` | 119 | 4 | 7 | 188 | 48 | 48 |
| deepa (management) | `lsp_management` | 119 | 4 | 7 | 188 | 48 | 48 |
| priya (operations) | `lsp_operations_manager` | 119 | 4 | 7 | 188 | 48 | 48 |
| meena (finance) | `lsp_billing_specialist` | 119 | 4 | 7 | 188 | 48 | 48 |
| kavitha (commercial) | `lsp_account_manager` | 119 | 4 | 7 | 188 | 48 | 48 |

The **shipments** column is the one that makes the rest mean anything: the three field seats still
read all 48 shipments, so the zeros are about the KIND of row, not about a broken session.
`migrations/tests/plt_cost_visibility.test.sql` asserts exactly this shape (DRV-01..07, ACC-01..05).

---

## 01 · The permission matrix · `01-roles-matrix.png`

`AT-PLT-009` asks for a matrix a business owner can sign off. This is that matrix **as it actually
exists**, read from `public.role_permissions` through `public.trz_permission_matrix` — not a
document describing it. Each role card carries the client's own words for the role, and states cost
and GP visibility explicitly rather than leaving a reader to infer it from a permission list.

The lower table is every platform role, because the five are being added to a model that already had
fifteen, and a reader needs to see what a seat inherits.

| Behind it | Value |
|---|---|
| `select name, hierarchy_level from public.roles where name like 'lsp_%'` | `lsp_operations_manager` 13 · `lsp_management` 16 · `lsp_accounts` 17 · `lsp_driver` 25 · `lsp_airport_staff` 26 · `lsp_delivery_staff` 27 |
| permissions per new role | management 23 · accounts 14 · driver **2** · airport 4 · delivery 3 |
| `select count(*) from public.roles` | 25 (20 before this lane) |
| `select count(*) from public.trz_domestic_roles where client_source !~ 'scope brief'` | 0 — every role cites the client's own brief |

The driver holds **two** permissions: `shipments.view` and `shipments.pickup`. That is the whole
authority of a handset.

## 02 · Reference data, searching MAA · `02-reference-maa.png`

`AT-PLTX-005`'s UAT step verbatim: *"an ops user can search and select a domestic airport (e.g.
typing 'MAA' surfaces Chennai)"*. Typing `MAA` narrows 10 airports to 1.

| Behind it | Value |
|---|---|
| `select location_code, description, city_name, state_province from public.locations where location_code='MAA'` | `MAA` · Chennai International Airport · Chennai · Tamil Nadu |
| `select count(*) from public.charge_tax_attributes where account_id=<broekman>` | 13 |
| `select count(*) from public.domestic_rate_weight_brackets where account_id=<broekman>` | 8 (4 sell, 4 buy) |
| `select value from public.tenant_config where key='gst.default_rate_pct'` | 18 — the rate on the screen is data, not a literal in any function |

Two things the screen states rather than hides:

- **Cities and states are derived**, not maintained. Migration 003 recorded that the platform export
  has no states or regions table anywhere, only a free-text `state_province` column. The screen says
  so where the list is.
- **`public.locations` is globally writable.** Its four platform policies are
  `USING (true)` / `WITH CHECK (true)`, all `to authenticated` — so any authenticated user on any
  tenant of the Trizel platform can insert, rename or delete an airport today. This module routes
  its own writes through `public.trz_upsert_domestic_airport`, which demands
  `reference_data.manage`; it does **not** close the underlying hole, because a restrictive policy
  on a platform global table would apply to every other feature on every other tenant with no way to
  test the blast radius here. It is asserted as a known fact in
  `migrations/tests/plt_cost_visibility.test.sql` **LOC-01**, and that assertion fails the day
  somebody closes it.
  *Closed 12 Nov 2026 by `dom143` (TRZ-098): a direct write now needs `is_super_admin()`, and
  LOC-01 asserts the gate. This record is left as it was on 23 Aug.*

## 03 · Notification settings · `03-notification-settings.png`

`AT-SVC-010`. The SVC lane built `notification_configs`, `customer_contacts` (including the
destination agent), the resolver and the dispatch pipeline; what did not exist was the screen.

Every event × channel is shown, configured or not, because a list of existing rows hides the half
that matters to an operator: what is **not** configured and therefore silently sends nothing. `—`
means never configured, which is not the same as switched off.

**`docs/15` left customer-editable versus ops-managed open. This build settles it as OPS-MANAGED**,
and the screen says so with the exact reversal. See the report and `apps/web/supabase/migrations/20260823140043_dom065_admin_surface.sql`
(named `migrations/sql/065_admin_surface.sql` when this evidence was taken; ADR-016).

| Behind it (DEMO-C1) | Value |
|---|---|
| `select value from public.tenant_config where key='notifications.settings_owner'` | `"ops_managed"` |
| `select count(*) from public.notification_configs where customer_id=<DEMO-C1>` | 13 rows, all enabled |
| distinct configured event types | `DELIVERY_COMPLETED · INVOICE_ISSUED · LR_ASSIGNED · PICKUP_COMPLETED · POD_CAPTURED · POD_RECEIVED · PRE_ALERT_GENERATED · SPEND_EXHAUSTED · SPEND_THRESHOLD_REACHED · VEHICLE_NUMBER_NOTIFICATION` |
| `select kind, name, email from public.customer_contacts where customer_id=<DEMO-C1>` | ops · Priya Natarajan · ops.sample@svaan.local **(default)** · finance · Accounts Payable · ap.sample@svaan.local **(default)** · destination_agent · Bombay Cargo Agents · BOM · prealert.bom@svaan.local |
| `PRE_ALERT_GENERATED` email `contact_ids` | 2 — the customer's ops contact and the destination agent (DEC-21) |

**A defect this screen produced and then closed.** The first version hard-coded the ten milestone
names from the client's brief §18.1. The seeded configuration uses the build's canonical names
(`packages/domain/src/events.ts`), which are different words for several of the same milestones —
so the screen showed six rows for events that cannot occur and **hid six configured rows that do**,
including `VEHICLE_NUMBER_NOTIFICATION`, which REQ-OPS-12 asks for by name. Migration 066 makes the
catalogue a table with the client's wording mapped to the canonical name as data, and the read
UNIONs it with whatever is actually configured, so a configured event can never be invisible. The
screenshot shows the result: 14 rows, the client's wording quoted underneath, and the two events the
client's list has no row for flagged **NOT ON THE CLIENT LIST**. Asserted in
`packages/domain/tests/pltNegativePaths.integration.test.ts`.

WhatsApp is rendered disabled with its reason rather than omitted: the channel enum is
`email | in_app` only, because the WhatsApp Business API is 1A-excluded (client scope brief §22,
DEC-21).

## 04 · The partner network, with validity windows · `04-vendor-validity-windows.png`

`AT-COM-006`: *"List filters by the four categories; detail shows and edits validity window."* The
list filters on the five categories the CHECK constraint allows; the detail shows each buy rate with
its window **already evaluated** — a screen that prints two dates makes the reader do the
arithmetic, and an expired rate that still looks active is how a shipment gets costed at last year's
price.

| Behind it | Value |
|---|---|
| `select vendor_code, category, cost_code, rate_basis, rate_paise, effective_from, effective_to, window_state, bracket_count from public.trz_vendor_detail` | `AIRIND` airline · AIR_FREIGHT · slab · — · 2026-02-24 · open · **current** · 4 brackets |
| | `BLISIB` interbranch · INTERBRANCH · per_kg · 800p · 2026-02-24 · open · **current** |
| | `CCM` pickup_transport · PICKUP_TRANSPORT · per_shipment · 40 000p (₹400.00) · 2026-02-24 · open · **current** |
| | `MLM` delivery_transport · DELIVERY_TRANSPORT · per_shipment · 45 000p (₹450.00) · 2026-02-24 · open · **current** |

**Buy side.** Nothing on this page is reachable by a customer or a field seat — not by a filter in
the route, but because `public.trz_vendor_detail` is `security_invoker` over `partner_vendors` and
`vendor_rates`, and migration 064's cost-visibility policy returns a session without a vendors
permission zero rows. `migrations/tests/com_buyside_confidentiality.test.sql` **VIEW-01c** measures
exactly that rather than assuming it.

## 05 · The same system, as a driver · `05-driver-two-permissions.png`

The same Roles screen, signed in as `ravi/pickup`. The header reads `lsp_driver`, **persona agrees**,
**2 permissions**; the other three tabs are unreachable and say why on hover. His own role card is
the highlighted one.

The tab disabling is a courtesy. **The server refuses independently**, which is
`AT-PLTX-005`'s actual acceptance criterion (*"a non-admin persona is refused the management view
server-side"*):

```
$ curl -H 'authorization: Bearer <ravi>' localhost:8797/plt/reference
{"error":"forbidden","message":"You need one of reference_data.view, reference_data.manage on this account to read the reference tables."}

$ curl -H 'authorization: Bearer <ravi>' localhost:8797/plt/vendors
{"error":"forbidden","message":"You need one of vendors.view, vendors.manage, partners.manage on this account to read the partner network."}
```

The 403 names the permission, so an operator can ask for the right thing rather than for "access".
`packages/domain/tests/pltNegativePaths.integration.test.ts` asserts that for every gated route ×
every one of the six seats, and asserts the message names the permission.

## 06 · A write, actually landing · `06-airport-created.png`

An admin screen that only reads is theatre. Signed in as management, adding `IXM · Madurai Airport ·
Madurai · Tamil Nadu` through the form: **"Saved IXM."**, the list goes from 10 airports to 11, and
searching `Madurai` finds it.

| Behind it | Value |
|---|---|
| `select location_code, description, city_name, state_province, location_type from public.locations where location_code='IXM'` | `IXM` · Madurai Airport · Madurai · Tamil Nadu · `AIRPORT` |

The write went through `public.trz_upsert_domestic_airport`, which demanded `reference_data.manage`
before touching the row. The same call as `ravi` raises `42501` — asserted in
`migrations/tests/plt_cost_visibility.test.sql` **LOC-03**.

---

## What the screens do NOT show

- **Role management and invites** (`AT-PLT-013`) — inviting a person and changing their role is
  Makerkit's own member-management UI, in the real web app, and this harness is not that app. The
  permissions it needs (`roles.manage`, `members.manage`, `invites.manage`) are on `lsp_management`
  so Broekman can reach it; the screen itself is D-GIT-gated with the rest of the web app.
- **A customer editing their own notification settings** — deliberately absent; see the ops-managed
  decision. The database branch that would serve it exists and is tested.
