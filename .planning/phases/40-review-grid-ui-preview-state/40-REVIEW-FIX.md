---
phase: 40-review-grid-ui-preview-state
fixed_at: 2026-04-25T00:00:00Z
review_path: .planning/phases/40-review-grid-ui-preview-state/40-REVIEW.md
iteration: 1
findings_in_scope: 6
fixed: 6
skipped: 0
status: all_fixed
---

# Phase 40: Code Review Fix Report

**Fixed at:** 2026-04-25
**Source review:** .planning/phases/40-review-grid-ui-preview-state/40-REVIEW.md
**Iteration:** 1

**Summary:**
- Findings in scope: 6 (1 Critical + 5 Warning; Info excluded by `fix_scope: critical_warning`)
- Fixed: 6
- Skipped: 0

## Fixed Issues

### CR-01: Server action lacks auth, schema validation, and `enhanceAction`

**Files modified:**
- `apps/web/app/home/[account]/purchase-orders/_lib/server/po-upload-page-actions.ts`
- `apps/web/app/home/[account]/purchase-orders/_components/po-upload-page.tsx`
- `apps/web/app/home/[account]/purchase-orders/upload/page.tsx`

**Commit:** `0ab0568e`

**Applied fix:**
- Rewrote `parsePoUploadAction` with `enhanceAction({ auth: true, schema: ParsePoUploadSchema })`, dropping the bare `'use server'` function.
- Added a Zod schema (`ParsePoUploadSchema`) requiring `accountId: z.string().uuid()` and `file: z.instanceof(File)` with a refinement enforcing `0 < size <= 10 MiB`.
- Added a server-side `has_permission(user.id, accountId, 'purchase_orders.manage')` RPC call before any buffer allocation; on `false` or RPC error, returns the new `'forbidden'` discriminated-union variant without parsing the file.
- Added structured logging via `getLogger()` with a `{ name, userId, accountId }` ctx — info on success (with `poCount` and `bytes`), warn on parse failure / forbidden, error on RPC failure.
- Extended the result union to include `'forbidden'`; updated the `ParsePoUploadResult` exported type.
- Modified the client to (a) accept a new `accountId: string` prop, (b) call the action with the typed `{ accountId, file }` argument instead of `FormData`, and (c) map the new `'forbidden'` error code to a generic permission toast that does not enumerate state.
- Updated `upload/page.tsx` to pass `accountId={account.id}` (already loaded for the existing permission gate) into `<PoUploadPage />`.

### WR-01: Race condition between `handleCancel` and in-flight parse transition

**Files modified:**
- `apps/web/app/home/[account]/purchase-orders/_components/po-upload-page.tsx`

**Commit:** `8fdf0898`

**Applied fix:**
- Added `requestIdRef = useRef(0)` as a monotonically-increasing generation counter.
- In `handleFiles`, captured `const requestId = ++requestIdRef.current` before invoking `startParsing`.
- Inside the transition callback, added `if (requestId !== requestIdRef.current) return;` immediately after `await parsePoUploadAction(...)` so stale results no-op.
- Updated `handleCancel` to bump `requestIdRef.current++` before clearing state, invalidating any in-flight request without depending on `useTransition` cancellation (which does not exist).

### WR-02: Client-only file-size and MIME validation is trivially bypassable

**Files modified:**
- `apps/web/app/home/[account]/purchase-orders/_lib/server/po-upload-page-actions.ts` (covered in CR-01 commit)

**Commit:** `0ab0568e` (combined with CR-01 — both findings fix the same `parsePoUploadAction` body and Zod schema in one atomic edit)

**Applied fix:**
- The `MAX_UPLOAD_BYTES = 10 * 1024 * 1024` constant is enforced inside the Zod schema via `z.instanceof(File).refine((f) => f.size > 0 && f.size <= MAX_UPLOAD_BYTES, ...)`.
- Server now rejects oversized payloads before `Buffer.from(await file.arrayBuffer())` runs.
- File-type extension/MIME guards remain client-side for UX (the parser-throws-on-bad-bytes mapping inside the action covers the security boundary for content type — corrupt or non-xlsx payloads collapse to `'invalid_xlsx'`).
- Client `MAX_FILE_SIZE` is unchanged and still kept in sync with the server constant via inline comments at both sites.

### WR-03: `window.location.href` for "Download Template" forces full-page reload

**Files modified:**
- `apps/web/app/home/[account]/purchase-orders/_components/po-upload-page.tsx`

**Commit:** `dbfad6d3`

**Applied fix:**
- Added a `downloadTemplate()` helper that programmatically creates a transient `<a href={...} rel="noopener">` element, calls `.click()`, and removes it.
- Replaced both `window.location.href = ...` callsites (wrong-type toast and parse-error toast) with `onClick: downloadTemplate`.
- The download route's `Content-Disposition: attachment` header surfaces the file as a browser download without leaving the page, so `parsedPos`, `currentFile`, and `flowState` survive the click.

### WR-04: Hardcoded color utilities instead of semantic Shadcn tokens

**Files modified:**
- `apps/web/app/home/[account]/purchase-orders/_components/po-preview-table.tsx`
- `apps/web/app/home/[account]/purchase-orders/_components/po-upload-page.tsx`

**Commit:** `d2802cae`

**Applied fix:**
- Inspected `apps/web/styles/theme.utilities.css`: semantic `text-warning` / `bg-warning` / `text-success` utilities exist but their backing CSS variables (`--warning`, `--success`) are NOT defined in `theme.css`, `shadcn-ui.css`, or `modern-theme.css`. Switching to the semantic class names would silently produce no color in either theme.
- Adopted the second option suggested by the reviewer: paired light/dark variants on the existing amber/green classes — `text-amber-600 dark:text-amber-400`, `bg-amber-50 dark:bg-amber-950/30`, `text-green-600 dark:text-green-400`.
- Updated all five callsites: warning status pill, warning sub-row text, warning sub-row background, success status pill, "Ready" stat counter.
- Updated the docblock at `po-preview-table.tsx` to record the dark-mode pairing decision tied to WR-04.

### WR-05: User-facing strings are not internationalized

**Files modified:**
- `apps/web/app/home/[account]/purchase-orders/_components/po-upload-page.tsx`
- `apps/web/app/home/[account]/purchase-orders/_components/po-preview-table.tsx`
- `apps/web/lib/i18n/i18n.settings.ts`
- `apps/web/public/locales/en/purchase-orders.json` (new file)

**Commit:** `2d3d20a0`

**Applied fix:**
- Created a new `purchase-orders` translation namespace at `apps/web/public/locales/en/purchase-orders.json` with two top-level sections: `upload` (dropzone, errors, actions, preview) and `previewTable` (columns, status, subRow, unassignedRows).
- Registered `'purchase-orders'` in `defaultI18nNamespaces` in `lib/i18n/i18n.settings.ts`.
- Replaced every hardcoded English string in both components with `<Trans i18nKey="purchase-orders:..." defaults="..." />` (JSX) or `t('...')` (toast strings, where `toast.error` requires a string).
- Added `useTranslation('purchase-orders')` for imperative `t` access; documented in a comment why the dual approach is needed (toast API takes strings, not JSX).
- Used i18next plural rules (`_one` / `_other`) for the error count, warning count, and "Fix errors in N PO(s)" helper text.
- Used `values={{ row, message }}` interpolation for the error/warning sub-row template.
- Reused the same `previewTable.subRow` key for both error and warning sub-rows (same template — only the surrounding row's color differs).

## Verification

- TypeScript: `npx tsc --noEmit -p apps/web/tsconfig.json` reports no errors in any modified file (pre-existing errors in `charge-templates/`, `publish-template-dialog.tsx`, etc. are unaffected and out of scope).
- Each fix was verified by re-reading the modified file and confirming the change took effect with no surrounding code corruption.
- Each commit is atomic per finding (CR-01 + WR-02 grouped because their fixes share the same edit to the server action body).

## Logic-bug flag

None — all fixes are structural (auth wrapping, async state guard, navigation method, color tokens, i18n extraction) rather than algorithmic, so semantic-correctness review by a human is not strictly required. Recommended manual smoke tests:

1. Upload a `.xlsx` as a member without `purchase_orders.manage` (e.g., via a dev-tools fetch directly to the action) → confirm toast says "You do not have permission..." and no preview transition occurs.
2. Upload a > 10 MiB file via a hand-crafted FormData → confirm Zod rejects with `'File missing or exceeds 10 MiB'` and no `Buffer.from` allocation happens.
3. Start an upload, click Cancel before parse completes → confirm preview never appears even after the action resolves.
4. From the wrong-type toast, click "Download Template" → confirm the .xlsx downloads in the same tab and the dropzone state is preserved.
5. Toggle dark mode on the preview page → confirm warning amber and "Ready" green remain legible.
6. Set `NEXT_PUBLIC_DEFAULT_LOCALE=xx` (a missing locale) and reload → confirm `defaults="..."` fallbacks render correctly.

---

_Fixed: 2026-04-25_
_Fixer: Claude (gsd-code-fixer)_
_Iteration: 1_
