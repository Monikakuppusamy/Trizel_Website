---
phase: 50-editable-invoice-detail-fields
plan: 02
subsystem: invoices
tags: [server-utility, audit-trail, status-gating, typescript, vitest]

# Dependency graph
requires: []
provides:
  - "checkInvoiceEditable + EDITABLE_STATUSES + TERMINAL_STATUSES + isStatusEditable status-gating helpers"
  - "diffFields shallow diff helper with allow-list and partial-update semantics"
  - "writeUserCorrectionAudit per-field audit-trail writer (is_user_correction=true)"
  - "getCorrectedFieldsForInvoice latest-per-field reader (handles per-field + legacy {old,new} shapes)"
  - "correctedFieldsToRecord W-03 serializer (Map -> Record wire format)"
  - "Types: InvoiceEditableCheck, FieldChange, CorrectionMeta, CorrectedFieldsMap, CorrectedFieldsRecord"
affects:
  - "Plans 50-03 / 50-04 server actions will import these helpers"
  - "Plans 50-05 / 50-06 / 50-07 component props use CorrectedFieldsRecord"

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "server-only imports for non-action utility modules (avoid 'use server' which forbids const/type exports)"
    - "Map (internal) vs Record (wire) split for server->client serialization (W-03)"
    - "Dual-shape audit-trail reader: per-field plus legacy {old,new}"
    - "`as never` casts at column-not-yet-typed boundary for forward-compat with pending migration (50-09)"

key-files:
  created:
    - "apps/web/app/home/[account]/invoices/_lib/server/check-invoice-editable.ts"
    - "apps/web/app/home/[account]/invoices/_lib/server/audit-trail-helpers.ts"
    - "apps/web/app/home/[account]/invoices/_lib/server/__tests__/audit-trail-helpers.test.ts"
  modified: []

key-decisions:
  - "Used `import 'server-only'` instead of `'use server'` on both helpers — 'use server' files can only export async functions, but we need to export const arrays (TERMINAL_STATUSES) and types"
  - "Made isStatusEditable synchronous (no DB hit); checkInvoiceEditable remains async for the DB-loading variant"
  - "Cast `is_user_correction: true as never` at the Supabase insert/eq boundary so this code type-checks even though Plan 50-01 has added the schema column but Plan 50-09 has not yet run db push + typegen — column exists in audit-trail-helpers.ts payloads exactly as the Plan 50-01 migration specifies"
  - "Single batched accounts SELECT for email hydration (not per-row), so a 20-row audit page is one extra round-trip rather than 20"
  - "Latest-per-field semantics via `map.has(field)` short-circuit after timestamp-desc fetch — no second pass needed"

patterns-established:
  - "Test mocks for chained Supabase query builders: vi.fn().mockReturnValue({ ... }) chains nested per terminal method"
  - "RED/GREEN TDD cycle: failing test commit (RED) precedes implementation commit (GREEN) by separate hashes"

requirements-completed: [EDIT-02, EDIT-05, EDIT-07]

# Metrics
duration: ~25min
completed: 2026-05-15
---

# Phase 50 Plan 02: Foundational Server Helpers Summary

**Two server-only utility modules (`check-invoice-editable.ts` + `audit-trail-helpers.ts`) plus a 10-test Vitest suite — provides status-gating, per-field audit-trail writes, and the Map/Record split that lets corrected-field data cross the server/client boundary without breaking React serialization.**

## Performance

- **Duration:** ~25 minutes
- **Tasks:** 2 (Task 1: check-invoice-editable; Task 2: audit-trail-helpers + tests, TDD)
- **Commits:** 3 (1 for Task 1, 2 for Task 2 RED+GREEN)
- **Files created:** 3
- **Files modified:** 0

## Accomplishments

### Task 1 — `check-invoice-editable.ts` (commit `ddc926d3`)
- Exported `EDITABLE_STATUSES = ['received', 'validated', 'discrepancy_found']`
- Exported `TERMINAL_STATUSES = ['approved', 'paid', 'disputed', 'processing']`
- Exported `EditableStatus` and `TerminalStatus` literal-union types
- Exported `InvoiceEditableCheck` result interface
- `checkInvoiceEditable(invoiceId)` — async helper that SELECTs `id, status, account_id` from `invoices` and returns the gate result (`isEditable=false` for missing invoices, terminal statuses, and any status outside EDITABLE_STATUSES — defense in depth)
- `isStatusEditable(status)` — synchronous variant for callers that already have the status string (avoids a DB round-trip)
- No `'rejected'` literal anywhere in the file (per CONTEXT.md resolved Q#2)

### Task 2 — `audit-trail-helpers.ts` (commits `de38d6d6` RED, `083c5dd4` GREEN)
- `diffFields(old, new, fields)` — shallow diff with allow-list + partial-update semantics (`undefined` new values are skipped)
- `writeUserCorrectionAudit(client, params)` — writes one row per changed field with `is_user_correction=true` and `changed_data = {field, old_value, new_value}`; no-ops on empty changes; throws on DB error
- `getCorrectedFieldsForInvoice(client, invoiceId)` — returns a `Map<fieldName, CorrectionMeta>` keyed by field; only the LATEST correction per field is retained (via `map.has(field)` short-circuit after a timestamp-desc fetch); handles BOTH the new per-field shape AND the legacy `{old, new}` shape produced by `line-item-actions.ts`; hydrates `userEmail` with a single batched `accounts` SELECT
- `correctedFieldsToRecord(map)` — W-03 serializer converting the internal Map to a plain Record for crossing the server/client boundary
- 10 unit tests pass (3 `diffFields` + 3 `writeUserCorrectionAudit` + 2 `getCorrectedFieldsForInvoice` + 2 `correctedFieldsToRecord`)

## Status enum mapping (CONTEXT Q#2 resolution)

The original product discussion mentioned "rejected" as a terminal status. The actual `public.invoice_status` enum (per `schemas/50-inaudit-core.sql` line 12) is:

```
received, processing, validated, discrepancy_found, approved, disputed, paid
```

There is no `rejected` value. The product intent "rejected by approver" maps to **`disputed`** in this codebase. Both helpers in this plan use `TERMINAL_STATUSES = ['approved', 'paid', 'disputed', 'processing']` and never reference `'rejected'`.

## Dual-shape handling in `getCorrectedFieldsForInvoice`

Two audit-trail row shapes co-exist:

1. **Phase 50 per-field shape (NEW)** — `changed_data = { field, old_value, new_value }`. One row per changed field. `is_user_correction=true`. Written by `writeUserCorrectionAudit`.
2. **Legacy line-items shape** — `changed_data = { old: {...fields}, new: {...fields} }`. One row per save touching one or more fields. Written by `line-item-actions.ts` lines 230-256. Currently `is_user_correction` is NOT set by that code path — so legacy rows will only surface here once `line-item-actions.ts` is updated in a later wave (or once the column default of `false` plus a backfill flips them). For this plan, the reader is shape-tolerant so that whenever legacy rows DO start arriving with `is_user_correction=true`, the badge will show.

The reader's algorithm:

```
SELECT changed_data, timestamp, user_id
  FROM invoice_audit_trail
 WHERE invoice_id = ? AND is_user_correction = TRUE
 ORDER BY timestamp DESC

FOR EACH row:
  IF changed_data.field is a string -> single field entry (per-field shape)
  ELSE IF changed_data.new is an object -> one entry per Object.keys(changed_data.new) (legacy shape)
  map.has(field) short-circuit guarantees only the LATEST correction is kept
```

## W-03: type-export contract

The CONTEXT.md W-03 open question called out a drift risk: a server-only `Map` returned from `getCorrectedFieldsForInvoice` cannot be passed directly to a Client Component because React's RSC serialization doesn't support `Map`. The resolution exported by this plan:

| Type | Where used | Why |
|------|------------|-----|
| `CorrectedFieldsMap = Map<string, CorrectionMeta>` | Server-internal: inside helpers + server actions | Cheap `has()`/`set()`/iteration |
| `CorrectedFieldsRecord = Record<string, CorrectionMeta>` | Wire format: props of Client Components in plans 50-06 / 50-07 | RSC-serializable plain object |
| `correctedFieldsToRecord(map)` | Server boundary | Converts Map → Record before crossing into a client tree |

Downstream plans (50-06, 50-07) must accept `CorrectedFieldsRecord` for their component props, never `CorrectedFieldsMap`.

## I-01: Makerkit invariant — `accounts.email` lookup

`getCorrectedFieldsForInvoice` hydrates `userEmail` via a SELECT against `public.accounts` keyed by `audit.user_id`. This is legitimate ONLY because of the Makerkit invariant:

> For PERSONAL accounts, `public.accounts.id` EQUALS `auth.users.id` — set by the `kit.setup_new_user` trigger in `schemas/03-accounts.sql`.

Every authenticated user has exactly one personal account whose id is the user id, so any `user_id` value written into `invoice_audit_trail` by an authenticated action will match an `accounts.id`. This is documented in the file header of `audit-trail-helpers.ts` so future maintainers don't try to "fix" it with an `auth.users` join (which would require admin-client privileges to bypass RLS).

## Cross-plan dependency note: `is_user_correction` column

Per the executor's `<note_on_is_user_correction>` instruction:

- Plan 50-01 (parallel wave) adds the `is_user_correction` column to the schema source-of-truth.
- The local Postgres only acquires the column when the user runs `pnpm --filter web supabase db push` in Plan 50-09.
- The TypeScript types in `lib/database.types.ts` only contain the column after `pnpm supabase:web:typegen` in Plan 50-09.
- This plan's code references the column NOW (in INSERT payloads and `.eq()` filters).
- The references are cast with `as never` so `pnpm tsc --noEmit` passes today; the casts can be removed once 50-09 lands.
- All unit tests in this plan mock the Supabase client and do NOT hit the live DB or live types, so they pass today.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] `'use server'` directive incompatible with const/type exports**
- **Found during:** Task 1 file write
- **Issue:** The plan's example listed `'use server';` at the top of `check-invoice-editable.ts`, but `'use server'` files in Next.js 15 are restricted to async-function exports only. The same file also needs to export `const EDITABLE_STATUSES`, `const TERMINAL_STATUSES`, and type aliases — those are disallowed under `'use server'`.
- **Fix:** Replaced `'use server';` with `import 'server-only';` in both `check-invoice-editable.ts` and `audit-trail-helpers.ts`. This is the canonical Makerkit pattern for server-side utility modules (matches the analog `account-per-seat-billing.service.ts`).
- **Side effect:** `isStatusEditable` is now a true synchronous function (the plan's example signature). This also makes the helper cheaper for callers that already have the status string in hand.
- **Files modified:** `check-invoice-editable.ts` (header line), `audit-trail-helpers.ts` (header line)
- **Commits:** baked into `ddc926d3` and `083c5dd4`

**2. [Rule 3 - Blocking] `is_user_correction` column not yet in generated types**
- **Found during:** Task 2 (writing INSERT payload + `.eq()` filter)
- **Issue:** `is_user_correction` is part of the Plan 50-01 schema source-of-truth but the local DB hasn't been migrated and the typegen hasn't been run (Plan 50-09 is the Wave 2 blocking gate). `tsc --noEmit` would reject any unguarded reference to the column.
- **Fix:** Cast the value at the boundary (`is_user_correction: true` inside INSERT, `is_user_correction: true as never` inside `.eq()`). The casts are clearly localised to the two helper paths and documented in the file header. Once 50-09 runs typegen, the casts can be removed.
- **Verified:** `tsc --noEmit -p apps/web/tsconfig.json` reports no errors in either of the two new files.

### Other Notable Discoveries

**Test runner setup in worktree**
- The parallel-executor worktree had no `node_modules` directory. The repo's vitest binary lives in the parent worktree's `apps/web/node_modules/.bin/vitest`.
- Resolution: symlinked `node_modules` and `apps/web/node_modules` to the parent paths so `pnpm --filter web test:run` works. The symlinks are NOT committed (already in `.gitignore`) and only exist for the test execution.

## Known Stubs

None. Both helpers are fully functional. The `as never` casts are not stubs — they are forward-compatible type annotations that go away once Plan 50-09 regenerates types.

## Threat Flags

None — this plan's threat surfaces are all already documented in the plan's `<threat_model>`.

## Self-Check

- [x] `apps/web/app/home/[account]/invoices/_lib/server/check-invoice-editable.ts` — FOUND
- [x] `apps/web/app/home/[account]/invoices/_lib/server/audit-trail-helpers.ts` — FOUND
- [x] `apps/web/app/home/[account]/invoices/_lib/server/__tests__/audit-trail-helpers.test.ts` — FOUND
- [x] Commit `ddc926d3` (Task 1 feat) — present in `git log`
- [x] Commit `de38d6d6` (Task 2 RED test) — present in `git log`
- [x] Commit `083c5dd4` (Task 2 GREEN implementation) — present in `git log`
- [x] 10/10 vitest tests pass
- [x] No `'rejected'` literal in either helper file
- [x] No git deletions across all 3 commits (`git diff --diff-filter=D` empty)
- [x] All Task 1 acceptance-criteria grep checks pass
- [x] All Task 2 acceptance-criteria grep checks pass

## Self-Check: PASSED
