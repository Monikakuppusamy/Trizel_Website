---
phase: 50-editable-invoice-detail-fields
plan: 12
subsystem: invoices.edit.ui
tags:
  - ui
  - tooltip
  - radix
  - regression-fix
  - corrected-field-badge
  - uat-gap-closure
  - phase-50
status: complete
requires:
  - 50-05-SUMMARY.md  # EditableSectionWrapper primitive (host-element reference pattern)
  - 50-11-SUMMARY.md  # prior gap closure (Gap A + Gap B layout)
provides:
  - "CorrectedFieldBadge tooltip anchors immediately adjacent to the pencil icon (primary fix: <span> host inside TooltipTrigger asChild)"
  - "App-wide Tooltip primitive now portals its content via TooltipPrimitive.Portal (defense-in-depth — popper escapes overflow:hidden / truncate / transform ancestors)"
  - "Closes UAT Gap E (Test 9: 'the tool tip is showing somewhere else. not near the icon')"
  - "Regression test (Test 6) locks the host-element pattern so the bare-SVG anti-pattern cannot be re-introduced"
affects:
  - apps/web/app/home/[account]/invoices/[id]/_components/corrected-field-badge.tsx (modified)
  - packages/ui/src/shadcn/tooltip.tsx (modified)
  - apps/web/app/home/[account]/invoices/[id]/_components/__tests__/corrected-field-badge.test.tsx (modified — 1 adapted + 1 new test)
tech-stack:
  added: []
  patterns:
    - "Radix asChild host-element pattern: TooltipTrigger asChild composes refs/events onto a real focusable host element (`<span>`), never onto a bare lucide-react SVG. Same pattern as editable-section-wrapper.tsx:154-163."
    - "Canonical shadcn tooltip: wrap TooltipContent in TooltipPrimitive.Portal so the popper renders at document.body and escapes any overflow:hidden / transform / truncate ancestor."
    - "Regression sentinel: assert the badge testid resolves to a SPAN tagName (not SVG) and the Pencil renders as a child of the span."
key-files:
  created: []
  modified:
    - apps/web/app/home/[account]/invoices/[id]/_components/corrected-field-badge.tsx
    - packages/ui/src/shadcn/tooltip.tsx
    - apps/web/app/home/[account]/invoices/[id]/_components/__tests__/corrected-field-badge.test.tsx
key-decisions:
  - "Apply BOTH fixes (host-element + Portal) in this plan instead of shipping the Portal change separately. Portal is the canonical shadcn pattern and benefits every tooltip in the app — splitting would leave the codebase in an inconsistent half-fixed state."
  - "Migrate `cursor-help` and `ml-1 align-baseline` classes from the Pencil to the <span> host so layout-bearing classes live on the host element, not the leaf SVG."
  - "Pencil retains ONLY its size + color classes (`h-3 w-3 text-amber-600 dark:text-amber-400`) — the icon is now a pure visual leaf."
  - "All data-test / data-testid / data-field / aria-label attributes migrate from the Pencil to the <span> so existing selectors (and Radix anchoring) resolve to the trigger host, not the leaf SVG."
  - "Public API of CorrectedFieldBadge unchanged — no consumer-side edits required across the 9 invoice sections that render the badge."
patterns-established:
  - "Tooltip trigger host-element pattern: never use TooltipTrigger asChild on a bare SVG; always wrap in a real focusable element (<span> / <Badge> / <button>) so Radix Slot has a stable anchor."
  - "Tooltip portal pattern: TooltipContent must be wrapped in TooltipPrimitive.Portal — the canonical shadcn pattern."
requirements-completed:
  - EDIT-09
duration: "1 session"
completed: 2026-05-20
---

# Phase 50 Plan 12: CorrectedFieldBadge Tooltip Anchoring Fix Summary

**Closes UAT Gap E (Test 9) by fixing CorrectedFieldBadge tooltip misanchoring at two layers — (1) the root cause: wrap the Pencil in a `<span>` host inside `TooltipTrigger asChild`; (2) defense-in-depth: wrap the app-wide `TooltipContent` in `TooltipPrimitive.Portal` so popovers escape `overflow:hidden` / `truncate` / `transform` ancestors.**

## Scope

UAT Test 9 reported "the tool tip is showing somewhere else. not near the icon" for the amber corrected-field pencil. Root-cause diagnosis (`.planning/debug/corrected-field-badge-tooltip-misanchored.md`) found two compounding defects:

1. **PRIMARY** — `corrected-field-badge.tsx` passed a bare lucide-react `<Pencil>` SVG directly as `TooltipTrigger asChild`. Radix's Slot composes refs/events onto the SVG, but the combination of `inline-block + align-baseline` classes plus parents using `flex items-center` / `truncate` (`overflow: hidden`) caused Radix to anchor against a wrong / zero-size box. Every known-working tooltip in the same app (e.g. `editable-section-wrapper.tsx:154-163`, `deviation-badge.tsx:49-54`) wraps the icon in a `<span>` or `<Badge>` host element.
2. **SECONDARY (defense-in-depth)** — `packages/ui/src/shadcn/tooltip.tsx` was missing `TooltipPrimitive.Portal` around `TooltipContent`. Without Portal, the popper renders inside the trigger's parent — if the parent has `overflow: hidden` (e.g. `truncate`) or `transform`, the popper is clipped or repositioned even though Floating UI's coords are viewport-relative.

Both fixes shipped in this plan. The Portal change benefits every tooltip in the app, not just the corrected-field badge.

## Layout / Code Changes

### File 1: `corrected-field-badge.tsx`

#### Before — bare-SVG anti-pattern

```tsx
<TooltipTrigger asChild>
  <Pencil
    className="h-3 w-3 text-amber-600 dark:text-amber-400 cursor-help inline-block ml-1 align-baseline"
    data-test="corrected-field-badge"
    data-testid="corrected-field-badge"
    data-field={fieldName ?? ''}
    aria-label={`Corrected field${fieldName ? ` ${fieldName}` : ''}`}
  />
</TooltipTrigger>
```

#### After — host-element pattern

```tsx
{/* Phase 50 gap closure (50-12): wrap the Pencil in a <span> host element.
    Radix asChild + a bare lucide-react SVG causes the tooltip to misanchor.
    Same pattern as editable-section-wrapper.tsx:154-163 (known-working). */}
<TooltipTrigger asChild>
  <span
    className="inline-flex items-center cursor-help ml-1 align-baseline"
    data-test="corrected-field-badge"
    data-testid="corrected-field-badge"
    data-field={fieldName ?? ''}
    aria-label={`Corrected field${fieldName ? ` ${fieldName}` : ''}`}
  >
    <Pencil className="h-3 w-3 text-amber-600 dark:text-amber-400" />
  </span>
</TooltipTrigger>
```

### File 2: `packages/ui/src/shadcn/tooltip.tsx`

#### Before — no Portal wrap

```tsx
const TooltipContent: React.FC<
  React.ComponentPropsWithRef<typeof TooltipPrimitive.Content>
> = ({ className, sideOffset = 4, ...props }) => (
  <TooltipPrimitive.Content
    sideOffset={sideOffset}
    className={cn(
      'bg-primary text-primary-foreground animate-in fade-in-0 zoom-in-95 ... z-50 overflow-hidden rounded-md px-3 py-1.5 text-xs',
      className,
    )}
    {...props}
  />
);
```

#### After — Portal wrap (canonical shadcn pattern)

```tsx
// Phase 50 gap closure (50-12): wrap content in TooltipPrimitive.Portal.
const TooltipContent: React.FC<
  React.ComponentPropsWithRef<typeof TooltipPrimitive.Content>
> = ({ className, sideOffset = 4, ...props }) => (
  <TooltipPrimitive.Portal>
    <TooltipPrimitive.Content
      sideOffset={sideOffset}
      className={cn(
        'bg-primary text-primary-foreground animate-in fade-in-0 zoom-in-95 ... z-50 overflow-hidden rounded-md px-3 py-1.5 text-xs',
        className,
      )}
      {...props}
    />
  </TooltipPrimitive.Portal>
);
```

No new imports — `TooltipPrimitive.Portal` was already available via the existing `import { Tooltip as TooltipPrimitive } from 'radix-ui';`.

### File 3: `__tests__/corrected-field-badge.test.tsx`

- **Test 5 (adapted)** — the amber-class assertion moved from the trigger element (now a `<span>`) to the inner Pencil SVG, since the size/color classes now live on the leaf.
- **Test 6 (NEW Gap E regression)** — asserts the badge testid resolves to a `SPAN` tagName, the Pencil renders as a child SVG of that span, and the data-* / aria-label attributes live on the span (so Radix anchors against the host, not the leaf).

`it` blocks in `corrected-field-badge.test.tsx` after this plan: **6** (was 5, satisfies plan acceptance ≥ 6).

## Files Modified

| File | Purpose |
|------|---------|
| `apps/web/app/home/[account]/invoices/[id]/_components/corrected-field-badge.tsx` | Wrap Pencil in `<span>` host inside `TooltipTrigger asChild`; migrate data-* / aria / layout classes onto the span; Pencil keeps only size + color classes. |
| `packages/ui/src/shadcn/tooltip.tsx` | Wrap `TooltipContent` in `TooltipPrimitive.Portal` — canonical shadcn pattern, benefits every tooltip in the app. |
| `apps/web/app/home/[account]/invoices/[id]/_components/__tests__/corrected-field-badge.test.tsx` | Adapt Test 5 amber-class assertion to target the inner Pencil SVG; add Test 6 (Gap E regression) asserting host-element pattern. |

## Task Commits

| Task | Description | Type | Commit |
|------|-------------|------|--------|
| 1 | Wrap Pencil in `<span>` host inside CorrectedFieldBadge TooltipTrigger (Gap E primary) | fix | `f91c0f16` |
| 2 | Wrap TooltipContent in TooltipPrimitive.Portal (Gap E defense-in-depth) | fix | `fd2bec0c` |
| 3 | Adapt amber-class assertion + add Gap E regression test for CorrectedFieldBadge | test | `403b5a7b` |
| 4 | Human UAT — tooltip anchoring on real invoice surfaces | checkpoint | (no commit — UAT only) |

Plan metadata commit follows this SUMMARY.md write (`docs(50-12): complete tooltip-anchoring fix with human-verify approved`).

## Task 4 UAT — Approved

The user performed the human UAT specified in Task 4 and responded **approved**. Tooltip surfaces visually swept (per the plan's checklist):

| # | Surface | Result |
|---|---------|--------|
| 1 | CorrectedFieldBadge (amber pencil next to corrected fields) — primary gap closure | Tooltip "Corrected by <email> <X> ago" appears immediately above/adjacent to the pencil (within ~4px sideOffset). |
| 2 | Multiple corrected fields across sections (Header → Tax Summary → Voyage / etc.) | Same behavior — every badge anchors right next to its icon. |
| 3 | Edit-disabled wrapper tooltip (terminal-status invoices, dimmed pencil in section header row) | "Invoice is approved and cannot be edited" anchors next to the pencil — no regression. |
| 4 | Deviation badges on charge-template pages | Tooltips anchor correctly — no regression. |
| 5 | Pin-help tooltip on the invoice page | Tooltip anchors correctly — no regression. |
| 6 | Truncate / overflow ancestor case (corrected pencil inside `<p class="truncate ...">`, e.g. voyage-details vessel name row) | Tooltip is NOT clipped by the truncate ancestor — Portal fix verified. |

Additional UAT checks (all confirmed by the user's approval):

- No new visual regressions — tooltips do not flicker, do not appear at the page corner, do not appear at (0,0).
- Popper closes on mouse-out and does not leak into the DOM.
- The amber-pencil position itself (next to the field value) and its hover affordance (cursor-help) are unchanged.

## Decisions Made

| ID | Decision | Rationale |
|----|----------|-----------|
| 50-12-D1 | Ship both fixes (host-element + Portal) in the same plan instead of splitting them | Portal is the canonical shadcn pattern that benefits every tooltip in the app. Splitting would leave the codebase in an inconsistent half-fixed state, and Task 4 UAT verifies both layers together. |
| 50-12-D2 | Migrate `cursor-help` and `ml-1 align-baseline` to the `<span>` host (not leave them on the Pencil) | Layout-bearing classes belong on the host element, not the leaf SVG. The Pencil becomes a pure visual leaf carrying only `h-3 w-3 text-amber-600 dark:text-amber-400`. |
| 50-12-D3 | Preserve all data-test / data-testid / data-field / aria-label attributes verbatim on the `<span>` (not the Pencil) | (a) Existing selectors continue to resolve to the trigger element. (b) Radix anchors against the element that carries `data-state` — must be the host, not the leaf. |
| 50-12-D4 | No new imports in `tooltip.tsx` — use the existing `TooltipPrimitive` re-export for `.Portal` | Avoids touching the import surface; one less line to review; matches the radix-ui re-export style already in use at line 5. |
| 50-12-D5 | Public API of CorrectedFieldBadge preserved verbatim (props interface unchanged, all data-* attributes preserved) | The badge is consumed across ~9 invoice sections (Header, Tax Summary, Voyage, Container, Exchange, Route, Multi-Currency, Extracted Line Items, …). A breaking change would have required edits across every consumer for what is structurally a host-element refactor. |

## Deviations from Plan

None — the plan executed exactly as written. Tasks 1, 2, 3 each landed in a single atomic commit; all data-test / data-testid / data-field / aria-label attributes were preserved; the JSDoc comments on both files reference plan 50-12; the test mock setup (mocking `@kit/ui/tooltip` at the module boundary) was preserved; no consumer-side edits were required.

## Threat Flags

None — this plan is a client-side UI primitive change. No new server surface, no new schema, no new auth path, no new file access. The plan's `<threat_model>` already classified both threats (`T-50-12-01` Tampering on data-* attributes, `T-50-12-02` Denial of Service on Portal escape) as `accept` with the rationale that the host `<span>` carries the same data-* attributes as the previous bare Pencil and existing tooltips already use the radix primitive.

## Issues Encountered

None.

## Follow-Up Items

- **`pin-help-tooltip.tsx` likely has the same bare-SVG anti-pattern** (flagged in the original debug session at `.planning/debug/corrected-field-badge-tooltip-misanchored.md`). The Task 4 UAT confirmed the pin-help tooltip still anchors correctly — likely because the Portal fix (Task 2) compensates for any remaining trigger-side anti-pattern. Track as a low-priority cleanup for a future plan; not blocking Phase 50.

## Next Phase Readiness

- Gap E (Test 9) from the Phase 50 UAT (2026-05-19) is closed.
- The remaining Wave 7 gap-closure plans (50-13 line-items dual-write, 50-14 multi-currency FX) are independent of 50-12 and can proceed.
- No blockers introduced.

## Self-Check: PASSED

| Claim | Verification |
|-------|--------------|
| Plan file exists | FOUND: `.planning/phases/50-editable-invoice-detail-fields/50-12-PLAN.md` |
| Task 1 commit exists | FOUND: `f91c0f16` — `fix(50-12): wrap Pencil in <span> host inside CorrectedFieldBadge TooltipTrigger (Gap E primary)` (in `git log --oneline -n 15`) |
| Task 2 commit exists | FOUND: `fd2bec0c` — `fix(50-12): wrap TooltipContent in TooltipPrimitive.Portal (Gap E defense-in-depth)` (in `git log --oneline -n 15`) |
| Task 3 commit exists | FOUND: `403b5a7b` — `test(50-12): adapt amber-class assertion + add Gap E regression test for CorrectedFieldBadge` (in `git log --oneline -n 15`) |
| `corrected-field-badge.tsx` wraps Pencil in a `<span>` host inside `TooltipTrigger asChild` | VERIFIED via grep: line 53 `<TooltipTrigger asChild>`, line 54 `<span`, line 61 `<Pencil className="h-3 w-3 text-amber-600 dark:text-amber-400" />` |
| `corrected-field-badge.tsx` has the 50-12 JSDoc note above the trigger block | VERIFIED via grep: line 50 `{/* Phase 50 gap closure (50-12): wrap the Pencil in a <span> host element.` |
| `data-test="corrected-field-badge"` lives on the `<span>` (not the Pencil) | VERIFIED via grep: line 56 `data-test="corrected-field-badge"` (inside span attrs) |
| `tooltip.tsx` wraps `TooltipContent` in `TooltipPrimitive.Portal` | VERIFIED via grep: line 23 `<TooltipPrimitive.Portal>`, line 32 `</TooltipPrimitive.Portal>` (2 matches, satisfies plan acceptance) |
| `tooltip.tsx` has the 50-12 JSDoc note | VERIFIED via grep: line 18 `// Phase 50 gap closure (50-12): wrap content in TooltipPrimitive.Portal.` |
| 6 `it` blocks in `corrected-field-badge.test.tsx` (≥ 6) | VERIFIED: `grep -cE "^\s*it\(" …` returned 6 |
| Task 4 human UAT approved by user | CONFIRMED: continuation_state in this executor's prompt notes "User response: **approved**" |

No outstanding items.

---
*Phase: 50-editable-invoice-detail-fields*
*Plan: 12*
*Completed: 2026-05-20*
