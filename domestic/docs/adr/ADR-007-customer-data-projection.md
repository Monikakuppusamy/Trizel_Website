# ADR-007 · Customer data projection

**Status** Proposed · awaiting Security sign-off (closes `DEC-07`, NERV `T-0233`)
**Date** 22 August 2026

## Context

`REQ-SEC-04`: **a customer must never reach buy-side cost or gross profit by any path.** Broekman's
customers will have portal access to their own consignments. The same records carry vendor costs and
GP, which are commercially sensitive.

Two approaches:

1. **Filtered view** · one table, RLS and column grants hiding cost/GP from customer roles.
2. **Separate read model** · a customer-facing projection that never contains cost or GP columns.

## Decision

**Build a separate read model. The customer projection must not contain cost or GP columns at all,
so that no query path exists rather than every query path being defended.**

## Rationale

- A filtered view is defended by **correctness of every policy, forever**. Column-level grants are
  easy to regress and hard to test exhaustively. The audit already found 195 policies in the platform
  that diverge from the canonical pattern, which shows how quickly policy discipline drifts at scale.
- With a separate projection, the failure mode changes from "a policy was wrong" to "a column does not
  exist". The second is not defensible-by-vigilance, it is **impossible by construction**.
- PostgREST embeds relations automatically. On a shared table, one missed relationship grant can
  expose a joined cost row without anyone writing a query for it. A projection with no cost column
  has nothing to embed.
- The platform already exposes 122 service-role call sites that bypass RLS entirely. Any design whose
  safety depends only on RLS is one `getSupabaseServerAdminClient` away from leaking.

## Consequences

**Accepted:** a projection must be maintained and kept in sync, and there is write-then-project
latency.

**Mitigation:** the projection is fed by the same `domain_events` outbox as ADR-008, so it is not a
second write path · staleness is bounded and observable through outbox lag, which is already an
instrumented metric in the NERV plan.

**Required tests (CI-blocking):** for every customer-visible entity, assert that a customer-role
session cannot reach cost or GP through (a) direct select, (b) PostgREST embedding, (c) any view, and
(d) any RPC. `REQ-SEC-02` says isolation is tested, not assumed.

## Evidence

- 122 service-role bypass sites · `T-0208`, measured 22 Aug.
- 195 policies diverging from the canonical pattern · `scripts/rls-coverage-audit.sql`, run 22 Aug.
- Audit script proven able to detect a real break · deliberate-break test 0 → 1 → 0.
