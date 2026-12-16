---
phase: 45-confirm-loop-ui-pills
plan: 05
subsystem: shipments-ui
tags: [ui, dark-mode, contrast, gap-closure, badge]
gap_closure: true
wave: 2
depends_on: [45-04]
requires:
  - badge.outline_variant
  - tailwind.semantic_tokens (bg-muted, text-foreground, border-border)
provides:
  - po-link-status-pill.dark_mode_contrast_legible
affects:
  - apps/web/app/home/[account]/shipments/_components/po-link-status-pill.tsx
tech-stack:
  added: []
  patterns:
    - "Semantic Tailwind tokens (bg-muted, text-foreground, border-border) over fixed-palette variants for theme-adaptive chips"
key-files:
  created: []
  modified:
    - apps/web/app/home/[account]/shipments/_components/po-link-status-pill.tsx
decisions:
  - "Switched no_po Badge from variant='secondary' to variant='outline' + explicit bg-muted className: outline supplies text-foreground/border-border (theme-adaptive), bg-muted gives the chip a fillable surface that contrasts on both themes."
  - "Kept text-foreground explicit in the className composition (redundant with the outline variant default) to make the contrast contract visible at the call site."
  - "Did NOT touch the unmatched (warning) branch — already legible per UAT report."
metrics:
  duration: ~5m
  completed: 2026-05-02
  tasks_completed: 1
  files_changed: 1
  commits: 1
---

# Phase 45 Plan 05: No-PO Pill Dark-Mode Contrast Summary

Restored dark-mode legibility of the `no_po` PoLinkStatusPill chip by swapping `variant="secondary"` → `variant="outline"` with a composed `bg-muted text-foreground` className, so the pill renders as a theme-adaptive chip across all three Phase 45 surfaces (shipment list, shipment detail header, upload preview row table) without altering the prop signature or any consumer.

## Commit

| Plan | Commit  | Message                                                           |
| ---- | ------- | ----------------------------------------------------------------- |
| 45-05 | a119ca1e | fix(45-05): restore no_po pill dark-mode contrast via outline+bg-muted |

## Grep Acceptance

| Check                                  | Expected | Actual | Result |
| -------------------------------------- | -------- | ------ | ------ |
| `from '@kit/ui/utils'` (cn import)     | 1        | 1      | PASS   |
| `variant="secondary"` (must be gone)   | 0        | 0      | PASS   |
| `variant="outline"`                    | 1        | 1      | PASS   |
| `bg-muted text-foreground` composed    | 1        | 1      | PASS   |
| `data-test="po-link-pill-no-po"`       | 1        | 1      | PASS   |
| `variant="warning"` (unmatched intact) | 1        | 1      | PASS   |

All grep counts match expected values from the plan's `<verify>` block.

## Regression Runs

| Check                                            | Result                |
| ------------------------------------------------ | --------------------- |
| `pnpm --filter web typecheck`                    | 0 errors in modified file (`po-link-status-pill.tsx`); pre-existing unrelated errors in charge-templates / rate-cards persist (out of scope per 45-04 SUMMARY) |
| `pnpm --filter web test run upload-actions.po-optional` | 18/18 tests passed     |
| `pnpm --filter web test run upload-actions.upsert`      | 9/9 tests passed       |

Note: the plan's `<verify>` block specified `pnpm --filter web vitest run ...`. The actual web package script is `test` (which invokes vitest), so the equivalent `pnpm --filter web test run ...` was used. Same underlying vitest invocation.

## Files Modified

Only `apps/web/app/home/[account]/shipments/_components/po-link-status-pill.tsx` — verified via `git show --stat a119ca1e` (1 file changed, 3 insertions(+), 2 deletions(-)).

The diff:
1. Added `import { cn } from '@kit/ui/utils';` after the Badge import.
2. Changed the `no_po` Badge from `variant="secondary" className={className}` → `variant="outline" className={cn('bg-muted text-foreground', className)}`.
3. Unmatched (warning) branch and matched early-return are byte-identical.

## Deviations from Plan

None - plan executed exactly as written. The verify command syntax (`vitest` vs `test`) was the only adjustment, and it is a script-name normalization, not a behavioral change.

## User Verification Pending

Manual dark-mode visual UAT cannot be performed by the executor (no browser/visual access in this environment). The user must re-run UAT Test 1 (45-UAT.md) with the dev server in dark mode to confirm:

1. Shipments list: 'No PO' chip text legible in dark mode.
2. Shipment detail header card: 'No PO' chip text legible in dark mode.
3. Upload preview PO Link column (re-upload the no_po/unmatched fixture CSV): 'No PO' chip legible in dark mode.
4. Light-mode regression: no visual regression vs pre-fix on any of the three surfaces.
5. Amber 'Unmatched LOV-...' pill: byte-identical (unchanged).

Once the user re-confirms visually, the UAT Test 1 'issues' counter can drop to 1 (the original blocker line, already addressed in 45-04). The dark-mode contrast gap from 45-UAT.md (Test 1, severity: minor) is code-closed; awaiting user visual sign-off.

## Self-Check: PASSED

- File modified exists: FOUND `apps/web/app/home/[account]/shipments/_components/po-link-status-pill.tsx`
- Commit exists: FOUND `a119ca1e`
- SUMMARY file at expected path: FOUND `.planning/phases/45-confirm-loop-ui-pills/45-05-SUMMARY.md`
