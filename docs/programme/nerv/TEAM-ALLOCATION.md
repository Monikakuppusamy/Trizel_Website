# TEAM ALLOCATION PLAN

**Generated. Roles only · no people named until the team is confirmed.**

Effort is drawn from the NERV tasks each module owns, so it moves when the tree moves.

## By role

| Role | Modules | NERV items | Effort (h) | Earliest day | Latest due |
|---|---:|---:|---:|---:|---:|
| Mobile Lead | 14 | 31 | 954 | 5 | 130 |
| Backend Lead | 31 | 55 | 754 | 24 | 115 |
| Frontend Lead | 6 | 5 | 256 | 40 | 120 |
| DevOps | 3 | 10 | 129 | 5 | 134 |
| Solution Architect | 3 | 6 | 82 | 32 | 72 |
| Security | 2 | 5 | 76 | 6 | 88 |
| Database Engineer | 2 | 7 | 50 | 5 | 32 |

## By module

| Module | Role | Effort (h) | Start | End | Depends on |
|---|---|---:|---:|---:|---|
| `PLT-01` Authentication | Backend Lead | 12 | 24 | 36 | — |
| `PLT-02` Tenant & Account Isolation | Database Engineer | 20 | 5 | 24 | PLT-01 |
| `PLT-03` Users & Memberships | Backend Lead | — | — | — | PLT-02 |
| `PLT-04` Roles & Permissions (RBAC) | Backend Lead | 34 | 25 | 38 | PLT-03 |
| `PLT-05` Reference Data | Database Engineer | 30 | 22 | 32 | PLT-02 |
| `PLT-06` Audit Trail | Backend Lead | 20 | 70 | 100 | SVC-01 |
| `PLT-07` Tenant Configuration | Backend Lead | — | — | — | PLT-02 |
| `COM-01` Customers | Backend Lead | 26 | 26 | 40 | PLT-02 |
| `COM-02` Vendors & Partner Network | Backend Lead | 24 | 28 | 100 | PLT-02 |
| `COM-03` Rate Cards — Sell | Backend Lead | 52 | 32 | 55 | COM-01, PLT-05 |
| `COM-04` Vendor Buy Rates | Backend Lead | 30 | 40 | 58 | COM-02 |
| `COM-05` Charge Codes & Templates | Backend Lead | 4 | 24 | 32 | PLT-05 |
| `OPS-01` Booking | Backend Lead | 20 | 26 | 45 | COM-01 |
| `OPS-02` Master Shipment & MAWB | Backend Lead | 42 | 28 | 48 | PLT-05, OPS-01 |
| `OPS-03` LR — Lorry Receipt | Backend Lead | 76 | 28 | 50 | OPS-02, COM-01 |
| `OPS-04` Cargo & Packages | Backend Lead | 18 | 32 | 50 | OPS-03, PLT-05 |
| `OPS-05` Customer References & E-Way Bills | Backend Lead | 20 | 38 | 70 | OPS-03 |
| `OPS-06` Transport Legs | Solution Architect | 10 | 36 | 50 | OPS-03 |
| `OPS-07` Vehicle & Driver | Backend Lead | 14 | 40 | 58 | PLT-04 |
| `OPS-08` Assignment | Backend Lead | 12 | 44 | 60 | OPS-07, OPS-03, SVC-02 |
| `OPS-09` Pickup | Mobile Lead | 70 | 48 | 72 | OPS-08, MOB-06 |
| `OPS-10` Airport Operations | Mobile Lead | 52 | 52 | 76 | OPS-09, OPS-02, MOB-07 |
| `OPS-11` Delivery & POD | Mobile Lead | 76 | 56 | 80 | OPS-10, MOB-08, MOB-09 |
| `OPS-12` Milestones & Status | Solution Architect | 22 | 32 | 48 | OPS-03, SVC-01 |
| `FIN-01` Sell Charges | Backend Lead | 22 | 38 | 55 | COM-03, OPS-03 |
| `FIN-02` Buy Costs | Backend Lead | 24 | 40 | 58 | COM-04, OPS-03 |
| `FIN-03` Gross Profit Engine | Backend Lead | 52 | 58 | 82 | FIN-01, FIN-02 |
| `FIN-04` Spend Authorisation (Finance PO) | Backend Lead | 20 | 60 | 80 | COM-01 |
| `FIN-05` PO Drawdown Ledger | Backend Lead | 26 | 64 | 85 | FIN-04, FIN-07 |
| `FIN-06` GST & SAC Engine | Backend Lead | 22 | 62 | 80 | COM-05, PLT-05 |
| `FIN-07` Customer Invoice (AR) | Backend Lead | 46 | 66 | 88 | FIN-01, FIN-06, FIN-04 |
| `FIN-08` Consolidated Invoice | Backend Lead | 10 | 72 | 90 | FIN-07 |
| `FIN-09` IRN / e-Invoicing | Backend Lead | 24 | 72 | 115 | FIN-07 |
| `FIN-10` Provision & AR Tracking | Backend Lead | 16 | 78 | 95 | FIN-07 |
| `SVC-01` Domain Event Spine | Solution Architect | 50 | 52 | 72 | PLT-02 |
| `SVC-02` Notification Engine | Backend Lead | 44 | 62 | 90 | SVC-01, COM-01 |
| `SVC-03` Document Store | Backend Lead | 12 | 60 | 85 | PLT-02 |
| `SVC-04` Pre-Alert Generator | Backend Lead | 16 | 72 | 92 | SVC-01, SVC-02, OPS-02 |
| `SVC-05` DSR Generator | Backend Lead | 16 | 74 | 94 | SVC-01, OPS-03 |
| `MOB-01` Mobile Shell & Auth | Mobile Lead | 70 | 20 | 40 | PLT-01, PLT-04 |
| `MOB-02` Local Persistence | Mobile Lead | 24 | 26 | 42 | MOB-01 |
| `MOB-03` Sync Engine | Mobile Lead | 260 | 24 | 56 | MOB-02, SVC-01 |
| `MOB-04` Command Queue & Idempotency | Mobile Lead | 44 | 30 | 48 | MOB-02 |
| `MOB-05` Conflict Resolution | Mobile Lead | 24 | 40 | 54 | MOB-04 |
| `MOB-06` Driver Module | Mobile Lead | 68 | 48 | 72 | MOB-03, OPS-09 |
| `MOB-07` Airport Module | Mobile Lead | 40 | 54 | 76 | MOB-03, OPS-10 |
| `MOB-08` Delivery Module | Mobile Lead | 40 | 58 | 80 | MOB-03, OPS-11 |
| `MOB-09` Photo Pipeline | Mobile Lead | 14 | 60 | 80 | MOB-02, SVC-03 |
| `MOB-10` Device Management | Mobile Lead | 8 | 118 | 130 | MOB-01, PLT-04 |
| `WEB-01` Operations Portal | Frontend Lead | 80 | 40 | 90 | OPS-03, FIN-07 |
| `WEB-02` Customer Portal | Frontend Lead | 64 | 70 | 100 | WEB-03 |
| `WEB-03` Customer-Safe Projection | Security | 32 | 64 | 88 | PLT-02, FIN-03 |
| `WEB-04` Admin | Frontend Lead | — | — | — | PLT-05, PLT-07 |
| `RPT-01` Reporting Foundation | Frontend Lead | 32 | 76 | 100 | SVC-01 |
| `RPT-02` Operational Reports (8) | Frontend Lead | 40 | 84 | 108 | RPT-01, OPS-03 |
| `RPT-03` Management & Financial Reports (5) | Frontend Lead | 40 | 90 | 120 | RPT-01, FIN-03 |
| `SEC-01` RLS & Tenant Isolation | Security | 44 | 6 | 60 | PLT-02 |
| `SEC-02` Secrets Management | DevOps | 11 | 5 | 130 | — |
| `INT-01` External Services | DevOps | 30 | 40 | 120 | — |
| `DEV-01` Environments & CI/CD | DevOps | 88 | 30 | 134 | — |
| `DEV-02` Store Distribution | Mobile Lead | 164 | 5 | 120 | — |

---

## Reading this

- **Effort is partial.** Only NERV tasks explicitly mapped to a module are counted; the tree carries
  3,817h in total against 2,301h mapped here.
  The gap is cross-cutting work (Phase 0, UAT, go-live, hypercare) that belongs to no single module.
- **Day numbers are relative** and start only when `BLK-01` clears.
- **No person is named.** Map people on once the team is confirmed; the structure does not change.