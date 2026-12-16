---
phase: 01-shipment-list-core-crud
plan: 02
type: execute
wave: 2
depends_on:
  - 01-PLAN
files_modified:
  - apps/web/app/home/[account]/shipments/_components/shipment-kpi-cards.tsx
  - apps/web/app/home/[account]/shipments/_components/shipment-table.tsx
  - apps/web/app/home/[account]/shipments/_components/shipment-phase-tabs.tsx
  - apps/web/app/home/[account]/shipments/_components/shipment-table-skeleton.tsx
autonomous: true
requirements:
  - CORE-01  # KPI cards
  - CORE-02  # Phase tabs
  # NOTE: CORE-04 (create), CORE-05 (edit), CORE-06 (duplicate PO), CORE-07 (future date) are deferred to Phase 3+

must_haves:
  truths:
    - KPI cards render 4 cards in a horizontal row showing Total Active, At Risk, Avg Origin Days, On-Time %
    - KPI cards are display-only (no click behavior)
    - Phase tabs render All Shipments | At Risk | Origin | In Transit | Final Mile
    - Active tab visually highlighted, triggers onTabChange callback
    - Table renders 9 columns: PO#, Shipment#, Container, Vessel, Destination, Phase, ETA, Target, Buffer
    - Buffer column background: red (<=7 days), amber (8-14), green (15+), grey if null
    - Row click calls onRowClick with shipment id
    - Skeleton component renders matching layout (4 cards + tabs + table rows)
  artifacts:
    - apps/web/app/home/[account]/shipments/_components/shipment-kpi-cards.tsx
    - apps/web/app/home/[account]/shipments/_components/shipment-table.tsx
    - apps/web/app/home/[account]/shipments/_components/shipment-phase-tabs.tsx
    - apps/web/app/home/[account]/shipments/_components/shipment-table-skeleton.tsx
  key_links:
    - All components are pure presentational — they receive data as props from Plan 04's dashboard
    - ShipmentListData, ShipmentKpis, ShipmentListItem, ShipmentPhaseTab imported from Plan 01's query file
---

<objective>
Build the core display components for the shipment list page: KPI summary cards, phase tabs, and the 9-column data table with buffer color-coding.

Purpose: These are the primary visual deliverables of Phase 1 — what users see and interact with.
Output: Four pure presentational components ready for integration in Plan 04.
</objective>

<execution_context>
@/Users/vjvihsy/.claude/get-shit-done/workflows/execute-plan.md
@/Users/vjvihsy/.claude/get-shit-done/templates/summary.md
</execution_context>

<context>
@.planning/phases/01-shipment-list-core-crud/01-CONTEXT.md
@.planning/phases/01-shipment-list-core-crud/01-shipment-list-core-crud-01-SUMMARY.md

UI conventions from CONTEXT.md:
- Use Tailwind CSS v4, semantic Shadcn classes (bg-background, text-muted-foreground, etc.)
- Use cn() from @kit/ui/cn for class merging
- Use @kit/ui/card, @kit/ui/tabs (Shadcn-based)
- Client components use 'use client' directive
- Buffer: red bg-red-100 text-red-800 (<=7d), amber bg-amber-100 text-amber-800 (8-14d), green bg-green-100 text-green-800 (15+d)

<interfaces>
<!-- From Plan 01: apps/web/app/home/[account]/shipments/_lib/server/shipment-queries.ts -->

export type ShipmentPhaseTab = 'all' | 'at_risk' | 'origin' | 'in_transit' | 'final_mile';

export interface ShipmentListItem {
  id: string;
  po_number: string;
  shipment_number: string | null;
  container_number: string | null;
  destination_location: string | null;
  phase: 'origin' | 'in_transit' | 'final_mile';
  eta: string | null;
  target_delivery_date: string | null;
  is_at_risk: boolean;
  buffer_days: number | null;
}

export interface ShipmentKpis {
  total_active: number;
  at_risk_count: number;
  avg_origin_days: number | null;
  on_time_pct: number | null;
}

export interface ShipmentListData {
  kpis: ShipmentKpis;
  shipments: ShipmentListItem[];
  totalCount: number;
  page: number;
  pageSize: number;
}

export function getBufferStatus(bufferDays: number | null): 'red' | 'amber' | 'green' | null;
</interfaces>
</context>

<tasks>

<task type="auto">
  <name>Task 1: KPI cards and Phase tabs components</name>
  <files>
    apps/web/app/home/[account]/shipments/_components/shipment-kpi-cards.tsx
    apps/web/app/home/[account]/shipments/_components/shipment-phase-tabs.tsx
  </files>
  <action>
**shipment-kpi-cards.tsx** — Pure display, no 'use client' needed (receives props from server or client parent):

```tsx
import { Card, CardContent, CardHeader, CardTitle } from '@kit/ui/card';
import { cn } from '@kit/ui/cn';
import type { ShipmentKpis } from '../_lib/server/shipment-queries';

interface ShipmentKpiCardsProps {
  kpis: ShipmentKpis;
}

export function ShipmentKpiCards({ kpis }: ShipmentKpiCardsProps) {
  const cards = [
    {
      title: 'Total Active',
      value: kpis.total_active.toString(),
      description: 'Shipments in progress',
    },
    {
      title: 'At Risk',
      value: kpis.at_risk_count.toString(),
      description: 'Require attention',
      highlight: kpis.at_risk_count > 0,
    },
    {
      title: 'Avg Origin Days',
      value: kpis.avg_origin_days !== null ? `${kpis.avg_origin_days}d` : '—',
      description: 'Order to arrival',
    },
    {
      title: 'On-Time %',
      value: kpis.on_time_pct !== null ? `${kpis.on_time_pct}%` : '—',
      description: 'Delivered on target',
    },
  ];

  return (
    <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
      {cards.map((card) => (
        <Card key={card.title} className={cn(card.highlight && 'border-red-300')}>
          <CardHeader className="pb-2">
            <CardTitle className="text-muted-foreground text-sm font-medium">
              {card.title}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className={cn(
              'text-2xl font-bold',
              card.highlight && 'text-red-600'
            )}>
              {card.value}
            </p>
            <p className="text-muted-foreground mt-1 text-xs">{card.description}</p>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}
```

**shipment-phase-tabs.tsx** — Client component (needs onClick):

```tsx
'use client';

import { Tabs, TabsList, TabsTrigger } from '@kit/ui/tabs';
import type { ShipmentPhaseTab } from '../_lib/server/shipment-queries';

const TAB_LABELS: Record<ShipmentPhaseTab, string> = {
  all: 'All Shipments',
  at_risk: 'At Risk',
  origin: 'Origin',
  in_transit: 'In Transit',
  final_mile: 'Final Mile',
};

const TAB_ORDER: ShipmentPhaseTab[] = ['all', 'at_risk', 'origin', 'in_transit', 'final_mile'];

interface ShipmentPhaseTabsProps {
  activeTab: ShipmentPhaseTab;
  onTabChange: (tab: ShipmentPhaseTab) => void;
}

export function ShipmentPhaseTabs({ activeTab, onTabChange }: ShipmentPhaseTabsProps) {
  return (
    <Tabs value={activeTab} onValueChange={(v) => onTabChange(v as ShipmentPhaseTab)}>
      <TabsList>
        {TAB_ORDER.map((tab) => (
          <TabsTrigger key={tab} value={tab} data-test={`tab-${tab}`}>
            {TAB_LABELS[tab]}
          </TabsTrigger>
        ))}
      </TabsList>
    </Tabs>
  );
}
```
  </action>
  <verify>
    <automated>cd /Users/vjvihsy/claude-projects/trizel-ai && pnpm --filter web typecheck 2>&1 | grep -E "shipment-kpi|shipment-phase-tabs|error TS" | head -20</automated>
  </verify>
  <done>
    - shipment-kpi-cards.tsx: 4 cards in 2-col (mobile) / 4-col (lg) grid, display-only
    - shipment-phase-tabs.tsx: 5 tabs with data-test attributes, fires onTabChange callback
    - Both compile without TypeScript errors
  </done>
</task>

<task type="auto">
  <name>Task 2: Shipment table and skeleton components</name>
  <files>
    apps/web/app/home/[account]/shipments/_components/shipment-table.tsx
    apps/web/app/home/[account]/shipments/_components/shipment-table-skeleton.tsx
  </files>
  <action>
**shipment-table.tsx** — Client component (row click handler):

```tsx
'use client';

import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@kit/ui/table';
import { Badge } from '@kit/ui/badge';
import { cn } from '@kit/ui/cn';
import { Button } from '@kit/ui/button';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { ShipmentListItem } from '../_lib/server/shipment-queries';
import { getBufferStatus } from '../_lib/server/shipment-queries';

const PHASE_LABELS: Record<string, string> = {
  origin: 'Origin',
  in_transit: 'In Transit',
  final_mile: 'Final Mile',
};

const BUFFER_CLASSES = {
  red: 'bg-red-100 text-red-800',
  amber: 'bg-amber-100 text-amber-800',
  green: 'bg-green-100 text-green-800',
};

function formatDate(dateStr: string | null): string {
  if (!dateStr) return '—';
  return new Date(dateStr).toLocaleDateString('en-AU', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

interface ShipmentTableProps {
  shipments: ShipmentListItem[];
  totalCount: number;
  page: number;
  pageSize: number;
  onRowClick: (id: string) => void;
  onPageChange: (page: number) => void;
}

export function ShipmentTable({
  shipments,
  totalCount,
  page,
  pageSize,
  onRowClick,
  onPageChange,
}: ShipmentTableProps) {
  const totalPages = Math.ceil(totalCount / pageSize);

  return (
    <div className="space-y-4">
      <div className="rounded-md border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>PO #</TableHead>
              <TableHead>Shipment #</TableHead>
              <TableHead>Container</TableHead>
              <TableHead>Vessel</TableHead>
              <TableHead>Destination</TableHead>
              <TableHead>Phase</TableHead>
              <TableHead>ETA</TableHead>
              <TableHead>Target</TableHead>
              <TableHead>Buffer</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {shipments.length === 0 ? (
              <TableRow>
                <TableCell colSpan={9} className="text-muted-foreground py-12 text-center">
                  No shipments found
                </TableCell>
              </TableRow>
            ) : (
              shipments.map((shipment) => {
                const bufferStatus = getBufferStatus(shipment.buffer_days);
                return (
                  <TableRow
                    key={shipment.id}
                    className="cursor-pointer hover:bg-muted/50"
                    onClick={() => onRowClick(shipment.id)}
                    data-test={`shipment-row-${shipment.id}`}
                  >
                    <TableCell className="font-medium">{shipment.po_number}</TableCell>
                    <TableCell>{shipment.shipment_number ?? '—'}</TableCell>
                    <TableCell>{shipment.container_number ?? '—'}</TableCell>
                    <TableCell className="text-muted-foreground">—</TableCell>
                    <TableCell>{shipment.destination_location ?? '—'}</TableCell>
                    <TableCell>
                      <Badge variant="outline">{PHASE_LABELS[shipment.phase] ?? shipment.phase}</Badge>
                    </TableCell>
                    <TableCell>{formatDate(shipment.eta)}</TableCell>
                    <TableCell>{formatDate(shipment.target_delivery_date)}</TableCell>
                    <TableCell>
                      {shipment.buffer_days !== null ? (
                        <span
                          className={cn(
                            'inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold',
                            bufferStatus ? BUFFER_CLASSES[bufferStatus] : 'bg-muted text-muted-foreground'
                          )}
                        >
                          {shipment.buffer_days}d
                        </span>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
      </div>

      {totalPages > 1 && (
        <div className="flex items-center justify-between">
          <p className="text-muted-foreground text-sm">
            Showing {Math.min((page - 1) * pageSize + 1, totalCount)}–{Math.min(page * pageSize, totalCount)} of {totalCount}
          </p>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => onPageChange(page - 1)}
              disabled={page <= 1}
              data-test="pagination-prev"
            >
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <span className="text-sm">Page {page} of {totalPages}</span>
            <Button
              variant="outline"
              size="sm"
              onClick={() => onPageChange(page + 1)}
              disabled={page >= totalPages}
              data-test="pagination-next"
            >
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
```

**shipment-table-skeleton.tsx** — Skeleton loading state:

```tsx
import { Skeleton } from '@kit/ui/skeleton';
import { Card, CardContent, CardHeader } from '@kit/ui/card';

export function ShipmentTableSkeleton() {
  return (
    <div className="space-y-6">
      {/* KPI card skeletons */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <Card key={i}>
            <CardHeader className="pb-2">
              <Skeleton className="h-4 w-24" />
            </CardHeader>
            <CardContent>
              <Skeleton className="h-8 w-16" />
              <Skeleton className="mt-2 h-3 w-32" />
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Tab skeletons */}
      <div className="flex gap-2">
        {Array.from({ length: 5 }).map((_, i) => (
          <Skeleton key={i} className="h-9 w-24 rounded-md" />
        ))}
      </div>

      {/* Table skeleton */}
      <div className="rounded-md border">
        <div className="p-4">
          <div className="space-y-3">
            <div className="flex gap-4">
              {Array.from({ length: 9 }).map((_, i) => (
                <Skeleton key={i} className="h-4 w-20" />
              ))}
            </div>
            {Array.from({ length: 8 }).map((_, i) => (
              <div key={i} className="flex gap-4">
                {Array.from({ length: 9 }).map((_, j) => (
                  <Skeleton key={j} className="h-4 w-20" />
                ))}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
```

Note: Import `@kit/ui/table`, `@kit/ui/badge`, `@kit/ui/skeleton` — check they exist in the packages/ui exports. If `@kit/ui/table` or `@kit/ui/badge` are not exported, use equivalent Shadcn patterns from what's available (check `packages/ui/src/shadcn/` directory for available components).
  </action>
  <verify>
    <automated>cd /Users/vjvihsy/claude-projects/trizel-ai && pnpm --filter web typecheck 2>&1 | grep -E "shipment-table|error TS" | head -20</automated>
  </verify>
  <done>
    - shipment-table.tsx: 9-column table with buffer color-coding, row click, and pagination controls
    - shipment-table-skeleton.tsx: matching layout skeleton (4 cards + 5 tab skeletons + 8 row skeletons)
    - Both compile without TypeScript errors
    - Vessel column renders '—' (no vessel_name in schema)
  </done>
</task>

</tasks>

<verification>
Run `pnpm --filter web typecheck` — zero errors in the 4 new component files.
Visually confirm: ShipmentTable accepts ShipmentListItem[] and renders 9 columns with correct buffer color classes.
</verification>

<success_criteria>
- 4 presentational components created with correct prop interfaces
- Buffer color logic: red ≤7d, amber 8-14d, green 15+d
- Phase tabs fire onTabChange with correct ShipmentPhaseTab value
- Skeleton matches the layout of the actual content
</success_criteria>

<output>
After completion, create `.planning/phases/01-shipment-list-core-crud/01-shipment-list-core-crud-02-SUMMARY.md` with:
- All 4 component files created
- Any missing Shadcn imports found and resolved
- TypeScript verification result
</output>
