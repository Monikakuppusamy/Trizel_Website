# Phase 45: Confirm Loop + UI Pills — Discussion Log

**Date:** 2026-05-02
**Mode:** discuss (interactive AskUserQuestion)

## Q1: Gray-area selection (multi-select)

**Options presented:**
- Pill component design (Recommended)
- Persistence path for no_po/unmatched (Recommended)
- List + Detail rendering layout (Recommended)
- Select projection + query updates

**User selection:** All four.

## Q2: Pill component design

**Options:**
- New `<PoLinkStatusPill />` wrapper around Badge (Recommended) — preview shown
- Inline Badge usage at each call site
- Extend Badge with new 'muted' variant first

**User selection:** New `<PoLinkStatusPill />` wrapper around Badge.
**Captured as:** D-01, D-02, D-03.

## Q3: Persistence path

**Options:**
- Inline insert in confirmTemplateImport, leave createShipment alone (Recommended)
- Widen CreateShipmentInput to accept null poNumber + new poLinkStatus + rawPoReference
- Add a sibling createUnlinkedShipment helper

**User selection:** Inline insert in confirmTemplateImport.
**Captured as:** D-04, D-05.

## Q4: Matched-flag explicitness

**Options:**
- Rely on the column default (Recommended)
- Write po_link_status='matched' explicitly

**User selection:** Rely on the column default.
**Captured as:** D-07.

## Q5: Update path for shipment_number-matched no_po/unmatched rows

**Options:**
- UPDATE shipments SET po_link_status, raw_po_reference, po_number=NULL, + milestone fields (Recommended)
- Update only po_link_status / raw_po_reference; do NOT clear po_number
- Skip update, only insert (defer update path)

**User selection:** UPDATE with po_number=NULL.
**Captured as:** D-06.

## Q6: List + Detail rendering layout

**Options:**
- Pill + raw on same line, raw in muted mono (Recommended) — preview shown
- Pill on top line, raw on second line — preview shown
- Pill alone in cell, raw in tooltip

**User selection:** Pill + raw on same line, muted mono.
**Captured as:** D-10, D-11.

## Q7: Detail page title + header card

**Options:**
- Title falls back to shipment_number; header card replaces po_number with pill (Recommended) — preview shown
- Title shows pill text inline; header card unchanged
- Replace 'PO Number' label with 'PO Reference' for unlinked rows

**User selection:** Title falls back; header card replaces po_number with pill.
**Captured as:** D-12, D-13.

## Q8: Projection + interface evolution

**Options:**
- Extend list + detail; widen ShipmentListItem; leave hierarchy/lsp/export alone (Recommended)
- Extend everything that reads shipments
- Use select('*') everywhere; drop explicit projections

**User selection:** Extend list + detail only; leave hierarchy/lsp/export alone.
**Captured as:** D-14, D-15, D-16, D-17.

## Deferred ideas raised during discussion

- Pill i18n sweep (D-02 captured as future).
- `raw_po_reference` search on Shipment List (deferred to Phase 46 mapping view).
- Audit-log enhancement for `po_link_status` transitions (researcher to clarify in D-08).
- Hierarchy / MBL / Export / LSP-entity projection extensions (D-17 deferred).

## Claude's discretion items (no user input needed)

- Internal helper variable names in the new confirm-branch.
- Tailwind spacing class for inline raw_po_reference (`ml-1.5` vs `ml-2`).
- Whether `<PoLinkStatusPill />` exposes a `className` prop.
- Test file naming if a third file proves redundant.
