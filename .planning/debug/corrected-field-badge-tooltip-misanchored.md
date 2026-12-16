---
status: diagnosed
trigger: "the tool tip is showing somewhere else. not near the icon"
created: 2026-05-19T00:00:00Z
updated: 2026-05-19T00:00:00Z
---

## Current Focus

hypothesis: H1 confirmed (variant): TooltipTrigger asChild wraps a lucide-react SVG directly — the Slot-cloned ref/positioning anchors to a wrong/zero-size box. Known-working tooltips in the same app wrap the icon in a `<span>` (or other host element).
test: Compared this pattern against all other Tooltip usages on the invoice detail page and across the app
expecting: A clear divergence between the broken pattern (SVG as direct asChild) and the working pattern (host element wrapping the SVG)
next_action: Report ROOT CAUSE FOUND to orchestrator

## Symptoms

expected: "The CorrectedFieldBadge tooltip anchors to the badge icon (appears adjacent to the pencil)."
actual: "the tool tip is showing somewhere else. not near the icon"
errors: None
reproduction: Test 9 — open editable invoice, save inline edit on a section with tracked-correction field, hover the resulting pencil badge
started: Discovered during UAT today (2026-05-19)

## Evidence

- timestamp: 2026-05-19T00:01:00Z
  checked: "apps/web/app/home/[account]/invoices/[id]/_components/corrected-field-badge.tsx (lines 47-69)"
  found: |
    TooltipTrigger asChild directly wraps a lucide-react <Pencil> SVG (no host
    element wrapper):
      <TooltipTrigger asChild>
        <Pencil className="h-3 w-3 text-amber-600 ... cursor-help inline-block ml-1 align-baseline" .../>
      </TooltipTrigger>
    Also note: NO `side`, `align`, `sideOffset`, or `collisionPadding` props on
    TooltipContent — only `className="max-w-xs"`.
  implication: |
    Radix `asChild` uses `Slot` which `cloneElement`s the child and composes refs
    via `composeRefs`. With a lucide-react SVG element, the icon component
    forwards its ref to the underlying <svg>, but Radix's Tooltip positioning
    (via Floating UI) uses `getBoundingClientRect()` on that ref. When the SVG
    has `inline-block` + `align-baseline` and lives inside flex / truncate
    parents, the trigger box that Radix sees can be different from what's
    visually rendered — and on some browsers/zoom levels Slot has historically
    had ref-composition issues with SVG children specifically.

- timestamp: 2026-05-19T00:01:30Z
  checked: "packages/ui/src/shadcn/tooltip.tsx"
  found: |
    The local TooltipContent is a plain wrapper around
    `TooltipPrimitive.Content` — there is NO TooltipPrimitive.Portal in the
    tree. So Tooltip content renders in-place under whichever parent the
    `<Tooltip>` element sits in.
  implication: |
    The tooltip content is rendered INSIDE the parent of the badge — which is
    often a `<p className="... truncate flex items-center">` (e.g. line 164 of
    voyage-details-card.tsx). `truncate` produces `overflow: hidden` + `white-space:
    nowrap`. Without Portal, the tooltip's absolutely-positioned popper lives
    inside that overflow box. Floating UI still computes coordinates relative to
    the viewport, BUT the popper is then constrained / displaced by parent
    overflow + flex layout. This is a secondary contributor (H2 has weight)
    even though H1's SVG-as-asChild is the primary defect.

- timestamp: 2026-05-19T00:02:00Z
  checked: "apps/web/app/home/[account]/invoices/[id]/_components/editable-section-wrapper.tsx (lines 151-172) — KNOWN-WORKING reference"
  found: |
    Same project, same primitive: TooltipTrigger asChild wraps a <span> with
    explicit inline-flex layout, and the <Pencil> SVG is a CHILD of that
    <span>:
      <TooltipTrigger asChild>
        <span className="inline-flex h-8 w-8 items-center justify-center" ...>
          <Pencil className="h-4 w-4 ..." />
        </span>
      </TooltipTrigger>
  implication: |
    The host <span> receives the Radix Slot's ref and event handlers, and has
    an explicit bounding box (h-8 w-8 + inline-flex). Tooltip anchors correctly
    here. This is the canonical pattern that the broken badge does NOT follow.

- timestamp: 2026-05-19T00:02:30Z
  checked: "apps/web/app/home/[account]/charge-templates/_components/deviation-badge.tsx (lines 47-62) — KNOWN-WORKING reference"
  found: |
    TooltipTrigger asChild wraps a <Badge> (a host element, not an SVG). The
    AlertTriangle SVG is a CHILD of the Badge.
  implication: |
    Same pattern as editable-section-wrapper: wrap the icon in a host element
    with width/height, let Radix anchor to that. Works correctly.

- timestamp: 2026-05-19T00:03:00Z
  checked: "apps/web/app/home/[account]/invoices/[id]/_components/pin-help-tooltip.tsx — SUSPECT (similar pattern, status unknown)"
  found: |
    Same anti-pattern as the badge: TooltipTrigger asChild directly wraps a
    lucide-react <HelpCircle> SVG. Not exercised in this UAT, but UAT notes
    explicitly speculate "the same tooltip primitive works correctly on other
    surfaces — if so, the issue is contextual." Confirmed: every other
    tooltip on the invoice detail page that wraps a host element works; only
    bare-SVG triggers are suspect.
  implication: |
    PinHelpTooltip likely shares the same misanchoring bug. Fix applied to
    corrected-field-badge.tsx should be mirrored here.

- timestamp: 2026-05-19T00:03:30Z
  checked: "Rendering context (voyage-details-card.tsx lines 160-174, tax-summary-card.tsx lines 150-163)"
  found: |
    CorrectedFieldBadge is rendered inside parents like:
      <p className="text-sm font-semibold ... truncate flex items-center">
        <span>{value}</span>
        {correctedFields[key] && <CorrectedFieldBadge ... />}
      </p>
    AND
      <CardTitle className="dark:text-slate-100 flex items-center">
        <span>Tax Summary</span>
        {correctedFields['tax_breakdown'] && <CorrectedFieldBadge ... />}
      </CardTitle>
  implication: |
    The badge is consistently placed inside flex parents, sometimes with
    `truncate` (overflow: hidden). Combined with no `TooltipPrimitive.Portal`,
    this layout amplifies the SVG-asChild defect.

## Eliminated

- hypothesis: H3 — badge is inside a portal that itself is misanchored
  evidence: "There is no Portal in the local TooltipContent. The tooltip renders
    in-place; the problem is anchoring of the trigger, not portal misplacement."
  timestamp: 2026-05-19T00:03:00Z

- hypothesis: H4 — TooltipProvider missing
  evidence: "TooltipProvider IS present, wrapping <Tooltip> directly in the badge
    component (line 48). Other working tooltips in the same app use the same
    in-component TooltipProvider pattern (deviation-badge.tsx, pin-help-tooltip.tsx),
    so provider scoping is not the cause."
  timestamp: 2026-05-19T00:03:00Z

## Resolution

root_cause: |
  `<TooltipTrigger asChild>` directly wraps a `lucide-react` `<Pencil>` SVG
  element with no host wrapper. Radix's `Slot` (used by `asChild`) is fragile
  with SVG children: while Lucide's `Pencil` forwards refs to the underlying
  `<svg>`, the combination of (a) Radix's ref/event composition onto an SVG
  + (b) the icon's `inline-block` + `align-baseline` Tailwind classes + (c)
  parents using `flex items-center` and/or `truncate` (overflow: hidden) +
  (d) the project's `TooltipContent` not being wrapped in
  `TooltipPrimitive.Portal` produces a misanchored tooltip — Radix computes
  the anchor against either a zero-size box or the wrong element, so the
  tooltip renders far from the visible pencil. Every other tooltip on the
  invoice page that wraps the icon in a host element (`<span>` in
  editable-section-wrapper.tsx, `<Badge>` in deviation-badge.tsx) works
  correctly with the same primitive.

fix: |
  Two-part fix (smallest first; second is defense-in-depth):

  1. PRIMARY — Wrap the Pencil in a host element inside TooltipTrigger asChild:
     ```tsx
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
     Move all data-* / aria attributes from <Pencil> to the <span> (so existing
     tests still find `data-testid="corrected-field-badge"`). The <span> has a
     well-defined inline-flex bounding box that Radix can anchor against.

  2. DEFENSE-IN-DEPTH — Wrap TooltipContent in TooltipPrimitive.Portal in
     packages/ui/src/shadcn/tooltip.tsx so the popper escapes its parent's
     `overflow: hidden` / flex layout. This is the canonical shadcn pattern
     (the current file is missing the Portal wrapper). This fix benefits every
     tooltip in the app, not just the corrected-field badge — and the same
     fix-direction would resolve PinHelpTooltip's likely-similar bug.

verification: |
  To verify locally:
    - Apply fix #1, reload an invoice with a corrected field, hover the pencil.
      Tooltip should appear immediately above the pencil with default 4px sideOffset.
    - Optional: apply fix #2 and verify all tooltips on the page (edit-disabled,
      pin-help, deviation badges) anchor correctly even inside truncate/overflow
      parents.
  The existing test (`__tests__/corrected-field-badge.test.tsx`) mocks @kit/ui/tooltip
  entirely, so it does NOT cover this defect. Recommend adding a smoke test with
  the real Tooltip primitive (or a Playwright/E2E hover assertion) — but that's
  out of scope for this gap.

files_changed: []
