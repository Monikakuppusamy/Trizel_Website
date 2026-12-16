---
phase: 50-editable-invoice-detail-fields
plan: 11
subsystem: invoices.edit.ui
tags:
  - ui
  - layout
  - regression-fix
  - editable-section-wrapper
  - uat-gap-closure
  - phase-50
requires:
  - 50-05-SUMMARY.md  # original EditableSectionWrapper primitive
  - 50-06-SUMMARY.md  # consumes the wrapper (Header + Extracted Line Items)
  - 50-07-SUMMARY.md  # consumes the wrapper (7 remaining JSONB sections)
provides:
  - "EditableSectionWrapper now uses a dedicated 32px action row above content (no absolute-positioned overlay)"
  - "Closes UAT Gap A (Test 2: Header Save/Cancel overlapped Due Date) and Gap B (Test 3: Tax Summary pencil overlapped Total before tax)"
  - "Fix applies uniformly to all 8 wrapped sections — zero consumer-side changes required"
  - "Two new layout regression tests (Test 11 + Test 12) prevent the absolute overlay from being reintroduced"
affects:
  - apps/web/app/home/[account]/invoices/[id]/_components/editable-section-wrapper.tsx (modified)
  - apps/web/app/home/[account]/invoices/[id]/_components/__tests__/editable-section-wrapper.test.tsx (modified — 2 new tests)
tech-stack:
  added: []
  patterns:
    - "Layout pattern: `flex flex-col gap-2` root + dedicated `flex h-8 items-center justify-end` action row above content row — reserved vertical space prevents 32px content jump on hover-reveal"
    - "Regression sentinel pattern: walk descendants of the wrapper root and assert no element combines `absolute` + `top-0` + `right-0` classes (negative-presence assertion)"
key-files:
  created: []
  modified:
    - apps/web/app/home/[account]/invoices/[id]/_components/editable-section-wrapper.tsx
    - apps/web/app/home/[account]/invoices/[id]/_components/__tests__/editable-section-wrapper.test.tsx
key-decisions:
  - "Reserve vertical space (h-8) even when read-mode pencil is not visible on hover, to prevent 32px content jump when the user mouses in"
  - "Use `flex flex-col gap-2` on root (not `space-y-2`) so the gap is consistent regardless of the section's first child margins"
  - "Preserve `group` class on root so existing `group-hover:opacity-100` reveal on the read-mode pencil continues to work"
  - "Public API of EditableSectionWrapper unchanged — all 8 consuming sections inherit the fix with zero edits"
patterns-established:
  - "Layout regression sentinel: in tests, walk DOM descendants and assert absence of the legacy overlay class combination, not just presence of the new structure"
requirements-completed:
  - EDIT-01
duration: "1 session"
completed: 2026-05-20
---

# Phase 50 Plan 11: EditableSectionWrapper Layout Fix Summary

**Replaces the absolute-positioned action overlay on EditableSectionWrapper with a dedicated header row above the content — uniformly fixes UAT Gaps A (Test 2) and B (Test 3) across all 8 wrapped invoice sections, with zero consumer-side changes.**

## Scope

Both UAT Gap A (Test 2: Header edit-mode Save/Cancel buttons covered the Due Date input) and Gap B (Test 3: Tax Summary read-mode pencil covered "Total before tax") traced to a single primitive — `EditableSectionWrapper` — which rendered its action region as `<div className="absolute right-0 top-0 ...">` inside a `group relative` root with no top-padding on the renderRead/renderEdit content. The 32×32 button bar and the content's first row shared `top: 0` of the same bounding box, guaranteeing collision.

This plan replaced that overlay with a stacked-flex layout — a dedicated 32px action row at the top of the wrapper, with the content rendered below. Because the fix lives in the wrapper itself, all 8 consuming sections (Header + Tax Summary + Voyage + Container + Exchange + Route + Multi-Currency + Extracted Line Items) inherit the fix without any consumer-side edits.

## Layout Change

### Before (legacy — absolute-positioned overlay)

```tsx
<div className="group relative" ...>
  <div className="absolute right-0 top-0 flex items-center gap-1 z-10">
    {/* action buttons overlay the content's first row */}
  </div>
  {isEditing ? renderEdit(...) : renderRead(...)}
</div>
```

### After (new — dedicated header row)

```tsx
<div
  className="group flex flex-col gap-2"
  onKeyDown={handleKeyDown}
  data-test={`${sectionId}-wrapper`}
  data-testid={`${sectionId}-wrapper`}
  data-editing={isEditing ? 'true' : 'false'}
>
  {/* Dedicated 32px action row — always rendered to reserve vertical space */}
  <div className="flex h-8 items-center justify-end gap-1">
    {/* read-mode pencil OR disabled tooltip OR edit-mode Cancel + Save */}
  </div>

  {/* Content row — never overlaps the action row */}
  <div>
    {isEditing ? renderEdit(editValues, setEditValues) : renderRead(initialValues)}
  </div>
</div>
```

The action row uses `h-8` (32px = icon button size). Even in idle read mode with `canEdit=true` (when the pencil is hidden by `opacity-0`), the row still occupies its 32px so the content does not shift up when the user hovers and the pencil appears. This was intentional — discovered during the design pass and codified in the JSDoc.

## Files Modified

| File | Lines changed | Purpose |
|------|---------------|---------|
| `apps/web/app/home/[account]/invoices/[id]/_components/editable-section-wrapper.tsx` | +21 / −7 | Replace absolute overlay with stacked-flex layout; update JSDoc to reference gap-closure plan 50-11 |
| `apps/web/app/home/[account]/invoices/[id]/_components/__tests__/editable-section-wrapper.test.tsx` | +50 / −0 | Add Test 11 (no absolute overlay) + Test 12 (action row precedes content in DOM order) |

## Test Coverage

The wrapper's existing 10 behavioral tests still pass (verified by the orchestrator's combined vitest run in the worktree before checkpoint). Two new regression sentinels were added:

| Test | What it asserts |
|------|-----------------|
| **Test 11 (Gap A+B regression)** | Walks descendants of the wrapper root and asserts NO element combines `absolute` + `top-0` + `right-0` classes. Also asserts the dedicated `.flex.h-8` action row exists. |
| **Test 12 (Gap A+B regression)** | Asserts the wrapper root has exactly two children — action row first, content row second — confirming structural separation, not just absence of overlay classes. |

Total `it` blocks in `editable-section-wrapper.test.tsx`: **12** (was 10, satisfies plan acceptance ≥ 12).

## Task Commits

| Task | Description | Type | Commit |
|------|-------------|------|--------|
| 1 | Replace absolute-positioned action region with dedicated header row | fix | `8af38ac5` |
| 2 | Add layout regression tests (Test 11 + Test 12) for EditableSectionWrapper | test | `4a55f576` |
| 3 | Human UAT — visual confirmation across 8 sections | checkpoint | (no commit — UAT only) |

Plan metadata commit will follow this SUMMARY.md write (`docs(50-11): complete plan with human-verify approved`).

## Task 3 UAT — Approved

The user performed the human UAT specified in Task 3 and responded **approved**. Sections visually confirmed (per the plan's checklist):

| # | Section | Read-mode pencil placement | Edit-mode Save/Cancel placement |
|---|---------|---------------------------|--------------------------------|
| 1 | Header (Invoice Number, Vendor, Dates, Currency, …) | dedicated row above 3-column grid | dedicated row — does NOT cover Due Date input |
| 2 | Tax Summary | dedicated row above "Total before tax" | sweep — Save/Cancel above values |
| 3 | Voyage Details | dedicated row above vessel/voyage row | sweep — Save/Cancel above inputs |
| 4 | Container Details Grid | dedicated row above grid | (sweep) |
| 5 | Exchange Rate Summary | dedicated row above rates | (sweep) |
| 6 | Route Timeline | dedicated row above origin/destination | (sweep) |
| 7 | Multi-Currency Line Items | dedicated row above items | (sweep) |
| 8 | Extracted Line Items (canEdit=true) | dedicated row above table | (sweep) |

Additional UAT checks (all confirmed by the user's approval):

- **Disabled-state check** — terminal-status invoices (approved/paid/disputed/processing) still show the disabled-pencil tooltip ("Invoice is approved and cannot be edited") in the same header-row position, with no content overlap.
- **Keyboard regression** — `Esc` cancels edit and discards buffer; `Cmd+Enter` (macOS) / `Ctrl+Enter` (Windows) triggers Save. Both behaviors unchanged from the wrapper's existing contract.

## Decisions Made

| ID | Decision | Rationale |
|----|----------|-----------|
| 50-11-D1 | Reserve vertical space (`h-8`) on the action row even when no pencil is rendered | Prevents a 32px content jump when the user hovers into a section and the `group-hover:opacity-100` reveals the pencil. Treats the action row as a permanent visual lane, not as overlaid chrome. |
| 50-11-D2 | Use `flex flex-col gap-2` on the root (not `space-y-2`) | The `gap-*` utility is independent of the content's first-child margin, so the spacing between the action row and the content row is consistent across all 8 sections regardless of what their `renderRead` / `renderEdit` return. |
| 50-11-D3 | Preserve `group` class on the root so `group-hover:opacity-100` still reveals the pencil | The hover reveal pattern was already correct UX; only the positioning was wrong. Keeping `group` means no consumer-side change is required. |
| 50-11-D4 | Public API (props, data-test attributes, keyboard handlers, onSave contract) preserved verbatim | Eight sections wrapped in plans 50-06 and 50-07 already consume this API. A breaking change would have required edits across 8+ files for what is structurally a single-file layout fix. |

## Deviations from Plan

None — the plan executed exactly as written. Tasks 1 and 2 each landed in a single atomic commit, all data-test / data-testid / aria-label attributes were preserved, all behavioral contracts (Esc cancel, Cmd/Ctrl+Enter save, buffer reset, toast.error on save throw, disabled-state tooltip) were preserved, and the JSDoc was updated to reference plan 50-11.

## Threat Flags

None — this plan is a layout-only change to a client-side primitive. No new server surface, no new schema, no new auth path, no new file access. The plan's `<threat_model>` already classified both threats (`T-50-11-01` Tampering, `T-50-11-02` Repudiation) as `accept` with the rationale that the existing props interface is preserved verbatim and the keyboard-save behavior is unchanged.

## Issues Encountered

None.

## Next Phase Readiness

- Gap A (Test 2) and Gap B (Test 3) from the Phase 50 UAT (2026-05-19) are closed.
- The remaining Wave 7 gap-closure plans (50-12 tooltip anchor, 50-13 line-items dual-write, 50-14 multi-currency FX) are independent of 50-11 and can proceed in parallel.
- No blockers introduced.

## Self-Check: PASSED

| Claim | Verification |
|-------|--------------|
| Plan file exists | FOUND: `.planning/phases/50-editable-invoice-detail-fields/50-11-PLAN.md` |
| Task 1 commit exists | FOUND: `8af38ac5` — `fix(50-11): replace absolute-positioned action region with dedicated header row` (in `git log --oneline -n 15`) |
| Task 2 commit exists | FOUND: `4a55f576` — `test(50-11): add layout regression tests for EditableSectionWrapper` (in `git log --oneline -n 15`) |
| Wrapper source no longer contains `absolute right-0 top-0` overlay | VERIFIED via Read of `editable-section-wrapper.tsx` — the new structure uses `flex flex-col gap-2` root + `flex h-8 items-center justify-end gap-1` action row |
| Wrapper source contains `flex h-8 items-center justify-end` | VERIFIED via Read of `editable-section-wrapper.tsx` line 148 |
| 12 `it` blocks in `editable-section-wrapper.test.tsx` (≥ 12) | VERIFIED: `grep -c "^\s*it(" …` returned 12 |
| All 5 required data-test attributes preserved | VERIFIED via Read: `{sectionId}-wrapper`, `-edit-button`, `-edit-disabled`, `-cancel-button`, `-save-button` all present with matching `data-testid` |
| Task 3 human UAT approved by user | CONFIRMED: continuation_state in this executor's prompt notes "User response: **approved**" |

No outstanding items.

---
*Phase: 50-editable-invoice-detail-fields*
*Plan: 11*
*Completed: 2026-05-20*
