# CargoWise One mapping template · charge codes, tax and ledgers

**Version 0.1 (template for the joint session) · 2 November 2026 · checked against commit `2e53508` (`domestic/phase-1a`) · task TRZ-251, issue #258 (prepares TRZ-213, issue #259) · accountable: Monika**

- **Requirement:** 1A-FIN-026 (the mapping between Trizel charge codes, GST treatment, ledger accounts, deduction at source and credit notes and the CW1 equivalents; AC-1A-FIN-026-1: the client's finance team signs the mapping table and a sample set posts correctly in a CW1 test company)
- **Workbook rows also read (v0.3):** 1A-FIN-003, 005, 006, 012, 014, 023, 025, 037, 039, 041; 1A-RAT-008, 009, 010, 012; 1A-VEN-001, 007, 012; 1A-PLT-025, 026; 1A-CUS-001
- **Client answers:** OQ-004 (the CargoWise One interface is in Phase 1), OQ-060 (its design), both decided 20 October 2026
- **Brief:** BRIEF 1 · CargoWise One push (team brief, 20 October 2026, from workbook v0.3 sheet 11). Where the brief and the workbook differ, the workbook wins.
- **Specifications checked:** Technical Product Specification and SRS v0.1 and Engineering Specification v0.2. Both predate the 20 October answers and neither mentions CW1; the four places they bear on this sheet are cited below (SRS §10.6, §13.3, §30 item 8; Engineering Specification §12).
- **Used by:** TRZ-213 (the mapping, agreed in the joint session Sai arranges), TRZ-212 and TRZ-183 (the push and the batch file that apply it), TRZ-347 (the working session that agrees what the push covers)

Trizel sends finance documents one way into Broekman's CargoWise One (CW1). For each Trizel line to
land in the right place, every Trizel charge code needs a CW1 charge code, a CW1 ledger and a CW1 tax
code. Trizel knows its own side; only Broekman Finance knows the CW1 side.

This sheet fills in the Trizel side from the code and leaves every CW1 column blank. Broekman Finance
fills the blanks in the joint session. The signed copy is the mapping table that TRZ-213 builds and
that acceptance test H6 checks (`domestic/docs/acceptance/phase1-additions/03-cargowise-one.md`, on
branch `docs/trz-257-phase1-additions-acceptance`: TRZ-257, not yet merged into `domestic/phase-1a`).

---

## 1 · How to use this sheet in the session

1. **Before the session,** re-run the query in section 8 against Broekman's tenant. Section 3 lists
   the default charge codes every new tenant is seeded with; an admin can add or switch off codes per
   account, so Broekman's live list may differ. Add or strike rows to match, and note the date.
2. **Agree section 2 first** (which documents go to CW1). It decides which of sections 3 to 6 are
   needed.
3. **Fill every blank cell** in sections 3 to 6. **Every active charge code in section 3 needs its CW1
   charge code, ledger and both tax codes: an invoice that carries an unmapped code cannot be
   finalised (OQ-060).** Write "n/a" only for a row that can never appear on a pushed document, so a
   blank always means "not yet decided".
4. **Answer the questions in section 7,** or record who will answer and by when.
5. **Sign section 9.** Keep the signed copy with TRZ-213. Every later change is a new version of this
   sheet, signed again.

Fields marked **(blank)** are for Broekman Finance. Nothing in a blank column has been guessed.

---

## 2 · What the push carries · to confirm in the working session (TRZ-347)

CW1 stays Broekman's financial system of record. When finance finalises a document in Trizel, Trizel
pushes it to CW1, one way. The rows below are the 20 October decisions as BRIEF 1 records them
(OQ-004 for what is sent and what stays in Trizel, OQ-061 for what stays in CW1 with no return feed,
OQ-059 for accruals). Confirm or correct each one in the session.

| Trizel document | When it is sent | Goes to CW1 as | Proposed | Confirmed in session |
|---|---|---|---|---|
| Customer invoice (`customer_invoices`, status `issued`) | On issue, and only after its IRN is obtained | Receivable | Sent | **(blank)** |
| Customer credit note (`credit_notes`) | On issue; treated like an invoice | Credit against the receivable, referencing the invoice number | Sent | **(blank)** |
| Approved, finalised vendor invoice | On finalisation | Payable, at invoice level, pushed gross; CW1 applies TDS and reverse charge | Sent | **(blank)** |
| Customer debit note | Never; not built and not requested: the client's correction rule is a credit note and, if needed, a re-invoice (1A-FIN-014, OQ-057; the SRS had left debit behaviour TBC, §13.3) | n/a | Not sent | **(blank)** |
| Draft or discarded customer invoice | Never | n/a | Not sent | **(blank)** |
| Vendor cost lines, tariffs, provisions, approval steps | Never; they stay in Trizel | n/a | Not sent | **(blank)** |
| Month-end accruals | Never; finance posts and reverses the accrual journal in CW1 from Trizel's accrual report (OQ-059) | n/a | Not sent | **(blank)** |
| Receipts, ageing, receivables | Never; they stay in CW1 and nothing comes back. Trizel tracks only the invoice submission lifecycle (OQ-004, OQ-061) | n/a | Not sent | **(blank)** |

**Mechanism.** A near-real-time push on each finalise event through CW1's standard integration
(eAdaptor or XML API), if Broekman's CW1 licence allows it; otherwise a scheduled batch file in CW1's
import format (OQ-060). Both use this mapping. Broekman IT requests interface access from WiseTech.
Which one the licence allows: **(blank)**

**Month-end check.** The reconciliation compares count and value sent per document type against what
CW1 holds (OQ-062, scope still to be set). It works per document, so it does not change this mapping.

**Built today (at `2e53508`).** Customer invoices, their lines, credit notes and their lines exist,
each line carrying its charge code, SAC and GST split. There is no vendor invoice record yet: vendor
costs exist only as cost lines (`lr_cost_lines`). No code talks to CW1.

---

## 3 · Sell side · charge codes on customer invoices and credit notes

These codes appear on `customer_invoice_lines` and `credit_note_lines`. They are the default set that
`seed_default_charge_tax_attributes()` writes for a new tenant (migration
`20260823140012_dom011_charge_tax_attributes.sql`, following `docs/programme/01-requirement-baseline.md`
§13.2).

**GST treatment.** Each code carries its own GST rate, and every invoice line takes its rate from its
code. The tenant setting `gst.default_rate_pct` (**18 %**, `domestic/packages/domain/src/finConfig.ts`)
is read only when the default codes are seeded, so every default non-disbursement code starts at 18 %
and an admin can change one code's rate without touching the others. The SAC codes are consistent
with the starting mapping taken from the client's invoices (1A-FIN-006), which does not name every
code; Broekman Finance is to confirm the full mapping in this session. All 13 default codes are
active; the section 8 query shows which are active in Broekman's tenant.

**Which tax applies.** Decided on 20 October (1A-FIN-005, OQ-051): the place of supply is the state of
the billed customer's GSTIN. If it is the same state as the issuing GSTIN the invoice carries
**CGST 9 % + SGST 9 %**, otherwise **IGST 18 %**. The build at `2e53508` still applies the older rule
(origin against destination state) until TRZ-070 lands, and Broekman Finance confirms the decided
rule in writing before the first live invoice. Either way each code needs a CW1 tax code for both
cases.

| # | Trizel code | Trizel name (catalogue) | SAC | GST | CW1 charge code | CW1 revenue ledger | CW1 tax code, same state (CGST + SGST) | CW1 tax code, other state (IGST) | Notes |
|---|---|---|---|---|---|---|---|---|---|
| 1 | `FREIGHT` | Air freight | 996531 | 18 % | **(blank)** | **(blank)** | **(blank)** | **(blank)** | |
| 2 | `DUE_CARRIER` | Due carrier | 996531 | 18 % | **(blank)** | **(blank)** | **(blank)** | **(blank)** | Sold from the customer's rate card, not a pass-through of the airline's charge (1A-RAT-012). The airline's own due carrier charges are buy-side master cost (section 5) |
| 3 | `DELIVERY` | Delivery | 996531 | 18 % | **(blank)** | **(blank)** | **(blank)** | **(blank)** | |
| 4 | `TRANSPORT` | Transport | 996531 | 18 % | **(blank)** | **(blank)** | **(blank)** | **(blank)** | |
| 5 | `PICKUP` | Pickup | 996532 | 18 % | **(blank)** | **(blank)** | **(blank)** | **(blank)** | |
| 6 | `HALTING` | Halting | 996532 | 18 % | **(blank)** | **(blank)** | **(blank)** | **(blank)** | |
| 7 | `DOCKET` | Docket | 996763 | 18 % | **(blank)** | **(blank)** | **(blank)** | **(blank)** | |
| 8 | `HANDLING` | Handling | 996763 | 18 % | **(blank)** | **(blank)** | **(blank)** | **(blank)** | |
| 9 | `PACKING` | Packing | 996763 | 18 % | **(blank)** | **(blank)** | **(blank)** | **(blank)** | |
| 10 | `LOADING` | Loading | 996763 | 18 % | **(blank)** | **(blank)** | **(blank)** | **(blank)** | |
| 11 | `FORKLIFT` | Forklift | 996763 | 18 % | **(blank)** | **(blank)** | **(blank)** | **(blank)** | |
| 12 | `OTHER` | Other charges | 996763 | 18 % | **(blank)** | **(blank)** | **(blank)** | **(blank)** | A catch-all; see section 7, question 3 |
| 13 | `MATHADI` | Mathadi (disbursement) | none | 0 %, disbursement | **(blank)** | **(blank)** (recoverable or revenue) | **(blank)** | **(blank)** | Passed through at cost on its own line; no SAC and no GST by rule. See section 7, question 2 |

Rows added for Broekman's tenant after the section 8 query:

| # | Trizel code | Trizel name (catalogue) | SAC | GST | CW1 charge code | CW1 revenue ledger | CW1 tax code, same state | CW1 tax code, other state | Notes |
|---|---|---|---|---|---|---|---|---|---|
| | | | | | | | | | |

Charges in the client's own lists (1A-RAT-008, 1A-RAT-010) with no default Trizel code. Decide in
the session whether each becomes a new code (with SAC and GST) or is carried by an existing one, then
map it like the rows above:

| Client charge | Basis (1A-RAT-008) | New code or carried by | SAC and GST | Notes |
|---|---|---|---|---|
| Fuel and other surcharges | Percentage of freight per rate card, or a flat amount | **(blank)** | **(blank)** | The rate catalogue can already price a percentage of another charge (`customer_rate_lines.percent_of_charge_code`, dom015). The SRS had left the surcharge method TBC (§10.6) |
| Receipted expenses | Passed through at cost with the receipt attached | **(blank)** | **(blank)** | Not taxed as a service if it qualifies as a disbursement; the client's chartered accountant confirms (1A-FIN-006, OQ-052) |
| Unloading | The client lists "loading and unloading" | **(blank)** | **(blank)** | Trizel has `LOADING` only |

---

## 4 · Tax ledgers on the sell side

An invoice and a credit note carry their tax as separate CGST, SGST and IGST amounts, on each line
and in the header total (`customer_invoices.cgst_paise`, `sgst_paise`, `igst_paise`). Each needs a
CW1 ledger.

| Trizel amount | Appears on | CW1 tax ledger | Notes |
|---|---|---|---|
| CGST (output) | Same-state invoices and credit notes | **(blank)** | |
| SGST (output) | Same-state invoices and credit notes | **(blank)** | |
| IGST (output) | Other-state invoices and credit notes | **(blank)** | |
| Receivable (the invoice grand total) | Every invoice and credit note | **(blank)** (debtor control) | |
| Round-off | Every invoice | **(blank)** | Decided (1A-RAT-009, OQ-146): tax rounded half-up per line and the total rounded to the nearest rupee on a round-off line. Not built at `2e53508`, where totals are exact to the paisa; Broekman Finance confirms the rule |
| Credit note treatment | Every credit note | **(blank)** | The same ledgers reversed, or separate credit-note ledgers? A credit note is full or per line and is pushed like an invoice (1A-FIN-012); in the build it mirrors the invoice's tax decision and each line carries the invoice line's charge code (dom017) |

---

## 5 · Buy side · cost codes, for the vendor invoice when it is built

Section 2 sends approved vendor invoices to CW1, but at `2e53508` Trizel has no vendor invoice record;
BRIEF 1 names TRZ-187 to build it, with its approval, and TRZ-219 for the above-tariff hold. Vendor costs exist only as cost lines,
which are not sent. Each cost line carries one of six fixed cost codes (`lr_cost_lines.cost_code`,
migration `20260823140013_dom012_lr_charge_and_cost_lines.sql`). They are mapped here so the vendor
invoice, when built, has its CW1 side ready. Map them now or mark the section "deferred".

| # | Trizel cost code | What it covers | CW1 cost charge code | CW1 expense ledger | Notes |
|---|---|---|---|---|---|
| 1 | `AIR_FREIGHT` | Air freight; the line can name the airline as the vendor | **(blank)** | **(blank)** | The airline's due carrier charges on the MAWB are master-level buy cost and are never shown to customers (1A-RAT-012) |
| 2 | `PICKUP_TRANSPORT` | Pickup transport | **(blank)** | **(blank)** | |
| 3 | `DELIVERY_TRANSPORT` | Delivery transport | **(blank)** | **(blank)** | |
| 4 | `INTERBRANCH` | Inter-branch | **(blank)** | **(blank)** | |
| 5 | `HANDLING` | Handling | **(blank)** | **(blank)** | |
| 6 | `OTHER` | Any other cost | **(blank)** | **(blank)** | |

The code defines only these six names, with no description of what each covers; confirm that in the
session before mapping it. Vendors have six decided categories (1A-VEN-001: airline, pickup
transporter, delivery transporter, interbranch, destination agent or partner, airport terminal or CFS
handling), which do not match the cost codes one for one. Since dom187 (TRZ-072) `public.vendor_category`
carries all six (`airline`, `pickup_transport`, `delivery_transport`, `interbranch`, `destination_agent`,
`terminal_handling`). Each cost line is also to carry a
cost SAC, an estimate and an actual, and a "posted to CW1" flag (1A-VEN-012); none is built yet.

Vendor-side tax, for the same record:

| Item | CW1 ledger or code | Notes |
|---|---|---|
| Input CGST, SGST, IGST | **(blank)** | Trizel holds the vendor's GSTIN (`partner_vendors.gstin`) but no vendor GST amounts today |
| Reverse-charge GST | **(blank)** | Handled in CW1. Trizel passes a yes or no RCM flag from the vendor master and the vendor invoice (OQ-046, OQ-155); the flag is not built yet. Broekman Finance confirms which cases are reverse charge |
| TDS | **(blank)** | Pushed gross: CW1 applies TDS, Trizel deducts none. The vendor's PAN and TDS section go with the invoice as reference fields (OQ-046, OQ-155); not built yet |
| Payable (the vendor invoice total) | **(blank)** (creditor control) | |

---

## 6 · Organisations, branches and document fields

**Customers and vendors.** CW1 posts against its own organisation codes. Each Trizel customer and
vendor in the push needs one.

| Item | Trizel side | CW1 side | Notes |
|---|---|---|---|
| Customer | Customer account, with its GSTIN and PAN. At `2e53508` each customer has one tax identity (`customer_tax_identities_one_per_customer`, dom070). Decided, not built: a customer can hold several GSTINs, each a separate billing party (1A-CUS-001) | **(blank)** CW1 organisation code | How the codes are matched (a code stored in Trizel, or matched by GSTIN): **(blank)** |
| Vendor | `partner_vendors` row, or the carrier for air freight | **(blank)** CW1 organisation code | As above |

**Branches and GSTINs.** The 20 October answers add Broekman's branches and GSTINs (OQ-134, OQ-159).
At `2e53508` the seller on every invoice is one tenant setting: `supplier.gstin`, with
`supplier.state`, `supplier.legal_name` and the rest of the supplier block (`finConfig.ts`). There is
no branch table, so one tenant has one seller GSTIN and one invoice series. Decided, not built: several
issuing GSTINs, each with its own invoice and credit-note series and e-invoice credentials, and every
branch mapped to one issuing GSTIN (1A-PLT-025, 1A-PLT-026). Broekman Finance supplies the list of
registrations and the branch-to-GSTIN mapping. The `supplier.gstin` seeded at `2e53508` is a
placeholder (`33AAACB0000B1Z9`, dom076), not Broekman's registration. Which CW1 company, branch and
department each Broekman GSTIN posts to:

| Broekman GSTIN | Branch | CW1 company | CW1 branch | CW1 department |
|---|---|---|---|---|
| **(blank)** | **(blank)** | **(blank)** | **(blank)** | **(blank)** |

**Document fields.** What CW1 needs to receive from each document's header. Trizel holds all of these
today except the IRN, which stays empty until a GSP is integrated.

| Trizel field | CW1 field | Notes |
|---|---|---|
| Invoice or credit note number | **(blank)** | Separate gapless series per account and financial year. Default formats `INV/{fy}/{seq5}` and `CRN/{fy}/{seq5}`; the house prefix is a tenant setting (`invoice.number_format`, `credit_note.number_format`). Decided (1A-FIN-003): a Trizel prefix that never clashes with a CW1 series, at most 16 characters, kept per issuing GSTIN and branch, for example `TZMAA/2627/00001`. Broekman's live format is a tenant setting the repo cannot show: read it with the second section 8 query. The demo seed and the pre-dom096 default used `BLIS/INV/{fy}/{seq5}`, which dom096 calls Broekman's own series and which gives 20 characters (`BLIS/INV/26-27/09006`), so it would both risk a CW1 clash and break the 16-character limit. See section 7, question 10 |
| Issue date | **(blank)** | |
| Due date | **(blank)** | Issue date plus the customer's payment term, `ar.credit_days` (default 30; 1A-FIN-039). Held on `provision_entries.due_date`, not on the invoice header |
| Seller GSTIN | **(blank)** | `supplier.gstin`; see branches and GSTINs above |
| Customer | **(blank)** | Via the organisation code above |
| Place of supply and tax type (CGST + SGST, or IGST) | **(blank)** | |
| IRN | **(blank)** | Required before the push (1A-FIN-040) |
| Taxable amount, disbursement amount, tax, grand total | **(blank)** | Integer paise in Trizel, INR only |
| Credit note: the invoice it corrects | **(blank)** | |
| Credit note: reason | **(blank)** | Trizel reasons: `rate_error`, `quantity_error`, `service_not_rendered`, `duplicate_invoice`, `post_supply_discount`, `tax_error`, `other` |
| Finance PO number, MAWB, LR numbers, SFR number, customer invoice references, e-way bill numbers | **(blank)** | Printed on the invoice (§14 of `docs/programme/01`); which of them CW1 wants as references |

---

## 7 · Questions for the session

1. **Charges missing from Trizel.** Fuel surcharge, receipted expenses and unloading are in the
   client's lists but have no default code (the table at the end of section 3). For each, add a code
   (an admin can; it needs a SAC and a GST rate) or name the existing code that carries it.
2. **Disbursements in CW1.** Is a disbursement (`MATHADI`, and receipted expenses if they qualify)
   posted to a recoverable (balance-sheet) ledger or to revenue, and does CW1 need it flagged as a
   disbursement?
3. **`OTHER`.** Should it map to one CW1 catch-all code, or should the lines that use it today become
   codes of their own first?
4. **Any rate other than 18 %.** Is any Broekman charge taxed at another rate, or a goods transport
   agency or reverse-charge case (1A-FIN-006 leaves these to Broekman Finance)? Trizel can hold a rate
   per code but every default is 18 %.
5. **Round-off.** The decided rule rounds the invoice total to the nearest rupee on a round-off line
   (1A-RAT-009). Which CW1 ledger takes it (section 4)?
6. **Push or batch file.** Which one does Broekman's CW1 licence allow? Broekman IT asks WiseTech for
   interface access and a CW1 test company (BRIEF 1 open point; also open in the TRZ-257 tests and the
   SIT plan).
7. **Vendor invoices.** Map section 5 now, or defer it until the vendor invoice record exists
   (TRZ-187)? Either way, which vendor cases are reverse charge?
8. **Organisation codes.** Who creates the customer and vendor organisations in CW1, and how is a new
   Trizel customer kept in step? A customer with several GSTINs will be several billing parties in
   Trizel once 1A-CUS-001 is built (the Engineering Specification had left this open, §12); is each
   a separate CW1 organisation?
9. **Place of supply.** The decided rule is the billed customer's GSTIN state against the issuing
   GSTIN (1A-FIN-005); Broekman Finance confirms it in writing before the first live invoice
   (AC-1A-FIN-005-4; the SRS gives these rules to Broekman Finance, §30 item 8). The tax codes in
   section 3 follow the confirmed rule.
10. **Invoice prefix.** Confirm in writing that the Trizel invoice and credit-note prefix is not used
    by any series in CW1 (AC-1A-FIN-003-4), and give the prefix for each issuing GSTIN and branch.
    Read Broekman's current format first (second section 8 query): if it still starts `BLIS`, it
    is Broekman's own series and over 16 characters, and must change before go-live.

---

## 8 · How the Trizel side was taken, and how to refresh it

Sources (code at `2e53508`):

- Sell-side codes, SAC, rate and disbursement flag: `public.charge_tax_attributes`, seeded by
  `seed_default_charge_tax_attributes()` in `20260823140012_dom011_charge_tax_attributes.sql`.
  Decision record: `domestic/docs/adr/ADR-011-charge-tax-attributes.md`.
- Default GST rate, supplier block, number formats and payment term: the finance settings registered
  in `domestic/packages/domain/src/finConfig.ts` (read only for this task), stored in `tenant_config`.
- Invoice and credit note amounts: `customer_invoices`, `customer_invoice_lines`
  (`20260823140014_dom013_customer_invoices.sql`), `credit_notes`, `credit_note_lines`
  (`20260823140018_dom017_credit_notes.sql`).
- Cost codes: the `lr_cost_lines_code` check in `20260823140013_dom012_lr_charge_and_cost_lines.sql`.
- What goes to CW1, the mechanism, TDS, reverse charge and accruals: BRIEF 1 · CargoWise One push
  (shared drive Trizel Delivery, 02 · Specifications), consistent with TRZ-257's acceptance tests
  (flow 03, on the unmerged branch `docs/trz-257-phase1-additions-acceptance`).
- Decided rules on tax, rounding, numbering, charge codes, vendors and branches: the requirements
  workbook v0.3 (rows listed in the header). Where it differs from the brief, it wins.
- Specifications (outside the repository): Technical Product Specification and SRS v0.1, Engineering
  Specification v0.2.

To refresh section 3 for Broekman's tenant, someone with database access (a developer, or Sai) runs
this read-only query with the tenant's account id, then updates the sheet and its date:

```sql
select charge_code, display_name, sac_code, gst_rate_pct, is_disbursement, is_active
from public.charge_tax_attributes
where account_id = '<Broekman account id>'
order by sort_order, charge_code;
```

A row with `is_active = false` is switched off and needs no mapping unless old invoices still use it.
An invoice line takes its SAC from the charge line's snapshot first, so a SAC changed on a code later
does not reach charge lines that already exist.

To read Broekman's numbering and seller identity (section 6 and question 10):

```sql
select key, value
from public.tenant_config
where account_id = '<Broekman account id>'
  and key in ('invoice.number_format', 'credit_note.number_format', 'supplier.gstin', 'supplier.state');
```

---

## 9 · Sign-off

| Role | Name | Date | Signature |
|---|---|---|---|
| Broekman Finance | | | |
| SVaaN (product) | | | |
| Arranged by (Sai) | | | |

**After signing: where the values go (TRZ-213).** Sections 3 and 5 are loaded into `cw1_charge_mappings`
(`side` `sell` for section 3, `buy` for section 5; the CW1 charge code, ledger and the two tax codes; who agreed it and
when), and sections 4 and 5's tax, receivable, round-off, credit-note, reverse-charge, TDS and payable ledgers into
`cw1_ledger_mappings` (migration `dom183`). Loading needs `reference_data.manage` (`cw1Mapping.ts`,
`createCw1MappingService`). Only when every active charge code is mapped for both tax cases does someone with
`tenant_settings.manage` set `cw1.mapping_enforced` to `true`: from then on an invoice or credit note carrying an
unmapped code cannot be finalised and says which code. `createCw1MappingService(...).unmappedActiveCodes(accountId)`
lists what is still missing.

Version history: 0.1, 2 November 2026, template prepared for the session (TRZ-251).
