# NERV MASTER PLAN

**Generated 2026-08-31.** Mission → Goal → Milestone → Method → Task → … → Atomic.
Statuses merged from the truth layer; atomic layer = 240 tasks.

## MISSION · TRIZEL x BROEKMAN — PRODUCTION DELIVERY

CURRENT STATE -> ENGINEERING -> INTEGRATION -> TESTING -> UAT -> APPROVAL -> DEPLOYMENT -> STORE RELEASE -> GO-LIVE -> HYPERCARE -> HANDOVER

**Completion: 45.9% by count · 47.5% effort-weighted** (see executive control for method)

### G01 — Access & Requirement Closure
- ✅ `T-0100` **Secure repository and database access for SVaaN engineers** (M0, Program Director) — trizel-ai-develop received 19-Aug (4,190 files). Caveat: export, no .git
    - ✅ `T-0101` Draft the written access request
    - ✕ `T-0104` Escalate if no response within 48 hours
    - ✅ `T-0105` Record the answer as a decision-log entry
    - ▶ `AT-REG-002` Make every count in ONBOARDING.md derive from the repository or point at the scr
- ⛔ `T-0110` **Close the signed scope baseline** (M0, Program Director) — CLIENT-GATED · countersignature from Suresh + Nagi; docs/08 §1 BLK-08 still OPEN
    - ⛔ `T-0111` Identify which Suresh holds signing authority
    - ✅ `T-0112` Re-scope the 414 Java hours as TypeScript work
    - ⛔ `T-0113` Fill the investment table
    - ◐ `T-0114` Agree the reduced Phase 1A scope that fits the date
    - ◐ `T-0115` Resolve the IP and reusable-platform boundary
- ◐ `T-0120` **Answer the 15 human questions** (M1, Product Owner) — 12 of 14 questions covered against its own acceptance ('a written answer from it
    - ⛔ `T-0121` Run a domain workshop with Broekman operations
    - ⛔ `T-0126` Run a finance workshop with Broekman accounts
    - ▶ `AT-REG-001` Correct docs/08-decision-register.md so its own tables agree with what exists. F
- ◐ `T-0140` **Confirm Broekman device and MDM model** (M0, Mobile Lead) — CLIENT-GATED · Broekman IT; domestic/docs/broekman-it-question-pack.md is drafte
- ⛔ `T-0141` **Surface the group CargoWise stakeholder position** (M0, Founder) — FOUNDER-GATED · relationship task, group CargoWise stakeholder position; OUT of 
- ⛔ `T-0142` **Resolve the public SOC 2 Type II claim** (M0, Founder) — FOUNDER-GATED · Q-14, whether the SOC 2 Type II claim on trizel.ai can be eviden
- ⛔ `T-0143` **Confirm Broekman AEO status and notification obligation** (M0, Broekman Business Owner) — CLIENT-GATED · Broekman business owner confirms AEO status and the notification 

### G02 — Repository & Architecture Readiness
- ✅ `T-0200` **Run the current-state forensic repository audit** (M1, Solution Architect) — 04 v2.0 (19-Aug) — full 03 §9 checklist run against real repo
    - ✅ `T-0201` Inventory the repository structure
    - ✅ `T-0202` Inventory the actual database schema
    - ✅ `T-0207` Build the RLS policy inventory
        - ✅ `AT-WEBQ-005` Build an RLS coverage audit script that runs against a fresh local migration app
    - ◐ `T-0210` Measure the test coverage baseline
        - ▶ `AT-DECA-008` Bring the field app under the programme's version control: move /Users/sr/projec
        - ✅ `AT-CRIT-015` Run the platform's own 26 pgTAP suites (apps/web/supabase/tests/database/*.test.
        - ✅ `AT-CRIT-016` Add the platform pgTAP suites to cleanroom-verify.sh as their own numbered step,
        - ▶ `AT-CRIT-017` Establish the platform's TypeScript test baseline: run the 109 test files under 
    - ✅ `T-0211` Document the deployment topology
    - ✅ `T-0212` Re-derive the reuse percentages from real code
    - ⛔ `T-0213` Obtain data migration source samples
- ◐ `T-0220` **Rotate the committed Gemini credential** (M1, Security) — FOUNDER-GATED · the founder holds the Google account; AT-WEBQ-001 (rotation runb
    - ⛔ `T-0221` Revoke the exposed key at Google
    - ◐ `T-0222` Issue a replacement key into a secret store
        - ▶ `AT-WEBQ-015` Decide and record WHERE the rotated Gemini key will live, so the founder's rotat
    - ✅ `T-0223` Remove the credential file from the working tree
    - ✅ `AT-WEBQ-001` Write the secret-rotation runbook, including the step-by-step LIVE Gemini key ro
    - ⛔ `AT-WEBQ-002` Execute the live Gemini key rotation per the runbook: issue new key, update runt
- ✅ `T-0230` **Write the seven critical ADRs** (M2, Solution Architect) — acceptance is DEC-01,03,07,08 written with rationale + DEC-02,04,05,06 already d
    - ✅ `T-0231` ADR: isolation column and multi-tenancy
        - ✅ `AT-PLT-007` Establish the migration apply-and-reverse rehearsal: write the down path for the
    - ✅ `T-0232` ADR: shipment model strategy
    - ✅ `T-0233` ADR: customer data projection
    - ✅ `T-0234` ADR: domain event model

### G03 — Product & UX Definition
- ◐ `T-0300` **Define the operations portal screen inventory** (M4, Product Owner) — The named artefact was NEVER produced - no screen inventory exists in the progra
    - · `AT-DECA-009` Write the screen inventory and demo run sheet: every screen that exists, the sea
- ◐ `T-0301` **Design the LR desktop form** (M5, UX/UI) — DraftLrForm.tsx 374 lines with zod validation and ops-03/ops-04 evidence lays ou
    - ✅ `AT-DECA-004` Build the charge-lines panel on the LR detail screen: show the auto-rated sell l
    - ▶ `AT-DECA-014` Add the SFR number input to the draft LR form and the LR detail screen, shown fo
    - ▶ `AT-DECA-015` Model insurance on the LR: one migration in the dom098+ range adding the insuran
- ✅ `T-0302` **Design the three mobile field flows** (M6, UX/UI) — Driver, Airport and Delivery modules routed at App.tsx:28-30, proven on device i
    - ◐ `T-0303` Design the sync-state indicator and pending queue view
        - ▶ `AT-DECA-005` Build the pending queue view in the field app: a list of the QUEUED commands wit
    - ◐ `T-0304` Design the rejected-command resolution screen
        - ▶ `AT-DECA-006` Show the entity's CURRENT server state on the rejected-command screen beside wha
- ◐ `T-0305` **Write notification and document copy** (M9, Product Owner) — Pre-alert template document, documentRender.ts 1035 lines covering LR, AWB, tax 
    - ▶ `AT-DECA-007` Write and wire the 'in transit to airport' notification: the one docs/01 §19 row
- ◐ `T-0306` **Design the customer portal** (M9, UX/UI) — ADR-015 records the design, booking/tracking/documents built and browser-verifie
    - ✅ `AT-DECA-013` Correct the stale assertion counts in the portal evidence README and make every 

### G04 — Core Database & Domain Foundation
- ✅ `T-0400` **Write the schema blueprint against real tables** (M2, Solution Architect) — 05 §6 written 19-Aug against real tables; migrations proven to build 22-Aug
    - ✅ `T-0401` Specify the domestic operational tables
    - ✅ `T-0402` Specify the financial tables
    - ✅ `T-0403` Specify the event and sync tables
    - ✅ `T-0404` Define tenant-leading index strategy for every new table
- ◐ `T-0410` **Apply migrations to development** (M3, Database Engineer) — 69 domestic migrations apply from empty in ONE ordered pass with an apply-order 
    - ✅ `T-0411` Write RLS policies for every new table
        - ✅ `AT-PLT-006` Implement the server-side tenant-context utility: derive account_id from the aut
        - ▶ `AT-WEBQ-006` Write the pgTAP cross-tenant test pack for the 14 new blueprint tables (bookings
    - ◐ `T-0414` Establish the domestic module boundary
        - ✅ `AT-DECC-019` Draw the domestic module boundary as a test rather than a convention: an import 
    - ▶ `AT-DECC-023` Give the reverse tooling a per-file mode: extend generate-reverse.py to emit one
    - · `AT-DECC-024` Rehearse per-file reversibility for domestic migrations 1-23 of 69 using the --f
    - · `AT-DECC-025` Rehearse per-file reversibility for domestic migrations 24-46 of 69 using the --
    - · `AT-DECC-026` Rehearse per-file reversibility for domestic migrations 47-69 of 69 using the --
- ✅ `T-0420` **Extend reference data for domestic operations** (M4, Backend Lead) — dom003 airports, dom004 divisors, dom011 SAC per charge code, plus the admin Ref
    - ✅ `T-0421` Load Indian airport and city reference data
        - ✅ `AT-PLTX-001` Author one seed migration that loads Indian domestic airports (IATA codes into l
    - ✅ `T-0422` Load SAC codes with charge-code mapping
        - ✅ `AT-COM-016` Stamp SAC onto charge lines at creation: both auto-rated (AT-COM-010 path) and m
    - ✅ `T-0423` Add transport modes and volumetric divisors
        - ✅ `AT-PLTX-003` Seed transport modes reference data and store volumetric divisors per mode as te
    - ✅ `AT-PLTX-004` Write pgTAP tests proving the PLT-05 Definition of Done: each of the three refer
    - ✅ `AT-PLTX-005` Build the admin reference-management screen: list/search domestic airports, citi
- ✅ `T-0430` **Implement RBAC for domestic operational roles** (M4, Backend Lead) — dom060 sixteen domestic permission values, dom061 the five domestic roles and th
    - ✅ `T-0431` Define the permission matrix
        - ✅ `AT-PLT-011` Implement server-side persona resolution: a server endpoint/service that resolve
        - ✅ `AT-PLT-014` Extend the RLS layer with permission-gated cost/GP visibility: apply has_permiss
        - ✅ `AT-PLT-015` Write the negative-path security test suite for role assertion: API tests provin
    - ✅ `T-0432` Implement server-side persona resolution for field roles
        - · `AT-PLT-012` Wire the mobile app to server-resolved persona: fetch persona at login/sync via 
    - ✅ `AT-PLT-009` Draft the field-role permission matrix: driver, airport, delivery, accounts, man
    - ✅ `AT-PLT-010` Write the migration seeding the 5 domestic operational roles and their permissio

### G05 — Customer & Commercial Management
- · `T-0500` **Extend the customer domain** (M4, Backend Lead)
    - · `T-0501` Add billing-customer distinction from consignor
        - ✅ `AT-COM-002` Implement customer CRUD API (create/read/update, no hard delete) enforcing custo
        - ✅ `AT-COM-003` Build customer list + detail UI (list with search, detail showing GST/PAN/state-
    - ✅ `AT-COM-001` Write migration extending the existing customers entity with gstin, pan, billing
    - ✅ `AT-COM-017` Seed the COM permission set into the PLT-02 role model in one migration: custome
    - ✅ `AT-COM-019` Write the shared pgTAP cross-tenant RLS regression suite covering every table CO
- · `T-0502` **Extend the vendor and partner network** (M4, Backend Lead)
    - ✅ `AT-COM-004` Write migration adding vendor category enum with exactly the four specified cate
- · `T-0503` **Build vendor onboarding workflow** (M7, Broekman Operations)
    - ▶ `AT-COM-005` Implement vendor CRUD API enforcing vendors.manage, including category assignmen
    - ✅ `AT-COM-006` Build vendor list + detail UI with category filter and validity-window display/e

### G06 — Rate / Charge / Cost Engine
- ✅ `T-0600` **Extend rate cards for domestic air** (M8, Backend Lead) — dom015 rate_catalogue: customer cards with mode and effective/expiry dates, line
    - ✅ `T-0601` Implement chargeable-weight calculation
    - ✅ `T-0602` Implement rate auto-application at LR creation
        - ✅ `AT-COM-009` Implement the sell-rate resolution service as a pure, deterministic function of 
        - ✅ `AT-COM-010` Wire auto-application at LR creation: call the resolver and create lr_charge_lin
        - ▶ `AT-COM-011` Build the customer-portal read-only rate card view: a customer sees only their o
    - ✅ `T-0604` Guarantee historical rate reproducibility
    - ✅ `AT-COM-007` Document the existing rate_cards, rate_card_lines and weight_breaks schema from 
    - ✅ `AT-COM-008` Write migration extending rate_cards/rate_card_lines for domestic air per the AT
    - ▶ `AT-COM-018` Build the rate-fixture pack Broekman will load: a validated CSV/import template 
- ✅ `T-0610` **Implement vendor buy-cost capture per LR** (M8, Backend Lead) — dom015 vendor_rates with validity windows; AT-COM-012/013 DONE - assigning a ven
    - ✅ `T-0611` Enforce buy-side invisibility to customer roles
        - ✅ `AT-COM-013` Implement buy-rate resolution and auto-application to lr_cost_lines at LR creati
        - ✅ `AT-COM-014` Write and run the negative security suite proving no customer-facing query path 
    - ✅ `AT-COM-012` Write migration creating vendor_rates (new table per catalog): vendor_relationsh

### G07 — Booking & Master Shipment / MAWB
- · `T-0700` **Implement the booking entity** (M5, Backend Lead)
    - ✅ `AT-OPS-007` Implement the CreateBooking server action: enhanceAction + Zod validation, permi
    - ✅ `AT-OPS-008` Implement ConvertToLR — booking converts to a draft LR (status 'draft') with boo
    - ✅ `AT-OPS-013` Build the booking form UI for both surfaces (ops entry and customer portal) agai
- · `T-0701` **Implement master shipment and MAWB** (M5, Backend Lead)
    - · `T-0702` Implement MAWB finalisation as an event
        - ✅ `AT-OPS-011` Implement the AssignMAWB command as an event, not a field update: in one transac
    - · `T-0703` Implement mode-specific mandatory field validation
        - ✅ `AT-OPS-012` Wire the outbox consumer for MAWB_ASSIGNED so the pre-alert generates without fu
        - ✅ `AT-OPS-014` Build the master shipment list + detail UI including the MAWB entry action (desk
    - ✅ `AT-OPS-001` Author migration 1 (enums) exactly per docs/05 §6.2: lr_status (12 values), paym
    - ✅ `AT-OPS-002` Author migration 2a — bookings and master_shipments tables only (the Q-independe
    - ✅ `AT-OPS-009` Implement the CreateMasterShipment server action: enhanceAction + Zod, permissio
    - ✅ `AT-OPS-010` Implement LinkLR — attach an LR to a master shipment

### G08 — LR Lifecycle
- ✅ `T-0800` **Implement the LR entity with all nine field sections** (M5, Backend Lead) — dom009 house_records carries all nine sections (header, parties, cargo, customer
    - ◐ `T-0801` Implement LR numbering to BLIS convention
        - ✅ `AT-OPS-017` Build the lr_status state-machine skeleton as a pure module against the FIXED 12
    - ◐ `T-0802` Implement the 12-state lifecycle
        - ✅ `AT-DECC-020` Route the field command path through the LR state machine. packages/demo-api/ser
    - ✅ `T-0804` Implement transport legs
        - ✅ `AT-OPS-005` Author transport_legs DDL (house_record_id FK, leg_kind public.leg_kind, sequenc
        - ✅ `AT-OPS-006` Build the leg-plan derivation as a pure, data-driven module: given a service_typ
    - ✅ `T-0805` Implement cargo lines and package dimensions
    - ✅ `T-0806` Implement customer references including E-Way Bills
    - ✅ `T-0807` Implement the SFR number field for ZF Commercial
    - ⛔ `AT-OPS-016` Research and document the BLIS LR-numbering convention: obtain real BLIS-issued 

### G09 — Driver / Vehicle / Assignment
- ✅ `T-0900` **Implement driver and vehicle entities** (M7, Backend Lead) — dom007 drivers and vehicles, then dom093 fleet integrity, dom094 management and 
    - ✅ `AT-OPS-003` Author migration 2b — drivers (full_name, phone, licence_number, user_id nullabl
    - ✅ `AT-OPS-015` Build driver and vehicle management: CRUD server actions plus management screens
- ◐ `T-0901` **Implement LR assignment to driver and vehicle** (M7, Backend Lead) — Assignment sets ASSIGNED, emits LR_ASSIGNED, and dom066 registers VEHICLE_NUMBER

### G10 — Airport, Delivery & POD Operations
- ✅ `T-1000` **Implement pickup confirmation** (M7, Backend Lead) — Pickup confirmation end to end on REAL infrastructure: device tap -> demo API AC
- ✅ `T-1001` **Implement airport arrival and weight confirmation** (M7, Backend Lead) — AT-MOBF-005/006 DONE on device against the real schema with RLS in force: Confir
- ✅ `T-1002` **Implement delivery confirmation and POD** (M7, Backend Lead) — AT-MOBF-007/008 DONE on device on BLIS/MAA/26/000991: ConfirmDelivery seq 29 wit
    - ✅ `T-1003` Implement POD document storage with inherited access control

### G11 — GP & Financial Controls
- ✅ `T-1100` **Implement the GP engine** (M8, Backend Lead) — grossProfit.ts:52 excludes disbursements from revenue and returns null GP% at ze
    - ◐ `T-1101` Implement GP roll-ups across all seven dimensions
        - ▶ `AT-FIN-026` Add the master-shipment roll-up to gross profit: select master_shipment_id and m
        - ▶ `AT-FIN-027` Resolve gross profit by vendor: revenue exists only at LR grain (rpt_shipment_fa
        - ▶ `AT-FIN-028` Add the period roll-ups T-1101 names beyond month: day, week, quarter and year, 
    - ◐ `T-1102` Implement persona-based GP visibility
        - ▶ `AT-FIN-029` Implement the persona GP grain T-1102 specifies: management sees the aggregate, 
        - · `AT-FIN-030` Write the gross-profit visibility assertions the cost-visibility suite does not 
    - ✅ `T-1103` Handle costs arriving after invoicing

### G12 — Finance PO / Spend Authorisation
- ✅ `T-1200` **Implement spend authorisation (Finance PO)** (M8, Backend Lead) — INFORMATIONAL · decomposed by AT-FIN-001..005 and AT-FIN-011, all DONE, so statu
    - ✅ `T-1201` Implement the append-only drawdown ledger
    - ✅ `T-1202` Implement threshold alerting
    - ✅ `T-1203` Implement exhaustion control
    - ✅ `AT-FIN-001` Author the spend_authorisations migration: create type spend_authorisation_statu
    - ✅ `AT-FIN-002` Write the four RLS policies on public.spend_authorisations copying the verified 
    - ✅ `AT-FIN-003` Implement spend_authorisations CRUD server actions (create, get, list, update, s
    - ✅ `AT-FIN-004` Build the PO register UI: list view plus create/edit forms (react-hook-form + @k
    - ✅ `AT-FIN-005` Run the FIN-04 acceptance verification pass: execute pgTAP + integration + e2e s
    - ✅ `AT-FIN-011` Land all FIN-04 + FIN-06 work in the hosted Trizel repository: commit the migrat
    - ▶ `AT-FIN-037` Add the spend-authorisation routes to the demo API: GET/POST /fin/spend-auths, G
    - · `AT-FIN-038` Move the PO register into the finance harness: list, create, supersede, and a de

### G13 — Invoice / GST / SAC / IRN
- ✅ `T-1300` **Implement the GST determination engine** (M8, Backend Lead) — INFORMATIONAL · decomposed by AT-FIN-006 and AT-FIN-007, both DONE, status deriv
    - ✅ `T-1301` Implement SAC application per charge line
        - ✅ `AT-FIN-008` Implement the SAC auto-application service: given a set of charge lines, resolve
        - ✅ `AT-FIN-009` Implement the tax summary computation per docs/01 §13.3: taxable amount = sum of
        - ✅ `AT-FIN-010` Build the FIN-06 golden-vector acceptance suite: table-driven test vectors cover
        - ✅ `AT-FIN-012` Write the module documentation required by both DoDs: one doc covering the spend
    - ✅ `AT-FIN-006` Author an additive migration giving the charge catalogue its SAC mapping: add sa
    - ✅ `AT-FIN-007` Implement the pure GST determination function per docs/01 §13.1: determineGst(or
- ◐ `T-1310` **Implement customer invoice generation** (M8, Backend Lead) — Engine complete and unreachable by a human. invoiceService.ts is 690 lines with 
    - ◐ `T-1311` Implement all mandatory invoice content
        - ▶ `AT-FIN-031` Emit the SFR number on the tax invoice: it is carried into the print model and t
    - ◐ `T-1312` Implement consolidated invoicing
    - ◐ `T-1313` Implement the IRN-ready payload
        - ▶ `AT-FIN-033` Validate the IRN payload against a schema instead of against ten hand-written ex
    - · `T-1314` Freeze the invoice schema
        - ▶ `AT-FIN-034` Write the invoice-schema freeze record: enumerate the frozen surface (customer_i
    - ✅ `AT-FIN-013` Stand up the finance harness shell: vite.fin.config.ts with its OWN api port and
    - ✅ `AT-FIN-014` Build the invoice register and the invoice detail: list over GET /fin/invoices w
    - ✅ `AT-FIN-015` Build the raise-invoice flow: individual from an eligible LR, and consolidated f
    - ✅ `AT-FIN-016` Build the issue action and its consequences panel: POST /fin/invoices/:id/issue,
    - ✅ `AT-FIN-017` Route the orphaned draft-cancellation path: add POST /fin/invoices/:id/cancel ov
    - ✅ `AT-FIN-018` Add the cancel-draft affordance to the invoice detail, reason required, visible 
    - ✅ `AT-FIN-021` Build the credit-note flow end to end on the finance harness: the creditable che
    - ✅ `AT-FIN-023` Add the money panel to the operations LR detail: charge lines, cost lines and gr
    - ▶ `AT-FIN-024` Route manual charge and cost line entry: POST /com/lrs/:id/charge-lines and POST
    - · `AT-FIN-025` Add manual line entry and late-cost entry to the LR money panel, showing the gro
    - ▶ `AT-FIN-032` Make customer_tax_identities.invoice_format do something or delete it: an operat
- ◐ `T-1320` **Implement provision and AR tracking** (M8, Backend Lead) — Engine complete, and read-only to a human. dom018 builds provision_entries and i
    - ✅ `AT-FIN-019` Build the AR register screen over GET /fin/provision and GET /fin/provision/summ
    - ✅ `AT-FIN-020` Build the AR actions on the register: submit, courier, record receipt, reverse a
    - ✅ `AT-FIN-022` Build the customer portal's finance tab over the orphaned GET /portal/finance: t

### G14 — Documents, Pre-alert & DSR
- ✅ `T-1400` **Extend document storage for domestic types** (M9, Backend Lead) — dom036 widened the kind vocabulary as a CHECK rather than an enum, deliberately,
    - ✅ `AT-SVC-012` Verify the deployed shape of the existing versioned polymorphic documents store 
    - ✅ `AT-SVC-013` Implement and prove access-control inheritance for documents: RLS and Supabase S
    - ✅ `AT-SVC-014` Build the upload and retrieval path for the four domestic document types: server
- ✅ `T-1410` **Implement pre-alert auto-generation** (M9, Backend Lead) — dom021 pre_alerts and notification_dispatches; dom089 makes AssignMAWB a command
- ✅ `T-1420` **Implement DSR auto-generation** (M9, Backend Lead) — dom022 dsr_rows, a security_invoker view over the tables the commands already wr

### G15 — Notifications & Event Spine
- ✅ `T-1500` **Implement the transactional outbox and domain event table** (M9, Backend Lead) — migration 008: transactional outbox + append-only domain_events + emit_domain_ev
    - ◐ `T-1501` Implement the event processor
        - ✅ `AT-SVC-003` Build the event publisher library: a single publishEvent(tx, event) function tha
        - ▶ `AT-DECC-021` Run the outbox drain on a schedule. outboxProcessor.ts is complete — claim FOR U
    - · `T-1503` Instrument outbox lag and failed-event count
    - ✅ `AT-SVC-001` Author blueprint migration 3: create public.domain_events (entity_type, entity_i
    - ✅ `AT-SVC-002` Write pgTAP tests proving domain_events and outbox tenant isolation and append-o
- ✅ `T-1510` **Implement the notification engine** (M9, Backend Lead) — dom020 per-customer event/channel/recipient configuration, dom066 the fourteen n
    - ◐ `T-1511` Implement email dispatch for all notification events
        - ✅ `AT-SVC-007` Build the notification router consumer: registered on the outbox drain, it resol
        - ⛔ `AT-SVC-008` Build the email dispatch adapter: consume email-channel dispatch jobs, render a 
        - · `AT-SVC-011` Write the SVC-02 acceptance suite: for a matrix of configured customers, publish
    - ◐ `T-1512` Implement in-app notification
        - · `AT-DECC-022` Build the in-app notification surface: unread count and list per persona over no
    - ✅ `T-1513` Degrade the WhatsApp channel safely
        - · `AT-SVC-009` Build the push dispatch adapter: consume push-channel dispatch jobs, resolve the
    - · `T-1514` Implement mobile push notification
    - ✅ `AT-SVC-006` Author the notification_configs migration: per-customer rows of (account_id, cus
    - ✅ `AT-SVC-010` Build the per-customer notification settings UI: a screen listing §4.4 event typ

### G16 — Mobile Applications
- ◐ `T-1600` **Stand up the React Native / Expo application skeleton** (M6, Mobile Lead) — The product app exists at /Users/sr/projects/trizel-mobile with navigation, sess
    - ◐ `T-1601` Configure the Expo project and EAS
    - ◐ `T-1602` Implement authentication against Supabase
        - · `AT-MOB-008` Configure EAS build profiles (development, preview, production) with final bundl
        - · `AT-MOB-015` Add push scaffolding: expo-notifications integration, permission UX, and device 
        - ✅ `AT-PLT-001` Audit the existing Makerkit Supabase auth surface in the iCloud export: enumerat
        - ⛔ `AT-PLT-002` Replace the mobile spike's mock auth with real Supabase auth: supabase-js sessio
        - · `AT-PLT-003` Build the session-survival test: app kill + restart + simulated 12h offline, the
    - ◐ `T-1603` Implement persona-based navigation
        - · `AT-MOB-018` Run the full physical-device test pass: all twelve failure-matrix scenarios (doc
    - ✅ `AT-MOB-005` Prove auth mechanism: silent token refresh, revocation hold with queue preserved
- ✅ `T-1610` **Build the driver module** (M7, Mobile Lead) — AT-MOBF-002/003/004 DONE and device-proven against the REAL schema, not a mock: 
    - ✅ `T-1611` Implement the repeating customer-reference capture
        - ✅ `AT-MOBF-004` Wire the driver module to the real ConfirmPickup domain API and pull-sync of ass
    - ✅ `AT-MOBF-001` Promote the proven spike (/Users/sr/projects/trizel-mobile-spike) into a product
    - ✅ `AT-MOBF-002` Build the driver screens — My Pickups Today list and LR detail — against a local
    - ✅ `AT-MOBF-003` Build the pickup capture flow: actual weight/pieces, customer references and E-W
- ✅ `T-1620` **Build the airport module** (M7, Mobile Lead) — AT-MOBF-005/006 DONE: arrivals lists, weight confirmation with the chargeable we
    - ✅ `AT-MOBF-005` Build the airport screens — arrivals list, arrival confirmation, airline-confirm
    - ✅ `AT-MOBF-006` Wire the airport module to the real OPS-10 APIs; display chargeable weight stric
- ✅ `T-1630` **Build the delivery module** (M7, Mobile Lead) — AT-MOBF-007/008 DONE: deliveries list, ConfirmDelivery with recipient name, POD 
    - ✅ `T-1631` Implement the POD photo pipeline
        - ✅ `AT-MOBF-009` Replace the spike's photo stub with real camera capture: photo taken via the dev
        - ✅ `AT-MOBF-010` Harden the photo pipeline for large photos and slow links: client-side compressi
        - ✅ `AT-MOBF-011` Wire photo uploads to the SVC-03 document store so each POD photo is retained un
    - ✅ `AT-MOBF-007` Build the delivery screens — deliveries list, delivery confirmation with recipie
    - ✅ `AT-MOBF-008` Wire the delivery module to the real OPS-11 APIs (ConfirmDelivery, CapturePOD, M
    - ⛔ `AT-MOBF-016` Run the Definition-of-Done certification for all three field modules on a physic

### G17 — Offline & Synchronisation
- ✅ `T-1700` **Implement the offline sync engine** (M6, Mobile Lead) — Offline sync engine PORTED into the product app and running against the REAL sch
    - ✅ `T-1701` Run the two-day de-risking spike
    - ✅ `T-1703` Implement the local SQLite schema
        - ✅ `AT-MOB-001` Prove SQLite command/photo queue durability across app kill, full device power c
        - ✅ `AT-MOB-010` Write and apply the devices + processed_operations migration per docs/05 §6 migr
    - ✅ `T-1704` Implement the command queue with idempotency
        - ✅ `AT-MOB-002` Prove client-generated operation_id idempotency and dependency-ordered drain wit
    - ✅ `T-1706` Implement pull sync with an atomic local transaction
        - ✅ `AT-MOB-004` Prove foreground auto-sync (timer/foreground/network triggers) with single-fligh
    - ✅ `T-1707` Implement conflict rejection with operator escalation
        - ✅ `AT-MOB-006` Prove server-authoritative conflict handling: critical-field conflict rejected w
        - ✅ `AT-MOB-017` Productise the rejection-resolution screen: list rejected commands with server r
    - ✅ `T-1708` Implement the sync indicator and pending queue UI
        - ✅ `AT-MOB-011` Build the server sync API on SVC-01: cursor-paged GET /changes over domain_event
    - ◐ `T-1709` Implement background sync
        - · `AT-MOB-014` Swap the product app's sync engine from the mock endpoint to the real domain-API
    - ✅ `AT-MOB-003` Prove pull sync with cursor, atomic page apply, poison-record rollback, and mid-
- ✅ `T-1710` **Implement the server-side change log** (M6, Backend Lead) — domain_events IS the per-tenant monotonically ordered change feed, and the curso
    - · `AT-MOB-016` Implement background sync via BGTaskScheduler (iOS) / WorkManager (Android) in t
- · `T-1711` **Instrument sync queue depth and age per device** (M6, DevOps)

### G18 — Security / RLS / Audit
- ◐ `T-1800` **Produce the supplier security review pack** (M13, Security) — Three of the four artefacts exist and are strong: scripts/rls-coverage-audit.sql
    - ▶ `AT-DECC-011` Write the incident-response process, the one clause of T-1800's four that has no
    - · `AT-DECC-012` Assemble the supplier security review pack itself: one index over the four artef
- ◐ `T-1801` **Implement the platform audit trail** (M13, Backend Lead) — domain_events carries actor_user_id, event_type with entity-grain validation, oc
    - · `AT-PLTX-009` Author the audit read-model migration over the SVC-01 event spine: append-only e
    - · `AT-PLTX-010` Build the audit query API: an authenticated, RLS-scoped endpoint returning the f
    - · `AT-PLTX-011` Write the REQ-SEC-05 end-to-end reconstruction test: create then mutate a repres
    - ▶ `AT-DECC-013` Record the PREVIOUS value on every mutating event. domain_events carries who, wh
- ◐ `T-1802` **Conduct an access review before go-live** (M13, Security) — The review half is done and better than the task imagined: public.trz_write_path
    - ▶ `AT-DECC-014` Prune the inherited over-broad grants the permission censuses found and nobody h
- ✅ `T-1803` **Implement secret rotation procedure** (M13, DevOps) — domestic/docs/secret-rotation-runbook.md: Part A the live Gemini incident in 10 
    - ✅ `AT-WEBQ-003` Inventory all secrets in the codebase and move every one to the managed store: r
    - ✅ `AT-WEBQ-004` Add a secret-scanning gate: gitleaks config + baseline, pre-commit hook, and a C
- ◐ `T-1804` **Run a security check before production** (M13, Security) — Five of six surfaces have real evidence: auth (AT-PLT-001), authz (48 field-comm
    - ▶ `AT-DECC-015` Run the injection-surface census T-1804 names and nobody has run: derive every S
    - ▶ `AT-DECC-016` Make the dependency check able to fail. .github/workflows/workflow.yml's securit
    - · `AT-DECC-017` Close or formally accept the three open security findings, each with a dispositi

### G19 — Customer & Operations Portals
- ◐ `T-1900` **Build the operations portal** (M9, Frontend Lead) — 6 ops screens routed at ops/App.tsx:129-168 and browser-evidenced across 5 folde
    - ▶ `AT-DECA-001` Merge branch hunter/handoff-documentation-9837c9 (the finance desk: ui-harness/s
    - ▶ `AT-DECA-002` Build the phone-in booking capture screen on the ops desk: a form that sends the
    - ✅ `AT-DECA-003` Render the pre-alert document body on the master shipment detail screen: display
    - · `AT-DECA-010` Resolve PORegister.tsx: either repoint it at the live provision endpoints (GET /
    - ▶ `AT-DECA-011` Fix the duplicate `type Tab` declaration in ui-harness/src/admin/App.tsx (one un
    - ▶ `AT-DECA-012` Surface vehicle edit in the admin fleet screen: wire the already-exported update
- ◐ `T-1910` **Build the customer portal** (M9, Frontend Lead) — 4 portal screens wired, all four document kinds download, evidence 2026-08-22-cu
- ✅ `T-1911` **Implement the customer-safe data projection** (M9, Backend Lead) — 7 projection tables dom019/033-037, no write policy at all, 3 DEFINER doors pinn

### G20 — Reporting & Dashboards
- ◐ `T-2000` **Build the reporting foundation** (M9, Frontend Lead) — INFORMATIONAL · decomposed by AT-WEBQ-009..012, status derived from children, an
    - ✅ `T-2001` Build the eight operational reports
    - ✅ `T-2002` Build the five management and financial reports
    - ✅ `AT-WEBQ-009` Build the reporting projection infrastructure: migration for projection tables +
    - ✅ `AT-WEBQ-010` Build the report query API and filter model that reads ONLY from projection tabl
    - ▶ `AT-WEBQ-011` Implement server-side xlsx and pdf export for a report: same filtered dataset as
    - · `AT-WEBQ-012` Implement report scheduling: schedule CRUD (per-account, RLS-protected), an exec
    - ▶ `AT-RPT-001` Close the two dead branches in the report layer: the 'po' filter is wired throug

### G21 — Integrations & External Services
- ⛔ `T-2100` **Provision push notification service** (M9, DevOps) — FOUNDER-GATED · Expo, FCM and Apple accounts; AT-DEV-002 is BACKLOG and chains b
    - · `AT-DEV-002` Provision push notification credentials: Expo project + FCM service account now;
- ◐ `T-2101` **Confirm email dispatch capacity and domain authentication** (M9, DevOps) — AT-DEV-001 DONE (external-services-register.md, one row per service with the GSP
    - ✅ `AT-DEV-001` Build the external-services register: one row per service (Supabase, Resend, Exp
    - ⛔ `AT-DEV-003` Confirm Resend email dispatch capacity and domain authentication for the product
- · `T-2102` **Provision document storage capacity** (M9, DevOps)
    - ▶ `AT-SVC-015` Put a byte ceiling on lr_documents.bytes. Verified: no octet_length or size CHEC
    - · `AT-SVC-016` Record the bytea-to-Storage convergence as a decision with a trigger, not as a c
- ⛔ `T-2103` **Decide and provision the GSP / IRN integration** (M9, Broekman Finance) — CLIENT-GATED · Q-11, Broekman Finance chooses the GSP and procures it; ASM-08 (p
- ⛔ `T-2104` **Confirm monitoring and error tracking coverage for new surfaces** (M9, DevOps) — FOUNDER-GATED · Sentry and Grafana accounts; AT-DEV-004 BLOCKED EXTERNAL · the '
    - ⛔ `AT-DEV-004` Provision monitoring and error-tracking coverage for the new surfaces: create Se
    - ▶ `AT-DEV-024` Specify the alert set for the domestic module from tables that exist, so that wh
- ⛔ `T-2105` **Register the IndiGo IDG manual process as an SOP, not an integration** (M9, Broekman Operations) — CLIENT-GATED · owner is Broekman Operations and the acceptance is an approved SO

### G22 — Testing & Quality
- ◐ `T-2200` **Write the test strategy** (M10, QA Lead) — About half is written and enforced but scattered rather than stated: CLEANROOM.m
    - ▶ `AT-DECC-001` Write the test strategy document that G22 has never had: name the seven verifica
    - ✅ `AT-DECC-010` Make the clean-room's own counts computed, per rule 14, in the two places rule 1
- ◐ `T-2201` **Build the offline vertical slice test** (M6, QA Lead) — The slice is proven in halves: 12/12 spike failure scenarios, and the 22-Aug dev
    - · `AT-DECC-002` Script the one continuous vertical slice T-2201 actually asks for, on ONE databa
- ◐ `T-2202` **Maintain the RLS and isolation test suite in CI** (M10, QA Lead) — The suite exists and is large: 28 pgTAP suites, 1,186 declared assertions, cross
    - ⛔ `AT-WEBQ-008` Wire the full RLS suite (existing 8 + AT-WEBQ-005 audit + AT-WEBQ-006 pack + AT-
    - ▶ `AT-FIN-035` Assert the spend-alert dispatch: nothing in the notification suites proves that 
- ✅ `T-2203` **Build financial correctness tests** (M10, QA Lead) — All five clauses asserted: gst.test.ts 10 cases splitting CGST/SGST at 5/12/18 p
- ◐ `T-2204` **Run system integration testing** (M10, QA Lead) — cleanroom-verify.sh IS a system-integration run: Supabase shim, 562 migrations i
    - ◐ `T-2205` Run offline and sync failure-mode testing
        - ▶ `AT-DECC-007` Write the stance for scenario 11 (device wiped with photos queued), which the sp
        - · `AT-DECC-008` Widen the offline failure matrix past its original twelve and re-run the simulat
    - · `T-2206` Run performance testing on high-volume tables
        - · `AT-DECC-009` Measure the four list surfaces the demo will actually show — the ops Control Tow
    - ▶ `AT-DECC-003` Wire the nine domestic vitest files the clean-room does not run into cleanroom-v
    - · `AT-DECC-004` Add the missing screen layer to the clean-room: a headless-browser smoke pass ov
    - ▶ `AT-DECC-005` Stand up the defect register T-2204's acceptance requires ('defects triaged') an
    - · `AT-DECC-006` Run the system-integration pass once, end to end, on the MERGED tree after AT-DE

### G23 — UAT
- · `T-2300` **Write the UAT strategy** (M11, Product Owner)
- · `T-2301` **Write UAT scenarios for every critical business workflow** (M11, Product Owner)
    - · `T-2302` Write the booking-to-POD operational scenarios
    - · `T-2303` Write the financial scenarios
    - · `T-2304` Write offline field scenarios
- · `T-2310` **Provision the UAT environment** (M11, DevOps)
- · `T-2311` **Prepare UAT test data** (M11, Database Engineer)
- · `T-2312` **Create and brief UAT users** (M11, Product Owner)
- · `T-2313` **Book the UAT window with Broekman** (M11, Program Director)
- · `T-2320` **Execute UAT** (M12, Product Owner)
    - · `T-2321` Resolve UAT defects
    - · `T-2322` Run regression after defect resolution
    - · `T-2323` Obtain formal business sign-off

### G24 — Deployment & Infrastructure
- ⛔ `T-2400` **Provision the production environment** (M13, DevOps) — FOUNDER-GATED · Gate A, a Supabase project; verified live 23-Aug that zero GitHu
    - ⛔ `AT-DEV-005` Provision the production Supabase environment for the domestic module: project s
    - ⛔ `AT-DEV-006` Stand up the staging environment for Broekman UAT: staging Supabase project plus
    - ▶ `AT-DEV-023` Write the develop-environment provisioning checklist the founder will execute, d
- ⛔ `T-2401` **Establish CI/CD for the domestic module and mobile** (M13, DevOps) — FOUNDER-GATED · Gate B and Gate C together. Gate B: actions/permissions returns 
    - ⛔ `AT-DEV-007` Establish the CI/CD pipeline for the domestic module and mobile: on push it buil
    - ⛔ `AT-DEV-008` Make RLS tests a merge-blocking CI check: wire the pgTAP/RLS test suite (account
    - ▶ `AT-DEV-020` Add a repository-identity guard to .github/workflows/deploy.yml and .github/work
- ◐ `T-2402` **Prove the migration and rollback path** (M15, Database Engineer) — far beyond its BACKLOG status · domestic/scripts/apply-reverse-rehearsal.sh (AT-
    - · `AT-DEV-009` Prove the migration and rollback path: apply all existing migrations from scratc
    - ▶ `AT-DEV-021` Give the apply-and-reverse rehearsal a production-like dataset. apply-reverse-re
- · `T-2403` **Verify backup and restore** (M13, DevOps)
    - · `AT-DEV-010` Verify backup and restore: take a full backup of the staging database, restore i
    - ▶ `AT-DEV-022` Prove a restore today, on the clean-room, without a hosted project. pg_dump a fu
- ⛔ `T-2404` **Configure production monitoring and alerting** (M13, DevOps) — FOUNDER-GATED · Sentry and Grafana accounts, and a named on-call person; chains 
- · `T-2405` **Execute production deployment** (M15, DevOps)

### G25 — Store Distribution Readiness
- · `T-2500` **Achieve mobile distribution readiness** (M14, Mobile Lead)
    - · `T-2501` Decide the distribution path
    - · `T-2510` Establish the Apple Developer Program account
        - ⛔ `AT-DEV-012` Enroll the SVaaN entity in the Apple Developer Program (organization): prepare t
    - · `T-2530` Establish the Google Play Console account
        - ⛔ `AT-DEV-013` Establish the Google Play Console organization account for SVaaN: prepare the pa
    - · `T-2540` Establish app identity and signing for both platforms
    - · `T-2550` Prepare store compliance assets
    - · `T-2560` Distribute internal test builds
    - · `T-2570` Execute the chosen distribution release
        - ⛔ `AT-DEV-016` Execute the chosen distribution release: publish both apps through the DEC-17 ch
    - · `T-2580` Establish the app update mechanism
        - · `AT-MOBF-013` Implement device registration at sign-in (device row created/updated via the dev
        - ⛔ `AT-MOBF-014` Implement remote device revocation: server rejects commands and sync from a revo
        - · `AT-MOBF-015` Implement the minimum-version floor by extending the spike's two-way contract ve
    - ⛔ `AT-DEV-011` Obtain a D-U-N-S number for the SVaaN entity (entity already decided): prepare t
    - ✅ `AT-DEV-014` Draft the private-distribution question pack for Broekman IT feeding DEC-17: fie
    - ⛔ `AT-DEV-015` Create and secure the signing assets: generate the Android upload keystore, back

### G26 — Business, Legal & Finance Readiness
- · `T-2600` **Approve operational SOPs** (M13, Broekman Operations)
    - · `T-2601` Define the exception-handling process
- · `T-2602` **Define and approve the escalation matrix** (M13, Program Director)
- · `T-2610` **Execute the data processing and privacy agreements** (M13, Legal)
- · `T-2611` **Approve terms of use for the customer portal** (M13, Legal)
- · `T-2620` **Approve and load customer rate cards** (M13, Broekman Business Owner)
- · `T-2621` **Load and approve vendor buy rates** (M13, Broekman Business Owner)
- · `T-2622` **Configure Finance POs for launch customers** (M13, Broekman Finance)
- · `T-2623` **Configure GST registration details** (M13, Broekman Finance)

### G27 — Training & Documentation
- · `T-2700` **Produce the operations runbook** (M16, DevOps)
- · `T-2701` **Produce user documentation per persona** (M16, Product Owner)
- · `T-2710` **Train Broekman operations and accounts teams** (M16, Product Owner)
    - · `T-2711` Train field staff on the mobile app
- · `T-2712` **Create production users and provision access** (M16, DevOps)

### G28 — Go-Live, Hypercare & Handover
- · `T-2800` **Pass the production readiness review** (M13, Program Director)
- · `T-2810` **Execute the go-live checklist** (M16, Program Director)
    - · `T-2811` Verify zero critical defects
    - · `T-2812` Verify all master data is loaded
    - · `T-2813` Confirm the support model is active
    - · `T-2814` Run a first live shipment end to end
- · `T-2820` **Run 30-day hypercare** (M17, Program Director)
    - · `T-2821` Track sync failures and mobile issues daily in week one
    - · `T-2822` Reconcile the first invoice cycle
- · `T-2830` **Complete handover** (M18, Program Director)
    - · `T-2831` Transfer credential and account ownership
    - · `T-2832` Hand over the known-issues and backlog register
    - · `T-2833` Verify disaster recovery and rollback documentation

### Atomic tasks attached at module level (no NERV parent task)

- **DEV-01** — `AT-FIN-036`
- **DEV-02** — `AT-CRIT-011`
- **FIN-03** — `AT-CRIT-007`
- **MOB-03** — `AT-CRIT-010`
- **OPS-01/OPS-02/OPS-06/OPS-07** — `AT-OPS-018`
- **OPS-04** — `AT-CRIT-001`
- **OPS-05** — `AT-CRIT-004`
- **OPS-08** — `AT-CRIT-002`
- **OPS-09** — `AT-CRIT-003`
- **OPS-12** — `AT-CRIT-012`
- **PLT-03** — `AT-PLT-008`
- **PLT-04** — `AT-PLT-013`
- **PLT-05** — `AT-PLTX-012`
- **PLT-07** — `AT-PLTX-006`, `AT-PLTX-007`, `AT-PLTX-008`
- **RPT-02** — `AT-CRIT-009`
- **SEC-02** — `AT-CRIT-013`
- **SVC-04** — `AT-CRIT-005`
- **SVC-05** — `AT-CRIT-006`
- **WEB-03** — `AT-CRIT-008`
- **WEB-04** — `AT-CRIT-014`, `AT-WEBQ-013`, `AT-WEBQ-014`