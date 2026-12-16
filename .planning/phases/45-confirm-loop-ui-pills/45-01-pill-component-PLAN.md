---
phase: 45-confirm-loop-ui-pills
plan: 01
type: execute
wave: 1
depends_on: []
files_modified:
  - apps/web/app/home/[account]/shipments/_components/po-link-status-pill.tsx
  - apps/web/app/home/[account]/shipments/_components/__tests__/po-link-status-pill.test.tsx
autonomous: true
requirements: [POOPT-PILL-01, POOPT-PILL-02, POOPT-PILL-03, POOPT-PILL-04, POOPT-PILL-05]

must_haves:
  truths:
    - "PoLinkStatusPill renders amber 'Unmatched' Badge for status='unmatched'"
    - "PoLinkStatusPill renders grey 'No PO' Badge for status='no_po'"
    - "PoLinkStatusPill returns null for status='matched' (caller renders po_number plain)"
    - "When status='unmatched' and rawPoReference is non-empty, the raw value renders inline next to the pill"
    - "Component test asserts all four behaviors"
  artifacts:
    - path: "apps/web/app/home/[account]/shipments/_components/po-link-status-pill.tsx"
      provides: "PoLinkStatusPill presentational component"
      contains: "export function PoLinkStatusPill"
    - path: "apps/web/app/home/[account]/shipments/_components/__tests__/po-link-status-pill.test.tsx"
      provides: "Vitest + RTL tests for the pill component"
      contains: "describe('PoLinkStatusPill'"
  key_links:
    - from: "po-link-status-pill.tsx"
      to: "@kit/ui/badge"
      via: "Badge import with variant='secondary' (no_po) and variant='warning' (unmatched)"
      pattern: "import.*Badge.*from.*@kit/ui/badge"
    - from: "po-link-status-pill.tsx"
      to: "@kit/supabase/database"
      via: "Database['public']['Enums']['shipment_po_link_status'] type import"
      pattern: "Database\\['public'\\]\\['Enums'\\]\\['shipment_po_link_status'\\]"
---

<objective>
Create the `PoLinkStatusPill` presentational component used by the Shipment List PO column and the Shipment Detail header card to render amber `Unmatched` and grey `No PO` pills, with the verbatim `raw_po_reference` displayed inline next to the amber pill (per D-01, D-03, D-19).

Purpose: Provides a single, type-safe entry point for both list and detail callers (Plan 45-03 wires it in) so the `'matched'` render path stays byte-identical to today (success criterion #5).

Output:
- New file: `po-link-status-pill.tsx` — `'use client'` wrapper around `@kit/ui` `Badge`.
- New file: `po-link-status-pill.test.tsx` — Vitest + RTL coverage of all three status branches.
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
@packages/ui/src/shadcn/badge.tsx
@apps/web/app/home/[account]/shipments/_components/shipment-table.tsx

<interfaces>
<!-- Type the `status` prop from generated DB types. Source: apps/web/lib/database.types.ts:18065 -->
From `@kit/supabase/database`:
```ts
type ShipmentPoLinkStatus = Database['public']['Enums']['shipment_po_link_status'];
// Enum values: 'matched' | 'unmatched' | 'no_po'
```

From `@kit/ui/badge` (packages/ui/src/shadcn/badge.tsx:11–18):
```ts
// Variants used: 'secondary' (grey, for no_po), 'warning' (amber, for unmatched)
```
</interfaces>
</context>

<tasks>

<task type="auto" tdd="true">
  <name>Task 1: Create PoLinkStatusPill component</name>
  <files>apps/web/app/home/[account]/shipments/_components/po-link-status-pill.tsx</files>
  <read_first>
    - .planning/phases/45-confirm-loop-ui-pills/45-CONTEXT.md (D-01, D-02, D-03)
    - .planning/phases/45-confirm-loop-ui-pills/45-PATTERNS.md (po-link-status-pill.tsx section, lines 24–83)
    - packages/ui/src/shadcn/badge.tsx (confirm `secondary` and `warning` variants exist)
    - apps/web/app/home/[account]/shipments/_components/shipment-table.tsx (Badge import + status-driven variant pattern)
  </read_first>
  <behavior>
    - Test 1: status='unmatched' + rawPoReference='LOV-X' → renders Badge text "Unmatched" AND text "LOV-X" visible (`screen.getByText`).
    - Test 2: status='no_po' → renders Badge text "No PO" with `variant='secondary'` (assert via class or data-test).
    - Test 3: status='matched' → component returns null; `container.firstChild === null`.
    - Test 4: status='unmatched' + rawPoReference=null → Badge "Unmatched" renders; no mono span sibling.
  </behavior>
  <action>
    Create `apps/web/app/home/[account]/shipments/_components/po-link-status-pill.tsx` exactly as below (per D-01, D-03, and PATTERNS lines 51–76). Hardcoded English labels per D-02 — NO `<Trans>` component, NO i18n in this phase.

    ```tsx
    'use client';

    import { Badge } from '@kit/ui/badge';
    import type { Database } from '@kit/supabase/database';

    type ShipmentPoLinkStatus = Database['public']['Enums']['shipment_po_link_status'];

    interface PoLinkStatusPillProps {
      status: ShipmentPoLinkStatus;
      rawPoReference?: string | null;
      className?: string;
    }

    export function PoLinkStatusPill({
      status,
      rawPoReference,
      className,
    }: PoLinkStatusPillProps) {
      if (status === 'matched') return null;

      if (status === 'no_po') {
        return (
          <Badge
            variant="secondary"
            className={className}
            data-test="po-link-pill-no-po"
          >
            No PO
          </Badge>
        );
      }

      // status === 'unmatched'
      return (
        <span className="inline-flex items-center" data-test="po-link-pill-unmatched">
          <Badge variant="warning" className={className}>
            Unmatched
          </Badge>
          {rawPoReference ? (
            <span className="ml-2 font-mono text-xs text-muted-foreground">
              {rawPoReference}
            </span>
          ) : null}
        </span>
      );
    }
    ```

    Notes:
    - `'use client'` directive is required (presentational component under `_components/`).
    - Type `status` from `Database['public']['Enums']['shipment_po_link_status']` per D-01 — never hand-roll the union.
    - `className` prop is included (D-01 Claude's discretion / cleaner detail-header layout).
    - `data-test` attributes per `packages/ui/AGENTS.md`.
  </action>
  <verify>
    <automated>pnpm --filter web typecheck 2>&1 | grep -E "po-link-status-pill" || echo "no typecheck errors in pill component"</automated>
  </verify>
  <acceptance_criteria>
    - File exists at `apps/web/app/home/[account]/shipments/_components/po-link-status-pill.tsx`.
    - `grep -c "export function PoLinkStatusPill" apps/web/app/home/[account]/shipments/_components/po-link-status-pill.tsx` returns `1`.
    - `grep -c "variant=\"warning\"" apps/web/app/home/[account]/shipments/_components/po-link-status-pill.tsx` returns `1`.
    - `grep -c "variant=\"secondary\"" apps/web/app/home/[account]/shipments/_components/po-link-status-pill.tsx` returns `1`.
    - `grep -c "if (status === 'matched') return null" apps/web/app/home/[account]/shipments/_components/po-link-status-pill.tsx` returns `1`.
    - `grep -c "Database\\['public'\\]\\['Enums'\\]\\['shipment_po_link_status'\\]" apps/web/app/home/[account]/shipments/_components/po-link-status-pill.tsx` returns `1`.
    - File contains `'use client';` as the first non-comment line.
  </acceptance_criteria>
  <done>Component file written; `pnpm --filter web typecheck` does not produce new errors referencing `po-link-status-pill.tsx`.</done>
</task>

<task type="auto" tdd="true">
  <name>Task 2: Vitest + RTL tests for PoLinkStatusPill</name>
  <files>apps/web/app/home/[account]/shipments/_components/__tests__/po-link-status-pill.test.tsx</files>
  <read_first>
    - apps/web/app/home/[account]/shipments/_components/po-link-status-pill.tsx (the component just created in Task 1)
    - .planning/phases/45-confirm-loop-ui-pills/45-PATTERNS.md (po-link-status-pill.test.tsx section, lines 86–102)
    - apps/web/app/home/[account]/rate-cards/_components/__tests__/currency-display.test.tsx (closest harness analog — read for `import` pattern + `render`/`screen` usage)
  </read_first>
  <behavior>
    - "renders Unmatched badge + raw reference when status=unmatched and rawPoReference is set"
    - "renders No PO badge when status=no_po"
    - "returns null when status=matched"
    - "renders Unmatched badge without mono raw-reference span when rawPoReference is null"
  </behavior>
  <action>
    Create `apps/web/app/home/[account]/shipments/_components/__tests__/po-link-status-pill.test.tsx` per D-19. Use the same Vitest + RTL imports as `apps/web/app/home/[account]/rate-cards/_components/__tests__/currency-display.test.tsx`.

    Test cases (D-19, PATTERNS 97–102):

    ```tsx
    import { describe, expect, it } from 'vitest';
    import { render, screen } from '@testing-library/react';
    import React from 'react';

    import { PoLinkStatusPill } from '../po-link-status-pill';

    describe('PoLinkStatusPill', () => {
      it('renders Unmatched badge with raw reference inline when status=unmatched', () => {
        render(<PoLinkStatusPill status="unmatched" rawPoReference="LOV-999" />);
        expect(screen.getByText('Unmatched')).toBeInTheDocument();
        expect(screen.getByText('LOV-999')).toBeInTheDocument();
      });

      it('renders Unmatched badge alone when rawPoReference is null', () => {
        render(<PoLinkStatusPill status="unmatched" rawPoReference={null} />);
        expect(screen.getByText('Unmatched')).toBeInTheDocument();
        // No mono span sibling — no other text node beyond the Badge label
        expect(screen.queryByText(/LOV-/)).toBeNull();
      });

      it('renders No PO badge when status=no_po', () => {
        render(<PoLinkStatusPill status="no_po" />);
        expect(screen.getByText('No PO')).toBeInTheDocument();
      });

      it('returns null when status=matched', () => {
        const { container } = render(<PoLinkStatusPill status="matched" />);
        expect(container.firstChild).toBeNull();
      });
    });
    ```

    If the project uses a global `vitest.setup.ts` that already imports `@testing-library/jest-dom`, the `toBeInTheDocument()` matcher is available. If `pnpm --filter web test` reports a missing matcher, fall back to `expect(screen.queryByText('Unmatched')).not.toBeNull();`.
  </action>
  <verify>
    <automated>pnpm --filter web test po-link-status-pill</automated>
  </verify>
  <acceptance_criteria>
    - Test file exists at `apps/web/app/home/[account]/shipments/_components/__tests__/po-link-status-pill.test.tsx`.
    - `pnpm --filter web test po-link-status-pill` reports 4 tests passing, 0 failing.
    - `grep -c "PoLinkStatusPill" apps/web/app/home/[account]/shipments/_components/__tests__/po-link-status-pill.test.tsx` returns at least `5` (one import + four render calls).
    - Test for `status='matched'` asserts `container.firstChild` is null.
  </acceptance_criteria>
  <done>4/4 vitest cases pass for `po-link-status-pill.test.tsx`.</done>
</task>

</tasks>

<threat_model>
## Trust Boundaries

| Boundary | Description |
|----------|-------------|
| (none new) | Pure presentational component; no network, no DB, no user input crosses a boundary in this plan |

## STRIDE Threat Register

| Threat ID | Category | Component | Disposition | Mitigation Plan |
|-----------|----------|-----------|-------------|-----------------|
| T-45-01 | I (Information Disclosure) | `PoLinkStatusPill` rendering `rawPoReference` | accept | `raw_po_reference` is operator-supplied data already visible to authenticated team members per existing `shipments` RLS (`accounts_memberships`-gated). Rendering it inline on a page the user already reaches via RLS does not cross a new trust boundary. |
| T-45-02 | T (Tampering) | XSS via `rawPoReference` | mitigate | React auto-escapes the string when rendered as JSX text. No `dangerouslySetInnerHTML` is used. No additional sanitization required. |
</threat_model>

<verification>
- `pnpm --filter web test po-link-status-pill` → 4/4 green.
- `pnpm --filter web typecheck` → no new errors referencing `po-link-status-pill.tsx`.
- `grep -c "import { PoLinkStatusPill }" apps/web/app/home/[account]/shipments/` will be exercised by Plan 45-03 — not asserted here.
</verification>

<success_criteria>
- [ ] `po-link-status-pill.tsx` exists and exports `PoLinkStatusPill`.
- [ ] Component returns `null` for `status='matched'` (verified by test).
- [ ] Component renders `<Badge variant="warning">Unmatched</Badge>` for `status='unmatched'`.
- [ ] Component renders `<Badge variant="secondary">No PO</Badge>` for `status='no_po'`.
- [ ] When `status='unmatched'` and `rawPoReference` is non-empty, the raw value renders inline (`font-mono text-xs text-muted-foreground`, `ml-2`).
- [ ] All 4 Vitest tests pass.
</success_criteria>

<output>
After completion, create `.planning/phases/45-confirm-loop-ui-pills/45-01-SUMMARY.md` per the GSD summary template.
</output>
