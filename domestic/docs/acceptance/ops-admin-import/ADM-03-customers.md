# ADM-03 · Customers · acceptance checklist

**Task:** prepared under TRZ-254 · checked against commit `2e53508` · executed under TRZ-138 on `develop` · accepts TRZ-035
**Desk:** promoted administration desk → Customers. Harness equivalent: `domestic/packages/ui-harness/src/admin/Customers.tsx`
**Server:** `domestic/packages/demo-api/routes/cus.ts` · `GET /cus/reference`, `GET /cus/customers`, `GET /cus/customers/:id` need `customers.view` or `customers.manage` · `POST /cus/customers`, `PATCH /cus/customers/:id`, `POST /cus/customers/status` need `customers.manage` · `DELETE /cus/customers/:id` needs `customers.manage` and then **always** answers 409. Database refusals are translated through `public.trz_customer_field_rules` (dom086) by constraint name.
**Requirements (workbook v0.3):** 1A-CUS-001, 1A-CUS-002, 1A-CUS-005, 1A-CUS-006, 1A-IAM-003
**Harness evidence reproduced:** `domestic/docs/evidence/2026-08-23-customers/README.md` · `01-customer-directory.png` … `09-driver-no-customers-tab.png`; contacts from `domestic/docs/evidence/2026-08-23-admin/README.md` §03; `domestic/migrations/tests/cus_customer_master.test.sql` (WR-05..WR-10, RD-03..05)
**Seats:** (demo seat → equivalent real-sign-in seat; role mapping unconfirmed, GAP-S01)
- `deepa/board` (`lsp_management`): `customers.view` + `customers.manage`; reads and writes.
- `priya/ops` (`lsp_operations_manager`): `customers.view` only; reads, may not write.
- `ravi/pickup` (`lsp_driver`): neither; refused.
**Data:** from `domestic/scripts/seed-demo.sql`: `DEMO-C1` Sample Industries Pvt Ltd (GSTIN `33AAACS1111S1Z2`, PAN `AAACS1111S`, Tamil Nadu, code 33; 15 shipments and 2 bookings in the evidence, more after OPS-05 takes a booking and converts it to an LR for it, so read the run-time counts in "Before you start"), `DEMO-C5` Bharat Forge and `DEMO-C6` Salem Steel (no GST identity, deliberately), `DEMO-C8` Vellore Auto Components (GSTIN `33AAACV8888V1ZQ`; created by `cusCustomers.integration.test.ts`, so it may be absent on `develop`). New record: Erode Textiles Pvt Ltd, GSTIN `33AAACE5555E1ZP`, PAN `AAACE5555E`, Tamil Nadu.

## Before you start
- Record the `develop` commit SHA as deployed (prepared against `2e53508`).
- Record the customer count and the next code `public.generate_customer_code` will allocate (evidence: `BRO-C0009`).
- Record `DEMO-C1`'s shipment and booking counts at run time (`house_records` where `customer_id` or `billing_customer_id` is DEMO-C1's id, and `bookings` where `customer_id` is). The OPS checklists run first and add to the evidence's 15 and 2; steps 6 and N5 expect the run-time counts.
- Confirm no customer on the account already carries GSTIN `33AAACE5555E1ZP`; if one does, use a fresh valid GSTIN whose characters 3–12 are its PAN.

## Steps
| # | Action | Expected result | Requirement | Reproduces | Result |
|---|---|---|---|---|---|
| 1 | Sign in as `deepa/board`; open Customers | The directory from `public.trz_customer_directory`, with **STATUS** and **INVOICEABLE** columns. `DEMO-C5` and `DEMO-C6` read INVOICEABLE **NO** (no GSTIN) | 1A-CUS-001 | `2026-08-23-customers/01-customer-directory.png` | ☐ Pass ☐ Fail |
| 2 | Open `DEMO-C8` (or `DEMO-C1` if C8 is absent) | Legal name, GSTIN, PAN, state of supply, registration type, billing format and billing address from `customer_tax_identities`. State reads *"Tamil Nadu · code 33, generated from the state, not typed"* (`state_code` is a generated column) | 1A-CUS-001 | `2026-08-23-customers/02-demo-c8-detail.png` | ☐ Pass ☐ Fail |
| 3 | Open `DEMO-C1` and read its contacts | ops · Priya Natarajan · `ops.sample@svaan.local` (default); finance · Accounts Payable · `ap.sample@svaan.local` (default); destination agent · Bombay Cargo Agents · BOM · `prealert.bom@svaan.local` | 1A-CUS-002 | `2026-08-23-admin/README.md` §03 (rows behind `03-notification-settings.png`) | ☐ Pass ☐ Fail |
| 4 | New customer: Erode Textiles Pvt Ltd, GSTIN `33AAACE5555E1ZP`, PAN `AAACE5555E`, Tamil Nadu, code left blank | Green line with the API's 201; code allocated by the platform (evidence `BRO-C0009`); counter up by one; new row INVOICEABLE **yes**. Behind it: a counterparty account created with **no membership row** (ADR-013) | 1A-CUS-001 | `2026-08-23-customers/05-created.png` | ☐ Pass ☐ Fail |
| 5 | Edit the new customer's primary contact phone; save | 200; the detail re-reads with the new value | 1A-CUS-001, 1A-CUS-002 | `PATCH /cus/customers/:id` (no screenshot) | ☐ Pass ☐ Fail |
| 6 | Deactivate `DEMO-C1` | Pill reads INACTIVE; filters show `inactive (1)` beside the active count; button flips to `Activate`; green line: *"DEMO-C1: active to inactive. Nothing already issued was removed - <n> shipment(s), 0 invoice(s) and 0 credit note(s) stay exactly where they are."* with `<n>` the run-time shipment count (evidence: 15). History chips still read the run-time counts (evidence: `15 shipments · 2 bookings`); the GST identity is still on the page | 1A-CUS-005 | `2026-08-23-customers/07-deactivated.png` | ☐ Pass ☐ Fail |
| 7 | Activate `DEMO-C1` again | Status back to active; the inactive filter empties | 1A-CUS-005 | `2026-08-23-customers/07-deactivated.png` (reverse) | ☐ Pass ☐ Fail |
| 8 | Sign in as `priya/ops`; open Customers | Tab reachable, list complete, **no New customer button**, no per-record actions. Banner: *"You hold customers.view on this account, so this page is read only. Creating, correcting and deactivating a customer needs customers.manage — and the database refuses those writes independently of this screen."* | 1A-IAM-003 | `2026-08-23-customers/08-operations-read-only.png` | ☐ Pass ☐ Fail |

## Negative cases: a seat without the permission is refused
| # | Seat and action | Expected result | Requirement | Reproduces | Result |
|---|---|---|---|---|---|
| N1 | `priya/ops` calls `POST /cus/customers` and `POST /cus/customers/status` directly | The **server** answers 403: *"You need one of customers.manage on this account to create a customer."* / *"…to activate or deactivate a customer."* Nothing written | 1A-IAM-003 | `2026-08-23-customers/08-operations-read-only.png`; WR-05..WR-10 | ☐ Pass ☐ Fail |
| N2 | `ravi/pickup`: hover Customers, then call `GET /cus/customers` | Tab disabled, title *"Your role does not hold customers.view or customers.manage"*; the API answers 403; he reads **zero** rows of `customer_tax_identities` | 1A-IAM-003 | `2026-08-23-customers/09-driver-no-customers-tab.png`; RD-03 | ☐ Pass ☐ Fail |
| N3 | `deepa/board`: create with GSTIN `33AAACE5555E1ZP` and PAN `AAACX9999X` | Refused (400) by `customer_tax_identities_gstin_embeds_pan_chk`; the sentence sits **under the PAN box** with its example; PAN hint reads *"The GSTIN above embeds AAACE5555E"* | 1A-CUS-001 | `2026-08-23-customers/03-gstin-pan-mismatch.png` | ☐ Pass ☐ Fail |
| N4 | Same record, PAN corrected, state set to Karnataka | Refused by `customer_tax_identities_gstin_state_chk`; sentence under **State of supply**; GSTIN hint re-derives to *"A Karnataka GSTIN begins 29"* | 1A-CUS-001 | `2026-08-23-customers/04-state-mismatch.png` | ☐ Pass ☐ Fail |
| N5 | `deepa/board`: `Delete…` on `DEMO-C1` | **409**: *"Refused. A customer is deactivated, never erased. <n> shipment(s), 0 invoice(s), 0 credit note(s), <m> booking(s) and 0 provision entr(ies) already exist against it. Deactivate it instead…"*; amber chip lists what a hard delete would have taken (1 GST identity, 3 contacts, 1 rate card, 1 blanket PO). The row still exists | 1A-CUS-005 | `2026-08-23-customers/06-delete-refused.png` | ☐ Pass ☐ Fail |
| N6 | `deepa/board`: create a second customer with GSTIN `33AAACE5555E1ZP` (already used in step 4) | Refused by the unique index `customer_tax_identities_account_gstin_idx` (409), with the dom086 sentence rather than a raw constraint name; no second record | 1A-CUS-006 | dom070 / dom086 (no screenshot) | ☐ Pass ☐ Fail |

## Checked against TRZ-035
| TRZ-035 acceptance | How this checklist covers it |
|---|---|
| Available to management and ops seats per the permission matrix | Steps 1–7 as management (read and write); step 8 and N1 as the ops desk (read only, writes refused by the server) — this is what the matrix gives each |
| Served by the backend API | Every step and refusal goes through `/cus/*`; N1, N2 and N5 are checked against the API response, not the screen |
| Screen-specific clause | Not applicable to this screen |

CR-42: these steps run on the promoted desk with real sign-in, served by the backend API; the harness evidence they reproduce is unchanged.

## Not covered, or open
- **Inactive customer cannot receive new bookings** (1A-CUS-005): the screen says deactivation stops new work, but no evidence shows a booking refused for an inactive customer. Check in the booking checklist; no step here.
- **A customer user cannot read another customer's record** (1A-CUS-001): portal behaviour, not this screen.
- **Alias handling** (1A-CUS-006): only same-GSTIN refusal is evidenced (and only in code); no alias or merge screen.
- **Contacts and notification numbers** (1A-CUS-002) are shown, not maintained, here; only the primary contact is editable.
- **Workspaces, branches, portal grants and provider/customer wording** (CR-42) are not in the evidence. TRZ-035 content; expected results cannot be written yet.
- **Known read gap:** a driver still reads customer **names** through `customer_relationships` (no restrictive select policy; pgTAP RD-04). Isolation-adjacent; if raised, not below S2. Still open on `2e53508`: no migration after dom085 touches `customer_relationships`, and RD-04 still asserts the read.
- **Evidence count disagreement:** the README calls shot 01 "nine customers" and says shot 05 moved the counter from 8 to 9. Record the actual count; do not use either number as the pass mark.
- **Checked on `2e53508`:** `routes/cus.ts`, `Customers.tsx` and the customer evidence are unchanged since the draft; the functions the routes call (`trz_create_customer`, `trz_update_customer`, `trz_set_customer_status`, `trz_customer_detail`) each carry an explicit grant in their migration, so removing the grant bridge's function loop (dom119) does not refuse them.

## Recording
Record the commit SHA, the seat, and a screenshot plus the rows behind it for each step. Raise
failures with the "Bug Report" issue form, labelled `defect` and its severity under
`domestic/docs/test-strategy.md` §5 (anything touching isolation, cost visibility, tax identity or numbering is never below S2). Triage and priority: see the [README](README.md#how-to-run-them).
