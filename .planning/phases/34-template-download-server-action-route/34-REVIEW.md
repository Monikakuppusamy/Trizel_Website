---
phase: 34-template-download-server-action-route
reviewed: 2026-04-22T00:00:00Z
depth: standard
files_reviewed: 3
files_reviewed_list:
  - apps/web/app/home/[account]/purchase-orders/_lib/server/po-template-generator.ts
  - apps/web/app/home/[account]/purchase-orders/_lib/server/po-template-generator.smoke.test.ts
  - apps/web/app/home/[account]/purchase-orders/download-template/route.ts
findings:
  critical: 0
  warning: 3
  info: 5
  total: 8
status: issues_found
---

# Phase 34: Code Review Report

**Reviewed:** 2026-04-22
**Depth:** standard
**Files Reviewed:** 3
**Status:** issues_found

## Summary

Phase 34 delivers a clean, well-decomposed implementation of the PO template download endpoint. The pure-generator + auth-aware route handler split is correct, the authorization model collapses "slug missing" and "not a member" into a single 403 (no tenant-existence leakage), and the `Buffer -> Uint8Array` workaround at the `NextResponse` boundary is documented and minimal.

Authorization correctly resolves slug -> account.id then calls `has_role_on_account` (which auto-binds `auth.uid()`), matching the canonical pattern in `schemas/05-memberships.sql`. The generator stays free of DB / env / logger imports per D-02. Headers (`Content-Type`, `Content-Disposition`, `Content-Length`, `Cache-Control: no-store`) are all present and correct.

Three issues warrant attention before scale (none block ship): (1) `colLetter` will throw at column 27 — fine today (15 cols) but a silent ship-blocker the moment anyone adds a column to `PO_TEMPLATE_COLUMNS`; (2) the slug-not-found branch logs a Supabase error object that may include stack traces and PII via the `error` field — the authorization decision is correct but the log payload is noisier than necessary; (3) the smoke test writes to `/tmp` unconditionally, which is fine for a dev-only file but should be gated or skipped under CI to avoid surprising side effects on shared runners.

## Warnings

### WR-01: `colLetter` silently caps the template at 26 columns

**File:** `apps/web/app/home/[account]/purchase-orders/_lib/server/po-template-generator.ts:55-60`
**Issue:** `colLetter()` throws when `index > 26`, but the entire generator addresses cells via this helper. The current 14 input + 1 calculated layout (15 cols, max index `O`) fits comfortably, but adding a 12th line-item column (e.g. `tax_code`, `discount_pct`, etc.) would push past `Z` and the generator would throw at module-warm time on the first download — not at config-edit time. The error message ("out of range (1..26)") gives no hint about which column triggered it. Given that `PO_TEMPLATE_COLUMNS` is explicitly the "single source of truth" and is expected to grow (Phases 37–41 also key off it), this is a foot-gun.

**Fix:** Replace with a loop that handles `AA`..`AZ`, `BA`..`ZZ`. Drop-in:

```ts
function colLetter(index: number): string {
  if (index < 1) {
    throw new Error(`Column index ${index} must be >= 1`);
  }
  let n = index;
  let result = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    result = String.fromCharCode(65 + rem) + result;
    n = Math.floor((n - 1) / 26);
  }
  return result;
}
```

This keeps the same behaviour for 1..26 and removes the upper bound. No callers need to change.

### WR-02: Slug-resolution warn log includes raw Supabase error object

**File:** `apps/web/app/home/[account]/purchase-orders/download-template/route.ts:52-61`
**Issue:** The `if (slugError || !accountRow)` branch logs `{ ...ctx, error: slugError }`. When the slug truly doesn't exist, `slugError` is `null` (because `.maybeSingle()` returns `{ data: null, error: null }` for zero rows) — fine. But when there is a real DB error (PostgREST 500, RLS reject, network blip), the entire Supabase error object is logged at `warn` level with the original SQL `details`/`hint` fields, then the user sees a 403. That conflates two cases: "user is not a member" (expected, low-signal) and "the DB is broken" (unexpected, high-signal that should be a 500 + `error`-level log). It also means a malicious slug-spam attacker can fill the `warn` stream with low-signal log lines that are indistinguishable from real outages.

**Fix:** Split the two cases:

```ts
const { data: accountRow, error: slugError } = await client
  .from('accounts')
  .select('id')
  .eq('slug', account)
  .maybeSingle();

if (slugError) {
  logger.error({ ...ctx, error: slugError }, 'accounts lookup failed');
  return NextResponse.json({ error: 'Failed to resolve account' }, { status: 500 });
}

if (!accountRow) {
  // Treat as 403 to avoid leaking tenant existence; debug-level keeps the noise low.
  logger.debug(ctx, 'account slug not found — collapsing to 403');
  return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
}
```

This preserves the no-leak guarantee (still 403 to the caller) while keeping the log signal honest.

### WR-03: Smoke test writes to `/tmp` unconditionally

**File:** `apps/web/app/home/[account]/purchase-orders/_lib/server/po-template-generator.smoke.test.ts:25-29`
**Issue:** `writeFileSync('/tmp/po-template-test.xlsx', buf)` runs every time the test executes, including in CI. The file naming intent ("`*.smoke.test.ts` so it stays separate from the project's regression suite") suggests this is dev-only, but vitest will pick up `*.test.ts` by default unless explicitly excluded. On a CI runner the path may not be writable, may be cleaned mid-run by another job, or may surprise a security scan. Writing also makes the test non-hermetic — running it twice in parallel on the same machine races on the same file.

**Fix:** Either gate on an env var (`if (process.env.WRITE_SMOKE_FIXTURE === '1')`) or move the write into a separate `it.skip` / `describe.skip` block, or use `tmpdir()` from `node:os` to scope per-process:

```ts
import { tmpdir } from 'node:os';
import { join } from 'node:path';

if (process.env.WRITE_SMOKE_FIXTURE === '1') {
  const out = join(tmpdir(), `po-template-${process.pid}.xlsx`);
  writeFileSync(out, buf);
  console.log(`[smoke] wrote ${buf.length} bytes to ${out}`);
}
```

The `console.log` could likewise be gated; the eslint-disable comment hints the author already knows it's a smell.

## Info

### IN-01: Hex ARGB constants flagged as TODO are still in `as const`-exported state

**File:** `apps/web/app/home/[account]/purchase-orders/_lib/server/po-template-generator.ts:23-29`
**Issue:** The TODO ("awaiting ARGB transcription from v1 template — UAT may surface drift") is honest, but the constants are exported. Once a downstream module imports them (e.g., a future preview tool), changing them later becomes a mini API break. Either drop the `export` until UAT confirms the values, or move them into the config file alongside `PO_TEMPLATE_COLUMNS` so future drift-checks have one place to look.

**Fix:** Drop `export` on `FILL_*` and `FONT_HEADER_COLOR` until UAT confirms; the smoke test only imports `BLANK_ROW_COUNT`.

### IN-02: `PO_TEMPLATE_CALCULATED_COLUMNS` empty-array guard at runtime is dead under TS

**File:** `apps/web/app/home/[account]/purchase-orders/_lib/server/po-template-generator.ts:118-121`
**Issue:** `PO_TEMPLATE_CALCULATED_COLUMNS[0]` is checked for falsiness, but the array is declared `as const` with one literal element, so TS knows `[0]` is never `undefined`. The defensive throw is unreachable under current types. Harmless, but the comment suggests it's defending against a future where someone empties the array — in that case a typed assertion at the config site is stronger.

**Fix:** Either delete the runtime check (TS already guarantees it), or add a config-side type assertion:

```ts
// in po-template-config.ts
type NonEmpty<T> = readonly [T, ...T[]];
export const PO_TEMPLATE_CALCULATED_COLUMNS = [...] as const satisfies NonEmpty<{ key: string; header: string; ... }>;
```

### IN-03: `Content-Disposition` filename is hardcoded — version drift with config

**File:** `apps/web/app/home/[account]/purchase-orders/download-template/route.ts:110-111`
**Issue:** `'attachment; filename="PO_Upload_Template_v1.xlsx"'` hardcodes "v1" in the filename, but no constant in the config file ties this to a milestone version. If/when the template schema changes, this filename and the v1.10 milestone will drift apart silently.

**Fix:** Pull the filename into the config file (or a tiny `po-template-meta.ts`) so the version bump happens in one place:

```ts
// po-template-config.ts
export const PO_TEMPLATE_FILENAME = 'PO_Upload_Template_v1.xlsx';

// route.ts
'Content-Disposition': `attachment; filename="${PO_TEMPLATE_FILENAME}"`,
```

Bonus: add `filename*=UTF-8''...` for clients that render UTF-8 filenames specially (not strictly needed for ASCII-only "v1" name).

### IN-04: `NUM_FMT_INT` / `NUM_FMT_DATE` / `NUM_FMT_TWO_DECIMAL` only used at top of file

**File:** `apps/web/app/home/[account]/purchase-orders/_lib/server/po-template-generator.ts:34-36`
**Issue:** The number-format constants are local to the generator, but the same magic strings (e.g. `'dd/mm/yyyy'`) almost certainly appear in the parser/validator (Phases 37–38). If they drift, validators will accept or reject formats that don't match what the template renders. Worth promoting to the shared config file later.

**Fix:** Move to `po-template-config.ts` (no behaviour change today, just sets up Phases 37–38 to import the same constants):

```ts
export const PO_TEMPLATE_NUM_FORMATS = {
  date: 'dd/mm/yyyy',
  int: '0',
  twoDecimal: '0.00',
} as const;
```

### IN-05: Generator comment "exceljs accepts formula WITHOUT the leading '='" — load-bearing knowledge buried in inline comment

**File:** `apps/web/app/home/[account]/purchase-orders/_lib/server/po-template-generator.ts:163`
**Issue:** The inline note (`exceljs accepts formula WITHOUT the leading '='`) is a real gotcha that will trip the next maintainer who tries to "fix" the formula by prefixing `=`. Smoke test currently doesn't open the workbook with exceljs to confirm the formula round-trips, so this is the only safety net.

**Fix:** Add a one-liner to the smoke test that re-reads the buffer and asserts the formula was emitted with a leading `=` (exceljs's responsibility, but cheap to verify):

```ts
const wb2 = new ExcelJS.Workbook();
await wb2.xlsx.load(buf);
const total = wb2.getWorksheet('Template')!.getCell('O3').value as { formula: string };
expect(total.formula).toMatch(/^IF\(L3=/);
```

This locks in the contract and makes the inline comment a tested invariant.

---

_Reviewed: 2026-04-22_
_Reviewer: Claude (gsd-code-reviewer)_
_Depth: standard_
