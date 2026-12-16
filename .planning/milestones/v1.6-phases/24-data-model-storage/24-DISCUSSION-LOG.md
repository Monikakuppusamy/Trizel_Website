# Phase 24: Data Model & Storage - Discussion Log

> **Audit trail only.** Do not use as input to planning, research, or execution agents.
> Decisions are captured in CONTEXT.md — this log preserves the alternatives considered.

**Date:** 2026-03-28
**Phase:** 24-data-model-storage
**Areas discussed:** Navigation placement, Upload & list UX, Storage bucket design, Schema field details

---

## Navigation Placement

| Option | Description | Selected |
|--------|-------------|----------|
| Top-level sidebar item | Own route at /home/[account]/purchase-orders/ — same level as Shipments, Invoices | ✓ |
| Nested under Shipments | Sub-route under /home/[account]/shipments/purchase-orders/ | |
| You decide | Claude picks based on codebase patterns | |

**User's choice:** Top-level sidebar item
**Notes:** POs are a distinct domain entity, warranting their own top-level route.

---

### Visibility

| Option | Description | Selected |
|--------|-------------|----------|
| All team members | Anyone can see POs, upload restricted to Owner/Admin | ✓ |
| Owner/Admin only | Only Owner and Admin roles see POs | |

**User's choice:** All team members
**Notes:** Consistent with shipment list visibility pattern.

---

### LSP Access

| Option | Description | Selected |
|--------|-------------|----------|
| Customer accounts only for now | LSP portal doesn't need PO list in Phase 24 | ✓ |
| Both customer and LSP | LSP can see POs linked to their shipments (read-only) | |

**User's choice:** Customer accounts only for now

---

### Sidebar Order

| Option | Description | Selected |
|--------|-------------|----------|
| Right after Shipments | Dashboard > Shipments > Purchase Orders | |
| Before Shipments | Dashboard > Purchase Orders > Shipments | ✓ |

**User's choice:** Before Shipments
**Notes:** Reflects chronological workflow — POs are created before shipments.

---

## Upload & List UX

### Upload Flow

| Option | Description | Selected |
|--------|-------------|----------|
| Button + dialog on list page | Upload button opens dialog/sheet with file drop zone | ✓ |
| Dedicated upload page | Separate /purchase-orders/upload route | |

**User's choice:** Button + dialog on list page
**Notes:** Simpler for Phase 24, no separate route needed.

---

### List Columns

| Option | Description | Selected |
|--------|-------------|----------|
| Minimal: PO#, Store, Country, Status, Date | Matches DATA-04 exactly | |
| Richer: add PO Type and Line Item Count | More context at a glance | ✓ |

**User's choice:** Richer — add PO Type and Line Item Count

---

### Post-Upload Behavior

| Option | Description | Selected |
|--------|-------------|----------|
| Create Draft PO with filename only | Upload stores file, creates Draft record | ✓ |
| Require manual PO# and store entry | User enters fields before saving | |

**User's choice:** Create Draft PO with filename only
**Notes:** Phase 25 handles extraction and field population.

---

### Multi-File Upload

| Option | Description | Selected |
|--------|-------------|----------|
| One file at a time | Single file upload | |
| Multiple files | Multiple Excel files in one upload session | ✓ |

**User's choice:** Multiple files allowed in one upload session
**Notes:** Each file creates one Draft PO record in Phase 24. Multi-PO parsing within a single file is Phase 25 work. User explicitly confirmed: "One Draft PO record per file in Phase 24. Parsing to detect multiple POs within a file is Phase 25 work."

---

## Storage Bucket Design

### Bucket Strategy

| Option | Description | Selected |
|--------|-------------|----------|
| New 'po-documents' bucket | Separate bucket with own RLS policies | ✓ |
| Reuse shipment-documents bucket | Add /purchase-orders/ prefix in existing bucket | |

**User's choice:** New 'po-documents' bucket

---

### File Types

| Option | Description | Selected |
|--------|-------------|----------|
| Excel only: .xlsx, .xls | Matches Chris Arthur's confirmed format | ✓ |
| Excel + CSV | Adds .csv flexibility | |

**User's choice:** Excel only (.xlsx, .xls)

---

### File Size Limit

| Option | Description | Selected |
|--------|-------------|----------|
| 10MB | Typical PO Excel < 1MB, gives headroom | ✓ |
| 20MB (match shipment-documents) | Consistency with existing bucket | |

**User's choice:** 10MB

---

## Schema Field Details

### Status Enum

| Option | Description | Selected |
|--------|-------------|----------|
| All statuses now (draft, active, shipped, closed) | Full enum ready for later phases | ✓ |
| Draft only, extend later | Minimalist, requires future migration | |

**User's choice:** All statuses now

---

### PO Type

| Option | Description | Selected |
|--------|-------------|----------|
| Enum: ex_china, local_pick | Database enum enforces valid values | ✓ |
| Text field with check constraint | More flexible, less type-safe | |

**User's choice:** Enum: ex_china, local_pick

---

### Section Field

| Option | Description | Selected |
|--------|-------------|----------|
| Free text | VARCHAR allows any section name | ✓ |
| Enum with known values | Strict but requires migration for new sections | |

**User's choice:** Free text

---

### Uniqueness Constraint

| Option | Description | Selected |
|--------|-------------|----------|
| Unique on (account_id, po_number) | Prevents duplicate PO numbers | |
| Unique on (account_id, po_number, revision) | Allows revisions as separate records | ✓ |
| No unique constraint | Handle dedup in application logic | |

**User's choice:** Unique on (account_id, po_number, revision)
**Notes:** Allows same PO number with different revisions stored as separate records.

---

## Claude's Discretion

- Index design beyond unique constraint and FK indexes
- RLS policy naming and structure
- Dialog component choice (Sheet vs Dialog)
- Empty state design for PO list

## Deferred Ideas

None — discussion stayed within phase scope.
