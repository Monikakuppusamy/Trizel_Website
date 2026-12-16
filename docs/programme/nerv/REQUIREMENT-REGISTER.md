# REQUIREMENT REGISTER & TRACEABILITY MATRIX

**Generated from `data_requirements.py`. Do not hand-edit.**

Every requirement traces: **REQUIREMENT → MODULE → NERV TASK → TEST → UAT SCENARIO → ACCEPTANCE.**

78 requirements · 61 P0 · 4 carrying an open client gap

Orphan requirements (no module): **0** · Requirements with no test path: **0** · with no UAT scenario: **0**

---

## Traceability matrix

| ID | Requirement | Src | Module | NERV | Test | UAT scenario | Pri |
|---|---|---|---|---|---|---|---|
| `REQ-PLT-01` | Authentication | §22 | `PLT-01` | `T-1602` | integration | Each persona logs in and sees only their own work | P0 |
| `REQ-PLT-02` | Tenant isolation | §4 | `PLT-02` | `T-0203`, `T-0231` | rls | Cross-tenant access attempts fail | P0 |
| `REQ-PLT-03` | Users and memberships | §22 | `PLT-03` | — | integration | A new user is invited and receives correct access | P1 |
| `REQ-PLT-04` | Domestic operational roles | §22 | `PLT-04` | `T-0430`, `T-0431` | integration | A driver sees only pickups, not invoices | P0 |
| `REQ-PLT-05` | Reference data | §13.2, §5 | `PLT-05` | `T-0420`, `T-0421` | unit | Ops selects a domestic airport when creating an LR | P0 |
| `REQ-PLT-06` | Configuration over hardcoding | §4 App.A | `PLT-07` | — | unit | SFR appears for the configured customer only | P1 |
| `REQ-SEC-01` | RLS coverage | §4 | `SEC-01` | `T-0207`, `T-0411` | rls | No table is reachable across tenants | P0 |
| `REQ-SEC-02` | RLS is tested not assumed | derived | `SEC-01` | `T-0207`, `T-0411` | rls | CI blocks a merge that breaks isolation | P0 |
| `REQ-SEC-03` | Persona resolved server-side | §18 | `PLT-04` | `T-0430`, `T-0431` | integration | A modified client claiming airport rights is refused | P0 |
| `REQ-SEC-04` | Buy-side never reaches customers | §10 | `WEB-03` | `T-1911` | rls | A customer cannot reach cost or GP by any path | P0 |
| `REQ-SEC-05` | Audit trail | §6.1 | `PLT-06` | `T-1801` | integration | An LR's full history is reconstructable | P0 |
| `REQ-SEC-06` | Device revocation | derived | `MOB-10` | `T-2580` | integration | A revoked device cannot sync | P1 |
| `REQ-SEC-07` | No secrets in the repository | 03 §7 | `SEC-02` | `T-0220`, `T-1803` | manual | Security review finds no committed secret | P0 |
| `REQ-COM-01` | Customer master | §4, §14 | `COM-01` | `T-0500`, `T-0501` | integration | A customer is created with full statutory detail | P0 |
| `REQ-COM-02` | Billing customer distinct from consignor | §7 | `COM-01` | `T-0500`, `T-0501` | integration | An LR is billed to a third party | P0 |
| `REQ-COM-03` | Vendor categories | §10 | `COM-02` | `T-0502`, `T-0503` | integration | Each vendor type is onboarded | P1 |
| `REQ-COM-04` | Sell rate cards | §9 | `COM-03` | `T-0600`, `T-0602` | unit | A rate card is entered and applies correctly | P0 |
| `REQ-COM-05` | Auto-rating at LR creation | §9 | `COM-03` | `T-0600`, `T-0602` | integration | An LR is auto-rated, then a line is overridden with reason | P0 |
| `REQ-COM-06` | Vendor buy rates | §10 | `COM-04` | `T-0610`, `T-0611` | integration | Costs populate automatically per LR | P0 |
| `REQ-OPS-01` | Booking | §8 | `OPS-01` | `T-0700` | integration | Customer books; ops converts to an LR | P0 |
| `REQ-OPS-02` | Master shipment | §7 | `OPS-02` | `T-0701`, `T-0702` | integration | Three LRs are consolidated onto one master shipment | P0 |
| `REQ-OPS-03` | MAWB finalisation is an event | §7, §16 | `OPS-02` | `T-0701`, `T-0702` | integration | MAWB entry produces a pre-alert with no further action | P0 |
| `REQ-OPS-04` | LR twelve-state lifecycle | §6.1 | `OPS-03` | `T-0800`, `T-0801` | integration | An LR traverses all twelve states | P0 |
| `REQ-OPS-05` | LR nine field sections | §6.2 | `OPS-03` | `T-0800`, `T-0801` | integration | Every section is captured and persisted | P0 |
| `REQ-OPS-06` | BLIS LR numbering | §6.2 | `OPS-03` | `T-0800`, `T-0801` | unit | Generated numbers match the approved format | P0 |
| `REQ-OPS-07` | Chargeable weight | §5 | `OPS-04` | `T-0805`, `T-0601` | unit | Weight change recalculates the charge | P0 |
| `REQ-OPS-08` | Mode-specific volumetric divisors | §5 | `OPS-04` | `T-0805`, `T-0601` | unit | Each mode computes correctly | P0 |
| `REQ-OPS-09` | Customer references and E-Way Bills | §6.2, §18.2 | `OPS-05` | `T-0806`, `T-1611` | integration | A driver records three invoices with E-Way Bills offline | P0 |
| `REQ-OPS-10` | Five modes representable | §2 | `OPS-06` | `T-0804` | unit | Schema accepts a rail movement without change | P0 |
| `REQ-OPS-11` | Driver and vehicle | §5.1 | `OPS-07` | `T-0900` | integration | A D2D LR requires a vehicle; A2A does not | P1 |
| `REQ-OPS-12` | Assignment notifies both sides | §8 | `OPS-08` | `T-0901` | integration | Both notifications fire on assignment | P0 |
| `REQ-OPS-13` | Pickup capture offline | §18.2 | `OPS-09` | `T-1000`, `T-1610` | e2e | A pickup is completed in airplane mode | P0 |
| `REQ-OPS-14` | Airport weight confirmation | §18.4 | `OPS-10` | `T-1001`, `T-1620` | e2e | Airline weight updates the charge | P0 |
| `REQ-OPS-15` | MAWB entry on mobile | §18.4 | `OPS-10` | `T-1001`, `T-1620` | e2e | MAWB entered on a device produces the pre-alert | P0 |
| `REQ-OPS-16` | Delivery confirmation | §18.3 | `OPS-11` | `T-1002`, `T-1003` | e2e | Delivery confirmed offline with a photo | P0 |
| `REQ-OPS-17` | POD received marking | §18.3 | `OPS-11` | `T-1002`, `T-1003` | integration | POD received advances the LR | P1 |
| `REQ-OPS-18` | Status is not history | §6.1 | `OPS-12` | `T-0802`, `T-0803` | integration | Corrections append rather than overwrite | P0 |
| `REQ-FIN-01` | Sell charges per LR | §9 | `FIN-01` | `T-0602`, `T-0603` | integration | Charges populate on LR creation | P0 |
| `REQ-FIN-02` | Historical rate reproducibility | §9 | `FIN-01` | `T-0602`, `T-0603` | integration | A four-month-old invoice is explainable | P0 |
| `REQ-FIN-03` | Buy costs per LR | §10 | `FIN-02` | `T-0610` | integration | All five cost types recorded | P0 |
| `REQ-FIN-04` | GP derived not stored | §11 | `FIN-03` | `T-1100`, `T-1101` | unit | GP recomputes from stored inputs | P0 |
| `REQ-FIN-05` | GP roll-ups and persona visibility | §11 | `FIN-03` | `T-1100`, `T-1101` | integration | Management, ops and finance each see their scope | P0 |
| `REQ-FIN-06` | Finance PO is a spend limit | §12 | `FIN-04` | `T-1200` | integration | A second active PO is refused | P0 |
| `REQ-FIN-07` | PO drawdown and exhaustion | §12 | `FIN-05` | `T-1201`, `T-1202` | integration | PO exhausts and blocks the next invoice | P0 |
| `REQ-FIN-08` | SAC per charge line | §13.2 | `FIN-06` | `T-1300`, `T-1301` | unit | Each code maps to its SAC | P0 |
| `REQ-FIN-09` | GST determination | §13.1 | `FIN-06` | `T-1300`, `T-1301` | unit | Both intra and inter-state invoices are correct | P0 |
| `REQ-FIN-10` | Invoice generated from LR data | §14 | `FIN-07` | `T-1310`, `T-1311` | integration | An invoice generates with no re-entry | P0 |
| `REQ-FIN-11` | Mandatory invoice content | §14 | `FIN-07` | `T-1310`, `T-1311` | integration | Broekman finance signs off a generated invoice | P0 |
| `REQ-FIN-12` | Consolidated invoice | §14 | `FIN-08` | `T-1312` | integration | A consolidated invoice is approved | P2 |
| `REQ-FIN-13` | IRN-ready | §13.3 | `FIN-09` | `T-1313`, `T-2103` | unit | Payload validates against the schema | P1 |
| `REQ-FIN-14` | Provision and AR | §15 | `FIN-10` | `T-1320` | integration | AR position reconciles to issued invoices | P2 |
| `REQ-SVC-01` | Capture once, generate many | §16 | `SVC-01` | `T-1500`, `T-1501` | integration | One entry produces three outputs | P0 |
| `REQ-SVC-02` | Notification configuration | §19 | `SVC-02` | `T-1510`, `T-1511` | integration | A customer's notification rules are honoured | P0 |
| `REQ-SVC-03` | WhatsApp excluded but present in the enum | §19, §21 | `SVC-02` | `T-1510`, `T-1511` | unit | Selecting WhatsApp does not silently fail | P1 |
| `REQ-SVC-04` | Document access inheritance | derived | `SVC-03` | `T-1400` | rls | A POD is unreachable by a party who cannot see its LR | P0 |
| `REQ-SVC-05` | Pre-alert auto-generation | §16 | `SVC-04` | `T-1410` | e2e | Pre-alert arrives at both recipients | P0 |
| `REQ-SVC-06` | DSR auto-generation | §16 | `SVC-05` | `T-1420` | integration | DSR matches the manual version it replaces | P0 |
| `REQ-MOB-01` | One app, three personas | §18 | `MOB-01` | `T-1600`, `T-1601` | e2e | One login shows the right work per role | P0 |
| `REQ-MOB-02` | Local persistence | §18.1 | `MOB-02` | `T-1703` | e2e | Queue survives app kill and upgrade | P0 |
| `REQ-MOB-03` | Auto-sync on reconnect | §18.1 | `MOB-03` | `T-1700`, `T-1706` | e2e | Queue drains on reconnect | P0 |
| `REQ-MOB-04` | Sync indicator always visible | §18.1 | `MOB-03` | `T-1700`, `T-1706` | e2e | A driver can always tell whether work is saved | P0 |
| `REQ-MOB-05` | Idempotent commands | derived | `MOB-04` | `T-1704`, `T-1705` | integration | A double submission creates one pickup | P0 |
| `REQ-MOB-06` | Conflict policy | §18.1 | `MOB-05` | `T-1707` | integration | A weight conflict is rejected and escalated | P0 |
| `REQ-MOB-07` | Driver module | §18.2 | `MOB-06` | `T-1610`, `T-1611` | e2e | Driver completes a pickup offline | P0 |
| `REQ-MOB-08` | Airport module | §18.4 | `MOB-07` | `T-1620` | e2e | Airport completes its flow offline | P0 |
| `REQ-MOB-09` | Delivery module | §18.3 | `MOB-08` | `T-1630` | e2e | Delivery completes offline | P0 |
| `REQ-MOB-10` | POD photo queue | §18.1, §18.3 | `MOB-09` | `T-1631` | e2e | A photo taken offline arrives on the server | P0 |
| `REQ-MOB-11` | Device registration | derived | `MOB-10` | `T-2580` | integration | A device is registered and later revoked | P1 |
| `REQ-WEB-01` | Operations portal | §8 | `WEB-01` | `T-1900` | e2e | A shipment runs end to end on desktop | P0 |
| `REQ-WEB-02` | Customer portal | §17 | `WEB-02` | `T-1910` | e2e | A customer books, tracks and downloads a document | P1 |
| `REQ-WEB-03` | Admin | §22 | `WEB-04` | — | integration | An admin adds an airport without a developer | P2 |
| `REQ-RPT-01` | Reporting foundation | §20 | `RPT-01` | `T-2000` | integration | A report filters, exports and schedules | P1 |
| `REQ-RPT-02` | Eight operational reports | §20 | `RPT-02` | `T-2001` | integration | All eight verified against live data | P1 |
| `REQ-RPT-03` | Five management reports | §20 | `RPT-03` | `T-2002` | integration | All five verified against live data | P2 |
| `REQ-INT-01` | External services | §3 | `INT-01` | `T-2100`, `T-2101` | integration | Each service connects and is owned | P1 |
| `REQ-DEV-01` | Environments | derived | `DEV-01` | `T-2400`, `T-2401` | manual | Broekman logs into staging | P0 |
| `REQ-DEV-02` | Migration and rollback | derived | `DEV-01` | `T-2400`, `T-2401` | manual | Rollback executed successfully | P0 |
| `REQ-DEV-03` | App distribution | §18 | `DEV-02` | `T-2500`, `T-2510` | manual | App installs on a real driver handset | P0 |

---

## Requirements blocked on a client answer

These cannot be built as specified. Each needs a human decision before its module starts.

| ID | Requirement | What is missing |
|---|---|---|
| `REQ-OPS-06` | BLIS LR numbering | Exact BLIS format not supplied · T-0801 |
| `REQ-FIN-07` | PO drawdown and exhaustion | Whether operations also stops is unanswered · T-0130 |
| `REQ-FIN-13` | IRN-ready | GSP provider not selected · DEC-18 |
| `REQ-SVC-03` | WhatsApp excluded but present in the enum | Degrade behaviour undecided · T-1513 |

---

## Full statements

### `REQ-PLT-01` — Authentication

**Source** `01 §22` · **Module** `PLT-01` · **Priority** P0 · **Test** integration

Seven user types must authenticate: ops, accounts, drivers, airport, delivery, management, customers.

**UAT** · Each persona logs in and sees only their own work

### `REQ-PLT-02` — Tenant isolation

**Source** `01 §4` · **Module** `PLT-02` · **Priority** P0 · **Test** rls

Every tenant-scoped record carries an explicit isolation column; ownership is never inferred by traversal.

**UAT** · Cross-tenant access attempts fail

### `REQ-PLT-03` — Users and memberships

**Source** `01 §22` · **Module** `PLT-03` · **Priority** P1 · **Test** integration

Users belong to accounts with a role determining their experience.

**UAT** · A new user is invited and receives correct access

### `REQ-PLT-04` — Domestic operational roles

**Source** `01 §22` · **Module** `PLT-04` · **Priority** P0 · **Test** integration

Drivers, airport and delivery teams are field roles with no desktop analogue in the current platform.

**UAT** · A driver sees only pickups, not invoices

### `REQ-PLT-05` — Reference data

**Source** `01 §13.2, §5` · **Module** `PLT-05` · **Priority** P0 · **Test** unit

Countries, states, cities, airports, carriers, modes, service types, currencies, charge codes, SAC and UOM must be available as reference data.

**UAT** · Ops selects a domestic airport when creating an LR

### `REQ-PLT-06` — Configuration over hardcoding

**Source** `01 §4 App.A` · **Module** `PLT-07` · **Priority** P1 · **Test** unit

Client specifics must be configuration, not hardcoded. SFR is captured per LR as config, not tied to one customer.

**UAT** · SFR appears for the configured customer only

### `REQ-SEC-01` — RLS coverage

**Source** `01 §4` · **Module** `SEC-01` · **Priority** P0 · **Test** rls

Row-level security is the primary access boundary and must cover every new table.

**UAT** · No table is reachable across tenants

### `REQ-SEC-02` — RLS is tested not assumed

**Source** `01 derived` · **Module** `SEC-01` · **Priority** P0 · **Test** rls

SELECT, INSERT, UPDATE and DELETE must all be proven to fail across tenants.

**UAT** · CI blocks a merge that breaks isolation

### `REQ-SEC-03` — Persona resolved server-side

**Source** `01 §18` · **Module** `PLT-04` · **Priority** P0 · **Test** integration

The device presents a session; the server resolves the persona. A client asserting a role is rejected.

**UAT** · A modified client claiming airport rights is refused

### `REQ-SEC-04` — Buy-side never reaches customers

**Source** `01 §10` · **Module** `WEB-03` · **Priority** P0 · **Test** rls

Buy-side information is internal to Broekman and must never be exposed to customers.

**UAT** · A customer cannot reach cost or GP by any path

### `REQ-SEC-05` — Audit trail

**Source** `01 §6.1` · **Module** `PLT-06` · **Priority** P0 · **Test** integration

Every state transition records timestamp, actor and optional note.

**UAT** · An LR's full history is reconstructable

### `REQ-SEC-06` — Device revocation

**Source** `01 derived` · **Module** `MOB-10` · **Priority** P1 · **Test** integration

Drivers are often contractors on personal handsets carrying customer data. Losing a driver must not mean losing control of the data.

**UAT** · A revoked device cannot sync

### `REQ-SEC-07` — No secrets in the repository

**Source** `01 03 §7` · **Module** `SEC-02` · **Priority** P0 · **Test** manual

A live credential is committed to the repository and must be rotated, not merely removed.

**UAT** · Security review finds no committed secret

### `REQ-COM-01` — Customer master

**Source** `01 §4, §14` · **Module** `COM-01` · **Priority** P0 · **Test** integration

Customers carry legal name, GSTIN, PAN, billing address, state of supply and contacts.

**UAT** · A customer is created with full statutory detail

### `REQ-COM-02` — Billing customer distinct from consignor

**Source** `01 §7` · **Module** `COM-01` · **Priority** P0 · **Test** integration

The party invoiced for an LR is not necessarily the consignor.

**UAT** · An LR is billed to a third party

### `REQ-COM-03` — Vendor categories

**Source** `01 §10` · **Module** `COM-02` · **Priority** P1 · **Test** integration

Vendors include airlines, pickup transporters, delivery transporters and interbranch providers, with validity windows.

**UAT** · Each vendor type is onboarded

### `REQ-COM-04` — Sell rate cards

**Source** `01 §9` · **Module** `COM-03` · **Priority** P0 · **Test** unit

Rate cards are per customer, per mode, per lane, with weight slabs, minimum charges and four unit types.

**UAT** · A rate card is entered and applies correctly

### `REQ-COM-05` — Auto-rating at LR creation

**Source** `01 §9` · **Module** `COM-03` · **Priority** P0 · **Test** integration

Rates auto-apply on LR creation; any line is overridable and the override is logged.

**UAT** · An LR is auto-rated, then a line is overridden with reason

### `REQ-COM-06` — Vendor buy rates

**Source** `01 §10` · **Module** `COM-04` · **Priority** P0 · **Test** integration

Vendor buy rates auto-apply to LR cost lines.

**UAT** · Costs populate automatically per LR

### `REQ-OPS-01` — Booking

**Source** `01 §8` · **Module** `OPS-01` · **Priority** P0 · **Test** integration

A booking arrives from the customer portal or is ops-created, and becomes a draft LR.

**UAT** · Customer books; ops converts to an LR

### `REQ-OPS-02` — Master shipment

**Source** `01 §7` · **Module** `OPS-02` · **Priority** P0 · **Test** integration

One master shipment per flight movement, containing multiple LRs.

**UAT** · Three LRs are consolidated onto one master shipment

### `REQ-OPS-03` — MAWB finalisation is an event

**Source** `01 §7, §16` · **Module** `OPS-02` · **Priority** P0 · **Test** integration

Entering the MAWB must automatically generate and dispatch the pre-alert.

**UAT** · MAWB entry produces a pre-alert with no further action

### `REQ-OPS-04` — LR twelve-state lifecycle

**Source** `01 §6.1` · **Module** `OPS-03` · **Priority** P0 · **Test** integration

DRAFT → ASSIGNED → PICKED_UP → IN_TRANSIT_AIRPORT → AT_AIRPORT → DEPARTED → ARRIVED → OUT_FOR_DELIVERY → DELIVERED → POD_RECEIVED → INVOICED → CLOSED.

**UAT** · An LR traverses all twelve states

### `REQ-OPS-05` — LR nine field sections

**Source** `01 §6.2` · **Module** `OPS-03` · **Priority** P0 · **Test** integration

Header, parties, cargo, customer references, transport, sell charges, buy costs, insurance, special flags.

**UAT** · Every section is captured and persisted

### `REQ-OPS-06` — BLIS LR numbering

**Source** `01 §6.2` · **Module** `OPS-03` · **Priority** P0 · **Test** unit

LR numbers follow Broekman's BLIS convention and are unique per tenant.

**UAT** · Generated numbers match the approved format

> ⚠ **GAP** · Exact BLIS format not supplied · T-0801

### `REQ-OPS-07` — Chargeable weight

**Source** `01 §5` · **Module** `OPS-04` · **Priority** P0 · **Test** unit

chargeable = MAX(actual gross, volumetric), recalculated on any change. Gross actual takes precedence for billing.

**UAT** · Weight change recalculates the charge

### `REQ-OPS-08` — Mode-specific volumetric divisors

**Source** `01 §5` · **Module** `OPS-04` · **Priority** P0 · **Test** unit

Six divisors: 6000 air, 5000 FTL, 4000 PTL, 28000÷4 rail, 1000000 sea.

**UAT** · Each mode computes correctly

### `REQ-OPS-09` — Customer references and E-Way Bills

**Source** `01 §6.2, §18.2` · **Module** `OPS-05` · **Priority** P0 · **Test** integration

Repeating capture of customer invoice number, E-Way Bill (manual), part numbers and quantities.

**UAT** · A driver records three invoices with E-Way Bills offline

### `REQ-OPS-10` — Five modes representable

**Source** `01 §2` · **Module** `OPS-06` · **Priority** P0 · **Test** unit

All five transport modes must be representable in the schema from Phase 1A; only domestic air is activated.

**UAT** · Schema accepts a rail movement without change

### `REQ-OPS-11` — Driver and vehicle

**Source** `01 §5.1` · **Module** `OPS-07` · **Priority** P1 · **Test** integration

Vehicle number and type, and driver, are captured per the mode's mandatory field rules.

**UAT** · A D2D LR requires a vehicle; A2A does not

### `REQ-OPS-12` — Assignment notifies both sides

**Source** `01 §8` · **Module** `OPS-08` · **Priority** P0 · **Test** integration

Assignment notifies the driver on mobile and the customer with the vehicle number.

**UAT** · Both notifications fire on assignment

### `REQ-OPS-13` — Pickup capture offline

**Source** `01 §18.2` · **Module** `OPS-09` · **Priority** P0 · **Test** e2e

Driver captures actual pieces, actual gross weight and references with no network, and confirms with a timestamp.

**UAT** · A pickup is completed in airplane mode

### `REQ-OPS-14` — Airport weight confirmation

**Source** `01 §18.4` · **Module** `OPS-10` · **Priority** P0 · **Test** e2e

Airport team records airline-confirmed weight; chargeable weight is recalculated and displayed.

**UAT** · Airline weight updates the charge

### `REQ-OPS-15` — MAWB entry on mobile

**Source** `01 §18.4` · **Module** `OPS-10` · **Priority** P0 · **Test** e2e

The airport team enters the MAWB on mobile, triggering the pre-alert.

**UAT** · MAWB entered on a device produces the pre-alert

### `REQ-OPS-16` — Delivery confirmation

**Source** `01 §18.3` · **Module** `OPS-11` · **Priority** P0 · **Test** e2e

Delivery date, recipient name and POD photograph are captured at the destination.

**UAT** · Delivery confirmed offline with a photo

### `REQ-OPS-17` — POD received marking

**Source** `01 §18.3` · **Module** `OPS-11` · **Priority** P1 · **Test** integration

POD Received is marked once the signed document is physically in hand.

**UAT** · POD received advances the LR

### `REQ-OPS-18` — Status is not history

**Source** `01 §6.1` · **Module** `OPS-12` · **Priority** P0 · **Test** integration

Every transition is recorded; the status field is never the historical record.

**UAT** · Corrections append rather than overwrite

### `REQ-FIN-01` — Sell charges per LR

**Source** `01 §9` · **Module** `FIN-01` · **Priority** P0 · **Test** integration

Charge lines are created per LR from the applicable rate card.

**UAT** · Charges populate on LR creation

### `REQ-FIN-02` — Historical rate reproducibility

**Source** `01 §9` · **Module** `FIN-01` · **Priority** P0 · **Test** integration

Which rate card version produced a charge is retained after that version expires.

**UAT** · A four-month-old invoice is explainable

### `REQ-FIN-03` — Buy costs per LR

**Source** `01 §10` · **Module** `FIN-02` · **Priority** P0 · **Test** integration

Costs across airline, pickup, delivery, interbranch and other are captured per LR.

**UAT** · All five cost types recorded

### `REQ-FIN-04` — GP derived not stored

**Source** `01 §11` · **Module** `FIN-03` · **Priority** P0 · **Test** unit

GP = revenue (excluding disbursements) minus cost, computed on read.

**UAT** · GP recomputes from stored inputs

### `REQ-FIN-05` — GP roll-ups and persona visibility

**Source** `01 §11` · **Module** `FIN-03` · **Priority** P0 · **Test** integration

Seven roll-up dimensions; visibility configured per persona.

**UAT** · Management, ops and finance each see their scope

### `REQ-FIN-06` — Finance PO is a spend limit

**Source** `01 §12` · **Module** `FIN-04` · **Priority** P0 · **Test** integration

A blanket customer PO authorising total spend. Explicitly not a merchandise PO. One ACTIVE per customer.

**UAT** · A second active PO is refused

### `REQ-FIN-07` — PO drawdown and exhaustion

**Source** `01 §12` · **Module** `FIN-05` · **Priority** P0 · **Test** integration

Invoices draw down the balance; at threshold alert, at zero block invoicing.

**UAT** · PO exhausts and blocks the next invoice

> ⚠ **GAP** · Whether operations also stops is unanswered · T-0130

### `REQ-FIN-08` — SAC per charge line

**Source** `01 §13.2` · **Module** `FIN-06` · **Priority** P0 · **Test** unit

Each charge code carries a fixed SAC. MATHADI is a zero-GST disbursement on a separate line.

**UAT** · Each code maps to its SAC

### `REQ-FIN-09` — GST determination

**Source** `01 §13.1` · **Module** `FIN-06` · **Priority** P0 · **Test** unit

Same origin and destination state → CGST+SGST at half each; different → IGST at full.

**UAT** · Both intra and inter-state invoices are correct

### `REQ-FIN-10` — Invoice generated from LR data

**Source** `01 §14` · **Module** `FIN-07` · **Priority** P0 · **Test** integration

Invoices are generated automatically from LR charge data.

**UAT** · An invoice generates with no re-entry

### `REQ-FIN-11` — Mandatory invoice content

**Source** `01 §14` · **Module** `FIN-07` · **Priority** P0 · **Test** integration

GSTIN, PAN, LUT, CIN, customer GSTIN and PAN, state of supply, IRN, MAWB, LR numbers, SAC, GST split, PO, SFR, references, E-Way Bills, total in words.

**UAT** · Broekman finance signs off a generated invoice

### `REQ-FIN-12` — Consolidated invoice

**Source** `01 §14` · **Module** `FIN-08` · **Priority** P2 · **Test** integration

Multiple LRs on one invoice in Broekman's prescribed format.

**UAT** · A consolidated invoice is approved

### `REQ-FIN-13` — IRN-ready

**Source** `01 §13.3` · **Module** `FIN-09` · **Priority** P1 · **Test** unit

All invoices must be IRN-ready for e-invoicing compliance.

**UAT** · Payload validates against the schema

> ⚠ **GAP** · GSP provider not selected · DEC-18

### `REQ-FIN-14` — Provision and AR

**Source** `01 §15` · **Module** `FIN-10` · **Priority** P2 · **Test** integration

Live submission tracker, ageing and outstanding balances.

**UAT** · AR position reconciles to issued invoices

### `REQ-SVC-01` — Capture once, generate many

**Source** `01 §16` · **Module** `SVC-01` · **Priority** P0 · **Test** integration

Entering the MAWB must simultaneously produce the pre-alert, feed the DSR and update the portal, with no separate data entry.

**UAT** · One entry produces three outputs

### `REQ-SVC-02` — Notification configuration

**Source** `01 §19` · **Module** `SVC-02` · **Priority** P0 · **Test** integration

Per customer: event, recipients and channels are configurable.

**UAT** · A customer's notification rules are honoured

### `REQ-SVC-03` — WhatsApp excluded but present in the enum

**Source** `01 §19, §21` · **Module** `SVC-02` · **Priority** P1 · **Test** unit

WHATSAPP is a channel value but the API is out of Phase 1A; it must degrade safely.

**UAT** · Selecting WhatsApp does not silently fail

> ⚠ **GAP** · Degrade behaviour undecided · T-1513

### `REQ-SVC-04` — Document access inheritance

**Source** `01 derived` · **Module** `SVC-03` · **Priority** P0 · **Test** rls

Documents inherit the access control of the record they belong to.

**UAT** · A POD is unreachable by a party who cannot see its LR

### `REQ-SVC-05` — Pre-alert auto-generation

**Source** `01 §16` · **Module** `SVC-04` · **Priority** P0 · **Test** e2e

Generated on MAWB entry from master shipment and linked LRs, sent to customer and destination agent.

**UAT** · Pre-alert arrives at both recipients

### `REQ-SVC-06` — DSR auto-generation

**Source** `01 §16` · **Module** `SVC-05` · **Priority** P0 · **Test** integration

Generated from live operational data; replaces the WhatsApp pre-alert and the manual spreadsheet.

**UAT** · DSR matches the manual version it replaces

### `REQ-MOB-01` — One app, three personas

**Source** `01 §18` · **Module** `MOB-01` · **Priority** P0 · **Test** e2e

Driver, airport and delivery share one application with server-resolved personas.

**UAT** · One login shows the right work per role

### `REQ-MOB-02` — Local persistence

**Source** `01 §18.1` · **Module** `MOB-02` · **Priority** P0 · **Test** e2e

Assigned LRs are downloaded; all data entry works with no network.

**UAT** · Queue survives app kill and upgrade

### `REQ-MOB-03` — Auto-sync on reconnect

**Source** `01 §18.1` · **Module** `MOB-03` · **Priority** P0 · **Test** e2e

Pending changes sync automatically when connectivity returns.

**UAT** · Queue drains on reconnect

### `REQ-MOB-04` — Sync indicator always visible

**Source** `01 §18.1` · **Module** `MOB-03` · **Priority** P0 · **Test** e2e

Online, offline or syncing must be visible at all times, with the pending queue shown to the user.

**UAT** · A driver can always tell whether work is saved

### `REQ-MOB-05` — Idempotent commands

**Source** `01 derived` · **Module** `MOB-04` · **Priority** P0 · **Test** integration

A retried command must produce exactly one server-side effect.

**UAT** · A double submission creates one pickup

### `REQ-MOB-06` — Conflict policy

**Source** `01 §18.1` · **Module** `MOB-05` · **Priority** P0 · **Test** integration

LWW on non-critical fields; flag for manual review on weight and billing fields.

**UAT** · A weight conflict is rejected and escalated

### `REQ-MOB-07` — Driver module

**Source** `01 §18.2` · **Module** `MOB-06` · **Priority** P0 · **Test** e2e

My Pickups Today and LR Detail with actuals and references.

**UAT** · Driver completes a pickup offline

### `REQ-MOB-08` — Airport module

**Source** `01 §18.4` · **Module** `MOB-07` · **Priority** P0 · **Test** e2e

Arrivals, weight confirmation and MAWB entry.

**UAT** · Airport completes its flow offline

### `REQ-MOB-09` — Delivery module

**Source** `01 §18.3` · **Module** `MOB-08` · **Priority** P0 · **Test** e2e

Deliveries, confirmation and POD.

**UAT** · Delivery completes offline

### `REQ-MOB-10` — POD photo queue

**Source** `01 §18.1, §18.3` · **Module** `MOB-09` · **Priority** P0 · **Test** e2e

POD photos are queued for upload and sync when connected.

**UAT** · A photo taken offline arrives on the server

### `REQ-MOB-11` — Device registration

**Source** `01 derived` · **Module** `MOB-10` · **Priority** P1 · **Test** integration

Devices are registered and can be revoked.

**UAT** · A device is registered and later revoked

### `REQ-WEB-01` — Operations portal

**Source** `01 §8` · **Module** `WEB-01` · **Priority** P0 · **Test** e2e

Ops runs the full workflow on desktop.

**UAT** · A shipment runs end to end on desktop

### `REQ-WEB-02` — Customer portal

**Source** `01 §17` · **Module** `WEB-02` · **Priority** P1 · **Test** e2e

Booking, live tracking, documents, invoices and PO balance.

**UAT** · A customer books, tracks and downloads a document

### `REQ-WEB-03` — Admin

**Source** `01 §22` · **Module** `WEB-04` · **Priority** P2 · **Test** integration

Reference data and configuration are maintainable.

**UAT** · An admin adds an airport without a developer

### `REQ-RPT-01` — Reporting foundation

**Source** `01 §20` · **Module** `RPT-01` · **Priority** P1 · **Test** integration

All reports support filtering, export and scheduling.

**UAT** · A report filters, exports and schedules

### `REQ-RPT-02` — Eight operational reports

**Source** `01 §20` · **Module** `RPT-02` · **Priority** P1 · **Test** integration

Booking register, DSR, shipment status, POD pending, invoice submission and related.

**UAT** · All eight verified against live data

### `REQ-RPT-03` — Five management reports

**Source** `01 §20` · **Module** `RPT-03` · **Priority** P2 · **Test** integration

GP, customer revenue, transporter cost, PO utilisation, consolidated invoice.

**UAT** · All five verified against live data

### `REQ-INT-01` — External services

**Source** `01 §3` · **Module** `INT-01` · **Priority** P1 · **Test** integration

Supabase, Vercel, Resend and Sentry are the stated stack; push and storage are added for mobile.

**UAT** · Each service connects and is owned

### `REQ-DEV-01` — Environments

**Source** `01 derived` · **Module** `DEV-01` · **Priority** P0 · **Test** manual

Dev, staging and production, with staging reachable by Broekman for UAT.

**UAT** · Broekman logs into staging

### `REQ-DEV-02` — Migration and rollback

**Source** `01 derived` · **Module** `DEV-01` · **Priority** P0 · **Test** manual

Forward migration and rollback both rehearsed against production-like data.

**UAT** · Rollback executed successfully

### `REQ-DEV-03` — App distribution

**Source** `01 §18` · **Module** `DEV-02` · **Priority** P0 · **Test** manual

Apps must reach Broekman field devices.

**UAT** · App installs on a real driver handset
