# GSD Spec: v1.6 — PO Intake Module

**Date:** March 28, 2026  
**Author:** Vijay Viswanathan  
**Branch:** `feat/v1.6-po-intake`  
**Source Spec:** Chris Arthur (Lovisa) PO workflow response, 27 Mar 2026  
**Next Tag:** v1.6  

---

## CONTEXT (from /gsd:discuss)

### What We're Building
An Excel-based PO intake flow that allows Lovisa's Property team to upload purchase orders into Trizel. Trizel uses AI-assisted field extraction to parse the structured Excel format (LOV-prefixed POs) and create PO records. These PO records are then available for linking when a shipment is created.

This replaces the current workflow where POs are emailed directly to DSV Kunshan with no system record in Trizel.

### What We Know About Lovisa's PO Format (from Chris Arthur, 27 Mar 2026)

**PO structure:**
- Prefix: `LOV` + sequential number (e.g. `LOV32306`)
- Issued by Lovisa's Property team in Excel AND PDF format
- Consistent template across all regions — no format variation
- Each PO = one store fitout
- 50–150+ line items per PO
- Multiple suppliers per PO (e.g. Chan Iang, Wuxi Longma, Zimmerman, Lintel)

**Key fields in each PO:**
- LOV Ref # (PO number)
- Revision #
- Store name
- Store # 
- Country
- Line items: Lovisa Item No., Supplier Item No., Description, Qty, Pick Warehouse, Supplier, Price per unit, Total price
- Sections: Joinery, Logo/Signage, Lightbox, Tiling, Acrylics, Back of House
- Also includes: Commercial Invoice (HTS codes, unit costs) and Packing List template

**Volume:**
- ~250 POs/year ex-China (primary flow via DSV Kunshan)
- ~50–75 POs/year local picks (Columbus, Derrimut, Johannesburg, Wroclaw) — final mile only, no sea freight leg
- Peak seasons: Sep/Oct (Christmas) and EOFY (Mar/Apr)

### Design Assumptions (pending Chris confirmation)
| # | Assumption | Impact if Wrong |
|---|------------|-----------------|
| A1 | All PO types in scope — both ex-China and local pick POs | May need PO type filter or separate intake flow for local picks |
| A2 | Uploader = Property team (Owner/Admin role) | Permissions config may change if Patryk's team (Chris's logistics team) owns uploads instead |

### How POs Connect to Shipments (existing module)
- Shipment creation already has a mandatory PO Number field (unique per org)
- A PO record must exist in Trizel before (or at the point) a shipment is created
- Shipment trigger = Order Placement Date (confirmed, OQ-3 from Shipment Tracking spec)
- PO Intake module feeds the PO lookup/link step in Workflow 1 of Shipment Tracking

### What Already Exists (Baseline — post v1.5)
- Shipment Tracking module: PO Number field on shipment record (mandatory, unique per org)
- Excel upload precedent: Forwarder milestone template upload (Workflow 2, Shipment Tracking spec)
- Multi-tenant RLS: all data scoped to `account_id`
- Role model: Owner, Admin, Member (Customer org)

---

## TRIZEL CODEBASE PATTERNS (MUST FOLLOW)

### Theme & Colors
- Dark theme always: `#0c0c0c` bg, `#161616` cards, `#2a2a2a` borders
- Use Tailwind semantic classes (`bg-card`, `text-foreground`, `border-border`) — never hardcode hex
- Component library: Shadcn UI (`@kit/ui/*`) — Tailwind CSS v4

### Page Structure Pattern
```tsx
import { getSupabaseServerClient } from '@kit/supabase/server-client';
// Server component fetches data, passes to client component
export default async function Page(props: PageProps) {
  const client = getSupabaseServerClient();
  // fetch + pass as props
}
```

### Server Action Pattern
```tsx
import { enhanceAction } from '@kit/next/actions';
import { z } from 'zod';
export const uploadPurchaseOrder = enhanceAction(
  async (data, user) => { /* ... */ },
  { schema }
);
```

### File Organization Pattern (proposed)
```
apps/web/app/home/[account]/purchase-orders/
├── page.tsx                              # PO list page (NEW)
├── [id]/
│   └── page.tsx                         # PO detail page (NEW)
├── _components/
│   ├── po-upload-form.tsx               # NEW — Excel upload + AI extraction
│   ├── po-list.tsx                      # NEW — list of uploaded POs
│   ├── po-detail.tsx                    # NEW — PO detail with line items
│   └── po-status-badge.tsx             # NEW — status indicator
└── _lib/
    ├── po-actions.ts                    # NEW — server actions
    ├── po-queries.ts                    # NEW — Supabase queries
    └── po-parser.ts                     # NEW — AI extraction logic
```

---

## PROPOSED PHASES

### Phase 1 — Data Model & PO Upload
- `purchase_orders` table (id, account_id, po_number, revision, store_name, store_number, country, po_type [ex-china | local-pick], status, raw_file_url, created_at, updated_at)
- `purchase_order_line_items` table (id, po_id, lovisa_item_no, supplier_item_no, description, qty, pick_warehouse, supplier, price_per_unit, total_price, section)
- RLS policies: Customer org scoped to `account_id`
- Excel file upload to Supabase Storage (raw file retained)
- Basic PO list page (Owner/Admin only)

### Phase 2 — AI-Assisted Field Extraction
- Parse uploaded Excel file server-side
- AI extraction: PO number, revision, store name, store #, country, all line items
- Confidence scoring on extracted fields
- Review/confirm screen before saving to DB
- Handle extraction failures gracefully (manual entry fallback)

### Phase 3 — PO-Shipment Linkage
- Link existing PO records to shipment creation flow
- PO lookup/autocomplete on shipment creation form (by LOV number)
- Validate: one PO can link to multiple shipments (one PO per store, potentially multiple containers)
- PO detail page shows linked shipments

### Phase 4 — PO List & Status Management
- PO status lifecycle: Draft → Active → Shipped → Closed
- Filter/search: by store, country, date range, status, PO type
- PO detail page with full line item view
- Audit trail on status changes

---

## OPEN QUESTIONS (Pre-Build)

| OQ | Question | Owner | Required By |
|----|----------|-------|-------------|
| OQ-1 | Are local pick POs (50–75/yr) in scope for v1.6, or Phase 2? | Chris Arthur | Phase 1 start |**Resolved 30 Mar** — Out of scope for initial release |
| OQ-2 | Who uploads POs — Property team or Patryk (Chris's logistics team)? | Chris Arthur | Phase 1 start | **Resolved 30 Mar** — Patryk (Chris's logistics team) will manage uploads |
| OQ-3 | Can one PO map to multiple shipments (e.g. split across containers)? | Nagi / Chris | Phase 3 start | **Resolved (Phase 26)** — Yes, M:N. Junction table implemented, unique constraint on shipments dropped |
| OQ-4 | What triggers PO status change to "Shipped"? Is it automatic (linked shipment reaches ATD) or manual? | Nagi | Phase 4 start | **Resolved (Phase 27)** — Manual status change via dropdown |
---

## OUT OF SCOPE (v1.6)
- EDI or API integration with Lovisa's source system
- PDF parsing (Excel only for v1.6)
- Supplier management / vendor onboarding from PO data
- PO approval workflow
- Bulk historical PO import (1,370 historical POs from tracing report)

---

## GSD COMMAND TO START

```
/clear
/gsd:map-codebase apps/web
```

Then:
```
/gsd:new-milestone v1.6-po-intake [paste this file content inline]
```

Or if map-codebase already done this session:
```
/gsd:discuss-phase 1 [paste Phase 1 section above]
```
