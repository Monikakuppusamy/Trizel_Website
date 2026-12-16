# ADR-008 · Domain event model

**Status** Proposed · awaiting Solution Architect sign-off (closes `DEC-08`, NERV `T-0234`)
**Date** 22 August 2026

## Context

Pre-alerts, DSRs, notifications, the customer projection (ADR-007) and reporting all need to react to
things that happen to an LR. The platform has no event infrastructure today: no outbox, no broker, no
`domain_events` table.

## Decision

**One append-only `domain_events` table plus a transactional outbox. No message broker in Phase 1A.**

Events are written **in the same transaction** as the state change that produced them. A separate
processor drains the outbox and fans out to consumers.

## Rationale

- **Correctness first.** Writing the event in the same transaction as the state change makes it
  impossible to have one without the other. A broker introduced now would add a second failure mode
  before the domain is even defined.
- **Status is not history.** The LR has a 12-state lifecycle and operations need to know *when* each
  transition happened and *who* made it. A mutable status column destroys that. The state machine
  built for `AT-OPS-017` already requires a timestamp, actor and note on **every** transition.
- **Corrections append, they do not rewrite.** A weight correction emits `WEIGHT_CORRECTED`; it does
  not overwrite the original. This matters directly for billing disputes.
- Postgres comfortably handles this volume. A broker is an operational burden (deployment, monitoring,
  delivery semantics, replay) with no Phase-1A benefit.
- The mobile client's server-authoritative conflict model already assumes a server-side ordered record
  of what happened · the spike proved the client half against exactly this shape.

## Consequences

**Accepted:** consumers must be **idempotent**, because outbox delivery is at-least-once. Ordering is
per-aggregate, not global.

**Mitigation:** `processed_operations` (blueprint migration 5) gives consumers a dedupe key · the
mobile client already proved client-generated `operation_id` idempotency end to end, 4 sends → 1
effect, 0 duplicates · outbox lag and failed-event count are instrumented from day one (NERV `T-1503`).

**Revisit when:** outbox lag stops meeting its target under real load, or a consumer outside Postgres
needs the stream. Migrating an outbox to a broker later is a well-understood path; un-picking a broker
introduced too early is not.

## Evidence

- No event infrastructure in the platform today · `04` §3 D.
- Blueprint migration 3 defines `domain_events` + outbox · `05` §6.2.
- Client-side idempotency and server-authoritative rejection proven on device · spike `RUN.md`.
