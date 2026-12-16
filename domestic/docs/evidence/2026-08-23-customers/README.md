# AT-COM-002 / AT-COM-003 · the customer master · browser evidence

**23 Aug 2026 · TRZ-CUS (wave 8).** Nine screenshots of the customer screen running against the
REAL schema through the demo API on 8802, as real authenticated sessions with RLS in force. No
mock, no fixture layer: every refusal below is Postgres refusing, and every number is a row.

**Database:** `trizel_cus_ui` — built from empty by `scripts/cleanroom-verify.sh`'s own steps (shim
→ 554 migrations → grant bridge → makerkit helpers → `scripts/seed-demo.sql`), then the four lane
migrations dom085-088 applied. **Harness:** `packages/ui-harness` `admin.html` on 5276,
`TRIZEL_PLT_API=http://127.0.0.1:8802`.

**Seats.** `deepa` = `lsp_management` (holds `customers.view` + `customers.manage`),
`priya` = `lsp_operations_manager` (holds `customers.view` and `settings.manage`, NOT
`customers.manage`), `ravi` = `lsp_driver` (holds neither).

## The rows behind the pictures

| identifier | `customer_relationships.id` | GSTIN on `customer_tax_identities` |
|---|---|---|
| `DEMO-C1` Sample Industries Pvt Ltd | `d0269782-2a8f-46b1-bc76-0c2d39d2753b` | `33AAACS1111S1Z2` / PAN `AAACS1111S` / Tamil Nadu / code `33` |
| `DEMO-C8` Vellore Auto Components Pvt Ltd | `04489fcd-838e-458d-9425-671b263f73bd` | `33AAACV8888V1ZQ` / PAN `AAACV8888V` / Tamil Nadu / code `33` |
| `BRO-C0009` Erode Textiles Pvt Ltd | `20ef7871-cd55-41a9-8c71-c66dfb004eef` | `33AAACE5555E1ZP` / PAN `AAACE5555E` / Tamil Nadu / code `33` |

`DEMO-C8` was created by `packages/domain/tests/cusCustomers.integration.test.ts` **through the
API**, not by a seed file — which is AT-COM-002's point: before this lane the only way a customer
could exist was a seed script. `BRO-C0009` was created **in the browser**, in shot 05.

## The screenshots

### 01 · the directory
`01-customer-directory.png` — `deepa`. Nine customers, from
`public.trz_customer_directory(<broekman-demo>, null, null)`. Two columns carry facts that were
previously discoverable only by trying to invoice: **STATUS** (`customer_relationships.customer_status`)
and **INVOICEABLE** (`gstin is not null and registration_type = 'regular'`).
`DEMO-C5` (Bharat Forge) and `DEMO-C6` (Salem Steel) show **NO** because they deliberately carry no
GST identity — they are TRZ-GST's fixture proving the tax-invoice generator refuses a recipient
without a GSTIN, and this is the first screen on which that fact is visible before the attempt.

### 02 · one customer
`02-demo-c8-detail.png` — `DEMO-C8`. Legal name, GSTIN, PAN, state of supply, registration type,
billing format and billing address, all read from `public.customer_tax_identities` by
`public.trz_customer_detail`. **State of supply reads `Tamil Nadu · code 33, generated from the
state, not typed`**: `state_code` is a `generated always as (public.gst_state_code(state_of_supply))
stored` column, so no screen and no operator can put `27` beside Tamil Nadu.

### 03 · the GSTIN and the PAN disagree
`03-gstin-pan-mismatch.png` — the create form, GSTIN `33AAACE5555E1ZP` with PAN `AAACX9999X`.
Postgres refused with `customer_tax_identities_gstin_embeds_pan_chk` (23514); the API translated it
through `public.trz_customer_field_rules` and the screen put the sentence **under the PAN box**,
with the example beside it. Nothing in the form evaluated the value — the note at the top of the
form says so, and it is true: `packages/ui-harness/src/admin/Customers.tsx` contains no GSTIN
grammar at all.

Note the two live hints, both derived from the one source rather than typed: the GSTIN box reads
"A Tamil Nadu GSTIN begins 33" (from `gstStateCodes.ts`, the same module the invoice renderer
resolves a place-of-supply code from) and the PAN box reads "The GSTIN above embeds AAACE5555E".

### 04 · the state of supply disagrees with the GSTIN
`04-state-mismatch.png` — same record, PAN corrected, state switched to Karnataka. Refused by
`customer_tax_identities_gstin_state_chk`, sentence under **State of supply**, and the GSTIN hint has
already re-derived itself to "A Karnataka GSTIN begins 29". This is the IGST Act s.12(8)(a) rule:
for a registered recipient the place of supply IS its registered state, so this disagreement decides
CGST/SGST against IGST and is a tax error rather than a typo.

### 05 · a customer created in the browser
`05-created.png` — the code was left blank, so the platform's own
`public.generate_customer_code` allocated `BRO-C0009`. The green line is the API's 201. The counter
above the list moved from 8 to 9, and the new row carries a GSTIN and INVOICEABLE **yes**.
A counterparty account (`accounts.id = 2627f7ce-0924-4cf3-8f2d-9c468fe4fdc4`) was created for it by
`public.trz_provision_counterparty_account`, with **no membership row** — ADR-013 §2.1.

### 06 · the delete is refused, and the refusal is useful
`06-delete-refused.png` — `Delete…` on `DEMO-C1`. The server answered **409** and the screen shows
its words:

> **Refused.** A customer is deactivated, never erased. 15 shipment(s), 0 invoice(s), 0 credit
> note(s), 2 booking(s) and 0 provision entr(ies) already exist against it. Deactivate it instead —
> it stops appearing on new work and every document already issued to it stays readable.

and, in the amber chip, what a hard delete would have **taken silently**:
`1 GST identity, 3 contacts, 1 rate cards and 1 blanket POs would have gone too`.
Every one of those numbers is `public.trz_customer_dependents(<broekman-demo>, d0269782-…)`, measured
at that moment:

```json
{"bookings": 2, "invoices": 0, "shipments": 15, "provisions": 0, "credit_notes": 0,
 "would_cascade": {"contacts": 3, "rate_cards": 1, "tax_identity": 1,
                   "notification_configs": 13, "spend_authorisations": 1}}
```

**What this replaces.** Measured on a built database before dom085: a seat whose `account_role` is
`owner` or `admin` could `delete from public.customer_relationships` a customer with nothing billed
to it — `rows=1` — and six ON DELETE CASCADE foreign keys took its GSTIN, its contacts, its rate
card and its blanket PO with it. A customer that HAD traded was refused, but by
`23503 · violates foreign key constraint "bookings_customer_id_fkey"`, which names a constraint
rather than a reason.

### 07 · deactivation, and what it keeps
`07-deactivated.png` — `DEMO-C1` after `Deactivate`. The status pill reads INACTIVE, an
`inactive (1)` filter has appeared beside `active (8)`, the button has flipped to `Activate`, and
the green line states the thing that makes deactivation an acceptable answer:

> DEMO-C1: active to inactive. Nothing already issued was removed - 15 shipment(s), 0 invoice(s)
> and 0 credit note(s) stay exactly where they are.

The history chips under the record still read `15 shipments · 2 bookings`, and the GST identity is
still on the page — so the claim is visible rather than asserted.

### 08 · the operations manager may read and may not write
`08-operations-read-only.png` — `priya`, `lsp_operations_manager`, 26 permissions. The Customers tab
is reachable, the list is complete, and there is **no New customer button** and no per-record
actions. The banner says why, and says where the rule lives:

> You hold `customers.view` on this account, so this page is read only. Creating, correcting and
> deactivating a customer needs `customers.manage` — and the database refuses those writes
> independently of this screen.

That last clause is the load-bearing one, and it is asserted rather than claimed:
`migrations/tests/cus_customer_master.test.sql` WR-05..WR-10 refuse this exact seat at the policy
and at the function, and `cusCustomers.integration.test.ts` refuses it at the API and again over a
raw authenticated Postgres session with the route bypassed.

**Before dom085 this seat could create and rename customers**, because
`customer_relationships`'s effective write rule was the union of two migrations' permissive
policies — `settings.manage` (ten roles, including `member`, `vendor` and `subcontractor`) OR an
`account_role` literally named owner/admin/member.

### 09 · the driver has no customers surface at all
`09-driver-no-customers-tab.png` — `ravi`, `lsp_driver`. The Customers tab is **disabled**, with the
title attribute `Your role does not hold customers.view or customers.manage`. The API agrees: `GET
/cus/customers` answers 403 for this seat, and dom085's read gate returns him **zero** rows from
`public.customer_tax_identities` (pgTAP RD-03, with RD-05 as the control proving there are rows on
that account to fail to read).

## What these screens do NOT show, said out loud

A driver still reads customer **names** through `public.customer_relationships`, which carries no
restrictive SELECT policy. dom085 records that rather than closing it: that table is joined by the
ops board, the DSR view, the reporting projector, the notification renderer and the portal's own
definer functions, and a read gate on it is a platform-wide change with a blast radius this build
cannot measure. It is asserted as a known, tested fact (pgTAP RD-04) so the assertion fails the day
someone closes it.

## Reproducing

```bash
bash scripts/cleanroom-verify.sh                                  # or the lane workbench build
TRIZEL_DEMO_MODE=1 TRIZEL_TEST_DB=<db> PORT=8802 npx tsx packages/demo-api/server.ts
cd packages/ui-harness && TRIZEL_PLT_API=http://127.0.0.1:8802 \
  npx vite --config vite.admin.config.ts --port 5276 --strictPort
# sign in as deepa/board, priya/ops, ravi/pickup
```

Console during the whole walkthrough: **no JavaScript errors**. The three `[ERROR]` lines in the
browser console are the deliberate refusals themselves — two 400s from shots 03 and 04 and the 409
from shot 06 — which is what a refused `fetch` looks like to Chrome.
