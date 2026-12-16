---
created: 2026-04-11T23:05:15.821Z
title: Extract UOM display formatter into shared util and apply everywhere
area: ui
files:
  - apps/web/app/home/[account]/rate-cards/_components/lane-pairs-accordion.tsx:210-239
  - apps/web/app/home/[account]/rate-cards/_components/lane-pairs-accordion.tsx:503-504
  - apps/web/app/home/[account]/rate-cards/_components/lane-pairs-accordion.tsx:1032-1036
  - apps/web/app/home/[account]/rate-cards/_components/charges-accordion.tsx:117
  - apps/web/app/home/[account]/rate-cards/_components/spot-rates-list.tsx:190
  - apps/web/app/home/[account]/rate-cards/_components/template-match-dialog.tsx:303
  - apps/web/app/home/[account]/rate-cards/_components/summed-charges-alert.tsx:126
  - apps/web/app/home/[account]/rate-cards/_lib/rate-card-upload.ts:149-231
---

## Problem

Two different UOM schemes coexist in the rate-cards feature and show up
side-by-side in the same UI, which makes the product look broken:

- **CSV upload path** → `normalizeUOM()` in `rate-card-upload.ts:149-231`
  stores long-form strings: `'per container'`, `'per shipment'`,
  `'percentage'`, `'per cbm'`, `'per kg'`, `'per ton'`, `'per document'`,
  `'per hour'`, `'per day'`, `'per unit'`, `'fixed'`, etc.
- **Charge templates path** → `useUOMOptions()` hook reads the
  `units_of_measurement` table and stores short codes directly:
  `'CNTR'`, `'SHPT'`, `'PCT'`, `'BL'`, `'CBM'`, `'KG'`, `'DOC'`, `'MT'`, etc.

Because both kinds of charges end up in the same
`rate_card_charges.uom` column, the rate card detail page used to show
`per container` for CSV-uploaded rows right next to `CNTR` for
template-applied rows on the same lane — inconsistent and confusing.

A first pass fix landed on `feat/rate-card-upload-pct-applies-to`
(commit pending) that added an inline `UOM_DISPLAY_MAP` + `formatUomCode()`
helper to `lane-pairs-accordion.tsx` (lines 210-239) and applied it to:

- the UOM table cell render (line 1032 — now a `<Badge>` with the short code)
- the UOM column sort key (lines 503-504 — so sort order matches display)

This TODO is to make the fix **consistent across every other UOM render
point** so the short code appears everywhere, and to extract the helper
so all call sites use the same map.

## Remaining render points with the long-form bug

- `charges-accordion.tsx:117` — rate card creation/edit form, charge subtitle
  (`parts.push(charge.uom)`)
- `spot-rates-list.tsx:190` — spot rates list, `{charge.charge_currency}
  {amount} / {charge.uom}`
- `template-match-dialog.tsx:303` — template match dialog, charges table
- `summed-charges-alert.tsx:126` — RC-24 sum-merge notice that reads
  `{entry.uom}` in an `<em>`

## Solution

1. **Extract the helper** from `lane-pairs-accordion.tsx` into a new
   shared util:
   ```
   apps/web/app/home/[account]/rate-cards/_lib/uom-display.ts
   ```
   Export `UOM_DISPLAY_MAP` and `formatUomCode(uom: string | null | undefined): string`.

2. **Delete the inline copy** from `lane-pairs-accordion.tsx` and import
   from the new util.

3. **Apply at the four remaining sites**. Each is a one-line change —
   wrap the raw `charge.uom` reference in `formatUomCode(...)`. Consider
   also wrapping in a `<Badge variant="outline" className="font-mono
   text-xs">` where it reads as a standalone field
   (matches the rate card detail page look). For inline-subtitle cases
   (`charges-accordion`, `summed-charges-alert`) just the formatter call
   is probably enough — no badge needed.

4. **Decide on `'per shipment'` → code**. The current fix maps to `SHPT`
   (matches `units_of_measurement.uom_name = 'Per Shipment'`). The
   original user request mentioned `BL` as an example, which matches
   `units_of_measurement.uom_name = 'Per Bill of Lading'`. Either is
   defensible — the parser's `normalizeUOM` buckets `'per bl'`, `'per b/l'`,
   `'bl'`, `'shipment'`, `'per shipment'`, `'shpmt'` all into the single
   `'per shipment'` stored value (lines 162-169), so the distinction was
   already lost at parse time and we have to pick one at display. `SHPT`
   is slightly more accurate ("per shipment" ≈ SHPT) but `BL` is what
   freight ops users say out loud. Ask before flipping.

5. **Canonical code table** to cross-reference when expanding the map:
   ```sql
   SELECT uom_code, uom_name, uom_type FROM units_of_measurement
   WHERE is_active = true ORDER BY uom_type, uom_code;
   ```
   Currently seeded with 28 codes: CNTR, FEU, TEU, CBM, CFT, LTR, KG,
   LBS, LT, MT, TON, CM, FT, IN, M, DOC, EA, LS, PCS, SET, UNIT, DAY,
   HOUR, WEEK, PCT, BL, CNSGN, SHPT.

## Out of scope

**No schema migration.** This is display-only. The stored format stays as
the long form because `normalizeUOM` output is also used by the parser
(as the canonical sum-merge key), by the PCT applies-to selector, and by
`VALID_UOM_VALUES` validation. Changing storage would require touching
all of those plus a historical-data migration. Not worth it for display
consistency.

## Risk

Very low. Pure UI polish. Each call site is a one-line change. No data
changes, no API changes. Worst case: an unknown stored value renders
uppercased as-is (the helper's fallback), which is still more consistent
than the current mix.
