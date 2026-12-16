# Acceptance tests · the Phase 1 scope added on 20 October

**Task TRZ-257 · 2 November 2026 · checked against commit `2e53508` (`domestic/phase-1a`)**

On 20 October the client's answers added seven flows to Phase 1. The UAT script
(`docs/17-uat-script.md`) and the desk checklists (TRZ-138, TRZ-139,
`domestic/docs/acceptance/ops-admin-import/`) were written before that and do not cover them. This
folder holds one acceptance test set per flow. Each test set has the happy path, at least one negative
case, the client answer it proves, and the task whose merge each test accepts.

The tests are written from the requirements (workbook v0.3) and the client's answers, not from
screens: at `2e53508` most of these flows are not built yet. Each file says what exists today.

## The seven flows

| File | Flow | Client answers it proves | Requirements (workbook v0.3) | Accepts |
|---|---|---|---|---|
| [01](01-whatsapp-five-steps.md) | The five WhatsApp steps, automated both ways | OQ-003, OQ-030 | 1A-NOT-005, 1A-BKG-003, 1A-OPS-003 | TRZ-205, TRZ-206, TRZ-207, TRZ-208, TRZ-210, TRZ-211, TRZ-266, TRZ-267, TRZ-190 |
| [02](02-live-irn.md) | Live e-invoicing: IRN and signed QR | OQ-006 | 1A-FIN-007 | TRZ-217, TRZ-182, TRZ-181, TRZ-224, TRZ-036, TRZ-037 |
| [03](03-cargowise-one.md) | The CargoWise One push, or the batch file | OQ-004, OQ-060 | 1A-FIN-023 | TRZ-212, TRZ-213, TRZ-183, TRZ-349, TRZ-219 |
| [04](04-branches-and-gstins.md) | Branches and several issuing GSTINs | OQ-134, OQ-159 (OQ-051 supporting) | 1A-PLT-025, 1A-PLT-026 | TRZ-222, TRZ-223, TRZ-224, TRZ-070, TRZ-217 |
| [05](05-job-link.md) | The vendor-driver job link | OQ-078, OQ-003 | 1A-MOB-025 | TRZ-229, TRZ-053, TRZ-188, TRZ-246, TRZ-211 |
| [06](06-ops-inbound-queue.md) | The ops inbound queue | OQ-030, OQ-003 | 1A-BKG-003, 1A-OPS-003 | TRZ-209, TRZ-207, TRZ-208, TRZ-210, TRZ-205, TRZ-211 |
| [07](07-minimum-portal.md) | The minimum read-only customer portal | OQ-002, OQ-071 | 1A-PRT-001 | TRZ-039, TRZ-235, TRZ-227 |

The client answers are recorded in the workbook v0.3 (20 October 2026). Each file quotes the decision
it tests, as the workbook's requirement and acceptance-criterion rows (`AC-1A-…`) record it.

## How to run them

- **Where.** UAT on `qa`, run by Broekman's named testers with their own sign-in (TRZ-118), after the
  UAT entry gate in `domestic/docs/test-strategy.md` section 4. The same tests can be run first in SIT
  on `develop` (TRZ-115, `domestic/docs/sit/sit-1-plan.md`), where a stub may stand in for an external
  service.
- **Live services.** For UAT, flow 01 needs WhatsApp (TRZ-206) live, 02 the GSP (TRZ-217) and 03
  CargoWise One (TRZ-212). Flows 05 and 06 need WhatsApp (TRZ-206) too, and 04 needs the GSP (TRZ-217)
  for every test that issues an invoice (H7 to H15), because an invoice is not final until its IRN
  is obtained (1A-FIN-040). A result on a stub is recorded as **passed on stub** and does not count
  for UAT acceptance.
- **Test messages.** Every WhatsApp message and email goes to a test recipient, labelled as a test
  (1A-NOT-018). No test reaches a real customer or vendor.
- **Seats.** The client's decided role catalogue (1A-IAM-003): Ops user, Ops supervisor, Airport team,
  Finance user, Finance manager, Product Manager, Business Head, Admin, Auditor; Customer user and
  Customer billing user; the vendor driver through a job link only.
- **Data.** Broekman's own masters, active rates and live POs from the UAT data pack (1A-DAT-010). Each
  test names the kind of record it needs; the tester records the actual one used.
- **Order.** 04 first (branches and GSTINs shape every later record), then 01, 06 and 05 (the operating
  day), then 02 and 03 (money), then 07 (the customer's view of the finished shipment).

## Each test

| Column | What it holds |
|---|---|
| # | `H` = happy path, `N` = negative case |
| Action | What the tester does |
| Expected result | What must be seen, on screen and in the record behind it |
| Requirement | The workbook requirement and, where one exists, its acceptance criterion (`AC-1A-…`) |
| Client answer | The OQ the test proves |
| Accepts | The task whose merge the test accepts |
| Result | Pass, Fail or Not run, as in `docs/17-uat-script.md` §1 |

## Recording

Record the commit SHA, the seat, a screenshot and the record behind each step in the run record
`domestic/docs/test-runs/<date>-qa.md`. A test that cannot run is recorded **Not run** with the reason;
this is the strategy's "blocked with the reason" (`domestic/docs/test-strategy.md`, UAT exit). Raise every failure on the "Bug Report" issue form, labelled
`defect` and its severity under `domestic/docs/test-strategy.md` §5. Anything touching money, tax,
another tenant or another branch's data is never below S2. Whoever triages adds the priority label
(by default S1 is P0, S2 is P1, S3 is P2, S4 is P3).
