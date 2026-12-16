---
phase: quick
plan: 5
type: execute
wave: 1
depends_on: []
files_modified:
  - apps/web/app/home/[account]/shipments/_lib/server/shipment-queries.ts
  - apps/web/app/home/[account]/shipments/_components/shipment-table.tsx
autonomous: true
requirements: []
must_haves:
  truths:
    - "Shipment table shows Status column with colored badges after Container"
    - "Shipment table shows ETD column before ETA"
    - "Shipment table shows At Risk column with red Yes or dash"
    - "Vessel column is removed from the table"
    - "Column order matches spec: PO #, Shipment #, Container, Status, Destination, Phase, ETD, ETA, At Risk, Target, Buffer"
  artifacts:
    - path: "apps/web/app/home/[account]/shipments/_lib/server/shipment-queries.ts"
      provides: "ShipmentListItem type with status and etd fields, select query includes etd"
    - path: "apps/web/app/home/[account]/shipments/_components/shipment-table.tsx"
      provides: "Table with correct column order, Status badge, ETD column, At Risk column, no Vessel column"
  key_links:
    - from: "shipment-table.tsx"
      to: "ShipmentListItem"
      via: "import type"
      pattern: "shipment\\.status|shipment\\.etd"
---

<objective>
Fix shipment table columns to match spec: remove Vessel column, add Status (with Badge variants), ETD, and At Risk columns.

Purpose: Align the shipment list table with the agreed specification.
Output: Updated table component and query types.
</objective>

<execution_context>
@/Users/vjvihsy/.claude/get-shit-done/workflows/execute-plan.md
@/Users/vjvihsy/.claude/get-shit-done/templates/summary.md
</execution_context>

<context>
@apps/web/app/home/[account]/shipments/_lib/server/shipment-queries.ts
@apps/web/app/home/[account]/shipments/_components/shipment-table.tsx
@apps/web/supabase/schemas/63-shipment-tracking-core.sql (status enum and etd column reference)
</context>

<interfaces>
<!-- From shipment-queries.ts — current ShipmentListItem (to be extended) -->
```typescript
export type ShipmentRow = Tables<'shipments'>;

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
  buffer_days: number | null;
  // MISSING: status, etd — must be added
}
```

<!-- From 63-shipment-tracking-core.sql — status enum values -->
```sql
create type public.shipment_status as enum (
  'created', 'booked', 'in_transit', 'arrived', 'customs',
  'last_mile', 'delivered', 'completed', 'cancelled'
);
-- etd date column exists on shipments table
```
</interfaces>

<tasks>

<task type="auto">
  <name>Task 1: Add status and etd to ShipmentListItem type and query mapping</name>
  <files>apps/web/app/home/[account]/shipments/_lib/server/shipment-queries.ts</files>
  <action>
1. Add two fields to the `ShipmentListItem` interface:
   - `status: ShipmentRow['status'];`
   - `etd: string | null;`

2. Add `etd` to the select string in `getShipmentListData` (line ~157). The select should become:
   `'id, po_number, shipment_number, container_number, destination_location, phase, eta, etd, target_delivery_date, is_at_risk, status, order_placement_date'`
   (Note: `status` is already in the select.)

3. Add the two new fields to BOTH mapping locations (fast path ~line 210 and buffer filter path ~line 233):
   - `status: s.status,`
   - `etd: s.etd,`
  </action>
  <verify>
    pnpm --filter web typecheck 2>&1 | head -30
  </verify>
  <done>ShipmentListItem includes status and etd; select query fetches etd; both mapping paths include the new fields; typecheck passes.</done>
</task>

<task type="auto">
  <name>Task 2: Update shipment-table.tsx columns to match spec</name>
  <files>apps/web/app/home/[account]/shipments/_components/shipment-table.tsx</files>
  <action>
1. Add a STATUS_VARIANTS map for Badge variant selection:
   ```typescript
   const STATUS_VARIANTS: Record<string, 'default' | 'destructive' | 'secondary' | 'outline'> = {
     created: 'default',
     booked: 'default',
     in_transit: 'secondary',
     arrived: 'secondary',
     customs: 'secondary',
     last_mile: 'secondary',
     delivered: 'outline',
     completed: 'outline',
     cancelled: 'destructive',
   };
   ```

2. Add a `formatStatus` helper that converts snake_case status to Title Case:
   ```typescript
   function formatStatus(status: string): string {
     return status.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
   }
   ```

3. Update TableHeader columns to this exact order:
   PO #, Shipment #, Container, Status, Destination, Phase, ETD, ETA, At Risk, Target, Buffer

4. Remove the Vessel TableHead and its TableCell (the line rendering '—').

5. Add Status TableCell after Container:
   ```tsx
   <TableCell>
     <Badge variant={STATUS_VARIANTS[shipment.status] ?? 'outline'}>
       {formatStatus(shipment.status)}
     </Badge>
   </TableCell>
   ```

6. Add ETD TableCell before ETA:
   ```tsx
   <TableCell>{formatDate(shipment.etd)}</TableCell>
   ```

7. Add At Risk TableCell after ETA:
   ```tsx
   <TableCell>
     {shipment.is_at_risk ? (
       <span className="font-medium text-red-600">Yes</span>
     ) : (
       <span className="text-muted-foreground">—</span>
     )}
   </TableCell>
   ```

8. Update the empty-state TableCell colSpan from 9 to 11 (new column count).
  </action>
  <verify>
    pnpm --filter web typecheck 2>&1 | head -30
  </verify>
  <done>Table renders 11 columns in spec order: PO #, Shipment #, Container, Status, Destination, Phase, ETD, ETA, At Risk, Target, Buffer. No Vessel column. Status uses Badge variants. At Risk shows red "Yes" or dash. Typecheck passes.</done>
</task>

</tasks>

<verification>
pnpm --filter web typecheck
</verification>

<success_criteria>
- Typecheck passes with no errors
- ShipmentListItem type includes status and etd
- Table column order matches spec exactly
- Status column renders Badge with correct variant per status value
- ETD column renders formatted date
- At Risk column renders "Yes" in red or dash
- Vessel column is removed
</success_criteria>

<output>
After completion, create `.planning/quick/5-fix-shipment-table-columns-match-spec/5-SUMMARY.md`

Commit message: fix(shipments): align table columns with spec — add Status, ETD, At Risk; remove Vessel
</output>
