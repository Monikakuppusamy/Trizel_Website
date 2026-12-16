---
phase: 25-ai-assisted-extraction
plan: 01
subsystem: purchase-orders/extraction
tags: [excel-parsing, sheetjs, server-action, confidence-scoring, zod]
dependency_graph:
  requires: [24-data-model-storage]
  provides: [po-parser, extraction-schemas, extraction-server-action]
  affects: [purchase-orders/review-screen]
tech_stack:
  added: []
  patterns: [sheetjs-cell-mapping, label-scanning, completeness-confidence]
key_files:
  created:
    - apps/web/app/home/[account]/purchase-orders/_lib/server/po-parser.ts
    - apps/web/supabase/migrations/20260328214331_create_purchase_orders.sql
  modified:
    - apps/web/app/home/[account]/purchase-orders/_lib/po-schemas.ts
    - apps/web/app/home/[account]/purchase-orders/_lib/server/po-actions.ts
    - apps/web/lib/database.types.ts
    - packages/supabase/src/database.types.ts
decisions:
  - "Used label-scanning over fixed cell addresses — tolerates minor template variations across Lovisa regions"
  - "LOV prefix regex (/^LOV\\d+$/i) as confidence discriminator for poNumber field"
  - "3-consecutive-empty-row stop condition for line item iteration — handles trailing whitespace rows"
  - "detectPoType uses keyword list (local pick warehouse cities) defaulting to ex_china"
  - "Populated empty migration file and applied directly to local DB — migration was tracked but file was 0 bytes"
metrics:
  duration_minutes: 25
  completed_date: "2026-03-29"
  tasks_completed: 3
  files_changed: 6
---

# Phase 25 Plan 01: Excel Parser and Extraction Server Action Summary

SheetJS label-scanning parser for Lovisa PO Excel files with completeness-based confidence scoring, backed by a server action that orchestrates storage download, parsing, draft PO header update, and line item batch insert.

## What Was Built

### Task 0: Database Types Generation
- Populated the empty migration file (`20260328214331_create_purchase_orders.sql`) with SQL from the 4 PO schema files (71-permissions, 70-core, 72-rls, 73-storage)
- Applied migration directly to local Supabase — tables `purchase_orders` and `purchase_order_line_items` now exist
- Regenerated TypeScript types in both `apps/web/lib/database.types.ts` and `packages/supabase/src/database.types.ts`
- Removed the `as any` cast from `createDraftPurchaseOrder` — Supabase client now properly typed

### Task 1: Extraction Schemas (`po-schemas.ts`)
Added 7 new exports while preserving existing `UploadPurchaseOrderSchema` and `PurchaseOrderListItem`:
- `FieldConfidence` — `'high' | 'low'` type alias
- `ConfidenceMap` — `Record<string, FieldConfidence>` for per-field scores
- `ExtractedPoHeaderSchema` — 6 nullable header fields (poNumber, revision, storeName, storeNumber, country, poType)
- `ExtractedLineItemSchema` — 10 line item fields with nullable values + required sortOrder
- `ExtractionResultSchema` — combined result with success flag, header, lineItems, headerConfidence, lineItemConfidence, errors
- `ExtractPurchaseOrderSchema` — server action input (purchaseOrderId + accountId UUIDs)
- `SavePurchaseOrderSchema` — review screen save action (Plan 02) with required poNumber override

### Task 2: Excel Parser (`po-parser.ts`) and Server Action (`po-actions.ts`)

**`parsePoExcelFile(buffer: Buffer): ExtractionResult`** — pure function, no side effects:
- Reads workbook with `XLSX.read(buffer, { type: 'buffer' })`
- Header extraction via label-scanning: scans first 20 rows, matches cells against regex patterns for PO#, Revision, Store Name, Store Number, Country, then reads adjacent cell for value
- LOV prefix detection: cells starting with `LOV\d+` pattern are treated as PO number values directly
- PO type detection: keyword list for local pick warehouses (Columbus, Derrimut, Johannesburg, Wroclaw, etc.), defaults to `ex_china`
- Line item header row detection: scans all rows for one containing both "Description" and "Qty" columns
- Column mapping: maps 8 columns (lovisaItemNo, supplierItemNo, description, qty, pickWarehouse, supplier, pricePerUnit, totalPrice) by header cell content
- Section header detection: rows with description text but no qty treated as section headers, captured as `currentSection` for subsequent items
- Stop condition: 3 consecutive empty rows ends iteration
- Confidence scoring: `scoreHeaderField` validates LOV prefix for poNumber; `scoreLineItemField` validates types and sign

**`extractPurchaseOrder` server action** — orchestration layer:
1. Fetches PO record to get `raw_file_url`
2. Downloads file from `po-documents` storage bucket via `.download()`
3. Converts Blob to Buffer, calls `parsePoExcelFile`
4. If extraction succeeded with poNumber: updates draft PO header (`po_number`, `revision`, `store_name`, etc.)
5. Batch-inserts line items into `purchase_order_line_items`
6. Returns `{ success: true, extraction: result }` — full result available for review screen

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] Empty migration file prevented type generation**
- **Found during:** Task 0
- **Issue:** Migration file `20260328214331_create_purchase_orders.sql` was 0 bytes — tracked as applied but never actually populated. Tables didn't exist, types couldn't be generated.
- **Fix:** Populated migration file with SQL from schema files 70-73, applied directly to local database via psql, regenerated types
- **Files modified:** `apps/web/supabase/migrations/20260328214331_create_purchase_orders.sql`
- **Commit:** 0cd0e18f

## Known Stubs

None — all connections are wired:
- Parser returns real ExtractionResult from actual Excel parsing
- Server action writes to real database tables
- Confidence scoring is functional, not placeholder

## Self-Check: PASSED

Files created/modified:
- [x] `apps/web/app/home/[account]/purchase-orders/_lib/server/po-parser.ts` — created
- [x] `apps/web/app/home/[account]/purchase-orders/_lib/server/po-actions.ts` — modified
- [x] `apps/web/app/home/[account]/purchase-orders/_lib/po-schemas.ts` — modified
- [x] `apps/web/supabase/migrations/20260328214331_create_purchase_orders.sql` — populated

Commits:
- [x] 0cd0e18f — chore(25-01): generate database types for PO tables
- [x] eb419790 — feat(25-01): define extraction schemas and types in po-schemas.ts
- [x] 28b98bce — feat(25-01): build Excel parser and extraction server action
