# Rate Cards

The rate card is the platform's core artifact: the agreed price list for freight between a shipper
and an LSP. Everything the invoice-audit engine does is measured against it. This doc explains what
a rate card is, its lifecycle, who does what, and the rules — in business terms, with pointers to the
code.

**Last reviewed:** 2026-12-01 (TRZ-561: lane pairs, charges and summaries are read by whoever reads their rate card, §2; before that 2026-11-30 TRZ-562: only the card's party updates a rate card, and for an LSP that is `rate_cards.manage` or an owner seat, §2 and §10; before that 2026-11-26 TRZ-560: the rate card read rule, §2 "Who reads a rate card", follows decision D9 of ADR-021 (in open PR #506); before that 2026-11-25 TRZ-338: lane totals count the charges they leave out, and say "at least" when they do, §1; the detail page's today's-rate fill is display only, §1; the percentage-charge fix is a tracked follow-up, §10; before that 2026-11-24 TRZ-524: the carrier picker and filters reach every carrier; the form offers active carriers only; before that 2026-11-16 TRZ-356: a rate-card upload keeps its file, records every card and can be resumed)

> Prerequisite: [Accounts & RBAC](./01-accounts-rbac.md) (actors, roles, relationships).
> Feature code: `apps/web/app/home/[account]/rate-cards/` (server logic in `_lib/server/`).

---

## 1. What a rate card is

A rate card is a structured, versioned price list, organised in three levels:

```
Rate Card (header: carrier, transport mode, effective dates, base currency, approval status)
  └── Lane Pair  (an origin→destination route at a given service scope)
        └── Charges  (individual line items, grouped into segments)
```

| Level | Table | Business meaning |
|-------|-------|------------------|
| **Rate card** | `rate_cards` | The agreement header: which carrier/mode, valid dates, base currency, who owns it, approval status, version. |
| **Lane pair** | `rate_card_lane_pairs` | One priced route. Keyed by **service scope**: `DOOR_TO_DOOR`, `DOOR_TO_PORT`, `PORT_TO_PORT`, `PORT_TO_DOOR` (this decides which location fields are required). Has its own temporal validity (`lane_valid_from/to`). |
| **Charge** | `rate_card_charges` | A single cost line (e.g. ocean freight, THC, documentation), grouped into a **segment**: `ORG` (origin), `PTP` (port-to-port), `DEST` (destination), `MGMT` (management). |

Pre-computed per-lane totals are stored in `rate_card_summaries` (origin/PTP/destination/management
totals + grand total), with `unconverted_charges_count`: how many charges that have an amount were left
out because they have no base-currency amount (TRZ-338, `20261126200102`). 0 means the totals are
complete; more means they are a floor. A charge with no amount would have nothing to convert and is not
counted, though `charge_amount` is `NOT NULL` today, so none is stored. The rate card detail page's **Lane Total** and **Lane Pair Total** use the same
rule (`summariseLaneInBase`): they never add an unconverted charge at 1:1, and when one is left out
they read "at least …" with a line saying how many charges are not in the total.

The detail page fills a missing base amount at **today's** rate so each charge row can show a
conversion (`fillMissingBaseCurrencyAmounts`). That figure is display only: it is marked
`base_currency_amount_is_today_rate`, and in the default **upload-time** rate mode the Lane Total does
not count it as converted (`storedConvertedBaseAmount`). So the page reads "at least" for exactly the
lanes `rate_card_summaries` counts as a floor (TRZ-338, review of #696), and still offers
*Recalculate exchange rates* for them. The **current-rate** mode converts every charge at today's
rate on purpose, and its total is complete whenever today's rates exist.

Two business rules worth knowing up front:
- **Charge segmentation is data-driven** — a charge's segment comes from the `charge_codes` catalog
  (`charge_codes.segment`), never from a numeric range. Unknown vendor charge names map to canonical
  codes via `vendor_charge_code_mappings`; charge code `9999` = "Other" fallback.
- **Currency:** each charge has its own currency plus a `base_currency_amount` (the card's base
  currency). The base amount is the figure used for roll-ups and comparison.

---

## 2. Who does what

| Actor | Role(s) | What they do with rate cards |
|-------|---------|------------------------------|
| **LSP** | `lsp_account_manager`, `lsp_owner`, `lsp_operations_manager` | Create and upload rate cards, and assign approved cards to their shipper customers without a markup. Assigning with a markup, submitting, editing or archiving a card the LSP holds (its own, one it assigned to a customer, or one it sent a customer as a vendor) is for the seats holding `rate_cards.manage` (`lsp_account_manager`) and the owner seats (`owner`, `lsp_owner`, the primary owner) only, since TRZ-562; `lsp_operations_manager`, `lsp_viewer`, the finance and field seats change no row (§10). |
| **Vendor** (LSP user inside a shipper account) | `vendor` | Upload/submit rate cards to that shipper; view own cards. |
| **Partner LSP** | `partner` | Submit rate cards into the primary LSP (start as `draft`); see only their own. |
| **Shipper** | `shipper_account_manager`, `shipper_procurement_manager` | **Approve** rate cards, run cross-vendor comparison. |
| **Customer** (shipper user inside an LSP account) | `customer` | View assigned rate cards; approve (added later). |
| **Read-only** | `member`, `*_viewer`, most others | `rate_cards.view` only. |

Permission gates: `rate_cards.create` / `.edit` / `.approve` / `.view` (and `rate_cards.manage`
for master data). Who may UPDATE a card at all is the database's rule, not the screen's (§10, TRZ-562). See the [RBAC matrix](./01-accounts-rbac.md#5-who-can-do-what-role--capability-matrix).

### Who reads a rate card

The database rule is the `rate_cards_select` policy (migration `20261127180000`, TRZ-560, tested by
`domestic/migrations/tests/plt_rate_card_read_rule.test.sql`). A rate card is read by:

1. a **partner seat** that holds its partner grant, for the cards of its **own partner relationship** (the
   partner reads the same cards through the relationship-keyed partner policies below);
2. a **staff seat** on the card's account: a role that is not an outside party's on that account (the platform
   test `trz_outside_role_on_account`). That is an owner or an LSP role, and a `shipper_*` role on a shipper
   account (the shipper's own staff). `customer`, `vendor`, `partner` and `subcontractor` are never staff, and a
   `shipper_*` seat on an LSP is an outside party there. A partner's `draft` card is not shown to staff;
3. the owner of the account the card belongs to, when that is their **personal account** (a customer's own
   copy);
4. the company named as the card's `vendor_account_id`: the personal account, or a company on which the person
   holds a staff seat (the LSP that a customer copy was made by);
5. the company that is the **vendor** of the card's `vendor_relationship_id`, for a card of that relationship's
   shipper: a vendor reads **its own submissions**, whether or not the card carries a `vendor_account_id`. A
   customer copy made from such a card keeps the relationship id but belongs to the customer's account, so it is
   not the vendor's to read.

A guest seat on a host account is not a read path to the host's cards. What each guest portal (customer,
vendor, partner, subcontractor) may read on the host is decision **D9** of ADR-021 (in open PR #506), which is
open; until it is decided the answer is nothing through the seat. The two partner policies keyed on the
relationship alone (`Partners can view their own rate cards`, `Partners can manage their own rate cards`) are
D9's too and are unchanged. PR #506's `dom185`
re-creates this policy in the older form and has to be rebased onto this rule before it merges after it.

**Lanes, charges and summaries follow the card (TRZ-561).** A lane pair, a charge and a summary are read by whoever
reads their rate card, and by no one else: each of the three tables has one read policy, which asks for the card
through `rate_cards_select` (migration `20261127200500`, tested by
`domestic/migrations/tests/plt_rate_card_children_read_rule.test.sql`). A lane's own `account_id`, which on
production is the vendor's account, is no longer a way in, and a **spot lane** is read with its card: a customer
named on a spot lane reads it only when it reads the card, which is D9's to widen. Writes are unchanged.

---

## 3. Lifecycle & states

`rate_cards.approval_status` (text CHECK): `draft → submitted → approved` (happy path), with
`rejected`, `revision_requested`, and `pending` as branches.

```
        create/upload            submit for approval        all approvers approve
 draft ───────────────▶ draft ──────────────────────▶ submitted ──────────────▶ approved
   ▲                                                      │  │                       │
   │ revision_requested (approver asks for changes) ◀─────┘  │                       │ assign to customer
   │                                                         │ rejected              ▼
   └─────────────────────────────────────────────────  rejected            per-customer copy (draft)
                                                                                    │ approve copy
 auto-reject when past effective_to (cron) ──────────▶ rejected                     ▼
                                                                              active for audit
```

- **draft** — being built (manual, upload, LSP, or partner). Editable.
- **submitted** — sent into the sequential approval chain (see §7).
- **approved** — usable: it becomes the yardstick for invoice validation and can be assigned to customers.
- **rejected / revision_requested** — an approver declined or asked for changes.
- **Expiry:** a daily cron (`auto-reject-expired-rate-cards`) rejects cards still awaiting approval
  past their `effective_to`. Approved cards simply stop matching invoices once the invoice's
  reference date falls outside the effective window.

> **Note on updating approved cards:** editing an approved card that already has assignments requires
> **versioning** (see §5), not in-place edits. There is an intentional pre-expiry update window
> (~5 days before `effective_to`) for renewing cards.

---

## 4. Creation paths

All four paths end in the same database writer (`createRateCardsInDatabase`), differing only in who
initiates and what relationship stamps the card.

| Path | Who | How | Notes |
|------|-----|-----|-------|
| **Manual entry** | LSP / vendor | Form (`rate-card-creation-form.tsx`) → `createRateCard` action | Full control over lanes/charges. |
| **CSV / XLSX upload** | LSP / vendor | Upload → parser (`rate-card-upload.ts`) → validate → `startRateCardUploadAction` | Bulk "DPWorld"-style template: forwarder, supplier code, valid dates, ports, incoterm, per-charge-code columns. Duplicate charges (same code+UoM+currency) are **summed** with a warning. Durable since TRZ-356: see below. |
| **LSP direct** | LSP | `uploadLSPRateCardAction` | No vendor relationship required; the LSP account is both shipper and vendor. Starts `draft`. |
| **Partner markup** | partner LSP | `uploadPartnerRateCardAction` | Stamped with `partner_relationship_id`; markup applied later at assignment. |

**A rate-card upload is durable (TRZ-356).** `startRateCardUploadAction` (`_lib/server/fast-upload-actions.ts`)
keeps the file in the private `rate-card-uploads` bucket (`{account_id}/{upload_id}/{file}`), records the upload in
`rate_card_uploads` and each card, with the user's preview choices, in `rate_card_upload_items`, and then builds
every card, awaited, one at a time (`runRateCardUpload`, `_lib/server/rate-card-upload-run.ts`):
- each card gets a fixed business id (`RCU-<item id>`); before every attempt any card with that id is removed, so a
  card half-built by an attempt or a cut-off run is cleared and built again, never duplicated;
- a failing card is retried up to three times; its last error is kept;
- the upload ends `completed`, `partial` or `failed` with the counts, and the page shows each card that was not built.
A run that is cut off stays `processing`. After two minutes without progress, `resumeRateCardUploadAction` (the
Resume button in the outcome view and in "Recent uploads" on the upload page) builds every card not yet built.
A resume works out the account, vendor and partner ids again for the person resuming and refuses an upload whose stored
ids are not the same, so the stored `context` carries only the review flags, never which accounts the build acts on.
The previous path built two cards in the request and the rest in a promise nobody awaited.

**Two validators** operate on uploads (don't confuse them):
- **Pre-upload data validation** (`rate-card-validation.ts`) — checks UN/LOCODE port format, currency
  (ISO-4217), incoterm, dates, and the "percentage charge must reference a base charge" rule.
  *Format errors block; not-found items become warnings* (missing ports flagged; unknown carriers
  auto-created as pending admin approval; unknown incoterms auto-created).
- **Workflow orchestration** (`rate-card-vendor-actions.ts`) — the ~1,600-line approval/versioning
  engine (this is *not* the CSV validator, despite its size).

---

## 5. Versioning & temporal validity

Two independent time concepts:

- **Card versioning.** An approved card with assignments can't be edited in place — you create a new
  **version** (chained via `parent_rate_card_id`, incrementing `version_number`, flipping the old
  `is_latest_version`). The new version starts `draft`. Changes can optionally cascade to already-
  assigned customer copies (`applyToAssignments`). Actions: `createRateCardVersionAction`,
  `checkVersioningRequiredAction`.
- **Lane temporal validity.** Each lane pair has its own `lane_valid_from`/`lane_valid_to`,
  independent of the card's `effective_from/to`. This lets one card carry lanes with different
  validity windows. A DB trigger keeps `lane_valid_to <= rate_card.effective_to`, and the card's
  effective window widens to cover its lanes. Surfaced in the coverage-timeline UI.

---

## 6. Comparison (cross-vendor, for shippers)

A shipper can compare equivalent lanes across multiple vendors' rate cards to find the cheapest
option. Core logic: `getComparableRateCards` (`rate-card-comparison.ts`).

- Matches lanes **like-for-like** by `origin-destination-containerType-containerSize-transportMode-serviceType`.
- Totals use `base_currency_amount`, with **runtime currency conversion** — a fresh charge→base
  cross-rate is recomputed via the exchange-rate service, because the stored `exchange_rate_to_base`
  is unreliable on some legacy uploads (some stored charge→USD instead of charge→base).
- Dedupes duplicate vendor/carrier entries (keeps lowest-cost carrier per vendor per lane) and only
  shows lanes with ≥2 comparable cards, cheapest first.

> **Known limitation (tech debt):** comparison across 4+ large cards can time out in production
> (~10s → silent empty result). It works reliably for 2–3 cards. Worth surfacing if a user reports an
> empty comparison.

---

## 7. Approval workflow

Rate cards go through a **sequential approver chain** (orchestrated in `rate-card-vendor-actions.ts`):

1. **Submit** (`submitRateCardForApprovalAction`) — resolves whether this is a vendor / partner /
   LSP-assigned card, records the approver list, and moves the card to `submitted`. **External**
   approvers (not team members) are emailed a **7-day magic link** (`/approve/rate-card?token=...`).
2. **Review** — each approver approves / rejects / requests revision, in sequence. Comments thread on
   the card (`rate_card_comments`).
3. **Final approval** (`processRateCardApprovalAction`) — when the last approver approves, the card
   becomes `approved` and, importantly, **re-queues any invoices that were parked in
   `pending_rate_card`** back into validation (`handleRateCardApproval`). This is the seam that ties
   rate cards to invoice audit (see [Invoice audit](./03-invoice-audit.md)).

Approver management: `updateRateCardApproversAction`, `getApproversForRateCard`,
`getPendingApprovals`. Email template: `packages/email-templates/.../rate-card-approval.email.tsx`.

---

## 8. Assignment to customers

Once approved, an LSP assigns a rate card (the "template") to specific shipper customers:

- `assignRateCardsToCustomersAction` **clones** the template into a per-customer copy: a new
  `rate_card_id`, `account_id` = the customer, `vendor_account_id` = the LSP,
  `parent_rate_card_id` = the template, approval fields reset. A row is written to
  `rate_card_customer_assignments`.
- **Partner markup** path (`assignRateCardsToCustomersWithMarkupAction`) applies per-charge or bulk
  markup (`markup_percentage` / `markup_type`) during assignment, recording markup metadata.

So each customer gets their **own copy** of the card, linked back to the template by
`parent_rate_card_id` (the same linkage versioning uses).

---

## 9. How rate cards connect to the rest of the platform

- **Invoice audit** validates each invoice line against the applicable *approved* rate card for that
  vendor/carrier/date. Approving a card **releases parked invoices** for re-validation. → see
  [Invoice audit](./03-invoice-audit.md).
- **Shipments** feed quantity into audit: for per-container (`CNTR`) charges, the expected amount is
  derived from the linked shipment's container count. → see [Shipments & PO](./04-shipments-po.md).
- **Exchange rates** (Open Exchange Rates, cached) back both comparison and audit currency math.

---

## 10. Rules & gotchas

- **Only the card's party updates it (TRZ-562, `20261130100000`).** A restrictive policy, `rate_cards_update_owning_party`,
  sits on top of the permissive update policies, so a signed-in UPDATE needs both. It admits a holder of
  `rate_cards.manage` on the card's own account (`account_id`) or the user whose personal account that is; the partner of
  a partner card; and the vendor side of a vendor card or of the account the card is held by (`vendor_account_id`). For an
  LSP that side is `rate_cards.manage`, an `owner` or `lsp_owner` seat, or the primary owner (`rate_card_party_may_edit`);
  for any other vendor account it is any member, or the personal user. Anyone else updating a card changes no row. The
  accounts on a card (`account_id`, `vendor_account_id`, `vendor_relationship_id`, `partner_relationship_id`,
  `parent_rate_card_id`) never change from a signed-in update (the TS-027 guard, `20261127150000`). The app checks no
  permission of its own for these edits, so this policy is the rule. Tests: `rate-card-update-owning-party.test.sql`.

- **Charge segment = `charge_codes.segment`**, never a numeric range.
- **`base_currency_amount` is the currency of record** for roll-ups/comparison; treat stored
  `exchange_rate_to_base` as unreliable on legacy data (comparison recomputes it).
- **A percentage charge (`uom = 'PCT'`) is summed as whatever `base_currency_amount` holds.** An upload
  first stores the raw percentage there (39 for 39%) and replaces it with the money amount only when the
  charge names its base charges (`base_charge_code_ids`) and they are found on the lane. A charge added
  or edited by hand is never replaced. Until that is fixed, a lane with an unlinked percentage charge has
  the raw percentage in its totals (`rate_card_summaries`, the Lane Total). **Tracked follow-up, its own
  PR, before the TRZ-338 sign-off** (review of #696): it changes existing totals, so it needs its own
  review and a count of the stored lanes it moves. The PO screens already leave percentage charges out
  of their totals (`04-shipments-po.md`).
- **Approved + assigned ⇒ version, don't edit.** In-place edits of approved cards with assignments
  are blocked in favour of versioning.
- **Assignment clones the card** — the customer's copy is a separate row linked by
  `parent_rate_card_id`.
- **Base currency is now NOT NULL** (migration `20260722120000`); blank base currency defaults to
  **AUD**.
- **Comparison 4+ card timeout** — known perf limitation in production.
- **Carrier and location pickers reach every entry** (TRZ-524). The carrier picker in the rate-card form and the
  carrier filter on the rate-card lists (Shipper Web and LSP Web) list every carrier (`getCarriers`,
  `getCarriersForFilter`, read with `fetchAllRows`) and search them by name or code as you type
  (`_lib/carrier-search.ts`, `_components/carrier-filter-select.tsx`). The location picker searches every location
  on the server (`searchLocations`) and shows up to 50 matches; when more match it says "Showing 50 of N matches.
  Type more to narrow the search." instead of hiding the rest. Until 23 Nov 2026 the carrier lists stopped at the first 50 A to Z, the
  picker's typed search at 20 results, and an unused location reader (`getLocations`, now removed) at 100.
  `_lib/server/__tests__/picker-full-lists.test.ts`, `_components/__tests__/carrier-pickers.test.tsx` and
  `_components/__tests__/location-search-select.test.tsx` fail if a fixed cap returns.
  **Which carriers are offered:** the form picker offers **active** carriers only, so a new card cannot be put on a
  carrier still pending review, rejected, or merged away (`merge_pending_carrier` leaves the old row `rejected` and
  repoints its cards). A card being edited still shows its own carrier, read by id whatever its status. The list
  filters offer active and pending-review carriers, because a card can sit on a carrier while it is reviewed. A
  `?carrier=` id that is not in the filter list shows "Unknown carrier" rather than "All Carriers".

---

## Key files & references

- Feature root: `apps/web/app/home/[account]/rate-cards/` (customer-facing views also under
  `customer-rates/`, `my-rate-cards/`).
- CRUD & lookups: `_lib/server/rate-card-actions.ts` (`createRateCard`, `updateRateCard`,
  `getRateCards`, `getRateCardById`, spot rates, exchange-rate recalc).
- Upload/parse: `_lib/rate-card-upload.ts`; durable upload: `_lib/server/fast-upload-actions.ts` (start, resume),
  `_lib/server/rate-card-upload-run.ts` (the run), `_lib/server/rate-card-uploads.loader.ts` (recent uploads);
  validation: `_lib/rate-card-validation.ts`; LSP upload:
  `_lib/server/lsp-rate-card-actions.ts`; partner: `partners/rate-cards/_lib/server/`.
- Approval/versioning: `_lib/server/rate-card-vendor-actions.ts`,
  `_lib/server/rate-card-versioning-actions.ts`; approval handler
  `_lib/server/rate-card-approval-handler.ts`.
- Comparison: `_lib/server/rate-card-comparison.ts`, `rate-comparison-filters.ts`; currency
  `_lib/server/exchange-rate-service.ts`.
- Tables: `rate_cards`, `rate_card_lane_pairs`, `rate_card_charges`, `rate_card_summaries`,
  `rate_card_approvals`, `rate_card_comments`, `rate_card_customer_assignments`,
  `charge_codes`, `vendor_charge_code_mappings` → see [Data model](../database/01-data-model.md).

**Related:** [Accounts & RBAC](./01-accounts-rbac.md) · [Invoice audit](./03-invoice-audit.md) ·
[Shipments & PO](./04-shipments-po.md)
