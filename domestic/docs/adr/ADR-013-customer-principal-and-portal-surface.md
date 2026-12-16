# ADR-013 · The customer principal, and the whole of the customer's reachable surface

**Status** Accepted for the demo build · implements `ADR-007` · closes `AT-CRIT-008`
**Date** 22 August 2026
**Supersedes nothing.** ADR-007 decided *that* the customer read surface is a separate read model.
This decides *what a customer is*, *what the model contains*, *who may write it*, and *what a
security reviewer is being asked to check*.

---

## 1 · Context

ADR-007 chose a separate read model over a filtered view, on the argument that "a column does not
exist" is a stronger guarantee than "a policy is still correct". That is a decision about shape. It
leaves four questions unanswered, and the portal cannot be built without answering them:

1. What **is** a customer principal in this schema?
2. How does a customer account map to `customer_relationships`?
3. What does the projection **contain**, and what is deliberately **left out**?
4. What are the **proof obligations** — what must be true, and how is it shown to be true?

---

## 2 · A customer principal is the customer side of a `customer_relationships` row

No new registry, no new identity table. The platform already models "LSP account X serves customer
account Y" in `public.customer_relationships` (platform migration `20250719000001`), and that
table's own select policy already admits **both** sides:

```sql
USING ( public.has_role_on_account(lsp_account_id) OR public.has_role_on_account(customer_account_id) )
```

So the definition is:

> **A customer principal is a session that holds a role on an account which appears as
> `customer_relationships.customer_account_id`.**

Migration `033` writes that down as `public.portal_customer_relationships()`, and every portal read
and every portal command resolves the caller through it. Three clauses:

| Clause | Why |
|---|---|
| the caller holds the customer account | `account_id = auth.uid()` for a personal account, `has_role_on_account()` for a team account |
| `customer_status = 'active'` | a suspended customer keeps no portal |
| `lsp_account_id <> customer_account_id` | §2.1 |

### 2.1 · A self-referential relationship is not a portal principal

The demo seed carries one: `DEMO-C1` was inserted with `customer_account_id` equal to the LSP's own
account, an artifact of seeding both demo customers before either had an account of its own. Without
the third clause, **every member of Broekman's team would satisfy the customer test for that row**
and would hold a customer session over their own tenant.

It is refused in the resolver rather than repaired in fixtures, because the same shape can be typed
into a real customer screen and has to be inert wherever it appears. `pgTAP FN-05/FN-06` assert it.

### 2.2 · The customer account has to be a team account

Found by writing the test against the real policies rather than against a mental model: the
platform's `customer_relationships_select_policy` resolves through `has_role_on_account()`, which is
**false for a personal account** (personal accounts carry no membership row). A customer onboarded as
a personal account therefore cannot read the row that says it is a customer, and cannot hold a
portal at all. Both the pgTAP fixtures and the demo seed give each customer a team account, which is
also what `customer_invitations` produces in production. Recorded here because it is a real
onboarding constraint, not a test detail.

### 2.3 · What the LSP session is, for contrast

`public.portal_is_lsp_staff(lsp_account_id)` — a role on the carrier's account. The two are
mutually exclusive in practice and are never both true for the same account, which is exactly why
the projection needs no filtering: **the customer holds no role on the LSP's account, so every
LSP-owned table is already empty for that session under the policies it already carries.** The
projection does not create that property. It is what allows the projection to be the customer's only
surface.

---

## 3 · What the projection contains, and what it deliberately omits

Four tables (`034`), all keyed on `account_id = customer_relationships.customer_account_id`, so the
canonical four-verb policy body from `docs/isolation-convention.md` §2 means exactly "the customer
sees its own rows" with nothing invented.

| Table | Holds |
|---|---|
| `portal_shipments` | one row per LR the customer is billed for: number, dates, status in the customer's own words, route, parties, commodity, pieces, the three weights, flight, MAWB, ETD/ATD/ETA/ATA, pickup, delivery, POD receipt |
| `portal_shipment_steps` | the six customer-facing milestones of every shipment — **present whether or not they have happened**, so a screen can show done / now / next |
| `portal_documents` | one row per document kind per shipment: what exists, and when it does not, why not |
| `portal_booking_requests` | the customer's own submissions, echoed back |

### Deliberately absent

- **cost lines, buy rates, vendor and carrier identity, gross profit, margin** — the ADR-007 subject;
- **charge lines and every monetary amount, sell-side included.** The proposal's P4 finance view
  (invoice history, outstanding, PO balance) is not in this lane's scope and no amount column
  exists here. So the claim a reviewer has to check is the simple one: *the projection carries no
  monetary column of any kind.* When P4 is built it introduces sell-side money and has to argue its
  own case then — it does not inherit this one.

### Present on purpose

Weights, including **chargeable weight**. It is the customer's own cargo, it prints on the LR and on
the invoice the customer receives, and the pre-alert already tells them. It is a billing input, not
a buy-side fact.

### No foreign key points at an operational table

`source_house_record_id`, `source_booking_id`, `customer_relationship_id` and `source_document_id`
are plain uuids. ADR-007's third argument is that PostgREST embeds declared relationships
automatically, so a FK from a customer-readable table into an LSP-owned one is a query path that
exists whether or not anyone writes the query. Referential integrity to the source is the
projector's job, which is the ordinary contract for a read model. The only foreign keys are to
`public.accounts` (the isolation column, verbatim per the convention) and between projection tables.

---

## 4 · One writer, and three doors

The projection has **exactly one writer**, and it is not the application:

- `authenticated` is granted `SELECT` and nothing else on all four tables;
- only a `SELECT` **policy** exists — `INSERT`/`UPDATE`/`DELETE` policies are *absent*, the same
  construction `domain_events` (008) uses for append-only, not `using (false)`;
- writes happen only inside `public.refresh_portal_projection()`.

This is a deliberate, documented deviation from the four-policy template in
`docs/isolation-convention.md` §2. That template is for tables an application writes; a read model
has no interactive writer, and two layers of refusal (no grant, no policy) is the strongest
available form of read-only.

Three functions cross the customer/LSP line, all `SECURITY DEFINER` with `search_path = ''`, each
beginning with the relationship check:

| Function | Why it must cross | Who it refuses |
|---|---|---|
| `refresh_portal_projection(cr_id)` | reads LSP-owned tables, writes customer-owned rows | anyone who is neither the customer nor the carrier's staff; and any self-referential relationship |
| `submit_portal_booking(cr_id, payload)` | writes `public.bookings`, owned by the LSP | anyone who is not that customer |
| `portal_document_bytes(portal_document_id)` | reads `public.lr_documents`, owned by the LSP | anyone whose projection does not contain that document row |

**Why definer and not a wider policy.** The customer holds no role on the LSP's account — that is
the property the portal exists to preserve — so something has to cross the line exactly once, in the
open, with the check in it. The alternative is to widen RLS on `bookings` and `lr_documents` so a
customer can write and read some of an LSP-owned table, which is precisely the defend-every-policy
model ADR-007 rejected. In production this work belongs to the outbox worker holding the service
role (ADR-008); these functions are its on-demand equivalent, and they let the demo API keep its own
rule that every session runs as `authenticated` with RLS in force and never as service_role.

`portal_document_bytes` is keyed on a **`portal_documents` id, not an `lr_documents` id**, so an
arbitrary document id cannot be named: an id the caller's projection does not contain resolves to
nothing.

### The booking request goes into the carrier's own inbox

`submit_portal_booking` writes `public.bookings` + `public.booking_customer_refs` — the rows WEB-OPS
already built and already converts with `CreateDraftLR` — and publishes the same `BOOKING_CREATED`
event the ops desktop publishes, with `source = 'portal'`. There is deliberately **no parallel
request table**: a portal request has to arrive in the same queue as a request phoned in, or
operations has two inboxes and one of them gets forgotten. The actor recorded on the event is the
customer, not the function's owner (`pgTAP FN-15`).

---

## 5 · Proof obligations

REQ-SEC-04 says a customer must never reach buy-side cost or gross profit **by any path**. A suite
that checks three tables by name does not test that sentence; it tests three tables. So the
obligation is discharged by a **sweep**: every table, view and materialised view in `public` —
223 relations on the current schema — is probed with `select count(*)` as a real customer session,
and the assertions are made over the sweep's results.

`migrations/tests/portal_projection.test.sql`, 76 assertions:

| Group | Obligation |
|---|---|
| `ST-01/01b` | no column of any `portal_*` relation matches the cost/vendor/margin/money pattern — catalogue-driven, so a column added later fails the test the day it is added; and the same pattern finds plenty of such columns elsewhere, so the assertion is a result and not an inert regex |
| `ST-02` | the projection declares no foreign key into anything but `accounts` and itself |
| `ST-03/04` | one SELECT policy per projection table, no write policy at all, no write grant to `authenticated` |
| `ST-05` | exactly three `SECURITY DEFINER` functions with an empty `search_path` |
| `SW-05a/b/c` | **the control**: the same probe, run as the carrier's operator, DOES see the buy-side cost row, the sell-side charge line and rows in several other relations. A scan that has never returned a hit is not evidence of absence |
| `SW-03/03b` | across every relation carrying a cost, vendor, margin or money column — more than 25 of them — a customer session reaches zero rows, except four written down with reasons (§5.1) |
| `SW-04` | across every relation carrying `account_id`, a customer session reaches zero rows belonging to any account but its own |
| `SW-06/07/08` | named for the reader: `house_records`, `lr_cost_lines`, `lr_charge_lines`, `customer_invoices`, the drawdown ledger, `dsr_rows`, `domain_events`, `outbox`, `bookings`, `master_shipments`, `pre_alerts`, dispatches, `lr_documents`, `rate_cards` — all empty |
| `XC-01…12` | cross-customer inside one tenant, in both directions, plus a signed-in user who is nobody's customer |
| `WR-01…04` | the people who read the projection cannot write it |
| `FN-01…26` | the three doors, and who each refuses |
| `PJ-01…07` | it is a projection: it lags until refreshed, and a re-billed LR **leaves** the read model rather than being filtered out of it |

### 5.1 · The four relations the sweep returned

The pattern is deliberately over-broad (`price`, `amount`, `rate_`, `_paise`, `cost`, `vendor`, …)
so that it catches what nobody thought to list. Against the real schema it returns four, and each is
written down with its reason rather than pattern-matched away:

- **`pricing_tiers`, `metered_pricing_rules`, `usage_limits`** — Trizel's own SaaS subscription price
  list, deliberately world-readable in the platform so any signed-in account can read the plan
  catalogue. Not Broekman's freight economics. `SW-09` asserts none of the three carries an
  `account_id` at all, so none of them *can* hold one tenant's commercial data — the reason is
  asserted, not taken on trust.
- **`lsp_all_customers_view`** — a `security_invoker` view over `customer_relationships`. A customer
  sees exactly the row that says it is a customer, which the platform's own policy already shows
  both sides. `SW-10b` asserts it never shows another customer of the same carrier.

`SW-11` pins the list at four. **A fifth relation appearing fails the suite on the day it appears**,
which is the property that makes an allowlist safe to keep.

---

## 6 · Consequences

**Accepted.** Write-then-project latency is real and is stated rather than hidden: `PJ-01` asserts
that before a refresh the projection still shows the old status. The demo closes the gap by
refreshing the caller's own slice on read, which is bounded and safe; production closes it with the
outbox worker.

**Accepted.** The projector is a plpgsql function rather than a view. That is also what lets it read
`house_records.picked_up_at` (migration `050`, a higher range) without breaking a clean-room build
from empty — a function body is resolved when it runs, a view body when it is created. Migration
`022` lost a clean-room run to exactly that mistake (`nerv/SESSIONS.md` rule 9).

**Not accepted, and named:** P4, the finance view, is out of scope and unbuilt. P5, notification
preferences, is unbuilt and still carries the open question in `docs/15` A.3 — customer-editable, or
ops-managed on request. The three document generators (LR, MAWB, tax invoice) do not exist; §3 says
what the portal shows instead.
