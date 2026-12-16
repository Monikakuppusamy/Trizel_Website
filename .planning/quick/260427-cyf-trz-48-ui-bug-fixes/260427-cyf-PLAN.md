---
id: 260427-cyf
title: TRZ-48 — PO Upload UI/UX bug fixes (9 bugs)
status: ready
mode: quick
created: 2026-04-26
branch: feat/trz13-multi-po-upload
scope:
  type: ui_only
  no_migrations: true
  no_schema_changes: true
  no_business_logic_changes: true
tags: [trz-48, purchase-orders, ui, polish]
---

<objective>
Fix 9 UI/UX bugs on the PO Upload feature (v1.10 / TRZ-13) on the existing
`feat/trz13-multi-po-upload` branch. Pure UI polish — no migrations, no schema
changes, no new server actions unless strictly required to surface fields the
loader already reads.

Output: 4 atomic commits across the PO list, upload preview, success state, and
detail page; each independently verifiable.
</objective>

<exploration_findings>
Verified by reading source on 2026-04-26:

- **Stat cards**: PO list (`po-list-client.tsx`) currently has NO stat cards.
  Rate Cards uses `rate-card-stats-cards.tsx` (Lucide icon top-right of header,
  `flex flex-row items-center justify-between space-y-0 pb-2`, colored 2xl
  bold value, muted xs description). Shipments uses `shipment-kpi-cards.tsx`
  (slightly different layout — no header icon, but same Card primitive). The
  Rate Cards pattern is the closer match for PO (icon + status colors).
  Adopt the Rate Cards pattern.
- **Duplicate Cancel**: `po-upload-page.tsx` lines 262-273 (top ghost) and
  351-360 (bottom outline) both render Cancel in the preview state. Keep the
  bottom outline (paired with Confirm) — it's the canonical action-bar slot.
- **Confirm Upload count**: `po-upload-page.tsx` line 383 — static `<Trans
  i18nKey=...confirmUpload defaults="Confirm Upload" />`. Need pluralized
  count: `Confirm Upload (N POs)`.
- **Error rows expandable**: `po-preview-table.tsx` currently AUTO-expands
  error/warning sub-rows under each PO row (always visible). Spec asks for
  chevron-toggle. Add a toggle button per errored/warning PO row, default
  collapsed for warnings, default EXPANDED for errors (so errors stay
  visible — they block confirm). Toggling state is local component state.
- **Empty state flash**: `po-list-client.tsx` line 134 gates empty state on
  `!hasPurchaseOrders` only — meaning during the post-upload navigation+revalidate
  there can be a brief render with an empty `purchaseOrders[]` before the
  fresh server data lands. Server-rendered page navigation via `next/link`
  + `revalidatePath` should already prevent this in practice (the new page
  renders with the fresh data). Need to verify behavior; if the flash exists
  it's likely a brief client cache miss. Defensive fix: gate empty state on
  a `mounted` flag using `useEffect` settle, OR (better) add
  `<Suspense>` boundary so the loader fully resolves before render. Simpler
  defensive fix: keep current logic but ensure the navigation from the
  confirmed-state CTA uses a hard navigation refresh (`router.refresh()` after
  `Link` lands) — but `next/link` + `revalidatePath` already does this.
  **Decision in plan:** since this branch already has `revalidatePath` in
  `confirmPoUpload` and the user reports a flash, the most likely cause is the
  empty-state branch firing during the brief moment before client-side
  RSC payload swap. Add a `useState`-tracked mounted gate so the empty state
  only renders after first paint settles (one frame), matching the React
  Query `isLoading && data===undefined` pattern. This is a 4-line fix.
- **View Purchase Orders CTA**: ALREADY EXISTS on confirmed state
  (`po-upload-page.tsx` lines 475-484). This bug may be misreported — verify
  in human-verify task; may already pass. If the missing CTA is on a *different*
  success surface (e.g. toast or inline success after the dialog flow in
  `po-upload-dialog.tsx`), check that file too and add CTA there.
- **Status pills**: `po-status-badge.tsx` uses ad-hoc Tailwind classes
  (`bg-blue-100 text-blue-800` etc.) instead of canonical `Badge` variants.
  Shipments uses `STATUS_VARIANTS` map → `<Badge variant={...}>`. Migrate PO
  to the same pattern: `draft → secondary`, `active → default`, `shipped →
  success`, `closed → outline`. Use the canonical Badge variants from
  `packages/ui/src/shadcn/badge.tsx`: `default | secondary | destructive |
  outline | success | warning | info`.
- **Line items table headers**: `po-line-items-section.tsx` has `<thead>`
  rendered (lines 105-129) but only shows when section is expanded.
  Sections default to expanded. Headers use `text-[11px] font-semibold
  uppercase tracking-wide text-muted-foreground` — same pattern as Shipments
  table — so they ARE there. The bug as reported may be a misobservation
  (perhaps user saw a section collapsed). Verify in human-verify task. If a
  real fix is needed, ensure `<thead>` renders even when section is collapsed
  (move thead outside the `{isExpanded && ...}` block) OR strengthen styling
  contrast. Default plan: bump header font weight + contrast (`text-foreground`
  instead of `text-muted-foreground`, `text-xs` instead of `text-[11px]`).
- **Linked shipments UUID**: `po-linked-shipments.tsx` line 100-101 already
  renders `shipment.shipment_number ?? '—'`, NOT the UUID. The query
  (`po-queries.ts:164`) joins `shipments!inner(id, shipment_number, status,
  eta)` and the mapping returns `shipment_number`. So the UUID claim must
  refer to a real-world case where `shipment_number` is null and the
  project's actual data shows `'—'` instead — OR a different rendering path.
  Bug as stated is to fall back to short UUID prefix when shipment_number
  is null AND make the cell a link to the shipment detail page.
  **Plan deliverable**: (a) wrap shipment number in `<Link
  href={`/home/${accountSlug}/shipments/${shipment.shipment_id}`}>`, (b)
  fallback to `shipment_id.slice(0, 8) + '…'` when shipment_number is null
  (instead of '—'), (c) add `data-test` for E2E.

All 9 bugs are pure UI fixes within `apps/web/app/home/[account]/purchase-orders/`
and a small edit to `purchase-orders.json` for new i18n keys.
</exploration_findings>

<context>
@.planning/STATE.md
@CLAUDE.md
@apps/web/app/home/[account]/purchase-orders/_components/po-list-client.tsx
@apps/web/app/home/[account]/purchase-orders/_components/po-upload-page.tsx
@apps/web/app/home/[account]/purchase-orders/_components/po-preview-table.tsx
@apps/web/app/home/[account]/purchase-orders/_components/po-status-badge.tsx
@apps/web/app/home/[account]/purchase-orders/_components/po-line-items-section.tsx
@apps/web/app/home/[account]/purchase-orders/_components/po-linked-shipments.tsx
@apps/web/app/home/[account]/rate-cards/_components/rate-card-stats-cards.tsx
@apps/web/app/home/[account]/shipments/_components/shipment-table.tsx
@apps/web/public/locales/en/purchase-orders.json
@packages/ui/src/shadcn/badge.tsx

<interfaces>
From apps/web/app/home/[account]/purchase-orders/_lib/po-schemas.ts:
```typescript
export type PurchaseOrderListItem = {
  id: string;
  po_number: string;
  store_name: string | null;
  country: string | null;
  po_type: 'ex_china' | 'local_pick';
  status: 'draft' | 'active' | 'shipped' | 'closed';
  created_at: string;
  line_item_count: number;
};

export type LinkedShipment = {
  link_id: string;
  shipment_id: string;
  shipment_number: string | null;
  status: string;
  eta: string | null;
  container_count: number;
};
```

From packages/ui/src/shadcn/badge.tsx:
```typescript
// Canonical Badge variants — use these, no ad-hoc Tailwind classes:
type BadgeVariant = 'default' | 'secondary' | 'destructive'
  | 'outline' | 'success' | 'warning' | 'info';
```

PO status → variant mapping (mirrors Shipments pattern):
- `draft`     → `secondary`  (gray, neutral — work in progress)
- `active`    → `default`    (primary, action-able)
- `shipped`   → `success`    (green, in motion)
- `closed`    → `outline`    (neutral, terminal)
</interfaces>
</context>

<tasks>

<task type="auto">
  <name>Task 1: PO list stat cards + status pill alignment (bugs 1, 7)</name>
  <files>
    apps/web/app/home/[account]/purchase-orders/_components/po-stats-cards.tsx (NEW),
    apps/web/app/home/[account]/purchase-orders/_components/po-status-badge.tsx,
    apps/web/app/home/[account]/purchase-orders/page.tsx,
    apps/web/app/home/[account]/purchase-orders/_components/po-list-client.tsx
  </files>
  <action>
    **Bug 1 — Stat cards on PO list**:
    1. Create new component `po-stats-cards.tsx` (server component, `async`)
       in the PO `_components/` dir. Mirror `rate-card-stats-cards.tsx`
       structure exactly (same Card layout, `flex flex-row items-center
       justify-between space-y-0 pb-2` header, Lucide icon top-right, 2xl
       bold value, muted xs description). Compute stats inline from the
       already-fetched `purchaseOrders: PurchaseOrderListItem[]` — do NOT add
       a new server query. Cards: `Total POs` (FileText icon),
       `Active` (CheckCircle, green), `Draft` (Clock, yellow),
       `Shipped` (Truck or Package icon, blue, count of status==='shipped').
       Accept `purchaseOrders: PurchaseOrderListItem[]` as prop and derive
       counts client-side — make this a CLIENT component (`'use client'`)
       since `PoListClient` is already client and we want zero new server
       round-trips.
    2. Render `<PoStatsCards purchaseOrders={purchaseOrders} />` at the top
       of `PoListClient` JSX, above the toolbar row (line 94 area).
    3. **Bug 7 — Status pills**: Refactor `po-status-badge.tsx` to use the
       canonical `Badge` variants. Replace the `STATUS_CLASSES` map with a
       `STATUS_VARIANTS` map: `draft → 'secondary'`, `active → 'default'`,
       `shipped → 'success'`, `closed → 'outline'`. Render
       `<Badge variant={STATUS_VARIANTS[status]} data-test="po-status-badge">
       {STATUS_LABELS[status]}</Badge>` — drop the ad-hoc `className` entirely.
       Keep `PoTypeBadge` unchanged (it already uses `variant="outline"`).
    4. Add i18n keys to `apps/web/public/locales/en/purchase-orders.json`
       under `"list.stats"`: `total`, `active`, `draft`, `shipped`,
       `totalDescription`, `activeDescription`, `draftDescription`,
       `shippedDescription`. Use these via `<Trans>` in the new stats
       component.
  </action>
  <verify>
    <automated>pnpm --filter web typecheck</automated>
    Manual visual: open `/home/{slug}/purchase-orders` — confirm 4 stat
    cards render with same shape/spacing/typography as Rate Cards. Confirm
    status pills in the table use canonical Badge colors (no ad-hoc
    `bg-blue-100`).
  </verify>
  <done>
    - `po-stats-cards.tsx` exists and renders 4 cards using `Card` primitives
      from `@kit/ui/card`.
    - `po-status-badge.tsx` no longer references `STATUS_CLASSES`; uses
      `Badge variant=...`.
    - `pnpm --filter web typecheck` passes.
    - `grep -n 'bg-blue-100\|bg-green-100\|bg-neutral-100'
      apps/web/app/home/\[account\]/purchase-orders/_components/po-status-badge.tsx`
      returns zero matches.
    - Stat cards visible above the toolbar on PO list page.
    - Commit: `fix(trz-48): align PO list stat cards and status pills with design system`
  </done>
</task>

<task type="auto">
  <name>Task 2: Upload preview — remove duplicate Cancel, add dynamic count, expandable error rows (bugs 2, 3, 4)</name>
  <files>
    apps/web/app/home/[account]/purchase-orders/_components/po-upload-page.tsx,
    apps/web/app/home/[account]/purchase-orders/_components/po-preview-table.tsx,
    apps/web/public/locales/en/purchase-orders.json
  </files>
  <action>
    **Bug 2 — Duplicate Cancel**:
    Remove the TOP ghost Cancel button (`po-upload-page.tsx` lines ~262-273,
    inside the `flex items-center justify-between` div above the stat cards).
    Keep ONLY the bottom outline Cancel paired with Confirm (lines ~351-360).
    Adjust the top file-meta strip layout: change `flex items-center
    justify-between` to a single column, dropping the now-orphan right side.

    **Bug 3 — Dynamic PO count on Confirm Upload**:
    Update the Confirm button label (line ~383). Replace the static
    `<Trans i18nKey="...confirmUpload" defaults="Confirm Upload" />` with
    a pluralized variant that includes the count of READY POs (the count
    that will actually be saved — exclude errored ones to match button
    behavior, since errored POs block confirm). Use:
    ```tsx
    const readyCount = parsedPos.filter(
      p => p.po_number !== '__no_po__' && p.errors.length === 0
    ).length;
    <Trans
      i18nKey="purchase-orders:upload.actions.confirmUploadCount"
      values={{ count: readyCount }}
      defaults_one="Confirm Upload ({{count}} PO)"
      defaults_other="Confirm Upload ({{count}} POs)"
    />
    ```
    Add the new keys to `purchase-orders.json` under
    `"upload.actions"`:
    ```json
    "confirmUploadCount_one": "Confirm Upload ({{count}} PO)",
    "confirmUploadCount_other": "Confirm Upload ({{count}} POs)"
    ```
    Keep the `confirmUpload` key for backwards-compat (it's referenced in
    the test file `po-upload-page.test.tsx` — leave the key, just stop
    using it). Importing-state Trans (`upload.actions.importing`) stays
    unchanged.

    **Bug 4 — Expandable error rows**:
    Refactor `po-preview-table.tsx` to add a chevron toggle on each PO row
    that has errors or warnings:
    1. Convert to a stateful client component (already `'use client'` —
       no change). Add `useState<Set<string>>` tracking which po_numbers
       are expanded. Default-expand error POs (auto-include all
       `po.errors.length > 0` po_numbers in the initial Set). Default
       collapse warning-only POs (don't include them in initial Set).
    2. Add a leading icon-only column to each main `<tr>` row. For PO rows
       with errors or warnings, render a `<button>` with
       `<ChevronDown />` (expanded) or `<ChevronRight />` (collapsed) that
       toggles the po_number in the Set. For clean rows (no errors/warnings),
       render an empty cell — no button. Add `colSpan` adjustment as needed
       (current is 4; new is 5 with the chevron column).
    3. Conditionally render the error sub-rows + warning sub-rows ONLY
       when `expanded.has(po.po_number)` is true. Keep the existing
       error-first-then-warnings ordering and existing styling.
    4. Add `data-test="preview-error-toggle"` to the chevron button and
       `aria-expanded={expanded.has(po.po_number)}` for a11y. Remove the
       existing `aria-expanded` from the parent `<tr>` (line ~92) — that
       was for always-visible state; the new semantic carrier is the
       button itself.
    5. Add a small status-line summary BEFORE the table: e.g. "3 POs with
       errors expanded — click to collapse". Use new i18n key
       `purchase-orders:previewTable.errorRowsExpanded` with `count`. Skip
       this line when no errored POs exist.

    Add new i18n keys to `purchase-orders.json` under `"previewTable"`:
    ```json
    "errorRowsExpanded_one": "{{count}} PO with errors — click chevron to collapse",
    "errorRowsExpanded_other": "{{count}} POs with errors — click chevron to collapse",
    "toggleAriaLabel": "Toggle error details for PO {{poNumber}}"
    ```

    Keep the existing `__no_po__` orphan-bucket label rendering — that
    bucket has its own error rows and should also expand/collapse.
  </action>
  <verify>
    <automated>pnpm --filter web typecheck</automated>
    <automated>pnpm --filter web test -- po-preview-table</automated>
    <automated>pnpm --filter web test -- po-upload-page</automated>
    Manual: upload a file with mix of clean/errored/warning POs.
    Confirm:
    - Only ONE Cancel button visible in preview state (the bottom outline)
    - Confirm button reads `Confirm Upload (N POs)` matching the green
      "Ready" stat card
    - Errored rows show chevron-down and expand by default
    - Clicking chevron collapses the error sub-rows
    - Warning-only rows show chevron-right (collapsed) by default
    - Clean rows have no chevron
  </verify>
  <done>
    - `grep -c 'po-cancel-btn'
      apps/web/app/home/\[account\]/purchase-orders/_components/po-upload-page.tsx`
      returns 1 (was 2).
    - `po-upload-page.tsx` Confirm button uses `confirmUploadCount_one/_other`
      i18n key with `values={{ count: readyCount }}`.
    - `po-preview-table.tsx` imports `useState` from react and renders a
      ChevronDown/ChevronRight toggle button on errored/warning rows.
    - Existing tests in `__tests__/po-preview-table.test.tsx` and
      `__tests__/po-upload-page.test.tsx` still pass (update test
      assertions if button text changed — preserve assertion intent).
    - Commit: `fix(trz-48): upload preview UX — single Cancel, dynamic count, expandable error rows`
  </done>
</task>

<task type="auto">
  <name>Task 3: Empty-state flash + verify View POs CTA exists (bugs 5, 6)</name>
  <files>
    apps/web/app/home/[account]/purchase-orders/_components/po-list-client.tsx,
    apps/web/app/home/[account]/purchase-orders/_components/po-upload-page.tsx,
    apps/web/app/home/[account]/purchase-orders/_components/po-upload-dialog.tsx
  </files>
  <action>
    **Bug 5 — Empty state flash**:
    Add a settle gate to `po-list-client.tsx` to suppress the empty state
    during the post-navigation reflow. Pattern:
    1. Add at top of `PoListClient` body:
    ```tsx
    const [hasMounted, setHasMounted] = useState(false);
    useEffect(() => {
      setHasMounted(true);
    }, []);
    ```
    2. Change the empty-state branch (line ~134) from:
    ```tsx
    {!hasPurchaseOrders ? (
      <PoEmptyState ... />
    )
    ```
    to:
    ```tsx
    {!hasPurchaseOrders && hasMounted ? (
      <PoEmptyState ... />
    ) : !hasPurchaseOrders ? (
      // Pre-mount: render a minimal skeleton instead of empty state to
      // avoid the post-upload empty-state flash. The fresh data lands
      // within the first effect tick.
      <div className="py-12" data-test="po-list-loading-skeleton" />
    )
    ```
    Keep the rest of the ternary chain intact.

    **Bug 6 — View Purchase Orders CTA**:
    The CTA already exists in `po-upload-page.tsx` lines 475-484 (confirmed
    state). Verify it's also surfaced when the upload happens via
    `po-upload-dialog.tsx` (the dialog flow used from the PO list page).
    Read `po-upload-dialog.tsx`. If the dialog has its own success state
    that lacks the CTA, add it there too — render a primary
    `<Button asChild><Link href="/home/{slug}/purchase-orders">View
    Purchase Orders</Link></Button>` after the success message, AND
    auto-close the dialog with `onOpenChange(false)` after the user clicks
    (so they land back on the now-fresh PO list).

    Use the existing i18n key `purchase-orders:upload.confirmed.viewButton`
    — no new keys needed.

    If the dialog already has the CTA, this sub-task is a no-op (just
    verify and document in the commit message).
  </action>
  <verify>
    <automated>pnpm --filter web typecheck</automated>
    Manual: upload a PO end-to-end. Confirm:
    - On the post-confirm success screen, the "View Purchase Orders" button
      is visible
    - Clicking it lands on the PO list with the new POs visible
    - During the brief moment of navigation, NO empty-state ("No purchase
      orders yet") flash appears
    - After navigation lands and data is empty (separate test on a fresh
      empty account), the empty state renders normally on second tick
  </verify>
  <done>
    - `po-list-client.tsx` imports `useEffect` from react and uses a
      `hasMounted` gate before rendering `<PoEmptyState />`.
    - `po-upload-dialog.tsx` reviewed — either already has the CTA or has
      one added.
    - `pnpm --filter web typecheck` passes.
    - Commit: `fix(trz-48): suppress empty-state flash post-upload + ensure View POs CTA`
  </done>
</task>

<task type="auto">
  <name>Task 4: PO detail page — line items headers + linked-shipments link/UUID fallback (bugs 8, 9)</name>
  <files>
    apps/web/app/home/[account]/purchase-orders/_components/po-line-items-section.tsx,
    apps/web/app/home/[account]/purchase-orders/_components/po-linked-shipments.tsx
  </files>
  <action>
    **Bug 8 — Line items table missing/faint headers**:
    In `po-line-items-section.tsx`, the `<thead>` exists but only renders
    when the section is expanded (inside `{isExpanded && ...}` on line ~99).
    Two-part fix:
    1. Strengthen header contrast: change all `<th>` cells from
       `text-[11px] font-semibold uppercase tracking-wide text-muted-foreground`
       to `text-xs font-semibold uppercase tracking-wide text-foreground` —
       slightly larger font, full foreground color (matches the canonical
       Shipments pattern of `text-[11px] uppercase tracking-wide
       text-muted-foreground` while still being readable; we go ONE step
       darker since the user reports they can't see the headers).
    2. Verify the `<thead>` always renders when section is expanded
       (it does — no code change needed). If the section is collapsed and
       items are non-empty, keep the existing collapsed behavior — the
       chevron controls visibility intentionally.
    3. Update the column labels to wrap each in `<Trans>` for i18n
       consistency. Add to `purchase-orders.json` under a new
       `"detail.lineItems.columns"` namespace:
       `itemNo`, `supplierItem`, `description`, `supplier`, `qty`,
       `unitPrice`, `total`. Replace the current hardcoded strings.

    **Bug 9 — Linked shipments UUID + link**:
    In `po-linked-shipments.tsx` line ~99-102, the cell currently renders:
    ```tsx
    <TableCell className="font-medium">
      {shipment.shipment_number ?? '—'}
    </TableCell>
    ```
    Replace with a link that:
    1. Wraps the shipment_number (or fallback) in a `<Link href={`/home/${accountSlug}/shipments/${shipment.shipment_id}`}>`
       from `next/link` (import at top — `import Link from 'next/link';`).
    2. Falls back to a short UUID prefix when shipment_number is null:
       `${shipment.shipment_id.slice(0, 8)}…` (instead of `'—'`).
    3. Adds the `<Link>` styling: `font-medium text-primary hover:underline`.
    4. Adds `data-test="linked-shipment-link"` and
       `data-shipment-id={shipment.shipment_id}` for E2E.

    Final cell:
    ```tsx
    <TableCell>
      <Link
        href={`/home/${accountSlug}/shipments/${shipment.shipment_id}`}
        className="font-medium text-primary hover:underline"
        data-test="linked-shipment-link"
        data-shipment-id={shipment.shipment_id}
      >
        {shipment.shipment_number ?? `${shipment.shipment_id.slice(0, 8)}…`}
      </Link>
    </TableCell>
    ```

    NOTE: This task does NOT change the `getLinkedShipments` query. The
    query already returns `shipment_number` from the `shipments` table.
    No migration needed. If `shipment_number` is null in real data, the
    short UUID prefix is the documented fallback (per spec).

    Verify the shipments detail route is `/home/{slug}/shipments/{id}` —
    `apps/web/app/home/[account]/shipments/[shipmentId]/` — confirm the
    param name is `shipmentId` not `id` and adjust the href accordingly.
    (Per `ls` of the directory in exploration: it's `[shipmentId]` — so
    the href is correct conceptually but the URL segment value just needs
    to be the shipment_id; Next.js doesn't care about the param name in
    the URL.)
  </action>
  <verify>
    <automated>pnpm --filter web typecheck</automated>
    Manual on PO detail page:
    - Line items table headers visible and readable in both light/dark mode
    - Linked shipments cell renders shipment_number when present
    - For shipments with null shipment_number, renders an 8-char UUID prefix
      with `…` suffix (e.g. `b3f2a91c…`)
    - Clicking the cell navigates to the shipment detail page
    - Hover shows underline (link affordance)
  </verify>
  <done>
    - `po-line-items-section.tsx` `<th>` classes use `text-xs` and
      `text-foreground` (not `text-[11px] text-muted-foreground`).
    - Column header labels wrapped in `<Trans>` with new i18n keys.
    - `po-linked-shipments.tsx` imports `Link` from `next/link`.
    - Shipment cell wraps content in `<Link href=...>` with
      `data-test="linked-shipment-link"`.
    - Null `shipment_number` falls back to `shipment_id.slice(0, 8) + '…'`.
    - `pnpm --filter web typecheck` passes.
    - Commit: `fix(trz-48): PO detail line items headers + linked shipments link with UUID fallback`
  </done>
</task>

</tasks>

<verification>
After all 4 tasks complete:

```bash
# All typechecks pass
pnpm --filter web typecheck

# Existing PO upload tests still green
pnpm --filter web test -- purchase-orders

# Lint clean
pnpm --filter web lint -- apps/web/app/home/\[account\]/purchase-orders

# No ad-hoc Tailwind status colors left in po-status-badge
grep -c 'bg-blue-100\|bg-green-100\|bg-neutral-100\|bg-muted text-muted-foreground' \
  apps/web/app/home/\[account\]/purchase-orders/_components/po-status-badge.tsx
# Expected: 0
```

Visual UAT (human-verify, not blocking):
- PO list: 4 stat cards, canonical Badge status pills
- PO upload preview: single Cancel, dynamic count "Confirm Upload (3 POs)",
  chevron-toggle error rows
- PO upload success: View Purchase Orders CTA visible
- PO list post-upload: no empty-state flash, new POs visible
- PO detail: line items table headers visible, linked shipments link to
  shipment detail and show UUID prefix when shipment_number null
</verification>

<success_criteria>
- 4 atomic commits on `feat/trz13-multi-po-upload` branch, each independently
  revertable
- All 9 bugs fixed or verified-already-fixed (bugs 6, 8 may be partial no-ops)
- Zero new migrations, zero schema changes, zero new server actions
- Zero ad-hoc Tailwind status classes (use canonical Badge variants)
- All user-facing strings use `<Trans>` with keys in `purchase-orders.json`
- `pnpm --filter web typecheck` passes
- Existing PO upload tests pass (update text assertions if button label changed)
</success_criteria>

<output>
After completion, append a brief summary to
`.planning/quick/260427-cyf-trz-48-ui-bug-fixes/260427-cyf-SUMMARY.md`
listing the 4 commit SHAs and the bug-by-bug disposition (fixed / verified-already-fixed).
</output>
