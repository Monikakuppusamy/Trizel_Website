---
status: diagnosed
trigger: "Phase 50 UAT Test 3 gap — pencil edit button on JSONB sections (Tax Summary etc.) overlaps with displayed values, specifically the 'Total before tax' amount."
created: 2026-05-19T12:40:51Z
updated: 2026-05-19T12:40:51Z
goal: find_root_cause_only
---

## Current Focus

hypothesis: |
  The EditableSectionWrapper renders its action buttons as `absolute right-0 top-0`
  inside its own `relative` container, which is nested directly inside the card's
  CardContent. The wrapped read-mode content starts immediately at top: 0 of the
  same container with no offset. The first content row of each section is a
  `flex justify-between` layout whose right-side value (e.g. `formatCurrency(...)`)
  sits in the exact pixel region the pencil occupies. Two siblings — pencil at
  `right-0/top-0` (32×32px) and the value at the right edge of the first row —
  collide on the Y axis because the wrapper's content has no top padding/offset
  to keep it clear of the action buttons.
test: read both editable-section-wrapper.tsx and tax-summary-card.tsx, compare layout primitives.
expecting: confirm pencil container has `absolute right-0 top-0` AND first content row right-aligns a value with no top margin.
next_action: write root-cause summary; no fix in diagnose-only mode.

reasoning_checkpoint:
  hypothesis: "EditableSectionWrapper places its action button (pencil) in the top-right absolute region of the same container that wraps the section content. Because the first content row right-aligns a value with no reserved top spacing, the two collide visually."
  confirming_evidence:
    - "editable-section-wrapper.tsx:128-135 — outer `<div className='group relative'>` is the positioning context; the buttons div uses `className='absolute right-0 top-0 flex items-center gap-1 z-10'`."
    - "tax-summary-card.tsx:202-225 — renderRead first row is `<div className='flex justify-between items-center pb-3 border-b ...'>` with a right-side `<div className='text-lg font-semibold dark:text-slate-100'>{formatCurrency(...)}</div>` — value sits at right edge with no top offset."
    - "tax-summary-card.tsx:171-485 — EditableSectionWrapper is the only child of `<CardContent>`; no spacer/padding sits between the wrapper and the first row."
    - "Same pattern exists in voyage-details-card.tsx, exchange-rate-summary.tsx, route-timeline-card.tsx (verified imports and usage)."
    - "Pencil button is 32×32 (h-8 w-8) and first row content (`pb-3 border-b`) provides no top padding."
  falsification_test: "If the pencil sat at `right-0 top-0` of a card-level container (e.g. CardHeader) rather than inside CardContent, it would not overlap content rows. The fact that all 4 JSONB sections wrap content with EditableSectionWrapper *inside* CardContent and all use the same right-aligned first-row pattern confirms this is a wrapper-layout-vs-content-layout collision, not a one-off card bug."
  fix_rationale: "Root cause is positional collision between wrapper's absolute action region and the section's first content row. Any fix must either (a) reserve vertical space at the top of the wrapper content (e.g. `pt-8` on the content div, or push content below the 32px button area), (b) hoist the action UI out of CardContent and into a card-level slot (e.g. the CardHeader title row, similar to how `getTaxCategoryBadge()` already sits in the header), or (c) right-pad the first-row value when an edit action is present. Hover-only opacity-0 on the pencil hides it visually but mouse still passes through, and edit-mode action buttons (Save/Cancel) are NOT opacity-0, so the same primitive collides hard in edit mode — which is exactly what Test 2 reports."
  blind_spots:
    - "Did not load a running browser to measure pixel overlap directly — analysis is static-layout reasoning from the CSS classes. The collision is unambiguous from the markup though."
    - "Did not check whether any parent card-level wrapper applies its own `pt-*` that might mitigate the overlap. Read of tax-summary-card shows no such offset, and the user's screenshot artifact (Test 2) confirms the overlap is real."
    - "Header card (Test 2) wasn't read in full this session, but Phase 50-05 plan and the gap notes both confirm it uses EditableSectionWrapper too, with inputs at the top of the form — same primitive, same collision class."

## Symptoms

expected: "Pencil ✏️ edit button on JSONB sections (Tax Summary etc.) sits outside the section's content (no overlap with displayed values)."
actual: "The pencil overlaps with the 'Total before tax' amount line."
errors: "None — purely visual."
reproduction: |
  Open `/home/<account>/invoices/<id>` for an EDITABLE invoice (status: received,
  validated, or discrepancy_found). Scroll to the Tax Summary card. Observe the
  pencil ✏️ icon in the top-right corner; it visually overlays the right-side
  amount of the first row ("Total Before Tax: $X,XXX.XX").
started: "Discovered during Phase 50 UAT on 2026-05-19. This is the first time the inline-edit pencil has been added to these sections (Plan 50-07)."

## Evidence

- timestamp: 2026-05-19T12:40:51Z
  checked: "editable-section-wrapper.tsx (lines 127-213)"
  found: |
    Outer wrapper: `<div className="group relative" ...>`.
    Button cluster: `<div className="absolute right-0 top-0 flex items-center gap-1 z-10">`
    contains the pencil (`Button variant=ghost size=icon className="h-8 w-8 opacity-0 group-hover:opacity-100 transition-opacity"`) in read mode and the Save (✓) + Cancel (X) buttons (also `h-8 w-8`, NO opacity gate) in edit mode. Both modes occupy the same 32px-tall absolutely-positioned region anchored at the wrapper's top-right corner.
  implication: |
    Anything rendered as the wrapper's child at top:0 right:0 will overlap the
    action buttons. In edit mode the buttons are fully opaque all the time, so
    the collision is permanent — explaining Test 2 (Header inputs overlapped by
    Save/Cancel). In read mode the pencil is `opacity-0 group-hover:opacity-100`,
    but reveals on hover and any time the section is visited — explaining Test 3
    (pencil overlapping "Total Before Tax" amount).

- timestamp: 2026-05-19T12:40:51Z
  checked: "tax-summary-card.tsx (lines 171-225)"
  found: |
    `<CardContent>` contains `<EditableSectionWrapper>` as its only child.
    `renderRead` returns `<div className="space-y-4">` whose first child is the
    Total Before Tax row:
    `<div className="flex justify-between items-center pb-3 border-b dark:border-slate-700">`
    with a label on the left and `<div className="text-lg font-semibold dark:text-slate-100">{formatCurrency(values.total_before_tax, currency)}</div>` on the right. No top padding/margin on the wrapper or the row.
  implication: |
    The right-aligned amount sits at the exact same coordinates the pencil
    occupies (right edge, y≈0). With a 32px-tall pencil at top:0 right:0 and a
    `text-lg` value (~28px line height) at y:0, they overlap. The "Total Before
    Tax" amount happens to be the largest of the right-aligned values, making
    the overlap most visible there — matching the user's verbatim report.

- timestamp: 2026-05-19T12:40:51Z
  checked: "voyage-details-card.tsx, exchange-rate-summary.tsx, route-timeline-card.tsx (Phase 50-07 wrapped sections)"
  found: |
    All three import and use `<EditableSectionWrapper>` the same way: as the
    sole child of `<CardContent>`. Each `renderRead` is content that flows from
    top:0 of that wrapper. The collision pattern is identical to Tax Summary —
    the only reason the user reported Tax specifically is that it has the
    biggest right-aligned amount in the first row.
  implication: |
    Whatever positioning fix lands in EditableSectionWrapper (or its callers)
    will resolve all 4 JSONB sections in one go, not just Tax. Header card
    (Test 2 gap) uses the same primitive but in *edit* mode — which is where
    the action buttons become Save/Cancel and lose the `opacity-0` hover gate,
    making the collision permanent there. Same root cause, two reported
    surfaces (Test 2 = edit mode on Header, Test 3 = read mode on Tax).

- timestamp: 2026-05-19T12:40:51Z
  checked: "UAT gap notes for Test 2 (.planning/phases/50-editable-invoice-detail-fields/50-UAT.md lines 159-173)"
  found: |
    Test 2 gap also points at EditableSectionWrapper as the source: "Layout
    regression in EditableSectionWrapper or the Header section's renderEdit
    wrapper". Header has 6 inputs flowing from top:0 of the wrapper; the
    Save/Cancel pair (fully opaque, h-8 w-8 each, ~72px combined width at
    right:0 top:0) overlays the first input row visually.
  implication: |
    Test 2 and Test 3 share the same root primitive. A single fix to
    EditableSectionWrapper's layout — reserving the top-right corner area
    from content flow (e.g. content `pt-8` or `pr-20 pt-8` on the first row,
    or moving the action UI into a separate header slot) — closes both gaps.

## Resolution

root_cause: |
  EditableSectionWrapper renders its action UI as `absolute right-0 top-0` on a
  `relative` container whose immediate child is the section's content. The
  content has no top offset or top-right reserved area, so the 32×32 pencil (read
  mode) and the 32×32+32×32 Save/Cancel pair (edit mode) sit in the same Y-band
  as the section's first content row. In Tax Summary that first row is the "Total
  Before Tax" line, whose right-aligned `text-lg` amount visually collides with
  the pencil — exactly what the UAT reports.

  This is a wrapper-vs-content layout collision baked into the shared primitive.
  All 4 JSONB sections (Tax, Voyage, Exchange, Route) and the Header section
  consume the same wrapper, so the same defect manifests on every section. The
  only reason the user reported Tax specifically is that Tax's first row has the
  most prominent right-aligned value; the others are right-aligned too and have
  the same collision but with smaller text or sparser values.
fix: ""
verification: ""
files_changed: []
