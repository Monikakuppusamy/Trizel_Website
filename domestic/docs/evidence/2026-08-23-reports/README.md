# Evidence · the thirteen reports · 23 August 2026

Go-live criterion 5 is "**all 13 reports generating correctly from live data**". This folder is the
browser half of that claim. Each screenshot is paired with the Postgres rows behind it, queried
**from the operational tables** rather than from the report, so a reader can check the report against
the source rather than against itself.

**How these were produced.** Clean-room database `trizel_cleanroom_093019`, built from empty in the
run whose verdict was `CLEAN-ROOM VERDICT: PASS · 493 platform + 33 SVaaN migrations · 431 pgTAP ok /
0 not-ok · 246 vitest`. The mobile, ops, portal, finance, services and commercial suites had all run
against it first, so these screens show the state the whole stack left behind rather than a pristine
seed. Demo API on port 8794 (`packages/demo-api/routes/rpt.ts`), reports harness on 5275
(`packages/ui-harness/vite.rpt.config.ts`), signed in as the demo persona `ops` (operations). Every
screen ran as an authenticated session with RLS in force — never service-role.

**Since these were taken**, `lane/rpt` merged main again when TRZ-DOC landed. The merged tree's
clean-room is also **PASS** (`trizel_cleanroom_094040`, 486 pgTAP ok / 0 not-ok, 327 vitest). The
screenshots are from the run before that merge, so the figures below are the ones behind them; DOC's
seed adds sell-side charge lines to the portal customers, which moves the Gross Profit report's C3/C4
rows off zero and changes nothing else on these six screens.

**Reproduce:**

```bash
bash scripts/cleanroom-verify.sh                              # verdict + a seeded database
TRIZEL_DEMO_MODE=1 TRIZEL_TEST_DB=<db> PORT=8794 npx tsx packages/demo-api/server.ts
npx vite --config packages/ui-harness/vite.rpt.config.ts      # http://127.0.0.1:5275/rpt.html
```

---

## 01 · The report index · `01-report-index.png`

All thirteen the Malvin → Broekman proposal §4.1 names, in the three categories it names them in:
five operational, three financial, five management. Each card carries the filters that report
actually accepts, read from `public.rpt_report_catalogue`.

Header state, left to right: **Reads the projection** (`rpt_report_guard_violations()` returned zero
rows — AT-WEBQ-010), **Current · 53 shipments** (`rpt_projection_state.shipment_rows`, and zero
events behind the spine), **Rebuild**.

| Behind it | Value |
|---|---|
| `select count(*) from public.rpt_report_catalogue` | 13 |
| `select count(*) from public.rpt_report_guard_violations()` | 0 |
| `select shipment_rows, invoice_rows, invoice_lr_rows, cost_rows, po_rows from public.rpt_projection_state` | 53 · 7 · 13 · 122 · 4 |

---

## 02 · Gross Profit, rolled up by customer · `02-gross-profit-by-customer.png`

The same report definition as the per-LR view, grouped on request (`?group_by=customer`). GP% is
recomputed from the summed halves, never averaged across rows; a customer with no charge lines shows
GP% as `·`, not `0.00%` — `grossProfit.ts` is explicit that GP% at zero revenue is undefined.

Behind it, computed from `lr_charge_lines` and `lr_cost_lines` directly (paise):

| Customer | LRs | Revenue | Disbursement | Cost | Gross profit |
|---|---:|---:|---:|---:|---:|
| DEMO-C2 Southern Textiles | 12 | 24,728,650 | 165,000 | 9,296,420 | 15,432,230 |
| DEMO-C1 Sample Industries | 16 | 14,350,200 | 240,000 | 9,226,000 | 5,124,200 |
| DEMO-C5 Bharat Forge Components | 12 | 1,540,000 | 40,000 | 966,000 | 574,000 |
| DEMO-C6 Salem Steel Traders | 6 | 606,000 | 12,000 | 396,000 | 210,000 |
| DEMO-C3 Coastal Polymers | 6 | 0 | 0 | 0 | 0 |
| DEMO-C4 Kaveri Instruments | 1 | 0 | 0 | 0 | 0 |

The screen shows ₹2,47,286.50 / ₹1,43,502.00 / ₹15,400.00 / ₹6,060.00 / ₹0.00 / ₹0.00 — the same
paise, divided by 100 once at the edge. 53 LRs in the footer, matching the projection row count above.
The disbursement column is carried and excluded from revenue (docs/01 §11), and the two zero-revenue
customers are where GP% renders as `·`.

---

## 03 · Outstanding, with the ageing brackets · `03-outstanding-ageing.png`

Five issued invoices, aged by their invoice date, in the brackets the client scope §19.2 asks to
filter by. The **source note is open in this screenshot on purpose**: the report says in the
operator's own words that with no payment record in the system (FIN-10), paid is 0 and every issued
invoice is outstanding in full.

Behind it, from `customer_invoices`:

| Invoice | Customer | Date | Kind | Total (paise) | Age | Bracket |
|---|---|---|---|---:|---:|---|
| BLIS/INV/26-27/09005 | DEMO-C6 | 2026-05-20 | individual | 122,000 | 95 | 90+ |
| BLIS/INV/26-27/09004 | DEMO-C6 | 2026-06-09 | individual | 122,000 | 75 | 61-90 |
| BLIS/INV/26-27/09001 | DEMO-C5 | 2026-07-19 | consolidated | 1,057,500 | 35 | 31-60 |
| BLIS/INV/26-27/09002 | DEMO-C5 | 2026-08-08 | consolidated | 634,500 | 15 | 0-30 |
| BLIS/INV/26-27/09003 | DEMO-C6 | 2026-08-15 | individual | 122,000 | 8 | 0-30 |

Total ₹20,580.00 = 2,058,000 paise, which is the sum of the five above. All four brackets are
populated on purpose: a bracket filter nobody can exercise proves nothing.

---

## 04 · PO Utilisation · `04-po-utilisation.png`

Four blanket POs: one over its alert threshold, one under it, and two untouched.

Behind it, from the append-only `spend_drawdown_ledger` (draw adds, reverse subtracts):

| PO | Customer | Authorised (paise) | Consumed | Draws | Utilisation | Threshold |
|---|---|---:|---:|---:|---:|---|
| PO-BF-2026-021 | DEMO-C5 | 2,000,000 | 1,692,000 | 2 | 84.60% | 80% → **over** |
| PO-SS-2026-007 | DEMO-C6 | 800,000 | 366,000 | 3 | 45.75% | 80% → under |
| PO-SI-2026-014 | DEMO-C1 | 2,000,000 | 0 | 0 | 0.00% | 80% → under |
| PO-ST-2026-009 | DEMO-C2 | 800,000 | 0 | 0 | 0.00% | 80% → under |

Consumed is summed from the ledger, never stored: the report and
`public.spend_authorisation_balance_paise()` cannot disagree, and
`packages/domain/tests/rptReports.integration.test.ts` asserts exactly that with the sum done in
JavaScript.

**The two zeros are themselves evidence.** PO-SI-2026-014 and PO-ST-2026-009 belong to the FIN lane's
fixtures, and its suite asserts their exact opening balance before driving one to exhaustion. This
lane originally drew against them and turned seven FIN tests red on the merged tree only; it now
brings its own two customers and its own two POs, and FIN's sit at full balance here to show it.

---

## 05 · Daily Status, filtered to one customer · `05-dsr-filtered-to-one-customer.png`

The shared filter model at work: `?customer=DEMO-C5` narrows 53 rows to 12. The filter matches a
customer by code, by id, or by a fragment of the name, from one input.

| Behind it | Value |
|---|---|
| `select count(*) from house_records hr join customer_relationships cr on cr.id = hr.billing_customer_id where cr.customer_code = 'DEMO-C5'` | 12 |

Two details in this screenshot are the rest of the stack showing through, and both are correct:

- **001026 / 001027 / 001028** were created at RUN time by the ops suite's CreateDraftLR cases, from
  the `lr_number_sequences` counter. They sit above this lane's seeded block (001010-001024) because
  `seed-demo-rpt.sql` advances that counter to 1024 after claiming the block. The counter finished
  the run at 1030.
- **001013 and 001023 carry MAWB 098-12345678.** They ride master AI-101, which the seed deliberately
  leaves without a MAWB because the mobile suite's AssignMAWB case is what assigns one. It ran, and
  these two LRs picked it up — which is the projection tracking the operational spine, not a fixture.

This is the projection-backed **report**. SVC's `public.dsr_rows` (migration 022) remains the live
operational view and is untouched; the integration suite reconciles the two LR-for-LR, which is how
the projection is shown to be faithful rather than merely different.

---

## 06 · Consolidated Invoice, broken out to its LRs · `06-consolidated-invoice-breakdown.png`

Eight rows: the two consolidated invoices, each broken out to the LRs it bills, with the period and
the PO reference the proposal §3.5 promises on every invoice.

| Invoice | LRs | Invoice total (paise) |
|---|---:|---:|
| BLIS/INV/26-27/09001 | 5 | 1,057,500 |
| BLIS/INV/26-27/09002 | 3 | 634,500 |

5 + 3 = the 8 rows on screen. The integration suite asserts the per-LR amounts add back up to each
header exactly, so the breakdown can never drift from the invoice it breaks down.

**Assumption on this report, stated plainly:** the client scope §19.2 asks for "a multi-LR invoice in
Broekman's prescribed format" and that format has never been supplied — no sample invoice exists in
the program folder. This report is therefore the **content** of a consolidated invoice, not a
facsimile of a layout nobody here has seen. The layout belongs to a document generator (TRZ-DOC), and
swapping it changes rendering, not this data.

---

## What is deliberately NOT here

**Export (xlsx/pdf) and scheduling.** `AT-WEBQ-011` and `AT-WEBQ-012` are both flagged in
`docs/15-proposal-alignment.md` §B as **genuine scope-creep candidates with no client source**: the
client scope §19 specifies filters only, and "export and scheduling" entered docs/01 without a
Broekman ask. They were not built. Confirming or dropping them is a founder conversation, not a
build decision.

## The other seven reports

Not screenshotted, but exercised on the same database by the same API in
`packages/domain/tests/rptReports.integration.test.ts`, which asserts every one of the thirteen
returns rows and reconciles Booking, Shipment, POD Pending, Invoice Submission, Customer Billing,
Shipment Profile, Customer Revenue and Transporter Cost against figures the test computes itself from
the operational tables.
