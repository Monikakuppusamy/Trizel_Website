---
status: diagnosed
trigger: "Phase 50 UAT Test 2 gap — Save/Cancel buttons in Header edit mode overlap content fields (Due Date input)"
created: 2026-05-19T00:00:00Z
updated: 2026-05-19T00:00:00Z
goal: find_root_cause_only
---

## Current Focus

hypothesis: "EditableSectionWrapper renders its action buttons (✏️ in read mode, ✓/✕ in edit mode) as `absolute right-0 top-0` inside a `group relative` div that sits *inside* CardContent. There is no top-padding on the renderEdit form, no right-padding reservation on the wrapper, and no header-row containing the action buttons. The first row of renderEdit (Invoice Number / Invoice Date / Due Date in a 3-col grid) extends edge-to-edge of CardContent, so the absolutely-positioned buttons land directly on top of the right-most input (Due Date)."
test: "Read EditableSectionWrapper layout (line 128–206), verify the wrapper is consumed inline as the only child of CardContent in Header (invoice-detail-view-client.tsx line 1032–1266) and Tax Summary (tax-summary-card.tsx line 171–172). Inspect screenshot to confirm visual overlap."
expecting: "Confirmation that (a) absolute right-0 top-0 anchors to CardContent's inner edge, (b) renderEdit's grid first cell is at top:0 same as buttons, (c) the 3-column grid 3rd column right edge aligns with where buttons render → guaranteed overlap on Due Date."
next_action: "Write diagnosis. Goal=find_root_cause_only — no fix applied."

## Symptoms

expected: |
  In Header edit mode, the Save (✓) and Cancel (✕) icon buttons sit outside the
  form-field area so they do not overlap any input. Visual: action buttons in a
  reserved top-right zone, form inputs render fully visible below them.

actual: |
  Save and Cancel icon buttons render at the top-right of the Invoice Header
  card and visually overlap the right-most input in the first row of the form
  grid — specifically the Due Date field (third column of the 3-column grid).
  Screenshot confirms: ✕ and ✓ icons sit on top of the Due Date input, hiding
  its right portion. Inputs are still clickable/usable but the layout looks
  broken.

errors: "None — purely cosmetic/layout."

reproduction: |
  1. Open an invoice in an editable status (received / validated / discrepancy_found)
     at /home/<account>/invoices/<id>.
  2. Click the pencil ✏️ on the Invoice Header card.
  3. Observe: the ✕ Cancel and ✓ Save icon buttons render at the top-right of
     the card and overlap the Due Date input.

started: |
  Layout bug introduced by Phase 50 (plans 50-05 generic wrapper + 50-06 header
  wiring). The legacy /edit page had its own form layout and didn't use this
  wrapper. Wrapper landed on commit a21fad4e (UAT baseline).

## Eliminated

(none — single hypothesis matched on first pass; evidence in source + screenshot is unambiguous.)

## Evidence

- timestamp: 2026-05-19T00:00:00Z
  checked: |
    apps/web/app/home/[account]/invoices/[id]/_components/editable-section-wrapper.tsx
    line 127–206 (the JSX return body)
  found: |
    Wrapper root is `<div className="group relative" ...>`. Action buttons live
    in a sibling container at line 136:
        `<div className="absolute right-0 top-0 flex items-center gap-1 z-10">`
    No padding-top / margin-top / pt-* / pr-* is applied to either the root or
    the content slot (line 208–211). The content (`renderRead` or `renderEdit`)
    is rendered as a direct child sibling with no spacing.
  implication: |
    The absolute-positioned button group anchors to the *nearest positioned
    ancestor*, which is the wrapper root (`relative`). `right-0 top-0` means
    the buttons hug the inner top-right corner of whatever bounding box the
    wrapper occupies. Because the wrapper is placed directly inside CardContent
    with no padding reservation, the bounding box equals CardContent's inner
    rect — exactly where the form grid renders.

- timestamp: 2026-05-19T00:00:00Z
  checked: |
    apps/web/app/home/[account]/invoices/[id]/_components/invoice-detail-view-client.tsx
    Header section, lines 1026–1267
  found: |
    Structure is:
      <Card>
        <CardHeader><CardTitle>Invoice Header</CardTitle></CardHeader>  ← title only, no action area
        <CardContent>
          <EditableSectionWrapper ...
            renderEdit={(values, setValues) => (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                <div>...Invoice Number...</div>      ← col 1 row 1
                <div>...Invoice Date...</div>        ← col 2 row 1
                <div>...Due Date...</div>            ← col 3 row 1   ◀ overlap victim
                <div>...Vendor Name...</div>
                <div>...Total Amount...</div>
                <div>...Currency...</div>
              </div>
            )}
          />
        </CardContent>
      </Card>

    The grid's first row column 3 (Due Date) sits at the top-right of the
    EditableSectionWrapper's bounding box — exactly the same coordinates as
    the absolutely-positioned action buttons. The CardHeader is reserved for
    the title only; it has no action-button slot.
  implication: |
    Confirmed root cause. The Card design pattern leaves no reserved space for
    section actions — the wrapper is responsible for them, but it places them
    on top of its own content. The 3-column grid makes this most visible
    because column 3 is right-aligned to the card edge; with a 1- or 2-column
    layout the first-row right-most field would still be covered, but with
    fewer columns the visual collision is less dramatic.

- timestamp: 2026-05-19T00:00:00Z
  checked: |
    apps/web/app/home/[account]/invoices/[id]/_components/tax-summary-card.tsx
    Tax Summary structure, lines 152–172
  found: |
    Same pattern:
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <CardTitle>Tax Summary {badge}</CardTitle>
            {getTaxCategoryBadge()}
          </div>
          <CardDescription>...</CardDescription>
        </CardHeader>
        <CardContent>
          <EditableSectionWrapper ... />   ← absolute buttons land on top-right
                                              of CardContent → overlaps the
                                              first content row, which on Tax
                                              Summary read-mode is the "Total
                                              before tax" line per UAT Test 3.
        </CardContent>
      </Card>
  implication: |
    The same bug manifests on every card that wraps EditableSectionWrapper
    inside CardContent (which is all 8 sections, per plan 50-05/06/07). Test 3
    (Tax Summary pencil overlaps "Total before tax") is the exact same root
    cause — it shows up in read mode too because the pencil ✏️ uses the same
    `absolute right-0 top-0` container at wrapper line 136.

- timestamp: 2026-05-19T00:00:00Z
  checked: "Screenshot: /Users/sanjeevkumar/Desktop/invoice_header_button_overlap.png"
  found: |
    Visual confirms: blue ✓ button visibly sits on top of the right portion of
    the Due Date input field; the ✕ Cancel button sits just to its left, also
    overlapping. No top-padding, no reserved zone. The "Invoice Header" title
    is rendered correctly above (in CardHeader), proving CardHeader is not the
    overlap source — the overlap is between EditableSectionWrapper's button
    bar and the form grid's row-1 column-3 cell.
  implication: |
    Visual evidence corroborates code analysis. The fix needs to be in
    EditableSectionWrapper (so it applies uniformly to all 8 sections at once).

## Resolution

root_cause: |
  `EditableSectionWrapper` (apps/web/app/home/[account]/invoices/[id]/_components/editable-section-wrapper.tsx:136)
  renders its action-button group (✏️ in read mode, ✕/✓ in edit mode) as
  `<div className="absolute right-0 top-0 flex items-center gap-1 z-10">`
  inside a `group relative` root that has no top padding and no reserved
  right margin. The wrapper is consumed as the only child of CardContent
  in every editable section (Header and 7 JSONB sections). Because there
  is no reserved zone in either the wrapper's root or the consuming card,
  the absolutely-positioned buttons stack directly on top of whatever is
  in the top-right of the renderEdit / renderRead content — for the Header
  3-column grid that's the Due Date input (column 3, row 1); for the Tax
  Summary card that's the "Total before tax" line. This is a single layout
  defect in EditableSectionWrapper that surfaces on every section.

fix: ""  # find_root_cause_only — no fix applied; plan-phase --gaps will plan it.

verification: ""

files_changed: []
