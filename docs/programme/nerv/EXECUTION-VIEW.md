# NERV EXECUTION VIEW — TRIZEL x BROEKMAN — PRODUCTION DELIVERY

**Generated from `nerv-tree.json`. Do not hand-edit — edit the dataset and re-run `build.py`.**

Mission journey: `CURRENT STATE -> ENGINEERING -> INTEGRATION -> TESTING -> UAT -> APPROVAL -> DEPLOYMENT -> STORE RELEASE -> GO-LIVE -> HYPERCARE -> HANDOVER`

276 executable items · 3,817 estimated hours · 161 on the critical path

Flags: `[CP]` critical path · `[EXT]` external dependency · `[GAP]` requirement gap

---

## G01 — Access & Requirement Closure

**Owner:** Program Director · **Gates:** M0 (Project Baseline Approved) · **Priority:** P0 · **28 items · 86h**

*Repo access, signed scope, entity decisions, and the 15 human questions answered*

- **T-0100** `TASK` Secure repository and database access for SVaaN engineers — *Program Director* · P0 [CP/EXT]
  - Accept: Named SVaaN engineers can clone the repo and read a non-prod database
  - Lead time: Unknown — 1 to 14 days
  - Docs required: NDA (signed pre-CEO), access request listing named engineers
  - **T-0101** `SUBTASK` Draft the written access request — *Program Director* · P0 [CP]
    - Accept: Request names engineers, scope (repo + non-prod DB + migrations + CI), and reason
    - **T-0102** `MICROTASK` List the named engineers requiring access — *Program Director* · P0
      - Accept: Names, roles, and which access level each needs
    - **T-0103** `MICROTASK` State the five artefacts required — *Solution Architect* · P0
      - Accept: Repo, migrations, RLS policies, CI config, non-prod DB — each justified
  - **T-0104** `SUBTASK` Escalate if no response within 48 hours — *Founder* · P0 [CP/EXT]
    - Accept: Either access granted or a documented refusal
    - Depends: T-0101
  - **T-0105** `SUBTASK` Record the answer as a decision-log entry — *Program Director* · P0
    - Accept: docs/08 section 5 updated with grant or refusal and date
    - Depends: T-0100
- **T-0110** `TASK` Close the signed scope baseline — *Program Director* · P0 [CP/EXT]
  - Accept: A countersigned scope document exists with a price and a date
  - Lead time: Unknown
  - Docs required: Re-scoped effort estimate, filled investment table
  - **T-0111** `SUBTASK` Identify which Suresh holds signing authority — *Founder* · P0 [CP/GAP]
    - Accept: One named person with title confirmed. Three candidates must not be collapsed
  - **T-0112** `SUBTASK` Re-scope the 414 Java hours as TypeScript work — *Solution Architect* · P0
    - Accept: Mobile backend re-estimated on the shared-domain-package approach
    - Depends: DEC-02
  - **T-0113** `SUBTASK` Fill the investment table — *Founder* · P0
    - Accept: Subscription, included volume, overflow rate, implementation fee all populated
    - Depends: T-0112
  - **T-0114** `SUBTASK` Agree the reduced Phase 1A scope that fits the date — *Program Director* · P0 [CP/EXT]
    - Accept: Client has accepted the documented cut lines or moved the date
    - Depends: T-0112
  - **T-0115** `SUBTASK` Resolve the IP and reusable-platform boundary — *Founder* · P0 [EXT]
    - Accept: Written framework: what SVaaN owns, licences, or is paid for per tenant
- **T-0120** `TASK` Answer the 15 human questions — *Product Owner* · P0 [CP]
  - Accept: Every Q-01..Q-15 has a written answer from its named owner, or a recorded assumption
  - **T-0121** `SUBTASK` Run a domain workshop with Broekman operations — *Product Owner* · P0 [EXT]
    - Accept: Q-04, Q-05, Q-06, Q-12 answered in the operator's own words
    - **T-0122** `MICROTASK` Define what an LR is in BLIS terminology — *Broekman Operations* · P0 [CP/GAP]
      - Accept: One LR = per consignor-consignee pair, per booking, or per vehicle — chosen and written
    - **T-0123** `MICROTASK` Confirm whether an LR can span multiple master shipments — *Broekman Operations* · P0 [CP/GAP]
      - Accept: Yes/no. If yes, part-load and reroute behaviour specified
    - **T-0124** `MICROTASK` Establish the authoritative billing weight — *Broekman Operations* · P0 [CP/GAP]
      - Accept: Booked, driver, airport, or airline-confirmed — one wins, and variance handling defined
    - **T-0125** `MICROTASK` Define the offline conflict outcome in operator language — *Broekman Operations* · P1
      - Accept: Driver 412kg vs airport 430kg: who wins, who is told, what the operator sees
  - **T-0126** `SUBTASK` Run a finance workshop with Broekman accounts — *Product Owner* · P0 [EXT]
    - Accept: Q-07 to Q-11 answered
    - **T-0127** `MICROTASK` Define when revenue becomes final and how late costs are handled — *Broekman Finance* · P0 [CP/GAP]
      - Accept: GP restates, or provision-and-true-up. One chosen
    - **T-0128** `MICROTASK` Define what consumes a Finance PO — *Broekman Finance* · P0 [CP/GAP]
      - Accept: Invoice issued / accepted / paid. Plus credit-note and dispute treatment
    - **T-0129** `MICROTASK` Define the invoice trigger and who may pull it — *Broekman Finance* · P0 [GAP]
      - Accept: Trigger event named. Consolidated-invoice rule per customer defined
    - **T-0130** `MICROTASK` Define PO exhaustion behaviour for operations — *Broekman Finance* · P0 [GAP]
      - Accept: Hard block or warning. Scope blocks invoicing and is silent on operations
    - **T-0131** `MICROTASK` Choose the GSP for IRN, or confirm payload-only for 1A — *Broekman Finance* · P1 [EXT]
      - Accept: Provider named or payload-only accepted in writing
      - Lead time: Procurement dependent
- **T-0140** `TASK` Confirm Broekman device and MDM model — *Mobile Lead* · P0 [CP/EXT]
  - Accept: Company-issued+enrollable, or BYOD. Determines G25 path
  - Depends: T-0100
- **T-0141** `TASK` Surface the group CargoWise stakeholder position — *Founder* · P0 [EXT]
  - Accept: Named stakeholder and their explicit position on this replacement
- **T-0142** `TASK` Resolve the public SOC 2 Type II claim — *Founder* · P0 [EXT]
  - Accept: Claim evidenced with a dated CPA report, or removed from trizel.ai
- **T-0143** `TASK` Confirm Broekman AEO status and notification obligation — *Broekman Business Owner* · P1 [EXT]
  - Accept: AEO tier confirmed. If held, 14-day notification plan exists for the system change

---

## G02 — Repository & Architecture Readiness

**Owner:** Solution Architect · **Gates:** M1 (Ground Truth Established) · **Priority:** P0 · **23 items · 219h**

*The forensic audit that has never been run. Converts every ASSUMED to VERIFIED*

- **T-0200** `TASK` Run the current-state forensic repository audit — *Solution Architect* · P0 [CP]
  - Accept: Every claim in docs/03 is VERIFIED or corrected. docs/04 re-run and no longer RED
  - Depends: T-0100
  - **T-0201** `SUBTASK` Inventory the repository structure — *Solution Architect* · P0 [CP]
    - Accept: Monorepo layout, packages, module boundaries, route inventory, API inventory, server actions, edge functions, cron jobs
  - **T-0202** `SUBTASK` Inventory the actual database schema — *Database Engineer* · P0 [CP]
    - Accept: Live schema dumped. Tables, FKs, indexes, triggers, functions, views, enums documented
    - **T-0203** `MICROTASK` Determine the actual isolation column and its RLS helpers — *Database Engineer* · P0 [CP]
      - Accept: Column name confirmed. Helper functions read. Answers DEC-01
    - **T-0204** `MICROTASK` Resolve the duplicate schema generation — *Database Engineer* · P0 [CP]
      - Accept: Live definition proven. Superseded file archived or deleted. No ambiguity remains
    - **T-0205** `MICROTASK` Determine which lane generation is canonical — *Database Engineer* · P1
      - Accept: Legacy FK form vs LOCODE-string form — one named canonical for new work
    - **T-0206** `MICROTASK` Verify whether air weight-break pricing exists — *Backend Lead* · P0
      - Accept: Confirmed present and usable for domestic air, or confirmed absent
  - **T-0207** `SUBTASK` Build the RLS policy inventory — *Security* · P0 [CP]
    - Accept: Every table: has policy / no policy / relies on admin bypass. Complete, no gaps
    - **T-0208** `MICROTASK` Enumerate every admin-client bypass site — *Security* · P0
      - Accept: Each site listed with whether it performs its own authorization check
    - **T-0209** `MICROTASK` Enumerate storage bucket policies — *Security* · P0
      - Accept: Every bucket and its access rule documented
  - **T-0210** `SUBTASK` Measure the test coverage baseline — *QA Lead* · P1
    - Accept: Unit, integration, E2E coverage measured. RLS tests and migration tests present or absent
  - **T-0211** `SUBTASK` Document the deployment topology — *DevOps* · P0 [CP]
    - Accept: Environments, CI/CD, Supabase projects, secrets, branch protection, monitoring. Staging existence answered
  - **T-0212** `SUBTASK` Re-derive the reuse percentages from real code — *Solution Architect* · P0 [CP]
    - Accept: Each percentage in docs/02 replaced with a measured figure and a stated method
    - Depends: T-0201,T-0202
  - **T-0213** `SUBTASK` Obtain data migration source samples — *Database Engineer* · P1 [EXT]
    - Accept: Real customer, rate, vendor and open-shipment files in hand. Volume and quality assessed
- **T-0220** `TASK` Rotate the committed Gemini credential — *Security* · P0 [CP]
  - Accept: Old key revoked at provider. New key in secret store. History exposure documented
  - **T-0221** `SUBTASK` Revoke the exposed key at Google — *Security* · P0 [CP]
    - Accept: Key no longer authenticates
  - **T-0222** `SUBTASK` Issue a replacement key into a secret store — *DevOps* · P0
    - Accept: New key resolves at runtime from secrets, not from a repo file
    - Depends: T-0221
  - **T-0223** `SUBTASK` Remove the credential file from the working tree — *Security* · P0
    - Accept: File removed and gitignored. History exposure accepted and recorded
    - Depends: T-0222
- **T-0230** `TASK` Write the seven critical ADRs — *Solution Architect* · P0 [CP]
  - Accept: DEC-01,03,07,08 written with rationale. DEC-02,04,05,06 already decided and recorded
  - Depends: T-0200
  - **T-0231** `SUBTASK` ADR: isolation column and multi-tenancy — *Solution Architect* · P0 [CP]
    - Accept: Column chosen, RLS approach stated, migration implication documented
    - Depends: T-0203
  - **T-0232** `SUBTASK` ADR: shipment model strategy — *Solution Architect* · P0 [CP]
    - Accept: Parallel aggregate confirmed with an explicit no-touch list of ocean tables
  - **T-0233** `SUBTASK` ADR: customer data projection — *Security* · P0
    - Accept: Projection or column-deny chosen. Test strategy for buy-side leakage defined
  - **T-0234** `SUBTASK` ADR: domain event model — *Solution Architect* · P0 [CP]
    - Accept: Outbox + domain_events shape defined. Consumer contract stated. Idempotency rule stated

---

## G03 — Product & UX Definition

**Owner:** Product Owner · **Gates:** M4 (Core Platform Ready) · **Priority:** P1 · **7 items · 100h**

*Screens, copy, field-ops ergonomics, notification content*

- **T-0300** `TASK` Define the operations portal screen inventory — *Product Owner* · P1
  - Accept: Every ops screen listed with fields, actions and states
- **T-0301** `TASK` Design the LR desktop form — *UX/UI* · P0 [CP]
  - Accept: All 9 field sections laid out with validation and status affordances
  - Depends: T-0122
- **T-0302** `TASK` Design the three mobile field flows — *UX/UI* · P0 [CP]
  - Accept: Driver, airport, delivery flows. Large targets, sunlight-readable, one action per screen, glove-usable
  - **T-0303** `SUBTASK` Design the sync-state indicator and pending queue view — *UX/UI* · P0
    - Accept: Online/offline/syncing always visible. Pending count and per-item state legible
  - **T-0304** `SUBTASK` Design the rejected-command resolution screen — *UX/UI* · P0
    - Accept: Operator sees what was attempted, current state, and the action to take
    - Depends: DEC-06
- **T-0305** `TASK` Write notification and document copy — *Product Owner* · P2
  - Accept: Pre-alert, DSR, all notification templates, invoice labels — reviewed and approved by Broekman
- **T-0306** `TASK` Design the customer portal — *UX/UI* · P1
  - Accept: Booking, tracking, documents, finance view. No surface exposes cost or GP
  - Depends: DEC-07

---

## G04 — Core Database & Domain Foundation

**Owner:** Database Engineer · **Gates:** M3 (Schema Ready) · **Priority:** P0 · **17 items · 186h**

*Isolation column, schema blueprint, migrations, RLS, reference data*

- **T-0400** `TASK` Write the schema blueprint against real tables — *Solution Architect* · P0 [CP]
  - Accept: Every new and extended table specified: columns, types, isolation column, FKs, constraints, enums, indexes, RLS, migration order
  - Depends: T-0202,T-0231
  - **T-0401** `SUBTASK` Specify the domestic operational tables — *Database Engineer* · P0 [CP]
    - Accept: Booking, master shipment, LR, transport leg, cargo, packages, customer refs, vehicle, driver, assignment
  - **T-0402** `SUBTASK` Specify the financial tables — *Database Engineer* · P0 [CP]
    - Accept: Sell charges, buy costs, spend authorisation, drawdown ledger, customer invoice, invoice lines
  - **T-0403** `SUBTASK` Specify the event and sync tables — *Database Engineer* · P0
    - Accept: domain_events, outbox, sync operations, device registry
    - Depends: T-0234
  - **T-0404** `SUBTASK` Define tenant-leading index strategy for every new table — *Database Engineer* · P0 [CP]
    - Accept: Every high-volume table has an explicit (isolation, created_at, id) index. No bare status indexes
- **T-0410** `TASK` Apply migrations to development — *Database Engineer* · P0 [CP]
  - Accept: All migrations applied. Each independently reversible. Rollback tested
  - Depends: T-0400,T-0204
  - **T-0411** `SUBTASK` Write RLS policies for every new table — *Security* · P0 [CP]
    - Accept: Every new table has a policy. None relies on admin bypass
    - **T-0412** `MICROTASK` Write cross-tenant RLS tests — *QA Lead* · P0 [CP]
      - Accept: SELECT, INSERT, UPDATE, DELETE all proven to fail across tenants for every new table
    - **T-0413** `MICROTASK` Write buy-side denial tests — *QA Lead* · P0 [CP]
      - Accept: A customer role cannot reach cost or GP columns by any query path
      - Depends: T-0233
  - **T-0414** `SUBTASK` Establish the domestic module boundary — *Backend Lead* · P1
    - Accept: Domestic domain isolated in the monorepo with explicit imports. No accidental coupling to ocean or InAudit
- **T-0420** `TASK` Extend reference data for domestic operations — *Backend Lead* · P0
  - Accept: Airports, cities, states, SAC codes, domestic charge codes, transport modes AIR_A2A and AIR_D2D loaded
  - Depends: T-0205
  - **T-0421** `SUBTASK` Load Indian airport and city reference data — *Database Engineer* · P1
    - Accept: All domestic airports Broekman operates plus origin/destination cities and states
  - **T-0422** `SUBTASK` Load SAC codes with charge-code mapping — *Backend Lead* · P0 [CP]
    - Accept: 996531, 996532, 996763 mapped per charge code. MATHADI flagged as zero-GST disbursement
    - Depends: A-10
  - **T-0423** `SUBTASK` Add transport modes and volumetric divisors — *Backend Lead* · P1
    - Accept: Five modes present. Divisors 6000/6000/5000/4000/28000x4/1000000 configured, not hardcoded
- **T-0430** `TASK` Implement RBAC for domestic operational roles — *Backend Lead* · P0 [CP]
  - Accept: Driver, airport team, delivery team, accounts, management roles exist with distinct permissions
  - **T-0431** `SUBTASK` Define the permission matrix — *Solution Architect* · P0
    - Accept: Every role x every action. GP and cost visibility explicitly per role
  - **T-0432** `SUBTASK` Implement server-side persona resolution for field roles — *Backend Lead* · P0 [CP]
    - Accept: Server resolves persona from session. A client asserting a role is rejected

---

## G05 — Customer & Commercial Management

**Owner:** Backend Lead · **Gates:** M4 (Core Platform Ready) · **Priority:** P1 · **4 items · 50h**

*Customer, vendor, partner extension. GSTIN/PAN. Contacts*

- **T-0500** `TASK` Extend the customer domain — *Backend Lead* · P1
  - Accept: GSTIN, PAN, billing address, state of supply, contacts, notification recipients on the existing customer entity
  - **T-0501** `SUBTASK` Add billing-customer distinction from consignor — *Backend Lead* · P0 [CP]
    - Accept: An LR can be billed to a party that is not the consignor
    - Depends: T-0122
- **T-0502** `TASK` Extend the vendor and partner network — *Backend Lead* · P1
  - Accept: Airline, pickup transporter, delivery transporter, interbranch provider categories with validity windows
- **T-0503** `TASK` Build vendor onboarding workflow — *Broekman Operations* · P2 [EXT]
  - Accept: Broekman's real vendors loaded with contracted buy rates

---

## G06 — Rate / Charge / Cost Engine

**Owner:** Backend Lead · **Gates:** M8 (Financial Engine Ready) · **Priority:** P0 · **7 items · 100h**

*Sell rates auto-applied, buy costs, override logging, historical reproducibility*

- **T-0600** `TASK` Extend rate cards for domestic air — *Backend Lead* · P0 [CP]
  - Accept: Domestic lanes (city/airport/state), weight slabs, min charge, units PER_KG/PER_SHIPMENT/PER_HOUSE_BILL/PERCENTAGE
  - Depends: T-0206
  - **T-0601** `SUBTASK` Implement chargeable-weight calculation — *Backend Lead* · P0 [CP]
    - Accept: MAX(actual gross, volumetric) recalculated on any dimension or weight change. Gross actual wins for billing
    - Depends: T-0124,T-0423
  - **T-0602** `SUBTASK` Implement rate auto-application at LR creation — *Backend Lead* · P0 [CP]
    - Accept: Active card matched on customer+mode+date, route matched with null wildcard, slab matched, amount = MAX(weight x rate, min charge)
    - Depends: T-0800
    - **T-0603** `MICROTASK` Implement override with mandatory logging — *Backend Lead* · P0
      - Accept: Any line overridable. Override records who, when, previous value and reason
  - **T-0604** `SUBTASK` Guarantee historical rate reproducibility — *Backend Lead* · P0 [CP]
    - Accept: Which rate card VERSION produced a charge is retained after that version expires
- **T-0610** `TASK` Implement vendor buy-cost capture per LR — *Backend Lead* · P0 [CP]
  - Accept: Airline, pickup, delivery, interbranch, other costs captured per LR and auto-applied from vendor rates
  - Depends: T-0502
  - **T-0611** `SUBTASK` Enforce buy-side invisibility to customer roles — *Security* · P0 [CP]
    - Accept: No customer-facing query path returns a cost row. Proven by test, not by UI absence
    - Depends: T-0413

---

## G07 — Booking & Master Shipment / MAWB

**Owner:** Backend Lead · **Gates:** M5 (Booking-to-LR Workflow Ready) · **Priority:** P0 · **4 items · 62h**

*Booking entity, master shipment, MAWB finalisation as an event*

- **T-0700** `TASK` Implement the booking entity — *Backend Lead* · P0 [CP]
  - Accept: Booking created from portal or ops. Converts to a draft LR
  - Depends: T-0410
- **T-0701** `TASK` Implement master shipment and MAWB — *Backend Lead* · P0 [CP]
  - Accept: One master shipment per movement. Multiple LRs linked. Weight aggregation. Status derivation
  - Depends: T-0410
  - **T-0702** `SUBTASK` Implement MAWB finalisation as an event — *Backend Lead* · P0 [CP]
    - Accept: Entering MAWB emits MAWB_ASSIGNED which triggers pre-alert generation. Not a field update
    - Depends: T-0234
  - **T-0703** `SUBTASK` Implement mode-specific mandatory field validation — *Backend Lead* · P1
    - Accept: A2A requires airline/flight/MAWB and no POD. D2D adds vehicle, delivery date, POD

---

## G08 — LR Lifecycle

**Owner:** Backend Lead · **Gates:** M5 (Booking-to-LR Workflow Ready) · **Priority:** P0 · **8 items · 107h**

*12-state lifecycle, 9 field sections, transport legs, cargo, customer refs*

- **T-0800** `TASK` Implement the LR entity with all nine field sections — *Backend Lead* · P0 [CP]
  - Accept: Header, parties, cargo, customer refs, transport, sell charges, buy costs, insurance, special flags
  - Depends: T-0410,T-0122
  - **T-0801** `SUBTASK` Implement LR numbering to BLIS convention — *Backend Lead* · P0 [CP/GAP]
    - Accept: Exact BLIS format confirmed with Broekman and implemented. Uniqueness enforced per tenant
  - **T-0802** `SUBTASK` Implement the 12-state lifecycle — *Backend Lead* · P0 [CP]
    - Accept: All 12 states with legal transitions enforced server-side. Every transition records timestamp, actor, note
    - **T-0803** `MICROTASK` Emit a domain event per transition — *Backend Lead* · P0 [CP]
      - Accept: Each transition appends an immutable event. Corrections append, never rewrite
      - Depends: T-0234
  - **T-0804** `SUBTASK` Implement transport legs — *Backend Lead* · P1
    - Accept: Pickup, airport transfer, flight, last-mile representable. A2A omits legs 1 and 3
    - Depends: DEC-15
  - **T-0805** `SUBTASK` Implement cargo lines and package dimensions — *Backend Lead* · P0
    - Accept: Pieces, gross declared, gross actual, per-package dimensions, volumetric, chargeable weight, commodity, packaging
  - **T-0806** `SUBTASK` Implement customer references including E-Way Bills — *Backend Lead* · P0
    - Accept: Repeating capture of customer invoice number, E-Way Bill (manual), part numbers, quantities
  - **T-0807** `SUBTASK` Implement the SFR number field for ZF Commercial — *Backend Lead* · P2
    - Accept: Captured per LR as configuration, not hardcoded to one customer. Prints on invoice

---

## G09 — Driver / Vehicle / Assignment

**Owner:** Backend Lead · **Gates:** M7 (Operations Workflow Ready) · **Priority:** P1 · **2 items · 26h**

*Driver and vehicle entities, assignment, notification on assign*

- **T-0900** `TASK` Implement driver and vehicle entities — *Backend Lead* · P1
  - Accept: Driver with contact and licence. Vehicle with number and type
  - Depends: T-0410
- **T-0901** `TASK` Implement LR assignment to driver and vehicle — *Backend Lead* · P0 [CP]
  - Accept: Assignment sets ASSIGNED, emits event, notifies driver on mobile and customer with vehicle number
  - Depends: T-0900,T-0802

---

## G10 — Airport, Delivery & POD Operations

**Owner:** Backend Lead · **Gates:** M7 (Operations Workflow Ready) · **Priority:** P0 · **4 items · 48h**

*Weight confirmation, MAWB entry, delivery confirmation, POD capture*

- **T-1000** `TASK` Implement pickup confirmation — *Backend Lead* · P0 [CP]
  - Accept: Actuals, E-Way Bills, refs captured. Status PICKED_UP with timestamp. Chargeable weight recalculated
  - Depends: T-0901
- **T-1001** `TASK` Implement airport arrival and weight confirmation — *Backend Lead* · P0 [CP]
  - Accept: Airline-confirmed weight updates actual. Chargeable weight recalculated and displayed. Status AT_AIRPORT
  - Depends: T-1000,T-0124
- **T-1002** `TASK` Implement delivery confirmation and POD — *Backend Lead* · P0 [CP]
  - Accept: Delivery date, recipient name, POD photo. Status DELIVERED then POD_RECEIVED
  - Depends: T-1001
  - **T-1003** `SUBTASK` Implement POD document storage with inherited access control — *Backend Lead* · P0
    - Accept: POD photo stored under the same access control as its LR. No public URL
    - Depends: DEC-12

---

## G11 — GP & Financial Controls

**Owner:** Backend Lead · **Gates:** M8 (Financial Engine Ready) · **Priority:** P0 · **4 items · 52h**

*GP derived not stored. Buy-side isolation enforced from first commit*

- **T-1100** `TASK` Implement the GP engine — *Backend Lead* · P0 [CP]
  - Accept: Revenue excludes disbursements. GP = revenue - cost. Derived on read, never stored. Recomputable historically
  - Depends: T-0602,T-0610,DEC-09
  - **T-1101** `SUBTASK` Implement GP roll-ups across all seven dimensions — *Backend Lead* · P1
    - Accept: LR, master shipment, customer, mode, route, vendor, period (day/week/month/quarter/year)
  - **T-1102** `SUBTASK` Implement persona-based GP visibility — *Backend Lead* · P0 [CP]
    - Accept: Management aggregate, ops per-job, finance per-period. Customer sees none
    - Depends: T-0431
  - **T-1103** `SUBTASK` Handle costs arriving after invoicing — *Backend Lead* · P0 [CP]
    - Accept: Restate or provision-and-true-up per the confirmed business rule. GP never silently wrong
    - Depends: T-0127

---

## G12 — Finance PO / Spend Authorisation

**Owner:** Backend Lead · **Gates:** M8 (Financial Engine Ready) · **Priority:** P0 · **4 items · 46h**

*Append-only drawdown ledger, threshold, exhaustion behaviour*

- **T-1200** `TASK` Implement spend authorisation (Finance PO) — *Backend Lead* · P0 [CP]
  - Accept: PO number, authorised amount, validity, status, threshold. Named distinctly from the existing PO domain
  - Depends: DEC-11,T-0402
  - **T-1201** `SUBTASK` Implement the append-only drawdown ledger — *Backend Lead* · P0 [CP]
    - Accept: Each consumption is a ledger row. Balance is computed, never stored. Reversals append
    - Depends: T-0128
  - **T-1202** `SUBTASK` Implement threshold alerting — *Backend Lead* · P1
    - Accept: At configured percent, notify customer finance contact and Broekman accounts. Idempotent
    - Depends: T-1500
  - **T-1203** `SUBTASK` Implement exhaustion control — *Backend Lead* · P0 [CP]
    - Accept: At zero, invoicing blocked. Operations behaviour per the confirmed rule. One active PO per customer enforced
    - Depends: T-0130

---

## G13 — Invoice / GST / SAC / IRN

**Owner:** Backend Lead · **Gates:** M8 (Financial Engine Ready) · **Priority:** P0 · **8 items · 102h**

*New AR domain. Statutory. Schema frozen before first live invoice*

- **T-1300** `TASK` Implement the GST determination engine — *Backend Lead* · P0 [CP]
  - Accept: Intra-state CGST+SGST at half rate each. Inter-state IGST at full. Determined from origin and destination state
  - Depends: T-0422
  - **T-1301** `SUBTASK` Implement SAC application per charge line — *Backend Lead* · P0 [CP]
    - Accept: Each charge code carries its SAC automatically. MATHADI is a zero-GST disbursement on a separate line
- **T-1310** `TASK` Implement customer invoice generation — *Backend Lead* · P0 [CP]
  - Accept: Generated from LR charge data. Individual format. All mandatory fields present
  - Depends: DEC-10,T-1300
  - **T-1311** `SUBTASK` Implement all mandatory invoice content — *Backend Lead* · P0 [CP]
    - Accept: GSTIN, PAN, LUT, CIN, customer GSTIN/PAN, state of supply, IRN, MAWB, LR numbers, SAC, GST split, PO, SFR, refs, E-Way Bills, total in words
  - **T-1312** `SUBTASK` Implement consolidated invoicing — *Backend Lead* · P2
    - Accept: Multiple LRs on one invoice in Broekman's prescribed format
    - Depends: T-0129
  - **T-1313** `SUBTASK` Implement the IRN-ready payload — *Backend Lead* · P1
    - Accept: Payload validates against e-invoicing schema. Integration only if a GSP is chosen
    - Depends: T-0131
  - **T-1314** `SUBTASK` Freeze the invoice schema — *Solution Architect* · P0 [CP]
    - Accept: Schema declared frozen and change-controlled BEFORE any live invoice is issued
    - Depends: T-1311
- **T-1320** `TASK` Implement provision and AR tracking — *Backend Lead* · P2
  - Accept: Submission tracker, ageing, outstanding balances
  - Depends: T-1310

---

## G14 — Documents, Pre-alert & DSR

**Owner:** Backend Lead · **Gates:** M9 (Integration Complete) · **Priority:** P1 · **3 items · 44h**

*Capture once generate many. Pre-alert on MAWB entry. DSR from live data*

- **T-1400** `TASK` Extend document storage for domestic types — *Backend Lead* · P1
  - Accept: LR, MAWB, tax invoice, POD types added to the versioned store with inherited access control
  - Depends: DEC-12
- **T-1410** `TASK` Implement pre-alert auto-generation — *Backend Lead* · P0 [CP]
  - Accept: Generated on MAWB_ASSIGNED from master shipment + linked LRs. Dispatched to customer and destination agent
  - Depends: T-0702,T-1500
- **T-1420** `TASK` Implement DSR auto-generation — *Backend Lead* · P0 [CP]
  - Accept: Generated from live operational data. ZERO separate data entry. Replaces WhatsApp + spreadsheet
  - Depends: T-1500

---

## G15 — Notifications & Event Spine

**Owner:** Backend Lead · **Gates:** M9 (Integration Complete) · **Priority:** P0 · **9 items · 118h**

*Transactional outbox, append-only domain_events, per-customer config*

- **T-1500** `TASK` Implement the transactional outbox and domain event table — *Backend Lead* · P0 [CP]
  - Accept: Mutation and outbox row commit in one transaction. domain_events append-only with correlation_id
  - Depends: T-0234,T-0403
  - **T-1501** `SUBTASK` Implement the event processor — *Backend Lead* · P0 [CP]
    - Accept: Drains the outbox with retry. Failed events visible, not silently dropped
    - **T-1502** `MICROTASK` Enforce consumer idempotency — *Backend Lead* · P0 [CP]
      - Accept: Duplicate delivery of the same event produces no duplicate side effect
  - **T-1503** `SUBTASK` Instrument outbox lag and failed-event count — *DevOps* · P1
    - Accept: Lag and failure count visible in monitoring with an alert threshold
- **T-1510** `TASK` Implement the notification engine — *Backend Lead* · P0
  - Accept: Per-customer event, recipient and channel configuration. Driven by events, not by polling
  - Depends: T-1500,DEC-13
  - **T-1511** `SUBTASK` Implement email dispatch for all notification events — *Backend Lead* · P0
    - Accept: Booking confirmed, pickup complete, in transit, MAWB/pre-alert, delivery, POD, invoice raised, PO threshold
  - **T-1512** `SUBTASK` Implement in-app notification — *Frontend Lead* · P1
    - Accept: Unread count and list per persona
  - **T-1513** `SUBTASK` Degrade the WhatsApp channel safely — *Backend Lead* · P1 [GAP]
    - Accept: WHATSAPP is in the channel enum but excluded from 1A. Either hidden or marked manual. Never silently fails
  - **T-1514** `SUBTASK` Implement mobile push notification — *Mobile Lead* · P1
    - Accept: Driver receives assignment push. Airport receives arrival push
    - Depends: T-2100

---

## G16 — Mobile Applications

**Owner:** Mobile Lead · **Gates:** M7 (Operations Workflow Ready) · **Priority:** P0 · **9 items · 232h**

*One app, three personas. React Native / Expo. Driver, airport, delivery*

- **T-1600** `TASK` Stand up the React Native / Expo application skeleton — *Mobile Lead* · P0 [CP]
  - Accept: Expo managed workflow + dev client. Navigation, session handling, persona routing, CI build green
  - Depends: DEC-04
  - **T-1601** `SUBTASK` Configure the Expo project and EAS — *Mobile Lead* · P0 [CP]
    - Accept: eas.json with dev/preview/production profiles. Builds succeed for both platforms
  - **T-1602** `SUBTASK` Implement authentication against Supabase — *Mobile Lead* · P0 [CP]
    - Accept: Login works. Session survives app restart and a shift with no signal. Server resolves persona
    - Depends: T-0432
  - **T-1603** `SUBTASK` Implement persona-based navigation — *Mobile Lead* · P0
    - Accept: One app shows driver, airport or delivery work based on server-resolved persona
    - Depends: T-1602
- **T-1610** `TASK` Build the driver module — *Mobile Lead* · P0 [CP]
  - Accept: My Pickups Today, LR Detail, actuals capture, repeating refs section, Confirm Pickup queues offline
  - Depends: T-1700,T-1000,T-0302
  - **T-1611** `SUBTASK` Implement the repeating customer-reference capture — *Mobile Lead* · P0
    - Accept: N invoice numbers each with E-Way Bill, part numbers and quantities. Works offline
- **T-1620** `TASK` Build the airport module — *Mobile Lead* · P0 [CP]
  - Accept: Arrivals Today, Weight Confirmation with live chargeable recalculation, MAWB Entry triggering pre-alert
  - Depends: T-1700,T-1001
- **T-1630** `TASK` Build the delivery module — *Mobile Lead* · P1
  - Accept: My Deliveries Today, Delivery Confirmation, POD photo capture, POD Received marking
  - Depends: T-1700,T-1002
  - **T-1631** `SUBTASK` Implement the POD photo pipeline — *Mobile Lead* · P0 [CP]
    - Accept: Captured offline, compressed, queued, uploaded on reconnect, retried on partial failure
    - Depends: T-1003

---

## G17 — Offline & Synchronisation

**Owner:** Mobile Lead · **Gates:** M6 (Mobile Alpha (Slice Proven)) · **Priority:** P0 · **12 items · 378h**

*Command queue, operation IDs, sync cursors, server-authoritative conflict*

- **T-1700** `TASK` Implement the offline sync engine — *Mobile Lead* · P0 [CP]
  - Accept: Command queue, operation IDs, dependency ordering, sync cursor, atomic local apply, server-authoritative conflict
  - Depends: DEC-05,DEC-06,T-1600
  - **T-1701** `SUBTASK` Run the two-day de-risking spike — *Mobile Lead* · P0 [CP]
    - Accept: Capture offline, photo, queue, kill app, restore, reconnect, sync against a MOCK endpoint. Real effort measured
    - **T-1702** `MICROTASK` Report the re-baselined offline estimate — *Mobile Lead* · P0 [CP]
      - Accept: A defended number replacing the 90h line. Escalated if materially above it
      - Depends: T-1701
  - **T-1703** `SUBTASK` Implement the local SQLite schema — *Mobile Lead* · P0 [CP]
    - Accept: Tables for cached LRs, command queue, photos, cursor. Migrations run across app versions with pending commands present
  - **T-1704** `SUBTASK` Implement the command queue with idempotency — *Mobile Lead* · P0 [CP]
    - Accept: Client-generated operation_id. Server returns the original result on replay. No duplicate weight update ever
    - **T-1705** `MICROTASK` Implement dependency ordering — *Mobile Lead* · P0
      - Accept: CompletePickup drains before ConfirmAirportArrival for the same LR. depends_on respected
  - **T-1706** `SUBTASK` Implement pull sync with an atomic local transaction — *Mobile Lead* · P0 [CP]
    - Accept: Whole batch applies and cursor advances, or nothing does. No half-applied state
    - Depends: T-1710
  - **T-1707** `SUBTASK` Implement conflict rejection with operator escalation — *Mobile Lead* · P0 [CP]
    - Accept: Critical-field conflict rejected with a reason, surfaced to the operator, stays queued until acknowledged
    - Depends: T-0304
  - **T-1708** `SUBTASK` Implement the sync indicator and pending queue UI — *Mobile Lead* · P0
    - Accept: Online/offline/syncing always visible. Pending items countable and inspectable
    - Depends: T-0303
  - **T-1709** `SUBTASK` Implement background sync — *Mobile Lead* · P1
    - Accept: Drains on reconnect and on a periodic timer that catches OS connectivity lies
- **T-1710** `TASK` Implement the server-side change log — *Backend Lead* · P0 [CP]
  - Accept: Per-tenant monotonically ordered change feed so the sync cursor is meaningful
  - Depends: T-1500
- **T-1711** `TASK` Instrument sync queue depth and age per device — *DevOps* · P1
  - Accept: Leading indicator of mobile trouble visible in monitoring with an alert

---

## G18 — Security / RLS / Audit

**Owner:** Security · **Gates:** M13 (Production Readiness Approved) · **Priority:** P0 · **5 items · 84h**

*RLS coverage, buy-side deny, credential rotation, audit trail, supplier review pack*

- **T-1800** `TASK` Produce the supplier security review pack — *Security* · P0 [EXT]
  - Accept: RLS policy inventory, secret management evidence, access control documentation, incident process — assembled and reviewable
  - Depends: T-0207
  - Docs required: RLS matrix, secrets policy, access review, pen-test posture
- **T-1801** `TASK` Implement the platform audit trail — *Backend Lead* · P0 [CP]
  - Accept: Every material action auditable: who, what, when, previous value. Financial actions non-repudiable
  - Depends: T-1500
- **T-1802** `TASK` Conduct an access review before go-live — *Security* · P0
  - Accept: Every account, role and service credential reviewed and justified. Unused access removed
- **T-1803** `TASK` Implement secret rotation procedure — *DevOps* · P1
  - Accept: Documented, tested rotation for every credential without downtime
- **T-1804** `TASK` Run a security check before production — *Security* · P0 [CP]
  - Accept: Auth, authz, RLS, storage, webhook auth, injection surfaces all checked. Findings closed or accepted

---

## G19 — Customer & Operations Portals

**Owner:** Frontend Lead · **Gates:** M9 (Integration Complete) · **Priority:** P1 · **3 items · 176h**

*Ops portal and customer portal against a customer-safe projection*

- **T-1900** `TASK` Build the operations portal — *Frontend Lead* · P0 [CP]
  - Accept: Ops can run the full workflow on desktop: booking, LR, master shipment, assignment, invoicing
  - Depends: T-0800,T-0300
- **T-1910** `TASK` Build the customer portal — *Frontend Lead* · P1 [CP]
  - Accept: Booking, tracking, documents, invoices, PO balance. Nothing exposes cost or GP
  - Depends: T-1911,T-0306
- **T-1911** `TASK` Implement the customer-safe data projection — *Backend Lead* · P0 [CP]
  - Accept: Separate read model or column-level deny. Proven by test that no path reaches cost or GP
  - Depends: DEC-07,T-0413

---

## G20 — Reporting & Dashboards

**Owner:** Frontend Lead · **Gates:** M9 (Integration Complete) · **Priority:** P2 · **3 items · 112h**

*13 reports. Operational gate go-live, management/financial follow*

- **T-2000** `TASK` Build the reporting foundation — *Frontend Lead* · P1
  - Accept: Filtering, export (xlsx/pdf), scheduling. Reads from projections not operational tables
  - Depends: T-1500
  - **T-2001** `SUBTASK` Build the eight operational reports — *Frontend Lead* · P1 [CP]
    - Accept: Booking register, DSR, shipment status, POD pending, invoice submission and related. These gate go-live
  - **T-2002** `SUBTASK` Build the five management and financial reports — *Frontend Lead* · P2
    - Accept: GP, customer revenue, transporter cost, PO utilisation, consolidated invoice. May follow go-live per the agreed cut
    - Depends: T-1100

---

## G21 — Integrations & External Services

**Owner:** DevOps · **Gates:** M9 (Integration Complete) · **Priority:** P1 · **6 items · 49h**

*Every account and service that must exist. GSP, push, email, storage*

- **T-2100** `TASK` Provision push notification service — *DevOps* · P1 [EXT]
  - Accept: Push delivers to a real device on both platforms
  - Lead time: 1-3 days
  - Docs required: APNs auth key from Apple account
- **T-2101** `TASK` Confirm email dispatch capacity and domain authentication — *DevOps* · P1 [EXT]
  - Accept: SPF/DKIM/DMARC aligned for the sending domain. Volume headroom confirmed for pre-alert + DSR + invoices
- **T-2102** `TASK` Provision document storage capacity — *DevOps* · P1
  - Accept: Storage sized for POD photo volume at projected shipment count. Retention policy set
- **T-2103** `TASK` Decide and provision the GSP / IRN integration — *Broekman Finance* · P1 [EXT]
  - Accept: Either integrated and filing test IRNs, or payload-only accepted in writing
  - Depends: T-0131
  - Lead time: Procurement dependent — weeks
  - Docs required: Broekman GSTIN, digital signature if required
- **T-2104** `TASK` Confirm monitoring and error tracking coverage for new surfaces — *DevOps* · P1
  - Accept: Sentry and Grafana cover mobile, sync, outbox, invoicing. Alerts routed to a real person
- **T-2105** `TASK` Register the IndiGo IDG manual process as an SOP, not an integration — *Broekman Operations* · P2 [GAP]
  - Accept: Airport team's manual IDG entry documented as an SOP step. Explicitly NOT integrated in 1A

---

## G22 — Testing & Quality

**Owner:** QA Lead · **Gates:** M10 (System Integration Testing Complete) · **Priority:** P0 · **7 items · 204h**

*Test strategy, unit, integration, E2E, RLS tests, SIT*

- **T-2200** `TASK` Write the test strategy — *QA Lead* · P0
  - Accept: Coverage targets, layers, gating rules, environments, data strategy for a live multi-product platform
  - Depends: T-0210
- **T-2201** `TASK` Build the offline vertical slice test — *QA Lead* · P0 [CP]
  - Accept: Booking -> LR -> mobile -> offline -> sync -> desktop, all 12 steps, on a real device with the network off
  - Depends: T-1700,T-0800
- **T-2202** `TASK` Maintain the RLS and isolation test suite in CI — *QA Lead* · P0 [CP]
  - Accept: Cross-tenant and buy-side denial tests run on every PR and block merge on failure
  - Depends: T-0412,T-0413
- **T-2203** `TASK` Build financial correctness tests — *QA Lead* · P0 [CP]
  - Accept: GST per state pair, SAC per code, disbursement exclusion, PO drawdown, GP recomputation — all asserted
  - Depends: T-1300,T-1310,T-1201
- **T-2204** `TASK` Run system integration testing — *QA Lead* · P0 [CP]
  - Accept: Web, mobile and finance proven together across full shipment scenarios. Defects triaged
  - Depends: T-1900,T-1610,T-1310,T-1510
  - **T-2205** `SUBTASK` Run offline and sync failure-mode testing — *QA Lead* · P0 [CP]
    - Accept: Connectivity loss mid-capture, app kill with queue, conflicting concurrent updates, device wipe with pending photos
  - **T-2206** `SUBTASK` Run performance testing on high-volume tables — *QA Lead* · P1
    - Accept: LR list, event stream, charge queries and reports tested at projected volume under RLS. No timeout, no silent empty result

---

## G23 — UAT

**Owner:** Product Owner · **Gates:** M12 (UAT Complete) · **Priority:** P0 · **13 items · 332h**

*Planned from day one, not after development. Scenarios per business workflow*

- **T-2300** `TASK` Write the UAT strategy — *Product Owner* · P0
  - Accept: Personas, entry criteria, exit criteria, defect classification, resolution SLA, sign-off authority
- **T-2301** `TASK` Write UAT scenarios for every critical business workflow — *Product Owner* · P0 [CP]
  - Accept: Every requirement in docs/01 maps to at least one scenario. No orphan requirements, no orphan scenarios
  - Depends: T-2300
  - **T-2302** `SUBTASK` Write the booking-to-POD operational scenarios — *Broekman Operations* · P0 [EXT]
    - Accept: Real shipment scenarios written by the people who will run them
  - **T-2303** `SUBTASK` Write the financial scenarios — *Broekman Finance* · P0 [EXT]
    - Accept: Rate application, GP, PO drawdown, GST per state pair, invoice content, consolidated invoice
  - **T-2304** `SUBTASK` Write offline field scenarios — *Broekman Operations* · P0
    - Accept: Pickup with no signal, airport weight change, POD in a dead zone, conflicting capture
- **T-2310** `TASK` Provision the UAT environment — *DevOps* · P0 [CP/EXT]
  - Accept: Isolated environment with realistic data that Broekman can reach. Not production
  - Depends: T-0211
- **T-2311** `TASK` Prepare UAT test data — *Database Engineer* · P0 [CP]
  - Accept: Customers, vendors, rate cards, POs, users, roles loaded. Enough to run every scenario
  - Depends: T-2310,T-0213
- **T-2312** `TASK` Create and brief UAT users — *Product Owner* · P0 [CP/EXT]
  - Accept: Named users per persona, credentialled, briefed, mobile app installed
  - Depends: T-2310
- **T-2313** `TASK` Book the UAT window with Broekman — *Program Director* · P0 [CP/EXT]
  - Accept: Two-week window agreed in writing with named participants
  - Lead time: Must be booked weeks ahead
- **T-2320** `TASK` Execute UAT — *Product Owner* · P0 [CP]
  - Accept: Every scenario executed with evidence captured. Defects logged and classified
  - Depends: T-2311,T-2312,T-2204
  - **T-2321** `SUBTASK` Resolve UAT defects — *Backend Lead* · P0 [CP]
    - Accept: All critical and high defects closed. Medium/low triaged with an agreed disposition
    - Depends: T-2320
  - **T-2322** `SUBTASK` Run regression after defect resolution — *QA Lead* · P0 [CP]
    - Accept: Previously passing scenarios still pass after fixes
    - Depends: T-2321
  - **T-2323** `SUBTASK` Obtain formal business sign-off — *Broekman Business Owner* · P0 [CP/EXT]
    - Accept: Written UAT acceptance against the agreed exit criteria
    - Depends: T-2322

---

## G24 — Deployment & Infrastructure

**Owner:** DevOps · **Gates:** M15 (Production Deployment) · **Priority:** P0 · **6 items · 116h**

*Environments, CI/CD, migrations, backup, rollback, monitoring*

- **T-2400** `TASK` Provision the production environment — *DevOps* · P0 [CP]
  - Accept: Environment, config, secrets, domains, SSL all in place and verified
  - Depends: T-0211
- **T-2401** `TASK` Establish CI/CD for the domestic module and mobile — *DevOps* · P0 [CP]
  - Accept: Automated build, test gate, migration step, deploy. RLS tests block merge
- **T-2402** `TASK` Prove the migration and rollback path — *Database Engineer* · P0 [CP]
  - Accept: Forward migration and rollback both executed against a production-like dataset
  - Depends: T-2400
- **T-2403** `TASK` Verify backup and restore — *DevOps* · P0 [CP]
  - Accept: Backup runs on schedule AND a restore has actually been performed and verified
- **T-2404** `TASK` Configure production monitoring and alerting — *DevOps* · P0
  - Accept: Errors, sync lag, outbox lag, invoice failures, PO events alerting to a named on-call person
  - Depends: T-2104
- **T-2405** `TASK` Execute production deployment — *DevOps* · P0 [CP]
  - Accept: Deployed, migrated, smoke-tested, rollback ready
  - Depends: T-2402,T-2800

---

## G25 — Store Distribution Readiness

**Owner:** Mobile Lead · **Gates:** M14 (Store Distribution Ready) · **Priority:** P0 · **53 items · 330h**

*EXTERNAL LEAD TIME. Private/enterprise distribution preferred over public review*

- **T-2500** `TASK` Achieve mobile distribution readiness — *Mobile Lead* · P0 [CP/EXT]
  - Accept: Both apps installable on Broekman field devices through the chosen distribution channel
  - Lead time: 2-8 weeks depending on path
  - **T-2501** `SUBTASK` Decide the distribution path — *Mobile Lead* · P0 [CP]
    - Accept: Private/enterprise or public listing, chosen with rationale and recorded as DEC-17
    - Depends: T-0140
    - **T-2502** `MICROTASK` Verify current Apple and Google distribution options — *Mobile Lead* · P0 [CP]
      - Accept: Current documented requirements confirmed from Apple and Google sources, not from memory. Programme names and prerequisites change
    - **T-2503** `MICROTASK` Confirm whether Broekman can enrol devices in MDM — *Broekman IT* · P0 [CP/EXT]
      - Accept: Company-issued and enrollable in Apple Business Manager / Android Enterprise, or BYOD
    - **T-2504** `MICROTASK` Confirm Broekman holds or will create an Apple Business Manager account — *Broekman IT* · P0 [EXT]
      - Accept: ABM organisation ID obtained, or path ruled out
      - Depends: T-2503
      - Lead time: Days to weeks
      - Docs required: Broekman D-U-N-S, legal entity details
  - **T-2510** `SUBTASK` Establish the Apple Developer Program account — *Mobile Lead* · P0 [CP/EXT]
    - Accept: Account active under SVaaN, agreements accepted, App Store Connect reachable
    - Lead time: 2 days to 4+ weeks — entity verification is the variable
    - Docs required: D-U-N-S, legal entity registration, authority to bind, website
    - **T-2511** `MICROTASK` Confirm the SVaaN legal entity name exactly as registered — *Founder* · P0 [CP]
      - Accept: Exact registered name string, matching incorporation records character for character
      - **T-2512** `NANOTASK` Retrieve the SVaaN incorporation certificate — *Founder* · P0
        - Accept: Document in hand, legible, current
      - **T-2513** `NANOTASK` Verify the entity name against the D-U-N-S record — *Founder* · P0 [CP]
        - Accept: Name on D-U-N-S matches incorporation exactly. Mismatch is the most common enrolment rejection
    - **T-2514** `MICROTASK` Obtain or confirm the SVaaN D-U-N-S number — *Founder* · P0 [CP/EXT]
      - Accept: Valid D-U-N-S with address and entity name matching registration
      - Lead time: Up to 5 business days if new, longer if data disputed
      - **T-2515** `NANOTASK` Check whether a D-U-N-S already exists for SVaaN — *Founder* · P0
        - Accept: Existing number found, or absence confirmed
      - **T-2516** `NANOTASK` Submit the D-U-N-S request if absent — *Founder* · P0
        - Accept: Request submitted with entity details matching registration
        - Depends: T-2515
      - **T-2517** `ATOMIC` Record the D-U-N-S number in the credential store — *DevOps* · P0
        - Accept: Number stored where the team can retrieve it without asking the founder
        - Depends: T-2514
    - **T-2518** `MICROTASK` Identify the Apple Account that will own enrolment — *Mobile Lead* · P0 [CP]
      - Accept: A company-controlled Apple Account, NOT a personal one. Two-factor enabled. Recovery documented
      - **T-2519** `NANOTASK` Create a company-controlled Apple Account on a shared domain address — *DevOps* · P0
        - Accept: Address is a role mailbox that survives staff change, not an individual's inbox
      - **T-2520** `ATOMIC` Enable two-factor authentication and record recovery details — *DevOps* · P0 [CP]
        - Accept: 2FA active. Recovery method documented in the credential store. Not tied to one person's phone alone
        - Depends: T-2519
    - **T-2521** `MICROTASK` Confirm legal authority to bind SVaaN — *Founder* · P0
      - Accept: The enrolling person can legally accept Apple's agreements, or written authorisation exists
    - **T-2522** `MICROTASK` Prepare the required company web presence — *Product Owner* · P1
      - Accept: A public website at the entity's domain that Apple can verify
    - **T-2523** `MICROTASK` Submit the Apple Developer Program enrolment — *Mobile Lead* · P0 [CP]
      - Accept: Enrolment submitted with all fields matching legal records
      - Depends: T-2511,T-2514,T-2518,T-2521
      - **T-2524** `NANOTASK` Respond to Apple verification requests — *Founder* · P0 [CP/EXT]
        - Accept: Any callback or document request answered within 24h to avoid restarting the queue
        - Lead time: Apple may call to verify — unpredictable timing
      - **T-2525** `ATOMIC` Pay the Apple Developer Program fee — *Founder* · P0
        - Accept: Fee paid, account activated
        - Depends: T-2523
    - **T-2526** `MICROTASK` Accept all Apple agreements in App Store Connect — *Founder* · P0 [CP]
      - Accept: Program licence and any paid/free app agreements accepted. Unaccepted agreements silently block submission
      - Depends: T-2525
    - **T-2527** `MICROTASK` Add team members with least-privilege roles — *Mobile Lead* · P1
      - Accept: Developers and build access granted. Admin limited. Founder retains account holder role
      - Depends: T-2526
  - **T-2530** `SUBTASK` Establish the Google Play Console account — *Mobile Lead* · P0 [CP/EXT]
    - Accept: Organisation account active under SVaaN, verified, agreements accepted
    - Lead time: Days to weeks — organisation verification is the variable
    - Docs required: Legal entity details, D-U-N-S (verify current requirement), website, contact
    - **T-2531** `MICROTASK` Verify current Google organisation-account requirements — *Mobile Lead* · P0 [CP]
      - Accept: Current verification requirements confirmed from Google's own documentation with a retrieval date
    - **T-2532** `MICROTASK` Create a company-controlled Google Account for the console — *DevOps* · P0
      - Accept: Role mailbox, 2FA enabled, recovery documented
    - **T-2533** `MICROTASK` Submit organisation verification — *Mobile Lead* · P0 [CP]
      - Accept: Submitted with entity details matching registration
      - Depends: T-2531,T-2532,T-2511
      - **T-2534** `NANOTASK` Respond to Google verification requests — *Founder* · P0 [EXT]
        - Accept: Requests answered within 24h
    - **T-2535** `ATOMIC` Pay the Play Console registration fee — *Founder* · P0
      - Accept: Fee paid, account active
      - Depends: T-2533
  - **T-2540** `SUBTASK` Establish app identity and signing for both platforms — *Mobile Lead* · P0 [CP]
    - Accept: Bundle ID, package name, certificates, provisioning and keystore all created and backed up
    - Depends: T-2526,T-2535
    - **T-2541** `MICROTASK` Register the iOS bundle identifier — *Mobile Lead* · P0 [CP]
      - Accept: Reverse-DNS identifier registered. Immutable once published — chosen deliberately
    - **T-2542** `MICROTASK` Register the Android package name — *Mobile Lead* · P0 [CP]
      - Accept: Package name registered. Immutable once published
    - **T-2543** `MICROTASK` Generate and secure iOS signing assets — *Mobile Lead* · P0
      - Accept: Distribution certificate and provisioning profile created. Managed by EAS or stored in the vault
    - **T-2544** `MICROTASK` Generate and secure the Android upload keystore — *Mobile Lead* · P0 [CP]
      - Accept: Keystore generated and BACKED UP. Losing it means never updating the app again
    - **T-2545** `ATOMIC` Store all signing credentials in the shared credential store — *DevOps* · P0 [CP]
      - Accept: No signing asset exists only on one engineer's laptop
      - Depends: T-2543,T-2544
    - **T-2546** `MICROTASK` Register the APNs authentication key for push — *Mobile Lead* · P1
      - Accept: Key created and configured in the push service
      - Depends: T-2526
  - **T-2550** `SUBTASK` Prepare store compliance assets — *Product Owner* · P0 [CP]
    - Accept: Privacy policy, support contact, data declarations, icon and required metadata all exist and are accurate
    - **T-2551** `MICROTASK` Publish a privacy policy at a stable public URL — *Legal* · P0 [CP/EXT]
      - Accept: Policy accurately describes location, photo, and consignment data handling. Publicly reachable. Reviewed by counsel
      - Docs required: Data inventory from the app
      - **T-2552** `NANOTASK` Inventory what personal data the app actually collects — *Mobile Lead* · P0 [CP]
        - Accept: Every field, sensor and identifier the app touches — location, camera, device ID, contact data
    - **T-2553** `MICROTASK` Complete platform data-safety declarations — *Mobile Lead* · P0 [CP]
      - Accept: Apple privacy details and Google Data Safety form completed accurately. A wrong declaration is a rejection or a removal
      - Depends: T-2552
    - **T-2554** `MICROTASK` Establish a support contact and URL — *Product Owner* · P1
      - Accept: A monitored support address and page. Required by both stores
    - **T-2555** `MICROTASK` Produce the app icon and required screenshots — *UX/UI* · P1
      - Accept: Icon at all required sizes. Screenshots at required device sizes for the chosen path
    - **T-2556** `MICROTASK` Set the content rating and age declaration — *Product Owner* · P2
      - Accept: Questionnaires completed for both platforms
    - **T-2557** `MICROTASK` Prepare reviewer notes and demo credentials — *Mobile Lead* · P0 [CP]
      - Accept: A working demo account reviewers can use. An app behind a login with no credentials is an automatic rejection
  - **T-2560** `SUBTASK` Distribute internal test builds — *Mobile Lead* · P0 [CP]
    - Accept: Build installable by the internal team on both platforms via TestFlight and Play internal testing
    - Depends: T-2540
    - **T-2561** `MICROTASK` Upload the first build to TestFlight — *Mobile Lead* · P0 [CP]
      - Accept: Build processes without an encryption or entitlement rejection
    - **T-2562** `MICROTASK` Upload the first build to Play internal testing — *Mobile Lead* · P0
      - Accept: Build accepted and installable by testers
    - **T-2563** `MICROTASK` Add Broekman field testers to the test tracks — *Mobile Lead* · P1 [EXT]
      - Accept: Real drivers and airport staff can install and run the app
      - Depends: T-2561,T-2562
  - **T-2570** `SUBTASK` Execute the chosen distribution release — *Mobile Lead* · P0 [CP/EXT]
    - Accept: Production build available to Broekman field devices through the chosen channel
    - Depends: T-2501,T-2550,T-2560
    - Lead time: Review queue — days to weeks, outside our control
    - **T-2571** `MICROTASK` Submit the production build for review — *Mobile Lead* · P0 [CP]
      - Accept: Submitted with complete metadata, declarations and reviewer credentials
      - **T-2572** `NANOTASK` Resolve review rejections — *Mobile Lead* · P0 [CP/EXT]
        - Accept: Each rejection reason addressed and resubmitted. Budget for at least one round
    - **T-2573** `ATOMIC` Confirm install on a real Broekman field device — *Broekman IT* · P0 [CP/EXT]
      - Accept: A driver's actual handset runs the production build and logs in
      - Depends: T-2572
  - **T-2580** `SUBTASK` Establish the app update mechanism — *Mobile Lead* · P1
    - Accept: A documented, tested route to ship a fix to field devices, including the server-side minimum version floor
    - Depends: T-2570

---

## G26 — Business, Legal & Finance Readiness

**Owner:** Program Director · **Gates:** M13 (Production Readiness Approved) · **Priority:** P0 · **9 items · 120h**

*SOPs, agreements, privacy, data processing, rate approval, escalation matrix*

- **T-2600** `TASK` Approve operational SOPs — *Broekman Operations* · P0 [EXT]
  - Accept: Pickup, airport, delivery, POD, exception handling and IDG manual entry documented and approved
  - **T-2601** `SUBTASK` Define the exception-handling process — *Broekman Operations* · P0
    - Accept: What ops does when sync fails, a weight is disputed, a PO is exhausted, or a POD is missing
- **T-2602** `TASK` Define and approve the escalation matrix — *Program Director* · P0
  - Accept: Who is called, for what, within what time, on both sides
- **T-2610** `TASK` Execute the data processing and privacy agreements — *Legal* · P0 [EXT]
  - Accept: DPA in place covering customer and driver personal data. Roles as controller/processor defined
  - Docs required: Data inventory, sub-processor list
- **T-2611** `TASK` Approve terms of use for the customer portal — *Legal* · P1
  - Accept: Terms published and accepted at first portal login
- **T-2620** `TASK` Approve and load customer rate cards — *Broekman Business Owner* · P0 [CP/EXT]
  - Accept: Real sell rates entered and approved by Broekman for every launch customer
  - Depends: T-0600
- **T-2621** `TASK` Load and approve vendor buy rates — *Broekman Business Owner* · P0 [CP/EXT]
  - Accept: Contracted airline, transporter and interbranch rates loaded
  - Depends: T-0610
- **T-2622** `TASK` Configure Finance POs for launch customers — *Broekman Finance* · P0 [EXT]
  - Accept: Real POs with authorised amounts and thresholds entered
  - Depends: T-1200
- **T-2623** `TASK` Configure GST registration details — *Broekman Finance* · P0 [CP/EXT]
  - Accept: Broekman GSTIN, PAN, LUT, CIN entered and verified on a generated invoice
  - Depends: T-1300

---

## G27 — Training & Documentation

**Owner:** Product Owner · **Gates:** M16 (Go-Live) · **Priority:** P1 · **5 items · 116h**

*Field staff, ops, accounts, management. Runbook, SOP, user manual*

- **T-2700** `TASK` Produce the operations runbook — *DevOps* · P1
  - Accept: Deploy, rollback, restore, incident response, on-call escalation, common failure recovery
- **T-2701** `TASK` Produce user documentation per persona — *Product Owner* · P1
  - Accept: Ops, accounts, management, driver, airport, delivery — each with a task-oriented guide
- **T-2710** `TASK` Train Broekman operations and accounts teams — *Product Owner* · P0 [CP/EXT]
  - Accept: Every user trained on their own workflow with a competency check. Attendance recorded
  - Depends: T-2701,T-2323
  - **T-2711** `SUBTASK` Train field staff on the mobile app — *Mobile Lead* · P0 [CP]
    - Accept: Drivers, airport and delivery staff can complete their flow offline unaided
    - Depends: T-2573
- **T-2712** `TASK` Create production users and provision access — *DevOps* · P0 [CP]
  - Accept: Every real user created with the correct role. Access verified per persona
  - Depends: T-2405

---

## G28 — Go-Live, Hypercare & Handover

**Owner:** Program Director · **Gates:** M18 (Handover Complete) · **Priority:** P0 · **13 items · 222h**

*Formal checklist, 30-day hypercare, complete transfer*

- **T-2800** `TASK` Pass the production readiness review — *Program Director* · P0 [CP]
  - Accept: Every item on the production readiness checklist verified with evidence, not asserted
  - Depends: T-2400,T-2403,T-2404,T-1804,T-2600,T-2623
- **T-2810** `TASK` Execute the go-live checklist — *Program Director* · P0 [CP]
  - Accept: All 24 checklist items green. Business owner approves go-live in writing
  - Depends: T-2405,T-2712,T-2573,T-2323
  - **T-2811** `SUBTASK` Verify zero critical defects — *QA Lead* · P0 [CP]
    - Accept: Defect register shows no critical or high open items
  - **T-2812** `SUBTASK` Verify all master data is loaded — *Database Engineer* · P0 [CP]
    - Accept: Customers, vendors, rate cards, POs, GST config, users, roles all present and spot-checked
    - Depends: T-2620,T-2621,T-2622,T-2623
  - **T-2813** `SUBTASK` Confirm the support model is active — *Program Director* · P0
    - Accept: On-call named, contactable, and briefed. Escalation matrix live
    - Depends: T-2602
  - **T-2814** `SUBTASK` Run a first live shipment end to end — *Broekman Operations* · P0 [CP/EXT]
    - Accept: One real consignment from booking to invoice, on production, verified by Broekman
- **T-2820** `TASK` Run 30-day hypercare — *Program Director* · P0
  - Accept: Structured check-ins at day 1, 2, 3, 5, 7, 14, 30 with issues tracked to closure
  - Depends: T-2810
  - **T-2821** `SUBTASK` Track sync failures and mobile issues daily in week one — *Mobile Lead* · P0 [CP]
    - Accept: Every sync failure investigated. No silent data loss
  - **T-2822** `SUBTASK` Reconcile the first invoice cycle — *Broekman Finance* · P0 [CP/EXT]
    - Accept: First full billing cycle reconciled against expectation. GST and PO drawdown verified against records
- **T-2830** `TASK` Complete handover — *Program Director* · P0 [CP]
  - Accept: Code, infrastructure, credential ownership, documentation, SOPs, known issues, backlog and support model all transferred and acknowledged
  - Depends: T-2820
  - **T-2831** `SUBTASK` Transfer credential and account ownership — *DevOps* · P0 [CP]
    - Accept: Every third-party account has a documented owner post-handover. Store accounts, GSP, storage, monitoring
  - **T-2832** `SUBTASK` Hand over the known-issues and backlog register — *Product Owner* · P0
    - Accept: Deferred items, known defects and Phase 1B scope documented and accepted
  - **T-2833** `SUBTASK` Verify disaster recovery and rollback documentation — *DevOps* · P0 [CP]
    - Accept: Someone other than the author can follow the DR runbook successfully
    - Depends: T-2403

---
