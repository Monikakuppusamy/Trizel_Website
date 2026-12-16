# Phase 34: Template Download Server Action + Route — Pattern Map

**Mapped:** 2026-04-22
**Files analyzed:** 2 (both new)
**Analogs found:** 2 / 2 (with composite/caveat mapping for the generator)

## File Classification

| New File | Role | Data Flow | Closest Analog | Match Quality |
|----------|------|-----------|----------------|---------------|
| `apps/web/app/home/[account]/purchase-orders/_lib/server/po-template-generator.ts` | utility / server-only generator | transform (config → in-memory bytes) | `apps/web/app/home/[account]/shipments/_lib/server/template-config.ts` (structural) + `apps/web/app/home/[account]/purchase-orders/_lib/server/po-template-config.ts` (config import) | role-match (structural — shipments is CSV, Phase 34 is XLSX; no exceljs analog exists in the repo) |
| `apps/web/app/home/[account]/purchase-orders/download-template/route.ts` | route handler (App Router) | request-response (binary file download) | `apps/web/app/home/[account]/members/policies/route.ts` (auth + slug param) + `apps/web/app/api/admin/documents/[id]/download/route.ts` (binary Buffer response) + `apps/web/app/api/token-usage/[accountId]/export/route.ts` (xlsx headers) | composite — each analog covers a different concern |

**Pattern landscape note:** the repo has **zero existing uses of `exceljs`** (grep-confirmed — only planning docs reference it). `exceljs` is a genuinely new dependency for v1.10 and the generator has no native analog in-tree. Phase 34 must follow the exceljs library docs for styling/formula/merge APIs; the codebase contribution is purely the *packaging* convention (`import 'server-only'`, `_lib/server/`, config-driven column metadata).

---

## Pattern Assignments

### `apps/web/app/home/[account]/purchase-orders/_lib/server/po-template-generator.ts` (utility, transform)

**Primary structural analog:** `apps/web/app/home/[account]/shipments/_lib/server/template-config.ts`
**Config dependency (Phase 33):** `apps/web/app/home/[account]/purchase-orders/_lib/server/po-template-config.ts`

#### `server-only` convention + config import (mirror exactly)

**Source:** `apps/web/app/home/[account]/shipments/_lib/server/template-config.ts` lines 1-16

```typescript
import 'server-only';

import { Tables } from '@kit/supabase/database';

export type ShipmentRow = Tables<'shipments'>;

// ----------------------------------------------------------------
// Template columns — single source of truth for the upload template
// ----------------------------------------------------------------

export interface TemplateColumn {
  key: string;
  label: string;
  required: boolean;
  type?: 'date' | 'text';
}
```

**Apply to Phase 34:** same `import 'server-only'` at top. Instead of *defining* columns inline, the generator imports from the Phase 33 config.

#### Config-driven generation (mirror the approach)

**Source:** `apps/web/app/home/[account]/shipments/_lib/server/template-config.ts` lines 73-101

```typescript
export function generateTemplateCSV(shipments: ShipmentRow[]): string {
  const headers = TEMPLATE_COLUMNS.map((col) => col.label).join(',');

  const rows = shipments.map((shipment) => {
    const fields = TEMPLATE_COLUMNS.map((col) => {
      const key = col.key as keyof ShipmentRow;
      const raw = shipment[key];

      if (col.type === 'date') {
        return escapeCsvField(formatDateCell(raw));
      }
      return escapeCsvField(raw !== null && raw !== undefined ? String(raw) : '');
    });
    return fields.join(',');
  });

  return [headers, ...rows].join('\n');
}

export function generateBlankTemplateCSV(): string {
  return TEMPLATE_COLUMNS.map((col) => col.label).join(',');
}
```

**Apply to Phase 34 (caveat — XLSX, not CSV):** same pattern of driving column layout from a `TEMPLATE_COLUMNS`-like const, but with exceljs `Workbook` API instead of string concatenation. The Phase 33 config (`PO_TEMPLATE_COLUMNS` + `PO_TEMPLATE_CALCULATED_COLUMNS`) is already structured for this use (see `header`, `scope`, `type`, `required` fields).

#### Config shape to consume (Phase 33 — verified exports)

**Source:** `apps/web/app/home/[account]/purchase-orders/_lib/server/po-template-config.ts`

Phase 33 exports all the metadata Phase 34 needs:

- `PO_TEMPLATE_COLUMNS` (14 entries, `as const satisfies readonly PoTemplateColumn[]`) — line 29-44. Each entry has `{ key, header, required, scope: 'po' | 'line', type: 'date' | 'number' | 'text' }`. Use `header` for the column-header row; use `required` to pick yellow vs green fill; use `scope` to compute the banner merge ranges (A..H for 'po', I..N for 'line'); use `type` to pick the Excel number format.
- `PO_TEMPLATE_CALCULATED_COLUMNS` (1 entry for Total, line 58-67) with `{ key, header, formula: '=IF(Lx="","",Lx*Mx)', fill: 'grey' }`. The `formula` field is a **placeholder** per Phase 33 D-05 — Phase 34 finalizes row-indexed substitution (e.g. `=IF(L5="","",L5*M5)` per row). Do not emit the literal `Lx`/`Mx` string.
- `PO_HEADER_KEYS` (8 entries, line 94-96) and `LINE_ITEM_KEYS` (6 entries, line 99-101) — use `.length` to derive merge-range column letters (e.g. `PO_HEADER_KEYS.length === 8 → A1:H1`).
- `REQUIRED_KEYS` (11 entries, line 104-106) — not directly needed for layout since each column has its own `required` boolean, but useful if the Instructions sheet enumerates required columns by key.

**Crucial constraint from CONTEXT.md (specifics bullet #2):** derive column letters from `PO_HEADER_KEYS.length` and `LINE_ITEM_KEYS.length`, never hardcode `'A1:H1'` / `'I1:N1'` / `'O1'` strings.

#### Purity constraint (no DB, no env, no logger)

The generator takes zero arguments (or at most `{ blankRowCount }` with default `BLANK_ROW_COUNT = 20` per D-03) and returns `Promise<Buffer>`. Unlike the `document-actions.ts` analog below, the generator **does not** call `getLogger()` or `getSupabaseServerClient()` — all side effects live in the route handler. CONTEXT.md specifics bullet #5 is emphatic on this.

#### exceljs API — no in-tree analog

Grep-confirmed: the repo has zero prior use of exceljs. Follow the official exceljs docs for:
- `new ExcelJS.Workbook()`, `workbook.addWorksheet(name)`
- `sheet.mergeCells('A1:H1')`, cell `.fill`, `.font`, `.alignment`, `.border`
- `cell.value = { formula: '=IF(L5="","",L5*M5)' }` for per-row formulas
- `cell.numFmt = 'dd/mm/yyyy'` / `'0'` / `'0.00'` per D-13
- `workbook.xlsx.writeBuffer()` returns `Promise<ExcelJS.Buffer>` which is a Node `Buffer` subtype — assignable to `NextResponse` body directly.

---

### `apps/web/app/home/[account]/purchase-orders/download-template/route.ts` (route handler, request-response)

Three-analog composite: auth/param shape + binary response shape + xlsx headers. Each pattern below cites the analog it comes from.

#### Auth + slug param parsing (mirror exactly)

**Source:** `apps/web/app/home/[account]/members/policies/route.ts` lines 1-15, 65-69

```typescript
import { NextResponse } from 'next/server';

import { z } from 'zod';

import { enhanceRouteHandler } from '@kit/next/routes';
import { getSupabaseServerClient } from '@kit/supabase/server-client';

export const GET = enhanceRouteHandler(
  async function ({ params, user }) {
    const client = getSupabaseServerClient();
    const { account } = z.object({ account: z.string() }).parse(params);

    try {
      // ... handler body ...
    } catch (error) {
      // ... error response ...
    }
  },
  {
    auth: true,
  },
);
```

**Apply to Phase 34 exactly:** same imports, same `enhanceRouteHandler({ auth: true })` wrapper, same Zod `params` parse. `user` is guaranteed non-null because `auth: true` — use `user.id` for the logging context.

#### Team-membership check via `has_role_on_account` RPC (mirror)

**Source:** `apps/web/app/home/[account]/invoices/_lib/server/task-actions.ts` lines 805-810

```typescript
async function hasRoleOnAccount(client: SupabaseClientType, accountId: string): Promise<boolean> {
  const { data } = await client.rpc('has_role_on_account', {
    account_id: accountId,
  });
  return data || false;
}
```

**Source (slug → id resolution):** `apps/web/app/home/[account]/rate-cards/_lib/server/rate-card-actions.ts` lines 45-56

```typescript
export async function getAccountIdBySlug(accountSlug: string): Promise<string> {
  const supabase = getSupabaseServerClient();
  const { data, error } = await supabase
    .from('accounts')
    .select('id')
    .eq('slug', accountSlug)
    .single();
  if (error || !data) {
    throw new Error('Account not found');
  }
  return data.id;
}
```

**Apply to Phase 34 (D-08):** after `z.parse`, resolve `account` slug → `account.id` via `.from('accounts').select('id').eq('slug', account).single()`, then call `client.rpc('has_role_on_account', { account_id: accountId })`. If the RPC returns `false` (or the account row isn't found), return `NextResponse.json({ error: '...' }, { status: 403 })` — never leak existence of the account via a distinguishable 404 vs 403. The RPC runs under RLS and uses `auth.uid()` internally, so no user-id arg is needed.

**Divergence from token-usage analog:** the existing `apps/web/app/api/token-usage/[accountId]/export/route.ts` (lines 34-56) does a raw `accounts_memberships` SELECT — do **not** copy that shape. It accepts an `accountId` UUID path param (not a slug), and it hand-rolls the membership check instead of calling the canonical RPC. The `has_role_on_account` RPC is the idiom per CLAUDE.md "Existing Helper Functions — Use These!" and per CONTEXT.md code_context.

#### Binary `Buffer` response with file-download headers (mirror)

**Source:** `apps/web/app/api/admin/documents/[id]/download/route.ts` lines 44-54

```typescript
// Convert blob to buffer
const buffer = Buffer.from(await fileData.arrayBuffer());

// Return the file with appropriate headers
return new NextResponse(buffer, {
  headers: {
    'Content-Type': document.mime_type || 'application/octet-stream',
    'Content-Disposition': `attachment; filename="${document.file_name}"`,
    'Content-Length': buffer.length.toString(),
  },
});
```

**Source (xlsx MIME + filename):** `apps/web/app/api/token-usage/[accountId]/export/route.ts` lines 193-198

```typescript
return new NextResponse(csvContent, {
  headers: {
    'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'Content-Disposition': `attachment; filename="token-usage-${accountId}-${new Date().toISOString()}.xlsx"`,
  },
});
```

**Apply to Phase 34:** same shape, composing both analogs:

```typescript
const buffer = await generatePoTemplate(); // Promise<Buffer> from exceljs

return new NextResponse(buffer, {
  headers: {
    'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'Content-Disposition': 'attachment; filename="PO_Upload_Template_v1.xlsx"',
    'Content-Length': buffer.length.toString(),
    'Cache-Control': 'no-store', // D-09
  },
});
```

**CAVEAT 1 (critical):** the token-usage analog ships CSV bytes with an `.xlsx` extension and an xlsx MIME — it is a shortcut and Phase 34 must NOT replicate that. Real XLSX bytes from `workbook.xlsx.writeBuffer()` are required (CONTEXT.md code_context, downstream-consumer bullet: Phase 35's anchor-based download bypasses any client-side MIME fixup).

**CAVEAT 2:** the token-usage analog puts the `accountId` and a timestamp in the filename. Phase 34 uses the fixed canonical filename `PO_Upload_Template_v1.xlsx` per the milestone spec — no dynamic filename.

**CAVEAT 3:** add `Cache-Control: no-store` per D-09 — neither analog sets this header but it's required for Phase 34 so config changes take effect on the next download.

#### Error-path: 500 with structured logging

**Source (logger pattern):** `apps/web/app/home/[account]/shipments/_lib/server/document-actions.ts` lines 28-68

```typescript
export const downloadDocumentAction = enhanceAction(
  async function (data, user) {
    const logger = await getLogger();
    const ctx = {
      name: 'download-document',
      userId: user.id,
      documentId: data.documentId,
    };

    logger.info(ctx, 'Fetching document record');

    const client = getSupabaseServerClient();
    // ...

    if (fetchError) {
      logger.error({ ...ctx, error: fetchError }, 'Failed to fetch document record');
      throw new Error('Failed to fetch document');
    }
    // ...
  },
```

**Apply to Phase 34 (D-10):** at the top of the `try`, create:

```typescript
const logger = await getLogger();
const ctx = {
  name: 'po-template-generator',
  userId: user.id,
  accountSlug: account,
};
```

On exceljs/buffer-build failure, call `logger.error({ ...ctx, error }, 'Failed to generate template')` and return:

```typescript
return NextResponse.json(
  { error: 'Failed to generate template' },
  { status: 500 },
);
```

**Divergence from document-actions analog:** that file is a server *action* (throws on failure, `enhanceAction` converts to toast); Phase 34 is a route *handler* (returns a `NextResponse`, never throws past the `try`). Copy the `logger` + `ctx` shape, not the `throw new Error(...)` control flow.

---

## Shared Patterns

### `import 'server-only'` on generator module
**Source:** `apps/web/app/home/[account]/shipments/_lib/server/template-config.ts` line 1, and every other `_lib/server/*.ts` in the PO feature.
**Apply to:** `po-template-generator.ts` (the generator).
**Do not apply to:** `download-template/route.ts` (the route handler) — App Router `route.ts` files are implicitly server-only per CONTEXT.md code_context.

### `enhanceRouteHandler({ auth: true })` from `@kit/next/routes`
**Source:** `apps/web/app/home/[account]/members/policies/route.ts` lines 5, 66-69.
**Apply to:** the route handler — it's the idiomatic wrapper for auth enforcement + optional Zod body/params parsing. Project CLAUDE.md ("Route Handlers (API Routes)") mandates this.

### `has_role_on_account` RPC for membership checks
**Source:** `apps/web/app/home/[account]/invoices/_lib/server/task-actions.ts` lines 805-810.
**Apply to:** the route handler's team-membership check (D-08).
**Why preferred over raw SELECT on `accounts_memberships`:** it runs under RLS with `auth.uid()` auto-bound; CLAUDE.md "Existing Helper Functions — Use These!" forbids re-rolling this logic.

### Structured logging with `getLogger()` from `@kit/shared/logger`
**Source:** `apps/web/app/home/[account]/shipments/_lib/server/document-actions.ts` lines 30-36, and CLAUDE.md "Structured Logging" section.
**Apply to:** the route handler's error path (D-10).
**Context shape to use:** `{ name: 'po-template-generator', userId, accountSlug, error }`.

---

## No Analog Found

| File | Role | Data Flow | Reason |
|------|------|-----------|--------|
| N/A — exceljs API usage | utility | transform | Repo has zero existing `exceljs` usage; Phase 34 introduces the dependency. Follow official exceljs docs for `Workbook`, `addWorksheet`, `mergeCells`, cell `.fill` / `.font` / `.alignment` / `.numFmt`, formula values, and `workbook.xlsx.writeBuffer()`. No in-tree code to copy. |

---

## Metadata

**Analog search scope:**
- `apps/web/app/home/[account]/**/route.ts` (only 1 exists: members/policies)
- `apps/web/app/api/**/route.ts` (scanned for `enhanceRouteHandler` + binary response + xlsx)
- `apps/web/app/home/[account]/shipments/_lib/server/*.ts` (template + upload pattern)
- `apps/web/app/home/[account]/purchase-orders/_lib/server/*.ts` (Phase 33 config + sibling modules)
- Grep: `exceljs` (zero in-tree usage)
- Grep: `has_role_on_account` (one idiomatic helper in invoices/task-actions.ts)
- Grep: `getLogger` (document-actions.ts matches the CLAUDE.md logging recipe)
- Grep: `new NextResponse(buffer|Buffer|arrayBuffer` (admin documents download is the cleanest Buffer-body analog)

**Files scanned:** ~60 (route handlers, server actions, _lib/server modules)
**Pattern extraction date:** 2026-04-22

---

## PATTERN MAPPING COMPLETE

**Phase:** 34 - Template Download Server Action + Route
**Files classified:** 2
**Analogs found:** 2 / 2 (composite analog for generator; 3-analog composite for route)

### Coverage
- Files with exact analog: 1 (route handler — multiple analogs cover each concern)
- Files with role-match analog: 1 (generator — structural template pattern, but no exceljs analog)
- Files with no analog: 0 (exceljs API treated as external dep, not a codebase gap)

### Key Patterns Identified
1. All `_lib/server/` modules start with `import 'server-only'` and export config-driven helpers.
2. Route handlers use `enhanceRouteHandler({ auth: true })` + `z.object({ account: z.string() }).parse(params)` for slug extraction.
3. Team-membership check canonical form: resolve slug → account.id, then `client.rpc('has_role_on_account', { account_id })` — never raw `accounts_memberships` SELECT.
4. Binary downloads: `new NextResponse(buffer, { headers: { 'Content-Type', 'Content-Disposition: attachment; filename="..."', 'Content-Length' } })`.
5. Structured logging in route error paths: `const logger = await getLogger(); const ctx = { name, userId, ...domain }; logger.error({ ...ctx, error }, 'message')`.

### File Created
`.planning/phases/34-template-download-server-action-route/34-PATTERNS.md`

### Ready for Planning
Pattern mapping complete. Planner can now reference analog patterns in PLAN.md files.
