# IMP-02 · Import vendors and partners · acceptance checklist

**Task:** prepared under TRZ-254 · checked against commit `2e53508` · executed under TRZ-138 on `develop` · accepts TRZ-045
**Desk:** promoted administration desk → Import → Vendors. **No harness equivalent exists**: TRZ-045
builds it. Rules come from the vendor master on the Vendors tab.
**Server:** the TRZ-045 import route. **Not built at `2e53508`**: no import route in
`domestic/packages/demo-api/routes/`, no Import tab in the administration harness, no vendor template
in `domestic/fixtures/`. Record its path when it lands. It should write through the vendor write path
(`POST /com/vendors` in `domestic/packages/demo-api/routes/com.ts`, `rateCardService.createVendor`),
gated on `vendors.manage` or `partners.manage` in the service and by `partner_vendors_admin_insert`
(migration dom064) in the database. The Vendors tab itself reads `GET /plt/vendors` (`routes/plt.ts`).
**Requirements (workbook v0.3):** 1A-DAT-002, 1A-DAT-008, 1A-VEN-001, 1A-VEN-010, 1A-CUS-008, 1A-IAM-003
**Harness evidence reproduced:** none for the import itself. Rules reproduce
`domestic/docs/evidence/2026-08-23-admin/04-vendor-validity-windows.png` and
`05-driver-two-permissions.png`.
**Seats:** `kavitha/rates` (account manager, holds `vendors.manage` and `partners.manage`): may import · `deepa/board`
(management) and `priya/ops` (operations) hold only `vendors.view` today (migration dom061): see open
item 1 · `ravi/pickup` (driver): must be refused.
**Data:** a Broekman-shaped vendor CSV from the TRZ-045 template: 12 rows covering the six decided
categories (airline; pickup transporter; delivery transporter; interbranch; destination agent or
partner; airport terminal or CFS handling), with 2 faulty rows (an unknown category; a validity window
whose end is before its start) and 1 vendor with no registered phone number.

## Before you start
- Signed in with real sign-in as `kavitha/rates`; note the commit SHA (checked against `2e53508`) and
  the vendor count (`select count(*) from public.partner_vendors where account_id = '<tenant>'`).

## Steps
| # | Action | Expected result | Requirement | Reproduces | Result |
|---|---|---|---|---|---|
| 1 | Download the template | Columns: name, category, contact numbers, GSTIN, PAN, TDS section (reference), reverse-charge yes or no, bank details (reference), validity from and to | 1A-VEN-001, 1A-DAT-002 | n/a (no harness screen, TRZ-045) | ☐ Pass ☐ Fail |
| 2 | Upload the 12-row file | Preview: 10 valid, 2 refused with row number and reason; the vendor without a phone is loaded but **flagged** | 1A-DAT-008, 1A-DAT-002 | n/a (no harness screen, TRZ-045) | ☐ Pass ☐ Fail |
| 3 | Read the unknown-category row | Refused: the category is not one of the six fixed values | 1A-VEN-001 | rule only: the `vendor_category` enum refuses it (pgTAP REJ-01, REJ-02 in `domestic/migrations/tests/ven_vendor_categories.test.sql`); no harness screen | ☐ Pass ☐ Fail |
| 4 | Read the inverted-validity row | Refused: the window ends before it starts | 1A-VEN-001 | rule only: constraint `partner_vendors_validity_window` (migration dom079), pgTAP REJ-05 in `ven_vendor_categories.test.sql`. (`2026-08-23-admin/04` shows the windows of buy **rates**, not of the vendor) | ☐ Pass ☐ Fail |
| 5 | Confirm | 10 vendors created; each appears on the Vendors tab with its category and validity window | 1A-DAT-002 | `2026-08-23-admin/04-vendor-validity-windows.png` (layout) | ☐ Pass ☐ Fail |
| 6 | Pick an imported pickup transporter on a job | It is selectable; a vendor whose validity has ended is not offered (see open item 5) | 1A-VEN-001 | n/a (no harness screen, TRZ-045) | ☐ Pass ☐ Fail |
| 7 | Import a destination partner row (own branch or third-party agent) | Held as a partner with type, station and contacts, usable as a pre-alert recipient | 1A-CUS-008 | n/a (no harness screen, TRZ-045) | ☐ Pass ☐ Fail |
| 8 | Read the import record | Source file, counts, refusals, who and when | 1A-DAT-008 | n/a (no harness screen, TRZ-045) | ☐ Pass ☐ Fail |
| 9 | Re-upload the same file and confirm | Idempotent: no duplicate vendors; count unchanged | 1A-DAT-008 | n/a (no harness screen, TRZ-045) | ☐ Pass ☐ Fail |

## Negative cases: a seat without the permission is refused
| # | Seat and action | Expected result | Requirement | Reproduces | Result |
|---|---|---|---|---|---|
| N1 | `ravi/pickup` (driver) calls the vendor import route | Server refuses (403 naming the permission; today's vendor create route answers *"You need one of vendors.manage, partners.manage on this account to do that."*); the database refuses independently (`partner_vendors_admin_insert`, dom064) | 1A-IAM-003 | `2026-08-23-admin/05-driver-two-permissions.png` (the driver's 403 on reading `/plt/vendors`; no evidence of a write refusal) | ☐ Pass ☐ Fail |
| N2 | A customer seat (`coastal/portal`) calls the route | Refused; no vendor data in any response. The platform `customer` role holds `vendors.view` (VEN-09); dom084 keeps it out of the cost gates and it holds no vendor write permission | 1A-VEN-010 | n/a (no harness screen, TRZ-045) | ☐ Pass ☐ Fail |
| N3 | A file whose bank-detail column carries a full account number | Stored as reference only and never returned to a field or customer seat | 1A-VEN-010 | n/a (no harness screen, TRZ-045) | ☐ Pass ☐ Fail |

## Checked against TRZ-045
| TRZ-045 acceptance | How this checklist covers it |
|---|---|
| An ops or management seat imports from CSV | Steps 1–5; see open item 1 |
| Row-level errors and a preview | Steps 2–4 |
| Importing twice is idempotent | Step 9 |
| Evidence with a Broekman-shaped file | Data line |

TRZ-035's administration-desk criterion (permission matrix, backend API) also applies: steps 1–5 and
N1. CR-42: run on the promoted desk.

## Not covered, or open
1. **Contradiction: who may import vendors.** TRZ-045 says "an ops or management seat imports", but
   under migration dom061 only `lsp_account_manager` and `lsp_owner` hold `vendors.manage`;
   management and operations hold `vendors.view`. Either those seats gain the permission or TRZ-045's
   wording changes. Until decided, a management or operations import being refused is the expected
   result, not a defect.
2. **Vendor categories: settled.** The workbook (1A-VEN-001, OQ-043) decides six, and since migration
   dom187 (TRZ-072) the `vendor_category` enum carries them (pgTAP ENUM-02 asserts exactly six; the
   two added are `destination_agent` and `terminal_handling`), as do `VENDOR_CATEGORIES` and the
   Vendors tab. `public.partner_vendors` has no PAN, TDS
   section, reverse-charge flag or bank-detail column, so steps 1 and N3 are a Gap until they are
   added; it does have `contact_phone`, `valid_from` and `valid_to`, but `POST /com/vendors` accepts
   none of the three today (only code, name, category, carrier, email and GSTIN).
3. Partners (step 7) are a 20 October addition to TRZ-045 (OQ-095, OQ-101); the partner entity is not
   built (1A-CUS-008).
4. No active tariff is loaded here; vendor buy rates are IMP-04.
5. Step 6 is likely to fail at `2e53508`: costing an LR (`loadVendorCandidates` in
   `domestic/packages/domain/src/rateCardService.ts`) checks the vendor's `is_active` and the rate's
   own effective window, not `partner_vendors.valid_to`. A vendor past its validity with a rate still
   in force can be costed. Raise it under the README's Defect/Gap rule against 1A-VEN-001.

## Recording
Record the commit SHA, the seat, and a screenshot plus the rows behind it for each step. Raise
failures with the "Bug Report" issue form, labelled `defect` and its severity under
`domestic/docs/test-strategy.md` §5 (any buy-side data reaching a customer or field seat is never below S2). Triage and priority: see the [README](README.md#how-to-run-them).
