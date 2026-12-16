---
phase: 45-confirm-loop-ui-pills
plan: 03
type: execute
wave: 2
depends_on: [45-01]
files_modified:
  - apps/web/app/home/[account]/shipments/_lib/server/shipment-queries.ts
  - apps/web/app/home/[account]/shipments/_components/shipment-table.tsx
  - apps/web/app/home/[account]/shipments/[shipmentId]/page.tsx
  - apps/web/app/home/[account]/shipments/[shipmentId]/_components/shipment-detail-header.tsx
autonomous: true
requirements: [POOPT-PILL-01, POOPT-PILL-02, POOPT-PILL-03, POOPT-PILL-04, POOPT-PILL-05]

must_haves:
  truths:
    - "ShipmentListItem interface exposes po_link_status and raw_po_reference"
    - "List query SELECT projection includes po_link_status and raw_po_reference; both .map() shapers thread them through"
    - "Shipment List PO column renders po_number plain text for matched rows and PoLinkStatusPill for no_po/unmatched rows"
    - "Shipment Detail header card 'PO Number' row renders po_number plain text for matched rows and PoLinkStatusPill for no_po/unmatched rows"
    - "Shipment Detail page title falls back to 'Shipment {shipment_number}' when po_number is null (mirrors breadcrumb pattern)"
    - "Matched rows render byte-identically to pre-v1.12 (success criterion #5)"
  artifacts:
    - path: "apps/web/app/home/[account]/shipments/_lib/server/shipment-queries.ts"
      provides: "ShipmentListItem with po_link_status + raw_po_reference; SELECT projection extended"
      contains: "po_link_status"
    - path: "apps/web/app/home/[account]/shipments/_components/shipment-table.tsx"
      provides: "PO column rendering PoLinkStatusPill for non-matched rows"
      contains: "PoLinkStatusPill"
    - path: "apps/web/app/home/[account]/shipments/[shipmentId]/page.tsx"
      provides: "Page title fallback when po_number is null"
      contains: "po_link_status === 'matched'"
    - path: "apps/web/app/home/[account]/shipments/[shipmentId]/_components/shipment-detail-header.tsx"
      provides: "Header card PO Number row rendering PoLinkStatusPill for non-matched"
      contains: "PoLinkStatusPill"
  key_links:
    - from: "shipment-table.tsx PO cell"
      to: "PoLinkStatusPill"
      via: "Conditional render based on shipment.po_link_status"
      pattern: "shipment\\.po_link_status === 'matched'"
    - from: "shipment-detail-header.tsx PO Number row"
      to: "PoLinkStatusPill"
      via: "Conditional render based on shipment.po_link_status"
      pattern: "PoLinkStatusPill"
    - from: "shipment-queries.ts list projection"
      to: "shipments DB columns"
      via: ".select('...,po_link_status, raw_po_reference', ...)"
      pattern: "po_link_status, raw_po_reference"
---

<objective>
Wire `PoLinkStatusPill` (created in Plan 45-01) into the Shipment List PO column and the Shipment Detail header card. Extend the list-query SELECT projection and `ShipmentListItem` interface with `po_link_status` + `raw_po_reference` so the renderers have the data they need (D-15, D-16). Fix the Shipment Detail page title to fall back gracefully when `po_number` is null (D-12). Detail header type widening only — `select('*')` already inherits the new columns (D-14).

Purpose: Closes the user-visible loop. After this plan, an operator who confirms an upload (Plan 45-02) and lands on the Shipment List or Shipment Detail page sees grey `No PO` / amber `Unmatched` pills with the verbatim `raw_po_reference` inline (success criteria #1–#4); matched rows look identical to pre-v1.12 (success criterion #5).

Output:
- `shipment-queries.ts`: widened `ShipmentListItem`, extended SELECT, two `.map()` shapers updated.
- `shipment-table.tsx`: PO cell renders pill for non-matched rows.
- `[shipmentId]/page.tsx`: title fallback expression.
- `shipment-detail-header.tsx`: PO Number row renders pill for non-matched rows.
</objective>

<execution_context>
@$HOME/.claude/get-shit-done/workflows/execute-plan.md
@$HOME/.claude/get-shit-done/templates/summary.md
</execution_context>

<context>
@.planning/PROJECT.md
@.planning/ROADMAP.md
@.planning/STATE.md
@.planning/phases/45-confirm-loop-ui-pills/45-CONTEXT.md
@.planning/phases/45-confirm-loop-ui-pills/45-PATTERNS.md
@.planning/phases/45-confirm-loop-ui-pills/45-01-SUMMARY.md
@apps/web/app/home/[account]/shipments/_lib/server/shipment-queries.ts
@apps/web/app/home/[account]/shipments/_components/shipment-table.tsx
@apps/web/app/home/[account]/shipments/[shipmentId]/page.tsx
@apps/web/app/home/[account]/shipments/[shipmentId]/_components/shipment-detail-header.tsx

<interfaces>
<!-- PoLinkStatusPill (created by Plan 45-01): -->
```ts
interface PoLinkStatusPillProps {
  status: Database['public']['Enums']['shipment_po_link_status'];
  rawPoReference?: string | null;
  className?: string;
}
export function PoLinkStatusPill(props: PoLinkStatusPillProps): JSX.Element | null;
// Returns null for status='matched'; caller MUST gate the alternate render.
```

<!-- ShipmentListItem starting shape (apps/web/app/home/[account]/shipments/_lib/server/shipment-queries.ts:13-29). After Phase 43 typegen: -->
```ts
import { Tables, Database } from '@kit/supabase/database';
type ShipmentPoLinkStatus = Database['public']['Enums']['shipment_po_link_status'];
// po_number is already nullable per Phase 43.
```

<!-- ShipmentDetail (apps/web/app/home/[account]/shipments/[shipmentId]/_lib/server/shipment-detail-queries.ts:88-95): -->
// Already does `.select('*')` — Tables<'shipments'> automatically includes po_link_status + raw_po_reference. No projection change needed (D-14).
</interfaces>
</context>

<tasks>

<task type="auto" tdd="true">
  <name>Task 1: Extend ShipmentListItem + list-query SELECT projection + .map() shapers</name>
  <files>apps/web/app/home/[account]/shipments/_lib/server/shipment-queries.ts</files>
  <read_first>
    - apps/web/app/home/[account]/shipments/_lib/server/shipment-queries.ts (full file — focus lines 1–30 imports + interface, line 182 SELECT projection, lines 237–253 and 267–283 mappers)
    - .planning/phases/45-confirm-loop-ui-pills/45-CONTEXT.md (D-15, D-16, D-17)
    - .planning/phases/45-confirm-loop-ui-pills/45-PATTERNS.md (shipment-queries.ts section, lines 275–315)
  </read_first>
  <behavior>
    - `ShipmentListItem` has `po_link_status: Database['public']['Enums']['shipment_po_link_status']` and `raw_po_reference: string | null` fields.
    - The `.select(...)` call at line 182 includes `po_link_status, raw_po_reference` in the projection string.
    - Both `.map()` shapers (lines ~237–253 and ~267–283) thread the two new fields from `s` into the returned object.
    - `pnpm --filter web typecheck` passes (no new errors in this file).
  </behavior>
  <action>
    Three edits to `apps/web/app/home/[account]/shipments/_lib/server/shipment-queries.ts`:

    **Edit 1 — Imports + interface widening (D-16):**
    - Update the import line at the top: change `import { Tables } from '@kit/supabase/database'` to `import { Tables, type Database } from '@kit/supabase/database'`. (If `Tables` is already imported alongside other types, just add `type Database`.)
    - In `ShipmentListItem` interface (lines 13–29), add two new optional-position fields immediately after `po_number`:
      ```ts
      po_link_status: Database['public']['Enums']['shipment_po_link_status'];
      raw_po_reference: string | null;
      ```
    - Confirm `po_number: string | null` (Phase 43 already made it nullable; if the existing line says `string`, widen it to `string | null`).

    **Edit 2 — SELECT projection (D-15):**
    Locate the `.select(...)` call at line 182 (the list-projection one — the file has multiple selects; this is the one that returns rows for `getShipmentListData`). Append `, po_link_status, raw_po_reference` to the END of the projection string:
    ```ts
    .select(
      'id, po_number, shipment_number, container_number, destination_location, phase, eta, etd, target_delivery_date, is_at_risk, risk_reason, status, order_placement_date, master_bill_id, po_link_status, raw_po_reference',
      { count: 'exact' },
    )
    ```
    Append-at-end is intentional for minimal diff per D-15.

    **Edit 3 — .map() shapers (D-16):**
    Both `.map()` calls at lines ~237–253 and ~267–283 build a typed object from `s` (the row from Supabase). In EACH mapper, add the two new fields immediately after `po_number`:
    ```ts
    po_link_status: s.po_link_status,
    raw_po_reference: s.raw_po_reference,
    ```

    Do NOT modify other queries in this file (D-17 — hierarchy/MBL/container/lsp-entity projections are out of scope).
  </action>
  <verify>
    <automated>pnpm --filter web typecheck 2>&1 | grep -E "shipment-queries\\.ts" || echo "no typecheck errors in shipment-queries"</automated>
  </verify>
  <acceptance_criteria>
    - `grep -c "po_link_status" apps/web/app/home/[account]/shipments/_lib/server/shipment-queries.ts` returns at least `4` (1 in interface, 1 in SELECT string, 2 in mappers).
    - `grep -c "raw_po_reference" apps/web/app/home/[account]/shipments/_lib/server/shipment-queries.ts` returns at least `4`.
    - `grep -c "Database\\['public'\\]\\['Enums'\\]\\['shipment_po_link_status'\\]" apps/web/app/home/[account]/shipments/_lib/server/shipment-queries.ts` returns at least `1` (interface field type).
    - `grep -c "type Database" apps/web/app/home/[account]/shipments/_lib/server/shipment-queries.ts` returns at least `1` (or `Database` is imported as a type alongside Tables).
    - The SELECT string at line ~182 contains the literal substring `po_link_status, raw_po_reference` (verifiable by reading lines 178–190).
    - `pnpm --filter web typecheck` produces no NEW errors referencing `shipment-queries.ts` beyond pre-existing Phase 43 nullable-po_number errors documented in STATE.md.
  </acceptance_criteria>
  <done>Interface widened, projection extended, both mappers updated; typecheck has no new errors specific to this file.</done>
</task>

<task type="auto" tdd="true">
  <name>Task 2: Wire PoLinkStatusPill into Shipment List + Shipment Detail (table cell, page title, header card)</name>
  <files>apps/web/app/home/[account]/shipments/_components/shipment-table.tsx, apps/web/app/home/[account]/shipments/[shipmentId]/page.tsx, apps/web/app/home/[account]/shipments/[shipmentId]/_components/shipment-detail-header.tsx</files>
  <read_first>
    - apps/web/app/home/[account]/shipments/_components/po-link-status-pill.tsx (the component created in Plan 45-01)
    - apps/web/app/home/[account]/shipments/_components/shipment-table.tsx (full file — focus line 122 PO cell)
    - apps/web/app/home/[account]/shipments/[shipmentId]/page.tsx (read lines 80–120 — title prop at ~line 84 and breadcrumb at ~line 117)
    - apps/web/app/home/[account]/shipments/[shipmentId]/_components/shipment-detail-header.tsx (read lines 50–65 — PO Number row at ~line 58)
    - .planning/phases/45-confirm-loop-ui-pills/45-CONTEXT.md (D-10, D-12, D-13, D-14)
    - .planning/phases/45-confirm-loop-ui-pills/45-PATTERNS.md (sections at lines 213–272)
  </read_first>
  <behavior>
    - shipment-table.tsx: when `shipment.po_link_status === 'matched'`, render `shipment.po_number` plain text (existing behavior). Otherwise render `<PoLinkStatusPill status={shipment.po_link_status} rawPoReference={shipment.raw_po_reference} />`.
    - [shipmentId]/page.tsx: title is `\`PO ${shipment.po_number}\`` when matched (or po_number truthy); `\`Shipment ${shipment.shipment_number ?? '(no reference)'}\`` otherwise.
    - shipment-detail-header.tsx: PO Number row renders the bold `<p>{shipment.po_number}</p>` when matched/po_number truthy; renders `<PoLinkStatusPill ... />` otherwise. The "PO Number" label above stays unchanged (D-13 — do NOT relabel to "PO Reference").
    - Matched rows render byte-identically to pre-v1.12 in all three surfaces (success criterion #5).
  </behavior>
  <action>
    **Edit A — `apps/web/app/home/[account]/shipments/_components/shipment-table.tsx` (D-10):**
    1. Add import near the other component imports at the top:
       ```tsx
       import { PoLinkStatusPill } from './po-link-status-pill';
       ```
    2. At line 122 (the PO cell), replace:
       ```tsx
       <TableCell className="font-medium">{shipment.po_number}</TableCell>
       ```
       with:
       ```tsx
       <TableCell className="font-medium">
         {shipment.po_link_status === 'matched'
           ? shipment.po_number
           : (
             <PoLinkStatusPill
               status={shipment.po_link_status}
               rawPoReference={shipment.raw_po_reference}
             />
           )}
       </TableCell>
       ```

    **Edit B — `apps/web/app/home/[account]/shipments/[shipmentId]/page.tsx` (D-12):**
    At line ~84 (the `title={...}` prop), replace the existing expression with the breadcrumb-mirrored fallback:
    ```tsx
    title={
      shipment.po_link_status === 'matched' || shipment.po_number
        ? `PO ${shipment.po_number}`
        : `Shipment ${shipment.shipment_number ?? '(no reference)'}`
    }
    ```
    Do NOT change the breadcrumb at line ~117 (it already uses `shipment.shipment_number || shipment.po_number` which works for both cases).

    **Edit C — `apps/web/app/home/[account]/shipments/[shipmentId]/_components/shipment-detail-header.tsx` (D-13):**
    1. Add import near the other component imports:
       ```tsx
       import { PoLinkStatusPill } from '../../_components/po-link-status-pill';
       ```
       (Adjust the relative path to match the file's actual location — it is in `[shipmentId]/_components/`, so the pill at `_components/po-link-status-pill.tsx` is `../../_components/po-link-status-pill`. Verify against the existing relative imports in the same file before committing.)
    2. At lines ~53–59 (the PO Number block), replace:
       ```tsx
       <div>
         <p className="mb-0.5 text-xs font-medium uppercase tracking-wide text-gray-500">
           PO Number
         </p>
         <p className="text-2xl font-bold text-foreground">{shipment.po_number}</p>
       </div>
       ```
       with:
       ```tsx
       <div>
         <p className="mb-0.5 text-xs font-medium uppercase tracking-wide text-gray-500">
           PO Number
         </p>
         {shipment.po_link_status === 'matched' || shipment.po_number ? (
           <p className="text-2xl font-bold text-foreground">{shipment.po_number}</p>
         ) : (
           <PoLinkStatusPill
             status={shipment.po_link_status}
             rawPoReference={shipment.raw_po_reference}
           />
         )}
       </div>
       ```
    3. The `ShipmentDetail` prop type already includes the new fields via `Tables<'shipments'>` (`select('*')` per D-14). If the file uses a narrower type alias, widen it to include `po_link_status` and `raw_po_reference`. No projection change to `shipment-detail-queries.ts`.

    **Note on success criterion #5 (regression):**
    All three edits use the gate `shipment.po_link_status === 'matched'` (or `|| shipment.po_number`) so that for matched rows the rendered DOM is byte-identical to pre-v1.12.
  </action>
  <verify>
    <automated>pnpm --filter web typecheck 2>&1 | grep -E "(shipment-table|shipment-detail-header|\\[shipmentId\\]/page)\\.tsx" || echo "no new typecheck errors in render surfaces"</automated>
  </verify>
  <acceptance_criteria>
    - `grep -c "PoLinkStatusPill" apps/web/app/home/[account]/shipments/_components/shipment-table.tsx` returns at least `2` (1 import, 1 render).
    - `grep -c "shipment\\.po_link_status === 'matched'" apps/web/app/home/[account]/shipments/_components/shipment-table.tsx` returns `1`.
    - `grep -c "PoLinkStatusPill" apps/web/app/home/[account]/shipments/[shipmentId]/_components/shipment-detail-header.tsx` returns at least `2`.
    - `grep -c "Shipment \\${shipment.shipment_number" apps/web/app/home/[account]/shipments/[shipmentId]/page.tsx` returns `1` (D-12 fallback applied).
    - `grep -c "PO \\${shipment.po_number}" apps/web/app/home/[account]/shipments/[shipmentId]/page.tsx` returns `1` (matched-path render preserved).
    - `pnpm --filter web typecheck` produces no new errors in the three modified files.
    - `pnpm --filter web build` succeeds (final D-22 gate — the build catches any missed type or import error end-to-end).
    - "PO Number" label text in `shipment-detail-header.tsx` is unchanged (`grep -c "PO Number" .../shipment-detail-header.tsx` returns the same count as before — D-13 prohibits relabeling to "PO Reference").
  </acceptance_criteria>
  <done>All three render surfaces wire `PoLinkStatusPill` correctly for non-matched rows; matched-row render path unchanged; typecheck and build both succeed.</done>
</task>

</tasks>

<threat_model>
## Trust Boundaries

| Boundary | Description |
|----------|-------------|
| Server Component (page.tsx, shipment-queries.ts) → Authenticated user | RLS on `shipments` already gates SELECT by `accounts_memberships`; this plan only widens the projection — no privilege change |
| `raw_po_reference` rendered in DOM | Forwarder-supplied string rendered as JSX text — React auto-escapes |

## STRIDE Threat Register

| Threat ID | Category | Component | Disposition | Mitigation Plan |
|-----------|----------|-----------|-------------|-----------------|
| T-45-07 | T (Tampering) | XSS via `raw_po_reference` rendered in `<span>{rawPoReference}</span>` | mitigate | `PoLinkStatusPill` (Plan 45-01) renders the value as JSX text, not via `dangerouslySetInnerHTML`. React auto-escapes. No additional sanitization required. |
| T-45-08 | I (Information Disclosure) | List projection now exposes `raw_po_reference` to all users with SELECT on `shipments` | accept | `raw_po_reference` is operator-supplied data already gated by existing `shipments` RLS (account membership). No new boundary crossed. |
| T-45-09 | E (Elevation of Privilege) | New columns in projection accessible to unintended accounts | accept | RLS on `shipments` (gated by `has_role_on_account`) enforces row-level scoping irrespective of selected columns. Phase 43 added the columns under the same RLS policy. |
</threat_model>

<verification>
- `pnpm --filter web typecheck` passes without new errors in the four files modified.
- `pnpm --filter web build` succeeds end-to-end.
- `pnpm --filter web test` does not regress (no Vitest in this plan; existing harness in `upload-actions.po-optional.test.ts` from Plan 45-02 still green).
- Visual verification (deferred to HUMAN-UAT per D-20) — no e2e Playwright in this phase.
</verification>

<success_criteria>
- [ ] `ShipmentListItem` exposes `po_link_status` and `raw_po_reference`.
- [ ] List query projection includes both columns; both `.map()` shapers thread them through.
- [ ] Shipment List PO column renders `PoLinkStatusPill` for `'no_po'`/`'unmatched'`, plain `po_number` for `'matched'`.
- [ ] Shipment Detail page title falls back to `Shipment {shipment_number}` when `po_number` is null.
- [ ] Shipment Detail header card "PO Number" row renders `PoLinkStatusPill` for non-matched, bold `po_number` for matched.
- [ ] "PO Number" label is unchanged (no relabel to "PO Reference").
- [ ] `pnpm --filter web typecheck` and `pnpm --filter web build` both succeed (D-22 gate).
- [ ] Matched rows render byte-identically to pre-v1.12 (verified via the `=== 'matched'` ternary gate).
</success_criteria>

<output>
After completion, create `.planning/phases/45-confirm-loop-ui-pills/45-03-SUMMARY.md` per the GSD summary template.
</output>
