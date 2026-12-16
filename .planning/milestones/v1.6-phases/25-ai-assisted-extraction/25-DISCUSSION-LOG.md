# Phase 25: AI-Assisted Extraction - Discussion Log

> **Audit trail only.** Do not use as input to planning, research, or execution agents.
> Decisions are captured in CONTEXT.md — this log preserves the alternatives considered.

**Date:** 2026-03-28
**Phase:** 25-ai-assisted-extraction
**Areas discussed:** Extraction Approach, Confidence Scoring, Review Screen Layout, Extraction Failure & Manual Fallback, Draft Update Flow

---

## Extraction Approach

### Q1: Parsing method

| Option | Description | Selected |
|--------|-------------|----------|
| SheetJS cell mapping | Map known cell positions, iterate rows for line items. No AI cost, instant, deterministic. | ✓ |
| AI/LLM extraction | Send Excel content to Claude API for field extraction. Handles template drift. | |
| Hybrid: SheetJS first, AI fallback | Try cell mapping first; fall back to AI if key fields missing. | |

**User's choice:** SheetJS cell mapping
**Notes:** Lovisa template is consistent across all regions — AI is unnecessary overhead.

### Q2: Parse location

| Option | Description | Selected |
|--------|-------------|----------|
| Server-side | Parse in server action after file upload to Storage. Matches EXTR-01. | ✓ |
| Client-side | Parse in browser before upload using SheetJS. | |

**User's choice:** Server-side
**Notes:** EXTR-01 explicitly requires server-side extraction.

### Q3: Extraction trigger

| Option | Description | Selected |
|--------|-------------|----------|
| Auto after upload | File uploads → server action parses → review screen immediately. | ✓ |
| Manual trigger | User uploads file, then clicks 'Extract' to start parsing. | |

**User's choice:** Auto after upload
**Notes:** Seamless flow preferred.

---

## Confidence Scoring

### Q1: Confidence definition

| Option | Description | Selected |
|--------|-------------|----------|
| Completeness-based | High = value found + format valid. Low = empty or unexpected format. | ✓ |
| Three-tier scoring | High/Medium/Low with format validation nuance. | |
| Binary: valid/needs-review | Just flag empty or wrong fields. | |

**User's choice:** Completeness-based
**Notes:** No fake AI scores — honest "did we find a value" approach.

### Q2: Visual highlighting

| Option | Description | Selected |
|--------|-------------|----------|
| Yellow border + icon | Yellow/amber border + warning icon on input field. | ✓ |
| Background color tint | Light yellow background on entire row/field. | |
| Inline badge | Small 'Needs review' badge next to field label. | |

**User's choice:** Yellow border + icon
**Notes:** Matches common form validation patterns.

---

## Review Screen Layout

### Q1: Screen structure

| Option | Description | Selected |
|--------|-------------|----------|
| Split: header form + line items table | Top: editable header fields. Below: editable data table for line items. | ✓ |
| Full form layout | Everything as form fields, line items as cards/accordions. | |
| Side-by-side: Excel preview + form | Left: read-only Excel. Right: extracted fields for editing. | |

**User's choice:** Split: header form + line items table
**Notes:** Clear separation, handles 150+ line items well.

### Q2: Route location

| Option | Description | Selected |
|--------|-------------|----------|
| New route: /purchase-orders/[id]/review | Dedicated page, full screen, bookmarkable. | ✓ |
| Expanded dialog/sheet | Stay in upload dialog. | |
| Inline on list page | Replace list content with review form. | |

**User's choice:** New route
**Notes:** Full screen space needed for large POs.

### Q3: Editing style

| Option | Description | Selected |
|--------|-------------|----------|
| Inline cell editing | Click any cell to edit directly. Spreadsheet-like. | ✓ |
| Row edit mode | Click edit icon to toggle row into edit mode. | |
| You decide | Claude picks based on component library. | |

**User's choice:** Inline cell editing
**Notes:** Fast for reviewing and correcting many fields across 150+ rows.

---

## Extraction Failure & Manual Fallback

### Q1: Failure behavior

| Option | Description | Selected |
|--------|-------------|----------|
| Blank review form with warning | Same review screen, empty fields, warning banner. | ✓ |
| Error dialog with retry/manual choice | Error dialog with 'Try Again' or 'Enter Manually' options. | |
| Partial fill + highlight all | Fill whatever was extracted, flag everything. | |

**User's choice:** Blank review form with warning
**Notes:** Review screen IS the manual entry form — consistent UX.

### Q2: Manual line item entry

| Option | Description | Selected |
|--------|-------------|----------|
| Add row one-by-one | '+ Add Line Item' button appends blank row. | ✓ |
| Bulk add with row count | 'Add N rows' input for batch blank rows. | |
| You decide | Claude picks. | |

**User's choice:** Add row one-by-one
**Notes:** Simple, works with inline editing pattern.

---

## Draft Update Flow

### Q1: Record handling

| Option | Description | Selected |
|--------|-------------|----------|
| Update existing Draft record | Update Draft PO row with real data, insert line items. | ✓ |
| Create new, delete Draft | Fresh PO record, delete the Draft placeholder. | |
| Don't create Draft until after extraction | Refactor Phase 24 flow. | |

**User's choice:** Update existing Draft record
**Notes:** One record through whole lifecycle, preserves audit trail from upload time.

### Q2: Status transition

| Option | Description | Selected |
|--------|-------------|----------|
| Save = Active | 'Save PO' updates status to active immediately. | ✓ |
| Save as Draft, activate later | Two-step: save then explicitly activate. | |
| You decide | Claude picks. | |

**User's choice:** Save = Active
**Notes:** Single-step flow — user has reviewed and confirmed.

---

## Claude's Discretion

- SheetJS cell mapping coordinates
- Table component choice for inline-editable line items
- Form validation rules on review screen
- Loading/progress states during extraction
- Line item delete capability on review screen

## Deferred Ideas

None — discussion stayed within phase scope
