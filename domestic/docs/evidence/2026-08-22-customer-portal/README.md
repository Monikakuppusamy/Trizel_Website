# Customer portal · browser evidence · 22 August 2026

TRZ-PORTAL lane (wave 2). Go-live criterion 4 — "customer portal live: booking, tracking and
document access" — driven in a real browser against the demo API on port 8791, on a clean-room
database with `scripts/seed-demo.sql` applied. No mock in the loop: every screen below is a
customer-authenticated session with RLS in force, reading `public.portal_*` and nothing else.

`rows-behind-the-screenshots.txt` in this folder is the Postgres side of the same run: the rows each
screenshot is showing, captured from the same database with `psql`.

**Signed in as** `coastal` — Latha Narayanan of **Coastal Polymers Pvt Ltd** (`DEMO-C3`), a customer
of Broekman Demo. The second customer, `kaveri` — Arun Prasad of **Kaveri Instruments Pvt Ltd**
(`DEMO-C4`) — is a customer of the **same** carrier, and exists so the isolation proofs are
cross-customer and not merely cross-tenant.

---

## 01 · `01-shipment-board.png` — P2, every shipment, active and historical

**Proves:** a customer signs in and sees its own shipments, in its own words, with no refresh button
anywhere (the server refreshes this customer's slice of the projection on every read).

Five shipments, four on the move and one delivered. Each row carries the LR number in JetBrains Mono
with tabular figures, the route, the consignee, the cargo, the flight and air waybill where they
exist, and a done/now/next line — `Out for delivery · next delivered`, `At the airport · next in the
air`. No status enum reaches the screen; `status_label` is computed server-side by
`public.portal_status_label` (migration 035).

**Rows behind it:** `public.portal_shipments` for `DEMO-C3` — `BLIS/MAA/26/000950` … `000954`, five
rows, `is_active` true for four of them. `BLIS/MAA/26/000955` (Kaveri's) is not among them.
`account_id` on every one of those rows is Coastal Polymers' own account, not Broekman's.

## 02 · `02-shipment-detail-journey-and-documents.png` — P2 + P3, one shipment

**Proves:** the journey in the shape the field app uses (done / now / next), and all four documents
the proposal names, with the ones that do not exist saying why.

`BLIS/MAA/26/000954`, Chennai → Mumbai, door to door, delivered and the proof received. Six
milestones, all done, each with the instant that recorded it. On the right, four document rows:

| Document | State | What the customer is told |
|---|---|---|
| Lorry receipt | not available | "The printable lorry receipt is not produced by the platform yet. Every field that would print on it is on this page." |
| Air waybill | not available | "Air waybill **098-44556677** has been issued. The scanned copy is not held by the platform yet." |
| **Proof of delivery** | **available, 160 bytes** | an **Open** button |
| Tax invoice | not available | "Available once the shipment has been invoiced." |

**This is the honest state of P3 and it is worth saying plainly: the proof of delivery is the only
document a customer can download today.** The delivery module is the only thing in the platform
that uploads a document at all; the LR, air waybill and tax-invoice generators do not exist, have no
atomic task, and were not faked here. The vocabulary for them now exists in the schema (migration
036 widens `lr_documents.kind`), so producing them lands as an upload or a render rather than as
another schema change.

**Rows behind it:** six `public.portal_shipment_steps`, all `is_done`; four `public.portal_documents`
of which exactly one has `available = true` and a `source_document_id`; and the `public.lr_documents`
row it points at — `image/jpeg`, 160 bytes, first two bytes `ffd8`, last two `ffd9`, an intact JPEG.
The download itself is asserted byte-for-byte in `packages/demo-api/portal.integration.test.ts`.

**One artifact of a shared development database, stated so nobody reads it as a defect:** the
departure and arrival times shown for flight `6E-332` are later than the delivery time. `6E-332` is
a base-seed master that the WEB-OPS suite departs and arrives at test time, while the portal
fixtures carry relative history (delivered 54 hours ago). On a database where only the seed has run
the two are consistent; they diverge only because both suites had already run against this one.

## 03 · `03-booking-request-form.png` — P1, the request the proposal describes

**Proves:** the whole P1 payload is capturable by the customer: service mode, route, packages,
weight, pickup date, invoice references, part numbers, PO number and E-Way Bill numbers.

The references are a **repeating** section — one block per customer invoice, each with its own
E-Way Bill and its own part numbers and quantities, which pair up one for one. That is what
`docs/01` §18.2 asks for and what the driver's own screen is still missing (`docs/15` A.2 M1).

## 04 · `04-requests-after-submit.png` — P1, and where the request goes

**Proves:** the request lands in **the carrier's own booking inbox**, not in a second queue, and the
customer sees its own submission come straight back.

`REQ-DA5D253A · WITH THE TEAM`, with the invoice number, E-Way Bill and part number the browser
typed. Below it the seeded open request, and below that an earlier one already `ACCEPTED` with a
`Track BLIS/MAA/26/000950` link — the whole P1 chain, request → LR → tracking, on one screen.

**Rows behind it:** one `public.bookings` row, `source = portal`, `status = requested`, `account_id`
= **Broekman Demo's** account (which is what puts it in the ops inbox), `customer_id` = DEMO-C3;
one `public.booking_customer_refs` row carrying `CP/INV/26-27/1044`, `771122334455`,
`{CP-RES-4410}`, `{6}`; and one `BOOKING_CREATED` domain event with one outbox row, whose
`actor_user_id` is **the customer**, `portal.coastal@svaan.local`, not the definer function's owner.
The ops desk converts it with the `CreateDraftLR` it already had — nothing new was built to receive
a portal request.

## 05 · `05-other-customer-sees-only-its-own.png` — the isolation the portal exists for

**Proves:** the customer next door, on the same carrier, signed in through the same screen, sees
exactly one shipment — its own.

Arun Prasad of Kaveri Instruments: `1 on the move · 1 in total`, `BLIS/MAA/26/000955`. None of
Coastal Polymers' five appear, on any tab, and the "Everything" tab is the one selected.

**Rows behind it, and the wider negative:** with the same customer session set on the database, a
plain `select count(*)` returns **zero** from `house_records`, `lr_cost_lines`, `lr_charge_lines`,
`customer_invoices`, `spend_drawdown_ledger`, `dsr_rows`, `bookings`, `domain_events`,
`master_shipments`, `lr_documents` and `notification_dispatches` — and 5 from its own
`portal_shipments`. That table is in `rows-behind-the-screenshots.txt`.

The exhaustive version of this is not a screenshot and should not be: it is
`migrations/tests/portal_projection.test.sql`, **105 assertions**, whose core sweeps **every** table
and view in `public` as a customer principal and asserts zero rows in every relation carrying a
cost, vendor, margin or money column — having first proved, as the carrier's own operator, that the
same probe DOES see the buy-side cost row. Four relations came back and each is written down with
its reason (Trizel's own subscription price list, which carries no `account_id` at all, and a
`security_invoker` view of the caller's own relationship row). The reasoning is `ADR-012` §5.

---

## How to reproduce

```bash
cd /Users/sr/projects/trizel-build-portal
bash scripts/cleanroom-verify.sh                    # fresh database, seed included
DB=$(cat /tmp/cleanroom_db)
TRIZEL_DEMO_MODE=1 TRIZEL_TEST_DB="$DB" PORT=8791 npx tsx packages/demo-api/server.ts &
npx vite --config packages/ui-harness/vite.portal.config.ts   # http://localhost:5274/portal.html
# sign in: coastal / portal    (the other customer: kaveri / portal)
```

Console: **0 errors** across the whole walkthrough.
