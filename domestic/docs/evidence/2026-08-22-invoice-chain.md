# Go-live criterion 3 · a customer invoice from LR data with correct GST · 22 Aug 2026

`docs/15-proposal-alignment.md` records criterion **G3** as *"NOT STARTED beyond three pure
functions … No table in this chain exists"*, and names it the single biggest gap between what
Broekman was promised and what exists. This is the chain, built and proven on a clean-room
database (493 platform migrations + SVaaN `000`–`014` + `050`/`051` + `scripts/seed-demo.sql`),
driven as authenticated sessions with RLS in force. Nothing below was inserted by hand.

Money is **integer paise** end to end. Times: IST where a date is shown.

## 1 · What now exists

| Migration | Tables / functions | Why |
|---|---|---|
| `011` | `charge_tax_attributes` + `seed_default_finance_config()` + `seed_default_charge_tax_attributes()` | SAC, GST rate and disbursement flag per charge code, per account (ADR-011) |
| `012` | `lr_charge_lines`, `lr_cost_lines` | the money on an LR, sell and buy side |
| `013` | `customer_invoices`, `customer_invoice_lines`, `invoice_lr_links`, `invoice_number_counters` + `next_invoice_seq()` | the AR invoice itself |
| `014` | `spend_drawdown_ledger` + `draw_down_spend_authorisation()` + `spend_authorisation_balance_paise()` | FIN-05, the drawdown the PO promise needs |

Services: `packages/domain/src/{invoiceService,chargeLineService,invoiceNumber,amountInWords,gstStateCodes,finConfig}.ts`.
Routes: `packages/demo-api/routes/fin.ts` (`mountFin`), registered with the two reserved one-line
edits in `server.ts`.

## 2 · The tax is right, per line, on the real route

`determineGst()` (`gst.ts`, already built) is now actually called: per charge line, at the rate
configured for that charge code, on the LR's origin and destination state.

**Inter-state · `BLIS/MAA/26/000985` Tamil Nadu → Karnataka**

| Line | SAC | Taxable | CGST | SGST | IGST |
|---|---|---|---|---|---|
| FREIGHT 64 kg × ₹72.00 | 996531 | 4,60,800 p | 0 | 0 | 82,944 p |
| PICKUP | 996532 | 60,000 p | 0 | 0 | 10,800 p |
| HANDLING | 996763 | 35,000 p | 0 | 0 | 6,300 p |
| **MATHADI (disbursement)** | — | 15,000 p | **0** | **0** | **0** |
| | | taxable **5,55,800 p** | | | tax **1,00,044 p** |

Grand total **6,70,844 p = ₹6,708.44**, in words *"Rupees Six Thousand Seven Hundred Eight and
Paise Forty Four Only"*. The disbursement sits outside the taxable value and outside GP revenue
(`docs/01` §11), which is why the invoice total and the GP revenue are deliberately different
numbers.

**Intra-state · `BLIS/MAA/26/000980` Tamil Nadu → Tamil Nadu** (added to the seed for this proof)

Same charge shape at the Tamil Nadu rate: taxable 2,96,600 p → **CGST 26,694 p + SGST 26,694 p**,
IGST 0. The two halves sum to exactly `round(2,96,600 × 18 %)`; nothing is lost to rounding,
because `gst.ts` splits in integer basis points and the odd basis point lands on SGST.

**The 18 % is not in the code.** It is the seeded value of `tenant_config` key
`gst.default_rate_pct`, read once by `seed_default_charge_tax_attributes()`, which **raises
`FN003` and seeds nothing** if the key is absent. Each invoice line stores the rate it was taxed
at, so a later slab change cannot restate an issued invoice.

## 3 · Issue: number, PO reference, drawdown, events

Issuing is what consumes the PO (**ASM-05**, `po.consumption_trigger = invoice_issued`; any other
value is refused, not guessed, because Q-08 is open).

`BLIS/MAA/26/000985` issued as **`BLIS/INV/26-27/00001`** (format `invoice.number_format`, sequence
per account **and** Indian financial year):

- `po_reference` **PO-ST-2026-009** printed on the invoice (`docs/01` §12)
- one append-only ledger row, 6,70,844 p; balance **8,00,000 p → 1,29,156 p**
- **83.86 %** of a configured **80 %** threshold → exactly one `SPEND_THRESHOLD_REACHED`
  (a second draw above the line does not re-alert), no `SPEND_EXHAUSTED`, PO still `active`
- the LR moved to `invoiced`, with `LR_INVOICED` and `INVOICE_ISSUED` written in the same
  transaction as the state change (ADR-008)

The consolidated invoice over `000981` + `000982` (19,53,400 p) then takes PO-SI-2026-014 past
both the threshold and zero: `SPEND_EXHAUSTED`, status `exhausted`, balance −3,18,388 p. The next
invoice for that customer is **generated but refused at issue** with `BillingHeldError` — the
draft is kept and no ledger row is written. That is **ASM-07** exactly: operations continue,
billing is held, and the hard stop is a config flip (`po.exhaustion_behaviour`).

## 4 · Consolidated invoicing (FIN-08)

One invoice, one place of supply. Over the previous calendar month (**ASM-06**
`invoice.consolidation = calendar_month`) for one customer:

- both LRs linked through `invoice_lr_links`, 8 invoice lines kept line by line (not merged), so
  each charge still shows its own LR, SAC and tax
- taxable 16,30,000 p + disbursements 30,000 p + IGST 2,93,400 p = **19,53,400 p**
- a period spanning two routes is **refused** naming both routes and their LR numbers, rather
  than silently averaging a place of supply; `originState`/`destinationState` narrow it
- `(account_id, house_record_id)` is unique on `invoice_lr_links`: an LR cannot be billed twice

## 5 · The print model and the IRN-ready payload

`GET /fin/invoices/:id/print-model` returns every mandatory field of `docs/01` §14 — supplier
GSTIN/PAN/CIN/LUT, recipient GSTIN/PAN, place of supply with its GST state code, MAWB, LR numbers,
SAC per line, the CGST/SGST/IGST split, the finance PO number, SFR number where captured, customer
invoice references, E-Way Bill numbers, and the grand total in words — plus an **IRN-ready payload**
in the NIC e-invoice v1.1 shape (`TranDtls`/`DocDtls`/`SellerDtls`/`BuyerDtls`/`ItemList`/`ValDtls`).

**ASM-08 holds: the payload is generated, nothing is filed.** `gst.gsp = none`, `irn` is null, and
the model carries `"IRN pending GSP"` plus a warning. Anything the tenant has not configured
(no LUT, missing recipient GSTIN, an unmapped state) is reported in `warnings` — never invented.

Live example (`BLIS/INV/26-27/00001` over HTTP, intra-state):

```
lines   FREIGHT 996531 2,016.00 · cgst 181.44 · sgst 181.44
        PICKUP  996532   600.00 · cgst  54.00 · sgst  54.00
        HANDLING 996763  350.00 · cgst  31.50 · sgst  31.50
        MATHADI  (none)  150.00 · cgst   0.00 · sgst   0.00
totals  3,649.88 · "Rupees Three Thousand Six Hundred Forty Nine and Paise Eighty Eight Only"
IRN     ValDtls AssVal 2966 CgstVal 266.94 SgstVal 266.94 IgstVal 0 OthChrg 150 TotInvVal 3649.88
```

## 6 · The events SVC consumes

Published against `docs/event-contracts.md` (the TRZ-SVC wave-1 catalogue). The engine resolves
notification recipients **by customer**, so `customer_id` is mandatory on every FIN event —
without it the spend alert to the customer's finance contact cannot be addressed and is written
as a `skipped` dispatch.

| Event | Entity | Carries |
|---|---|---|
| `INVOICE_DRAFTED` | invoice | `customer_id`, `invoice_id`, `invoice_type`, LR numbers, totals |
| `INVOICE_ISSUED` | invoice | the contract minimum: `invoice_id`, `invoice_number`, `invoice_type`, `customer_id`, `lr_numbers[]`, `mawb_numbers[]`, `po_number`, `spend_authorisation_id`, `subtotal`/`tax_total`/`grand_total` in INR with `currency`, `issued_at`, `irn_status` |
| `PO_CONSUMED` | spend_authorisation | `customer_id`, `po_number`, `invoice_id`, `amount`, `consumed_total`, `remaining` |
| `SPEND_THRESHOLD_REACHED` | spend_authorisation | + `authorised_amount`, `consumed_amount`, `consumed_pct`, `threshold_pct`, `triggered_by` |
| `SPEND_EXHAUSTED` | spend_authorisation | as above minus `threshold_pct`, plus `behaviour` (ASM-07) |
| `GP_RESTATED` | lr | `previous_gp`, `restated_gp`, `cost_line_id`, `reason` |
| `LR_INVOICED` | lr | extension beyond the catalogue; nothing routes it (LR timeline and audit) |

**One collision caught before it could misfire.** The catalogue normalises `INVOICE_GENERATED` to
`INVOICE_ISSUED`, because under ASM-05 the PO-consuming state is *issued*. This lane was emitting
`INVOICE_GENERATED` when a **draft** is created. Published as written, every draft would have been
stored as an `INVOICE_ISSUED` row and the customer emailed an invoice notice for an invoice nobody
had issued. The draft event is now `INVOICE_DRAFTED`, and a regression test asserts
`INVOICE_GENERATED` is never written.

`triggered_by` carries `invoice_id` but **not** `invoice_number`: the number is assigned after the
drawdown, because a refused draw must not burn a sequence number — Indian invoice numbering is
gapless per financial year. Consumers join `customer_invoices` on `invoice_id`, which (contrary to
the contract's note that "invoices have no table yet") now exists.

Rule 2 of the contract, `correlation_id` on every event, is unconditional here: a generate/issue
chain the caller did not correlate gets its own id, so the draft, the issue, each `LR_INVOICED`
and the PO drawdown share one id. Proven: 5 events, 1 distinct `correlation_id`.

**A note on the contract's money.** Contract money is INR numbers, and INR numbers do not add up:
`5708 + 1000.44` is `6708.4400000000005` in binary floating point. Fine to transmit, wrong to
total. That is exactly why this chain stores integer paise and converts once, at the edge — the
test asserts the sum in paise.

## 7 · Two defects found while proving this

**1 · Four demo LRs have never had a billing customer.** `scripts/seed-demo.sql` inserts both demo
customers with `customer_account_id = v_team`, but `customer_relationships` is
`UNIQUE(lsp_account_id, customer_account_id)` — so the second insert was silently swallowed by
`ON CONFLICT DO NOTHING`. `DEMO-C2` never existed, `v_cust2` was always null, and
`000985`, `000998`, `001002`, `001003` carried `billing_customer_id = NULL`: unbillable, and
invisible as a defect because nothing had ever tried to bill them. Southern Textiles now has its
own account (which is what the column means); a guarded backfill repairs already-seeded databases.

**2 · Every invoice date was printed one day early.** node-postgres returns a `DATE` as a JS `Date`
at *local* midnight, so `toISOString().slice(0,10)` moved it west of Greenwich: an invoice dated
22-08-2026 printed `21/08/2026` in the IRN payload, and a period starting 1 July read as 30 June.
`isoDate()` now reads the local components. The demo API hid this behind a driver-level type
parser; a plain `pg` client has none, and an invoice date must not depend on who configured the
driver.

## 8 · What this does NOT do

- **No rate card.** Charge lines are seeded at plausible per-kg and flat rates and flagged
  `rate_source = 'seed:…'`. Auto-application from a customer rate card is `AT-COM-008`+
  (`docs/15` row 3) and needs the `customer_rate_lines` table from `docs/rate-card-delta-spec.md`.
  `lr_charge_lines` already carries `is_auto_rated`, `override_reason` and `rate_source` for it.
- **No credit note.** Cancelling a *draft* releases its LRs; reversing an *issued* invoice is a
  credit note (the ledger's `direction = 'reverse'` is there, unused) — Phase 1B.
- **No GSP filing** (ASM-08), **no provision/AR ageing** (`docs/15` row 11), **no notification** to
  the customer's finance contact when the threshold event fires — the event is emitted and the
  outbox row written; delivery is the TRZ-SVC lane.
- **Q-08 remains open.** The drawdown trigger is the ASM-05 assumption, held in one config key.
