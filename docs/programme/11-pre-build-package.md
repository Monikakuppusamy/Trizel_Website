# 11 — Pre-Build Package

**Version:** 1.0 · 19 August 2026
**Status:** ASSEMBLED — one blocker outstanding
**Purpose:** the single entry point to everything required to make Trizel × Broekman build-ready.

---

## 1. Where the 25 requested documents actually live

Most already exist under different names. Duplicating them into a second set is exactly what the 18 August consolidation removed, so this maps rather than reproduces.

| # | Requested | Where it is | State |
|---|---|---|---|
| 01 | Master Knowledge Base | **This document** + `00`–`10` | ✅ |
| 02 | Decision Register | `08-decision-register.md` · §4 below closes most of it | ✅ |
| 03 | Requirement Register | **`nerv/REQUIREMENT-REGISTER.md`** — 78 requirements, full traceability | 🆕 |
| 04 | Product Blueprint | `01-requirement-baseline.md` + Brand Book v1.0 | ✅ |
| 05 | System Architecture | `06-platform-architecture.md` | ✅ |
| 06 | Database Architecture | `05-domain-and-data-architecture.md` · **§6 schema blueprint blocked** | ⛔ |
| 07 | API Architecture | `06` §2 | ✅ |
| 08 | Mobile Architecture | `07` (decisions) + `10` (build-ready spec) | ✅ |
| 09 | Security Architecture | `06` §4 + `SEC-01`/`SEC-02` contracts | ✅ |
| 10 | Financial Architecture | `01` §9–15 + `FIN-01`…`FIN-10` contracts | ✅ |
| 11 | Integration Architecture | `06` §5 + `INT-01` | ✅ |
| 12 | Testing Architecture | NERV `G22` + test path on all 78 requirements | ✅ |
| 13 | UAT Plan | NERV `G23` + UAT scenario on all 78 requirements | ✅ |
| 14 | Deployment Architecture | `06` §7 + NERV `G24` + `DEV-01` | ✅ |
| 15 | **Module Catalog** | **`nerv/MODULE-CATALOG.md`** — 61 modules with full contracts | 🆕 |
| 16 | NERV Master Plan | `nerv/EXECUTION-VIEW.md` | ✅ |
| 17 | Atomic Task Register | `nerv/master-tracker.csv` — 276 items | ⚠ see §5 |
| 18 | Dependency Graph | `nerv/nerv-tree.json` `deps` + module `deps` | ✅ |
| 19 | Critical Path | `nerv/CONTROL-VIEW.md` — computed, 11 items | ✅ |
| 20 | Risk Register | `nerv/CONTROL-VIEW.md` — 20 risks | ✅ |
| 21 | Assumption Register | `nerv/CONTROL-VIEW.md` — 12 assumptions | ✅ |
| 22 | Build Readiness Gate | §6 below | 🆕 |
| 23 | Go-Live Readiness Gate | `09` §7 + `02` §8 | ✅ |
| 24 | Handover Plan | NERV `G28` | ✅ |
| 25 | Executive Control Board | `nerv/CONTROL-VIEW.md` | ✅ |
| 26 | **Team Allocation Plan** | **`nerv/TEAM-ALLOCATION.md`** | 🆕 |

---

## 2. Part 2 — Repository Reality: still blocked

You asked me to inspect the codebase and mark every capability `VERIFIED / PARTIAL / STUB / MISSING / UNKNOWN`. I have done that in the module catalog, and the honest result is:

| State | Modules | What it means |
|---|---:|---|
| `VERIFIED` | **0** | Nothing has been confirmed by inspection |
| `PARTIAL` | 16 | Reported to exist and be insufficient · unconfirmed |
| `STUB` | 1 | Secrets management, evidenced by the committed credential |
| `MISSING` | 36 | Genuinely new, and confident: no document claims these exist |
| `UNKNOWN` | 8 | Cannot be established at all without the repository |

**Zero modules are `VERIFIED`.** That is not conservatism — it is that no engineer on this program has read a line of the code. `MISSING` is reliable (nothing claims an LR domain exists). `PARTIAL` and `UNKNOWN` are the ones that will move when access lands, and they are concentrated exactly where the money is: tenancy, rate cards, invoicing, RLS.

This does not stop the pre-build package. It stops **one** deliverable — the schema blueprint in `05` §6 — and it caps confidence on the reuse percentages the estimate rests on.

---

## 3. Master knowledge base

| Category | Where | Count |
|---|---|---|
| **Verified facts** | `03` §2–§8, evidence-graded | Stack, tenancy model, module inventory, known defects, one production incident |
| **Decisions made** | `08` §5 decision log | 4 closed: backend TypeScript, React Native/Expo, SQLite, server-authoritative conflict |
| **Architectural intent** | `05`, `06`, `07` | Domain model, event spine, API boundary, offline design |
| **Business requirements** | `nerv/REQUIREMENT-REGISTER.md` | 78 with IDs, sources and traceability |
| **Technical requirements** | `nerv/MODULE-CATALOG.md` | 61 module contracts |
| **Assumptions** | `nerv/CONTROL-VIEW.md` | 12, each with impact-if-wrong |
| **Unknowns** | `03` §9 | The repository audit checklist |
| **Gaps** | §5 below | 11 requirement gaps, 4 blocking a named requirement |
| **Open decisions** | §4 below | 14, of which only **3** need someone outside engineering |

---

## 4. Decision closure — the answer to "stop asking me one at a time"

18 decisions exist. Here is who actually has to touch each.

### 4.1 Closed (4)

`DEC-02` backend TypeScript · `DEC-04` React Native on Expo · `DEC-05` plain SQLite · `DEC-06` server-authoritative conflict. All recorded 18 August with rationale.

### 4.2 Architecture closes these — **you do not need to** (11)

Each already has a written recommendation and a stated consequence. The Solution Architect signs them; they come to you only if you want to overrule.

| ID | Decision | Recommendation |
|---|---|---|
| `DEC-01` | Isolation column | Reuse the existing account column and its proven RLS helpers · **confirm the name from the schema dump, then close** |
| `DEC-03` | Shipment model | Parallel domestic aggregate. Do not touch ocean tables. Generalise in 1B |
| `DEC-07` | Customer projection | Separate read model or column-level deny. Never a filtered view |
| `DEC-08` | Event model | Transactional outbox + one append-only `domain_events`. No broker in 1A |
| `DEC-09` | GP engine | Derived, never stored. Recomputable historically |
| `DEC-10` | GST / invoice | New AR domain, not an InAudit extension. Schema frozen before first live invoice |
| `DEC-11` | Finance PO | New `spend_authorisation` domain. Append-only ledger, never a balance column |
| `DEC-12` | Document storage | Extend the existing store. Documents inherit their record's access control |
| `DEC-13` | Notifications | Per-customer event/channel/recipient config, event-driven |
| `DEC-15` | Multi-modal | Transport Leg now. Mode never hardcoded into business logic |
| `DEC-16` | AI boundaries | No new AI in Phase 1A. Rules decide, AI interprets |

### 4.3 Genuinely needs someone outside engineering (3)

| ID | Decision | Who | Note |
|---|---|---|---|
| `DEC-14` | Device management model | **Broekman IT** | Company-issued and MDM-enrollable, or BYOD |
| `DEC-17` | Store distribution path | **Broekman IT → SVaaN** | Falls out of `DEC-14`. Private distribution removes the public review queue |
| `DEC-18` | GSP / IRN provider | **Broekman Finance** | Procurement, not architecture |

**`DEC-14` and `DEC-17` are the same question.** One email to Broekman IT closes both.

### 4.4 Founder-only, and not architecture at all (6)

These are the ones that genuinely need you. None is a technical choice.

| Item | Decision |
|---|---|
| `Q-01` | Repository and database access — **in flight** |
| `T-0114` | Agree the reduced Phase 1A scope, or move the October date |
| `T-0115` | IP and reusable-platform boundary |
| `Q-15` | Which Suresh holds signing authority |
| `Q-14` | Whether the public SOC 2 Type II claim can be evidenced |
| `T-0141` | The group CargoWise stakeholder's position |

> **Net effect: of 18 architecture decisions, 15 never need to reach you.** What remains on your desk is six commercial and relationship calls, and one of those is already in flight.

---

## 5. Honest state of the Atomic Task register

The NERV tree carries 276 items: 99 TASK · 109 SUBTASK · 53 MICROTASK · 9 NANOTASK · **6 ATOMIC**.

Six atomic tasks is not enough to hand a team, and I would rather say so than pad the number. The decomposition is deliberately deepest where the risk is — store distribution, external dependencies, go-live gates — and shallowest inside engineering work whose shape depends on the schema.

**Atomic decomposition of the engineering modules should happen per module, at its Module Start Gate, by the engineer who owns it** — not now, and not by me. Two reasons: the shape of `OPS-03` atomic tasks depends on the actual schema, and atomic tasks authored by someone who will not execute them tend to be wrong in expensive ways.

What exists now is sufficient to allocate a team, sequence the work and start Phase 0. It is not yet a complete atomic register, and §6 records that as an open gate item rather than pretending otherwise.

**Requirement gaps carried:** 4 requirements cannot be built as specified — `REQ-OPS-06` (BLIS numbering format), `REQ-FIN-07` (PO exhaustion behaviour for operations), `REQ-FIN-13` (GSP provider), `REQ-SVC-03` (WhatsApp degrade path).

---

## 6. BUILD START GATE

The project cannot enter build until every line is satisfied.

### 6.1 Knowledge and decisions

- [x] Requirements captured with IDs and traceability — 78 requirements
- [x] Module boundaries defined — 61 module contracts
- [x] NERV execution tree generated — 276 items
- [x] Dependencies mapped — task and module level
- [x] Critical path computed — 11 items, 672h
- [x] Risk register — 20 risks with triggers
- [x] Assumption register — 12 with impact-if-wrong
- [x] Owners assigned by role
- [ ] **Critical decisions closed** — 4 of 18. 11 await the architect's signature, 3 await Broekman
- [ ] **Requirement gaps closed** — 4 open

### 6.2 Architecture

- [x] System architecture approved in draft
- [x] API architecture defined
- [x] Mobile architecture approved — `DEC-04`, `DEC-05`, `DEC-06` closed
- [x] Offline architecture specified to build-ready depth
- [x] Security architecture defined
- [x] Financial architecture defined
- [ ] **Database model approved** — blocked on `BLK-01`
- [ ] **Event architecture signed** — `DEC-08` awaiting architect

### 6.3 Repository and environment

- [ ] **Repository baseline confirmed** — `BLK-01`, in flight
- [ ] **Schema dump obtained** — the minimum viable unblock
- [ ] Duplicate schema generation resolved
- [ ] Committed credential rotated
- [ ] Development environment ready
- [ ] CI/CD pipeline ready
- [ ] Staging environment confirmed to exist

### 6.4 Strategy

- [x] Testing strategy defined — test path on every requirement
- [x] UAT strategy defined — UAT scenario on every requirement
- [ ] Scope baseline signed — `BLK-08`
- [ ] Team confirmed and mapped onto `TEAM-ALLOCATION.md`

**Gate status: NOT PASSED.** 13 of 22 items complete. Every incomplete item is either downstream of `BLK-01`, or a signature.

---

## 7. Module Start Gate

Applied per module. A module may not start until:

- [ ] Module contract complete in `MODULE-CATALOG.md`
- [ ] Its requirements have no open gap
- [ ] Dependencies identified and their modules at least started
- [ ] API contract defined for its surface
- [ ] Data model defined for its entities
- [ ] UX defined where it has a UI
- [ ] Acceptance criteria agreed with the business owner
- [ ] Technical owner assigned by name
- [ ] **Atomic tasks generated by the owning engineer**
- [ ] Test approach agreed with QA

## 8. Module Completion Gate

- [ ] All atomic tasks complete
- [ ] Code reviewed
- [ ] Unit, integration and (where applicable) E2E tests pass
- [ ] **RLS tests pass** — cross-tenant and buy-side denial
- [ ] Security reviewed
- [ ] Documentation updated
- [ ] Acceptance criteria demonstrated to the business owner
- [ ] QA accepted · no P0/P1 defects
- [ ] Ready for system integration

---

## 9. What happens next

1. **Schema dump arrives** → close `DEC-01`, resolve the duplicate generation, write `05` §6, re-run `04`
2. **Architect signs the 11 decisions** in §4.2 → they leave your queue permanently
3. **One email to Broekman IT** → closes `DEC-14` and `DEC-17`
4. **Confirm the team** → map people onto `TEAM-ALLOCATION.md`; the structure does not change
5. **Per module: Module Start Gate → atomic decomposition by its owner → build**

Mobile can start ahead of all of this. `10-mobile-build-spec.md` §9 has ten days of work that needs nothing from Trizel.

---

## 10. Regenerating

The module catalog, requirement register and team allocation are **generated**, not written:

```bash
cd nerv && python3 build.py .
```

Edit `data_modules.py`, `data_requirements.py`, `data_core.py` or `data_tasks_*.py`. The build refuses to pass if a module has no acceptance criteria, a requirement has no module, or any dependency does not resolve.
