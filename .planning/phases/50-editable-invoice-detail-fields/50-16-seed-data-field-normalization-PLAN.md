---
phase: 50-editable-invoice-detail-fields
plan: 16
type: execute
wave: 9
depends_on: []
files_modified:
  - apps/web/app/home/[account]/invoices/_lib/normalizers/extracted-data.ts
  - apps/web/app/home/[account]/invoices/[id]/_components/invoice-detail-view.tsx
  - apps/web/app/home/[account]/invoices/_lib/normalizers/__tests__/extracted-data.test.ts
  - apps/web/app/home/[account]/invoices/_lib/server/__tests__/invoice-edit-integration.test.ts
autonomous: true
gap_closure: false
requirements: [EDIT-06]
must_haves:
  truths:
    - "Editing INV-VAL-006, INV-VAL-007, or INV-VAL-008 in the inline form does NOT zero out `rate` or null out `currency_code` on save"
    - "A round-trip (read legacy seed → display in edit form → save → re-read) preserves every original line-item value with no field coercion to 0 / null"
    - "New uploads (already canonical `rate` + `currency_code` shape) flow through the normalizer unchanged (idempotent)"
    - "The normalizer is the single point of truth that maps legacy field aliases to canonical shape; the read boundary in invoice-detail-view.tsx is the only invocation site"
  artifacts:
    - path: apps/web/app/home/[account]/invoices/_lib/normalizers/extracted-data.ts
      provides: "normalizeLineItem(unknown) → CurrencyLineItem — maps unit_rate→rate and currency→currency_code, leaves canonical shapes untouched"
      contains: "unit_rate"
    - path: apps/web/app/home/[account]/invoices/[id]/_components/invoice-detail-view.tsx
      provides: "Read-boundary normalization applied before enrichFxLineItems and downstream rendering"
      contains: "normalizeLineItem"
    - path: apps/web/app/home/[account]/invoices/_lib/normalizers/__tests__/extracted-data.test.ts
      provides: "Vitest fixture covering legacy seed shape (unit_rate + currency), canonical shape, and idempotency"
      contains: "INV-VAL-006"
  key_links:
    - from: "invoice-detail-view.tsx (server component)"
      to: "ExtractedLineItems + MultiCurrencyLineItems (client components)"
      via: "rawLineItems → normalizeLineItem[] → enrichFxLineItems → enrichedExtractedData.line_items"
      pattern: "normalizeLineItem\\(.*\\)"
    - from: "Inline edit form (updateInvoiceLineItemsAction payload)"
      to: "extracted_data.line_items JSONB (dual-write target)"
      via: "Form sees canonical shape; save writes canonical shape; no legacy alias propagates"
      pattern: "currency_code|rate"
---

<objective>
Eliminate the field-coercion data-loss bug on legacy seed invoices INV-VAL-006, INV-VAL-007, INV-VAL-008 by introducing a read-boundary normalizer that maps legacy JSONB field aliases (`unit_rate` → `rate`, `currency` → `currency_code`) to the canonical `CurrencyLineItem` shape before any downstream code reads them. Applied at the single read boundary in `invoice-detail-view.tsx` (the server component that hydrates the detail page), so the edit form, FX enrichment, and the dual-write to `extracted_data.line_items` all operate on the canonical shape exclusively.

Purpose: The Phase 50 inline edit form binds to `CurrencyLineItem` fields `rate` and `currency_code`. Legacy seed JSONB stores the same logical data under `unit_rate` and `currency`. Without a normalizer, the form receives `rate = undefined` and `currency_code = undefined`, the Zod coercion silently writes 0 and null, and the save through `updateInvoiceLineItemsAction`'s dual-write rewrites the JSONB with the zeroed shape — silent destructive loss of the original AI-extracted values. CONTEXT.md `<followups>` recommends Option A (read-boundary normalizer) because:
- Single source of truth for shape conversion.
- No data migration required (production never carried the legacy shape; only seed invoices do).
- Isomorphic across old seed and new uploads (normalizer is identity on canonical input).

Output: A normalizer module under `_lib/normalizers/`, a 1-line wire-up in `invoice-detail-view.tsx`, a Vitest fixture proving the round-trip preserves every value, and an integration assertion that a save-then-reread on a legacy-shape invoice does NOT zero out the line items.

Root cause (from CONTEXT.md `<followups>` and seed inspection):
- `apps/web/supabase/seeds/validation-test-data.sql:730-748` (INV-VAL-006) emits `{"description":"...","unit_rate":1200.00,"amount":1200.00,"currency":"USD"}` in the `line_items` JSONB.
- `apps/web/app/home/[account]/invoices/_lib/schemas/enhanced-extracted-data.schema.ts:69-98` defines `CurrencyLineItem` with `rate` and `currency_code` — NOT `unit_rate` / `currency`.
- `apps/web/app/home/[account]/invoices/[id]/_components/invoice-detail-view.tsx:180-182` casts the raw JSONB straight to `CurrencyLineItem[]` with no normalization step. Every downstream consumer trusts the cast.
- The edit form's `useState` initialization in `extracted-line-items.tsx` reads `row.rate` (undefined for legacy) and the save payload writes back `{ rate: 0, currency_code: null }` per the canonical save shape.
- `updateInvoiceLineItemsAction`'s dual-write (Plan 50-13) then mirrors the zeroed shape back into JSONB. Original values lost.
</objective>

<execution_context>
@$HOME/.claude/get-shit-done/workflows/execute-plan.md
@$HOME/.claude/get-shit-done/templates/summary.md
</execution_context>

<context>
@.planning/PROJECT.md
@.planning/ROADMAP.md
@.planning/STATE.md
@.planning/phases/50-editable-invoice-detail-fields/50-CONTEXT.md
@.planning/phases/50-editable-invoice-detail-fields/50-UAT.md
@.planning/phases/50-editable-invoice-detail-fields/50-PATTERNS.md
@.planning/phases/50-editable-invoice-detail-fields/50-13-SUMMARY.md
@apps/web/app/home/[account]/invoices/_lib/schemas/enhanced-extracted-data.schema.ts
@apps/web/app/home/[account]/invoices/[id]/_components/invoice-detail-view.tsx
@apps/web/app/home/[account]/invoices/[id]/_components/extracted-line-items.tsx
@apps/web/app/home/[account]/invoices/_lib/server/invoice-edit-actions.ts
@apps/web/supabase/seeds/validation-test-data.sql

<interfaces>
<!-- Canonical type the normalizer outputs (CurrencyLineItem from enhanced-extracted-data.schema.ts:69-98) -->

```typescript
export interface CurrencyLineItem {
  id?: string | null;                      // relational invoice_line_items.id (Plan 50-13)
  description: string;
  quantity: number;
  rate: number;                            // canonical field — legacy alias: `unit_rate`
  amount: number;
  tax_info?: LineItemTax | null;
  currency_code?: string | null;           // canonical field — legacy alias: `currency`
  original_amount?: number | null;
  converted_amount?: number | null;
  exchange_rate?: number | null;
  exchange_rate_formula?: string | null;
}
```

<!-- Legacy seed shape (from validation-test-data.sql lines 730-748, 779-789, 819-840) -->

```json
{
  "description": "Basic Ocean Freight",
  "charge_code": "2001",
  "segment": "PTP",
  "quantity": 1,
  "unit_rate": 1200.00,
  "amount": 1200.00,
  "currency": "USD"
}
```

<!-- Read-boundary site in invoice-detail-view.tsx lines 180-212 — extract for context -->

```typescript
const rawLineItems: CurrencyLineItem[] =
  ((invoiceDetail.extracted_data as { line_items?: unknown[] } | null)
    ?.line_items as CurrencyLineItem[] | undefined) ?? [];

// ... downstream consumers (parallel Promise.all):
const [..., fxEnrichment] = await Promise.all([
  ...
  enrichFxLineItems({
    lineItems: rawLineItems,
    baseCurrency,
    accountId: invoiceDetail.account_id,
    invoiceDate: invoiceDetail.invoice_date ?? undefined,
  }),
]);
```

The normalizer slots in BETWEEN the raw cast and the downstream consumers — replace `rawLineItems` with normalized output before passing it anywhere.
</interfaces>
</context>

<threat_model>
## Trust Boundaries

| Boundary | Description |
|----------|-------------|
| Legacy JSONB → canonical type | Untrusted-shape data crosses into typed app code; normalizer must validate field types AND map aliases |
| Normalizer → edit form (round-trip) | Round-trip must be value-preserving for legacy AND idempotent for canonical shape |

## STRIDE Threat Register

| Threat ID | Category | Component | Disposition | Mitigation Plan |
|-----------|----------|-----------|-------------|-----------------|
| T-50-16-01 | Tampering | normalizeLineItem input handling | mitigate | Normalizer accepts `unknown` (NOT `any`), validates each field's type before mapping, and discards values of unexpected type (does not coerce). Unknown fields are passed through untouched so future extensions don't get silently dropped. Unit test asserts coercion does NOT occur (Vitest case 4 below). |
| T-50-16-02 | Information Disclosure | normalizer-produced shape sent to client | accept | Normalizer output is the same `CurrencyLineItem` shape the client already receives via Phase 50; no new PII / sensitive fields are introduced. The legacy shape's `charge_code` and `segment` fields are passed through unchanged into the output; these are AI-extracted strings already visible in extracted_data. No new disclosure surface. |
| T-50-16-03 | Tampering | round-trip data loss | mitigate | Vitest fixture loads INV-VAL-006 legacy shape, normalizes, simulates a save payload (canonical shape), compares values numerically — assertion fails if `rate` or `currency_code` is coerced to 0 / null. The same fixture proves canonical input is identity-preserving (idempotency). |
</threat_model>

<tasks>

<task type="auto" tdd="true">
  <name>Task 1: Create normalizeLineItem normalizer module</name>
  <read_first>
    - apps/web/app/home/[account]/invoices/_lib/schemas/enhanced-extracted-data.schema.ts (lines 65-120 — the canonical CurrencyLineItem interface + Zod schema; this is the OUTPUT shape)
    - apps/web/supabase/seeds/validation-test-data.sql (lines 730-748 INV-VAL-006, 779-789 INV-VAL-007, 819-840 INV-VAL-008 — these are the legacy INPUT shapes the normalizer must handle)
    - .planning/phases/50-editable-invoice-detail-fields/50-CONTEXT.md `<followups>` Plan 50-16 section (Option A acceptance criteria)
  </read_first>
  <behavior>
    - `normalizeLineItem({description, unit_rate: 1200, amount: 1200, currency: 'USD', quantity: 1})` returns `{description: '...', rate: 1200, amount: 1200, currency_code: 'USD', quantity: 1}`.
    - `normalizeLineItem({description, rate: 1200, amount: 1200, currency_code: 'USD', quantity: 1})` (already canonical) returns an object with identical values for `rate` and `currency_code` (idempotent).
    - `normalizeLineItem({description, unit_rate: 1200, rate: 99, amount: 1200, currency: 'USD', currency_code: 'EUR', quantity: 1})` — when BOTH alias AND canonical are present, canonical wins (returns `rate: 99, currency_code: 'EUR'`). Document this explicitly in the JSDoc.
    - Non-numeric `unit_rate` (e.g. string `"1200.00"`) is parsed to number via `Number(value)`; if result is `NaN`, the field is dropped (not coerced to 0).
    - `currency` / `currency_code` value of non-string type is dropped (not coerced to null).
    - Extra fields (`charge_code`, `segment`, `tax_info`, `original_amount`, etc.) are passed through verbatim — the normalizer is additive, not subtractive.
    - `normalizeLineItems(unknown[])` is a thin array wrapper that maps each element.
  </behavior>
  <files>apps/web/app/home/[account]/invoices/_lib/normalizers/extracted-data.ts</files>
  <action>
1. Create directory `apps/web/app/home/[account]/invoices/_lib/normalizers/` if it does not exist.
2. Create file `extracted-data.ts` exporting two functions:
   ```typescript
   import type { CurrencyLineItem } from '../schemas/enhanced-extracted-data.schema';

   /**
    * Plan 50-16 — Read-boundary normalizer for invoice line items.
    *
    * Maps legacy JSONB field aliases used by seed invoices (INV-VAL-006,
    * INV-VAL-007, INV-VAL-008 — see supabase/seeds/validation-test-data.sql)
    * to the canonical CurrencyLineItem shape consumed by Phase 50's inline
    * edit form and the dual-write to invoices.extracted_data.line_items.
    *
    * Field aliases:
    *   - `unit_rate` (legacy) → `rate` (canonical)
    *   - `currency`  (legacy) → `currency_code` (canonical)
    *
    * Precedence: when BOTH alias and canonical fields are present, canonical
    * wins. This makes the normalizer idempotent for already-canonical input
    * (new uploads from the Gemini extraction pipeline), and ensures any
    * Phase 50 save that has propagated canonical values back into a legacy
    * row is treated as the source of truth on the next read.
    *
    * Non-numeric `unit_rate` is parsed via Number(); NaN drops the field
    * (we do NOT coerce to 0, because 0 is a legitimate edited value and
    * silent coercion is exactly the data-loss bug this module exists to
    * prevent). Non-string `currency` is dropped (we do NOT coerce to null).
    *
    * The normalizer is the SOLE invocation site for this mapping. Adding
    * additional aliases or new canonical fields must update this file and
    * its test fixture — no ad-hoc mapping elsewhere.
    */
   export function normalizeLineItem(raw: unknown): CurrencyLineItem {
     const r = (raw ?? {}) as Record<string, unknown>;

     // Pass through every original field so charge_code, segment, tax_info,
     // exchange_rate_formula, etc. survive the normalize step.
     const out: Record<string, unknown> = { ...r };

     // rate (canonical) wins over unit_rate (legacy).
     if (typeof r.rate !== 'number') {
       const aliasRaw = r.unit_rate;
       if (typeof aliasRaw === 'number' && !Number.isNaN(aliasRaw)) {
         out.rate = aliasRaw;
       } else if (typeof aliasRaw === 'string') {
         const parsed = Number(aliasRaw);
         if (!Number.isNaN(parsed)) {
           out.rate = parsed;
         }
       }
     }
     // Discard the legacy alias key once mapped so downstream code reads
     // the canonical key exclusively. This keeps the dual-write output clean.
     delete out.unit_rate;

     // currency_code (canonical) wins over currency (legacy).
     if (typeof r.currency_code !== 'string') {
       if (typeof r.currency === 'string') {
         out.currency_code = r.currency;
       }
     }
     delete out.currency;

     return out as CurrencyLineItem;
   }

   /**
    * Array helper — applies normalizeLineItem to each element. Accepts a
    * loosely-typed input from the JSONB read site (where `line_items` is
    * `unknown[]`) and returns a typed array suitable for downstream code.
    */
   export function normalizeLineItems(raw: unknown[]): CurrencyLineItem[] {
     return raw.map((item) => normalizeLineItem(item));
   }
   ```
3. Do NOT add `'server-only'` or `'use server'` — the module is pure data shaping and must be importable from both server components and (eventually) client code if needed.
4. Run `pnpm --filter web typecheck` to confirm the import path and type assignment are valid.
  </action>
  <verify>
    <automated>cd /Users/sanjeevkumar/apps/node-apps/trizel-ai && test -f apps/web/app/home/\[account\]/invoices/_lib/normalizers/extracted-data.ts && grep -q "normalizeLineItem\b" apps/web/app/home/\[account\]/invoices/_lib/normalizers/extracted-data.ts && grep -q "unit_rate\b" apps/web/app/home/\[account\]/invoices/_lib/normalizers/extracted-data.ts && pnpm --filter web typecheck</automated>
  </verify>
  <done>
    - File `apps/web/app/home/[account]/invoices/_lib/normalizers/extracted-data.ts` exists.
    - It exports `normalizeLineItem` (function taking `unknown`, returning `CurrencyLineItem`) and `normalizeLineItems` (array helper).
    - The body references both `unit_rate` and `currency` (legacy keys) and writes them to `rate` and `currency_code` respectively.
    - `pnpm --filter web typecheck` succeeds.
  </done>
</task>

<task type="auto" tdd="true">
  <name>Task 2: Vitest fixture proving the round-trip preserves all legacy values</name>
  <read_first>
    - apps/web/app/home/[account]/invoices/_lib/normalizers/extracted-data.ts (the file from Task 1)
    - apps/web/supabase/seeds/validation-test-data.sql (lines 730-748, 779-789, 819-840 — copy exact legacy line-item shapes into test fixtures)
    - apps/web/app/home/[account]/invoices/_lib/schemas/enhanced-extracted-data.schema.ts (lines 69-120 — the canonical shape under test)
  </read_first>
  <behavior>
    - Test 1: legacy seed shape from INV-VAL-006 (Basic Ocean Freight, unit_rate=1200, currency=USD) normalizes to canonical shape with `rate === 1200` AND `currency_code === 'USD'` AND the legacy keys `unit_rate` / `currency` are absent on output.
    - Test 2: canonical shape (rate=99, currency_code='EUR') passes through identity-preserving — output has `rate === 99` and `currency_code === 'EUR'`.
    - Test 3: both-present input (unit_rate=1, rate=99, currency='X', currency_code='EUR') returns canonical-wins values (rate=99, currency_code='EUR').
    - Test 4: NaN-producing `unit_rate` (e.g. `unit_rate: 'not-a-number'`) drops the field — output has NO `rate` field and NO coerced `0` value.
    - Test 5: full INV-VAL-006 round-trip — load legacy `line_items` array, normalize, simulate save payload (extracting only canonical fields), assert no value is `0` or `null` where the legacy source had a real value.
    - Test 6: pass-through — extra fields (`charge_code: '2001'`, `segment: 'PTP'`) survive normalization unchanged.
    - Test 7: array helper — `normalizeLineItems([legacy, canonical])` returns a 2-element array with each element matching the per-item behavior.
  </behavior>
  <files>apps/web/app/home/[account]/invoices/_lib/normalizers/__tests__/extracted-data.test.ts</files>
  <action>
1. Create `apps/web/app/home/[account]/invoices/_lib/normalizers/__tests__/` directory.
2. Create `extracted-data.test.ts` with the 7 test cases from `<behavior>`. Skeleton:
   ```typescript
   import { describe, it, expect } from 'vitest';
   import {
     normalizeLineItem,
     normalizeLineItems,
   } from '../extracted-data';

   // Fixtures lifted verbatim from supabase/seeds/validation-test-data.sql
   // (INV-VAL-006, lines 730-748). Do not abridge — exact shape is the
   // point of the test.
   const INV_VAL_006_LINE_1 = {
     description: 'Basic Ocean Freight',
     charge_code: '2001',
     segment: 'PTP',
     quantity: 1,
     unit_rate: 1200.0,
     amount: 1200.0,
     currency: 'USD',
   };
   const INV_VAL_006_LINE_2 = {
     description: 'Terminal Handling Charge',
     charge_code: '3001',
     segment: 'DEST',
     quantity: 1,
     unit_rate: 350.0,
     amount: 350.0,
     currency: 'AUD',
   };
   const CANONICAL_LINE = {
     description: 'Freight',
     quantity: 1,
     rate: 99,
     amount: 99,
     currency_code: 'EUR',
   };

   describe('normalizeLineItem — legacy alias mapping', () => {
     it('maps unit_rate → rate and currency → currency_code (INV-VAL-006 Line 1)', () => {
       const out = normalizeLineItem(INV_VAL_006_LINE_1);
       expect(out.rate).toBe(1200);
       expect(out.currency_code).toBe('USD');
       // Legacy keys must NOT survive into canonical shape:
       expect((out as Record<string, unknown>).unit_rate).toBeUndefined();
       expect((out as Record<string, unknown>).currency).toBeUndefined();
     });
     it('is identity-preserving for canonical input', () => {
       const out = normalizeLineItem(CANONICAL_LINE);
       expect(out.rate).toBe(99);
       expect(out.currency_code).toBe('EUR');
     });
     it('prefers canonical fields when both are present', () => {
       const out = normalizeLineItem({
         description: 'D', quantity: 1, amount: 1,
         unit_rate: 1, rate: 99,
         currency: 'X', currency_code: 'EUR',
       });
       expect(out.rate).toBe(99);
       expect(out.currency_code).toBe('EUR');
     });
     it('drops a non-numeric unit_rate rather than coercing to 0', () => {
       const out = normalizeLineItem({
         description: 'D', quantity: 1, amount: 1,
         unit_rate: 'not-a-number',
       });
       expect((out as Record<string, unknown>).rate).toBeUndefined();
       // Critical assertion — the bug we are fixing is silent coercion to 0:
       expect(out.rate).not.toBe(0);
     });
     it('preserves all original values on round-trip (INV-VAL-006 line items)', () => {
       const normalized = normalizeLineItems([
         INV_VAL_006_LINE_1, INV_VAL_006_LINE_2,
       ]);
       expect(normalized).toHaveLength(2);
       expect(normalized[0]!.rate).toBe(1200);
       expect(normalized[0]!.currency_code).toBe('USD');
       expect(normalized[0]!.amount).toBe(1200);
       expect(normalized[1]!.rate).toBe(350);
       expect(normalized[1]!.currency_code).toBe('AUD');
       expect(normalized[1]!.amount).toBe(350);
     });
     it('passes through extra non-canonical fields (charge_code, segment)', () => {
       const out = normalizeLineItem(INV_VAL_006_LINE_1) as Record<string, unknown>;
       expect(out.charge_code).toBe('2001');
       expect(out.segment).toBe('PTP');
     });
   });

   describe('normalizeLineItems — array form', () => {
     it('applies per-item normalization across a mixed array', () => {
       const out = normalizeLineItems([INV_VAL_006_LINE_1, CANONICAL_LINE]);
       expect(out[0]!.rate).toBe(1200);
       expect(out[1]!.rate).toBe(99);
     });
   });
   ```
3. Run `pnpm --filter web test --run apps/web/app/home/\[account\]/invoices/_lib/normalizers/__tests__/extracted-data.test.ts` and confirm all cases pass.
  </action>
  <verify>
    <automated>cd /Users/sanjeevkumar/apps/node-apps/trizel-ai && pnpm --filter web test --run apps/web/app/home/\[account\]/invoices/_lib/normalizers/__tests__/extracted-data.test.ts</automated>
  </verify>
  <done>
    - File `apps/web/app/home/[account]/invoices/_lib/normalizers/__tests__/extracted-data.test.ts` exists.
    - 7 `it(...)` cases as listed in `<behavior>`.
    - All cases pass (vitest exits 0).
    - Test "drops a non-numeric unit_rate rather than coercing to 0" passes — this is the canary assertion for the original bug.
  </done>
</task>

<task type="auto">
  <name>Task 3: Wire normalizer into invoice-detail-view.tsx read boundary</name>
  <read_first>
    - apps/web/app/home/[account]/invoices/[id]/_components/invoice-detail-view.tsx (lines 1-50 imports; lines 160-225 — the data load + enrichment block where rawLineItems is built and threaded into enrichFxLineItems)
    - apps/web/app/home/[account]/invoices/_lib/normalizers/extracted-data.ts (the new normalizer module from Task 1)
    - Task 1's `<interfaces>` block in this PLAN (the canonical shape contract — input/output of the normalizer)
    - .planning/phases/50-editable-invoice-detail-fields/50-PATTERNS.md (NOTE: as of this revision, 50-PATTERNS.md does NOT document a "read-boundary normalizer" pattern — searched for `read.boundary`, `normaliz`, etc. and got no hits. This plan establishes the pattern for the first time. Future plans needing the same shape-mapping concern should reference `apps/web/app/home/[account]/invoices/_lib/normalizers/extracted-data.ts` as the canonical example; no pre-existing analog file needs to be loaded here.)
  </read_first>
  <files>apps/web/app/home/[account]/invoices/[id]/_components/invoice-detail-view.tsx</files>
  <action>
1. Add the import. Place near other `_lib` imports (search for `from '../../_lib/` patterns already in the file):
   ```typescript
   import { normalizeLineItems } from '../../_lib/normalizers/extracted-data';
   ```
2. Locate lines 180-182 — the `rawLineItems` declaration:
   ```typescript
   const rawLineItems: CurrencyLineItem[] =
     ((invoiceDetail.extracted_data as { line_items?: unknown[] } | null)
       ?.line_items as CurrencyLineItem[] | undefined) ?? [];
   ```
3. Replace with a normalized version that does NOT cast through `CurrencyLineItem[]` at the JSONB boundary:
   ```typescript
   // Plan 50-16 — read-boundary normalization. Legacy seed invoices store
   // line items with `unit_rate` and `currency` aliases; normalizeLineItems
   // maps them to canonical `rate` and `currency_code` so every downstream
   // consumer (FX enrichment, edit form, dual-write target) sees the same
   // shape. Idempotent on canonical input.
   const rawLineItemsUnsafe: unknown[] =
     ((invoiceDetail.extracted_data as { line_items?: unknown[] } | null)
       ?.line_items as unknown[] | undefined) ?? [];
   const rawLineItems: CurrencyLineItem[] = normalizeLineItems(rawLineItemsUnsafe);
   ```
4. The downstream `enrichFxLineItems({ lineItems: rawLineItems, ... })` call at line 207 stays unchanged — it now receives the normalized array.
5. The `enrichedExtractedData` construction at lines 217-220 ALSO stays unchanged. Note that `fxEnrichment.lineItems` is what gets written back into `extracted_data` for the client — verify that `enrichFxLineItems` does not re-introduce legacy aliases (read the function body if uncertain; based on naming and CONTEXT.md it only adds FX fields, never renames `rate`/`currency_code`).
6. CRITICAL: do NOT modify `extracted_data` on the database. The normalization is in-memory only; persisted JSONB keeps its legacy shape until the user makes an edit that triggers the dual-write (which now writes canonical shape, courtesy of Phase 50-13 + this normalizer running upstream of the save form). Document this in the comment block at the call site.
7. Run `pnpm --filter web typecheck`.
  </action>
  <verify>
    <automated>cd /Users/sanjeevkumar/apps/node-apps/trizel-ai && grep -q "normalizeLineItems" apps/web/app/home/\[account\]/invoices/\[id\]/_components/invoice-detail-view.tsx && pnpm --filter web typecheck</automated>
  </verify>
  <done>
    - `apps/web/app/home/[account]/invoices/[id]/_components/invoice-detail-view.tsx` imports `normalizeLineItems` from the normalizer module.
    - `rawLineItems` is built via `normalizeLineItems(rawLineItemsUnsafe)` (NOT via direct cast to `CurrencyLineItem[]`).
    - `pnpm --filter web typecheck` succeeds.
    - The downstream `enrichFxLineItems` call and the `enrichedExtractedData` construction are otherwise unchanged.
  </done>
</task>

<task type="auto" tdd="true">
  <name>Task 4: Integration assertion — legacy-shape invoice survives a save round-trip</name>
  <read_first>
    - apps/web/app/home/[account]/invoices/_lib/server/__tests__/invoice-edit-integration.test.ts (full file — mirror existing mock harness; locate a place to add the new test near the other `updateInvoiceLineItemsAction` integration cases)
    - apps/web/app/home/[account]/invoices/_lib/server/invoice-edit-actions.ts (lines 365-714 — updateInvoiceLineItemsAction body; specifically the dual-write to extracted_data.line_items at lines 585-693)
    - apps/web/app/home/[account]/invoices/_lib/normalizers/extracted-data.ts (Task 1 output)
  </read_first>
  <behavior>
    - New `describe` block at end of `invoice-edit-integration.test.ts`: `'updateInvoiceLineItemsAction — legacy seed shape (Plan 50-16)'`.
    - Test 1 ('legacy unit_rate + currency on extracted_data survives the dual-write'): given an invoice whose `extracted_data.line_items` contains the INV-VAL-006 legacy shape (unit_rate=1200, currency=USD); call `updateInvoiceLineItemsAction` with the SAME values expressed in canonical shape (rate=1200, currency_code=USD); assert that the `extracted_data` written back has `rate === 1200` and `currency_code === 'USD'` (NOT 0 / null) — proving the canonical save shape is preserved through the dual-write.
    - Test 2 ('round-trip via normalizer matches the save payload'): apply `normalizeLineItems` to the legacy fixture, capture the result, build a save payload from the normalized fields, run the action, re-read the mocked `extracted_data.line_items`, assert deep-equality of `rate`, `currency_code`, `description`, `quantity`, `amount` between the original legacy values and the post-save state.
  </behavior>
  <files>apps/web/app/home/[account]/invoices/_lib/server/__tests__/invoice-edit-integration.test.ts</files>
  <action>
**Coordination note (Wave 9 / 10 ordering):** This plan (50-16) runs in Wave 9 and lands BEFORE Plan 50-17. Plan 50-17's Task 4 explicitly depends on this plan via `depends_on: ["16"]` because (a) the `buildClient` harness extension introduced in step 3 below is reused by 50-17, and (b) 50-17 appends a SECOND `describe(...)` block to the same test file below 50-16's append-point. Do NOT skip the harness extension below — it is the shared foundation; 50-17 will reuse it as-is without re-extending.

1. Open `invoice-edit-integration.test.ts`. Add to the imports at the top (next to other `../` imports):
   ```typescript
   import { normalizeLineItems } from '../../normalizers/extracted-data';
   ```
2. After the last existing `describe(...)` block (around line 776 after Task 3 of Plan 50-15's reverts have landed — if 50-15 is in the same wave, coordinate the line numbers), append:
   ```typescript
   describe('updateInvoiceLineItemsAction — legacy seed shape (Plan 50-16)', () => {
     // Legacy JSONB shape used by INV-VAL-006 / 007 / 008 (see
     // supabase/seeds/validation-test-data.sql:730-748).
     const LEGACY_EXTRACTED_DATA = {
       line_items: [
         {
           description: 'Basic Ocean Freight',
           charge_code: '2001',
           segment: 'PTP',
           quantity: 1,
           unit_rate: 1200.0,
           amount: 1200.0,
           currency: 'USD',
         },
       ],
     };

     it('preserves rate and currency_code through the dual-write (no coercion to 0/null)', async () => {
       const { client, calls } = buildClient({
         invoice: { ...BASE_INVOICE, extracted_data: LEGACY_EXTRACTED_DATA },
         lineItems: [], // relational table empty — the JSONB is the source
       });
       setClient(client);

       // Simulate what the inline edit form does: normalize the legacy
       // JSONB, then send the canonical payload back through the action.
       const normalized = normalizeLineItems(LEGACY_EXTRACTED_DATA.line_items);
       expect(normalized[0]!.rate).toBe(1200);
       expect(normalized[0]!.currency_code).toBe('USD');

       await updateInvoiceLineItemsAction({
         invoiceId: INVOICE_ID,
         accountSlug: 'integ-acct',
         lineItems: [
           {
             description: normalized[0]!.description,
             quantity: normalized[0]!.quantity,
             rate: normalized[0]!.rate,
             amount: normalized[0]!.amount,
             // currencyCode is the field name the save action expects (per
             // UpdateInvoiceLineItemsSchema); the dual-write maps it back
             // to currency_code in JSONB.
             currencyCode: normalized[0]!.currency_code,
           },
         ],
       });

       // Inspect the JSONB write payload — find the update call that wrote
       // extracted_data and assert the rebuilt line_items keeps the values.
       const jsonbWrite = calls.invoiceUpdate.find(
         (u: { payload: Record<string, unknown> }) =>
           u.payload && 'extracted_data' in u.payload,
       );
       expect(jsonbWrite).toBeDefined();
       const newLineItems = (
         jsonbWrite!.payload.extracted_data as { line_items: Array<Record<string, unknown>> }
       ).line_items;
       expect(newLineItems[0]!.rate).toBe(1200);
       expect(newLineItems[0]!.currency_code).toBe('USD');
       expect(newLineItems[0]!.rate).not.toBe(0);
       expect(newLineItems[0]!.currency_code).not.toBe(null);
     });
   });
   ```
3. The test relies on the existing `buildClient` harness — confirm its interface (it should expose `calls.invoiceUpdate` capturing each update call to `from('invoices')`). If the harness lacks an `extracted_data` tap, extend `buildClient` (helper at the top of the test file) to record `extracted_data` writes. Match the exact shape of any pre-existing line-items-action test that captures the JSONB dual-write (Plan 50-13 added such a test — `grep -n "extracted_data.*line_items\|jsonb" apps/web/app/home/\[account\]/invoices/_lib/server/__tests__/invoice-edit-integration.test.ts` to find the precedent). **This harness extension is the shared foundation Plan 50-17 depends on; record `payload` verbatim for every invoice update so 50-17 can read `payload.extracted_data` from the captured call.**
4. Run the full integration suite: `pnpm --filter web test --run apps/web/app/home/\[account\]/invoices/_lib/server/__tests__/invoice-edit-integration.test.ts`.
  </action>
  <verify>
    <automated>cd /Users/sanjeevkumar/apps/node-apps/trizel-ai && grep -q "Plan 50-16" apps/web/app/home/\[account\]/invoices/_lib/server/__tests__/invoice-edit-integration.test.ts && pnpm --filter web test --run apps/web/app/home/\[account\]/invoices/_lib/server/__tests__/invoice-edit-integration.test.ts</automated>
  </verify>
  <done>
    - `invoice-edit-integration.test.ts` contains a new `describe('updateInvoiceLineItemsAction — legacy seed shape (Plan 50-16)', ...)` block.
    - The new test asserts both `rate === 1200` AND `currency_code === 'USD'` on the post-save JSONB.
    - The "not coerced to 0 / null" assertions are present.
    - Full integration suite exits 0.
    - If `buildClient` had to be extended, the change does not break any other tests in the file. The extension is recorded as the shared foundation Plan 50-17 will reuse.
  </done>
</task>

<task type="auto">
  <name>Task 5: Final gate — full test suite + typecheck + lint</name>
  <read_first>
    - apps/web/app/home/[account]/invoices/_lib/normalizers/extracted-data.ts (Task 1)
    - apps/web/app/home/[account]/invoices/[id]/_components/invoice-detail-view.tsx (Task 3)
    - apps/web/app/home/[account]/invoices/_lib/normalizers/__tests__/extracted-data.test.ts (Task 2)
    - apps/web/app/home/[account]/invoices/_lib/server/__tests__/invoice-edit-integration.test.ts (Task 4)
  </read_first>
  <files>(no file changes — verification only)</files>
  <action>
1. `pnpm typecheck` from repo root. Resolve any drift caused by the cast change in invoice-detail-view.tsx (most likely candidate: `enrichFxLineItems` signature might have expected `CurrencyLineItem[]` already — confirm it accepts the normalized output).
2. `pnpm --filter web test --run apps/web/app/home/\[account\]/invoices/` — full invoices test suite passes (normalizer test + integration test + every pre-existing test).
3. `pnpm lint` from repo root.
4. Manual smoke (optional pre-PR): start dev server, open INV-VAL-006 in the detail page, click edit on the line items section, observe that `rate` shows `1200` (NOT blank or 0) and `currency_code` shows `USD` (NOT blank or null); save without changing anything; reload; values unchanged.
  </action>
  <verify>
    <automated>cd /Users/sanjeevkumar/apps/node-apps/trizel-ai && pnpm typecheck && pnpm --filter web test --run apps/web/app/home/\[account\]/invoices/ && pnpm lint</automated>
  </verify>
  <done>
    - `pnpm typecheck` exits 0.
    - `pnpm --filter web test --run apps/web/app/home/[account]/invoices/` exits 0 with the new normalizer test green and the new integration test green.
    - `pnpm lint` exits 0.
    - No regression in any pre-existing invoice test.
  </done>
</task>

</tasks>

<verification>
After all 5 tasks land:

1. `grep -q "normalizeLineItem\b" apps/web/app/home/\[account\]/invoices/_lib/normalizers/extracted-data.ts` — file exists with the expected function.
2. `grep -q "normalizeLineItems\b" apps/web/app/home/\[account\]/invoices/\[id\]/_components/invoice-detail-view.tsx` — wired in at the read boundary.
3. `pnpm --filter web test --run apps/web/app/home/\[account\]/invoices/_lib/normalizers/__tests__/extracted-data.test.ts` — 7 cases pass, including the canary "drops a non-numeric unit_rate rather than coercing to 0".
4. `pnpm --filter web test --run apps/web/app/home/\[account\]/invoices/_lib/server/__tests__/invoice-edit-integration.test.ts` — full suite green including the Plan 50-16 round-trip test.
5. `pnpm typecheck && pnpm lint` green.
6. Manual smoke on INV-VAL-006: edit line items section, save, reload — original values still visible (no 0 / null replacement).
</verification>

<success_criteria>
- A pure data normalizer (no DB calls, no I/O) maps `unit_rate` → `rate` and `currency` → `currency_code` on read.
- The read boundary in `invoice-detail-view.tsx` is the SOLE call site for the normalizer; no ad-hoc mappings elsewhere.
- A Vitest fixture covers legacy shape, canonical shape, both-present precedence, NaN guard, and round-trip preservation.
- An integration test asserts that saving a legacy-shape invoice does NOT zero / null out canonical fields.
- INV-VAL-006/007/008 are no longer silent data-loss landmines.
- No production data migration required (Option A path, per CONTEXT.md recommendation).
- No new permissions, no new env vars, no schema changes.
</success_criteria>

<output>
After completion, create `.planning/phases/50-editable-invoice-detail-fields/50-16-SUMMARY.md` per the standard summary template, including:
- The normalizer file path + the exact function signatures.
- The 1-line wire-up site in invoice-detail-view.tsx (before/after snippets).
- The 7 Vitest case names and their assertions.
- The Plan 50-16 integration test name + the captured `extracted_data.line_items` payload from the assertion.
- Confirmation that production data is untouched (in-memory normalization only; legacy seed JSONB on disk remains in its legacy shape until the user makes an edit).
</output>
</content>
