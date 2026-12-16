# Acceptance checklists · operations, admin and import screens

**Task TRZ-254 (prepares TRZ-138) · 30 October 2026 · checked against commit `2e53508` (`domestic/phase-1a`)**

One checklist per screen. Each step names the workbook v0.3 requirement it proves and the harness
evidence it reproduces, gives the expected result, and each file has negative cases in which a seat
without the permission is refused by the **server**, not merely by a hidden button. TRZ-138 runs them
on `develop` as the screens land, with real sign-in, following `domestic/docs/test-strategy.md`
(layer V6, severity S1–S4, defects on the "Bug Report" issue form).

**CR-42 (28 October).** The checklists cover the **promoted desks**, served by the backend API, not
screens ported into `apps/web`. The harness evidence they reproduce is unchanged. TRZ-034's wording
still says "apps/web"; each operations checklist notes that it is read as the promoted desk.

## The checklists

| Id | Screen | Accepts | Requirements |
|---|---|---|---|
| [OPS-01](OPS-01-control-tower.md) | Control tower | TRZ-034 | 1A-OPS-015, 1A-REP-008, 1A-LR-010, 1A-OPS-013, 1A-PLT-005, 1A-MST-004, 1A-IAM-010 |
| [OPS-02](OPS-02-bookings-inbox.md) | Bookings inbox | TRZ-034 | 1A-BKG-009, 1A-BKG-005, 1A-BKG-001, 1A-PLT-019, 1A-IAM-010 |
| [OPS-03](OPS-03-take-a-booking.md) | Take a booking | TRZ-034 | 1A-BKG-001, 1A-BKG-004, 1A-LR-007, 1A-PLT-019, 1A-IAM-010 |
| [OPS-04](OPS-04-draft-lr.md) | Draft LR | TRZ-034 | 1A-BKG-006, 1A-LR-001, 1A-LR-002, 1A-LR-003, 1A-LR-007, 1A-LR-009, 1A-LR-011, 1A-NOT-010, 1A-PLT-019, 1A-IAM-010 |
| [OPS-05](OPS-05-lr-detail.md) | LR detail: transitions and money panel | TRZ-034 | 1A-LR-003, 1A-LR-004, 1A-LR-014, 1A-LR-022, 1A-AUD-001, 1A-RAT-003, 1A-GP-001, 1A-GP-004, 1A-VEN-010, 1A-OPS-007, 1A-MST-004, 1A-PLT-002, 1A-IAM-010 |
| [OPS-06](OPS-06-master-shipment-list.md) | Master shipment list | TRZ-034 | 1A-MST-001, 1A-MST-008, 1A-MST-002, 1A-IAM-010 |
| [OPS-07](OPS-07-master-shipment-detail.md) | Master shipment detail: MAWB and pre-alert | TRZ-034 | 1A-MST-002, 1A-MST-003, 1A-NOT-007, 1A-NOT-008, 1A-MST-008, 1A-AUD-004, 1A-AUD-001, 1A-IAM-010 |
| [ADM-01](ADM-01-roles.md) | Roles | TRZ-035 | 1A-IAM-013, 1A-IAM-010, 1A-IAM-014, 1A-VEN-010 |
| [ADM-02](ADM-02-people-and-invitations.md) | People and invitations | TRZ-035 | 1A-IAM-004, 1A-IAM-010, 1A-IAM-014 |
| [ADM-03](ADM-03-customers.md) | Customers | TRZ-035 | 1A-CUS-001, 1A-CUS-002, 1A-CUS-005, 1A-CUS-006 |
| [ADM-04](ADM-04-reference-data.md) | Reference data | TRZ-035 | 1A-PLT-004, 1A-MST-007, 1A-RAT-010 |
| [ADM-05](ADM-05-notification-settings.md) | Notification settings | TRZ-035 | 1A-NOT-001, 1A-NOT-002, 1A-NOT-003, 1A-CUS-002 |
| [ADM-06](ADM-06-vendors.md) | Vendors | TRZ-035 | 1A-VEN-001, 1A-VEN-002, 1A-VEN-010 |
| [ADM-07](ADM-07-fleet.md) | Fleet (drivers and vehicles) | TRZ-035 | 1A-OPS-001, 1A-IAM-002 |
| [ADM-08](ADM-08-tenant-settings.md) | Tenant settings and supplier identity | TRZ-035 | 1A-PLT-005, 1A-PLT-006, 1A-DOC-002 |
| [IMP-01](IMP-01-import-customers.md) | Import customers and contacts | TRZ-045 | 1A-DAT-001, 1A-DAT-008, 1A-CUS-001, 1A-CUS-002, 1A-CUS-006 |
| [IMP-02](IMP-02-import-vendors.md) | Import vendors and partners | TRZ-045 | 1A-DAT-002, 1A-DAT-008, 1A-VEN-001, 1A-VEN-010, 1A-CUS-008 |
| [IMP-03](IMP-03-import-sell-rates.md) | Import sell rates | TRZ-045 | 1A-DAT-003, 1A-DAT-008, 1A-RAT-001, 1A-RAT-002, 1A-RAT-004 |
| [IMP-04](IMP-04-import-buy-rates.md) | Import buy rates (1A-DAT-002 covers vendors and their tariffs) | TRZ-045 | 1A-DAT-002, 1A-DAT-008, 1A-VEN-002, 1A-VEN-010, 1A-RAT-004 |

Every file also carries 1A-IAM-003 (permission checked on every write) for its negative cases.

## How to run them

- **Order.** The checklists share one seed. Run OPS-03, OPS-02, OPS-04, OPS-06 (every step except 5),
  OPS-07 (with OPS-06 step 5 checked between OPS-07 steps 2 and 3, and again after step 3), OPS-01,
  OPS-05; then ADM-01 to ADM-08; then IMP-01 to IMP-04. Because the checklists share one seed, counts
  that an earlier checklist changes are compared with SQL at run time, not with the evidence figure.
- **Figures.** LR numbers, pre-alert numbers and time-based figures are allocated at run time; compare
  the screen with the database at run time and use the evidence figures as the pattern, not as fixed
  values.
- **Refusals.** `POST /ops/commands` refuses with HTTP 200 and `{"result":"REJECTED","reason":…}`; the
  administration, `/com/` and `/svc/` routes use real status codes (403, 409). A disabled button is a
  courtesy; the test is the server's answer. A seat whose role no longer matches its persona gets
  HTTP 500 from `POST /ops/commands` instead (OPS-01); record it as found.
- **Seats.** The evidence uses demo seats (`priya/ops`, `deepa/board`, `kavitha/rates`, `ravi/pickup`
  and others). On `develop` use the equivalent real-sign-in seat. The mapping to the client's decided
  role catalogue is **not yet signed** (GAP-S01), so record which real seat stood in for which demo seat.
- **Recording.** Commit SHA, seat, a screenshot and the rows behind each step; results in the run
  record `domestic/docs/test-runs/<date>-develop.md`; failures on the "Bug Report" issue form, labelled `defect` and its severity. Whoever triages adds the
  priority label (by default S1 is P0, S2 is P1, S3 is P2, S4 is P3; `test-strategy.md` §5 and §6).

## Known failures and gaps at commit `2e53508`

The steps are written as the requirement says, so these will not pass until the code changes. One
rule for recording them, used in every checklist and in the SIT plan:

- **Defect:** the screen or server does something the requirement forbids. Raise it on the "Bug Report"
  form with a severity.
- **Gap:** the requirement is not built yet. Record the step's result as **Gap** in the run record,
  linked to the requirement and its build task. It is not a defect against the screen, but a gap in a
  task's own acceptance (for example vehicle edit for TRZ-035) means that task's acceptance is not met.

| Checklist | What happens | Record as | Requirement |
|---|---|---|---|
| OPS-04 step 3, N5 | "To pay" is offered and accepted; Phase 1 excludes it | Defect | 1A-LR-011 |
| OPS-03 N4 | A booking for an inactive customer is accepted by the server (only the pick-list hides it) | Defect | 1A-BKG-004 |
| OPS-02 step 1 | The inbox says "Oldest first" but the server lists newest first (`ops.ts`, `order by b.requested_at desc`) | Defect | 1A-BKG-009 |
| OPS-01 | Late and stuck jobs are not detected; the board has three rules only | Gap | 1A-OPS-015 |
| OPS-02 | No queue filters and no booking detail screen | Gap | 1A-BKG-009 |
| OPS-05 | No LR list or search screen | Gap | 1A-LR-022 |
| OPS-06 | No search by MAWB | Gap | 1A-MST-008 |
| OPS-07 | No one-click confirmation before the pre-alert is sent | Gap | 1A-NOT-008 |
| ADM-07 step 10 | Vehicle edit: the route exists, the screen has no control | Gap; TRZ-035 acceptance not met until built | TRZ-035 |
| ADM-08 | Settings changes keep no old value (migration dom075 keeps no history) | Gap | 1A-PLT-005 |
| ADM-06, IMP-02 | Four vendor categories in the enum, six in the workbook | Gap at `2e53508`; settled since by migration dom187 (TRZ-072), which adds `destination_agent` and `terminal_handling`, so ADM-06 and IMP-02 now expect six | 1A-VEN-001 |
| ADM-06 | The vendor's own validity window (dom079 `valid_from`/`valid_to`) is neither shown nor settable | Gap | 1A-VEN-001 |
| IMP-02 step 6 | Costing does not check the vendor's `valid_to`, so an expired vendor can still be costed | Defect if it fails as expected | 1A-VEN-001 |
| IMP-02 | The vendor write path takes no phone or validity dates and has no PAN, TDS, reverse-charge or bank fields | Gap | 1A-DAT-002, 1A-VEN-001 |
| IMP-03 N3, N4 | Overlapping weight slabs or validity windows are accepted at entry; the resolver refuses them only when an LR is rated (409) | Defect | 1A-RAT-001, 1A-RAT-002 |
| IMP-01 to IMP-04 | No import route, Import tab or template exists yet; every step is written ahead of TRZ-045 | Gap until TRZ-045 lands | 1A-DAT-008 |
| ADM-02 | No deactivation of a person, no email invitation (GAP-P14), no maker-checker | Gap | 1A-IAM-004, 1A-IAM-014 |

Known security findings, still open on `2e53508`, recorded in the checklists and **not** to be passed:
`public.locations` writable by any signed-in user (LOC-01); a driver can read customer names through
`customer_relationships` (RD-04); the platform `customer` role holds `vendors.view` (VEN-09).

## Decisions needed before TRZ-138 can pass these

1. **Which seats TRZ-035 and TRZ-045 mean by "management and ops".** Under migration dom061 the
   operations seat cannot reach People or Settings and cannot write customers, vendors, fleet or
   reference data, but it **does** hold `rate_cards.create` and `rate_cards.edit`, so it may write sell
   rates (pgTAP RL-IN-06). Management cannot write vendors or rates (among the LSP roles only
   `lsp_account_manager` and `lsp_owner` hold `vendors.manage`, and management deliberately holds no rate-card *write*
   permission; it holds only `rate_cards.view` and `rate_cards.approve`; pgTAP RL-IN-02). The checklists expect the refusals that the code makes today.
2. **The role catalogue.** The build has its own roles, the client decided nine, and CR-42 says "seven
   generic roles". `lsp_operations_manager` also out-ranks `lsp_management`. Needs the signed matrix
   (GAP-S01).
3. **CR-42 content not in any evidence:** workspaces, tool entitlements, the seven generic roles,
   branches and portal grants. Listed as open in ADM-01, ADM-02 and ADM-03.
4. **Seats missing from the seed:** no `lsp_viewer` seat (OPS-05 N2) and no supervisor seat.
5. **Import permissions** are not named until TRZ-045 lands. Today the write paths are gated on
   `rate_cards.create`, `rate_cards.edit` or `rate_cards.manage` for sell rates, and on
   `vendors.manage` or `partners.manage` for vendors and buy rates; the import should use the same.
6. **"To pay" on the customer portal.** `routes/portal.ts` also lists "To pay" as a payment mode.
   Outside these checklists; check it under the portal's own acceptance (1A-LR-011).
