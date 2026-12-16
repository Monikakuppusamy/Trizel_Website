# IMP-03 · Import customer sell rates · acceptance checklist

**Task:** prepared under TRZ-254 · checked against commit `2e53508` · executed under TRZ-138 on `develop` · accepts TRZ-045
**Desk:** promoted administration desk → Import → Sell rates. **No harness screen exists.** The
validator it builds on exists and is tested: `domestic/packages/domain/src/rateFixtureImporter.ts`
(`parseRateFixtureCsv`), tests in `domestic/packages/domain/tests/rateFixtureImporter.test.ts`. At
`2e53508` nothing but that test calls it.
**Server:** the TRZ-045 import route. **Not built at `2e53508`**; record its path when it lands. It
should write through `rateCardService.addRateLine` (`domestic/packages/domain/src/rateCardService.ts`),
which today serves one line at a time on `POST /com/rate-cards/:id/lines`
(`domestic/packages/demo-api/routes/com.ts`). That path is gated on any of `rate_cards.create`,
`rate_cards.edit` or `rate_cards.manage`, in the service and by `customer_rate_lines_write_gate_insert`
(migration dom123) in the database.
**Requirements (workbook v0.3):** 1A-DAT-003, 1A-DAT-008, 1A-RAT-001, 1A-RAT-002, 1A-RAT-004, 1A-IAM-003
**Harness evidence reproduced:** the validator's own test cases (AT-COM-018): one valid `FREIGHT`
per_kg row; rejections for a bad unit, an inverted slab and an unknown charge code; basis-shape
rejections. No screenshot exists.
**Seats:** `kavitha/rates` (account manager, holds `rate_cards.create`, `rate_cards.edit` and
`rate_cards.manage`) may import · `priya/ops` (`lsp_operations_manager`) holds `rate_cards.create` and
`rate_cards.edit` from the platform grants, so the write path admits her too (pgTAP RL-IN-06) ·
`deepa/board` (management) holds only `rate_cards.view` and `rate_cards.approve` by design (migration
dom061) and is refused (pgTAP RL-IN-02): see open item 1 · `ravi/pickup` (driver) and `coastal/portal`
(customer) must be refused.
**Data:** the standard Trizel rate-upload template (`domestic/fixtures/rate-import/rate_import_template.csv`;
the test's sample is `rate_import_sample.csv` beside it; columns `side, card_or_vendor_code,
charge_or_cost_code, rate_basis, rate_paise, percent_bp, percent_of_code, minimum_charge_paise,
weight_from_kg, weight_to_kg, effective_from, effective_to, notes`), filled for one pilot customer
(OQ-037: one pilot customer first, then the rest), with the four faults below planted.

## Before you start
- Signed in with real sign-in as `kavitha/rates`; note the commit SHA (checked against `2e53508`).
- The pilot customer exists (IMP-01), it has a rate card, and the charge codes the file uses are
  configured for the tenant (`public.charge_tax_attributes`, which is what `addRateLine` checks).

## Steps
| # | Action | Expected result | Requirement | Reproduces | Result |
|---|---|---|---|---|---|
| 1 | Upload the pilot customer's rate file | Preview lists valid rows and each refused row by row number with one reason | 1A-RAT-004, 1A-DAT-008 | AT-COM-018 "imports exactly the one valid row" | ☐ Pass ☐ Fail |
| 2 | Read a row whose `rate_basis` is not one of per_kg, per_shipment, per_house_bill, slab, percentage | Refused: *"bad unit: rate_basis … is not one of per_kg, per_shipment, per_house_bill, slab, percentage"* | 1A-RAT-004 | AT-COM-018 row 2 | ☐ Pass ☐ Fail |
| 3 | Read a slab row with `weight_to_kg` ≤ `weight_from_kg` | Refused: *"inverted slab: weight_to_kg (…) must be greater than weight_from_kg (…)"* | 1A-RAT-001 | AT-COM-018 row 3 | ☐ Pass ☐ Fail |
| 4 | Read a row with a charge code the tenant does not have | Refused: *"unknown charge code: … is not a configured charge code for this account"* | 1A-RAT-004 | AT-COM-018 row 4 | ☐ Pass ☐ Fail |
| 5 | Read a percentage row without `percent_of_code`, and a per_kg row that also carries `percent_bp` | Both refused with a reason beginning *"basis shape:"* | 1A-RAT-004 | AT-COM-018 additional shapes | ☐ Pass ☐ Fail |
| 6 | Confirm | Only valid rows load; nothing is half-loaded | 1A-RAT-004, 1A-DAT-008 | n/a (no harness screen, TRZ-045) | ☐ Pass ☐ Fail |
| 7 | Create a test LR for the pilot customer on a loaded lane | Charge lines are auto-rated from the loaded card with provenance; the freight equals the client's own calculation | 1A-RAT-001, 1A-DAT-003 | n/a (no harness screen, TRZ-045) | ☐ Pass ☐ Fail |
| 8 | Re-upload the same file | Idempotent: no duplicate rate lines | 1A-DAT-008 | n/a (no harness screen, TRZ-045) | ☐ Pass ☐ Fail |

## Negative cases: a seat without the permission is refused
| # | Seat and action | Expected result | Requirement | Reproduces | Result |
|---|---|---|---|---|---|
| N1 | `ravi/pickup` (driver) calls the sell-rate import route | Server refuses (403; today's line route answers *"You need one of rate_cards.create, rate_cards.edit, rate_cards.manage on this account to do that."*); the database refuses independently | 1A-IAM-003 | database half: pgTAP RL-IN-04 in `domestic/migrations/tests/com_write_gates.test.sql`; no harness screen | ☐ Pass ☐ Fail |
| N2 | `coastal/portal` (customer) calls it | Refused; no rate data returned | 1A-IAM-003 | n/a (no harness screen, TRZ-045) | ☐ Pass ☐ Fail |
| N3 | Two rows for the same customer, lane and charge code with overlapping slabs | Refused naming both slabs | 1A-RAT-001 (AC-4) | n/a (no harness screen, TRZ-045) | ☐ Pass ☐ Fail |
| N4 | Two rows for the same customer, lane and charge code with overlapping validity windows | Refused at entry | 1A-RAT-002 (AC-4) | n/a (no harness screen, TRZ-045) | ☐ Pass ☐ Fail |
| N5 | `deepa/board` (management) calls it | Refused (403 as N1): management approves rates and does not set them | 1A-IAM-003 | database half: pgTAP RL-IN-02; no harness screen | ☐ Pass ☐ Fail |

## Checked against TRZ-045
| TRZ-045 acceptance | How this checklist covers it |
|---|---|
| An ops or management seat imports from CSV | Steps 1–6; see open item 1 |
| Row-level errors and a preview | Steps 1–5 |
| Importing twice is idempotent | Step 8 |
| Evidence with a Broekman-shaped file | Data line (pilot customer's file) |

TRZ-035's administration-desk criterion also applies (N1, N5). CR-42: run on the promoted desk.

## Not covered, or open
1. **Contradiction, for management only: who may import rates.** TRZ-045 says "an ops or management
   seat imports". The ops seat already may: `lsp_operations_manager` holds `rate_cards.create` and
   `rate_cards.edit`, and both the service and dom123 admit it (pgTAP RL-IN-06), so an ops import is
   expected to succeed. Management holds only `rate_cards.view` and `rate_cards.approve` by design
   (dom061) and is refused (RL-IN-02). Either management gains a write permission or TRZ-045's wording
   changes; until decided, a management import being refused is the expected result. The import
   route's own permission is recorded when TRZ-045 lands.
2. N3 and N4 are workbook acceptance criteria the validator does **not** check today (it checks one
   row at a time), and no database constraint blocks overlapping slabs or windows at entry either
   (dom015 leaves overlapping brackets to the resolver, which refuses them only when an LR is rated,
   with a 409 `AmbiguousBracketError` or `AmbiguousRateError`). Record a failure there against
   1A-RAT-001 / 1A-RAT-002, not against the validator.
3. Rate approval (maker-checker, 1A-RAT-005) is not built; whether imported rates land as drafts or
   published is undecided. Step 7 assumes they are usable by rating immediately (1A-RAT-004 AC-2).
4. The client's rate matrix has not been received (1A-DAT-003); run with a Broekman-shaped file until it is.

## Recording
Record the commit SHA, the seat, and a screenshot plus the rows behind it for each step. Raise
failures with the "Bug Report" issue form, labelled `defect` and its severity under
`domestic/docs/test-strategy.md` §5 (a wrong rate that reaches an invoice is S1). Triage and priority: see the [README](README.md#how-to-run-them).
