# ADR-012 · Where a domestic rate lives, and which one wins when several match

**Status** Accepted for the demo build (TRZ-COM lane, migrations `015_rate_catalogue.sql`, `016_lr_line_rate_provenance.sql`, since
renamed to `20260823140016_dom015_…` and `20260823140017_dom016_…` — ADR-016)
**Date** 22 August 2026
**Closes** `AT-COM-008` (the migration), `AT-COM-009` (the resolver), `AT-COM-010` (auto-application), `AT-COM-012`/`AT-COM-013` (the buy side)
**Builds on** `docs/rate-card-delta-spec.md` (`AT-COM-007`, DONE), which read the deployed schema table by table. Two of its recommendations are departed from below, and why is stated.

## Context

The Malvin → Broekman proposal promises, for the sell side: *"agreed rates with each customer,
stored per mode and lane in the Rate Card module. When a shipment is created, charges
auto-populate from the rate card. No manual calculation"*, and the same shape for vendor buy
rates. `docs/15` rows 3 and 4 recorded both as **NOT STARTED**: an operator typed every line of
`lr_charge_lines` and `lr_cost_lines` by hand, and gross profit was therefore computed from
numbers a person had entered rather than from rates anyone had agreed.

The delta spec established what already exists: `rate_cards` + `rate_card_lane_pairs` +
`rate_card_charges` + `rate_card_weight_brackets`, five of eight rate-line dimensions reusable,
and three genuinely new — customer linkage, wildcard lanes, and a rate-application basis.

## Decision

**One new catalogue of five tables, owned by the domestic build, joined to the platform's own by
optional FK rather than by extension.** Nothing in `public.rate_cards` or
`public.rate_card_weight_brackets` is altered.

| Table | Holds |
|---|---|
| `customer_rate_cards` | the agreed card: customer × mode × validity window, `platform_rate_card_id` optional |
| `customer_rate_lines` | charge code × lane (either endpoint null = wildcard) × basis × validity |
| `partner_vendors` | the partner network: the four `docs/01` §10 categories (**`other` removed by migration 078**, see the note below) |
| `vendor_rates` | a vendor's contracted buy rate, producing a `cost_code` `lr_cost_lines` already accepts |
| `domestic_rate_weight_brackets` | the weight slabs, one table with exactly one parent (sell line **or** buy rate) |

Plus one enum, `domestic_rate_basis` = `per_kg | per_shipment | per_house_bill | slab | percentage`.

Migration 016 gives `lr_cost_lines` the `is_auto_rated` / `override_reason` / `rate_source` /
`vendor_id` provenance the FIN lane gave the sell side, and turns `docs/01` §9 step 6 — *"the
override must be logged"* — into a CHECK on **both** line tables.

### Two departures from the delta spec, and why

**1 · The card header is ours, not `public.rate_cards`.** The spec's §3.4 shape reuses the
platform header and adds `customer_id` to it. That means `ALTER TABLE public.rate_cards`, which
`BLK-05` forbids (the declarative `schemas/` directory already drifts from production on that
table worse than on any other, so a later `supabase db diff` would emit `DROP COLUMN` against it).
The same finding is what produced ADR-011's extension-table pattern for `charge_tax_attributes`.
The platform header is also the wrong shape on its own terms: it belongs to a **vendor account**
and is assigned to customer **accounts** through `rate_card_customer_assignments`, a marketplace
model in which each customer is itself a tenant. Broekman's customers are rows in
`customer_relationships` — the same rows `house_records.billing_customer_id` and
`spend_authorisations.customer_id` already point at. `platform_rate_card_id` is the join for the
day Malvin decides the two catalogues should converge.

**2 · The weight brackets are a new table, not a re-pointed `rate_card_weight_brackets`.** The
spec allowed either ("an implementation choice for the build task"). Re-pointing means making
`charge_id` nullable on a platform table and adding a column to it — the same prohibition. The new
table costs one `create table`; the mechanism, the open-ended top slab and the minimum-charge
override all carry across unchanged.

### The precedence rules · what `docs/01` §9 does not say

Step 2 of the doc's auto-application logic is *"match route on origin/destination, treating null
as wildcard"*. It does not say what happens when **several** lines match one charge code — an
exact lane and a wildcard, two overlapping validity windows, two cards for the same customer. Left
unstated, a resolver picks whichever row the query returned first, and a customer is billed at a
rate nobody agreed, silently. The order is therefore explicit, and tested:

1. **Lane specificity, descending.** Both endpoints named beats one beats neither. An origin-only
   line and a destination-only line are equally specific: there is no principled reason why "from
   Chennai to anywhere" should beat "to Delhi from anywhere", so they do not separate here.
2. **Validity narrowness, ascending.** The shorter window wins — a rate agreed for one month is a
   deliberate exception to one agreed for a year. An open-ended window is infinitely wide. For a
   sell line the window is the **intersection** of the card's and the line's.
3. **Later `effective_from` wins.** The documented tie-break: between two equally specific,
   equally wide agreements, the more recent is the renegotiation of the older.
4. **Anything still tied is an error naming both candidates.** `AmbiguousRateError` carries both
   ids and both labels, surfaces as a `409`, and writes nothing.

Weight slabs follow the same discipline: intervals are **half-open** `[from, to)` so that 45.0 kg
belongs to exactly one slab (IATA labels like `+45` mean "45 and above", so the lower bound must
be inclusive and the upper therefore exclusive); a weight outside every slab is an error naming
the weight; two overlapping slabs are an error naming both.

### Three permission tiers

| Act | Permissions | Reason |
|---|---|---|
| **Apply** an approved rate | `shipments.view` · `shipments.manage` · `invoices.create` · `invoices.admin` | widest: it cannot invent a number, only write what an approved card already says |
| **Set** a card or a vendor | `rate_cards.create` · `rate_cards.edit` · `rate_cards.manage` (vendors: `vendors.manage` · `partners.manage`) | narrower: this is where a price is decided |
| **Override** a priced line | `shipments.manage` · `invoices.create` · `invoices.admin` | narrowest: this overrides a decided price, and must carry a reason |

> **Superseded in part, 18 Oct 2026 (CR-36, TRZ-195, dom127).** Applying no longer admits `shipments.view`:
> it needs `shipments.manage`, `invoices.create` or `invoices.admin`, because the database cannot tell an
> applied line from a typed one. Previewing a rate, which writes nothing, keeps the wider set. The Override
> row above is also out of date: the code asserts `rate_cards.edit` · `rate_cards.manage` · `invoices.admin`
> · `invoices.process` (`OVERRIDE_PERMISSIONS`). The table is kept as the record of the original decision.

## Consequences

**Accepted:**

- **Two rate catalogues exist**, as two charge catalogues already do (ADR-011). A domestic rate is
  invisible to the platform's rate-card screens and vice versa.
- **A minimum charge is emitted as one unit at the minimum**, not as "n kg at a rate that does not
  multiply out". `chargeLineService.validateChargeLines()` refuses a line whose amount is not
  quantity × rate without a logged override, and `invoiceService` refuses to generate an invoice
  containing one — so a minimum-charge line written the naive way would be unbillable. It also
  reads the way a freight invoice actually prints a minimum.
- **Auto-application at LR creation is non-fatal.** An ambiguous card, a weight outside every slab
  or an unconfigured charge code is reported on the command result and leaves the LR unpriced;
  it does not refuse the shipment. `POST /com/lrs/:id/apply-rate-card` raises the same conditions
  as `409`s for whoever maintains the card. The goods are already on the dock; a pricing
  misconfiguration is finance's problem, not the operator's.
- **A charge code a human has spoken for is never re-applied.** Re-rating preserves any line that
  is hand-typed or overridden, and names it in `preserved`. Without this rule, re-rating an LR
  after an override added a *second* line for the same charge code — the customer billed twice for
  freight. That defect existed for one run of the integration suite.
- **`percentage` is limited to one level.** A percentage of a percentage is refused rather than
  resolved in some arbitrary pass order.

**Q-06 is not decided here.** The chargeable weight is an input, resolved on the server from the
LR's own facts and the tenant's configured `volumetric_divisor.*` (migration 004); no divisor is
written in any file this lane added. Every rating result names the `weight_basis` it used
(`chargeable_weight` when the airport or airline step has already written one, otherwise
`airline_confirmed` → `airport` → `gross_actual` → `declared`), so when Broekman answers Q-06 the
answer lands as configuration and an explicit re-rate, not as archaeology. A draft LR is priced on
its declared weight and re-rated with `replace: true` once a real weight exists.

**Revisit when:** D-GIT lands and the real repository can be changed. The right question for
Malvin then is whether `rate_cards` should gain a `customer_id` and a domestic lane shape
outright — a platform decision, not ours to take unilaterally, and the same posture ADR-011 takes.

## Evidence

- Schema · `apps/web/supabase/migrations/20260823140016_dom015_rate_catalogue.sql`,
  `20260823140017_dom016_lr_line_rate_provenance.sql`.
- Isolation and constraints · `migrations/tests/com_rate_isolation.test.sql` (46/46): four-verb
  policies and tenant-leading indexes on all five tables, the basis-shape CHECK, the one-parent
  bracket rule, the exact-duplicate index, and the override CHECK on both line tables.
- Confidentiality · `migrations/tests/com_buyside_confidentiality.test.sql` (21/21) +
  `packages/domain/tests/buySideConfidentiality.test.ts` (10): `CONF-07` / `REQ-SEC-04`.
- Precedence · `packages/domain/tests/rateResolver.test.ts` (34), pure, one test per rule plus one
  proving each rule does *not* decide beyond its remit.
- End to end · `packages/domain/tests/rateCardService.integration.test.ts` (24) and
  `comRoutes.integration.test.ts` (11): a draft LR created over HTTP priced itself at
  `184 kg × ₹64.00 = ₹1,177.60` freight from the `+100` slab of the exact `MAA→DEL` line, plus
  pickup, a minimum-charge handling line and the Mathadi disbursement, with no amount typed; the
  buy side resolved to `₹754.40 + ₹400.00 + ₹450.00`; GP `₹4,782.00` at `37.58 %`, from
  `rate_line:` and `vendor_rate:` provenance on every line.

---

## Amendment · 23 Aug 2026 · the fifth category is removed (AT-COM-004, migrations 078-079)

`partner_vendors.category` shipped here as a TEXT column with a CHECK of **five** values: the four
`docs/01` §10 categories plus `other`, reading that section's trailing *"and other service
providers"* as a fifth bucket. `AT-COM-004` says **exactly four**, and names them:

> Write migration adding vendor category enum with exactly the four specified categories
> (airline, pickup_transporter, delivery_transporter, interbranch_provider) plus validity window
> columns (valid_from/valid_to) to the existing vendor... table, with RLS per the verified pattern
> — `nerv/nerv-atomic-register.csv`, row `AT-COM-004`

Migration 078 makes it the enum `public.vendor_category` with those four and no fifth. Migration
079 adds the partner's own `valid_from` / `valid_to`, which until now only its RATES had.

**What this costs, stated rather than tidied away.** Broekman can no longer file a vendor that is
none of the four — a customs broker, a warehouse, a packing contractor. Zero rows use `other`
today, so nothing was discarded, and migration 078 refuses to run at all if any environment does
carry one rather than quietly dropping it. But *"and other service providers"* is in the client's
own requirement baseline, and the register is SVaaN's reading of it. **Which of the two is the
contract is a founder question for the conversation with Nagi**, alongside the 13-vs-8 report
count. If the answer is five, the change is one migration adding a label to an enum we own; if the
answer is four, this is already the shape.

**The labels keep this ADR's spelling** (`pickup_transport`, `delivery_transport`, `interbranch`)
rather than the register's (`pickup_transporter`, `delivery_transporter`, `interbranch_provider`).
They denote the same four. The register's own table name, `vendor_relationships`, was already
superseded by `partner_vendors` when this ADR was written, so its identifiers were never the
load-bearing part — the SET OF FOUR is — and three of them are now the seed, the API query
parameter, the admin tab keys and two vitest assertions.

## Amendment · 17 Nov 2026 · six categories (OQ-043, TRZ-072, migration 187)

The question above was answered by the requirements workbook v0.3, sheet 11, **OQ-043**: six fixed
categories, as a frozen list — airline, pickup transporter, delivery transporter, interbranch,
destination agent or partner, airport terminal or CFS handling. Migration 187 adds the last two to
`public.vendor_category` as `destination_agent` and `terminal_handling`, appended in OQ-043's order
and spelled the way the first four are. There is still no catch-all: `other` stays refused, and a
seventh category needs a migration. `VENDOR_CATEGORIES` in `rateCardService.ts` carries the same six,
and `tests/vendorCategories.test.ts` rebuilds the enum from the migrations and fails when the code
and the migrations disagree or leave the six. No existing vendor changes: each already carries one of
the first four.
