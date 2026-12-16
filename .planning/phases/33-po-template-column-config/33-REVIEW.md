---
phase: 33-po-template-column-config
reviewed: 2026-04-22T00:00:00Z
depth: standard
files_reviewed: 1
files_reviewed_list:
  - apps/web/app/home/[account]/purchase-orders/_lib/server/po-template-config.ts
findings:
  critical: 0
  warning: 1
  info: 2
  total: 3
status: issues_found
---

# Phase 33: Code Review Report

**Reviewed:** 2026-04-22
**Depth:** standard
**Files Reviewed:** 1
**Status:** issues_found

## Summary

Reviewed the single source-of-truth config module for the 14-column Multi-PO upload template (milestone v1.10 TRZ-13). The file is a pure TypeScript config module with `server-only` gating, no runtime logic, no user input, and no I/O — threat model confirmed as "config-only / accept".

The code is idiomatic and well-documented: uses `as const satisfies readonly PoTemplateColumn[]` for narrow literal types with compile-time shape validation, clearly separates the 14 input columns from the calculated Total column, and enumerates every downstream consumer (phases 34, 37–41) in the file header. Scope distributions (8 header + 6 line = 14) and column-letter math for the Total formula (`L*M` = qty*unit_price) both verify.

One concrete documentation bug: the JSDoc comment on `REQUIRED_KEYS` claims "12 keys where required === true", but the array has 11 required fields. The runtime filter is correct; only the comment is off-by-one. Two informational items cover an intentional cross-phase TODO marker and a minor drift-risk observation on the hand-maintained `PoTemplateRow` type.

No critical or security issues. No changes needed before phase 34 consumes this file, but the warning should be fixed to prevent future readers being misled by the comment.

## Warnings

### WR-01: Doc comment undercounts required fields (says 12, actual 11)

**File:** `apps/web/app/home/[account]/purchase-orders/_lib/server/po-template-config.ts:103`
**Issue:** The JSDoc above `REQUIRED_KEYS` states "12 keys where required === true", but only 11 columns in `PO_TEMPLATE_COLUMNS` have `required: true` (po_number, order_date, store_name, store_no, country, currency, supplier, item_no, description, qty, unit_price). The 3 optional columns are `revision`, `supplier_item_no`, and `pick_warehouse` — so 14 − 3 = 11. Counting the `*` asterisks in the headers also gives 11, which is the user-facing truth.

This is not a runtime bug (the `.filter((col) => col.required)` produces the correct 11-element array), but it will mislead anyone debugging Phase 38's validator presence checks — a reader will expect 12 required-field errors and mis-diagnose the 11-field result as a regression. It also contradicts the phase plan's count if that count was taken from this comment.

**Fix:**
```typescript
/** 11 keys where required === true (used by Phase 38 validator for presence checks). */
export const REQUIRED_KEYS = PO_TEMPLATE_COLUMNS
  .filter((col) => col.required)
  .map((col) => col.key);
```

Also verify the Phase 33 plan/summary docs (`33-01-PLAN.md`, `33-01-SUMMARY.md`) do not propagate the "12 required" number; update them to 11 if they do.

## Info

### IN-01: `PoTemplateRow` type is hand-maintained alongside `PO_TEMPLATE_COLUMNS`

**File:** `apps/web/app/home/[account]/purchase-orders/_lib/server/po-template-config.ts:76-91`
**Issue:** `PoTemplateRow` is currently consistent with `PO_TEMPLATE_COLUMNS` (14 fields, correct required/optional + number/string types), but the two are independent declarations. If a future phase adds a 15th column to the const array without also editing the type, TypeScript will not flag the drift — downstream consumers will silently lose the new field on the `PoTemplateRow` boundary.

Deriving the type from the const array would make drift impossible:
```typescript
type TypeMap = { text: string; date: string; number: number };
type RequiredKeys = Extract<typeof PO_TEMPLATE_COLUMNS[number], { required: true }>['key'];
type OptionalKeys = Extract<typeof PO_TEMPLATE_COLUMNS[number], { required: false }>['key'];
type ColForKey<K> = Extract<typeof PO_TEMPLATE_COLUMNS[number], { key: K }>;

export type PoTemplateRow =
  { [K in RequiredKeys]: TypeMap[ColForKey<K>['type']] } &
  { [K in OptionalKeys]?: TypeMap[ColForKey<K>['type']] };
```
**Fix:** Accept as-is for phase 33 — the hand-rolled type is explicit, well-commented, and documents the `store_no → store_number` remap that a mapped type cannot express inline. Consider the mapped-type refactor only if a future column addition introduces drift.

### IN-02: Intentional cross-phase TODO marker on Total-column formula

**File:** `apps/web/app/home/[account]/purchase-orders/_lib/server/po-template-config.ts:62-64`
**Issue:** Pattern scanners flag `TODO` comments. In this case the `TODO(phase-34)` marker is intentional and scoped — it hands off the row-indexed formula substitution decision (`=IF(Lx="","",Lx*Mx)` placeholder) to phase 34's XLSX generator, which is the correct owner of that decision. The column-letter math is sound: Col L = qty, Col M = unit_price, so `L*M` = Total.
**Fix:** No action required. Leave the TODO in place; phase 34 resolves it when finalizing the template generator.

---

_Reviewed: 2026-04-22_
_Reviewer: Claude (gsd-code-reviewer)_
_Depth: standard_
