---
phase: 01-shipment-list-core-crud
plan: 01
type: execute
wave: 1
depends_on: []
files_modified:
  - apps/web/app/home/[account]/shipments/_lib/server/shipment-queries.ts
  - apps/web/app/home/[account]/shipments/_lib/server/shipment-actions.ts
autonomous: true
requirements:
  - CORE-01  # KPI cards
  - CORE-02  # Phase tabs
  - CORE-03  # Search
  # NOTE: CORE-04 (create), CORE-05 (edit), CORE-06 (duplicate PO), CORE-07 (future date) are deferred to Phase 3+

must_haves:
  truths:
    - Fetching the default tab ('all') returns populated KPI cards, a list of shipments, and a total count that correctly reflects the DB row count for that tab and filter combination
    - Changing the tab filter returns only rows matching that tab's phase/risk criteria
    - Search across po_number, shipment_number, and container_number returns only matching rows (vessel name search is not supported — no vessel_name column in schema)
    - All data is scoped to account_id — querying another account's data returns zero rows due to RLS
    - When bufferStatus filter is active, pagination reflects the filtered count (not the pre-filter DB count)
    - Buffer days are correctly computed as days between target_delivery_date and today
  artifacts:
    - apps/web/app/home/[account]/shipments/_lib/server/shipment-queries.ts
    - apps/web/app/home/[account]/shipments/_lib/server/shipment-actions.ts
  key_links:
    - ShipmentListData interface exported from shipment-queries.ts is consumed by Plan 02 and 03 components
    - getShipmentListData used directly in the page (Plan 04) as initial server fetch
---

<objective>
Define the data contracts and implement the server-side query layer for the shipment list page.

Purpose: All UI components in Plans 02 and 03 consume these typed interfaces and query functions. Defining contracts first prevents executor scavenger hunts.
Output: A shipment-queries.ts with typed return shapes and a shipment-actions.ts server action for client-side refreshes.
</objective>

<execution_context>
@/Users/vjvihsy/.claude/get-shit-done/workflows/execute-plan.md
@/Users/vjvihsy/.claude/get-shit-done/templates/summary.md
</execution_context>

<context>
@.planning/STATE.md
@.planning/ROADMAP.md
@.planning/phases/01-shipment-list-core-crud/01-CONTEXT.md

Key locked decisions from CONTEXT.md:
- 4 KPI cards: Total Active, At Risk, Avg Origin Days, On-Time %
- 9-column table: PO#, Shipment#, Container, Vessel, Destination, Phase, ETA, Target, Buffer
- Buffer = days between target_delivery_date and today; color-coded red ≤7, amber 8-14, green 15+
- Server-side pagination (page size 50)
- Search within active tab across po_number, shipment_number, container_number, vessel name
- Phase tabs: All | At Risk | Origin | In Transit | Final Mile

Schema already shipped (commit 4a2343f9). Types already generated in @kit/supabase/database.

<interfaces>
<!-- From packages/supabase/src/database.types.ts -->
type Shipment = Tables<'shipments'>
// Key fields used in list view:
// po_number: string
// shipment_number: string | null
// container_number: string | null
// destination_location: string | null
// phase: 'origin' | 'in_transit' | 'final_mile'
// eta: string | null             -- date string
// target_delivery_date: string | null
// is_at_risk: boolean
// status: 'created' | 'booked' | 'in_transit' | 'arrived' | 'customs' | 'delivered' | 'completed'
// order_placement_date: string   -- for Avg Origin Days calc
// ata: string | null             -- Actual Time of Arrival

// NOTE: "vessel name" is NOT a top-level field on shipments.
// shipment_number stores the HBL number (not vessel).
// There is no dedicated vessel_name column in the schema.
// Search will match: po_number, shipment_number, container_number
// (vessel name search deferred — no field exists in schema yet)
</interfaces>

Existing pattern reference:
@apps/web/app/home/[account]/invoices/_lib/server/invoice-queries.ts
</context>

<tasks>

<task type="auto">
  <name>Task 1: Define types and implement server query functions</name>
  <files>apps/web/app/home/[account]/shipments/_lib/server/shipment-queries.ts</files>
  <action>
Create `apps/web/app/home/[account]/shipments/_lib/server/shipment-queries.ts`.

**Types to export:**

```typescript
import { Tables } from '@kit/supabase/database';

export type ShipmentRow = Tables<'shipments'>;

export type ShipmentPhaseTab = 'all' | 'at_risk' | 'origin' | 'in_transit' | 'final_mile';

export interface ShipmentListItem {
  id: string;
  po_number: string;
  shipment_number: string | null;
  container_number: string | null;
  destination_location: string | null;
  phase: ShipmentRow['phase'];
  eta: string | null;
  target_delivery_date: string | null;
  is_at_risk: boolean;
  buffer_days: number | null; // computed: target_delivery_date - today in days, null if no target date
}

export interface ShipmentKpis {
  total_active: number;         // count where status != 'completed'
  at_risk_count: number;        // count where is_at_risk = true
  avg_origin_days: number | null; // avg(ata - order_placement_date) in days for delivered shipments, null if no data
  on_time_pct: number | null;   // % where actual_delivery_date <= target_delivery_date, null if no data
}

export interface ShipmentListFilters {
  tab: ShipmentPhaseTab;
  search: string; // matches po_number, shipment_number, container_number
  page: number;   // 1-based
  pageSize: number; // default 50
  // Filter panel options
  destinationFilter?: string;
  bufferStatus?: 'red' | 'amber' | 'green' | null; // red <=7, amber 8-14, green 15+
  dateFrom?: string; // ETA from (ISO date)
  dateTo?: string;   // ETA to (ISO date)
}

export interface ShipmentListData {
  kpis: ShipmentKpis;
  shipments: ShipmentListItem[];
  totalCount: number;
  page: number;
  pageSize: number;
}
```

**Functions to implement:**

```typescript
import { getSupabaseServerClient } from '@kit/supabase/server-client';

// computeBufferDays: utility, exported for use in UI components
export function computeBufferDays(targetDate: string | null): number | null {
  if (!targetDate) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const target = new Date(targetDate);
  const diffMs = target.getTime() - today.getTime();
  return Math.floor(diffMs / (1000 * 60 * 60 * 24));
}

export function getBufferStatus(bufferDays: number | null): 'red' | 'amber' | 'green' | null {
  if (bufferDays === null) return null;
  if (bufferDays <= 7) return 'red';
  if (bufferDays <= 14) return 'amber';
  return 'green';
}

export async function getShipmentKpis(accountId: string): Promise<ShipmentKpis> {
  const client = getSupabaseServerClient();

  // total_active: status != 'completed'
  const { count: totalActive } = await client
    .from('shipments')
    .select('*', { count: 'exact', head: true })
    .eq('account_id', accountId)
    .neq('status', 'completed');

  // at_risk_count
  const { count: atRiskCount } = await client
    .from('shipments')
    .select('*', { count: 'exact', head: true })
    .eq('account_id', accountId)
    .eq('is_at_risk', true);

  // avg origin days and on-time % from delivered shipments with both dates
  const { data: deliveredShipments } = await client
    .from('shipments')
    .select('order_placement_date, ata, actual_delivery_date, target_delivery_date')
    .eq('account_id', accountId)
    .not('ata', 'is', null)
    .not('order_placement_date', 'is', null);

  let avgOriginDays: number | null = null;
  let onTimePct: number | null = null;

  if (deliveredShipments && deliveredShipments.length > 0) {
    const originDaysArr = deliveredShipments
      .filter(s => s.ata)
      .map(s => {
        const placed = new Date(s.order_placement_date);
        const arrived = new Date(s.ata!);
        return Math.floor((arrived.getTime() - placed.getTime()) / (1000 * 60 * 60 * 24));
      });
    if (originDaysArr.length > 0) {
      avgOriginDays = Math.round(originDaysArr.reduce((a, b) => a + b, 0) / originDaysArr.length);
    }

    const withTarget = deliveredShipments.filter(s => s.actual_delivery_date && s.target_delivery_date);
    if (withTarget.length > 0) {
      const onTime = withTarget.filter(s => s.actual_delivery_date! <= s.target_delivery_date!).length;
      onTimePct = Math.round((onTime / withTarget.length) * 100);
    }
  }

  return {
    total_active: totalActive ?? 0,
    at_risk_count: atRiskCount ?? 0,
    avg_origin_days: avgOriginDays,
    on_time_pct: onTimePct,
  };
}

export async function getShipmentListData(
  accountId: string,
  filters: ShipmentListFilters,
): Promise<ShipmentListData> {
  const client = getSupabaseServerClient();
  const { tab, search, page, pageSize, destinationFilter, bufferStatus, dateFrom, dateTo } = filters;

  // Build base query (no .range() yet — applied conditionally below)
  let query = client
    .from('shipments')
    .select('id, po_number, shipment_number, container_number, destination_location, phase, eta, target_delivery_date, is_at_risk, status, order_placement_date', { count: 'exact' })
    .eq('account_id', accountId);

  // Tab filter
  if (tab === 'at_risk') {
    query = query.eq('is_at_risk', true);
  } else if (tab === 'origin') {
    query = query.eq('phase', 'origin');
  } else if (tab === 'in_transit') {
    query = query.eq('phase', 'in_transit');
  } else if (tab === 'final_mile') {
    query = query.eq('phase', 'final_mile');
  }
  // 'all' — no phase filter

  // Search filter (across po_number, shipment_number, container_number)
  // NOTE: vessel name search is not supported — no vessel_name column in schema
  if (search.trim()) {
    const term = `%${search.trim()}%`;
    query = query.or(
      `po_number.ilike.${term},shipment_number.ilike.${term},container_number.ilike.${term}`
    );
  }

  // Destination filter
  if (destinationFilter?.trim()) {
    query = query.ilike('destination_location', `%${destinationFilter.trim()}%`);
  }

  // ETA date range
  if (dateFrom) query = query.gte('eta', dateFrom);
  if (dateTo) query = query.lte('eta', dateTo);

  query = query.order('last_modified', { ascending: false });

  // BUFFER STATUS FILTER — special case:
  // buffer_days is a computed value (target_delivery_date - today), not a DB column.
  // SQL-level pagination cannot filter on it directly. Two strategies:
  //   (a) No bufferStatus active → standard DB pagination (fast path)
  //   (b) bufferStatus active → fetch ALL matching rows, filter in JS, then slice for page
  //
  // Strategy (b) is the pragmatic approach for Phase 1 given no DB view for buffer_days.
  // Performance note: acceptable because bufferStatus is a secondary filter applied on top
  // of already-scoped (account + tab + search) rows. A DB view adding buffer_days as a
  // computed column can replace this in a future phase.

  let items: ShipmentListItem[];
  let totalCount: number;

  if (!bufferStatus) {
    // Fast path: standard DB pagination
    const from = (page - 1) * pageSize;
    const to = from + pageSize - 1;
    const { data, count, error } = await query.range(from, to);

    if (error) {
      console.error('Error fetching shipments:', error);
      throw new Error('Failed to fetch shipments');
    }

    items = (data ?? []).map(s => ({
      id: s.id,
      po_number: s.po_number,
      shipment_number: s.shipment_number,
      container_number: s.container_number,
      destination_location: s.destination_location,
      phase: s.phase,
      eta: s.eta,
      target_delivery_date: s.target_delivery_date,
      is_at_risk: s.is_at_risk,
      buffer_days: computeBufferDays(s.target_delivery_date),
    }));
    totalCount = count ?? 0;
  } else {
    // Buffer filter path: fetch all matching rows, filter in JS, then slice for pagination
    const { data, error } = await query;

    if (error) {
      console.error('Error fetching shipments:', error);
      throw new Error('Failed to fetch shipments');
    }

    const allMapped: ShipmentListItem[] = (data ?? []).map(s => ({
      id: s.id,
      po_number: s.po_number,
      shipment_number: s.shipment_number,
      container_number: s.container_number,
      destination_location: s.destination_location,
      phase: s.phase,
      eta: s.eta,
      target_delivery_date: s.target_delivery_date,
      is_at_risk: s.is_at_risk,
      buffer_days: computeBufferDays(s.target_delivery_date),
    }));

    // Filter by buffer status in JS — this is the correct totalCount for the filtered set
    const filtered = allMapped.filter(item => getBufferStatus(item.buffer_days) === bufferStatus);
    totalCount = filtered.length; // correct count for pagination UI
    const from = (page - 1) * pageSize;
    items = filtered.slice(from, from + pageSize);
  }

  // Fetch KPIs in parallel
  const kpis = await getShipmentKpis(accountId);

  return {
    kpis,
    shipments: items,
    totalCount,
    page,
    pageSize,
  };
}
```

Note on vessel name: The `shipments` table has no `vessel_name` column. The CONTEXT.md search spec includes vessel name, but since the schema has no such field, search covers po_number, shipment_number, and container_number only. Document this gap in a comment in the file for Phase 2+ to address.
  </action>
  <verify>
    <automated>cd /Users/vjvihsy/claude-projects/trizel-ai && pnpm --filter web typecheck 2>&1 | grep -E "shipment-queries|error TS" | head -20</automated>
  </verify>
  <done>
    - shipment-queries.ts exists with all 5 exported types and 4 exported functions
    - TypeScript compiles without errors in that file
    - ShipmentListData, ShipmentKpis, ShipmentListFilters, ShipmentListItem, ShipmentPhaseTab all exported
    - When bufferStatus filter is active, totalCount reflects the filtered set count (not the pre-filter DB count)
    - When bufferStatus filter is inactive, DB-level pagination is used (fast path)
  </done>
</task>

<task type="auto">
  <name>Task 2: Create server action for client-side data refresh</name>
  <files>apps/web/app/home/[account]/shipments/_lib/server/shipment-actions.ts</files>
  <action>
Create `apps/web/app/home/[account]/shipments/_lib/server/shipment-actions.ts`.

This server action wraps getShipmentListData for use by the client-side dashboard component when the user changes tabs, types in search, or changes filters. Uses `enhanceAction` from `@kit/next/actions` (same pattern as rest of app).

```typescript
'use server';

import { z } from 'zod';
import { enhanceAction } from '@kit/next/actions';
import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { getShipmentListData, type ShipmentListFilters, type ShipmentListData } from './shipment-queries';

const ShipmentListFiltersSchema = z.object({
  accountId: z.string().uuid(),
  tab: z.enum(['all', 'at_risk', 'origin', 'in_transit', 'final_mile']).default('all'),
  search: z.string().default(''),
  page: z.number().int().min(1).default(1),
  pageSize: z.number().int().min(1).max(100).default(50),
  destinationFilter: z.string().optional(),
  bufferStatus: z.enum(['red', 'amber', 'green']).nullable().optional(),
  dateFrom: z.string().optional(),
  dateTo: z.string().optional(),
});

export const fetchShipmentsAction = enhanceAction(
  async function (data, user) {
    const { accountId, ...filters } = data;

    // Verify user has access to this account (RLS will also enforce this,
    // but fail fast with a clear error)
    const client = getSupabaseServerClient();
    const { data: account, error: accountError } = await client
      .from('accounts')
      .select('id')
      .eq('id', accountId)
      .single();

    if (accountError || !account) {
      throw new Error('Account not found or access denied');
    }

    const result = await getShipmentListData(accountId, filters as ShipmentListFilters);
    return result;
  },
  {
    auth: true,
    schema: ShipmentListFiltersSchema,
  },
);
```
  </action>
  <verify>
    <automated>cd /Users/vjvihsy/claude-projects/trizel-ai && pnpm --filter web typecheck 2>&1 | grep -E "shipment-actions|error TS" | head -20</automated>
  </verify>
  <done>
    - shipment-actions.ts exists with fetchShipmentsAction exported
    - Uses enhanceAction with auth: true
    - Validates input with Zod schema
    - TypeScript compiles without errors
  </done>
</task>

</tasks>

<verification>
Run `pnpm --filter web typecheck` — zero TypeScript errors in the two new files.
Check that ShipmentListData, ShipmentKpis, ShipmentListFilters, ShipmentListItem, ShipmentPhaseTab are all exported from shipment-queries.ts.
Check that fetchShipmentsAction is exported from shipment-actions.ts.
</verification>

<success_criteria>
- getShipmentListData and getShipmentKpis compile cleanly against generated DB types
- fetchShipmentsAction correctly wraps the query and enforces auth
- Types are exported and ready for consumption by Plan 02 and 03 components
</success_criteria>

<output>
After completion, create `.planning/phases/01-shipment-list-core-crud/01-shipment-list-core-crud-01-SUMMARY.md` with:
- Files created
- Types exported (list the interface names)
- Any schema gaps discovered (e.g., vessel_name not in schema)
- Verification result
</output>
