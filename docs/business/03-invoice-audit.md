# Invoice Audit ("InAudit")

The reason the platform exists: **stop shippers overpaying on freight** by automatically reading every
freight invoice and checking each line against the agreed rate card. This doc covers the invoice
lifecycle, how invoices are read by AI, how they are validated, who approves them, and the rules — in
business terms, with pointers to the code.

**Last reviewed:** 2026-11-25 (Failed Invoices lists invoice mail only and follows the inbound mail permission, Retry is capped at 3, the attachment files follow the same gate, section 4; before that 2026-11-25 invoice decisions need `invoices.approve`; before that 2026-11-24 TRZ-525: there is no bulk approval, section 7; before that 2026-11-23 TRZ-523: the LSP invoice list is paged and its refresh works; TRZ-522: the shipper invoice list is paged)

> Prerequisites: [Accounts & RBAC](./01-accounts-rbac.md) and [Rate cards](./02-rate-cards.md)
> (audit measures invoices against approved rate cards).
> Feature code: `apps/web/app/home/[account]/invoices/`; AI runs in Supabase Edge Functions
> (`apps/web/supabase/functions/`).

---

## 1. What InAudit does

A freight invoice (usually a PDF) arrives from an LSP. InAudit:

1. **Reads** it with AI (Google Gemini) into structured data — header, line items, taxes, currencies,
   voyage/route, POs, containers.
2. **Validates** each line against the applicable **approved rate card** for that vendor/carrier/date.
3. **Flags discrepancies** — overcharges, undercharges, unapproved charges, exchange-rate markups.
4. Routes the invoice through **approval** (internal reviewers and/or external magic-link approvers).

The output is a per-line verdict (matched / discrepancy) plus an aggregate (matched count, total
discrepancies, potential savings) that the shipper acts on.

---

## 2. Who does what

| Actor | Role(s) | What they do |
|-------|---------|--------------|
| **Shipper finance/audit** | `owner`, `shipper_account_manager`, `shipper_finance_controller`, `shipper_auditor`, `invoice_*` | Upload invoices, review validation results, approve / dispute. |
| **Invoice processor** | `invoice_processor`, `invoice_admin` | Process/validate invoices. |
| **Invoice approver** | `invoice_approver`, `shipper_finance_controller` | Approve or dispute. |
| **LSP / vendor** | `lsp_*`, `vendor`, `customer` | Submit/create invoices (customer & LSP billing roles), view. |
| **External approver** | (not a platform user) | Approve via emailed **magic link** — no login. |

Permission gates: `invoices.view` / `.create` / `.process` / `.approve` / `.admin`. See the
[RBAC matrix](./01-accounts-rbac.md#5-who-can-do-what-role--capability-matrix).

---

## 3. Invoice lifecycle & states

`invoices.status` enum: `received → processing → extracted → validated | discrepancy_found →
approved | disputed | paid`.

```
 upload / email
      │
      ▼
  received ──(AI reads it)──▶ processing ──(extraction done)──▶ extracted
                                                                   │
                                                (validate vs rate card, batch cron / on demand)
                                                                   │
                             ┌─────────────────────────────────────┼───────────────────────┐
                             ▼                                     ▼                         ▼
                   no approved card for                       0 discrepancies         ≥1 discrepancy
                   this vendor+date                                │                        │
                        │                                          ▼                        ▼
                  (parked) pending_rate_card                   validated            discrepancy_found
                        │                                          │                        │
              card later approved ──▶ re-queued                    └────────┬───────────────┘
                                                                            ▼
                                                              user / approver action
                                                            approved · disputed · paid  (terminal)
```

- **received** — uploaded/ingested, awaiting AI reading.
- **processing** — AI extraction running.
- **extracted** — AI data captured (`extracted_data`), awaiting validation.
- **validated** — checked, no discrepancies within tolerance.
- **discrepancy_found** — one or more lines outside tolerance.
- **approved / disputed / paid** — terminal states (editing locks).
- **Edge states (written by the validator, not in the enum):** `pending_rate_card` (no approved card
  yet for this vendor — the invoice waits and is auto-re-queued when a matching card is approved) and
  `manual_review` (no usable date to pick a card).

Editability policy is centralised in `invoices/_lib/invoice-status.ts` (`EDITABLE_STATUSES` vs
`TERMINAL_STATUSES`).

---

## 4. How invoices enter the system

Two paths:

1. **Direct upload.** `uploadInvoiceFilesAction` (requires `invoices.process`) stores the file in the
   `invoices` storage bucket and inserts a row with `status='received'`. It deliberately does **not**
   call the AI immediately (avoids concurrency issues); a background job picks it up. Accepted types:
   PDF, XLS/XLSX, PNG, JPEG (10 MB max); only PDFs go through Gemini.
2. **Email ingestion (Resend inbound).** Forward an invoice to
   **`invoices+<team-slug>@<ingest-domain>`** (e.g. `invoices+lovisa@trizel.ai`). The
   `/api/email/ingest` webhook verifies the Resend/Svix signature, stores the email + attachments,
   and hands off to the email-processing cron. (The same address scheme with a `shipment` prefix
   routes to shipment ingestion — see [Shipments & PO](./04-shipments-po.md).)

   **Who can see inbound mail.** The mail, its attachment rows and the attachment files are visible
   only to seats holding `invoices.process` or `invoices.admin` (shipment mail: `shipments.manage`),
   not to every member of the account. The **Failed Invoices** tab of the invoice dashboard follows
   the same permission and lists invoice mail only: a seat without it sees an empty list, and shipment
   mail never appears there. **Retry** moves a failed invoice mail back to `processing` and is limited
   to **3 retries per mail**, with a 60-second wait after the last change; beyond that the API answers
   429 with a plain message. Nobody signed in can delete a mail or an attachment. See
   [Data model](../database/01-data-model.md#inbound-mail-access).

---

## 5. AI extraction (Google Gemini)

- **Model:** `gemini-2.5-flash`, called via **raw REST — no SDK, and no OCR library.** Runs in Deno
  **Supabase Edge Functions**: `process-invoice` (uploads) and `process-incoming-emails` (email).
- **One shared prompt** (`_shared/invoice-extraction-prompt.ts`) so both flows extract identically.
- **BYOK:** an account can supply its own Gemini key (`ai_provider_api_keys`, encrypted); otherwise a
  platform key is used. Token usage is metered per invoice into `ai_token_usage`.

**What is extracted (enhanced extraction):**
- Header: invoice number, invoice/BOL/booking dates, due date (only if explicit — never inferred from
  "Net 30"), carrier, origin/destination, total (tax-inclusive), currency.
- Vendor: name, ABN, GST number, address.
- Line items: charge code (4-digit), description, quantity, rate, amount, tax info, per-line currency
  + converted amount + exchange rate.
- Tax breakdown, voyage details (vessel/voyage/HAWB/MAWB/HBL/MBL), route info (ports + location
  codes + dates + service scope), purchase orders, containers (ISO 6346 number, seal, type, size).

The prompt spends most of its length on an **anti-duplication rule** — not turning a tax/VAT summary
section into phantom line-item charges (with a worked Polish KSeF example).

After extraction the pipeline enriches foreign-currency lines with FX, persists relational
`invoice_line_items`, and **matches the vendor** (by tax ID, then fuzzy name, then LSP relationship)
to set `vendor_account_id` — which validation needs.

---

## 6. Validation — how a line is checked against the rate card

Service: `createRateValidationService` (`@kit/team-accounts`), entry `validateInvoice`.

1. **Pick the rate card(s)** — approved, active cards where `vendor_account_id` = the invoice's
   vendor, optionally matching carrier, and whose effective window contains the invoice's reference
   date (`bol_date || invoice_date`). No card → invoice parked as `pending_rate_card`.
2. **Match each line:** translate the vendor's charge code to the canonical code (via
   `vendor_charge_code_mappings`) → infer the segment (ORG/PTP/DEST/MGMT) → filter lane pairs to those
   with a matching charge + route → pick the lane by precedence (spot > shorter validity > newest).
3. **Compute the expected amount (UoM-aware):** for per-container charges (`CNTR`) the quantity comes
   from the **linked shipment's container count**; for `BL`/`SHPT` from the linked shipment count;
   otherwise the line quantity. `expected = (base amount) × quantity`.
4. **Apply tolerance:** default **5% or $10, "whichever greater"** (configurable per vendor/account).
   Within tolerance → **matched**; outside → **discrepancy** (`overcharge` / `undercharge`).
5. **Exchange-rate check:** if the invoice's FX rate exceeds the rate card's, flag
   `exchange_rate_markup`.
6. **Unmatched charges:** a translated charge not present in the card → `unapproved_charge`.

Results persist to `invoice_validation_results` (aggregate) and `line_item_validations` (per line),
with structured, human-readable match notes. The invoice is promoted `extracted → validated` or
`discrepancy_found`. Discrepancy types: `rate_mismatch`, `quantity_mismatch`, `service_mismatch`,
`surcharge_mismatch`, `currency_mismatch`.

> **Important:** the validator **reads `extracted_data.line_items` (the AI JSON)** and is
> **read-only** on the relational `invoice_line_items` table — it only writes validation-result
> tables. Editing extracted line items is a separate user action.

---

## 7. Approvals

Invoices route to approvers, who may be internal team members or external parties:

- **Create request** (`createApprovalRequestAction` → RPC `create_approval_request`), with a purpose
  (`discrepancy_resolution`, `invoice_approval`, `status_change`).
- **Internal** approvers act inside the app. **External** approvers get an emailed **magic link**
  (`/approve?token=...`), respond without logging in, and their response is processed by
  `/api/approve` against the token (expiry-checked). Approval statuses: pending / approved / rejected
  / cancelled.
- **One invoice at a time.** Approve for payment, dispute and mark as paid are on the invoice's detail
  page. There is **no bulk approval** (TRZ-525): the shipper dashboard's *Bulk Approve* button and its
  tick boxes reported "N invoices approved successfully" and changed nothing, and the invoice list's
  *Select all* tick box offered *Bulk Approve* and *Bulk Export* buttons that did nothing. All of them
  were removed. Bulk approval comes back only as its own task, through the same checks as a single
  approval.

---

## 8. Background processing (automation)

- **Extraction batch:** the `process-pending-invoices` edge function drains `received` invoices and
  invokes `process-invoice` for each (also triggerable manually from the UI / a server action).
- **Validation batch:** the Vercel cron **`/api/cron/validate-invoices`** (daily 16:00, batch 50)
  pulls pending validations, runs the service, promotes status, and sends email + in-app
  notifications. Failures retry with backoff (5 min → 30 min → 2 h, then permanent).
- **Email batch:** the cron **`/api/cron/process-emails`** (every 2 h) runs Gemini on inbound
  invoice attachments. Each run takes up to 5 mails in `processing`, oldest first, with at most 2
  per account on the first pass so one tenant's backlog cannot fill the batch.

See [Infra / DevOps](../infra/01-devops.md) for cron registration.

---

## 9. Rules & gotchas

- **Default tolerance = 5% or $10, whichever greater** — overridable per vendor
  (`vendor_tolerance_overrides`) or per account (`rate_matching_rules`).
- **`pending_rate_card` invoices auto-release** when a matching rate card is approved (the
  rate-card ↔ audit seam).
- **Terminal states lock editing** (`approved` / `disputed` / `paid`).
- **Decisions need `invoices.approve`.** Setting an invoice to `approved`, `disputed` or `paid`, moving it out of
  `approved` or `paid`, and changing `approval_status` (approve or reject) need `invoices.approve` or `invoices.admin`
  on the account, or its ownership (`can_approve_invoices`). The database enforces it for every signed-in update
  (`guard_invoice_decision`, 20261125090000), as do `approve_invoice`, `reject_invoice` and `dispute_invoice`; the
  server actions check first, and the invoice page shows the decision buttons only to those who hold it. Reopening a
  disputed invoice also allows `invoices.process`.
- **The shipper's "All Invoices" list shows every invoice, 25 to a page, newest first** (TRZ-522). It is read a page
  at a time with the total counted in the database (`getInvoiceListPage` in `invoices/_lib/server/invoice-queries.ts`),
  and the count above the list shows that total. Until 23 Nov 2026 the list was the dashboard's "recent 10" preview:
  a shipper with more than ten invoices could not see the rest. The search box and the filters still work on the
  page shown, as they did on the ten rows before.
- **The LSP's invoice list shows every invoice it may see, 25 to a page** (TRZ-523): the invoices with a task
  assigned to the LSP or its user, and the invoices of its linked shippers (active vendor relationship) that the
  user may read. RLS decides that second set: `invoices_vendor_view` lets the user read an invoice whose
  `vendor_account_id` is any account they belong to, and `invoices_select` every invoice of an account they have a
  role on. So an LSP user sees the invoices the LSP billed, not a shipper's invoices from other vendors, unless the
  same user also belongs to that shipper (or to another LSP that billed it); then those show in this list too.
  Invoices with open tasks come first, then the newest. The page is in the address (`?page=2`), and the refresh
  button reloads the list and the summary cards on the page shown. Until 23 Nov 2026 the page did not load for a signed-in LSP user at all (the tasks
  read used a filter PostgREST refuses, and both reads asked for `currency_code` and `carrier_name`, which `invoices`
  does not have); behind that it showed at most 50 invoices, and the refresh button did nothing. The task-status
  filter still works on the page shown.
- **Latent issues flagged during review** (verify before relying on either — captured here so they
  aren't lost):
  - The `get_pending_validations` queue predicate lists `processing`/`pending_rate_card` but not
    `extracted`, while extraction now writes `extracted` and the cron promotes `WHERE status='extracted'`
    — extracted invoices may reach validation only via the on-extraction fire-and-forget path or
    user-triggered re-validation. Worth confirming after the Plan 50-18 status change.
  - Both edge functions fire-and-forget a `POST .../functions/v1/validate-invoice`, but **no
    `validate-invoice` edge function exists** — this call is vestigial; real validation runs via the
    Next.js cron/service.

---

## Key files & references

- Feature root: `apps/web/app/home/[account]/invoices/` (actions in `_lib/server/`, status policy in
  `_lib/invoice-status.ts`, enhanced-extraction schema in `_lib/schemas/`).
- AI extraction: `apps/web/supabase/functions/process-invoice/`, `process-incoming-emails/`,
  `process-pending-invoices/`, shared prompt `_shared/invoice-extraction-prompt.ts`.
- Validation: `packages/features/team-accounts/src/server/services/rate-validation.service.ts`
  (+ `lane-precedence.service.ts`, `tolerance.utils.ts`).
- Email ingestion: `apps/web/app/api/email/ingest/route.ts`; domain rules
  `apps/web/lib/env/email-domain.ts`.
- Approvals: `invoices/_lib/server/approval-actions.ts`, `apps/web/app/api/approve/route.ts`.
- Crons: `apps/web/app/api/cron/validate-invoices/`, `process-emails/`.
- Tables: `invoices`, `invoice_line_items`, `invoice_validation_results`, `line_item_validations`,
  `invoice_approval_requests`, `invoice_audit_trail`, `incoming_emails`, `ai_token_usage` → see
  [Data model](../database/01-data-model.md).

**Related:** [Rate cards](./02-rate-cards.md) · [Shipments & PO](./04-shipments-po.md) ·
[Accounts & RBAC](./01-accounts-rbac.md)
