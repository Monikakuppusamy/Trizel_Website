# TRZ-265 · acceptance evidence for three merged surfaces

**3 Nov 2026 · task TRZ-265 (issue #297) · tested at `2e53508` (`domestic/phase-1a` tip) · by Monika.**

Three surfaces were merged without acceptance evidence: TRZ-028, the customer screen (PR #86);
TRZ-019, insurance on the LR (PR #10); and TRZ-020, gross profit by master (PR #15). Each was
exercised in a browser at the tip against a real database with RLS in force. No mock, no fixture
layer.

## Results

| Surface | PR | Ran on | Result |
|---|---|---|---|
| TRZ-019 · LR insurance captured, stored and printed in section 8 | #10 | clean room | **PASS** |
| TRZ-020 · gross profit rolled up by master | #15 | clean room | **PASS** for the numbers; S2 visibility defect (D12) and S3 labelling defect (D8) |
| TRZ-028 · customer list and create (invite, accept, listed as active) | #86 | local Supabase, built from empty (see below) | **PASS** |
| TRZ-028 · customer edit | #86 | local Supabase, built from empty | **FAIL** · the details page never loads, so the edit dialog cannot be reached (D1, S2) |

The Done-when names the clean room for all three. The customer screen could not run there: the clean
room is plain Postgres, with no auth service or API. It ran instead on local Supabase built from
empty at the same commit.

- **Screenshots:** full-page, 1440 px wide (shot 07 wider, to fit its table), taken by Playwright
  driving Microsoft Edge.
- **Rows behind them:** the database rows behind every screenshot, the two log lines quoted below,
  and the report's on-screen totals are in `rows-behind-the-screenshots.txt` (sections A, B and C).
- **Defects:** found here and graded S1 to S4 per the TRZ-110 test strategy. Each is raised as a
  GitHub issue labelled `defect` with a severity and a priority label; the issue is linked from the
  Defects table.

---

## How it was run

**TRZ-019 and TRZ-020 · on the clean room.**

- **Database:** `trizel_demo_265`, a copy (`createdb -T`) of `trizel_cleanroom_20261102113331`. That
  clean room was built from empty at `2e53508` by `domestic/scripts/cleanroom-verify.sh`: 603
  migrations, then `scripts/seed-demo.sql` and the lane seeds it includes.
- **API and screens:** demo API `packages/demo-api/server.ts` on 8790. `packages/ui-harness`
  `ops.html` is on 5273 and `rpt.html` on 5275, both proxied to 8790.
- **Seats** (demo seed): `priya` / `ops`, persona `operations`, for the ops desk. The reports page
  was read through its own demo sign-in, `ops` / `control`, shown as "Ops Desk · operations".
- **Lorry receipts:** rendered and stored by `POST /doc/lr/:id` as `priya`, then fetched from
  `GET /doc/documents/:id/file`. The ops desk has no button for this route.

**TRZ-028 · on local Supabase, built from empty.**

- **Supabase:** started by `pnpm supabase:web:start` at `2e53508`. All migrations were applied and
  `supabase/seed.sql` was loaded.
- **Seeds left out:** `supabase/seeds/*.sql` could not load (D5). They include five seeded customer
  relationships, so the customer list started empty and every customer row in it comes from this
  run. Those seeds link customers to organisation accounts, unlike the invite flow (D4).
- **App:** `apps/web` with Next.js 16.1.5 (dev server), Node 26.13.0, pnpm 10.19.0.
- **Seats** (`supabase/seed.sql`, password `testingpassword`): `lsp@trizel.ai`, owner of the LSP team
  ACME Logistics (`acme-logistics`), and `shipper@trizel.ai`, owner of the teams Global Trade Co and
  Pacific Imports. One new user was made by accepting an invitation:
  `customer.trz265@example.com`.
- **Mail:** sent through nodemailer to the local mail catcher (port 64325). The invitation links were
  read there; nothing left the machine.

**Playwright traces** of the capture runs are kept outside the repository and will be attached to the
PR comments. The ops-desk trace is of a re-run that fills the form without submitting it. The run
that created `BLIS/MAA/26/001037` is shown by shots 02 and 03 and by row A1, but its trace was
overwritten.

---

## TRZ-019 · insurance on the LR · PASS

| Shot | Shows |
|---|---|
| `01-ops-control-tower.png` | Signed in as Priya N (Operations); the control tower reads the tip database. |
| `02-new-lr-form-with-insurance.png` | New LR with "This shipment carries insurance cover" ticked: Insurer *New India Assurance*, policy *NIA/MC/2026/TRZ265-B*, insured value *375000*. The form has no field for who arranges the insurance (D11). |
| `03-lr-detail-after-create.png` | "BLIS/MAA/26/001037 created as a draft". The LR detail screen has no insurance section (D6). It shows cost and gross profit to the operations seat (D12). |
| `04-lorry-receipt-insured.png` with `04-lorry-receipt-BLIS-MAA-26-001037.html` | The lorry receipt for **BLIS/MAA/26/001037**. Section "Insurance and special instructions" prints Insurance *Insured*, Insurer *New India Assurance*, Policy / cover note number *NIA/MC/2026/TRZ265-B*, Insured value *Rs. 3,75,000.00*. |
| `05-lorry-receipt-not-insured.png` with `05-lorry-receipt-BLIS-MAA-26-000940.html` | The lorry receipt for **BLIS/MAA/26/000940**, which carries no cover: *"Not insured · no insurance cover recorded on this LR (docs/01 §6.2 section 8)"* (D7). |

**Rows.** `house_records` for 001037: `insured = true`, `insurer_name = New India Assurance`,
`insurance_policy_number = NIA/MC/2026/TRZ265-B`, `insured_value_paise = 37500000`. For 000940:
`insured = false`. The stored documents are `lr_documents` `85c87b63-…` (001037) and `bd7fe93f-…`
(000940), with `render_version = trizel.document.render/1`. See rows A1 and A2.

An earlier walk-through in the same database created `BLIS/MAA/26/001036` (insured, Rs. 2,50,000)
with the same result. It stays in the database and appears in row A1.

## TRZ-020 · gross profit by master · PASS for the numbers (D8, D12)

| Shot | Shows |
|---|---|
| `06-gp-rollup-by-master.png` | Gross Profit Report as the Ops Desk seat, roll-up `master`: **11 rows, 68 shipments**. Revenue ₹5,45,559.10, disbursement ₹6,330.00, cost ₹2,02,574.20, gross profit **₹3,42,984.90**, every column visible. |
| `07-gp-per-lr-with-total.png` | The same report, roll-up `Per LR`: all 68 LRs and every column. The capture widens the window to the table's width (4023 px) and lifts the table's own scroll box. Its totals row equals the roll-up's: 68 LRs, revenue ₹5,45,559.10, disbursement ₹6,330.00, cost ₹2,02,574.20, gross profit ₹3,42,984.90, 8,352.2 kg (C3). |

- **Reconciles with the database.** Grouping `rpt_gross_profit_report` by `master_shipment_id` gives
  the same 11 groups and the same sums (row A3). The groups add up to the per-LR total (row A4),
  and the screen's two totals rows agree (C3).
- **No-flight LRs are kept.** LRs not on a master form their own group (30 LRs, including the new
  `001037`) and are not dropped.
- **Tenant isolation holds.** The view holds one more row, `OTH/BOM/26/000001` of the other demo
  tenant (`other-lsp-demo`, row A5). RLS correctly keeps it from this seat.

## TRZ-028 · the customer screen · list and create PASS, edit FAIL (D1)

| Shot | Shows |
|---|---|
| `08-customers-list-before.png` | Home › Acme Logistics › Customers (sidebar: My Customers), with the customer from the first walk-through (`ACM-C0001`) and one pending invitation. |
| `09-invite-customer-filled.png` | Invite Customer: *customer2.trz265@example.com*, *TRZ-265 Second Test Shipper Pvt Ltd*. A customer is created by invitation. |
| `10-invitation-sent.png` | The dialog while sending ("Sending Invitation…"). |
| `11-pending-invitations.png` | The toast "Customer invitation sent successfully" and Pending Invitations 2: both test invitations, each "30 days" (D3). |
| `12-join-new-user.png` | The invitation link to customer.trz265, opened while signed out: "Join ACME Logistics · Continue as customer.trz265@example.com", reached with no password (D13). |
| `13-after-accept-new-user.png` | After accepting: "Welcome to ACME Logistics's Customer Portal". A customer who owns only a personal account gets in. |
| `14-d2-customer-dashboard-error.png` | The same page for `shipper@trizel.ai`, a customer who also owns two teams: "Error: Customer account not found" (D2). |
| `15-customers-list-after-accept.png` | Back as the LSP: Total 2 · Active 2 · Pending 1, rows **ACM-C0001** and **ACM-C0002**, both Active. The name column shows the person's account name, not the company (D4). |
| `15b-actions-menu-on-acm-c0001.png` | The Actions menu open on the **ACM-C0001** row: View Details, Manage Rate Cards. |
| `16-d1-view-details-redirects-home.png` | View Details from that menu lands on `/home`. |
| `17-d1-nextjs-error.png` | The Next.js error behind it: the workspace loader finds no account and redirects, called from `CustomerDetailsPage`. |
| `18-d3-list-still-pending.png` | D3: with the link's expiry moved to the day before (local test database, B5), Pending Invitations still lists customer2.trz265@example.com, "Expires In: 30 days". |
| `19-d3-link-after-expiry.png` | D3: the same link opened while signed out. The server answers 404 (generic "Page not found"); the browser ended on the home page, with nothing saying the invitation expired. |

**Which invitation is which.**
- **Shots 09–11** create a second invitation, to customer2.trz265. It is left pending and used for D3
  (shots 18–19).
- **Shots 12–13** accept the invitation to customer.trz265, made in the first walk-through at
  13:36 IST (B3). It becomes ACM-C0002 (B1).
- **ACM-C0001** is shipper@trizel.ai, also accepted in the first walk-through.

**Rows** (B1, B2): `customer_relationships` `99a32106-…` ACM-C0001 *Global Trade Co* and
`afd12535-…` ACM-C0002 *TRZ-265 Test Shipper Pvt Ltd*, both `active`. Each is linked to the invited
person's personal account. Two `customer` memberships on `acme-logistics`.

**Edit.** The edit dialog (`customers/[id]/_components/edit-customer-profile-dialog.tsx`, calling
`updateCustomerProfileAction`) exists only on the details page, which never loads (log C1). A
customer cannot be edited in the browser at the tip.

---

## Checked against the requirements

The results above answer TRZ-265's Done-when. The requirement rows behind these surfaces were also
read in full in the v0.3 requirements workbook (Master Requirements sheet):
- the surfaces' own rows: 1A-LR-014, 1A-LR-003, 1A-GP-002, 1A-GP-004 and 1A-CUS-001;
- two portal rows the customer flow touches: 1A-PRT-001 and 1A-PRT-003.

They confirm D1, D4, D6 and D8, add D11 and D12, grade D2 S3, and name the points this task did not
test.

| Requirement | What it says | Against this evidence |
|---|---|---|
| **1A-LR-014** Insurance and special flags (P2; register task TRZ-019) | "Insurance is captured as the declared value, insured yes or no, the insurer and policy reference, and who arranges it (the customer or the client)." Special-handling flags: dangerous goods, perishable or temperature-controlled, fragile, high value, over-dimensional. AC-1: "Insurance details save and print on the LR." AC-2: "Each standard flag can be set on an LR and is visible to the airport team." | **AC-1 passes** (02, 04, 05, A1, A2). "Who arranges it" is not captured: migration dom109 adds only `insured`, `insurer_name`, `insurance_policy_number` and `insured_value_paise`, and neither the form nor the receipt has the field (**D11**). The special flags (AC-2) were **not tested**. |
| **1A-LR-003** LR carries all nine sections (P0) | The sections include "insurance and special flags". AC-1: "All nine sections are present on the LR screen and in the stored record." | The stored record and the printed receipt carry insurance. The LR detail screen does not (**D6**). |
| **1A-GP-002** Gross profit roll-ups by master, customer, mode, route, vendor and period (P0; register tasks TRZ-013, TRZ-020) | "Roll-ups by flight (master), customer, mode, route, vendor and day, week or month." Purpose: "Management reads margin by flight and by customer, not only by LR." Rule and AC-1: a master's roll-up equals the sum of its LRs. AC-2: a monthly roll-up equals the sum of its days. Permissions: "Finance, management and commercial roles only, scoped by desk where configured." | **AC-1 passes** (06, A3, A4, C3). Flights without a MAWB cannot be told apart (**D8**). AC-2 was **not tested** (TRZ-020 is the master roll-up only). The master roll-up is offered only to the operations persona, not to management or finance (**D12**). |
| **1A-GP-004** Gross profit visibility by desk and role (P1; register task TRZ-013) | Permissions: "Finance, management and commercial roles only, scoped by desk where configured." AC-1: "A user without margin permission receives no GP figure from any route." | The report (seat `ops`, Ops Desk) and the LR detail (seat `priya`, operations) both show gross profit to operations (**D12**). |
| **1A-CUS-001** Customer master with statutory detail (P0; register tasks TRZ-031, TRZ-028) | Legal name, GSTIN (format-checked), PAN, state of supply, addresses, contacts and status; several GSTINs per customer. Rule: "A customer must be an organisation account." UI: "Customer list and editor with validation." Audit: who, when, previous value. AC-1: a malformed GSTIN is refused. AC-2: a new customer is selectable on a booking immediately. AC-3: a customer user cannot read another customer's record. | List and create work. The editor cannot be reached (**D1**). Customers are linked to a person, not an organisation (**D4**). The `apps/web` invite form asks only for an email and a company name, with no GSTIN, PAN, state or address. The workbook's gap note says "The product web app has one ported slice of the customer master". AC-1 to AC-3 and the audit trail were **not tested** (outside TRZ-265's Done-when). |
| **1A-PRT-003** Customer dashboard (later release) (P3; scope **Parked**) | A landing view of active shipments, open requests, pending documents and outstanding amounts. Rule and AC-2: "A partial data failure does not blank the whole dashboard." | **D2** blanks this dashboard for one class of customer, which breaks its rule. It is graded S3 on the workaround (the sidebar pages), not on the row being parked. |
| **1A-PRT-001** The customer portal in Phase 1 (minimum, read only) (P0; confidence Assumed; no register task) | Phase 1: customer sign-in to their own organisation, tracking by the customer's own references, read-only download of the LR, MAWB record, tax invoice and POD. Booking requests, the finance view and customer user administration follow later. "The client's operations team creates and manages customer users in Phase 1." | Not in TRZ-265's scope. The customer landing page (13) offers "Request Quote" and "Create Shipper Account", and customers join by accepting an invitation themselves rather than being set up by operations. Raised as a scope question for Sai. |

**Questions for Sai** from this check:
1. **D12:** may an operations seat see gross profit, and does management need the master roll-up?
   TRZ-110 puts margin visibility at S2 or above until this is decided.
2. Does the `apps/web` invite-and-accept flow fit 1A-PRT-001 ("the client's operations team creates
   and manages customer users")?
3. Should these be tested as a follow-up to TRZ-265: 1A-CUS-001 AC-1 to AC-3, 1A-GP-002 AC-2 and
   1A-LR-014 AC-2?
4. **D4 at S2:** confirm. Customers linked to a person rather than an organisation break 1A-CUS-001's
   rule, and invoices and tax are driven from the customer record.

---

## Defects

Severity per the TRZ-110 test strategy (S1 blocker to S4 minor). Two of its rules apply here:
- "Raise, never lower, on doubt."
- "A defect touching tenant isolation, cost or margin visibility, tax, document numbering or PO
  drawdown is never below S2."

**Status** says how far each defect is established:
- **Confirmed:** reproduced, with the cause found in the code, or contradicting a written
  requirement.
- **Needs decision:** real behaviour that may be intended; product, Sai or security review decides.
  The QA lead confirms disputed severities.

The requirement each defect is measured against is in the v0.3 requirements workbook (Master
Requirements sheet) unless named otherwise.

| # | Sev | Status | Surface | Defect | Requirement | Where | Evidence |
|---|---|---|---|---|---|---|---|
| [D1](https://github.com/svaanglobaltech/trizel-ai/issues/424) | **S2** | Confirmed | TRZ-028 | The customer details page never loads, so a customer cannot be viewed or edited. In Next.js 16 `params` is a Promise; the page reads `params.account` without `await`, the slug is undefined, and the workspace loader redirects to `/home`. | 1A-CUS-001, UI/UX: "Customer list and editor with validation"; TRZ-265 Done-when: "list, create and edit" | `apps/web/app/home/[account]/customers/[id]/page.tsx:9-17` | 15b, 16, 17, C1 |
| [D4](https://github.com/svaanglobaltech/trizel-ai/issues/425) | **S2** (QA lead to confirm) | Confirmed | TRZ-028 | A customer created on this screen is linked to the invited person's personal account, not to an organisation. The list's Customer Name shows the person's account name ("Shipper User", "customer.trz265"), not the company the customer was invited and stored as ("Global Trade Co", "TRZ-265 Test Shipper Pvt Ltd"). | 1A-CUS-001, business rule: "A customer must be an organisation account" | `customer_relationships.customer_account_id` (the personal account, set on accept); the list reads `lsp_all_customers_view`, which maps `accounts.name` as `customer_name`, not `customer_relationships.customer_name` (migration `20260218210853_fix_duplicate_customers_in_unified_view.sql:13`) | 15, B1 |
| [D12](https://github.com/svaanglobaltech/trizel-ai/issues/426) | **S2** | Needs decision | TRZ-020 | Gross profit by master is offered only to the operations persona. Management and finance, whom 1A-GP-002 names, are held to `aggregate` and `period` and cannot reach it. Operations also sees cost and gross profit per LR, in the report and on the LR detail screen. The code says this is deliberate (AT-FIN-026), so the requirement and the build disagree. S2 under TRZ-110's margin-visibility floor until Sai decides. | 1A-GP-002 and 1A-GP-004 permissions: "Finance, management and commercial roles only"; AC-1A-GP-004-1: "A user without margin permission receives no GP figure from any route." | `domestic/packages/domain/src/reportQuery.ts:123-128` (`GP_GRAINS_BY_PERSONA`: `operations: [null, 'master']`, `management: ['aggregate']`, `finance: ['period']`) | 03, 06 |
| [D13](https://github.com/svaanglobaltech/trizel-ai/issues/427) | **S2** | Needs decision | Join | Tracked in [#427](https://github.com/svaanglobaltech/trizel-ai/issues/427). | – | – | 12 |
| [D2](https://github.com/svaanglobaltech/trizel-ai/issues/428) | S3 | Confirmed | Customer dashboard | A customer who also owns a team account sees "Error: Customer account not found" on the LSP's page. The lookup `accounts where primary_owner_user_id = user` ends in `.single()`, which fails when the user owns more than one account; it needs `is_personal_account = true`. S3 because a workaround exists: the sidebar pages are reachable (not captured). It also breaks 1A-PRT-003's rule. | 1A-PRT-003 rule and AC-2: "A partial data failure does not blank the whole dashboard." | `apps/web/app/home/[account]/_components/customer-dashboard.tsx:21-28` | 13 vs 14, B4 |
| [D3](https://github.com/svaanglobaltech/trizel-ai/issues/429) | S3 | Confirmed | TRZ-028 | The pending list shows "30 days" from `customer_invitations.expires_at`, but the emailed `/join` link checks `invitations.expires_at`, 7 days. Once the link's date has passed, the list still shows the invitation as pending ("30 days"), while a signed-out invitee who opens the link gets the generic 404 "Page not found" and, in the browser, ended on the home page: nothing says the invitation expired. Reproduced on the local test database by moving the link's expiry to the day before, then restored (B5). | None states the expiry (1A-IAM-004 is silent); the screen contradicts the link | `customers-list-client.tsx:363`; `customer-actions.ts:271-299` (insert into `customer_invitations`, then RPC `add_invitations_to_account`); `join/page.tsx:78` (`notFound()` when no unexpired invitation). The expiries are column defaults: 30 days (migration `20250719000001`), 7 days (`20221215192558`). | 11, 18, 19, B3, B5 |
| [D6](https://github.com/svaanglobaltech/trizel-ai/issues/430) | S3 | Confirmed | TRZ-019 (harness) | The ops desk LR detail screen does not show the insurance an LR carries, though it is stored and printed. The printed receipt is the workaround. | 1A-LR-003 AC-1: "All nine sections are present on the LR screen and in the stored record." | `domestic/packages/ui-harness/src/ops/LrDetail.tsx` | 03 |
| [D8](https://github.com/svaanglobaltech/trizel-ai/issues/432) | S3 | Confirmed | TRZ-020 | The master roll-up labels a group only by its MAWB. The no-flight group and the two flights with no MAWB yet (AI-505, AI-202) all show "·" and cannot be told apart. The roll-up option itself shows as the raw value `master`, unlike "By customer" (`GROUP_LABEL` has no entry for it). The numbers are right (AC-1A-GP-002-1 passes). | 1A-GP-002: "Roll-ups by flight (master)…"; purpose: management reads margin by flight | `domestic/packages/ui-harness/src/rpt/ReportViewer.tsx:32` (`GROUP_LABEL`) | 06, A3 |
| [D10](https://github.com/svaanglobaltech/trizel-ai/issues/433) | S3 | Confirmed | Join | Opening an invitation while signed in as another user says "Invite not found or expired" rather than naming the mismatch, a refusal with the wrong reason. | None found | `apps/web/app/join/page.tsx:138-158` | not captured; read from the code (the invited email is compared with the signed-in user's) |
| [D11](https://github.com/svaanglobaltech/trizel-ai/issues/435) | S3 | Confirmed | TRZ-019 | The LR does not record who arranges the insurance (the customer or the client). dom109 has no such column, and the form and the receipt have no such field. | 1A-LR-014: insurance is captured with "who arranges it (the customer or the client)" | `apps/web/supabase/migrations/20260823200001_dom109_house_records_insurance.sql` | 02, 04 |
| [D5](https://github.com/svaanglobaltech/trizel-ai/issues/436) | S3 | Confirmed | Dev setup | `pnpm supabase:web:start` does not complete on a fresh machine: `seeds/po-assignment-routes-seed.sql` loads first and fails on `rate_cards_vendor_relationship_id_fkey`, and `seeds/po-assignment-seed.sql` fails the same way on its own. The CLI then stops the stack. | None (developer tooling) | `apps/web/supabase/seeds/`; `config.toml` `[db.seed]` | C2 |
| [D7](https://github.com/svaanglobaltech/trizel-ai/issues/437) | S4 | Needs decision | TRZ-019 | The customer-facing lorry receipt prints an internal reference, "(docs/01 §6.2 section 8)". | None found | `domestic/packages/domain/src/documentService.ts:491` | 05 |
| [D9](https://github.com/svaanglobaltech/trizel-ai/issues/438) | S4 | Needs decision | TRZ-019 (harness) | The insurance checkbox sits in the middle of the row, far from its label. | None found | `domestic/packages/ui-harness/src/ops/DraftLrForm.tsx` | 02 |

---

Version history: 0.1, 3 November 2026 (TRZ-265).
