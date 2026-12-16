# MODULE CATALOG & CONTRACTS

**Generated from `data_modules.py`. Do not hand-edit.**

No module enters development without its contract complete and its Module Start Gate passed.

61 modules across 11 groups.

`platform_state` uses the Part-2 marking. **UNKNOWN is the honest default** — no engineer has read
the Trizel codebase, so existing-platform state cannot be confirmed for any module (`BLK-01`).

## Summary

| Group | Modules | NEW | EXTEND/REUSE | P0 reqs |
|---|---:|---:|---:|---:|
| PLATFORM | 7 | 1 | 6 | 6 |
| COMMERCIAL | 5 | 0 | 5 | 7 |
| OPERATIONS | 12 | 12 | 0 | 16 |
| FINANCE | 10 | 7 | 3 | 11 |
| SERVICES | 5 | 3 | 2 | 5 |
| MOBILE | 10 | 10 | 0 | 10 |
| WEB | 4 | 1 | 3 | 2 |
| REPORTING | 3 | 2 | 1 | 0 |
| SECURITY | 2 | 0 | 1 | 3 |
| INTEGRATIONS | 1 | 0 | 1 | 0 |
| DEVOPS | 2 | 1 | 1 | 3 |

## Platform-state distribution

| State | Count | Meaning |
|---|---:|---|
| `VERIFIED` | 0 | Confirmed by inspection |
| `PARTIAL` | 18 | Exists, insufficient |
| `STUB` | 1 | Present but not wired |
| `MISSING` | 35 | Does not exist |
| `UNKNOWN` | 7 | Cannot be established without repository access |

---

# PLATFORM

## `PLT-01` — Authentication

> Establish who the user is, across web and mobile, surviving a shift with no signal.

| Field | Value |
|---|---|
| **Build class** | REUSE |
| **Existing platform state** | `UNKNOWN` |
| **Business owner** | Broekman Business Owner |
| **Product owner** | Product Owner |
| **Technical owner** | Backend Lead |
| **Gates milestone** | M4 |
| **Dependencies** | — |
| **Inputs** | Credentials, OTP |
| **Outputs** | Authenticated session |
| **Data entities** | Supabase Auth tables (existing) |
| **APIs** | Supabase Auth |
| **Events** | — |
| **Permissions** | — |
| **UI** | Login, OTP, password reset |
| **Mobile** | Login, long-lived session |
| **Reports** | — |
| **Notifications** | — |
| **External dependencies** | — |
| **Requirements** | `REQ-PLT-01` |
| **NERV tasks** | `T-1602` |
| **Open decisions** | — |

**Acceptance criteria** · A user logs in on web and mobile. Session survives app restart and 12h offline.

**Definition of Done** · Code reviewed · unit tests pass · integration tests pass · RLS tests pass · acceptance criteria demonstrated · no P0/P1 defects · docs updated

---

## `PLT-02` — Tenant & Account Isolation

> The single isolation boundary every business record is scoped by. Gates every migration.

| Field | Value |
|---|---|
| **Build class** | REUSE + VERIFY |
| **Existing platform state** | `UNKNOWN` |
| **Business owner** | Broekman Business Owner |
| **Product owner** | Product Owner |
| **Technical owner** | Database Engineer |
| **Gates milestone** | M3 |
| **Dependencies** | `PLT-01` |
| **Inputs** | Authenticated session |
| **Outputs** | Tenant context for every query |
| **Data entities** | accounts, memberships (Makerkit, existing) |
| **APIs** | Server-derived context. Client never asserts tenant. |
| **Events** | — |
| **Permissions** | All |
| **UI** | — |
| **Mobile** | — |
| **Reports** | — |
| **Notifications** | — |
| **External dependencies** | — |
| **Requirements** | `REQ-PLT-02` |
| **NERV tasks** | `T-0203`, `T-0231`, `T-0411` |
| **Open decisions** | `DEC-01` |

**Acceptance criteria** · No cross-tenant read or write is possible on any new table, proven by test.

**Definition of Done** · Migration applied and reversed cleanly · constraints verified · RLS policy written and tested cross-tenant · tenant-leading index present · rollback rehearsed

---

## `PLT-03` — Users & Memberships

> People and their relationship to an account.

| Field | Value |
|---|---|
| **Build class** | REUSE |
| **Existing platform state** | `UNKNOWN` |
| **Business owner** | Broekman Business Owner |
| **Product owner** | Product Owner |
| **Technical owner** | Backend Lead |
| **Gates milestone** | M4 |
| **Dependencies** | `PLT-02` |
| **Inputs** | Invitations |
| **Outputs** | Membership rows |
| **Data entities** | users, memberships (existing) |
| **APIs** | — |
| **Events** | — |
| **Permissions** | — |
| **UI** | User list, invite flow |
| **Mobile** | — |
| **Reports** | — |
| **Notifications** | — |
| **External dependencies** | — |
| **Requirements** | `REQ-PLT-03` |
| **NERV tasks** | — |
| **Open decisions** | — |

**Acceptance criteria** · A user can be invited, accept, and appear with the right role.

**Definition of Done** · Code reviewed · unit tests pass · integration tests pass · RLS tests pass · acceptance criteria demonstrated · no P0/P1 defects · docs updated

---

## `PLT-04` — Roles & Permissions (RBAC)

> Field and office roles with distinct permissions, including the ones that gate GP and cost visibility.

| Field | Value |
|---|---|
| **Build class** | EXTEND |
| **Existing platform state** | `PARTIAL` |
| **Business owner** | Broekman Business Owner |
| **Product owner** | Product Owner |
| **Technical owner** | Backend Lead |
| **Gates milestone** | M4 |
| **Dependencies** | `PLT-03` |
| **Inputs** | Role assignment |
| **Outputs** | Permission set per user per account |
| **Data entities** | roles, permissions (existing) + domestic operational roles |
| **APIs** | Server-side persona resolution |
| **Events** | — |
| **Permissions** | Defines them all |
| **UI** | Role management |
| **Mobile** | Persona resolved server-side, never client-asserted |
| **Reports** | — |
| **Notifications** | — |
| **External dependencies** | — |
| **Requirements** | `REQ-PLT-04`, `REQ-SEC-03` |
| **NERV tasks** | `T-0430`, `T-0431`, `T-0432` |
| **Open decisions** | — |

**Acceptance criteria** · Driver, airport, delivery, accounts and management roles exist. A client asserting a role is rejected server-side.

**Definition of Done** · Code reviewed · unit tests pass · integration tests pass · RLS tests pass · acceptance criteria demonstrated · no P0/P1 defects · docs updated

---

## `PLT-05` — Reference Data

> Countries, states, cities, airports, carriers, modes, service types, currencies, charge codes, SAC, UOM.

| Field | Value |
|---|---|
| **Build class** | REUSE + EXTEND |
| **Existing platform state** | `PARTIAL` |
| **Business owner** | Broekman Business Owner |
| **Product owner** | Product Owner |
| **Technical owner** | Database Engineer |
| **Gates milestone** | M4 |
| **Dependencies** | `PLT-02` |
| **Inputs** | Seed data |
| **Outputs** | Lookup tables |
| **Data entities** | Existing reference tables + domestic additions |
| **APIs** | — |
| **Events** | — |
| **Permissions** | — |
| **UI** | Admin reference management |
| **Mobile** | — |
| **Reports** | — |
| **Notifications** | — |
| **External dependencies** | — |
| **Requirements** | `REQ-PLT-05` |
| **NERV tasks** | `T-0420`, `T-0421`, `T-0422`, `T-0423` |
| **Open decisions** | — |

**Acceptance criteria** · Domestic airports, cities, states, SAC codes and domestic charge codes are queryable. No Broekman-specific copies.

**Definition of Done** · Migration applied and reversed cleanly · constraints verified · RLS policy written and tested cross-tenant · tenant-leading index present · rollback rehearsed

---

## `PLT-06` — Audit Trail

> Every material action attributable: who, what, when, previous value. Non-repudiable for financial actions.

| Field | Value |
|---|---|
| **Build class** | EXTEND |
| **Existing platform state** | `PARTIAL` |
| **Business owner** | Broekman Business Owner |
| **Product owner** | Product Owner |
| **Technical owner** | Backend Lead |
| **Gates milestone** | M13 |
| **Dependencies** | `SVC-01` |
| **Inputs** | Domain events |
| **Outputs** | Queryable audit history |
| **Data entities** | audit records |
| **APIs** | — |
| **Events** | Consumes all |
| **Permissions** | — |
| **UI** | — |
| **Mobile** | — |
| **Reports** | — |
| **Notifications** | — |
| **External dependencies** | — |
| **Requirements** | `REQ-SEC-05` |
| **NERV tasks** | `T-1801` |
| **Open decisions** | — |

**Acceptance criteria** · Any LR, charge, invoice or PO change is reconstructable with actor and timestamp.

**Definition of Done** · Code reviewed · unit tests pass · integration tests pass · RLS tests pass · acceptance criteria demonstrated · no P0/P1 defects · docs updated

---

## `PLT-07` — Tenant Configuration

> Per-tenant settings: notification rules, invoice format, thresholds, feature toggles.

| Field | Value |
|---|---|
| **Build class** | NEW |
| **Existing platform state** | `UNKNOWN` |
| **Business owner** | Broekman Business Owner |
| **Product owner** | Product Owner |
| **Technical owner** | Backend Lead |
| **Gates milestone** | M4 |
| **Dependencies** | `PLT-02` |
| **Inputs** | Admin configuration |
| **Outputs** | Runtime config |
| **Data entities** | tenant_config |
| **APIs** | — |
| **Events** | — |
| **Permissions** | — |
| **UI** | Settings |
| **Mobile** | — |
| **Reports** | — |
| **Notifications** | — |
| **External dependencies** | — |
| **Requirements** | `REQ-PLT-06` |
| **NERV tasks** | — |
| **Open decisions** | — |

**Acceptance criteria** · Broekman-specific behaviour is configuration, never hardcoded.

**Definition of Done** · Code reviewed · unit tests pass · integration tests pass · RLS tests pass · acceptance criteria demonstrated · no P0/P1 defects · docs updated

---

# COMMERCIAL

## `COM-01` — Customers

> The commercial entity receiving Broekman's service, distinct from consignor and from user.

| Field | Value |
|---|---|
| **Build class** | EXTEND |
| **Existing platform state** | `PARTIAL` |
| **Business owner** | Broekman Business Owner |
| **Product owner** | Product Owner |
| **Technical owner** | Backend Lead |
| **Gates milestone** | M4 |
| **Dependencies** | `PLT-02` |
| **Inputs** | Customer onboarding |
| **Outputs** | Customer master |
| **Data entities** | customers (existing) + GSTIN, PAN, billing address, state of supply, contacts |
| **APIs** | CRUD |
| **Events** | — |
| **Permissions** | customers.manage / customers.view |
| **UI** | Customer list + detail |
| **Mobile** | — |
| **Reports** | Customer revenue |
| **Notifications** | — |
| **External dependencies** | — |
| **Requirements** | `REQ-COM-01`, `REQ-COM-02` |
| **NERV tasks** | `T-0500`, `T-0501` |
| **Open decisions** | — |

**Acceptance criteria** · A customer carries GSTIN, PAN and state of supply, and can be billed independently of the consignor.

**Definition of Done** · Code reviewed · unit tests pass · integration tests pass · RLS tests pass · acceptance criteria demonstrated · no P0/P1 defects · docs updated

---

## `COM-02` — Vendors & Partner Network

> Airlines, pickup transporters, delivery transporters, interbranch providers.

| Field | Value |
|---|---|
| **Build class** | EXTEND |
| **Existing platform state** | `PARTIAL` |
| **Business owner** | Broekman Business Owner |
| **Product owner** | Product Owner |
| **Technical owner** | Backend Lead |
| **Gates milestone** | M4 |
| **Dependencies** | `PLT-02` |
| **Inputs** | Vendor onboarding |
| **Outputs** | Vendor master |
| **Data entities** | vendor_relationships (existing) + categories |
| **APIs** | CRUD |
| **Events** | — |
| **Permissions** | vendors.manage |
| **UI** | Vendor list + detail |
| **Mobile** | — |
| **Reports** | — |
| **Notifications** | — |
| **External dependencies** | — |
| **Requirements** | `REQ-COM-03` |
| **NERV tasks** | `T-0502`, `T-0503` |
| **Open decisions** | — |

**Acceptance criteria** · All four vendor categories exist with validity windows.

**Definition of Done** · Code reviewed · unit tests pass · integration tests pass · RLS tests pass · acceptance criteria demonstrated · no P0/P1 defects · docs updated

---

## `COM-03` — Rate Cards — Sell

> Broekman's agreed sell rates per customer, mode and lane. Auto-applied at LR creation.

| Field | Value |
|---|---|
| **Build class** | EXTEND |
| **Existing platform state** | `PARTIAL` |
| **Business owner** | Broekman Business Owner |
| **Product owner** | Product Owner |
| **Technical owner** | Backend Lead |
| **Gates milestone** | M8 |
| **Dependencies** | `COM-01`, `PLT-05` |
| **Inputs** | Rate card entry by Broekman |
| **Outputs** | Applicable rate lines |
| **Data entities** | rate_cards, rate_card_lines (existing, shape UNKNOWN) |
| **APIs** | Rate resolution |
| **Events** | — |
| **Permissions** | rate_cards.manage |
| **UI** | Rate card authoring (existing) |
| **Mobile** | — |
| **Reports** | — |
| **Notifications** | — |
| **External dependencies** | Broekman must enter the rate data · client obligation, not SVaaN's |
| **Requirements** | `REQ-COM-04`, `REQ-COM-05` |
| **NERV tasks** | `T-0600`, `T-0602` |
| **Open decisions** | — |

**Acceptance criteria** · An active card matches on customer+mode+date, route with null wildcard, and weight slab. Amount = MAX(weight x rate, minimum).

**Definition of Done** · Code reviewed · unit tests pass · integration tests pass · RLS tests pass · acceptance criteria demonstrated · no P0/P1 defects · docs updated

---

## `COM-04` — Vendor Buy Rates

> Contracted vendor costs, auto-applied to LR cost lines. Never visible to customers.

| Field | Value |
|---|---|
| **Build class** | EXTEND |
| **Existing platform state** | `PARTIAL` |
| **Business owner** | Broekman Business Owner |
| **Product owner** | Product Owner |
| **Technical owner** | Backend Lead |
| **Gates milestone** | M8 |
| **Dependencies** | `COM-02` |
| **Inputs** | Vendor rate entry |
| **Outputs** | Applicable cost lines |
| **Data entities** | vendor_rates |
| **APIs** | — |
| **Events** | — |
| **Permissions** | costs.view — explicitly denied to customer role |
| **UI** | — |
| **Mobile** | — |
| **Reports** | — |
| **Notifications** | — |
| **External dependencies** | — |
| **Requirements** | `REQ-COM-06`, `REQ-SEC-04` |
| **NERV tasks** | `T-0610`, `T-0611` |
| **Open decisions** | — |

**Acceptance criteria** · Buy rates auto-apply per LR. No customer-facing query path returns a cost row.

**Definition of Done** · Code reviewed · unit tests pass · integration tests pass · RLS tests pass · acceptance criteria demonstrated · no P0/P1 defects · docs updated

---

## `COM-05` — Charge Codes & Templates

> Canonical charge catalogue with SAC mapping and the disbursement flag.

| Field | Value |
|---|---|
| **Build class** | EXTEND |
| **Existing platform state** | `PARTIAL` |
| **Business owner** | Broekman Business Owner |
| **Product owner** | Product Owner |
| **Technical owner** | Backend Lead |
| **Gates milestone** | M4 |
| **Dependencies** | `PLT-05` |
| **Inputs** | Charge code definitions |
| **Outputs** | Charge catalogue |
| **Data entities** | charge_codes (existing) + sac_code, is_disbursement |
| **APIs** | — |
| **Events** | — |
| **Permissions** | — |
| **UI** | — |
| **Mobile** | — |
| **Reports** | — |
| **Notifications** | — |
| **External dependencies** | — |
| **Requirements** | `REQ-FIN-08` |
| **NERV tasks** | `T-0422` |
| **Open decisions** | — |

**Acceptance criteria** · Every charge code carries its SAC. MATHADI is flagged zero-GST disbursement.

**Definition of Done** · Migration applied and reversed cleanly · constraints verified · RLS policy written and tested cross-tenant · tenant-leading index present · rollback rehearsed

---

# OPERATIONS

## `OPS-01` — Booking

> The customer request that starts the workflow, from portal or ops-created.

| Field | Value |
|---|---|
| **Build class** | NEW / VERIFY |
| **Existing platform state** | `UNKNOWN` |
| **Business owner** | Broekman Business Owner |
| **Product owner** | Product Owner |
| **Technical owner** | Backend Lead |
| **Gates milestone** | M5 |
| **Dependencies** | `COM-01` |
| **Inputs** | Portal submission or ops entry |
| **Outputs** | Booking record, converts to draft LR |
| **Data entities** | bookings |
| **APIs** | CreateBooking, ConvertToLR |
| **Events** | BOOKING_CREATED |
| **Permissions** | bookings.create |
| **UI** | Booking form (ops + portal) |
| **Mobile** | — |
| **Reports** | — |
| **Notifications** | — |
| **External dependencies** | — |
| **Requirements** | `REQ-OPS-01` |
| **NERV tasks** | `T-0700` |
| **Open decisions** | — |

**Acceptance criteria** · A booking from either source converts to a draft LR with data carried forward.

**Definition of Done** · Code reviewed · unit tests pass · integration tests pass · RLS tests pass · acceptance criteria demonstrated · no P0/P1 defects · docs updated

---

## `OPS-02` — Master Shipment & MAWB

> One record per flight movement, containing multiple LRs. MAWB entry is an event, not a field update.

| Field | Value |
|---|---|
| **Build class** | NEW |
| **Existing platform state** | `MISSING` |
| **Business owner** | Broekman Business Owner |
| **Product owner** | Product Owner |
| **Technical owner** | Backend Lead |
| **Gates milestone** | M5 |
| **Dependencies** | `PLT-05`, `OPS-01` |
| **Inputs** | Ops creation, MAWB from airport team |
| **Outputs** | Master shipment with linked LRs |
| **Data entities** | master_shipments |
| **APIs** | CreateMasterShipment, LinkLR, AssignMAWB |
| **Events** | MAWB_ASSIGNED → triggers pre-alert |
| **Permissions** | shipments.manage |
| **UI** | Master shipment list + detail |
| **Mobile** | MAWB entry (airport module) |
| **Reports** | — |
| **Notifications** | Pre-alert on MAWB assignment |
| **External dependencies** | — |
| **Requirements** | `REQ-OPS-02`, `REQ-OPS-03` |
| **NERV tasks** | `T-0701`, `T-0702`, `T-0703` |
| **Open decisions** | `DEC-03` |

**Acceptance criteria** · Entering the MAWB emits MAWB_ASSIGNED and the pre-alert generates without further action.

**Definition of Done** · Code reviewed · unit tests pass · integration tests pass · RLS tests pass · acceptance criteria demonstrated · no P0/P1 defects · docs updated

---

## `OPS-03` — LR — Lorry Receipt

> The central operational record. Nine field sections, twelve-state lifecycle, BLIS numbering.

| Field | Value |
|---|---|
| **Build class** | NEW |
| **Existing platform state** | `MISSING` |
| **Business owner** | Broekman Business Owner |
| **Product owner** | Product Owner |
| **Technical owner** | Backend Lead |
| **Gates milestone** | M5 |
| **Dependencies** | `OPS-02`, `COM-01` |
| **Inputs** | Booking, ops entry, field capture |
| **Outputs** | LR through its full lifecycle |
| **Data entities** | house_records + lr_charge_lines, lr_cost_lines, lr_customer_refs, lr_packages |
| **APIs** | CreateLR, ConfirmLR, transition commands |
| **Events** | LR_CREATED, LR_ASSIGNED, PICKUP_*, WEIGHT_UPDATED, DELIVERY_*, POD_CAPTURED |
| **Permissions** | lr.create / lr.edit / lr.view |
| **UI** | LR desktop form (9 sections) |
| **Mobile** | LR detail, all three personas |
| **Reports** | Booking register, shipment status |
| **Notifications** | — |
| **External dependencies** | — |
| **Requirements** | `REQ-OPS-04`, `REQ-OPS-05`, `REQ-OPS-06` |
| **NERV tasks** | `T-0800`, `T-0801`, `T-0802`, `T-0803` |
| **Open decisions** | — |

**Acceptance criteria** · All 12 states enforced server-side. Every transition records timestamp, actor and note. LR number follows BLIS convention.

**Definition of Done** · Code reviewed · unit tests pass · integration tests pass · RLS tests pass · acceptance criteria demonstrated · no P0/P1 defects · docs updated

---

## `OPS-04` — Cargo & Packages

> Pieces, weights, dimensions, volumetric and chargeable weight.

| Field | Value |
|---|---|
| **Build class** | NEW |
| **Existing platform state** | `MISSING` |
| **Business owner** | Broekman Business Owner |
| **Product owner** | Product Owner |
| **Technical owner** | Backend Lead |
| **Gates milestone** | M5 |
| **Dependencies** | `OPS-03`, `PLT-05` |
| **Inputs** | Ops entry, driver capture, airport capture |
| **Outputs** | Chargeable weight |
| **Data entities** | lr_packages |
| **APIs** | Weight recalculation |
| **Events** | — |
| **Permissions** | — |
| **UI** | — |
| **Mobile** | — |
| **Reports** | — |
| **Notifications** | — |
| **External dependencies** | — |
| **Requirements** | `REQ-OPS-07`, `REQ-OPS-08` |
| **NERV tasks** | `T-0805`, `T-0601` |
| **Open decisions** | — |

**Acceptance criteria** · chargeable = MAX(actual gross, volumetric) recalculated on any change. Correct across all six mode divisors.

**Definition of Done** · Code reviewed · unit tests pass · integration tests pass · RLS tests pass · acceptance criteria demonstrated · no P0/P1 defects · docs updated

---

## `OPS-05` — Customer References & E-Way Bills

> Repeating capture of customer invoice numbers, E-Way Bills, part numbers and quantities.

| Field | Value |
|---|---|
| **Build class** | NEW |
| **Existing platform state** | `MISSING` |
| **Business owner** | Broekman Business Owner |
| **Product owner** | Product Owner |
| **Technical owner** | Backend Lead |
| **Gates milestone** | M5 |
| **Dependencies** | `OPS-03` |
| **Inputs** | Driver capture at pickup |
| **Outputs** | Reference set per LR |
| **Data entities** | lr_customer_refs |
| **APIs** | — |
| **Events** | — |
| **Permissions** | — |
| **UI** | — |
| **Mobile** | Repeating section, driver module, works offline |
| **Reports** | — |
| **Notifications** | — |
| **External dependencies** | — |
| **Requirements** | `REQ-OPS-09` |
| **NERV tasks** | `T-0806`, `T-1611` |
| **Open decisions** | — |

**Acceptance criteria** · N invoice numbers each with E-Way Bill, parts and quantities, captured offline. Manual entry only, no OCR.

**Definition of Done** · Build installs on a physical device · works with network disabled · queue survives app kill · sync verified · acceptance criteria demonstrated on device

---

## `OPS-06` — Transport Legs

> One physical movement segment. Lets A2A and D2D share one model and future modes attach without rewrite.

| Field | Value |
|---|---|
| **Build class** | NEW |
| **Existing platform state** | `MISSING` |
| **Business owner** | Broekman Business Owner |
| **Product owner** | Product Owner |
| **Technical owner** | Solution Architect |
| **Gates milestone** | M5 |
| **Dependencies** | `OPS-03` |
| **Inputs** | Mode and route |
| **Outputs** | Leg sequence per LR |
| **Data entities** | transport_legs |
| **APIs** | — |
| **Events** | — |
| **Permissions** | — |
| **UI** | — |
| **Mobile** | — |
| **Reports** | — |
| **Notifications** | — |
| **External dependencies** | — |
| **Requirements** | `REQ-OPS-10` |
| **NERV tasks** | `T-0804` |
| **Open decisions** | `DEC-15` |

**Acceptance criteria** · A2A has no pickup or delivery leg. D2D has three. Mode is never hardcoded in business logic.

**Definition of Done** · Code reviewed · unit tests pass · integration tests pass · RLS tests pass · acceptance criteria demonstrated · no P0/P1 defects · docs updated

---

## `OPS-07` — Vehicle & Driver

> Driver and vehicle entities for assignment.

| Field | Value |
|---|---|
| **Build class** | NEW |
| **Existing platform state** | `MISSING` |
| **Business owner** | Broekman Business Owner |
| **Product owner** | Product Owner |
| **Technical owner** | Backend Lead |
| **Gates milestone** | M7 |
| **Dependencies** | `PLT-04` |
| **Inputs** | Master data entry |
| **Outputs** | Assignable driver and vehicle records |
| **Data entities** | drivers, vehicles |
| **APIs** | — |
| **Events** | — |
| **Permissions** | — |
| **UI** | Driver and vehicle management |
| **Mobile** | — |
| **Reports** | — |
| **Notifications** | — |
| **External dependencies** | — |
| **Requirements** | `REQ-OPS-11` |
| **NERV tasks** | `T-0900` |
| **Open decisions** | — |

**Acceptance criteria** · A driver can be assigned to an LR and receives it on mobile.

**Definition of Done** · Code reviewed · unit tests pass · integration tests pass · RLS tests pass · acceptance criteria demonstrated · no P0/P1 defects · docs updated

---

## `OPS-08` — Assignment

> Binding an LR to a driver and vehicle, notifying both driver and customer.

| Field | Value |
|---|---|
| **Build class** | NEW |
| **Existing platform state** | `MISSING` |
| **Business owner** | Broekman Business Owner |
| **Product owner** | Product Owner |
| **Technical owner** | Backend Lead |
| **Gates milestone** | M7 |
| **Dependencies** | `OPS-07`, `OPS-03`, `SVC-02` |
| **Inputs** | Ops assignment |
| **Outputs** | LR at ASSIGNED |
| **Data entities** | — |
| **APIs** | AssignDriver |
| **Events** | LR_ASSIGNED, DRIVER_NOTIFIED |
| **Permissions** | — |
| **UI** | — |
| **Mobile** | Appears in driver's list |
| **Reports** | — |
| **Notifications** | Driver push + customer email with vehicle number |
| **External dependencies** | — |
| **Requirements** | `REQ-OPS-12` |
| **NERV tasks** | `T-0901` |
| **Open decisions** | — |

**Acceptance criteria** · Assignment sets ASSIGNED, notifies the driver on mobile and the customer with the vehicle number.

**Definition of Done** · Code reviewed · unit tests pass · integration tests pass · RLS tests pass · acceptance criteria demonstrated · no P0/P1 defects · docs updated

---

## `OPS-09` — Pickup

> Driver capture at the pickup point, offline.

| Field | Value |
|---|---|
| **Build class** | NEW |
| **Existing platform state** | `MISSING` |
| **Business owner** | Broekman Business Owner |
| **Product owner** | Product Owner |
| **Technical owner** | Mobile Lead |
| **Gates milestone** | M7 |
| **Dependencies** | `OPS-08`, `MOB-06` |
| **Inputs** | Driver capture |
| **Outputs** | LR at PICKED_UP with actuals |
| **Data entities** | — |
| **APIs** | ConfirmPickup (idempotent) |
| **Events** | PICKUP_COMPLETED, WEIGHT_UPDATED |
| **Permissions** | — |
| **UI** | — |
| **Mobile** | Driver module — primary surface |
| **Reports** | — |
| **Notifications** | — |
| **External dependencies** | — |
| **Requirements** | `REQ-OPS-13` |
| **NERV tasks** | `T-1000`, `T-1610` |
| **Open decisions** | — |

**Acceptance criteria** · Actuals, refs and E-Way Bills captured with no network. Status advances on sync with the original timestamp preserved.

**Definition of Done** · Build installs on a physical device · works with network disabled · queue survives app kill · sync verified · acceptance criteria demonstrated on device

---

## `OPS-10` — Airport Operations

> Arrival confirmation, airline-confirmed weight, MAWB entry.

| Field | Value |
|---|---|
| **Build class** | NEW |
| **Existing platform state** | `MISSING` |
| **Business owner** | Broekman Business Owner |
| **Product owner** | Product Owner |
| **Technical owner** | Mobile Lead |
| **Gates milestone** | M7 |
| **Dependencies** | `OPS-09`, `OPS-02`, `MOB-07` |
| **Inputs** | Airport team capture |
| **Outputs** | LR at AT_AIRPORT, MAWB on master shipment |
| **Data entities** | — |
| **APIs** | ConfirmAirportArrival, ConfirmAirlineWeight, AssignMAWB |
| **Events** | AIRPORT_RECEIVED, WEIGHT_UPDATED, MAWB_ASSIGNED |
| **Permissions** | — |
| **UI** | — |
| **Mobile** | Airport module |
| **Reports** | — |
| **Notifications** | Pre-alert on MAWB |
| **External dependencies** | — |
| **Requirements** | `REQ-OPS-14`, `REQ-OPS-15` |
| **NERV tasks** | `T-1001`, `T-1620` |
| **Open decisions** | — |

**Acceptance criteria** · Airline weight updates actual and recalculates chargeable. MAWB entry triggers the pre-alert.

**Definition of Done** · Build installs on a physical device · works with network disabled · queue survives app kill · sync verified · acceptance criteria demonstrated on device

---

## `OPS-11` — Delivery & POD

> Delivery confirmation, recipient, POD photograph, POD received marking.

| Field | Value |
|---|---|
| **Build class** | NEW |
| **Existing platform state** | `MISSING` |
| **Business owner** | Broekman Business Owner |
| **Product owner** | Product Owner |
| **Technical owner** | Mobile Lead |
| **Gates milestone** | M7 |
| **Dependencies** | `OPS-10`, `MOB-08`, `MOB-09` |
| **Inputs** | Delivery team capture |
| **Outputs** | LR at DELIVERED then POD_RECEIVED |
| **Data entities** | — |
| **APIs** | ConfirmDelivery, CapturePOD, MarkPODReceived |
| **Events** | DELIVERY_COMPLETED, POD_CAPTURED |
| **Permissions** | — |
| **UI** | — |
| **Mobile** | Delivery module |
| **Reports** | POD pending |
| **Notifications** | — |
| **External dependencies** | — |
| **Requirements** | `REQ-OPS-16`, `REQ-OPS-17` |
| **NERV tasks** | `T-1002`, `T-1003`, `T-1630`, `T-1631` |
| **Open decisions** | — |

**Acceptance criteria** · Delivery captured offline with a photo that survives app kill and uploads on reconnect, under the LR's access control.

**Definition of Done** · Build installs on a physical device · works with network disabled · queue survives app kill · sync verified · acceptance criteria demonstrated on device

---

## `OPS-12` — Milestones & Status

> The status machine and its event history. Status is current state; events are the record.

| Field | Value |
|---|---|
| **Build class** | NEW |
| **Existing platform state** | `MISSING` |
| **Business owner** | Broekman Business Owner |
| **Product owner** | Product Owner |
| **Technical owner** | Solution Architect |
| **Gates milestone** | M5 |
| **Dependencies** | `OPS-03`, `SVC-01` |
| **Inputs** | Transitions from all sources |
| **Outputs** | Status + immutable event history |
| **Data entities** | — |
| **APIs** | — |
| **Events** | All operational events |
| **Permissions** | — |
| **UI** | — |
| **Mobile** | — |
| **Reports** | — |
| **Notifications** | — |
| **External dependencies** | — |
| **Requirements** | `REQ-OPS-18` |
| **NERV tasks** | `T-0802`, `T-0803` |
| **Open decisions** | — |

**Acceptance criteria** · Status never used as history. Corrections append (WEIGHT_CORRECTED), never rewrite.

**Definition of Done** · Code reviewed · unit tests pass · integration tests pass · RLS tests pass · acceptance criteria demonstrated · no P0/P1 defects · docs updated

---

# FINANCE

## `FIN-01` — Sell Charges

> Charge lines on an LR, auto-rated with override logging.

| Field | Value |
|---|---|
| **Build class** | EXTEND |
| **Existing platform state** | `PARTIAL` |
| **Business owner** | Broekman Finance |
| **Product owner** | Product Owner |
| **Technical owner** | Backend Lead |
| **Gates milestone** | M8 |
| **Dependencies** | `COM-03`, `OPS-03` |
| **Inputs** | Rate card match |
| **Outputs** | lr_charge_lines |
| **Data entities** | lr_charge_lines |
| **APIs** | — |
| **Events** | — |
| **Permissions** | charges.edit |
| **UI** | LR charges grid |
| **Mobile** | — |
| **Reports** | — |
| **Notifications** | — |
| **External dependencies** | — |
| **Requirements** | `REQ-FIN-01`, `REQ-FIN-02` |
| **NERV tasks** | `T-0602`, `T-0603`, `T-0604` |
| **Open decisions** | — |

**Acceptance criteria** · Auto-rated lines flagged. Any override logs who, when, previous value and reason.

**Definition of Done** · Code reviewed · unit tests pass · integration tests pass · RLS tests pass · acceptance criteria demonstrated · no P0/P1 defects · docs updated

---

## `FIN-02` — Buy Costs

> Cost lines per LR across airline, pickup, delivery, interbranch, other.

| Field | Value |
|---|---|
| **Build class** | EXTEND |
| **Existing platform state** | `PARTIAL` |
| **Business owner** | Broekman Finance |
| **Product owner** | Product Owner |
| **Technical owner** | Backend Lead |
| **Gates milestone** | M8 |
| **Dependencies** | `COM-04`, `OPS-03` |
| **Inputs** | Vendor rate match |
| **Outputs** | lr_cost_lines |
| **Data entities** | lr_cost_lines |
| **APIs** | — |
| **Events** | — |
| **Permissions** | costs.view — denied to customer |
| **UI** | — |
| **Mobile** | — |
| **Reports** | — |
| **Notifications** | — |
| **External dependencies** | — |
| **Requirements** | `REQ-FIN-03` |
| **NERV tasks** | `T-0610` |
| **Open decisions** | — |

**Acceptance criteria** · Costs captured per LR and never reachable by a customer role.

**Definition of Done** · Code reviewed · unit tests pass · integration tests pass · RLS tests pass · acceptance criteria demonstrated · no P0/P1 defects · docs updated

---

## `FIN-03` — Gross Profit Engine

> GP derived from charges and costs. Never stored. Recomputable historically.

| Field | Value |
|---|---|
| **Build class** | NEW |
| **Existing platform state** | `MISSING` |
| **Business owner** | Broekman Finance |
| **Product owner** | Product Owner |
| **Technical owner** | Backend Lead |
| **Gates milestone** | M8 |
| **Dependencies** | `FIN-01`, `FIN-02` |
| **Inputs** | Charge and cost lines |
| **Outputs** | GP per LR and seven roll-up dimensions |
| **Data entities** | — |
| **APIs** | GP query |
| **Events** | — |
| **Permissions** | gp.view by persona |
| **UI** | GP views |
| **Mobile** | — |
| **Reports** | Gross profit report |
| **Notifications** | — |
| **External dependencies** | — |
| **Requirements** | `REQ-FIN-04`, `REQ-FIN-05` |
| **NERV tasks** | `T-1100`, `T-1101`, `T-1102`, `T-1103` |
| **Open decisions** | `DEC-09` |

**Acceptance criteria** · Revenue excludes disbursements. GP recomputable at any historical point. Management/ops/finance see different scopes. Customer sees none.

**Definition of Done** · Code reviewed · unit tests pass · integration tests pass · RLS tests pass · acceptance criteria demonstrated · no P0/P1 defects · docs updated

---

## `FIN-04` — Spend Authorisation (Finance PO)

> The customer's authorised spend limit. Explicitly NOT the existing procurement PO.

| Field | Value |
|---|---|
| **Build class** | NEW |
| **Existing platform state** | `MISSING` |
| **Business owner** | Broekman Finance |
| **Product owner** | Product Owner |
| **Technical owner** | Backend Lead |
| **Gates milestone** | M8 |
| **Dependencies** | `COM-01` |
| **Inputs** | PO entry by accounts |
| **Outputs** | Active authorisation per customer |
| **Data entities** | spend_authorisation — renamed to avoid collision |
| **APIs** | CRUD |
| **Events** | — |
| **Permissions** | po.manage |
| **UI** | PO register |
| **Mobile** | — |
| **Reports** | PO utilisation |
| **Notifications** | — |
| **External dependencies** | — |
| **Requirements** | `REQ-FIN-06` |
| **NERV tasks** | `T-1200` |
| **Open decisions** | `DEC-11` |

**Acceptance criteria** · One ACTIVE PO per customer enforced. Value, validity, threshold and status all present.

**Definition of Done** · Code reviewed · unit tests pass · integration tests pass · RLS tests pass · acceptance criteria demonstrated · no P0/P1 defects · docs updated

---

## `FIN-05` — PO Drawdown Ledger

> Append-only consumption record. Balance is computed, never stored.

| Field | Value |
|---|---|
| **Build class** | NEW |
| **Existing platform state** | `MISSING` |
| **Business owner** | Broekman Finance |
| **Product owner** | Product Owner |
| **Technical owner** | Backend Lead |
| **Gates milestone** | M8 |
| **Dependencies** | `FIN-04`, `FIN-07` |
| **Inputs** | Invoice issuance |
| **Outputs** | Ledger entries and computed balance |
| **Data entities** | po_drawdown_ledger |
| **APIs** | — |
| **Events** | PO_CONSUMED, PO_THRESHOLD_REACHED, PO_EXHAUSTED |
| **Permissions** | — |
| **UI** | — |
| **Mobile** | — |
| **Reports** | — |
| **Notifications** | Threshold alert to customer finance and Broekman accounts |
| **External dependencies** | — |
| **Requirements** | `REQ-FIN-07` |
| **NERV tasks** | `T-1201`, `T-1202`, `T-1203` |
| **Open decisions** | — |

**Acceptance criteria** · Every consumption is a ledger row. Reversals append. Balance never drifts. Exhaustion blocks invoicing.

**Definition of Done** · Migration applied and reversed cleanly · constraints verified · RLS policy written and tested cross-tenant · tenant-leading index present · rollback rehearsed

---

## `FIN-06` — GST & SAC Engine

> Intra vs inter-state determination, SAC per charge line, disbursement handling.

| Field | Value |
|---|---|
| **Build class** | EXTEND |
| **Existing platform state** | `PARTIAL` |
| **Business owner** | Broekman Finance |
| **Product owner** | Product Owner |
| **Technical owner** | Backend Lead |
| **Gates milestone** | M8 |
| **Dependencies** | `COM-05`, `PLT-05` |
| **Inputs** | Origin and destination state, charge codes |
| **Outputs** | Tax lines |
| **Data entities** | — |
| **APIs** | — |
| **Events** | — |
| **Permissions** | — |
| **UI** | — |
| **Mobile** | — |
| **Reports** | — |
| **Notifications** | — |
| **External dependencies** | — |
| **Requirements** | `REQ-FIN-08`, `REQ-FIN-09` |
| **NERV tasks** | `T-1300`, `T-1301` |
| **Open decisions** | — |

**Acceptance criteria** · Same state → CGST+SGST at half each. Different → IGST at full. SAC auto-applied. MATHADI zero-GST on a separate line.

**Definition of Done** · Code reviewed · unit tests pass · integration tests pass · RLS tests pass · acceptance criteria demonstrated · no P0/P1 defects · docs updated

---

## `FIN-07` — Customer Invoice (AR)

> GST tax invoice generated from LR charge data. A new AR domain, not an extension of InAudit.

| Field | Value |
|---|---|
| **Build class** | NEW |
| **Existing platform state** | `MISSING` |
| **Business owner** | Broekman Finance |
| **Product owner** | Product Owner |
| **Technical owner** | Backend Lead |
| **Gates milestone** | M8 |
| **Dependencies** | `FIN-01`, `FIN-06`, `FIN-04` |
| **Inputs** | LR charges, GST, PO |
| **Outputs** | Statutory tax invoice |
| **Data entities** | customer_invoices, customer_invoice_lines, invoice_lr_links |
| **APIs** | GenerateInvoice |
| **Events** | INVOICE_GENERATED |
| **Permissions** | invoice.generate |
| **UI** | Invoice register + detail |
| **Mobile** | — |
| **Reports** | Invoice submission |
| **Notifications** | — |
| **External dependencies** | — |
| **Requirements** | `REQ-FIN-10`, `REQ-FIN-11` |
| **NERV tasks** | `T-1310`, `T-1311`, `T-1314` |
| **Open decisions** | `DEC-10` |

**Acceptance criteria** · All mandatory fields present: GSTIN, PAN, LUT, CIN, customer GSTIN/PAN, state of supply, IRN, MAWB, LR numbers, SAC, GST split, PO, SFR, refs, E-Way Bills, total in words.

**Definition of Done** · Migration applied and reversed cleanly · constraints verified · RLS policy written and tested cross-tenant · tenant-leading index present · rollback rehearsed · schema FROZEN before first live invoice

---

## `FIN-08` — Consolidated Invoice

> Many LRs on one invoice in Broekman's prescribed format.

| Field | Value |
|---|---|
| **Build class** | NEW |
| **Existing platform state** | `MISSING` |
| **Business owner** | Broekman Finance |
| **Product owner** | Product Owner |
| **Technical owner** | Backend Lead |
| **Gates milestone** | M8 |
| **Dependencies** | `FIN-07` |
| **Inputs** | LR selection + period |
| **Outputs** | Consolidated invoice |
| **Data entities** | — |
| **APIs** | — |
| **Events** | — |
| **Permissions** | — |
| **UI** | — |
| **Mobile** | — |
| **Reports** | — |
| **Notifications** | — |
| **External dependencies** | — |
| **Requirements** | `REQ-FIN-12` |
| **NERV tasks** | `T-1312` |
| **Open decisions** | — |

**Acceptance criteria** · A sample consolidated invoice is approved by Broekman finance.

**Definition of Done** · Code reviewed · unit tests pass · integration tests pass · RLS tests pass · acceptance criteria demonstrated · no P0/P1 defects · docs updated

---

## `FIN-09` — IRN / e-Invoicing

> IRN-ready payload; integration only if a GSP is selected.

| Field | Value |
|---|---|
| **Build class** | NEW |
| **Existing platform state** | `MISSING` |
| **Business owner** | Broekman Finance |
| **Product owner** | Product Owner |
| **Technical owner** | Backend Lead |
| **Gates milestone** | M8 |
| **Dependencies** | `FIN-07` |
| **Inputs** | Invoice |
| **Outputs** | IRN-ready payload or filed IRN |
| **Data entities** | — |
| **APIs** | — |
| **Events** | — |
| **Permissions** | — |
| **UI** | — |
| **Mobile** | — |
| **Reports** | — |
| **Notifications** | — |
| **External dependencies** | GSP vendor · procurement dependent, weeks |
| **Requirements** | `REQ-FIN-13` |
| **NERV tasks** | `T-1313`, `T-2103` |
| **Open decisions** | `DEC-18` |

**Acceptance criteria** · Payload validates against the e-invoicing schema. Integration only when a provider is named.

**Definition of Done** · Code reviewed · unit tests pass · integration tests pass · RLS tests pass · acceptance criteria demonstrated · no P0/P1 defects · docs updated

---

## `FIN-10` — Provision & AR Tracking

> Submission tracker, ageing, outstanding balances.

| Field | Value |
|---|---|
| **Build class** | NEW |
| **Existing platform state** | `MISSING` |
| **Business owner** | Broekman Finance |
| **Product owner** | Product Owner |
| **Technical owner** | Backend Lead |
| **Gates milestone** | M8 |
| **Dependencies** | `FIN-07` |
| **Inputs** | — |
| **Outputs** | AR position |
| **Data entities** | — |
| **APIs** | — |
| **Events** | — |
| **Permissions** | — |
| **UI** | — |
| **Mobile** | — |
| **Reports** | Provision report |
| **Notifications** | — |
| **External dependencies** | — |
| **Requirements** | `REQ-FIN-14` |
| **NERV tasks** | `T-1320` |
| **Open decisions** | — |

**Acceptance criteria** · Ageing and outstanding balances reconcile to issued invoices.

**Definition of Done** · Code reviewed · unit tests pass · integration tests pass · RLS tests pass · acceptance criteria demonstrated · no P0/P1 defects · docs updated

---

# SERVICES

## `SVC-01` — Domain Event Spine

> Transactional outbox plus append-only domain_events. The capture-once-generate-many backbone.

| Field | Value |
|---|---|
| **Build class** | NEW |
| **Existing platform state** | `MISSING` |
| **Business owner** | Broekman Business Owner |
| **Product owner** | Product Owner |
| **Technical owner** | Solution Architect |
| **Gates milestone** | M9 |
| **Dependencies** | `PLT-02` |
| **Inputs** | Business transactions |
| **Outputs** | Durable ordered event stream |
| **Data entities** | domain_events, outbox |
| **APIs** | Event publish/consume |
| **Events** | — |
| **Permissions** | — |
| **UI** | — |
| **Mobile** | — |
| **Reports** | — |
| **Notifications** | — |
| **External dependencies** | — |
| **Requirements** | `REQ-SVC-01` |
| **NERV tasks** | `T-1500`, `T-1501`, `T-1502` |
| **Open decisions** | `DEC-08` |

**Acceptance criteria** · Mutation and event commit in one transaction. A crash after commit still delivers. Consumers idempotent.

**Definition of Done** · Migration applied and reversed cleanly · constraints verified · RLS policy written and tested cross-tenant · tenant-leading index present · rollback rehearsed

---

## `SVC-02` — Notification Engine

> Per-customer event, recipient and channel configuration, driven by events.

| Field | Value |
|---|---|
| **Build class** | EXTEND |
| **Existing platform state** | `PARTIAL` |
| **Business owner** | Broekman Business Owner |
| **Product owner** | Product Owner |
| **Technical owner** | Backend Lead |
| **Gates milestone** | M9 |
| **Dependencies** | `SVC-01`, `COM-01` |
| **Inputs** | Domain events + config |
| **Outputs** | Dispatched notifications |
| **Data entities** | notification_configs |
| **APIs** | — |
| **Events** | — |
| **Permissions** | — |
| **UI** | Notification settings per customer |
| **Mobile** | — |
| **Reports** | — |
| **Notifications** | All |
| **External dependencies** | Resend (email), Expo/FCM/APNs (push) |
| **Requirements** | `REQ-SVC-02`, `REQ-SVC-03` |
| **NERV tasks** | `T-1510`, `T-1511`, `T-1513` |
| **Open decisions** | `DEC-13` |

**Acceptance criteria** · Each event routes to configured recipients on configured channels. WhatsApp degrades safely since it is out of Phase 1A.

**Definition of Done** · Code reviewed · unit tests pass · integration tests pass · RLS tests pass · acceptance criteria demonstrated · no P0/P1 defects · docs updated

---

## `SVC-03` — Document Store

> Versioned document storage inheriting the access control of its parent record.

| Field | Value |
|---|---|
| **Build class** | EXTEND |
| **Existing platform state** | `PARTIAL` |
| **Business owner** | Broekman Business Owner |
| **Product owner** | Product Owner |
| **Technical owner** | Backend Lead |
| **Gates milestone** | M9 |
| **Dependencies** | `PLT-02` |
| **Inputs** | Uploads from web and mobile |
| **Outputs** | Retrievable documents |
| **Data entities** | documents (existing) + domestic types |
| **APIs** | — |
| **Events** | — |
| **Permissions** | — |
| **UI** | — |
| **Mobile** | — |
| **Reports** | — |
| **Notifications** | — |
| **External dependencies** | Supabase Storage |
| **Requirements** | `REQ-SVC-04` |
| **NERV tasks** | `T-1400` |
| **Open decisions** | `DEC-12` |

**Acceptance criteria** · LR, MAWB, tax invoice and POD types stored. No document reachable by a party who cannot see its record.

**Definition of Done** · Code reviewed · unit tests pass · integration tests pass · RLS tests pass · acceptance criteria demonstrated · no P0/P1 defects · docs updated

---

## `SVC-04` — Pre-Alert Generator

> Auto-generated on MAWB assignment, dispatched to customer and destination agent.

| Field | Value |
|---|---|
| **Build class** | NEW |
| **Existing platform state** | `MISSING` |
| **Business owner** | Broekman Business Owner |
| **Product owner** | Product Owner |
| **Technical owner** | Backend Lead |
| **Gates milestone** | M9 |
| **Dependencies** | `SVC-01`, `SVC-02`, `OPS-02` |
| **Inputs** | MAWB_ASSIGNED event |
| **Outputs** | Pre-alert document + dispatch |
| **Data entities** | — |
| **APIs** | — |
| **Events** | PRE_ALERT_GENERATED, PRE_ALERT_SENT |
| **Permissions** | — |
| **UI** | — |
| **Mobile** | — |
| **Reports** | — |
| **Notifications** | — |
| **External dependencies** | — |
| **Requirements** | `REQ-SVC-05` |
| **NERV tasks** | `T-1410` |
| **Open decisions** | — |

**Acceptance criteria** · Entering the MAWB produces and sends the pre-alert with no separate data entry.

**Definition of Done** · Code reviewed · unit tests pass · integration tests pass · RLS tests pass · acceptance criteria demonstrated · no P0/P1 defects · docs updated

---

## `SVC-05` — DSR Generator

> Daily Status Report from live operational data. Replaces WhatsApp and the spreadsheet.

| Field | Value |
|---|---|
| **Build class** | NEW |
| **Existing platform state** | `MISSING` |
| **Business owner** | Broekman Business Owner |
| **Product owner** | Product Owner |
| **Technical owner** | Backend Lead |
| **Gates milestone** | M9 |
| **Dependencies** | `SVC-01`, `OPS-03` |
| **Inputs** | Operational events |
| **Outputs** | DSR |
| **Data entities** | — |
| **APIs** | — |
| **Events** | — |
| **Permissions** | — |
| **UI** | — |
| **Mobile** | — |
| **Reports** | DSR |
| **Notifications** | — |
| **External dependencies** | — |
| **Requirements** | `REQ-SVC-06` |
| **NERV tasks** | `T-1420` |
| **Open decisions** | — |

**Acceptance criteria** · DSR generates from live data with ZERO separate data entry, and matches the manual version it replaces.

**Definition of Done** · Code reviewed · unit tests pass · integration tests pass · RLS tests pass · acceptance criteria demonstrated · no P0/P1 defects · docs updated

---

# MOBILE

## `MOB-01` — Mobile Shell & Auth

> Expo application, navigation, session, server-resolved persona routing.

| Field | Value |
|---|---|
| **Build class** | NEW |
| **Existing platform state** | `MISSING` |
| **Business owner** | Broekman Business Owner |
| **Product owner** | Product Owner |
| **Technical owner** | Mobile Lead |
| **Gates milestone** | M6 |
| **Dependencies** | `PLT-01`, `PLT-04` |
| **Inputs** | Credentials |
| **Outputs** | Authenticated app showing the right persona's work |
| **Data entities** | — |
| **APIs** | — |
| **Events** | — |
| **Permissions** | — |
| **UI** | — |
| **Mobile** | Entire shell |
| **Reports** | — |
| **Notifications** | — |
| **External dependencies** | — |
| **Requirements** | `REQ-MOB-01` |
| **NERV tasks** | `T-1600`, `T-1601`, `T-1602`, `T-1603` |
| **Open decisions** | `DEC-04` |

**Acceptance criteria** · One app serves three personas. Session survives restart and 12h offline. Client cannot assert its persona.

**Definition of Done** · Build installs on a physical device · works with network disabled · queue survives app kill · sync verified · acceptance criteria demonstrated on device

---

## `MOB-02` — Local Persistence

> SQLite schema for cached records, command queue, photo queue and sync cursor.

| Field | Value |
|---|---|
| **Build class** | NEW |
| **Existing platform state** | `MISSING` |
| **Business owner** | Broekman Business Owner |
| **Product owner** | Product Owner |
| **Technical owner** | Mobile Lead |
| **Gates milestone** | M6 |
| **Dependencies** | `MOB-01` |
| **Inputs** | — |
| **Outputs** | Durable local store |
| **Data entities** | cached_lr, command_queue, photo_queue, sync_state, device_meta |
| **APIs** | — |
| **Events** | — |
| **Permissions** | — |
| **UI** | — |
| **Mobile** | — |
| **Reports** | — |
| **Notifications** | — |
| **External dependencies** | — |
| **Requirements** | `REQ-MOB-02` |
| **NERV tasks** | `T-1703` |
| **Open decisions** | `DEC-05` |

**Acceptance criteria** · Queue survives app kill, device restart and app upgrade with pending commands.

**Definition of Done** · Build installs on a physical device · works with network disabled · queue survives app kill · sync verified · acceptance criteria demonstrated on device

---

## `MOB-03` — Sync Engine

> Pull with cursor and atomic local apply; push draining in dependency order.

| Field | Value |
|---|---|
| **Build class** | NEW |
| **Existing platform state** | `MISSING` |
| **Business owner** | Broekman Business Owner |
| **Product owner** | Product Owner |
| **Technical owner** | Mobile Lead |
| **Gates milestone** | M6 |
| **Dependencies** | `MOB-02`, `SVC-01` |
| **Inputs** | Server change log |
| **Outputs** | Converged device state |
| **Data entities** | — |
| **APIs** | — |
| **Events** | — |
| **Permissions** | — |
| **UI** | — |
| **Mobile** | — |
| **Reports** | — |
| **Notifications** | — |
| **External dependencies** | — |
| **Requirements** | `REQ-MOB-03`, `REQ-MOB-04` |
| **NERV tasks** | `T-1700`, `T-1706`, `T-1708`, `T-1709`, `T-1710` |
| **Open decisions** | — |

**Acceptance criteria** · A partial pull applies nothing. Push drains in dependency order with backoff. Sync state always visible.

**Definition of Done** · Build installs on a physical device · works with network disabled · queue survives app kill · sync verified · acceptance criteria demonstrated on device

---

## `MOB-04` — Command Queue & Idempotency

> Client-generated operation IDs guaranteeing exactly-once server effect.

| Field | Value |
|---|---|
| **Build class** | NEW |
| **Existing platform state** | `MISSING` |
| **Business owner** | Broekman Business Owner |
| **Product owner** | Product Owner |
| **Technical owner** | Mobile Lead |
| **Gates milestone** | M6 |
| **Dependencies** | `MOB-02` |
| **Inputs** | — |
| **Outputs** | Reliable command delivery |
| **Data entities** | — |
| **APIs** | — |
| **Events** | — |
| **Permissions** | — |
| **UI** | — |
| **Mobile** | — |
| **Reports** | — |
| **Notifications** | — |
| **External dependencies** | — |
| **Requirements** | `REQ-MOB-05` |
| **NERV tasks** | `T-1704`, `T-1705` |
| **Open decisions** | — |

**Acceptance criteria** · A command submitted twice produces exactly one server-side effect. Never two weight updates.

**Definition of Done** · Build installs on a physical device · works with network disabled · queue survives app kill · sync verified · acceptance criteria demonstrated on device

---

## `MOB-05` — Conflict Resolution

> Server-authoritative. LWW on non-critical, reject-and-escalate on critical fields.

| Field | Value |
|---|---|
| **Build class** | NEW |
| **Existing platform state** | `MISSING` |
| **Business owner** | Broekman Business Owner |
| **Product owner** | Product Owner |
| **Technical owner** | Mobile Lead |
| **Gates milestone** | M6 |
| **Dependencies** | `MOB-04` |
| **Inputs** | — |
| **Outputs** | Resolved or escalated commands |
| **Data entities** | — |
| **APIs** | — |
| **Events** | — |
| **Permissions** | — |
| **UI** | Rejection resolution screen |
| **Mobile** | — |
| **Reports** | — |
| **Notifications** | — |
| **External dependencies** | — |
| **Requirements** | `REQ-MOB-06` |
| **NERV tasks** | `T-1707` |
| **Open decisions** | `DEC-06` |

**Acceptance criteria** · A critical-field conflict is rejected with a reason, shown to the operator, and held until acknowledged.

**Definition of Done** · Build installs on a physical device · works with network disabled · queue survives app kill · sync verified · acceptance criteria demonstrated on device

---

## `MOB-06` — Driver Module

> My Pickups Today, LR detail, actuals and references at pickup.

| Field | Value |
|---|---|
| **Build class** | NEW |
| **Existing platform state** | `MISSING` |
| **Business owner** | Broekman Business Owner |
| **Product owner** | Product Owner |
| **Technical owner** | Mobile Lead |
| **Gates milestone** | M7 |
| **Dependencies** | `MOB-03`, `OPS-09` |
| **Inputs** | — |
| **Outputs** | — |
| **Data entities** | — |
| **APIs** | — |
| **Events** | — |
| **Permissions** | — |
| **UI** | — |
| **Mobile** | Primary driver surface |
| **Reports** | — |
| **Notifications** | — |
| **External dependencies** | — |
| **Requirements** | `REQ-MOB-07` |
| **NERV tasks** | `T-1610`, `T-1611` |
| **Open decisions** | — |

**Acceptance criteria** · A driver completes a pickup end to end with the network disabled.

**Definition of Done** · Build installs on a physical device · works with network disabled · queue survives app kill · sync verified · acceptance criteria demonstrated on device

---

## `MOB-07` — Airport Module

> Arrivals, weight confirmation, MAWB entry.

| Field | Value |
|---|---|
| **Build class** | NEW |
| **Existing platform state** | `MISSING` |
| **Business owner** | Broekman Business Owner |
| **Product owner** | Product Owner |
| **Technical owner** | Mobile Lead |
| **Gates milestone** | M7 |
| **Dependencies** | `MOB-03`, `OPS-10` |
| **Inputs** | — |
| **Outputs** | — |
| **Data entities** | — |
| **APIs** | — |
| **Events** | — |
| **Permissions** | — |
| **UI** | — |
| **Mobile** | Airport surface |
| **Reports** | — |
| **Notifications** | — |
| **External dependencies** | — |
| **Requirements** | `REQ-MOB-08` |
| **NERV tasks** | `T-1620` |
| **Open decisions** | — |

**Acceptance criteria** · Airline weight captured offline, chargeable weight displayed on sync, MAWB entry triggers the pre-alert.

**Definition of Done** · Build installs on a physical device · works with network disabled · queue survives app kill · sync verified · acceptance criteria demonstrated on device

---

## `MOB-08` — Delivery Module

> Deliveries, confirmation, POD capture and marking.

| Field | Value |
|---|---|
| **Build class** | NEW |
| **Existing platform state** | `MISSING` |
| **Business owner** | Broekman Business Owner |
| **Product owner** | Product Owner |
| **Technical owner** | Mobile Lead |
| **Gates milestone** | M7 |
| **Dependencies** | `MOB-03`, `OPS-11` |
| **Inputs** | — |
| **Outputs** | — |
| **Data entities** | — |
| **APIs** | — |
| **Events** | — |
| **Permissions** | — |
| **UI** | — |
| **Mobile** | Delivery surface |
| **Reports** | — |
| **Notifications** | — |
| **External dependencies** | — |
| **Requirements** | `REQ-MOB-09` |
| **NERV tasks** | `T-1630` |
| **Open decisions** | — |

**Acceptance criteria** · Delivery and POD captured offline in a dead zone and synced later.

**Definition of Done** · Build installs on a physical device · works with network disabled · queue survives app kill · sync verified · acceptance criteria demonstrated on device

---

## `MOB-09` — Photo Pipeline

> POD photographs captured offline, queued, compressed, uploaded on reconnect.

| Field | Value |
|---|---|
| **Build class** | NEW |
| **Existing platform state** | `MISSING` |
| **Business owner** | Broekman Business Owner |
| **Product owner** | Product Owner |
| **Technical owner** | Mobile Lead |
| **Gates milestone** | M7 |
| **Dependencies** | `MOB-02`, `SVC-03` |
| **Inputs** | — |
| **Outputs** | — |
| **Data entities** | — |
| **APIs** | — |
| **Events** | — |
| **Permissions** | — |
| **UI** | — |
| **Mobile** | — |
| **Reports** | — |
| **Notifications** | — |
| **External dependencies** | — |
| **Requirements** | `REQ-MOB-10` |
| **NERV tasks** | `T-1631` |
| **Open decisions** | — |

**Acceptance criteria** · A photo captured in airplane mode uploads on reconnect and is retained under the LR's access control. Partial upload retries.

**Definition of Done** · Build installs on a physical device · works with network disabled · queue survives app kill · sync verified · acceptance criteria demonstrated on device

---

## `MOB-10` — Device Management

> Registration, remote revocation, minimum version floor.

| Field | Value |
|---|---|
| **Build class** | NEW |
| **Existing platform state** | `MISSING` |
| **Business owner** | Broekman Business Owner |
| **Product owner** | Product Owner |
| **Technical owner** | Mobile Lead |
| **Gates milestone** | M14 |
| **Dependencies** | `MOB-01`, `PLT-04` |
| **Inputs** | — |
| **Outputs** | — |
| **Data entities** | devices |
| **APIs** | — |
| **Events** | — |
| **Permissions** | — |
| **UI** | — |
| **Mobile** | — |
| **Reports** | — |
| **Notifications** | — |
| **External dependencies** | — |
| **Requirements** | `REQ-MOB-11`, `REQ-SEC-06` |
| **NERV tasks** | `T-2580` |
| **Open decisions** | `DEC-14` |

**Acceptance criteria** · A lost device can be revoked. A client below the minimum version is refused.

**Definition of Done** · Build installs on a physical device · works with network disabled · queue survives app kill · sync verified · acceptance criteria demonstrated on device

---

# WEB

## `WEB-01` — Operations Portal

> The internal desktop surface for the full workflow.

| Field | Value |
|---|---|
| **Build class** | EXTEND |
| **Existing platform state** | `PARTIAL` |
| **Business owner** | Broekman Business Owner |
| **Product owner** | Product Owner |
| **Technical owner** | Frontend Lead |
| **Gates milestone** | M9 |
| **Dependencies** | `OPS-03`, `FIN-07` |
| **Inputs** | — |
| **Outputs** | — |
| **Data entities** | — |
| **APIs** | — |
| **Events** | — |
| **Permissions** | — |
| **UI** | Booking, LR, master shipment, assignment, charges, invoicing |
| **Mobile** | — |
| **Reports** | — |
| **Notifications** | — |
| **External dependencies** | — |
| **Requirements** | `REQ-WEB-01` |
| **NERV tasks** | `T-1900` |
| **Open decisions** | — |

**Acceptance criteria** · Ops runs a complete shipment from booking to invoice on desktop.

**Definition of Done** · Code reviewed · unit tests pass · integration tests pass · RLS tests pass · acceptance criteria demonstrated · no P0/P1 defects · docs updated

---

## `WEB-02` — Customer Portal

> Customer-facing booking, tracking, documents, finance.

| Field | Value |
|---|---|
| **Build class** | EXTEND |
| **Existing platform state** | `PARTIAL` |
| **Business owner** | Broekman Business Owner |
| **Product owner** | Product Owner |
| **Technical owner** | Frontend Lead |
| **Gates milestone** | M9 |
| **Dependencies** | `WEB-03` |
| **Inputs** | — |
| **Outputs** | — |
| **Data entities** | — |
| **APIs** | — |
| **Events** | — |
| **Permissions** | — |
| **UI** | Booking, tracking, documents, invoices, PO balance |
| **Mobile** | — |
| **Reports** | — |
| **Notifications** | — |
| **External dependencies** | — |
| **Requirements** | `REQ-WEB-02` |
| **NERV tasks** | `T-1910` |
| **Open decisions** | — |

**Acceptance criteria** · A customer sees only their own consignments, and no surface exposes cost or GP.

**Definition of Done** · Code reviewed · unit tests pass · integration tests pass · RLS tests pass · acceptance criteria demonstrated · no P0/P1 defects · docs updated

---

## `WEB-03` — Customer-Safe Projection

> A separate read model. Not a filtered view of operational tables.

| Field | Value |
|---|---|
| **Build class** | NEW |
| **Existing platform state** | `MISSING` |
| **Business owner** | Broekman Business Owner |
| **Product owner** | Product Owner |
| **Technical owner** | Security |
| **Gates milestone** | M9 |
| **Dependencies** | `PLT-02`, `FIN-03` |
| **Inputs** | — |
| **Outputs** | Customer-visible dataset with no cost or GP path |
| **Data entities** | — |
| **APIs** | — |
| **Events** | — |
| **Permissions** | — |
| **UI** | — |
| **Mobile** | — |
| **Reports** | — |
| **Notifications** | — |
| **External dependencies** | — |
| **Requirements** | `REQ-SEC-04` |
| **NERV tasks** | `T-1911` |
| **Open decisions** | `DEC-07` |

**Acceptance criteria** · RLS tests in CI prove a customer role cannot reach cost or GP by any query path.

**Definition of Done** · Migration applied and reversed cleanly · constraints verified · RLS policy written and tested cross-tenant · tenant-leading index present · rollback rehearsed

---

## `WEB-04` — Admin

> Reference data, tenant configuration, user administration.

| Field | Value |
|---|---|
| **Build class** | REUSE + EXTEND |
| **Existing platform state** | `PARTIAL` |
| **Business owner** | Broekman Business Owner |
| **Product owner** | Product Owner |
| **Technical owner** | Frontend Lead |
| **Gates milestone** | M9 |
| **Dependencies** | `PLT-05`, `PLT-07` |
| **Inputs** | — |
| **Outputs** | — |
| **Data entities** | — |
| **APIs** | — |
| **Events** | — |
| **Permissions** | — |
| **UI** | — |
| **Mobile** | — |
| **Reports** | — |
| **Notifications** | — |
| **External dependencies** | — |
| **Requirements** | `REQ-WEB-03` |
| **NERV tasks** | — |
| **Open decisions** | — |

**Acceptance criteria** · Reference data and tenant configuration are maintainable without a developer.

**Definition of Done** · Code reviewed · unit tests pass · integration tests pass · RLS tests pass · acceptance criteria demonstrated · no P0/P1 defects · docs updated

---

# REPORTING

## `RPT-01` — Reporting Foundation

> Filtering, export and scheduling, reading from projections rather than operational tables.

| Field | Value |
|---|---|
| **Build class** | EXTEND |
| **Existing platform state** | `PARTIAL` |
| **Business owner** | Broekman Business Owner |
| **Product owner** | Product Owner |
| **Technical owner** | Frontend Lead |
| **Gates milestone** | M9 |
| **Dependencies** | `SVC-01` |
| **Inputs** | — |
| **Outputs** | — |
| **Data entities** | — |
| **APIs** | — |
| **Events** | — |
| **Permissions** | — |
| **UI** | — |
| **Mobile** | — |
| **Reports** | — |
| **Notifications** | — |
| **External dependencies** | — |
| **Requirements** | `REQ-RPT-01` |
| **NERV tasks** | `T-2000` |
| **Open decisions** | — |

**Acceptance criteria** · A report filters, exports to xlsx and pdf, and can be scheduled. Queries do not touch operational tables directly.

**Definition of Done** · Code reviewed · unit tests pass · integration tests pass · RLS tests pass · acceptance criteria demonstrated · no P0/P1 defects · docs updated

---

## `RPT-02` — Operational Reports (8)

> Booking register, DSR, shipment status, POD pending, invoice submission and related. These gate go-live.

| Field | Value |
|---|---|
| **Build class** | NEW |
| **Existing platform state** | `MISSING` |
| **Business owner** | Broekman Business Owner |
| **Product owner** | Product Owner |
| **Technical owner** | Frontend Lead |
| **Gates milestone** | M9 |
| **Dependencies** | `RPT-01`, `OPS-03` |
| **Inputs** | — |
| **Outputs** | — |
| **Data entities** | — |
| **APIs** | — |
| **Events** | — |
| **Permissions** | — |
| **UI** | — |
| **Mobile** | — |
| **Reports** | — |
| **Notifications** | — |
| **External dependencies** | — |
| **Requirements** | `REQ-RPT-02` |
| **NERV tasks** | `T-2001` |
| **Open decisions** | — |

**Acceptance criteria** · All eight verified against live data by Broekman operations.

**Definition of Done** · Code reviewed · unit tests pass · integration tests pass · RLS tests pass · acceptance criteria demonstrated · no P0/P1 defects · docs updated

---

## `RPT-03` — Management & Financial Reports (5)

> GP, customer revenue, transporter cost, PO utilisation, consolidated invoice.

| Field | Value |
|---|---|
| **Build class** | NEW |
| **Existing platform state** | `MISSING` |
| **Business owner** | Broekman Business Owner |
| **Product owner** | Product Owner |
| **Technical owner** | Frontend Lead |
| **Gates milestone** | M9 |
| **Dependencies** | `RPT-01`, `FIN-03` |
| **Inputs** | — |
| **Outputs** | — |
| **Data entities** | — |
| **APIs** | — |
| **Events** | — |
| **Permissions** | — |
| **UI** | — |
| **Mobile** | — |
| **Reports** | — |
| **Notifications** | — |
| **External dependencies** | — |
| **Requirements** | `REQ-RPT-03` |
| **NERV tasks** | `T-2002` |
| **Open decisions** | — |

**Acceptance criteria** · All five verified against live data by Broekman finance. May follow go-live per the agreed cut.

**Definition of Done** · Code reviewed · unit tests pass · integration tests pass · RLS tests pass · acceptance criteria demonstrated · no P0/P1 defects · docs updated

---

# SECURITY

## `SEC-01` — RLS & Tenant Isolation

> The database-level security boundary, tested rather than assumed.

| Field | Value |
|---|---|
| **Build class** | EXTEND |
| **Existing platform state** | `UNKNOWN` |
| **Business owner** | SVaaN |
| **Product owner** | Product Owner |
| **Technical owner** | Security |
| **Gates milestone** | M3 |
| **Dependencies** | `PLT-02` |
| **Inputs** | — |
| **Outputs** | — |
| **Data entities** | — |
| **APIs** | — |
| **Events** | — |
| **Permissions** | — |
| **UI** | — |
| **Mobile** | — |
| **Reports** | — |
| **Notifications** | — |
| **External dependencies** | — |
| **Requirements** | `REQ-SEC-01`, `REQ-SEC-02` |
| **NERV tasks** | `T-0207`, `T-0411`, `T-0412`, `T-2202` |
| **Open decisions** | — |

**Acceptance criteria** · Every new table has a policy. Cross-tenant SELECT, INSERT, UPDATE and DELETE all fail, proven in CI.

**Definition of Done** · Migration applied and reversed cleanly · constraints verified · RLS policy written and tested cross-tenant · tenant-leading index present · rollback rehearsed

---

## `SEC-02` — Secrets Management

> No credential in the repository. Rotation procedure that works.

| Field | Value |
|---|---|
| **Build class** | REDESIGN |
| **Existing platform state** | `STUB` |
| **Business owner** | SVaaN |
| **Product owner** | Product Owner |
| **Technical owner** | DevOps |
| **Gates milestone** | M1 |
| **Dependencies** | — |
| **Inputs** | — |
| **Outputs** | — |
| **Data entities** | — |
| **APIs** | — |
| **Events** | — |
| **Permissions** | — |
| **UI** | — |
| **Mobile** | — |
| **Reports** | — |
| **Notifications** | — |
| **External dependencies** | — |
| **Requirements** | `REQ-SEC-07` |
| **NERV tasks** | `T-0220`, `T-1803` |
| **Open decisions** | — |

**Acceptance criteria** · Committed Gemini key rotated. All secrets resolve from a managed store. Rotation tested without downtime.

**Definition of Done** · Rotation rehearsed · no secret in git · access reviewed

---

# INTEGRATIONS

## `INT-01` — External Services

> Every third-party account and integration the product depends on.

| Field | Value |
|---|---|
| **Build class** | EXTEND |
| **Existing platform state** | `PARTIAL` |
| **Business owner** | SVaaN |
| **Product owner** | Product Owner |
| **Technical owner** | DevOps |
| **Gates milestone** | M9 |
| **Dependencies** | — |
| **Inputs** | — |
| **Outputs** | — |
| **Data entities** | — |
| **APIs** | — |
| **Events** | — |
| **Permissions** | — |
| **UI** | — |
| **Mobile** | — |
| **Reports** | — |
| **Notifications** | — |
| **External dependencies** | Supabase, Resend, Expo/FCM/APNs, Sentry, Grafana, GSP |
| **Requirements** | `REQ-INT-01` |
| **NERV tasks** | `T-2100`, `T-2101`, `T-2102`, `T-2104` |
| **Open decisions** | — |

**Acceptance criteria** · Each service has a named owner, credentials in the vault, and a tested connection.

**Definition of Done** · Connection tested · ownership documented · credentials in vault

---

# DEVOPS

## `DEV-01` — Environments & CI/CD

> Dev, staging and production with an automated pipeline that gates on tests.

| Field | Value |
|---|---|
| **Build class** | EXTEND |
| **Existing platform state** | `UNKNOWN` |
| **Business owner** | SVaaN |
| **Product owner** | Product Owner |
| **Technical owner** | DevOps |
| **Gates milestone** | M13 |
| **Dependencies** | — |
| **Inputs** | — |
| **Outputs** | — |
| **Data entities** | — |
| **APIs** | — |
| **Events** | — |
| **Permissions** | — |
| **UI** | — |
| **Mobile** | — |
| **Reports** | — |
| **Notifications** | — |
| **External dependencies** | — |
| **Requirements** | `REQ-DEV-01`, `REQ-DEV-02` |
| **NERV tasks** | `T-2400`, `T-2401`, `T-2402`, `T-2403` |
| **Open decisions** | — |

**Acceptance criteria** · Pipeline builds, tests, migrates and deploys. RLS tests block merge. A staging environment exists for Broekman UAT.

**Definition of Done** · Pipeline green · rollback rehearsed · staging reachable by client

---

## `DEV-02` — Store Distribution

> Apple and Google accounts, signing, compliance assets, distribution channel.

| Field | Value |
|---|---|
| **Build class** | NEW |
| **Existing platform state** | `MISSING` |
| **Business owner** | SVaaN |
| **Product owner** | Product Owner |
| **Technical owner** | Mobile Lead |
| **Gates milestone** | M14 |
| **Dependencies** | — |
| **Inputs** | — |
| **Outputs** | — |
| **Data entities** | — |
| **APIs** | — |
| **Events** | — |
| **Permissions** | — |
| **UI** | — |
| **Mobile** | — |
| **Reports** | — |
| **Notifications** | — |
| **External dependencies** | Apple, Google, Broekman IT · 2 to 8 weeks depending on path |
| **Requirements** | `REQ-DEV-03` |
| **NERV tasks** | `T-2500`, `T-2510`, `T-2530`, `T-2570` |
| **Open decisions** | `DEC-17` |

**Acceptance criteria** · Both apps installable on a real Broekman field device through the chosen channel.

**Definition of Done** · Installed on a Broekman device · update mechanism tested · keystore backed up

---
