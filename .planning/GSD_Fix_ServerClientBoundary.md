# GSD Fix: Server/Client Boundary Bug in Shipment Module

## Problem

Next.js 500 error when navigating to `/home/acme-logistics/shipments`. The server-only module `@kit/supabase/server-client` is being pulled into the client bundle.

## Root Cause

**File:** `shipments/_components/shipment-table.tsx` (line 16)

```
import { getBufferStatus } from '../_lib/server/shipment-queries';
```

This is a **value import** (not a type import) from `shipment-queries.ts`, which imports `getSupabaseServerClient` from `@kit/supabase/server-client`. Since `shipment-table.tsx` is a `'use client'` component, the entire `shipment-queries.ts` module (including the server-only import) gets bundled into the client, breaking Next.js's server/client boundary.

## The Invoices Pattern (Reference)

The existing invoices module handles this correctly:
- `invoices/page.tsx` — **Server Component** (no `'use client'`). Calls `getSupabaseServerClient()` directly, fetches data, passes as `initialData` prop.
- `invoices/_components/invoice-dashboard.tsx` — **Client Component** (`'use client'`). Only uses `import type { ... }` from queries. Receives data via props. Uses **server actions** for client-side refetching.
- `invoices/_lib/server/invoice-queries.ts` — Server-only queries. Never imported by client components (only `type` imports allowed).

## Fix (2 files to change)

### Fix 1: `shipments/_components/shipment-table.tsx`

**Current (broken):**
```ts
import type { ShipmentListItem } from '../_lib/server/shipment-queries';
import { getBufferStatus } from '../_lib/server/shipment-queries';
```

**Change to:**
```ts
import type { ShipmentListItem } from '../_lib/server/shipment-queries';
```

Then **move** `getBufferStatus` and `computeBufferDays` functions out of `shipment-queries.ts` into a new **shared utility file** that has NO server imports:

**Create new file:** `shipments/_lib/shipment-utils.ts` (NOT in the `server/` folder)

```ts
// shipments/_lib/shipment-utils.ts
// Pure utility functions — safe for both server and client components.
// NO server-only imports allowed in this file.

/**
 * Compute buffer days: days between target_delivery_date and today.
 * Positive = target is in the future (buffer remaining).
 * Negative = target has already passed.
 */
export function computeBufferDays(targetDate: string | null): number | null {
  if (!targetDate) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const target = new Date(targetDate);
  const diffMs = target.getTime() - today.getTime();
  return Math.floor(diffMs / (1000 * 60 * 60 * 24));
}

/**
 * Classify buffer days into a colour status for the Buffer column.
 * Red ≤ 7 days, Amber 8–14 days, Green 15+ days.
 */
export function getBufferStatus(bufferDays: number | null): 'red' | 'amber' | 'green' | null {
  if (bufferDays === null) return null;
  if (bufferDays <= 7) return 'red';
  if (bufferDays <= 14) return 'amber';
  return 'green';
}
```

Then update the import in `shipment-table.tsx`:
```ts
import { getBufferStatus } from '../_lib/shipment-utils';
```

### Fix 2: `shipments/_lib/server/shipment-queries.ts`

Remove `computeBufferDays` and `getBufferStatus` function definitions (lines ~65-84) from this file since they've moved to `shipment-utils.ts`.

Update the internal usage within `shipment-queries.ts` to import from the new location:
```ts
import { computeBufferDays, getBufferStatus } from '../shipment-utils';
```

This keeps the query functions working (they use `computeBufferDays` internally to compute `buffer_days` on each row) while ensuring the utility functions are importable from client components.

## Verification

After the fix:
1. `pnpm dev` should compile without errors
2. Navigate to `http://localhost:3000/home/acme-logistics/shipments` — should render the shipments page (empty state is fine)
3. No `server-only` or `next/headers` errors in the console

## GSD Command

Run this in Claude Code:
```
/gsd:quick Fix server/client boundary bug — move getBufferStatus and computeBufferDays from shipment-queries.ts (server-only) to a new shipment-utils.ts (shared). Update imports in shipment-table.tsx. See .planning/GSD_Fix_ServerClientBoundary.md for full details.
```
