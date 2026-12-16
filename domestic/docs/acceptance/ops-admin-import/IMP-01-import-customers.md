# IMP-01 · Import customers (and their contacts) · acceptance checklist

**Task:** prepared under TRZ-254 · checked against commit `2e53508` · executed under TRZ-138 on `develop` · accepts TRZ-045
**Desk:** promoted administration desk → Import → Customers. **No harness equivalent exists**: TRZ-045
builds the import screen. The rules below come from the customer master, which is built and evidenced.
**Server:** the TRZ-045 import route. **Not built at `2e53508`**: there is no import route in
`domestic/packages/demo-api/routes/`, no Import tab in the administration harness and no customer
template in `domestic/fixtures/`. Record its path when it lands. It should write through the same
customer write path as the Customers tab (`POST /cus/customers` in
`domestic/packages/demo-api/routes/cus.ts`, which calls `public.trz_create_customer`, migration dom088,
and is gated on `customers.manage`), so every database gate applies to imported rows too.
**Requirements (workbook v0.3):** 1A-DAT-001, 1A-DAT-008, 1A-CUS-001, 1A-CUS-002, 1A-CUS-006, 1A-IAM-003
**Harness evidence reproduced:** none for the import itself. The validation rules reproduce
`domestic/docs/evidence/2026-08-23-customers/` (03 GSTIN and PAN mismatch, 04 state mismatch,
08 operations read-only, 09 driver has no Customers tab).
**Seats:** `deepa/board` (management, holds `customers.manage`): may import · `priya/ops`
(operations): see open item 1 · `ravi/pickup` (driver): must be refused.
**Data:** a Broekman-shaped CSV built from the bulk-upload template TRZ-045 ships: 20 rows, of which
17 are valid and 3 carry one deliberate fault each (malformed GSTIN, GSTIN whose embedded PAN does not
match the PAN column, GSTIN whose state code does not match the state of supply). Keep the file with
the evidence.

## Before you start
- Signed in with real sign-in as `deepa/board`; note the commit SHA (checked against `2e53508`) and
  the customer count (`select count(*) from public.customer_relationships where lsp_account_id =
  '<tenant>'`; there is no `public.customers` table).
- The template downloaded from the import screen, not an old copy.

## Steps
| # | Action | Expected result | Requirement | Reproduces | Result |
|---|---|---|---|---|---|
| 1 | Open Import → Customers and download the template | A CSV whose columns are the customer master fields: legal name, GSTIN, PAN, state of supply, addresses, billing party, contacts by role with WhatsApp number and email | 1A-DAT-001, 1A-DAT-008 | n/a (no harness screen, TRZ-045) | ☐ Pass ☐ Fail |
| 2 | Upload the 20-row file | A **preview** appears before anything is written: 17 rows marked valid, 3 rows listed with their row number and one plain reason each. Customer count unchanged | 1A-DAT-008 | n/a (no harness screen, TRZ-045) | ☐ Pass ☐ Fail |
| 3 | Read the malformed-GSTIN row | Refused with a field-level reason naming the GSTIN; it is not loaded. The Customers tab's sentence for this constraint (`customer_tax_identities_gstin_chk`, migration dom086) begins *"That is not a GSTIN."* | 1A-CUS-001 | rule only: pgTAP CHK-01 to CHK-06 in `domestic/migrations/tests/gst_customer_tax_identity.test.sql` (no screenshot of this refusal) | ☐ Pass ☐ Fail |
| 4 | Read the GSTIN/PAN mismatch row | Refused with the same meaning the Customers tab shows (Postgres `customer_tax_identities_gstin_embeds_pan_chk`, translated through `public.trz_customer_field_rules`, dom086: *"The PAN and the GSTIN disagree."*) | 1A-CUS-001 | `2026-08-23-customers/03-gstin-pan-mismatch.png`; pgTAP CHK-09 | ☐ Pass ☐ Fail |
| 5 | Read the state-mismatch row | Refused: the GSTIN state code does not match the state of supply (`customer_tax_identities_gstin_state_chk`: *"The state of supply does not match the GSTIN."*) | 1A-CUS-001 | `2026-08-23-customers/04-state-mismatch.png`; pgTAP CHK-10 | ☐ Pass ☐ Fail |
| 6 | Confirm the import | 17 customers created; count rises by exactly 17; nothing from the 3 refused rows exists. Each new customer is selectable on a booking immediately | 1A-DAT-001, 1A-CUS-001 | n/a (no harness screen, TRZ-045) | ☐ Pass ☐ Fail |
| 7 | Open one imported customer on the Customers tab | Statutory detail and contacts by role as in the file; WhatsApp numbers held in E.164 (see open item 5) | 1A-CUS-002 | `2026-08-23-customers/02-demo-c8-detail.png` (layout) | ☐ Pass ☐ Fail |
| 8 | Read the import record | Records source file name, row counts (read, loaded, refused), the refusals, who ran it and when | 1A-DAT-008 | n/a (no harness screen, TRZ-045) | ☐ Pass ☐ Fail |
| 9 | Upload the same file again and confirm | **Idempotent**: no duplicate customers; the preview says the 17 already exist (or updates them as TRZ-045 defines); count unchanged | 1A-DAT-008, 1A-CUS-006 | n/a (no harness screen, TRZ-045) | ☐ Pass ☐ Fail |
| 10 | Roll the first import back (if TRZ-045 offers undo) | The 17 rows are removed or deactivated as one unit; a customer that has since traded is not deleted (see the delete refusal on the Customers tab) | 1A-DAT-008 | `2026-08-23-customers/06-delete-refused.png` | ☐ Pass ☐ Fail |

## Negative cases: a seat without the permission is refused
| # | Seat and action | Expected result | Requirement | Reproduces | Result |
|---|---|---|---|---|---|
| N1 | `ravi/pickup` (driver) opens Import or calls the import route directly | The server refuses (403 with a sentence naming the permission; today's customer create route answers *"You need one of customers.manage on this account to create a customer."*); the database write gate (`customer_relationships_customers_manage_insert`, dom085) refuses independently. A hidden menu is not the test | 1A-IAM-003 | `2026-08-23-customers/09-driver-no-customers-tab.png` (read refusal); pgTAP WR-11 in `domestic/migrations/tests/cus_customer_master.test.sql` | ☐ Pass ☐ Fail |
| N2 | A file with a second customer carrying a GSTIN already held by the tenant | That row is refused as a duplicate; the others load. The database already refuses it (unique index `customer_tax_identities_account_gstin_idx`, dom070; sentence in dom086: *"Another customer on this account already carries that GSTIN."*) | 1A-CUS-006 | rule only: unique index `customer_tax_identities_account_gstin_idx` (dom070) and its dom086 sentence; pgTAP EX-02 in `cus_customer_master.test.sql` checks that this index's refusal is translated (no harness screen, TRZ-045) | ☐ Pass ☐ Fail |
| N3 | A file with every row valid except one, and the server fails mid-load (stop the database connection during confirm) | Nothing is half-loaded: either all valid rows land or none do | 1A-DAT-008 | n/a (no harness screen, TRZ-045) | ☐ Pass ☐ Fail |
| N4 | A file with wrong or missing header columns | Refused before the preview, naming the missing columns | 1A-DAT-008 | n/a (no harness screen, TRZ-045) | ☐ Pass ☐ Fail |

## Checked against TRZ-045
| TRZ-045 acceptance | How this checklist covers it |
|---|---|
| An ops or management seat imports from CSV | Steps 1–6 as management; see open item 1 for the ops seat |
| Row-level error messages and a preview | Steps 2–5 |
| Importing twice is idempotent | Step 9 |
| Evidence with a Broekman-shaped file | Data line; keep the file with the evidence |

TRZ-254 asks for the TRZ-034 and TRZ-035 criteria: the import screen sits in the administration desk,
so TRZ-035's "available to management and ops seats per the permission matrix, served by the backend
API" also applies (steps 1–6 and N1). CR-42: run this on the promoted desk.

## Not covered, or open
1. **Contradiction: who may import customers.** TRZ-045 says "an ops or management seat imports". The
   customer master evidence shows the operations seat is read-only on customers
   (`2026-08-23-customers/08-operations-read-only.png`; pgTAP WR-05 to WR-10 refuse that seat; only
   `customers.manage` writes, held by `lsp_management`, `lsp_account_manager`, `lsp_owner` and `owner`
   under dom061 and dom085). Either the ops seat gains `customers.manage`, or TRZ-045's wording
   changes. Needs a decision before this runs; until then the ops seat's refusal is expected.
2. No harness screen, so expected screen copy is not fixed; judge the behaviour.
3. Undo (step 10) is in 1A-DAT-008 but not in TRZ-045's "Done when"; if TRZ-045 ships without it,
   record it as a gap against 1A-DAT-008, not a failure of TRZ-045.
4. Who cleans duplicates and invalid GSTINs in Broekman's own list is not decided (1A-DAT-012).
5. Contacts (step 7) are not fully built for this. `public.customer_contacts` (dom020) holds a `kind` of
   `ops`, `finance`, `destination_agent` or `shipper`, not the workbook's booking, operations and
   billing roles, and no database check holds `phone` to E.164. `trz_create_customer` takes one primary
   contact. Record a Gap against 1A-CUS-002 if the import cannot carry contacts by role.
6. A customer holds one tax identity today (`customer_tax_identities_one_per_customer`, dom070), while
   1A-CUS-001 allows several GSTINs per customer. A file with two GSTINs for one customer will be
   refused on the second; record that as a Gap against 1A-CUS-001, not a failure of the import.

## Recording
Record the commit SHA, the seat, and a screenshot plus the rows behind it for each step. Raise
failures with the "Bug Report" issue form, labelled `defect` and its severity under
`domestic/docs/test-strategy.md` §5 (anything touching tax identity or isolation is never below S2). Triage and priority: see the [README](README.md#how-to-run-them).
