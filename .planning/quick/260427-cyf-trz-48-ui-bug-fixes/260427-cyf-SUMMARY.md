---
id: 260427-cyf
title: TRZ-48 — PO Upload UI/UX bug fixes (9 bugs)
status: complete
mode: quick
completed: 2026-04-27T00:00:00Z
commits: [a58f0f7b, 2d02f95f, 4eafaeb6, b7afafe6]
---

## Summary

4 atomic commits fixing 9 UI/UX bugs across the PO Upload feature (v1.10 / TRZ-13) — no migrations, no schema changes, no new server actions.

## Bug-by-Bug Disposition

### Commit 1 — `a58f0f7b` — Stat cards + status pills (Bugs 1, 7)

**Bug 1 — Stat cards on PO list** — FIXED
- Created `po-stats-cards.tsx` (client component) mirroring `rate-card-stats-cards.tsx` pattern: 4 cards (Total/Active/Draft/Shipped) using `Card` + Lucide icons + `text-2xl font-bold` values
- Rendered `<PoStatsCards purchaseOrders={purchaseOrders} />` above the toolbar in `PoListClient`, gated on `hasPurchaseOrders`
- Files: `_components/po-stats-cards.tsx` (new), `_components/po-list-client.tsx`

**Bug 7 — Status pills use ad-hoc Tailwind classes** — FIXED
- Replaced `STATUS_CLASSES` map with `STATUS_VARIANTS`: `draft→secondary`, `active→default`, `shipped→success`, `closed→outline`
- `<Badge variant={STATUS_VARIANTS[status]}>` — no more `bg-blue-100`, `bg-green-100`, `bg-neutral-100`
- Files: `_components/po-status-badge.tsx`

i18n added: `list.stats.*` (total, active, draft, shipped + descriptions)

---

### Commit 2 — `2d02f95f` — Upload preview UX (Bugs 2, 3, 4)

**Bug 2 — Duplicate Cancel buttons** — FIXED
- Removed the top ghost Cancel button from the file-metadata strip in the preview state
- Only the bottom outline Cancel (paired with Confirm in the action bar) remains
- Files: `_components/po-upload-page.tsx`
- Test updated: `__tests__/po-upload-page.test.tsx` — fixed cancel button index, updated UPLD-05 test description

**Bug 3 — Static "Confirm Upload" label** — FIXED
- Compute `readyCount` = POs with `po_number !== '__no_po__'` and `errors.length === 0`
- Confirm button uses `confirmUploadCount` i18n key with `values={{ count: readyCount }}`
- JSON: `"confirmUploadCount_one": "Confirm Upload ({{count}} PO)"`, `_other` variant
- Files: `_components/po-upload-page.tsx`

**Bug 4 — Error rows always expanded, no chevron toggle** — FIXED
- Refactored `po-preview-table.tsx` to use `useState<Set<string>>` for expanded rows
- Errored POs default-expanded; warning-only POs default-collapsed; clean rows have no chevron
- Chevron toggle button with `data-test="preview-error-toggle"` and `aria-expanded`
- Summary line above table: "N POs with errors — click chevron to collapse"
- Added 5th column (chevron) to table; sub-rows conditioned on `isExpanded`
- Files: `_components/po-preview-table.tsx`
- Test updated: `__tests__/po-preview-table.test.tsx` — added ChevronDown/ChevronRight to lucide mock

i18n added: `upload.actions.confirmUploadCount`, `previewTable.errorRowsExpanded`, `previewTable.toggleAriaLabel`

---

### Commit 3 — `4eafaeb6` — Empty-state flash + View POs CTA (Bugs 5, 6)

**Bug 5 — Empty-state flash post-upload** — FIXED
- Added `hasMounted` gate (`useState(false)` + `useEffect(() => setHasMounted(true), [])`) in `PoListClient`
- Empty state renders only when `!hasPurchaseOrders && hasMounted`; pre-mount renders a blank `<div className="py-12">` placeholder
- Files: `_components/po-list-client.tsx`

**Bug 6 — Missing View Purchase Orders CTA** — VERIFIED ALREADY FIXED
- The CTA exists at `po-upload-page.tsx` lines 475-484: `<Button asChild><Link href=...>View Purchase Orders</Link></Button>`
- `po-upload-dialog.tsx` uses a different flow (AI extraction → navigate to review page) with no in-dialog success state — no CTA needed there
- No code change required

---

### Commit 4 — `b7afafe6` — PO detail page (Bugs 8, 9)

**Bug 8 — Line items table headers faint/invisible** — FIXED
- Changed all `<th>` classes from `text-[11px] text-muted-foreground` to `text-xs text-foreground` — larger font, full foreground color
- Wrapped column labels in `<Trans>` with new i18n keys under `detail.lineItems.columns`
- Files: `_components/po-line-items-section.tsx`

**Bug 9 — Linked shipments show UUID / no link** — FIXED
- Wrapped shipment_number cell in `<Link href={/home/${accountSlug}/shipments/${shipment.shipment_id}}>` from `next/link`
- Falls back to `${shipment.shipment_id.slice(0, 8)}…` when `shipment_number` is null
- Link styled: `font-medium text-primary hover:underline`
- Added `data-test="linked-shipment-link"` and `data-shipment-id={shipment.shipment_id}` for E2E
- Files: `_components/po-linked-shipments.tsx`

i18n added: `detail.lineItems.columns.*` (itemNo, supplierItem, description, supplier, qty, unitPrice, total)

---

## Deviations from Plan

1. **Trans pluralization props** — Plan showed `defaults_one`/`defaults_other` props on `<Trans>`. The actual `Trans` component from `react-i18next` does not accept these props (TypeScript error). Fixed: removed non-existent props; i18next pluralization works via the `_one`/`_other` JSON key suffixes combined with `count` in `values`. This is correct i18next behavior.

2. **Bug 6 (View POs CTA) — fully verified-already-fixed** — The CTA exists in `po-upload-page.tsx` confirmed state. The `po-upload-dialog.tsx` is a legacy single-PO extraction flow that navigates away rather than showing a success state. No change needed.

3. **Pre-existing TypeScript errors** — `pnpm typecheck` reveals pre-existing errors in `charge-templates/` and `rate-cards/` unrelated to this task. All purchase-orders files typecheck clean (0 errors). Pre-existing errors deferred per deviation scope rule.

## Files Changed

| File | Change |
|------|--------|
| `_components/po-stats-cards.tsx` | NEW — stat cards component |
| `_components/po-status-badge.tsx` | Badge variant refactor |
| `_components/po-list-client.tsx` | Add stats cards + hasMounted gate |
| `_components/po-upload-page.tsx` | Remove duplicate cancel, dynamic count |
| `_components/po-preview-table.tsx` | Chevron toggle for error/warning rows |
| `_components/po-line-items-section.tsx` | Header contrast + i18n |
| `_components/po-linked-shipments.tsx` | Link cell + UUID fallback |
| `__tests__/po-upload-page.test.tsx` | Updated for single cancel button |
| `__tests__/po-preview-table.test.tsx` | Added ChevronDown/ChevronRight mock |
| `locales/en/purchase-orders.json` | New i18n keys |
