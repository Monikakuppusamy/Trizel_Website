# 06 — Platform Architecture

**Version:** 1.0 · 18 August 2026
**Status:** PROPOSED — architecture baseline
**Consolidates:** the retired system-architecture and API-contract documents, plus the security and integration sections that were duplicated across the Blueprint and the Docs Set.

**Covers:** application topology · business-rule boundary · API · events · security · integrations · reporting · deployment.
**Does not cover:** domain and data (`05`), mobile and offline (`07`).

---

## 1. Application topology

```
        WEB CLIENT              MOBILE CLIENT           CUSTOMER PORTAL
             |                        |                       |
             +------------------------+-----------------------+
                                      |
                          SHARED DOMAIN / BUSINESS RULES
                                      |
              +-----------------------+-----------------------+
              |                       |                       |
         DATABASE                  EVENTS                  STORAGE
         (RLS)                    (outbox)               (documents)
```

**Modular monolith first.** One deployable, explicit module boundaries inside it. The existing platform is already a shared application and database across four products; domestic operations becomes the fifth. That is acceptable *if* the boundaries are explicit, and dangerous if they are not.

Do not extract services in Phase 1A. Nobody on this program is staffed to run a distributed system, and the requirement does not need one.

---

## 2. The business-rule boundary — `DEC-02`, unresolved

### 2.1 The problem

`CONF-05`. The platform today is Server Components reading through RLS. **There is no general-purpose API.** The mobile stack therefore inherits nothing.

The retired API document declared the API to be the business control boundary — the layer that decides whether an LR can transition, a rate can be overridden, a PO consumed, an invoice generated. That principle is correct and must survive. The implementation is not decided, and it is entangled with `CONF-06` (Java versus TypeScript).

### 2.2 Recommended position

**Put the rules in a shared domain package, not in an API tier that only mobile calls.**

```
packages/domain/          business rules — pure, testable, no I/O
    ├── lr/               transitions, validation
    ├── rating/           rate matching, override rules
    ├── finance/          GP, GST determination, PO drawdown
    └── events/           event construction

  ↑ imported by web server actions        ↑ imported by mobile backend
```

Rationale: GP, GST and PO drawdown are the rules that must **never** diverge between web and mobile. A shared package makes divergence a compile error. A mobile-only API makes it a silent production defect discovered at a customer's month-end reconciliation.

If a separate service is genuinely required, then **the web application must call it too** — and that is a much larger number than the 120 hours currently priced.

### 2.3 Rules that must live behind the boundary, wherever it sits

The client must never be able to decide:

- whether an LR can transition to a given state
- whether a rate override is permitted, and by whom
- whether a PO can be consumed, and for how much
- whether an invoice can be generated
- whether a user can see GP or buy-side cost
- which tenant a record belongs to

### 2.4 API style, when built

**Commands, queries and events** — not one endpoint per screen, and never direct table manipulation from a client.

Commands change state and are named for the business action: `CreateLR`, `ConfirmLR`, `AssignDriver`, `CompletePickup`, `ConfirmAirportArrival`, `AssignMAWB`, `MarkDelivered`, `ReceivePOD`, `GenerateInvoice`, `ConsumePO`, `OverrideRate`.

Every command carries a client-supplied `operation_id` so that retries — which offline mobile guarantees — are idempotent. See `07` §4.

---

## 3. Event architecture

### 3.1 Current state — fragmented, not unified

`03` §5.5 lists what exists: seven cron jobs, an HMAC-verified inbound email webhook, Supabase Realtime, a shipment audit log, an invoice audit trail, Sentry and Grafana. Each is individually sound. **None of them is a spine**, and the two audit mechanisms duplicate each other.

### 3.2 Why this is not deferrable

`01` §16 requires that entering the MAWB simultaneously generates the pre-alert to customer and destination agent, feeds the DSR, and updates the portal — **with no separate data entry**. That is an event spine by definition. Without one, each output becomes its own query against operational tables, and they drift.

### 3.3 Canonical recommendation — `DEC-08`

**A transactional outbox plus one append-only `domain_events` table. No message broker in Phase 1A.**

```
Business transaction
    ├── database mutation
    └── outbox event          ← committed in the SAME transaction
                 ↓
          event processor
                 ↓
    notifications · projections · audit · integrations
```

**Why an outbox:** without it, the database commits, the application crashes, and the notification is never sent — with no record that it should have been. With it, the mutation and the intent to notify are durable together, and the event can be retried.

**Consumers:** notification dispatch · reporting projections · audit · future integrations · future AI.

**Every consumer must be idempotent.** Event `E-123` processed, retried, detected as already processed, no duplicate side effect. This is not optional once offline mobile can replay commands.

### 3.4 Where Realtime fits

Supabase Realtime is already there and is a good fit for live operational surfaces: shipment status, operations dashboard, assignment, airport updates, in-app notification.

> **Do not use Realtime as a replacement for durable event history.** It is a delivery mechanism, not a record.

---

## 4. Security architecture

### 4.1 Layers

| Layer | Mechanism |
|---|---|
| Authentication | Supabase Auth, Turnstile, OTP |
| Tenant isolation | RLS at the database layer — the primary boundary |
| Authorization | Role and permission checks in the domain layer |
| Field-level | Buy-side cost and GP restricted by persona |
| Document access | Storage policies scoped to the owning record |
| Audit | Append-only events for every material action |
| Secrets | Managed store — **not** repository files |

### 4.2 Non-negotiables

1. **RLS is a security boundary, not an optimisation.** Test cross-tenant SELECT, INSERT, UPDATE and DELETE.
2. **Every admin-client bypass site is an authorization surface.** The inventory does not exist. Build it during the repository audit.
3. **Buy-side cost must never reach a customer.** `CONF-07`. Treat customer-visible data as a **separate projection**, not a filtered view of the operational record — column-level deny or a dedicated read model.
4. **RLS tests in CI before the customer portal ships**, asserting a customer cannot reach cost or GP by any path.
5. **Mobile must not be trusted for its own role.** The device presents a session; the server resolves the persona. A driver app that asserts "I am an airport user" must fail server-side.
6. Documents inherit the access control of the record they belong to. POD photographs and GST invoices are customer-confidential and reachable from personal handsets.

### 4.3 Immediate actions

| Action | Status |
|---|---|
| Rotate the committed Gemini API key and move it to a secret store | `BLK-06` — **open** |
| Build the RLS policy inventory | Part of `BLK-02` |
| Enumerate service-role usage sites | Part of `BLK-02` |
| Enumerate storage policies | Part of `BLK-02` |

> The key is in git history. Removing the file does not remove the key. Rotation is mandatory.

### 4.4 External exposure

Broekman Information Technology certified ISO 27001 on 17 June 2025. Their supplier due diligence will request the RLS policy inventory, secret-management evidence and access-control documentation. **None currently exists.** See `02` §9 for the commercial consequence, including the unevidenced public SOC 2 Type II claim.

---

## 5. Integrations

### 5.1 Existing

Supabase · Stripe / LemonSqueezy · Resend · Open Exchange Rates · Sentry · Grafana via OTLP · Microsoft Clarity · Cloudflare Turnstile · GitHub Issues · Keystatic · Gemini 2.5 Flash.

### 5.2 Required for Broekman

| Integration | Phase 1A | Note |
|---|---|---|
| Email dispatch (pre-alert, DSR, notifications, invoices) | **Yes** | Resend already in place |
| Push notification | **Yes** | New — mobile |
| Document storage | **Yes** | Supabase Storage, extend policies |
| IRN / e-invoicing GSP | **Payload only** | `Q-11` — "IRN-ready" is a shape, not an integration. Provider undecided |
| WhatsApp Business API | **No** | Excluded. But `WHATSAPP` is in the channel enum — degrade to manual or hide the channel |
| IndiGo IDG | **No** | Excluded. Airport team enters manually; Trizel is the reference source |
| E-Way Bill OCR | **No** | Excluded. Manual entry |

### 5.3 Principle

**External integrations never manipulate core data directly.** They enter through the domain layer like any other actor, so that validation, authorization and events apply uniformly.

---

## 6. Reporting

### 6.1 Current state

Export tooling exists (`xlsx`, `exceljs`, `jspdf`). The analytics pages are stubs with no backing data. Thirteen Broekman reports are effectively new.

### 6.2 Architecture

**Reports read from projections, not from operational tables.** Operational tables are optimised for transactional correctness under RLS; report queries against them are exactly the shape that went quadratic in `03` §8.

```
domain_events → projection builders → read-optimised report tables → filter / export / schedule
```

Phase 1A can start with direct queries for the operational reports where volume is low, **provided** the projection boundary is designed in from the start so it can be swapped without changing the report surface.

### 6.3 The thirteen

Eight operational (booking register, DSR, shipment status, POD pending, invoice submission and related) and five management/financial (gross profit, customer revenue, transporter cost, PO utilisation, consolidated invoice).

> Note the go-live-criteria problem raised in `02` §8: all thirteen currently gate go-live, which converts a reporting task into a launch blocker. Recommend splitting.

---

## 7. Deployment and environments

`UNKNOWN` — environments, CI/CD, Supabase project topology, secret management and branch protection have not been inspected. Part of `BLK-02`.

**Two questions that carry schedule risk and must be answered early:**

1. **Is there a staging environment Broekman can UAT against?** The delivery approach promises sprint reviews and UAT with real shipment scenarios. That needs a non-production environment with realistic data.
2. **What is the migration and rollback path?** New schema lands alongside four live products in one database.

---

## 8. Observability

Sentry and Grafana already exist and should be extended rather than replaced.

**Add for Broekman:**
- Sync queue depth and age per device — the leading indicator of mobile trouble
- Outbox lag and failed-event count
- Command rejection rate by type
- Invoice generation failures
- PO threshold and exhaustion events

> The `03` §8 incident is the lesson: the failure was **silent**. Rate comparisons returned empty rather than erroring. Instrument for wrong-and-quiet, not just for crashed.
