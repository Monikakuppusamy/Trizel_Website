---
phase: 38-parser-row-level-validation
plan: "01"
subsystem: parser-utilities
tags: [date-parser, shared-util, isomorphic, rate-card, po-upload]
dependency_graph:
  requires:
    - phase-37-parser-extract-raw-rows  # RawRow contract (cellDates: true)
    - phase-33-po-template-column-config  # PoTemplateRow / PO_TEMPLATE_COLUMNS shape
  provides:
    - parseTemplateDate  # consumed by Plan 02 (rate-card refactor) and Plan 03 (validateRow)
  affects:
    - apps/web/app/home/[account]/rate-cards/_lib/rate-card-upload.ts  # Plan 02 imports from here
    - apps/web/app/home/[account]/purchase-orders/_lib/server/po-upload-actions.ts  # Plan 03 imports from here
tech_stack:
  added: []
  patterns:
    - local-timezone Date component extraction (no toISOString)
    - lowercase-keyed month abbreviation map for case-insensitive lookup
    - tagged-union return shape { value, error?, imputedYear? }
key_files:
  created:
    - apps/web/lib/utils/date-parse.ts
  modified: []
decisions:
  - "D-01: Extract rate-card private parseDate to shared util parseTemplateDate(raw: unknown)"
  - "D-02: Add DD-Mon-YYYY and DD-Mon branches; all month abbreviations case-insensitive"
  - "D-03: Native Date bypass uses local-timezone getFullYear/getMonth/getDate (not toISOString)"
  - "D-04: DD-Mon (no year) imputes new Date().getFullYear() and sets imputedYear: true"
  - "No server-only directive — isomorphic util usable from server and client contexts"
metrics:
  duration_minutes: 2
  completed_date: "2026-04-24"
  tasks_total: 1
  tasks_completed: 1
  files_created: 1
  files_modified: 0
---

# Phase 38 Plan 01: Shared Date Parser Summary

**One-liner:** Shared isomorphic util `parseTemplateDate(raw: unknown)` extracted from rate-card's private `parseDate`, extended with `DD-Mon-YYYY` + `DD-Mon` branches and native Date bypass using local-timezone component extraction.

## What Was Built

**`apps/web/lib/utils/date-parse.ts`** — new file, single exported function.

### Accepted Format List (D-02 complete)

| Format | Example | Notes |
|--------|---------|-------|
| `YYYY-MM-DD` | `2026-03-15` | Pass-through after component validation |
| `DD/MM/YYYY` | `15/03/2026` | Slash-separated, 4-digit year |
| `DD/MM/YY` | `15/03/26` | Slash-separated, 2-digit year → 20YY |
| `D/M/YYYY` | `15/3/2026` | 1-or-2-digit day/month |
| `D/M/YY` | `15/3/26` | 1-or-2-digit day/month, 2-digit year |
| `DD.MM.YYYY` | `15.03.2026` | Dot-separated, 4-digit year |
| `DD.MM.YY` | `15.03.26` | Dot-separated, 2-digit year → 20YY |
| `DD-Mon-YYYY` | `15-Mar-2026` | NEW — 4-digit year, case-insensitive month |
| `DD-Mon-YY` | `15-Mar-26` | Preserved, now case-insensitive |
| `DD-Mon` | `15-Mar` | NEW — imputes current year, `imputedYear: true` |
| `native Date` | `new Date(2026, 2, 15)` | xlsx cellDates bypass via local-tz extraction |

### Return Shape Contract (D-01)

```typescript
export function parseTemplateDate(raw: unknown): {
  value: string | null;
  error?: string;
  imputedYear?: boolean;
}
```

| Scenario | Return |
|----------|--------|
| Empty (null, undefined, `''`, whitespace) | `{ value: null }` — no error field |
| Valid date string | `{ value: 'YYYY-MM-DD' }` |
| DD-Mon (year imputed) | `{ value: 'YYYY-MM-DD', imputedYear: true }` |
| Invalid/unparseable | `{ value: null, error: 'Invalid date format' }` |
| Non-string/non-Date input | `{ value: null, error: 'Invalid date format' }` |
| Invalid Date object | `{ value: null, error: 'Invalid date format' }` |

## Commits

| Task | Commit | Files |
|------|--------|-------|
| 1 — Create date-parse.ts | `cf975bb7` | `apps/web/lib/utils/date-parse.ts` (created) |

## Acceptance Criteria Verification

- File exists: PASS
- Export signature `parseTemplateDate(raw: unknown)`: PASS
- All three return fields (`value`, `error?`, `imputedYear?`): PASS
- Date bypass branch (`instanceof Date`): PASS
- DD-Mon-YYYY regex branch: PASS
- DD-Mon imputation (`new Date().getFullYear()` + `imputedYear: true`): PASS
- Case-insensitive month lookup (`toLowerCase`): PASS
- Module-private helpers colocated (`isValidDateComponents`, `formatDateComponents`): PASS
- Local-tz Date formatting (`getFullYear` — no `toISOString`): PASS
- No `server-only` directive: PASS
- Error literal `'Invalid date format'`: PASS
- `pnpm --filter web typecheck` — zero errors in `date-parse.ts` (pre-existing unrelated errors in `charge-templates/` are out of scope): PASS

## Deviations from Plan

None — plan executed exactly as written.

The typecheck command returns exit 1 due to pre-existing errors in:
- `charge-templates/_components/charge-template-form-dialog.tsx`
- `charge-templates/_components/create-charge-template-dialog.tsx`
- `charge-templates/_components/publish-template-dialog.tsx`
- `charge-templates/new/page.tsx`

These are pre-existing, unrelated to this plan, and out of scope. Zero errors exist in `date-parse.ts` (confirmed via `grep "date-parse"` on typecheck output).

Pre-existing issues logged to deferred items for awareness.

## Known Stubs

None — the function is fully implemented with all 11 format branches.

## Threat Flags

None — new file introduces no new network endpoints, auth paths, file access patterns, or schema changes. Pure function with no external side effects.

## Self-Check: PASSED

- `apps/web/lib/utils/date-parse.ts`: FOUND
- Commit `cf975bb7`: FOUND (confirmed via `git log`)
- No downstream files modified (rate-card-upload.ts and po-upload-actions.ts unchanged — Plans 02 and 03 own those)
