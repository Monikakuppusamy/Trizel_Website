# IMP-04 · Import vendor buy rates · acceptance checklist

**Task:** prepared under TRZ-254 · checked against commit `2e53508` · executed under TRZ-138 on `develop` · accepts TRZ-045
**Desk:** promoted administration desk → Import → Buy rates. **No harness screen exists.** Same
validator as IMP-03 (`parseRateFixtureCsv` with `side = buy`), tests in
`domestic/packages/domain/tests/rateFixtureImporter.test.ts`.
**Server:** the TRZ-045 import route. **Not built at `2e53508`**; record its path when it lands. It
should write through `rateCardService.addVendorRate`, which today serves one rate at a time on
`POST /com/vendor-rates` (`domestic/packages/demo-api/routes/com.ts`). That path is gated on
`vendors.manage` or `partners.manage`, **not** on any `rate_cards.*` permission, in the service and by
`vendor_rates_admin_insert` (migration dom064) in the database.
**Requirements (workbook v0.3):** 1A-DAT-002, 1A-DAT-008, 1A-VEN-002, 1A-VEN-010, 1A-RAT-004, 1A-IAM-003
**Harness evidence reproduced:** AT-COM-018 buy-side cases (cost code must be one of `AIR_FREIGHT,
PICKUP_TRANSPORT, DELIVERY_TRANSPORT, INTERBRANCH, HANDLING, OTHER`; the database holds the same six
in `vendor_rates_cost_code`, migration dom015). Buy-side confidentiality
reproduces `domestic/docs/evidence/2026-08-23-ops-money/04-driver-refused-full.png`.
**Seats:** `kavitha/rates` (account manager, holds `vendors.manage` and `partners.manage`) may
import · `deepa/board` (management) and `priya/ops` (operations) hold only `vendors.view` and neither
`vendors.manage` nor `partners.manage` (migration dom061; ADM-06 N3 already expects both refused on a
buy-rate window edit): see open item 1 ·
`ravi/pickup` (driver), `anita/airport` and `coastal/portal` (customer) must never reach buy rates.
**Data:** a buy-rate file in the same template: one airline per-kg lane with slabs and a minimum, one
pickup transporter per-shipment, one interbranch per-kg, plus one row with a cost code outside the six.

## Before you start
- Signed in with real sign-in as `kavitha/rates`; the vendors exist (IMP-02); note the commit SHA
  (checked against `2e53508`).

## Steps
| # | Action | Expected result | Requirement | Reproduces | Result |
|---|---|---|---|---|---|
| 1 | Upload the buy-rate file | Preview: the three valid rows, the bad cost code refused by row number (the validator's reason begins *"unknown charge code:"* and lists the six cost codes) | 1A-RAT-004, 1A-DAT-008 | AT-COM-018 buy-side rejection | ☐ Pass ☐ Fail |
| 2 | Confirm | Three vendor rates created against their vendors | 1A-DAT-002, 1A-VEN-002 | AT-COM-018 buy-side accept | ☐ Pass ☐ Fail |
| 3 | Assign the imported pickup transporter to a test LR | A cost line is created from the imported tariff, with its source tariff (`rate_source = vendor_rate:…`). Applying uses `POST /com/lrs/:id/apply-vendor-rates`, which since CR-36 needs `shipments.manage`, `invoices.create` or `invoices.admin` | 1A-VEN-002 | `2026-08-23-ops-money/02-charge-and-cost-lines.png` (layout) | ☐ Pass ☐ Fail |
| 4 | Change the tariff by a second import with a later effective date | Historical cost lines keep their original value; new LRs use the new rate | 1A-VEN-002 (BUY-02) | n/a (no harness screen, TRZ-045) | ☐ Pass ☐ Fail |
| 5 | Re-upload the first file | Idempotent: no duplicate vendor rates | 1A-DAT-008 | n/a (no harness screen, TRZ-045) | ☐ Pass ☐ Fail |

## Negative cases: a seat without the permission is refused
| # | Seat and action | Expected result | Requirement | Reproduces | Result |
|---|---|---|---|---|---|
| N1 | `ravi/pickup` (driver) calls the buy-rate import route | Server refuses (403; today's single-rate route answers *"You need one of vendors.manage, partners.manage on this account to do that."*); the database refuses independently (`vendor_rates_admin_insert`, dom064) | 1A-IAM-003 | n/a (no harness screen, TRZ-045) | ☐ Pass ☐ Fail |
| N2 | `ravi/pickup` and `anita/airport` open the LR from step 3 | No cost line, no buy rate, no margin in any response: `cost_lines` and `gross_profit` absent, not empty | 1A-VEN-010 | `2026-08-23-ops-money/04-driver-refused-full.png`, `05-driver-refused.png` (README MP-05) | ☐ Pass ☐ Fail |
| N3 | `coastal/portal` (customer) searches, exports or downloads anything touching the LR | No buy rate or vendor cost by any path | 1A-VEN-010 (AC-2) | n/a (no harness screen, TRZ-045) | ☐ Pass ☐ Fail |

## Checked against TRZ-045
| TRZ-045 acceptance | How this checklist covers it |
|---|---|
| An ops or management seat imports from CSV | Steps 1–2; see open item 1 |
| Row-level errors and a preview | Step 1 |
| Importing twice is idempotent | Step 5 |
| Evidence with a Broekman-shaped file | Data line |

TRZ-035's administration-desk criterion also applies (N1). CR-42: run on the promoted desk.

## Not covered, or open
1. **Contradiction: who may import buy rates.** TRZ-045 says "an ops or management seat imports",
   but the buy-rate write path asks for `vendors.manage` or `partners.manage`, and neither seat holds
   either under migration dom061 (the ops seat's `rate_cards.create` and `rate_cards.edit` do not
   count here; they open the sell side only, IMP-03). Either they gain one or TRZ-045's wording
   changes; until decided, their refusal is the expected result. The import route's own permission is
   recorded when TRZ-045 lands.
2. Vendor tariffs by vehicle type and area (1A-VEN-002) need columns the current template does not
   have; confirm with TRZ-045.
3. The airline settlement statement import (1A-VEN-008) is not part of TRZ-045.

## Recording
Record the commit SHA, the seat, and a screenshot plus the rows behind it for each step. Raise
failures with the "Bug Report" issue form, labelled `defect` and its severity under
`domestic/docs/test-strategy.md` §5 (buy-side data reaching a customer or field seat is S1 if it reached a customer, otherwise never below S2). Triage and priority: see the [README](README.md#how-to-run-them).
