# Phase 43: Schema Foundation - Discussion Log

> **Audit trail only.** Do not use as input to planning, research, or execution agents.
> Decisions are captured in CONTEXT.md — this log preserves the alternatives considered.

**Date:** 2026-05-01
**Phase:** 43-Schema Foundation
**Areas discussed:** Migration packaging & schema placement, Defensive deploy guards, PgTAP test coverage

---

## Gray Area Selection

| Option | Description | Selected |
|--------|-------------|----------|
| Migration packaging & schema placement | Hand-written migration vs schema-first diff; new schema 79 vs edit 63 in place | ✓ |
| Defensive deploy guards | Idempotent DDL vs pre-flight RAISE NOTICE vs RAISE EXCEPTION | ✓ |
| PgTAP test coverage | Full suite vs minimal smoke vs none | ✓ |
| Phase 46 indexing prep | Partial index now vs defer vs skip | |

**User's choice:** First three areas; indexing deferred.

---

## Migration Packaging & Schema Placement

### Where the schema lives + how packaged

| Option | Description | Selected |
|--------|-------------|----------|
| Hand-written migration + new schema 79 | Mirrors Phase 42; per-feature schema file; one db push per env | ✓ |
| Hand-written migration + edit schema 63 in place | Keeps shipments definition together but mixes v1.0 + v1.12 | |
| Schema-first + supabase db diff | Makerkit standard, but generated SQL needs hand-editing for idempotency | |

**User's choice:** Hand-written migration + new schema 79.

### Trigger NULL guard application

| Option | Description | Selected |
|--------|-------------|----------|
| Edit schema 78 + CREATE OR REPLACE in same migration | Schema and DB stay in lockstep | ✓ |
| Migration only (don't touch schema 78) | Faster but schema drifts | |
| Separate migration after column work | Cleaner blast radius but adds deploy ceremony | |

**User's choice:** Edit schema 78 + CREATE OR REPLACE in same migration.

### `raw_po_reference` definition

| Option | Description | Selected |
|--------|-------------|----------|
| TEXT NULL, no constraint, no index | Verbatim storage; matches success criterion #2 | ✓ |
| VARCHAR(50) NULL | Matches existing po_number cap, but rejects pathological raw input | |
| TEXT NULL + CHECK length ≤ 255 | Defensive; no business rationale | |

**User's choice:** TEXT NULL, no constraint, no index.

### `po_link_status` DEFAULT and NOT NULL

| Option | Description | Selected |
|--------|-------------|----------|
| NOT NULL DEFAULT 'matched' from creation, in-migration UPDATE flips to 'no_po' | One ALTER; correct for >99% of rows | ✓ |
| Add nullable, backfill, then SET NOT NULL | Safest sequencing; three ALTERs | |
| Nullable, no default | Brittle; contradicts success criterion #3 | |

**User's choice:** NOT NULL DEFAULT 'matched' from creation.

### Column ordering in shipments

| Option | Description | Selected |
|--------|-------------|----------|
| Adjacent to po_number (logical view in schema 79) | Co-locates related columns in source | ✓ |
| End of table | Reads as a v1.12 additions group | |
| You decide | Defer to planner | |

**User's choice:** Adjacent to po_number.

### Enum location

| Option | Description | Selected |
|--------|-------------|----------|
| schemas/79 (with the column) | Single feature-scoped file | ✓ |
| schemas/63 (with other shipment enums) | Groups all shipment enums but mixes versions | |

**User's choice:** schemas/79.

### Backfill expression

| Option | Description | Selected |
|--------|-------------|----------|
| UPDATE in migration body, idempotent, RAISE NOTICE row count | One-line UPDATE; mirrors Phase 42 | ✓ |
| DO block with row-count assertion | Stronger guarantee; 8 lines for 1-line work | |
| No explicit backfill | Wrong — contradicts success criterion #3 | |

**User's choice:** UPDATE in migration body, idempotent.

---

## Defensive Deploy Guards

### Drift handling strategy

| Option | Description | Selected |
|--------|-------------|----------|
| Idempotent DDL throughout | DO block + IF NOT EXISTS + CREATE OR REPLACE; clean re-run on any env | ✓ |
| Pre-flight RAISE NOTICE assertion + idempotent body | Records env state before applying; more verbose | |
| Fail-closed RAISE EXCEPTION on unexpected state | Safest in theory; would block known-drift envs | |

**User's choice:** Idempotent DDL throughout.

### Trigger guard mechanism

| Option | Description | Selected |
|--------|-------------|----------|
| CREATE OR REPLACE FUNCTION in migration | Always-safe operator; trigger registration unchanged | ✓ |
| DROP + CREATE function | Cleaner but cascades to trigger; blast radius for no benefit | |

**User's choice:** CREATE OR REPLACE FUNCTION.

### RAISE NOTICE diagnostics

| Option | Description | Selected |
|--------|-------------|----------|
| Yes — mirror Phase 42 | Per-env deploy paper trail | ✓ |
| No — silent migration | Cleaner SQL; loses observability | |

**User's choice:** Yes — mirror Phase 42 pattern.

---

## PgTAP Test Coverage

### Scope

| Option | Description | Selected |
|--------|-------------|----------|
| Targeted suite covering all 5 success criteria | ~8–10 assertions; mirrors Phase 42 discipline | ✓ |
| Minimal smoke — trigger NULL guard only | Fastest; thinnest safety net | |
| No PgTAP — rely on success-criteria psql + typegen | Breaks Phase 42 pattern | |

**User's choice:** Targeted suite covering all 5 success criteria.

### File location & runner

| Option | Description | Selected |
|--------|-------------|----------|
| Match existing convention (apps/web/supabase/tests/) | Reuse Phase 42 / v1.10 harness | ✓ |
| You decide | Defer to planner | |

**User's choice:** Match existing convention.

### Vitest tests

| Option | Description | Selected |
|--------|-------------|----------|
| No — typegen is the contract | Phase is pure schema; app code starts in Phase 44 | ✓ |
| Add a typegen smoke test | Cheap defensive compile-time check | |

**User's choice:** No — typegen is the contract.

---

## Claude's Discretion

- File-internal comment density and column-comment wording — follow Phase 42 precedent.
- Exact PgTAP test phrasing and assertion ordering — match the v1.10 / Phase 42 style.

## Deferred Ideas

- Phase 46 indexing prep (partial index on `po_link_status IN ('unmatched','no_po')`) — defer to Phase 46.
- `raw_po_reference` length CHECK / index — revisit only if a query pattern needs it.
- Vitest typegen smoke test — revisit if generated types regress.
- Statement-level trigger optimization (Phase 42 carryover) — not in v1.12.
- Path B auto-link via Container Number / HBL — explicitly v1.13 per Phase 47 SC-4.
