# NERV DEPENDENCY GRAPH

**Generated 2026-08-31.**

## The spine

```
Q-04/Q-05 (HUMAN: Broekman workshop)      D-GIT (HUMAN: repo hosting)
        │                                       │
        ▼                                       ▼
  OPS-03 LR schema  ◄── migration 2 ──── repo branch/PR model
        │
  OPS-08 assignment → OPS-09/10/11 field ops → MOB-06/07/08 field modules
        │                                            ▲
  FIN charges → GP → spend auth → AR invoice    MOB engine (spike: PROVEN)
        │                                            │
  SVC outbox/events → pre-alert/DSR ─────────────────┘
        ▼
  SIT → UAT → store distribution (EXTERNAL) → go-live
```

## Critical path (task level)

- ✅ `T-0100` Secure repository and database access for SVaaN engineers (M0)
- ✅ `T-0101` Draft the written access request (M0)
- ✕ `T-0104` Escalate if no response within 48 hours (M0)
- ⛔ `T-0110` Close the signed scope baseline (M0)
- ⛔ `T-0111` Identify which Suresh holds signing authority (M0)
- ◐ `T-0114` Agree the reduced Phase 1A scope that fits the date (M0)
- ◐ `T-0120` Answer the 15 human questions (M1)
- ⛔ `T-0122` Define what an LR is in BLIS terminology (M1)
- ⛔ `T-0123` Confirm whether an LR can span multiple master shipments (M1)
- ⛔ `T-0124` Establish the authoritative billing weight (M1)
- ⛔ `T-0127` Define when revenue becomes final and how late costs are handled (M1)
- ⛔ `T-0128` Define what consumes a Finance PO (M1)
- ◐ `T-0140` Confirm Broekman device and MDM model (M0)
- ✅ `T-0200` Run the current-state forensic repository audit (M1)
- ✅ `T-0201` Inventory the repository structure (M1)
- ✅ `T-0202` Inventory the actual database schema (M1)
- ✅ `T-0203` Determine the actual isolation column and its RLS helpers (M1)
- ✅ `T-0204` Resolve the duplicate schema generation (M1)
- ✅ `T-0207` Build the RLS policy inventory (M1)
- ✅ `T-0211` Document the deployment topology (M1)
- ✅ `T-0212` Re-derive the reuse percentages from real code (M1)
- ◐ `T-0220` Rotate the committed Gemini credential (M1)
- ⛔ `T-0221` Revoke the exposed key at Google (M1)
- ✅ `T-0230` Write the seven critical ADRs (M2)
- ✅ `T-0231` ADR: isolation column and multi-tenancy (M2)
- ✅ `T-0232` ADR: shipment model strategy (M2)
- ✅ `T-0234` ADR: domain event model (M2)
- ◐ `T-0301` Design the LR desktop form (M5)
- ✅ `T-0302` Design the three mobile field flows (M6)
- ✅ `T-0400` Write the schema blueprint against real tables (M2)
- ✅ `T-0401` Specify the domestic operational tables (M2)
- ✅ `T-0402` Specify the financial tables (M2)
- ✅ `T-0404` Define tenant-leading index strategy for every new table (M2)
- ◐ `T-0410` Apply migrations to development (M3)
- ✅ `T-0411` Write RLS policies for every new table (M3)
- ✅ `T-0412` Write cross-tenant RLS tests (M3)
- ✅ `T-0413` Write buy-side denial tests (M3)
- ✅ `T-0422` Load SAC codes with charge-code mapping (M4)
- ✅ `T-0430` Implement RBAC for domestic operational roles (M4)
- ✅ `T-0432` Implement server-side persona resolution for field roles (M4)
- · `T-0501` Add billing-customer distinction from consignor (M4)
- ✅ `T-0600` Extend rate cards for domestic air (M8)
- ✅ `T-0601` Implement chargeable-weight calculation (M8)
- ✅ `T-0602` Implement rate auto-application at LR creation (M8)
- ✅ `T-0604` Guarantee historical rate reproducibility (M8)
- ✅ `T-0610` Implement vendor buy-cost capture per LR (M8)
- ✅ `T-0611` Enforce buy-side invisibility to customer roles (M8)
- · `T-0700` Implement the booking entity (M5)
- · `T-0701` Implement master shipment and MAWB (M5)
- · `T-0702` Implement MAWB finalisation as an event (M5)
- ✅ `T-0800` Implement the LR entity with all nine field sections (M5)
- ◐ `T-0801` Implement LR numbering to BLIS convention (M5)
- ◐ `T-0802` Implement the 12-state lifecycle (M5)
- ✅ `T-0803` Emit a domain event per transition (M5)
- ◐ `T-0901` Implement LR assignment to driver and vehicle (M7)
- ✅ `T-1000` Implement pickup confirmation (M7)
- ✅ `T-1001` Implement airport arrival and weight confirmation (M7)
- ✅ `T-1002` Implement delivery confirmation and POD (M7)
- ✅ `T-1100` Implement the GP engine (M8)
- ◐ `T-1102` Implement persona-based GP visibility (M8)
- ✅ `T-1103` Handle costs arriving after invoicing (M8)
- ✅ `T-1200` Implement spend authorisation (Finance PO) (M8)
- ✅ `T-1201` Implement the append-only drawdown ledger (M8)
- ✅ `T-1203` Implement exhaustion control (M8)
- ✅ `T-1300` Implement the GST determination engine (M8)
- ✅ `T-1301` Implement SAC application per charge line (M8)
- ◐ `T-1310` Implement customer invoice generation (M8)
- ◐ `T-1311` Implement all mandatory invoice content (M8)
- · `T-1314` Freeze the invoice schema (M8)
- ✅ `T-1410` Implement pre-alert auto-generation (M9)
- ✅ `T-1420` Implement DSR auto-generation (M9)
- ✅ `T-1500` Implement the transactional outbox and domain event table (M9)
- ◐ `T-1501` Implement the event processor (M9)
- ✅ `T-1502` Enforce consumer idempotency (M9)
- ◐ `T-1600` Stand up the React Native / Expo application skeleton (M6)
- ◐ `T-1601` Configure the Expo project and EAS (M6)
- ◐ `T-1602` Implement authentication against Supabase (M6)
- ✅ `T-1610` Build the driver module (M7)
- ✅ `T-1620` Build the airport module (M7)
- ✅ `T-1631` Implement the POD photo pipeline (M7)
- ✅ `T-1700` Implement the offline sync engine (M6)
- ✅ `T-1701` Run the two-day de-risking spike (M6)
- ✅ `T-1702` Report the re-baselined offline estimate (M6)
- ✅ `T-1703` Implement the local SQLite schema (M6)
- ✅ `T-1704` Implement the command queue with idempotency (M6)
- ✅ `T-1706` Implement pull sync with an atomic local transaction (M6)
- ✅ `T-1707` Implement conflict rejection with operator escalation (M6)
- ✅ `T-1710` Implement the server-side change log (M6)
- ◐ `T-1801` Implement the platform audit trail (M13)
- ◐ `T-1804` Run a security check before production (M13)
- ◐ `T-1900` Build the operations portal (M9)
- ◐ `T-1910` Build the customer portal (M9)
- ✅ `T-1911` Implement the customer-safe data projection (M9)
- ✅ `T-2001` Build the eight operational reports (M9)
- ◐ `T-2201` Build the offline vertical slice test (M6)
- ◐ `T-2202` Maintain the RLS and isolation test suite in CI (M10)
- ✅ `T-2203` Build financial correctness tests (M10)
- ◐ `T-2204` Run system integration testing (M10)
- ◐ `T-2205` Run offline and sync failure-mode testing (M10)
- · `T-2301` Write UAT scenarios for every critical business workflow (M11)
- · `T-2310` Provision the UAT environment (M11)
- · `T-2311` Prepare UAT test data (M11)
- · `T-2312` Create and brief UAT users (M11)
- · `T-2313` Book the UAT window with Broekman (M11)
- · `T-2320` Execute UAT (M12)
- · `T-2321` Resolve UAT defects (M12)
- · `T-2322` Run regression after defect resolution (M12)
- · `T-2323` Obtain formal business sign-off (M12)
- ⛔ `T-2400` Provision the production environment (M13)
- ⛔ `T-2401` Establish CI/CD for the domestic module and mobile (M13)
- ◐ `T-2402` Prove the migration and rollback path (M15)
- · `T-2403` Verify backup and restore (M13)
- · `T-2405` Execute production deployment (M15)
- · `T-2500` Achieve mobile distribution readiness (M14)
- · `T-2501` Decide the distribution path (M14)
- · `T-2502` Verify current Apple and Google distribution options (M14)
- · `T-2503` Confirm whether Broekman can enrol devices in MDM (M14)
- · `T-2510` Establish the Apple Developer Program account (M14)
- · `T-2511` Confirm the SVaaN legal entity name exactly as registered (M14)
- · `T-2513` Verify the entity name against the D-U-N-S record (M14)
- · `T-2514` Obtain or confirm the SVaaN D-U-N-S number (M14)
- · `T-2518` Identify the Apple Account that will own enrolment (M14)
- · `T-2520` Enable two-factor authentication and record recovery details (M14)
- · `T-2523` Submit the Apple Developer Program enrolment (M14)
- · `T-2524` Respond to Apple verification requests (M14)
- · `T-2526` Accept all Apple agreements in App Store Connect (M14)
- · `T-2530` Establish the Google Play Console account (M14)
- · `T-2531` Verify current Google organisation-account requirements (M14)
- · `T-2533` Submit organisation verification (M14)
- · `T-2540` Establish app identity and signing for both platforms (M14)
- · `T-2541` Register the iOS bundle identifier (M14)
- · `T-2542` Register the Android package name (M14)
- · `T-2544` Generate and secure the Android upload keystore (M14)
- · `T-2545` Store all signing credentials in the shared credential store (M14)
- · `T-2550` Prepare store compliance assets (M14)
- · `T-2551` Publish a privacy policy at a stable public URL (M14)
- · `T-2552` Inventory what personal data the app actually collects (M14)
- · `T-2553` Complete platform data-safety declarations (M14)
- · `T-2557` Prepare reviewer notes and demo credentials (M14)
- · `T-2560` Distribute internal test builds (M14)
- · `T-2561` Upload the first build to TestFlight (M14)
- · `T-2570` Execute the chosen distribution release (M14)
- · `T-2571` Submit the production build for review (M14)
- · `T-2572` Resolve review rejections (M14)
- · `T-2573` Confirm install on a real Broekman field device (M14)
- · `T-2620` Approve and load customer rate cards (M13)
- · `T-2621` Load and approve vendor buy rates (M13)
- · `T-2623` Configure GST registration details (M13)
- · `T-2710` Train Broekman operations and accounts teams (M16)
- · `T-2711` Train field staff on the mobile app (M16)
- · `T-2712` Create production users and provision access (M16)
- · `T-2800` Pass the production readiness review (M13)
- · `T-2810` Execute the go-live checklist (M16)
- · `T-2811` Verify zero critical defects (M16)
- · `T-2812` Verify all master data is loaded (M16)
- · `T-2814` Run a first live shipment end to end (M16)
- · `T-2821` Track sync failures and mobile issues daily in week one (M17)
- · `T-2822` Reconcile the first invoice cycle (M17)
- · `T-2830` Complete handover (M18)
- · `T-2831` Transfer credential and account ownership (M18)
- · `T-2833` Verify disaster recovery and rollback documentation (M18)

**The first node of the critical path is a human gate, not code:** the Broekman domain workshop (T-0120) and the D-GIT hosting decision jointly unlock migration 2, the LR, and every field module behind it.

## Module dependencies (from contracts)

| Module | Depends on |
|---|---|
| `PLT-02` Tenant & Account Isolation | PLT-01 |
| `PLT-03` Users & Memberships | PLT-02 |
| `PLT-04` Roles & Permissions (RBAC) | PLT-03 |
| `PLT-05` Reference Data | PLT-02 |
| `PLT-06` Audit Trail | SVC-01 |
| `PLT-07` Tenant Configuration | PLT-02 |
| `COM-01` Customers | PLT-02 |
| `COM-02` Vendors & Partner Network | PLT-02 |
| `COM-03` Rate Cards — Sell | COM-01, PLT-05 |
| `COM-04` Vendor Buy Rates | COM-02 |
| `COM-05` Charge Codes & Templates | PLT-05 |
| `OPS-01` Booking | COM-01 |
| `OPS-02` Master Shipment & MAWB | PLT-05, OPS-01 |
| `OPS-03` LR — Lorry Receipt | OPS-02, COM-01 |
| `OPS-04` Cargo & Packages | OPS-03, PLT-05 |
| `OPS-05` Customer References & E-Way Bills | OPS-03 |
| `OPS-06` Transport Legs | OPS-03 |
| `OPS-07` Vehicle & Driver | PLT-04 |
| `OPS-08` Assignment | OPS-07, OPS-03, SVC-02 |
| `OPS-09` Pickup | OPS-08, MOB-06 |
| `OPS-10` Airport Operations | OPS-09, OPS-02, MOB-07 |
| `OPS-11` Delivery & POD | OPS-10, MOB-08, MOB-09 |
| `OPS-12` Milestones & Status | OPS-03, SVC-01 |
| `FIN-01` Sell Charges | COM-03, OPS-03 |
| `FIN-02` Buy Costs | COM-04, OPS-03 |
| `FIN-03` Gross Profit Engine | FIN-01, FIN-02 |
| `FIN-04` Spend Authorisation (Finance PO) | COM-01 |
| `FIN-05` PO Drawdown Ledger | FIN-04, FIN-07 |
| `FIN-06` GST & SAC Engine | COM-05, PLT-05 |
| `FIN-07` Customer Invoice (AR) | FIN-01, FIN-06, FIN-04 |
| `FIN-08` Consolidated Invoice | FIN-07 |
| `FIN-09` IRN / e-Invoicing | FIN-07 |
| `FIN-10` Provision & AR Tracking | FIN-07 |
| `SVC-01` Domain Event Spine | PLT-02 |
| `SVC-02` Notification Engine | SVC-01, COM-01 |
| `SVC-03` Document Store | PLT-02 |
| `SVC-04` Pre-Alert Generator | SVC-01, SVC-02, OPS-02 |
| `SVC-05` DSR Generator | SVC-01, OPS-03 |
| `MOB-01` Mobile Shell & Auth | PLT-01, PLT-04 |
| `MOB-02` Local Persistence | MOB-01 |
| `MOB-03` Sync Engine | MOB-02, SVC-01 |
| `MOB-04` Command Queue & Idempotency | MOB-02 |
| `MOB-05` Conflict Resolution | MOB-04 |
| `MOB-06` Driver Module | MOB-03, OPS-09 |
| `MOB-07` Airport Module | MOB-03, OPS-10 |
| `MOB-08` Delivery Module | MOB-03, OPS-11 |
| `MOB-09` Photo Pipeline | MOB-02, SVC-03 |
| `MOB-10` Device Management | MOB-01, PLT-04 |
| `WEB-01` Operations Portal | OPS-03, FIN-07 |
| `WEB-02` Customer Portal | WEB-03 |
| `WEB-03` Customer-Safe Projection | PLT-02, FIN-03 |
| `WEB-04` Admin | PLT-05, PLT-07 |
| `RPT-01` Reporting Foundation | SVC-01 |
| `RPT-02` Operational Reports (8) | RPT-01, OPS-03 |
| `RPT-03` Management & Financial Reports (5) | RPT-01, FIN-03 |
| `SEC-01` RLS & Tenant Isolation | PLT-02 |