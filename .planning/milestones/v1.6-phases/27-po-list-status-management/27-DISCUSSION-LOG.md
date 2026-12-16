# Phase 27: PO List & Status Management - Discussion Log

> **Audit trail only.** Do not use as input to planning, research, or execution agents.
> Decisions are captured in CONTEXT.md — this log preserves the alternatives considered.

**Date:** 2026-03-29
**Phase:** 27-po-list-status-management
**Areas discussed:** Status transition UX, Filter & search, Line items display, Audit trail design

---

## Status transition UX

### How should users trigger status transitions?

| Option | Description | Selected |
|--------|-------------|----------|
| Dropdown on status badge | Click badge → dropdown with valid next states. Compact, one click to open, one to transition. | ✓ |
| Dedicated action buttons | Explicit buttons like 'Mark as Shipped', 'Close PO' in toolbar. More visible but takes space. | |
| You decide | Claude picks based on existing layout. | |

**User's choice:** Dropdown on status badge
**Notes:** None

### Should status transitions require a confirmation dialog?

| Option | Description | Selected |
|--------|-------------|----------|
| Yes — simple confirm dialog | Small modal: 'Change status from X to Y?' with Cancel/Confirm. | ✓ |
| No — immediate transition | Click = done. Speed over guardrails for small team. | |
| Only for Close (terminal) | Confirm only closed (terminal). Others immediate. | |

**User's choice:** Yes — simple confirm dialog
**Notes:** None

---

## Filter & search

### Client-side or server-side filtering?

| Option | Description | Selected |
|--------|-------------|----------|
| Client-side | Load all POs once, filter in-browser. Fast for ~250 records. | ✓ |
| Server-side with URL params | Supabase query per filter change. More scalable but overkill. | |
| You decide | Claude picks based on volume. | |

**User's choice:** Client-side
**Notes:** None

### Search bar placement?

| Option | Description | Selected |
|--------|-------------|----------|
| Inline above table | Always-visible in toolbar row next to Upload button. | ✓ |
| Inside filter panel | Inside collapsible panel alongside other filters. | |

**User's choice:** Inline above table
**Notes:** None

---

## Line items display

### Should section headers show summary totals?

| Option | Description | Selected |
|--------|-------------|----------|
| Yes — qty + total price per section | e.g., 'Joinery (12 items, $45,230)'. Useful for PO review. | ✓ |
| No — just section name | Keep simple, user scans rows. | |
| You decide | Claude picks based on available data. | |

**User's choice:** Yes — qty + total price per section
**Notes:** None

### Should line items be editable on detail page?

| Option | Description | Selected |
|--------|-------------|----------|
| Read-only on detail page | Editing on review page only. Clean, audit-safe. | ✓ |
| Inline editing on detail page | Edit qty, price directly. Needs per-field audit tracking. | |

**User's choice:** Read-only on detail page
**Notes:** None

---

## Audit trail design

### Where should audit trail display?

| Option | Description | Selected |
|--------|-------------|----------|
| Collapsible section at bottom | Below line items, collapsed by default. Consistent with documents section pattern. | ✓ |
| Separate tab | Tab bar: Details, Line Items, History. Keeps views separate. | |
| You decide | Claude picks based on layout. | |

**User's choice:** Collapsible section at bottom
**Notes:** None

### What level of edit tracking?

| Option | Description | Selected |
|--------|-------------|----------|
| Header field changes | Track PO number, store, country etc. edits on review page re-save. | ✓ |
| Status changes only | Only status transitions. Simpler. | |
| Full — header + line items | Every field including individual line item edits. High volume. | |

**User's choice:** Header field changes (status + header edits)
**Notes:** Line item edits not individually tracked.

---

## Claude's Discretion

- Column widths and responsive breakpoints for line items table
- Filter panel layout and spacing details
- Audit log entry formatting (timestamp, user display)
- Whether to add "last updated" column to PO list

## Deferred Ideas

None — discussion stayed within phase scope
