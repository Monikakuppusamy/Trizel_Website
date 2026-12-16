---
phase: 38-parser-row-level-validation
plan: "02"
subsystem: rate-card-upload
tags: [date-parser, refactor, behavior-preserving, rate-card, shared-util]
dependency_graph:
  requires:
    - phase-38-plan-01-shared-date-parser  # parseTemplateDate from apps/web/lib/utils/date-parse.ts
  provides:
    - rate-card-upload-uses-shared-parser  # rate-card-upload.ts now consumes parseTemplateDate
  affects:
    - apps/web/app/home/[account]/rate-cards/_lib/rate-card-upload.ts
tech_stack:
  added: []
  patterns:
    - local-thunk adapter pattern (preserves old signature at callsites, zero diff at callers)
    - single source of truth for date parsing (shared util)
key_files:
  created: []
  modified:
    - apps/web/app/home/[account]/rate-cards/_lib/rate-card-upload.ts
decisions:
  - "Used local-thunk adapter (parseDate = s => parseTemplateDate(s).value) to minimize diff and preserve the existing export contract"
  - "Removed isValidDateComponents and formatDateComponents helpers — grep confirmed parseDate was their sole caller; shared util has its own copies"
  - "Export of parseDate in module's named-export list (line 2487) preserved unchanged — adapter satisfies the same (string)→(string|null) contract"
metrics:
  duration_minutes: 1
  completed_date: "2026-04-24"
  tasks_total: 1
  tasks_completed: 1
  files_created: 0
  files_modified: 1
---

# Phase 38 Plan 02: Rate-Card Upload Refactor Summary

**One-liner:** Behavior-preserving refactor replacing private `parseDate` (90 lines) in `rate-card-upload.ts` with a 2-line adapter delegating to the shared `parseTemplateDate` util from Plan 01.

## What Was Built

Modified **`apps/web/app/home/[account]/rate-cards/_lib/rate-card-upload.ts`** — removed private date-parsing implementation, added shared-util import and thin local adapter.

### Changes Made

| Section | Before | After |
|---------|--------|-------|
| Imports | No date-parse import | `import { parseTemplateDate } from '~/lib/utils/date-parse'` |
| `isValidDateComponents` (lines 675-678) | Present — 3 lines | Removed (sole caller was `parseDate`) |
| `formatDateComponents` (lines 680-685) | Present — 4 lines | Removed (sole caller was `parseDate`) |
| `parseDate` function (lines 690-765) | 76-line body with all format branches | Replaced with 2-line adapter: `return parseTemplateDate(dateString).value` |
| Callsites (×4) | `parseDate(...)` → `string \| null` | Unchanged — adapter preserves the signature |
| Export at line 2487 | `export { ..., parseDate, ... }` | Unchanged — adapter is still exported |

### Diff summary

- **7 lines added**: import + adapter function (comment block + function declaration + body)
- **89 lines removed**: helpers (`isValidDateComponents`, `formatDateComponents`) + full `parseDate` body
- **Net:** -82 lines

### Adapter strategy (D-01 endorsed)

```typescript
// Thin adapter preserving the old (string) -> (string | null) signature.
// The shared parseTemplateDate returns { value, error?, imputedYear? }; rate-card
// callers only care about the parsed value (their upstream validation already
// surfaces invalid-date errors via rate-card-validation.ts). See Phase 38 D-01
// for the extraction rationale.
function parseDate(dateString: string): string | null {
  return parseTemplateDate(dateString).value;
}
```

### Callsite audit (grep results)

```
Line 753:  const parsedValidFrom = parseDate(validFrom);
Line 754:  const parsedValidTo = parseDate(validTo);
Line 1110: laneValidFrom: ... ? (parseDate(...) ?? undefined) : undefined,
Line 1111: laneValidTo:   ... ? (parseDate(...) ?? undefined) : undefined,
```

All 4 callsites pass `string` to `parseDate`, which the adapter passes directly to `parseTemplateDate(dateString)` (widens to `unknown`). Output `.value` type is `string | null` — identical to the old return type. Behavior is preserved.

### Helper removal confirmation

```bash
grep -cE "^function (isValidDateComponents|formatDateComponents)" rate-card-upload.ts
# → 0
```

No other callers of `isValidDateComponents` or `formatDateComponents` exist in the file. The shared util `date-parse.ts` contains its own module-private copies.

## Commits

| Task | Commit | Files |
|------|--------|-------|
| 1 — Swap private parseDate for shared parseTemplateDate | `e914a761` | `apps/web/app/home/[account]/rate-cards/_lib/rate-card-upload.ts` (modified) |

## Acceptance Criteria Verification

- Shared parser imported: `grep "from '~/lib/utils/date-parse'"` → 1 match — PASS
- `parseTemplateDate` referenced: `grep "parseTemplateDate"` → 3 lines — PASS
- Old body gone (`includes('.')` in date context): `grep -c "includes('.')"` → 0 — PASS
- Thin adapter exists: `grep -E "^function parseDate"` → 1 match — PASS
- Adapter delegates to shared util: `grep "parseTemplateDate(dateString).value"` → 1 match — PASS
- `parseDate(` count ≥ 4: 5 occurrences (1 adapter body reference, 4 callsites + export statement) — PASS
- Helpers removed: `grep -cE "^function (isValidDateComponents|formatDateComponents)"` → 0 — PASS
- `pnpm --filter web typecheck` — zero errors in rate-card-upload.ts or date-parse.ts (pre-existing unrelated errors in `charge-templates/` out of scope) — PASS
- `rate-card-validation.test.ts` (21 tests): PASS
- `rate-card-upload-exchange-rates.test.ts` (4 tests): PASS
- `rate-card-charge-uniqueness.test.ts` (9 tests): PASS
- `rate-card-approval-trigger.test.ts` (3 tests): PASS
- `exchange-rate-integration.test.ts` (8 tests): PASS

## Deviations from Plan

None — plan executed exactly as written using the local-thunk adapter strategy endorsed by D-01 and PATTERNS.md.

Pre-existing test failures in `rate-card-currency-parsing.test.ts` (1 failure) and `rate-card-uom-parsing.test.ts` (11 failures) are unrelated to date parsing — they test `normalizeUOM` and currency resolution. These failures pre-date this plan and are out of scope.

## Known Stubs

None — this is a complete behavior-preserving refactor. No stubs introduced.

## Threat Flags

None — behavior-preserving import swap. No new trust boundaries, network endpoints, auth paths, or schema changes. The widened input type (`unknown` vs `string`) at the shared-util boundary is safe: `string` is a subtype of `unknown`, so all existing callers continue to work.

## Self-Check: PASSED

- `apps/web/app/home/[account]/rate-cards/_lib/rate-card-upload.ts`: modified (confirmed)
- Commit `e914a761`: FOUND (confirmed via `git rev-parse --short HEAD`)
- No unexpected file deletions in commit (confirmed via `git diff --diff-filter=D HEAD~1 HEAD`)
