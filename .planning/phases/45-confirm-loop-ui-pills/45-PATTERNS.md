# Phase 45: Confirm Loop + UI Pills — Pattern Map

**Mapped:** 2026-05-02
**Files analyzed:** 7 (1 new component, 1 new component test, 1 modified server action, 2 modified renderers, 1 modified projection, 1 modified detail page)
**Analogs found:** 7 / 7

## File Classification

| New/Modified File | Role | Data Flow | Closest Analog | Match Quality |
|-------------------|------|-----------|----------------|---------------|
| `apps/web/app/home/[account]/shipments/_components/po-link-status-pill.tsx` | component (new) | request-response (presentational) | `apps/web/app/home/[account]/shipments/_components/shipment-table.tsx` (Badge usage at lines 140–147, 157–159) | role-match (small wrapper around `@kit/ui/badge`) |
| `apps/web/app/home/[account]/shipments/_components/__tests__/po-link-status-pill.test.tsx` | test (new) | request-response | `apps/web/app/home/[account]/rate-cards/_components/__tests__/currency-display.test.tsx` (Vitest + RTL harness) | role-match |
| `apps/web/app/home/[account]/shipments/_lib/server/upload-actions.ts` (modify) | server-action / controller | CRUD (insert/update) | The same file's existing `'create'` branch (lines 840–950) and `'update'` branch (lines 952–1028) | exact (in-file analog) |
| `apps/web/app/home/[account]/shipments/_components/shipment-table.tsx` (modify) | component | request-response (cell render) | Self — line 122 PO cell, replace with D-03 pattern | exact |
| `apps/web/app/home/[account]/shipments/[shipmentId]/_components/shipment-detail-header.tsx` (modify) | component | request-response | Self — line 58, header card "PO Number" row | exact |
| `apps/web/app/home/[account]/shipments/[shipmentId]/page.tsx` (modify) | page | request-response | Self — line 84 title prop, line 117 breadcrumb fallback | exact |
| `apps/web/app/home/[account]/shipments/_lib/server/shipment-queries.ts` (modify) | service / query | CRUD (read) | Self — lines 13–29 interface, line 182 projection, lines 237–253 / 267–283 mappers | exact |
| `apps/web/app/home/[account]/shipments/_lib/server/__tests__/upload-actions.po-optional.test.ts` (extend) | test | CRUD | Self — Tests K/L/M (lines 690–773) confirmTemplateImport harness | exact |

---

## Pattern Assignments

### `po-link-status-pill.tsx` (component, presentational)

**Analog:** `shipment-table.tsx` (Badge variant mapping pattern + status-driven variant switch)

**Imports pattern** (mirror shipment-table.tsx:1–22 minus table primitives):
```tsx
'use client';

import { Badge } from '@kit/ui/badge';
import type { Database } from '@kit/supabase/database';
```

**Variant-map pattern** (mirrors `shipment-table.tsx:37–47` `STATUS_VARIANTS`):
```tsx
// shipment-table.tsx lines 37–47 (model):
const STATUS_VARIANTS: Record<string, 'default' | 'destructive' | 'secondary' | 'outline'> = {
  created: 'default',
  // ...
  cancelled: 'destructive',
};
```
Apply same shape for the new pill mapping `'no_po' | 'unmatched' → secondary | warning`.

**Badge variants confirmed available** (`packages/ui/src/shadcn/badge.tsx:11–18`):
- `secondary` — grey (closest to spec) — chosen for `no_po` per D-01.
- `warning` — `border-orange-500/50 text-orange-600 dark:text-orange-400 bg-orange-500/10` — exact spec amber for `unmatched`.

**Render pattern (D-01/D-03):**
```tsx
type Status = Database['public']['Enums']['shipment_po_link_status'];

interface PoLinkStatusPillProps {
  status: Status;
  rawPoReference?: string | null;
  className?: string;
}

export function PoLinkStatusPill({ status, rawPoReference, className }: PoLinkStatusPillProps) {
  if (status === 'matched') return null;
  if (status === 'no_po') {
    return <Badge variant="secondary" className={className} data-test="po-link-pill-no-po">No PO</Badge>;
  }
  // unmatched
  return (
    <span className="inline-flex items-center" data-test="po-link-pill-unmatched">
      <Badge variant="warning" className={className}>Unmatched</Badge>
      {rawPoReference ? (
        <span className="ml-2 font-mono text-xs text-muted-foreground">{rawPoReference}</span>
      ) : null}
    </span>
  );
}
```

**Conventions to follow:**
- `'use client'` directive (component is presentational + lives under `_components/`).
- No i18n (D-02) — labels hardcoded English. Do NOT introduce `<Trans>` for this phase.
- `data-test` attributes per `packages/ui/AGENTS.md` testing-attributes guidance.
- Type the `status` prop from `Database['public']['Enums']['shipment_po_link_status']` (not a hand-rolled union).

---

### `po-link-status-pill.test.tsx` (component test)

**Analog:** `apps/web/app/home/[account]/rate-cards/_components/__tests__/currency-display.test.tsx`

**Imports pattern** (lines 1–3):
```tsx
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import React from 'react';
```

**Test cases (D-19):**
- `status='unmatched'` + `rawPoReference='LOV-X'` → renders Badge text "Unmatched" and `LOV-X` visible. Assert via `screen.getByText`.
- `status='no_po'` → renders Badge text "No PO".
- `status='matched'` → component returns null. Assert via `container.firstChild === null`.
- `status='unmatched'` + `rawPoReference=null` → renders Badge "Unmatched" with NO mono span (assert `screen.queryByText` returns null for any non-Badge sibling).

---

### `upload-actions.ts` confirm-loop branch (server action, CRUD)

**Analog (in-file):** existing `'create'` branch (lines 840–950) and `'update'` branch (lines 952–1028).

**Existing placeholder to REPLACE** (lines 829–835):
```ts
if (row.status === 'no_po' || row.status === 'unmatched') {
  logger.info(
    { ...ctx, poNumber: row.poNumber, status: row.status },
    'Phase 45 will implement the upsert path; row counted but not persisted.',
  );
  continue;
}
```

**Insert-path pattern (D-05) — direct insert (does NOT use `createShipment` helper):**
Mirror the create-branch milestone-field application loop (lines 862–869):
```ts
// D-05: insert path when row.shipmentId is null/undefined
const cf = row.createFields ?? {};
const milestoneFields: Record<string, string | null> = {};
for (const col of TEMPLATE_COLUMNS) {
  if (col.key === 'po_number') continue;
  if (cf[col.key] !== undefined && cf[col.key] !== null) {
    milestoneFields[col.key] = cf[col.key]!;
  }
}

const { data: inserted, error: insertError } = await client
  .from('shipments')
  .insert({
    account_id: accountId,
    po_number: null,
    po_link_status: row.status,                    // 'no_po' | 'unmatched'
    raw_po_reference: row.rawPoReference ?? null,
    order_placement_date: row.orderPlacementDate ?? todayIso,
    status: 'created',
    phase: 'origin',
    is_at_risk: false,
    created_by: user.id,
    updated_by: user.id,
    ...milestoneFields,
  })
  .select('id')
  .single();

if (insertError || !inserted) {
  logger.error({ ...ctx, status: row.status, error: insertError }, 'Failed to insert no_po/unmatched shipment');
  continue;
}

totalCreatedCount += 1;
updatedShipmentIds.push(inserted.id);
```

**Update-path pattern (D-06) — direct update on `row.shipmentId`:**
Mirror the existing `'update'` branch's `.update().eq('id', shipmentId).eq('account_id', accountId)` pattern (lines 962–967, used again ~line 1029):
```ts
// D-06: update path when row.shipmentId is populated (Phase 44 dedup hit)
if (row.shipmentId) {
  const cf = row.createFields ?? {}; // or row.changes shape — implementer's call
  const milestoneFields: Record<string, string | null> = {};
  for (const col of TEMPLATE_COLUMNS) {
    if (col.key === 'po_number') continue;
    if (cf[col.key] !== undefined && cf[col.key] !== null) {
      milestoneFields[col.key] = cf[col.key]!;
    }
  }

  const { error: updateError } = await client
    .from('shipments')
    .update({
      po_number: null,                              // explicit overwrite per D-06
      po_link_status: row.status,
      raw_po_reference: row.rawPoReference ?? null,
      updated_by: user.id,
      ...milestoneFields,
    })
    .eq('id', row.shipmentId)
    .eq('account_id', accountId);

  if (updateError) {
    logger.error({ ...ctx, shipmentId: row.shipmentId, error: updateError }, 'Failed to update no_po/unmatched shipment');
    continue;
  }

  totalUpdatedCount += 1;
  updatedShipmentIds.push(row.shipmentId);
  continue;
}
```

**Counting pattern** (mirror create branch lines 939–940):
- Insert path → `totalCreatedCount += 1`, `updatedShipmentIds.push(inserted.id)`.
- Update path → `totalUpdatedCount += 1`, `updatedShipmentIds.push(row.shipmentId)`.

**Logger pattern (uniform with file)** — `{ ...ctx, status: row.status, error }` per existing convention (lines 854–857, 887–890).

**Do NOT call:**
- `createShipment` (D-05 explicit — has duplicate-PO check + non-null poNumber requirement).
- `recalculateShipmentRisk` (D-05 explicit — milestone gaps would produce noise).
- New audit-log inserts unless the `'create'` branch does so explicitly (it does not — relies on DB-level handling; D-08 inherits same).
- `po_shipment_links` upsert (no PO matched).

**Branch ordering (D-04):** new branch goes BEFORE `'create'` and `'update'` branches.

---

### `shipment-table.tsx` PO cell (component, modification)

**Analog (in-file):** line 122 current cell.

**Replacement pattern (D-03/D-10):**
Replace:
```tsx
<TableCell className="font-medium">{shipment.po_number}</TableCell>
```
With (single ternary mirrored at Detail D-13):
```tsx
<TableCell className="font-medium">
  {shipment.po_link_status === 'matched'
    ? shipment.po_number
    : <PoLinkStatusPill status={shipment.po_link_status} rawPoReference={shipment.raw_po_reference} />}
</TableCell>
```

**Import addition:**
```tsx
import { PoLinkStatusPill } from './po-link-status-pill';
```

---

### `shipment-detail-header.tsx` PO row (component, modification)

**Analog (in-file):** lines 53–59 PO Number block.

**Replacement pattern (D-13):** keep the `<p className="mb-0.5 text-xs ...">PO Number</p>` label; replace line 58 with the D-03 ternary:
```tsx
<div>
  <p className="mb-0.5 text-xs font-medium uppercase tracking-wide text-gray-500">
    PO Number
  </p>
  {shipment.po_link_status === 'matched' || shipment.po_number ? (
    <p className="text-2xl font-bold text-foreground">{shipment.po_number}</p>
  ) : (
    <PoLinkStatusPill status={shipment.po_link_status} rawPoReference={shipment.raw_po_reference} />
  )}
</div>
```

**Type widening:** `ShipmentDetail` already comes from `Tables<'shipments'>` via `select('*')` (D-14) — no projection change needed; the new fields are inherited automatically.

---

### `[shipmentId]/page.tsx` title (page, modification)

**Analog (in-file):** line 117 breadcrumb pattern `shipment.shipment_number || shipment.po_number`.

**Replacement pattern (D-12):** mirror breadcrumb fallback for the `title` prop at line 84:
```tsx
title={
  shipment.po_link_status === 'matched' || shipment.po_number
    ? `PO ${shipment.po_number}`
    : `Shipment ${shipment.shipment_number ?? '(no reference)'}`
}
```

---

### `shipment-queries.ts` projection + interface (service / query, modification)

**Analog (in-file):** `ShipmentListItem` interface (lines 13–29), select string (line 182), mappers (lines 237–253 + 267–283).

**Interface widening (D-16) — line 13–29 block:**
```ts
export interface ShipmentListItem {
  id: string;
  po_number: string | null;
  // NEW (D-16):
  po_link_status: Database['public']['Enums']['shipment_po_link_status'];
  raw_po_reference: string | null;
  shipment_number: string | null;
  // ...rest unchanged
}
```
Note: file currently does `import { Tables } from '@kit/supabase/database'` (line 2). Add `Database` to that import:
```ts
import { Tables, Database } from '@kit/supabase/database';
```

**Projection extension (D-15) — line 182:**
Append `, po_link_status, raw_po_reference` at end of select string for minimal diff:
```ts
.select(
  'id, po_number, shipment_number, container_number, destination_location, phase, eta, etd, target_delivery_date, is_at_risk, risk_reason, status, order_placement_date, master_bill_id, po_link_status, raw_po_reference',
  { count: 'exact' },
)
```

**Mapper threading (D-16) — both `.map()` calls at lines 237–253 and 267–283:**
Add two lines at the same position in each mapper:
```ts
items = (data ?? []).map(s => ({
  id: s.id,
  po_number: s.po_number,
  po_link_status: s.po_link_status,
  raw_po_reference: s.raw_po_reference,
  // ...rest unchanged
}));
```

---

### `upload-actions.po-optional.test.ts` extension (test)

**Analog (in-file):** Tests K/L/M at lines 690–773 — confirmTemplateImport harness with `shipmentsMutations` tracker.

**Existing mock infra to reuse:**
- `createMockClient` (lines 179–223) — already tracks `update` / `insert` / `upsert` mutations on `shipments` via the `shipmentsMutations` array (lines 187, 201, 211).
- `buildRow` helper (lines 673–688) — already supports `status: 'no_po' | 'unmatched'`, `shipmentId`, `poNumber`, `rawPoReference`.
- `notifyUploadOutcomeMock` already mocked (lines 64–71) — new tests don't need to assert notifier (D-09: unchanged).

**Mock harness gap to close:** the current `insert(_payload)` and `update(_payload)` mocks (lines 186–209) discard the payload. To support D-18 assertions (`{ po_number: null, po_link_status, raw_po_reference }`), extend the tracker to capture payload args:

```ts
// Replace lines 114 + 187/201/211 — capture payload alongside op
const shipmentsMutations: Array<{ op: 'update' | 'insert' | 'upsert'; payload: unknown }> = [];

// In mock client:
update(payload: unknown) {
  if (table === 'shipments') {
    shipmentsMutations.push({ op: 'update', payload });
  }
  // For D-05 insert path, .select('id').single() must resolve a row.
  // Add a select+single chain to the insert builder:
  const updateChain = {
    eq() { return updateChain; },
    then(resolve: (v: { error: null }) => void) { return resolve({ error: null }); },
  };
  return updateChain;
},
insert(payload: unknown) {
  if (table === 'shipments') {
    shipmentsMutations.push({ op: 'insert', payload });
  }
  // D-05: code calls .insert(...).select('id').single() — return a chain
  // that resolves a synthetic id.
  return {
    select() { return { single: async () => ({ data: { id: 'new-shipment-id' }, error: null }) }; },
    then(resolve: (v: { error: null }) => void) { return resolve({ error: null }); },
  };
},
```

**New tests to add (D-18) — append to the existing `describe(...)` block:**
```ts
// Test N — no_po insert
it('inserts a no_po row with po_number=null, po_link_status=no_po, raw_po_reference=null', async () => {
  const result = await confirmTemplateImport({
    accountId: ACCOUNT_A,
    accountSlug: 'acme-lsp',
    fileName: 'phase45-no-po.csv',
    rows: [buildRow({ status: 'no_po' })],
  } as never);

  const inserts = shipmentsMutations.filter(m => m.op === 'insert');
  expect(inserts).toHaveLength(1);
  expect(inserts[0]!.payload).toMatchObject({
    account_id: ACCOUNT_A,
    po_number: null,
    po_link_status: 'no_po',
    raw_po_reference: null,
  });
  expect(result.createdCount).toBe(1);
});

// Test O — unmatched insert with rawPoReference
it('inserts an unmatched row with raw_po_reference verbatim', async () => {
  await confirmTemplateImport({
    accountId: ACCOUNT_A,
    accountSlug: 'acme-lsp',
    fileName: 'phase45-unmatched.csv',
    rows: [buildRow({ status: 'unmatched', poNumber: 'LOV-999', rawPoReference: 'LOV-999' })],
  } as never);

  const inserts = shipmentsMutations.filter(m => m.op === 'insert');
  expect(inserts[0]!.payload).toMatchObject({
    po_number: null,
    po_link_status: 'unmatched',
    raw_po_reference: 'LOV-999',
  });
});

// Test P — no_po update when shipmentId is set
it('updates an existing shipment for a no_po row when shipmentId is set', async () => {
  const SHIP_ID = '55555555-5555-5555-5555-555555555555';
  const result = await confirmTemplateImport({
    accountId: ACCOUNT_A,
    accountSlug: 'acme-lsp',
    fileName: 'phase45-no-po-update.csv',
    rows: [buildRow({ status: 'no_po', shipmentId: SHIP_ID })],
  } as never);

  const updates = shipmentsMutations.filter(m => m.op === 'update');
  expect(updates).toHaveLength(1);
  expect(updates[0]!.payload).toMatchObject({
    po_number: null,
    po_link_status: 'no_po',
    raw_po_reference: null,
  });
  expect(result.updatedCount).toBe(1);
});

// Test Q — unmatched update threads raw_po_reference
it('updates an existing shipment for an unmatched row with raw_po_reference', async () => {
  const SHIP_ID = '66666666-6666-6666-6666-666666666666';
  await confirmTemplateImport({
    accountId: ACCOUNT_A,
    accountSlug: 'acme-lsp',
    fileName: 'phase45-unmatched-update.csv',
    rows: [buildRow({
      status: 'unmatched', shipmentId: SHIP_ID,
      poNumber: 'LOV-999', rawPoReference: 'LOV-999',
    })],
  } as never);

  const updates = shipmentsMutations.filter(m => m.op === 'update');
  expect(updates[0]!.payload).toMatchObject({
    po_link_status: 'unmatched',
    raw_po_reference: 'LOV-999',
  });
});

// Test R — D-07 regression: matched/create row does NOT explicitly set po_link_status
it('does not explicitly set po_link_status on matched/create rows (relies on DB default)', async () => {
  // The 'create' branch calls createShipment (mocked) — assert it's called WITHOUT po_link_status.
  // (Implementation: spy on createShipmentMock from '../shipment-mutations' and assert call args.)
  // ...
});
```

---

## Shared Patterns

### Component import convention
**Source:** `packages/ui/AGENTS.md`
**Apply to:** `po-link-status-pill.tsx`, all modified renderers
- Import via `@kit/ui/badge`, `@kit/ui/cn`, etc. (never relative paths into the package).
- Add `data-test="..."` on every interactive/asserting element.
- Use `cn()` if combining classes; raw `className` is fine for single-class cases.

### Conditional rendering
**Source:** `CLAUDE.md` "Conditional Rendering" section + existing usage
**Apply to:** caller sites (table cell, detail header)
- Plain ternary is acceptable here since both branches are tiny and type-narrow nicely; `<If>` is not required.
- Pill itself returns `null` for `'matched'` (D-01) — caller's ternary is the layer that gates the alternative branch render.

### Server-action error handling
**Source:** `upload-actions.ts` lines 854–857, 887–890, 916–926
**Apply to:** new `'no_po' | 'unmatched'` branch
- `try`/error-pattern via Supabase `{ data, error }` destructure (NOT try/catch around the await — file convention).
- Log via `logger.error({ ...ctx, status, error }, '...')` then `continue` to next row.
- `ctx` is built once at the top of `confirmTemplateImport` (line 784) — reuse it.

### Test mock harness
**Source:** `upload-actions.po-optional.test.ts` lines 17–227
**Apply to:** Phase 45 confirm-loop tests (D-18)
- Append to existing file (D-18 / Claude's discretion — implementer can put new tests in same file).
- Reuse `buildRow`, `resetDb`, `notifyUploadOutcomeMock`, `createMockClient`.
- Extend the `insert`/`update` mocks to capture `payload` and to support `.select('id').single()` chain for the D-05 insert path.

### Type derivation from generated schema
**Source:** `apps/web/lib/database.types.ts` (line 18065 — `shipment_po_link_status` enum)
**Apply to:** `PoLinkStatusPill` props, `ShipmentListItem` interface
- Always derive: `Database['public']['Enums']['shipment_po_link_status']` or `Tables<'shipments'>['po_link_status']`.
- Never hand-roll `'matched' | 'unmatched' | 'no_po'`.

---

## No Analog Found

None — every Phase 45 file has a strong in-codebase analog (mostly in-file).

---

## Metadata

**Analog search scope:**
- `apps/web/app/home/[account]/shipments/_components/`
- `apps/web/app/home/[account]/shipments/_lib/server/`
- `apps/web/app/home/[account]/shipments/[shipmentId]/`
- `packages/ui/src/shadcn/badge.tsx`
- `apps/web/app/home/[account]/**/__tests__/*.test.tsx` (component test conventions)

**Files scanned:** 8 source files + 2 test files + 1 UI primitive + 2 AGENTS.md

**Pattern extraction date:** 2026-05-02
