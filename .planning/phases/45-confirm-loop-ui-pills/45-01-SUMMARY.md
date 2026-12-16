---
phase: 45-confirm-loop-ui-pills
plan: 01
subsystem: shipments-ui
tags: [ui, badge, presentational, vitest, rtl]
requires:
  - "@kit/ui/badge variants: secondary, warning"
  - "Database['public']['Enums']['shipment_po_link_status'] enum (matched|unmatched|no_po)"
provides:
  - "PoLinkStatusPill presentational component for Shipment List PO column + Shipment Detail header (consumed by Plan 45-03)"
affects:
  - "apps/web/app/home/[account]/shipments/_components/"
tech-stack:
  added: []
  patterns:
    - "Type-safe enum prop via Database['public']['Enums']"
    - "data-test attributes per packages/ui/AGENTS.md"
    - "Hardcoded English labels (D-02 — i18n deferred)"
key-files:
  created:
    - "apps/web/app/home/[account]/shipments/_components/po-link-status-pill.tsx"
    - "apps/web/app/home/[account]/shipments/_components/__tests__/po-link-status-pill.test.tsx"
  modified: []
decisions:
  - "Used queryByText().not.toBeNull() over toBeInTheDocument() for matcher portability (worktree may not have jest-dom matchers loaded)."
metrics:
  duration: "~5 minutes"
  completed: "2026-05-02"
  tasks: 2
  files: 2
---

# Phase 45 Plan 01: PoLinkStatusPill Summary

PoLinkStatusPill component renders amber `Unmatched` and grey `No PO` shadcn Badges (with optional verbatim `raw_po_reference` next to the amber pill), and returns `null` for `matched` so callers preserve the byte-identical existing render path. Backed by 4 passing Vitest+RTL tests.

## Tasks Completed

| Task | Name | Commit | Files |
|------|------|--------|-------|
| 1 | Create PoLinkStatusPill component | e569728d | `po-link-status-pill.tsx` |
| 2 | Vitest + RTL tests | 5c656705 | `__tests__/po-link-status-pill.test.tsx` |

## Verification

- **Vitest:** 4/4 tests passing — verified by copying files into the main repo's `apps/web` tree and running `./node_modules/.bin/vitest run po-link-status-pill` (`Test Files 1 passed (1) | Tests 4 passed (4)`). Main-repo copies were removed after the run; worktree commits remain canonical.
- **Acceptance grep checks:** all pass
  - `grep -c "export function PoLinkStatusPill"` → 1
  - `grep -c "variant=\"warning\""` → 1
  - `grep -c "variant=\"secondary\""` → 1
  - `grep -c "if (status === 'matched') return null"` → 1
  - `grep -c "Database\['public'\]\['Enums'\]\['shipment_po_link_status'\]"` → 1
  - Test file references `PoLinkStatusPill` 6× (≥ required 5)

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] Vitest unavailable in worktree node_modules**
- **Found during:** Task 2 verification (`pnpm --filter web test po-link-status-pill`)
- **Issue:** Worktree `apps/web/node_modules` is absent (parallel-executor worktrees are not pre-installed).
- **Fix:** Copied component + test file into main repo `apps/web` tree, ran `./node_modules/.bin/vitest run po-link-status-pill` (4/4 green), then removed the copies. Worktree commits unchanged.
- **Files modified:** none in worktree (only ephemeral copies in main repo, immediately deleted)
- **Commit:** n/a

**2. [Rule 3 - Test Matcher Portability] Replaced `toBeInTheDocument()`**
- **Found during:** Test design (Task 2 action note in plan)
- **Issue:** Plan suggested `toBeInTheDocument()` with a fallback note. To avoid relying on `@testing-library/jest-dom` setup state in the worktree, used the documented fallback up-front: `expect(...).not.toBeNull()` / `toBeNull()`.
- **Fix:** Tests use `screen.queryByText(...).not.toBeNull()` and `container.firstChild` null check.
- **Commit:** 5c656705

## Threat Flags

None — pure presentational component; no new trust boundaries. T-45-01 (rawPoReference info disclosure) and T-45-02 (XSS) handled per plan's threat model (RLS-gated data; React auto-escaping).

## Self-Check: PASSED

- FOUND: `apps/web/app/home/[account]/shipments/_components/po-link-status-pill.tsx`
- FOUND: `apps/web/app/home/[account]/shipments/_components/__tests__/po-link-status-pill.test.tsx`
- FOUND: commit `e569728d` (Task 1)
- FOUND: commit `5c656705` (Task 2)
