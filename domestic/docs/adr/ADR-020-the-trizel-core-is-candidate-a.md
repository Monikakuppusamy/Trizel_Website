# ADR-020: the Trizel Core is built as candidate A

**Status:** ACCEPTED · **Decided:** 8 Nov 2026 by Sai Ramamurthy · **Published:** 19 Nov 2026
**Classification: TEAM-SAFE.**
**Register:** TRZ-377 (the spike that decided it) and the Core rows added by CR-92.
**Amends:** ADR-018, for the Core only, as ADR-018 Amendment 1 foresaw ("the Core's own architecture record supersedes decisions D3 and D4 for the Core"). It replaces D3 ("the backend is the existing domain package promoted") and D4, and narrows D2 (see "Repositories"). ADR-018's other decisions stand: one backend API, no NestJS, row-level security on every request.

## Decision

The Trizel Core is a **new backend with its own empty database, built beside the existing platform.** Existing tenants and modules move across **one module and one organisation at a time.** This decision does not change the existing platform or its database.

## Why

Two candidates were built on the same slice and tested by the same frozen suite and red team (TRZ-377):

| | A: new beside the old | B: evolve the old database in place |
|---|---|---|
| Frozen suite | 229 pass, 0 fail | 231 pass, 0 fail |
| Open findings after three rounds | 17 (none S1) | 18 (none S1) |
| Effort to adopt | 28 to 44 days | 45 to 73 days as built |
| Changes the live database before switch-over | No | Yes, on 133 tables the current app uses |

The findings were level, so cost decided. A is cheaper and safer to adopt, and it leaves both customer dates untouched.

## What this means for the team

1. **Nothing changes in Release 1.** Release 1 (3 Dec 2026) ships on the current platform, built and reviewed as today.
2. **No existing tenant is switched over before 8 Apr 2027.** Building and testing the Core beside the platform can go on now.
3. **Two platforms are a transition, not a split.** The transition end date is **set by Sai and recorded in the register** (it is not set yet). From the day a module exists on the Core, no new tenant is put on the old platform for that module.
4. **The Core's open findings are fixed before any module goes live.** They are tracked privately and by register row.
5. **Moving data is planned work.** Each module needs loaders with count and hash reconciliation, a parallel run and a rollback window.
6. **The module that moves first** is chosen after the owners size the pieces.
7. **TRZ-334** (the backend API service over the domain package) is lined up with this decision by its own register row, so the work already done carries over.

## Repositories

The target shape is two repositories plus mobile:

* **trizel-ai** holds the web applications (LSP Web, Shipper Web, Admin Web and the public website). During the transition it also keeps the backend and database of every module that has not moved yet; that part shrinks module by module.
* **trizel-core** is the backend and database of the Core. After the transition it is the only backend.
* **trizel-mobile** stays its own repository (ADR-018 Amendment 1).

This narrows ADR-018 D2 ("one repository for the web and backend") for the Core.

## Where the Core lives

Private repository `svaanglobaltech/trizel-core`. Milestones reached:
- **M0:** production shape.
- **M1.0:** production workers, and operator-only set-up of organisations and members.

Test results:
- frozen suite: 229 pass, 0 fail;
- 22 Core test scripts pass;
- the production end-to-end test passes: 48 checks.

Access for the team follows the register rows.

## Limits of the evidence

- The evidence covers one synthetic slice, with one design per candidate.
- The old-database copy was a scratch build, not checked against a hosted database.
- Neither candidate has run real traffic.
