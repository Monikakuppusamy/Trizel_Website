# ADR-015 · What an issued invoice's life looks like, and what a customer may see of money

**Status** Accepted for the demo build · closes `FIN-10` and the invoice-lifecycle question `ADR-014`
deferred · answers the question `ADR-013 §3` left open by name
**Date** 23 August 2026 · TRZ-FIN2, wave 5
**Supersedes nothing.** It answers three questions three earlier decisions each left standing.

---

## 1 · Context

Three lanes each stopped at the same edge and wrote down that they were stopping.

- **TRZ-FIN (wave 1)** built the invoice chain and shipped `customer_invoices.status = 'cancelled'`
  with `cancelDraft()` refusing to use it on an issued invoice: *"an issued invoice needs a credit
  note (FIN-1B, not built here)."*
- **TRZ-DOC (wave 3)** stored the rendered tax invoice at a deterministic id per LR and noted that
  *"re-invoicing an LR after a cancellation replaces the copy the customer holds"* — leaving open
  what happens between the cancellation and the replacement.
- **TRZ-RPT (wave 3)** built the Invoice Submission report and had to derive `submission_status`
  from the invoice status, because the tracker `docs/01 §15` describes had no owner. **COURIERED and
  PAID were unreachable states.** Outstanding was arithmetically correct and operationally naive:
  everything issued was outstanding in full.
- **ADR-013 §3** stated that the customer projection carries no monetary column of any kind, and that
  *"when P4 is built it introduces sell-side money and has to argue its own case then — it does not
  inherit this one."*

Four questions follow, and none of them can be answered by adding a column.

---

## 2 · An issued invoice is never cancelled. It is credited.

**Decision.** `issued → cancelled` is refused **in the database** (migration 017, `FN006`), not only
in the service. The refusal names the instrument the caller should be using.

Under section 34 of the CGST Act the tax on an issued invoice has been charged, and the only lawful
way to reduce it is a separate document referencing the original. An UPDATE would leave the recipient
holding a paper that no longer matches the supplier's books — the exact state six-year retention
exists to prevent. A rule that lives in one code path is a rule the next service, the next import or
the next fix typed into psql at midnight will not know about, so it is a trigger.

**Consequences.**

- `cancelDraft()` keeps working and keeps meaning what it meant: a draft is scratch.
- A cancelled invoice does not come back either (same trigger), so `cancelled` is terminal.
- Every correction to an issued invoice is now a `credit_notes` row with its own consecutive serial
  number series per account and financial year. Sharing the invoice counter would put gaps in the
  invoice series, which is the defect the consecutive-serial rule exists to prevent.

### 2.1 · The credit note does not re-decide the tax

`gst_type`, `place_of_supply` and the route are **copied** from the invoice, and a trigger (`FN007`)
refuses any row where they differ. Each line credits at the `gst_rate_pct` **its invoice line
carried**. Re-running `determineGst()` against today's master data could reverse IGST on a supply
that was billed CGST+SGST, which is not a rounding difference — it is money paid to the wrong
government.

Cumulative caps, across every credit note ever raised against one invoice: not more than the invoice
in total (`FN008`), and not more than was invoiced on any one line (`FN009`).

### 2.2 · It gives the blanket PO its balance back, through the ledger

Migration 014 created `spend_drawdown_ledger.direction = 'reverse'` and left it unused. This is its
user. The reversal is an **append**, never an edit of the draw, on the same `invoice.drawdown_basis`
the draw used, and capped at what that invoice actually drew (`FN005`) — so a reversal can never
restore more than was taken, and a credit note raised twice cannot inflate a PO.

An authorisation that had gone `exhausted` returns to `active` only if the reversal puts it above
zero **and** no other authorisation has since become that customer's active one.
`spend_authorisations_one_active_per_customer` is a unique index; quietly violating it is worse than
leaving the old PO exhausted and saying so, which the returned payload does
(`still_exhausted_because`).

### 2.3 · Nor is it edited or deleted: the seal (TRZ-179, dom121, added 16 Oct 2026)

Section 2 stopped one transition. `FN006` refuses `issued → cancelled`; it said nothing about
`issued → draft`, which re-opens the document, or about the amounts, the party, the number, the lines
under the header, or deletion. Measured on the base tree (`b54f197`), a seat holding only read
permissions (`lsp_viewer`) was not refused when it changed the amounts of an issued invoice or deleted
one. The protection rested on `invoiceService` and on permissions the database did not check (GAP-P16,
GAP-S11).

**Decision.** Once `customer_invoices.status = 'issued'`, a trigger refuses, for every role including
`service_role` and the table owner:

- any UPDATE of the row except `last_modified` and `irn` set once from null (`FN013`). The comparison
  is over the whole row, so a column added later is sealed by default;
- any INSERT, UPDATE or DELETE of one of its `customer_invoice_lines` (`FN013`, `FN014` for a delete),
  with the parent read `FOR SHARE` so a concurrent issue cannot interleave;
- DELETE of the invoice (`FN014`). Deleting a tenant that holds an issued invoice is refused for the
  same reason, which is intended for a tax record the business is obliged to keep.

`customer_invoices_lifecycle_guard` is unchanged and sorts first, so `issued → cancelled` still answers
`FN006`. Everything the lifecycle needs stays possible: the issue itself is an UPDATE of a *draft*, a
credit note reads the invoice and releases the LR link (`invoice_lr_links` is deliberately not sealed),
and receipts and the provision tracker are other tables. The only escape is a person with the owner's
rights running `alter table ... disable trigger` in a transaction. That is DDL, recorded only where
`log_statement` or an audit extension is set to record DDL, which this change does not configure. There is
no setting a signed-in session can switch on.

**Consequence for fixtures.** An invoice that is meant to be issued is built as a draft (it may carry its
number, date and `issued_at`, which the issued-shape check does not forbid), given its lines and links,
and issued by one UPDATE, the order `invoiceService.issue()` already follows. Four pgTAP suites, one
integration suite and two demo seeds that inserted the header already issued were reordered for this.
Two more integration suites delete issued fixtures in their teardown and now step around the seal
deliberately and narrowly (`documentService`, `ops10InvoiceCancel`).

---

## 3 · A full reversal withdraws the stored copy, and releases the LR without forgetting it

**Decision.** Issuing a credit note whose `scope = 'full'`:

1. **withdraws** the stored tax-invoice copies of that invoice — `lr_documents.withdrawn_at` is set,
   the bytes are kept;
2. **releases** the invoice's `invoice_lr_links` rather than deleting them;
3. moves the covered LRs back out of `invoiced` to the state they were in before they were billed.

A partial credit note does none of this: the invoice still stands, reduced, and the credit note is a
second document beside it — which is what the recipient's books need.

**Withdrawn, not deleted.** A tax invoice is a statutory record. Destroying the evidence of what was
sent is a worse failure than serving it to the wrong reader. What changes is *reachability*:
migration 035's `portal_document_bytes` refuses a withdrawn row and migration 037's binding trigger
will not advertise one, so the **customer** cannot download it while the carrier's own finance seat
can still see what was issued and when it was pulled. Re-rendering at the same deterministic id
clears the withdrawal, because that is a new document standing in the old one's place.

**Released, not deleted.** `013` put `unique (account_id, house_record_id)` on `invoice_lr_links` to
mean "an LR is billed at most once". Deleting the link to free the LR also deletes the invoice's
record of what it covered. The uniqueness is now partial — at most one **live** link per LR — so the
shipment is billable again and the six-year record still says which shipment it billed.

> **This is the guarantee.** A customer can never download a document for an invoice that no longer
> stands, and it is guaranteed in two independent ways: the only route from `issued` to "no longer
> stands" is a full credit note, which withdraws the copy in the same transaction; and `issued →
> cancelled` cannot happen at all. `pgTAP FN-27/28` and `WD-01..05` assert both halves, and the
> guard was made to fail on purpose before being reported green.

---

## 4 · The submission tracker records acts. It does not record opinions.

**Decision.** `provision_entries` holds **only** the acts an operator performs — `pending`,
`submitted`, `couriered`, each with its date and its reference. `PAID` and `CREDITED` are computed by
`public.provision_submission_status()` from the receipts and the credit notes. **There is no
`setStatus`, in the service or in the schema.**

The client's own brief (§15.1) proposes one flat table with a settable `submission_status` mixing the
two kinds of fact. Storing `PAID` as a settable status is how a spreadsheet AR tracker becomes
fiction: somebody marks an invoice paid, and the ledger and the tracker part company quietly.

Three further departures from the client's table, each with its reason:

| Client's §15.1 | Here | Why |
|---|---|---|
| `invoice_number`, `invoice_date`, `lr_numbers[]`, `invoice_amount` copied onto the tracker | not copied; read through `ar_provision_register` | a tracker holding its own copy of an invoice's amount is how the two start to disagree, and the tracker always loses that argument in front of a customer |
| one `payment_date` and one amount | `invoice_receipts`, append-only, one row per receipt | a single date cannot say "60% in August, the rest in October", which is the ordinary case. Partial payment is rows; a bounced cheque is a `reversal` row, never an edited one |
| four states | five: **CREDITED** is added | an invoice reversed in full is not PAID and is not PENDING, and an operator must not chase it. The client's vocabulary had no word for it because it had no credit note |

Ageing follows the client brief exactly — days from `invoice_date`, bucketed 0-30 / 31-60 / 61-90 /
90+ — and there is **one** definition of those brackets: `public.ar_ageing_bucket()`.
`public.rpt_ageing_bucket()` now delegates to it, so the tracker a finance seat opens and the report
an operator exports cannot drift into two sets of brackets.

PO utilisation sits beside every row and is **read from the append-only ledger**
(`spend_authorisation_balance_paise()`), never restated. There is one sum and three readers of it:
this register, the PO Utilisation report, and the customer's own portal.

---

## 5 · P4 · the case for sell-side money on the customer surface

ADR-013 §3 asked for this argument by name. It has four parts.

1. **It is the customer's own invoice.** Every paise in `portal_invoices` is a number Broekman has
   already printed and sent to that customer on a tax invoice under its own GSTIN. There is no
   disclosure — the customer holds the paper. What the portal adds is arithmetic the customer
   currently does by hand: what is outstanding, how old it is, how much of the blanket PO is left.
   That is the spreadsheet §15 says this platform replaces, seen from the other side.
2. **Only sell-side, and only issued.** Nothing in the three new tables is a cost, a buy rate, a
   vendor name, a margin or a gross profit; those columns are not filtered out, they do not exist.
   Only `issued` invoices are projected: a draft is Broekman's working paper.
3. **Revenue minus cost is still not derivable.** Price on its own is not margin. The customer holds
   no role on the LSP's account, so `lr_cost_lines`, `lr_charge_lines`, `customer_invoices`,
   `credit_notes`, `invoice_receipts`, `provision_entries`, `ar_provision_register` and every
   `rpt_*` relation remain empty for it — unchanged by this work, and asserted over the whole
   catalogue rather than over a list.
4. **One writer, and still three doors.** The three tables get a SELECT policy and a SELECT grant and
   nothing else, exactly like 034's four. `refresh_portal_finance()` is **INVOKER**: it writes only
   because `refresh_portal_projection()` (DEFINER) calls it, and a customer calling it directly runs
   as itself and holds no write grant. ADR-013 §4's count of security-definer functions crossing the
   customer/LSP line is unchanged at three, and `pgTAP ST-05b` asserts it.

### 5.1 · The proof moved with the claim, rather than being relaxed around it

`migrations/tests/portal_projection.test.sql` grew from 76 assertions to 105, and the two that
mattered were split rather than loosened:

| Was | Is |
|---|---|
| `ST-01` no money column on any `portal_*` relation at all | `ST-01` no **buy-side** column on any `portal_*` relation, ever · `ST-01c` the money columns that exist belong to exactly the three P4 tables, pinned by name |
| `SW-03` a customer reaches zero rows in every relation with a money column, minus four documented exceptions | `SW-03` the same, over the **buy-side** pattern, with **no new exception** · `SW-11` widened back out: the only money-carrying relations a customer can read are those four plus those three |
| — | `SW-12/13/14/15` the customer really does read its own invoice total, and every operational money table is still empty for it, each with the operator control beside it |

A `_paise` column added to `portal_shipments` fails `ST-01c` on the day it appears; a `cost` column
added anywhere in the projection fails `ST-01`. Both were **made to fail on purpose** before this
suite was reported green, which is `nerv/SESSIONS.md` rule 12.

---

## 6 · Consequences

**Accepted.** The Invoice Submission report changed meaning for invoices that have been issued and
not yet submitted: they read `PENDING`, where the old derivation said `SUBMITTED`. Issuing is not
submitting. The RPT suite's assertion was rewritten to compute the status from the five inputs rather
than to restate a mapping, and it now asserts that all six values are reachable.

**Accepted.** An invoice that was paid in full and then reversed in full is `CREDITED` and owes
nothing; the customer is in credit and is owed a refund. **Refunds are not modelled.** That is a
payments question and the tracker has no business inventing a word for it.

**Amended 21 and 22 Oct 2026 (finance audit A2 and its reviews, dom131 to dom134).** Refunds are still not modelled, and the
money no longer disappears from view. `invoice_credit_balance_paise()` (paid + credited - face, never below zero, issued
invoices only) is derived beside `invoice_outstanding_paise()`, which keeps its meaning and its floor; the AR register, the
customer portal's invoice table and the Customer Billing report carry it as `credit_balance_paise`. It is information, not a
payable. A fully credited consolidated invoice no longer holds its period slot, because a customer who may only be billed in
consolidated form could not otherwise be billed again. The uniqueness rule moved from an index to a trigger that reads the credit
notes (dom131). The slot is free only when an issued scope-full note exists AND the issued notes have credited the invoice's whole
grand total; a draft or partial note holds it. The trigger is serialised per slot by an advisory lock and refuses (FN018) above
READ COMMITTED (REPEATABLE READ, SERIALIZABLE), where it could not see a concurrent writer.

Issued credit notes are sealed (dom134) as issued invoices are (dom121): a credit note is raised as a draft, and cannot afterwards
be edited, cancelled or deleted, nor its lines touched. Because a sealed note is permanent, the draft is checked hard when it is
issued, and it is issued only if: its lines add up to its header; every line credits a line of THIS invoice at the invoice line's
own GST rate with the invoice's own tax (the rounded tax, or exactly the tax the line has left when this credit finishes the
line, which is what lets any full note that issues end on the invoice's own paisa whichever way per-line rounding fell); and its scope is full
if and only if, with the notes before it, every line of the invoice is credited to the last paisa. Before this, a hand-drafted
scope-full note crediting 100 paise released the LRs (the service releases them whenever the scope says full) and a full note with
no GST freed the slot while the GST was still owed.

KNOWN LIMIT, stated plainly, with its design fix recorded as FOLLOW-UP and not implemented. A non-final partial credit is taxed by
rounding that piece alone. If an invoice line is credited in several partial pieces at a rate where each piece rounds its tax up,
the tax credited so far can exceed the line's own tax, the remainder tax for the final full note is negative, and that note is
refused (raw 23514 credit_notes_nonneg). Such an invoice cannot be completed: no money moves wrongly (credited equals the grand
total and the customer owes nothing) but the last paise of taxable value can never be credited, the LRs stay linked and a
consolidated slot stays held. Examples: a 5-paise line at 28% with partials of 2 and 2; a 10-paise line at 18% with three partials
of 3; a 100003-paise line at IGST 18% with partials of 25003, 25003, 25003 and 24993. FOLLOW-UP: tax each partial on a cumulative
basis (round(cumulative taxable x rate) minus the tax already credited) in both the service and the check. Separately, a full note
issued before dom134 that ended a paisa short of the grand total keeps its slot held; the read-only query that finds any such
invoice is in dom131's header and in production-checks/3_credit_note_residue.sql, to be run before deploying.

THE BUSINESS CONSEQUENCE, stated plainly. After the seal no seat can correct a mistaken issued credit note; only the database
owner can, by DDL. No debit note and no supplementary invoice exists in the product. So money over-credited on a PARTIAL credit
note cannot be recovered through the product, and a wrong FULL credit note can only be answered by re-billing the shipments it
released. Building the corrector (a debit note) is the owed next step, not part of this change.

Rolling dom131 back recreates the dom013 index from its own definition and fails loudly, rolling the whole reverse back, if the
data already holds a fully credited invoice beside its replacement; in that state the only real option is to leave the migration
in place, because an issued invoice can be neither cancelled nor edited. Customer Revenue and Gross Profit now net issued credit
notes by taxable value, each into the period, customer and LR of the invoice it reverses (dom133), and the reporting projection
consumes `credit_note` events. Known limits, documented in the catalogue text: Shipment Profile's `is_invoiced` still counts an
LR whose only invoice was reversed in full, and an invoice credited to the last paisa by several PARTIAL credit notes reads
CREDITED but keeps its consolidated slot and its live LR links, because no full credit note released them (dom134 makes the last
such note a full one, so this now arises only for notes issued before dom134).

**Not accepted, and named.** No GSP is integrated, so a credit note is IRN-ready and not IRN-issued,
exactly like the invoice (ASM-08). Notification routing for `CREDIT_NOTE_ISSUED` and
`PO_CREDIT_RESTORED` exists as a payload and a `customer_id`, and no config row enables it: a
customer is not told about a credit note by this build.
