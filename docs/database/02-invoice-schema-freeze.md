# Invoice schema freeze record (FIN-07 · AT-FIN-034)

**Status:** frozen pending the first live invoice issued to Broekman.
**Last reviewed:** 2026-10-18 (TRZ-180: the write gate on `invoice_number_counters`, `dom126`; before that TRZ-179: the issued-invoice seal, `dom121`, and the write gates, `dom122`)

---

## 0. What this is, and what it is not

This is the in-repo artefact that the external decision register's **DEC-10** entry should cite by
path. The decision register itself (`docs/08` in this document's terms) lives **outside this
repository**, in the programme folder — see `HANDOFF.md` line 89 and `ONBOARDING.md` §8. This file
cannot close DEC-10 by itself; it is the evidence DEC-10 points at when the founder ratifies it. See
§5 for the entry block ready to paste into that register.

The frozen surface is the customer (AR) invoice domain built in `domestic/` (migrations `dom013` and
`dom017`, module FIN-07/FIN-08) plus the two output shapes it produces: the print model and the IRN
payload. The platform's own `public.invoices` (AP email-extraction, InAudit) is a different table and
is **not** in scope here — see [`01-data-model.md`](./01-data-model.md) §1 "Invoices / Audit".

---

## 1. The frozen tables

Source of truth: `apps/web/supabase/migrations/20260823140014_dom013_customer_invoices.sql` (tables
created) and `apps/web/supabase/migrations/20260823140018_dom017_credit_notes.sql` lines 452–462
(the `invoice_lr_links` amendment). Money is integer paise throughout; tax per line is computed by
the domain service via `determineGst()` from the LR's origin/destination state (docs/01 §13.1).

### 1.1 `public.customer_invoices`

Header row: one draft or issued AR invoice, either **individual** (one LR) or **consolidated** (many
LRs of one customer, one period, one origin/destination pair).

| Column | Type | Notes |
|---|---|---|
| `id` | `uuid` PK | `default extensions.uuid_generate_v4()` |
| `account_id` | `uuid` NOT NULL | FK `accounts(id)` cascade |
| `kind` | `public.invoice_type` NOT NULL | `individual` \| `consolidated` |
| `status` | `public.customer_invoice_status` NOT NULL, default `draft` | `draft` \| `issued` \| `cancelled` |
| `invoice_number` | `text` | assigned at issue, from `invoice.number_format` |
| `financial_year` | `text` | Indian FY, e.g. `'2026-27'` (April–March) |
| `invoice_date` | `date` | set at issue, IST calendar date |
| `billing_customer_id` | `uuid` NOT NULL | FK `customer_relationships(id)` |
| `period_start` / `period_end` | `date` | consolidated only |
| `origin_state` / `destination_state` | `text` NOT NULL | route the GST split was decided on |
| `place_of_supply` | `text` NOT NULL | = destination state under the route rule (docs/01 §13.1) |
| `gst_type` | `public.gst_type` NOT NULL | `cgst_sgst` \| `igst` |
| `spend_authorisation_id` | `uuid` | FK `spend_authorisations(id)` |
| `po_reference` | `text` | snapshot of the PO number printed on the invoice |
| `currency` | `char(3)` NOT NULL, default `'INR'` | |
| `taxable_paise` | `bigint` NOT NULL, default 0 | sum of non-disbursement lines |
| `disbursement_paise` | `bigint` NOT NULL, default 0 | pass-through lines, 0% GST (Mathadi) |
| `cgst_paise` / `sgst_paise` / `igst_paise` | `bigint` NOT NULL, default 0 | |
| `total_tax_paise` | `bigint` NOT NULL, default 0 | |
| `grand_total_paise` | `bigint` NOT NULL, default 0 | |
| `total_in_words` | `text` | |
| `irn` | `text` | **null until a GSP is integrated** (ASM-08) |
| `correlation_id` | `uuid` | ties one generate/issue's events together |
| `issued_at` | `timestamptz` | |
| `issued_by` | `uuid` | FK `auth.users(id)` — **do not** add `ON DELETE SET NULL`, see constraint below |
| `cancelled_at` | `timestamptz` | |
| `cancel_reason` | `text` | |
| `notes` | `text` | |
| `created_by` | `uuid` | FK `auth.users(id)` |
| `created_at` / `last_modified` | `timestamptz` NOT NULL, default `now()` | |

**CHECK constraints:**
- `customer_invoices_inr_only` — `currency = 'INR'`.
- `customer_invoices_period_shape` — consolidated requires both `period_start`/`period_end` (end ≥
  start); individual requires both null.
- `customer_invoices_issued_shape` — `status <> 'issued'` OR (`invoice_number`, `invoice_date`,
  `issued_at` all set).
- `customer_invoices_totals_tie` — `total_tax_paise = cgst + sgst + igst`, and
  `grand_total_paise = taxable + disbursement + total_tax`.
- `customer_invoices_gst_type_split` — `igst` type requires `cgst = sgst = 0`; `cgst_sgst` type
  requires `igst = 0`.
- **Triggers on this table** (none is shown in the column table above):
  - `customer_invoices_lifecycle_guard` (`dom017`, `FN006`) refuses `issued → cancelled`, and a cancelled
    invoice coming back, in the database and not only in the service. See ADR-015 §2.
  - `customer_invoices_seal_guard` and `customer_invoices_seal_guard_delete` (`dom121`, TRZ-179) SEAL an issued
    invoice: once `status = 'issued'`, any UPDATE other than `last_modified` and `irn` set once from null is
    refused (`FN013`, and the message names the columns), and DELETE is refused (`FN014`). It applies to every
    role including `service_role` and the table owner. The comparison is over the whole row, so a column added
    later is sealed by default. The lifecycle guard sorts first, so `issued → cancelled` still answers `FN006`.
    A correction to an issued invoice is a credit note. See ADR-015 §2.3.
  - `provision_entry_for_issued_invoice` (`dom018`) creates the submission tracker row when a row becomes
    issued, as the seat that issues it.
  - `customer_invoices_withdraw_on_cancel` (`dom017`) withdraws stored document copies of a cancelled draft.

**Indexes:**
- `customer_invoices_account_status_idx` on `(account_id, status, created_at)`.
- `customer_invoices_account_customer_idx` on `(account_id, billing_customer_id, created_at)`.
- `customer_invoices_account_number_uq` — unique `(account_id, invoice_number)` where
  `invoice_number is not null`.
- `customer_invoices_one_consolidated_per_period` — unique `(account_id, billing_customer_id,
  period_start, period_end, origin_state, destination_state)` where `kind = 'consolidated' and status
  <> 'cancelled'`: one live consolidated invoice per billing party, period and place of supply.

**RLS policy pattern (all four operations):** `account_id = (select auth.uid()) or
public.has_role_on_account(account_id)`. Same pattern on all four tables in this record — see
[`01-data-model.md`](./01-data-model.md) §4 for the platform-wide convention this follows.

**Write gates (`dom122`, TRZ-179):** on top of that tenant policy, `customer_invoices`,
`customer_invoice_lines` and `invoice_lr_links` carry three **restrictive** policies each
(`<table>_write_gate_insert`, `_update`, `_delete`, `to authenticated`) that require the caller to hold
`invoices.create` or `invoices.admin` on the account, the permissions `invoiceService.CREATE_PERMISSIONS`
asserts. Before them, a seat holding only read permissions could write these tables, because the tenant
policy asks only for membership. `invoice_number_counters` is gated by `dom126` (TRZ-180), see §1.4.

### 1.2 `public.customer_invoice_lines`

One row per invoiced charge line, tax split per line.

| Column | Type | Notes |
|---|---|---|
| `id` | `uuid` PK | |
| `account_id` | `uuid` NOT NULL | FK `accounts(id)` cascade |
| `customer_invoice_id` | `uuid` NOT NULL | FK `customer_invoices(id)` cascade |
| `house_record_id` | `uuid` NOT NULL | FK `house_records(id)` — the LR this line bills |
| `lr_charge_line_id` | `uuid` | FK `lr_charge_lines(id)`, nullable |
| `line_no` | `int` NOT NULL | unique with `customer_invoice_id` |
| `charge_code` | `text` NOT NULL | |
| `description` | `text` NOT NULL | |
| `sac_code` | `text` | docs/01 §13.2; null only for a disbursement |
| `quantity` | `numeric(12,3)` NOT NULL, default 1 | |
| `unit` | `text` NOT NULL, default `'SHIPMENT'` | |
| `rate_paise` | `bigint` NOT NULL | |
| `taxable_paise` | `bigint` NOT NULL | the line amount (pass-through amount for a disbursement) |
| `is_disbursement` | `boolean` NOT NULL, default `false` | |
| `gst_rate_pct` | `numeric(5,2)` NOT NULL | the rate applied to THIS line at generation time |
| `cgst_paise` / `sgst_paise` / `igst_paise` | `bigint` NOT NULL, default 0 | |
| `line_total_paise` | `bigint` NOT NULL | |
| `created_at` | `timestamptz` NOT NULL, default `now()` | |

**CHECK constraints:**
- `disbursement_zero_gst` — `not is_disbursement or gst_rate_pct = 0` (docs/05 §6.4, Mathadi).
- `customer_invoice_lines_disbursement_zero_tax` — a disbursement line carries no CGST/SGST/IGST.
- `customer_invoice_lines_taxable_needs_sac` — `is_disbursement or sac_code is not null`.
- `customer_invoice_lines_total_tie` — `line_total_paise = taxable + cgst + sgst + igst`.
- `customer_invoice_lines_nonneg` — `taxable`, `cgst`, `sgst`, `igst`, `rate_paise` all ≥ 0, and
  `quantity > 0`.
- `unique (customer_invoice_id, line_no)`.

**Indexes:**
- `customer_invoice_lines_account_invoice_idx` on `(account_id, customer_invoice_id, line_no)`.
- `customer_invoice_lines_account_lr_idx` on `(account_id, house_record_id)`.

**RLS policy pattern:** identical to §1.1, including the `dom122` write gate. The lines of an
**issued** invoice are sealed by `customer_invoice_lines_seal_guard` (`dom121`): a line cannot be added,
changed, moved to or from another invoice, or deleted (`FN013`, `FN014` for a delete). Lines of a draft
and of a cancelled invoice are not sealed.

### 1.3 `public.invoice_lr_links`

Which LRs an invoice covers. As created in `dom013`: `unique (customer_invoice_id,
house_record_id)` and `unique (account_id, house_record_id)` — an LR could be on at most one live
invoice, ever, full stop.

**`dom017` amended this shape** (migration lines 440–462) so a full credit note can free the LR to be
re-billed **without deleting the invoice's record of what it originally covered** — a statutory
document with a six-year retention requirement must keep its shipment list even after the LR is
released.

| Column | Type | Notes |
|---|---|---|
| `id` | `uuid` PK | |
| `account_id` | `uuid` NOT NULL | FK `accounts(id)` cascade |
| `customer_invoice_id` | `uuid` NOT NULL | FK `customer_invoices(id)` cascade |
| `house_record_id` | `uuid` NOT NULL | FK `house_records(id)` |
| `created_at` | `timestamptz` NOT NULL, default `now()` | |
| `released_at` | `timestamptz` | **added in `dom017`.** Set when a FULL credit note reverses the invoice. The row is never deleted — the invoice keeps its shipment list; only the uniqueness constraint below changes. |
| `release_reason` | `text` | **added in `dom017`.** |

**Constraint history (change-control example already in the schema):**
1. `dom013` original: `unique (account_id, house_record_id)` — plain, total.
2. `dom017` **dropped** `invoice_lr_links_account_id_house_record_id_key` and **replaced** it with a
   partial unique index `invoice_lr_links_one_live_per_lr` on `(account_id, house_record_id) where
   released_at is null` — at most one **live** link per LR, any number of released ones behind it.
3. `dom017` also added a plain index `invoice_lr_links_account_lr_all_idx` on `(account_id,
   house_record_id)` for the now-necessary "all links, live or released" lookups.

This is the model instance of §4's rule: the row still carries `unique (customer_invoice_id,
house_record_id)` from `dom013`, unchanged.

**Indexes:** `invoice_lr_links_account_invoice_idx` on `(account_id, customer_invoice_id)`, plus the
two above.

**RLS policy pattern:** identical to §1.1, including the `dom122` write gate. These rows are **not sealed**
when the invoice is issued, on purpose: a full credit note UPDATES them (`released_at`, `release_reason`).
Protecting them from deletion by a seat that holds the invoice permissions would need a column-level rule of
its own and is not done.

### 1.4 `public.invoice_number_counters`

Per-account, per-Indian-financial-year sequence behind `invoice.number_format`.

| Column | Type | Notes |
|---|---|---|
| `account_id` | `uuid` NOT NULL | FK `accounts(id)` cascade, part of PK |
| `financial_year` | `text` NOT NULL | part of PK, e.g. `'2026-27'` |
| `last_seq` | `int` NOT NULL, default 0 | |
| `last_modified` | `timestamptz` NOT NULL, default `now()` | |

PK: `(account_id, financial_year)`. No other constraints or secondary indexes.

**RLS policy pattern:** identical to §1.1, including a write gate (`dom126`, TRZ-180): three restrictive
policies (`invoice_number_counters_write_gate_insert`, `_update`, `_delete`, `to authenticated`) that require
`invoices.create` or `invoices.admin` on the account, the pair `invoiceService.issue` asserts before it calls the
function below. Before them any member of the account, a read-only seat included, could write the counter.

**`public.next_invoice_seq(p_account_id uuid, p_financial_year text) returns integer`** — the atomic
"next number" function. `security invoker`, `set search_path = ''`, so RLS applies: a caller can only bump
their own account's counter, and since `dom126` only a caller who holds `invoices.create` or `invoices.admin`
on it (the function is one upsert, so the INSERT and the UPDATE policy both have to admit the seat). `insert ... on conflict (account_id, financial_year) do update
set last_seq = last_seq + 1 ... returning last_seq`, bumped inside the issue transaction under a row
lock, so issued numbers are gapless per financial year.

---

## 2. The print model

Built by `invoiceService.printModel(accountId, invoiceId)` in
`domestic/packages/domain/src/invoiceService.ts` (function at line 524, doc comment lines 520–523).
Returns a JSON object tagged `schema: 'trizel.customer_invoice.print/1'` (set at line 657) — every
mandatory field of docs/01 §14 plus an IRN-ready payload. **Missing data is reported in `warnings`,
never invented** (the doc comment's own rule, enforced throughout: see the `warnings.push(...)` calls
at lines 613–638 for supplier/recipient/route/MAWB/E-Way-Bill/IRN/PO gaps).

Top-level shape (as returned, lines 656–686):

| Key | Contents |
|---|---|
| `schema` | the literal string `'trizel.customer_invoice.print/1'` |
| `invoice` | id, number, kind, status, date, financial year, period (consolidated only), currency, gst_type, origin/destination state, `place_of_supply` (name + GST state code), `irn` (value/status/label/gsp), po_reference, spend_authorisation_id, correlation_id, issued_at, total_in_words |
| `supplier` | legal_name, gstin, pan, cin, lut_number, address, city, pin, state, state_code, email, bank_details — read from `financeConfig()` (`FIN_KEYS.supplier*`) |
| `recipient` | name, customer_code, gstin, pan, billing_address, city, pin, state, state_code, registration_type, invoice_format, finance_contact_email — read from `public.customer_tax_identities` (behind format CHECKs, see the `AT-COM-001` comment at lines 538–547) and `public.customer_contacts` |
| `shipments` | one entry per LR covered (joined through `invoice_lr_links`): lr_id, lr_number, mode, mawb_number, flight_number, origin/destination state, consignor/consignee (name/address/gstin), chargeable_weight_kg, sfr_number, customer_invoice_numbers[], e_way_bill_numbers[], picked_up_at/delivered_at/pod_received_at |
| `lines` | one entry per `customer_invoice_lines` row, plus a `display` sub-object with rupee-formatted strings |
| `tax_summary` | lines grouped by `sac_code \| gst_rate_pct` (or `DISBURSEMENT`), taxable/cgst/sgst/igst subtotals |
| `totals` | taxable, disbursement, cgst, sgst, igst, total_tax, grand_total (paise + rupee-formatted `display`), `in_words` |
| `irn_payload` | see §3 |
| `assumptions` | ASM-05, ASM-06, ASM-08 and the route-based GST-split rule, stated in-line |
| `warnings` | every gap found while assembling the model above, human-readable |

**Rendering path.** The print model is a pure data function; nothing in `invoiceService.ts` produces
markup. Rendering is `packages/domain/src/documentRender.ts` → `documentService.ts`, per
`domestic/docs/adr/ADR-014-document-generation.md`: **HTML built for A4 print** (`@page { size: A4
portrait }`, `print-color-adjust: exact`), not a PDF library or a headless-browser toolchain — "the
browser is the PDF writer" (ADR-014 Decision 1). Consequences worth carrying into this freeze: the
platform does not hold a byte-identical PDF (ADR-014 "What this costs, stated"), and every generated
document carries a placeholder banner while `tenant_config.supplier.identifiers_verified` is false
(ADR-014 Decision 5) — see this record's §4 note on that banner. A draft invoice's print model may be
previewed but is never stored as a document (ADR-014 Decision 3, "A draft invoice is never stored").

---

## 3. The IRN payload

Built inline in `printModel()`, `domestic/packages/domain/src/invoiceService.ts` lines 640–654, and
returned as `irn_payload` at line 678. Shape is **NIC e-invoice v1.1**:

```
Version, TranDtls { TaxSch, SupTyp, RegRev, IgstOnIntra }
DocDtls { Typ, No, Dt }
SellerDtls { Gstin, LglNm, Addr1, Loc, Pin, Stcd }
BuyerDtls  { Gstin, LglNm, Pos, Addr1, Loc, Pin, Stcd }
ItemList[] { SlNo, PrdDesc, IsServc, HsnCd, Qty, Unit, UnitPrice, TotAmt, Discount,
             AssAmt, GstRt, IgstAmt, CgstAmt, SgstAmt, TotItemVal }
ValDtls { AssVal, CgstVal, SgstVal, IgstVal, OthChrg, TotInvVal }
```

`ItemList` excludes disbursement lines (`lines.filter((l) => !l.is_disbursement)`, line 646) — a
Mathadi pass-through carries no GST and is not an "item" in the e-invoice sense.

**This is explicitly IRN-ready only. No GSP is wired (ASM-08).** `customer_invoices.irn` stays `NULL`
until a GSP integration exists, and `printModel()` emits a standing warning —
`` `IRN pending GSP (gst.gsp = ${gsp}, ASM-08)` `` (line 637) — on every invoice until then. There is
no code path in this repository today that submits `irn_payload` anywhere or writes a returned IRN
back onto `customer_invoices.irn`; the field and the payload exist so that the day a GSP is
integrated, the shape is already right.

---

## 4. Change-control rule

**The four tables in §1, the print-model shape `trizel.customer_invoice.print/1` (§2), and the IRN
payload shape (§3) are frozen pending the first live invoice issued to Broekman.**

Any change to any of them — a new column, a changed CHECK, a new index, a changed RLS policy, a field
added to or removed from the print model, or a field changed in the IRN payload — requires:

1. A new, dated, hand-written migration (never a generated `supabase db diff` — see the root
   `CLAUDE.md` and `domestic/docs/CLEANROOM.md` on why the declarative `schemas/` mirror is stale and
   a diff against it would emit destructive statements against real data).
2. Review against `domestic/docs/adr/ADR-014-document-generation.md` (rendering, document identity,
   the placeholder-GSTIN banner) and `domestic/docs/adr/ADR-015-invoice-lifecycle-and-the-customer-
   finance-view.md` (issued-is-immutable, credit notes, the `invoice_lr_links` release model this
   freeze record documents in §1.3).
3. An update to **this file** and to [`01-data-model.md`](./01-data-model.md) **in the same PR** —
   this record does not yet have a §1 in that file even though the FIN module has been in
   `domestic/` since `dom013`; that gap should close alongside the first change made against this
   freeze, not be carried forward again.
4. Keeping the placeholder-registration-number banner intact (ADR-014 Decision 5) until Broekman's
   real GSTIN, PAN and CIN arrive — the swap point is `ASM-11` in `docs/14` (external programme
   folder, see §0) — and never inventing those values in the interim.
5. Not weakening the `auth.users` foreign keys on `customer_invoices.issued_by` / `created_by` (no
   `ON DELETE SET NULL` or similar) without the founder/accountant decision tracked in the external
   `docs/08` — see the root `CLAUDE.md` hard constraint this freeze inherits: erasing who issued a
   statutory tax invoice conflicts with the six-year retention rule.

A change that does not touch statutory shape — e.g. an index tuned for a slow query, a comment, a
non-breaking additive column with a safe default that nothing in §1–§3 currently reads — is still a
migration under rule 1–3 above, but does not by itself require re-litigating this freeze; use
judgement and, if in doubt, treat it as in scope.

---

## 5. DEC-10 entry (ready for the founder to ratify)

The authoritative decision register is `docs/08-decision-register.md` in the external programme
folder (`HANDOFF.md` line 89, `ONBOARDING.md` §8) — **not** a file in this repository. The entry
below is drafted here so it can be pasted there verbatim; ratifying it there is what closes DEC-10.

> **DEC-10 · Invoice schema freeze**
> **Date:** 2026-09-03
> **Decision:** The customer-invoice AR schema (`customer_invoices`, `customer_invoice_lines`,
> `invoice_lr_links`, `invoice_number_counters`), the print-model shape
> (`trizel.customer_invoice.print/1`) and the IRN payload shape (NIC e-invoice v1.1) are frozen
> pending the first live invoice issued to Broekman. Any change requires a new dated migration,
> review against ADR-014 and ADR-015, and an update to
> `docs/database/02-invoice-schema-freeze.md` and `docs/database/01-data-model.md` in the same PR.
> **Evidence:** `docs/database/02-invoice-schema-freeze.md` (this repository, `domestic/phase-1a`).
> **Ratified by:** _____________________ (founder) **Date:** _____________
