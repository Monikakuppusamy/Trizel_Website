# ADR-003 · Shipment model strategy

**Status** Proposed · awaiting Solution Architect sign-off (closes `DEC-03`, NERV `T-0232`)
**Date** 22 August 2026 · **Supersedes** nothing

## Context

Trizel already has a working ocean shipment domain: `shipments`, `master_bills`, `shipment_containers`,
`shipment_eta_history`, `shipment_audit_log`, plus a tracking UI and risk engine. It is shaped around
containers, ports and bills of lading.

Broekman's domestic air business is shaped around a **Lorry Receipt** with a 12-state lifecycle,
transport legs, master shipments and MAWBs. The two share vocabulary ("shipment") and almost no
structure.

Three options were considered:

1. **Generalise the existing ocean tables** into a canonical `Movement` abstraction serving both.
2. **Build a parallel domestic aggregate**, leaving ocean untouched.
3. **Overload the ocean tables** with nullable domestic columns.

## Decision

**Build a parallel domestic aggregate in Phase 1A. Do not modify the ocean tables. Defer the
canonical `Movement` abstraction to Phase 1B.**

## Rationale

- The ocean domain is **live and in use**. Refactoring it is unbounded risk for a client who is not
  paying for ocean work, and any regression lands on Malvin's existing users, not on Broekman.
- **The grain of the domestic record is still unknown.** `Q-04` (what an LR is) and `Q-05` (whether an
  LR can span master shipments) are open. Generalising two models when one of them is undefined
  produces an abstraction that will be wrong in a way that is expensive to unwind.
- Option 3 is the worst of both: it couples the domains without unifying them, and every nullable
  column becomes a permanent question at read time.
- The cost of option 2 is duplication we can see and name. The cost of option 1 is duplication we
  cannot see yet.

## Consequences

**Accepted:** two shipment-shaped domains coexist. Reporting that spans both needs an explicit union,
and there will be a genuine temptation to unify prematurely.

**Mitigation:** the domestic aggregate is designed so a later `Movement` abstraction can wrap both
without a data migration · shared reference data (`locations`, `carriers`, `charge_codes`,
`transport_modes`, the rate engine) is **reused, not duplicated**, so the duplication is confined to
the movement records themselves.

**Revisit when:** `Q-04` and `Q-05` are answered and the domestic model has run in production for one
quarter. At that point a `Movement` abstraction can be designed against two known shapes rather than
one known and one imagined.

## Evidence

- Ocean domain confirmed present and app-referenced · `04` §3 A.
- Domestic domain confirmed absent · zero tables for `lorry_receipt`, `house_record`,
  `master_shipment`, `mawb`, `consignment` · `04` §3 D.
- Reference data confirmed shared and reusable · `T-0212-reuse-measured.md`.
