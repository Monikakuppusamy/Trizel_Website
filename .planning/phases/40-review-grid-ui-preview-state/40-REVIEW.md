---
phase: 40-review-grid-ui-preview-state
reviewed: 2026-04-25T00:00:00Z
depth: standard
files_reviewed: 3
files_reviewed_list:
  - apps/web/app/home/[account]/purchase-orders/_lib/server/po-upload-page-actions.ts
  - apps/web/app/home/[account]/purchase-orders/_components/po-preview-table.tsx
  - apps/web/app/home/[account]/purchase-orders/_components/po-upload-page.tsx
findings:
  critical: 1
  warning: 5
  info: 6
  total: 12
status: issues_found
---

# Phase 40: Code Review Report

**Reviewed:** 2026-04-25
**Depth:** standard
**Files Reviewed:** 3
**Status:** issues_found

## Summary

The Phase 40 review-grid-UI surface introduces an `xlsx` parsing server action and a row-grouped client preview component. The code is well-commented and clearly traces back to phase decisions, but it deviates from several project conventions established in `CLAUDE.md` and `apps/web/AGENTS.md`:

1. **Critical:** the new server action `parsePoUploadAction` does not use the project-mandated `enhanceAction` wrapper from `@kit/next/actions` and does not enforce auth/authorization itself. Its docblock claims this is intentional ("Authorization: NOT re-verified here ... Re-verifying inside the action would be defensive code"), but server actions are independently-callable RPC endpoints — any authenticated user can invoke them via direct POST regardless of whether the hosting page redirects unauthorized users away. The "RLS handles it" guidance in `CLAUDE.md` applies to data fetching against tables protected by row-level security; here the action accepts and parses arbitrary user-supplied binary data with zero auth/permission checks, no schema validation, and no logging. This is a hardening gap, not defensive code.
2. **Warning-level:** a race condition in `handleCancel` (the in-flight `useTransition` callback can resurrect the cancelled preview state); missing server-side file-size and file-type guards (10 MiB cap is enforced only on the client and is trivially bypassable); `window.location.href` used for download-template links (full reload, breaks SPA navigation); hardcoded color utilities (`text-amber-600`, `bg-amber-50`, `text-green-600`) instead of semantic Shadcn tokens; no i18n via `Trans`.
3. **Info-level:** duplicated `if (isParsing) return` guard, magic string `'__no_po__'` not shared with the parser module, "MB" vs "MiB" inconsistency in user copy, redundant warning emoji alongside the lucide icon, suspect `aria-expanded` on a `<tr>` that has no associated disclosure control, and a `flowState === 'confirmed'` branch that renders `null` (intentional Phase 41 placeholder but a user reaching that state would see a blank screen).

## Critical Issues

### CR-01: Server action lacks auth, schema validation, and `enhanceAction`

**File:** `apps/web/app/home/[account]/purchase-orders/_lib/server/po-upload-page-actions.ts:49-78`

**Issue:** `parsePoUploadAction` is exported as a `'use server'` function but is built on raw `FormData` with no `enhanceAction` wrapper, no Zod schema, no authentication check, no authorization check (no `has_permission('purchase_orders.manage')` call), no per-user logging, and no upload-size guard. The file's docblock argues that hoisting auth into the action is "defensive code" because the hosting `upload/page.tsx` already redirects unauthorized users — but server actions are independent RPC endpoints. Any authenticated user (including users from other team accounts) can POST directly to this action and have the server allocate a `Buffer` from arbitrarily-sized file content and run the `xlsx` parser on it. There is no DB write here today, so the blast radius is limited to CPU/memory, but the hardening gap (no auth, no size cap, no logging) is real and contradicts both the project's `enhanceAction` standard (`CLAUDE.md` -> "Server Actions Implementation") and the server-action-builder skill (`auth: true` is required by default).

In particular:
- No call to `has_permission(user.id, account.id, 'purchase_orders.manage')` — the action does not even know which account the upload is for.
- No size limit — the client check at `po-upload-page.tsx:79` (10 MiB) is trivially bypassed by calling the action directly. A 1 GB `Buffer` allocation per request is a memory-pressure concern.
- No file-type validation server-side — the parser will throw `'Invalid XLSX file'` and the action will return `'invalid_xlsx'`, but the parser still does the `XLSX.read` work first.
- No structured logging via `getLogger()` (every other server action in the repo logs ctx including `userId`).

**Fix:** Re-wrap with `enhanceAction`, validate with Zod (size-bounded `instanceof File`), and verify the caller's permission for the target account:

```typescript
'use server';

import { enhanceAction } from '@kit/next/actions';
import { getLogger } from '@kit/shared/logger';
import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { z } from 'zod';

import { parsePoUpload, type ParsedPo } from './po-upload-actions';

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MiB — keep in sync with client.

const ParsePoUploadSchema = z.object({
  accountId: z.string().uuid(),
  file: z
    .instanceof(File)
    .refine((f) => f.size > 0 && f.size <= MAX_UPLOAD_BYTES, {
      message: 'File missing or exceeds 10 MiB',
    }),
});

export type ParsePoUploadResult =
  | { success: true; pos: ParsedPo[] }
  | { success: false; error: 'invalid_xlsx' | 'empty_workbook' | 'forbidden' };

export const parsePoUploadAction = enhanceAction(
  async ({ accountId, file }, user): Promise<ParsePoUploadResult> => {
    const logger = await getLogger();
    const ctx = { name: 'parsePoUpload', userId: user.id, accountId };
    const client = getSupabaseServerClient();

    const { data: allowed } = await client.rpc('has_permission', {
      user_id: user.id,
      account_id: accountId,
      permission_name: 'purchase_orders.manage',
    });

    if (!allowed) {
      logger.warn(ctx, 'Unauthorized PO upload parse attempt');
      return { success: false, error: 'forbidden' };
    }

    const buffer = Buffer.from(await file.arrayBuffer());

    try {
      const pos = await parsePoUpload(buffer);
      logger.info({ ...ctx, poCount: pos.length }, 'PO upload parsed');
      return { success: true, pos };
    } catch (err) {
      const message = err instanceof Error ? err.message : '';
      if (message === 'Workbook has no sheets') {
        return { success: false, error: 'empty_workbook' };
      }
      return { success: false, error: 'invalid_xlsx' };
    }
  },
  { auth: true, schema: ParsePoUploadSchema },
);
```

The client must then send `accountId` alongside the file, and the `'forbidden'` branch should map to a generic toast.

## Warnings

### WR-01: Race condition between `handleCancel` and in-flight parse transition

**File:** `apps/web/app/home/[account]/purchase-orders/_components/po-upload-page.tsx:144-151, 95-122`

**Issue:** `handleCancel` resets `flowState` to `'empty'` and clears `parsedPos`/`currentFile`, but the in-flight `useTransition` callback started in `startParsing` is not aborted. When the server action eventually resolves, the callback at lines 120-121 unconditionally calls `setParsedPos(result.pos)` and `setFlowState('preview')`, resurrecting the cancelled preview state and contradicting the user's cancel intent. The inline comment ("isParsing is managed by useTransition — auto-resets when transition settles. No manual reset needed.") addresses the spinner, not the stale write.

**Fix:** Track the active request with a generation counter and discard stale results, or use an `AbortController` (note: `useTransition` itself cannot be cancelled — you have to ignore the result):

```typescript
const requestIdRef = useRef(0);

// inside handleFiles, before startParsing:
const requestId = ++requestIdRef.current;

startParsing(async () => {
  const result = await parsePoUploadAction(formData);
  if (requestId !== requestIdRef.current) return; // cancelled / superseded
  // ... existing branches
});

// in handleCancel:
function handleCancel() {
  requestIdRef.current++; // invalidate any in-flight request
  setFlowState('empty');
  setParsedPos([]);
  setCurrentFile(null);
  if (fileInputRef.current) fileInputRef.current.value = '';
}
```

### WR-02: Client-only file-size and MIME validation is trivially bypassable

**File:** `apps/web/app/home/[account]/purchase-orders/_components/po-upload-page.tsx:23-27, 65-84`

**Issue:** `MAX_FILE_SIZE`, `ALLOWED_EXTENSIONS`, and `ALLOWED_MIME_TYPES` are enforced only in the browser. The server action accepts any `File` of any size. A direct POST or a hand-crafted FormData submission bypasses all three checks and forces the server to allocate `Buffer.from(await file.arrayBuffer())` for the full payload before the `xlsx` parser even rejects it.

**Fix:** Mirror the size limit (and at minimum a magic-byte / extension check) inside the server action via the Zod schema in CR-01. Keep the client-side check for UX, but it must not be the security boundary.

### WR-03: `window.location.href` for "Download Template" forces full-page reload and loses preview state

**File:** `apps/web/app/home/[account]/purchase-orders/_components/po-upload-page.tsx:71, 109`

**Issue:** Both Download Template toast actions use `window.location.href = '/home/${accountSlug}/purchase-orders/download-template'`. This triggers a full document load that destroys the in-memory preview (`parsedPos`, `currentFile`, `flowState`) and bypasses Next.js client navigation. If the download-template route streams a file (typical pattern), the user is yanked to a new URL while the file streams; if it returns `Content-Disposition: attachment`, the navigation may actually error out or leave the user on a blank page depending on browser. Either way, state loss is unintended.

**Fix:** Trigger the download via a hidden anchor or `fetch` + `Blob` so the user stays on the page:

```typescript
function downloadTemplate() {
  const link = document.createElement('a');
  link.href = `/home/${accountSlug}/purchase-orders/download-template`;
  link.rel = 'noopener';
  // Optional: link.download = 'po-upload-template.xlsx';
  document.body.appendChild(link);
  link.click();
  link.remove();
}

// then in toast action:
action: { label: 'Download Template', onClick: downloadTemplate }
```

### WR-04: Hardcoded color utilities instead of semantic Shadcn tokens

**File:** `apps/web/app/home/[account]/purchase-orders/_components/po-preview-table.tsx:92, 100, 128, 132`
**File:** `apps/web/app/home/[account]/purchase-orders/_components/po-upload-page.tsx:194`

**Issue:** Per `CLAUDE.md` ("Styling -> Prefer Shadcn-ui classes like `bg-background`, `text-muted-foreground`"), color choices should flow through the design-token layer so dark-mode and theme overrides work. The preview table uses raw `text-amber-600`, `bg-amber-50`, `text-green-600`, and the page uses `text-green-600`. In dark mode `bg-amber-50` against the destructive's destructive/5 row will be visually inconsistent; `text-amber-600` may not meet contrast on dark backgrounds.

**Fix:** Either introduce semantic tokens (`text-warning`, `bg-warning/5`, `text-success`) in the theme or wrap with paired light/dark variants (`text-amber-600 dark:text-amber-400`, etc.). At minimum, document the design decision and confirm it survives a dark-mode pass.

### WR-05: User-facing strings are not internationalized

**File:** `apps/web/app/home/[account]/purchase-orders/_components/po-preview-table.tsx:48-51, 59, 79, 87, 95, 102`
**File:** `apps/web/app/home/[account]/purchase-orders/_components/po-upload-page.tsx:67, 81, 102-103, 165, 174, 185, 191, 197, 203, 214-217, 232, 240, 251-252, 302, 307, 321`

**Issue:** `CLAUDE.md` mandates the `Trans` component for all user-facing strings ("Internationalization -> Always use `Trans` component"). All visible copy in these two components is hardcoded English: column headers ("PO Number", "Store", "Line Items", "Status"), state labels ("Ready", "Unassigned rows"), CTAs ("Cancel", "Confirm Upload", "Browse"), helper copy ("Drop Excel file here or browse", "No POs found in this file."), and every toast message. Even though the project currently ships only English, hard-coding in components forces a refactor when a second locale is added and breaks the established pattern.

**Fix:** Move strings to a translation namespace (e.g. `purchase-orders.json`) and render with `<Trans i18nKey="..." />`. Templates with values (e.g. error counts) use the `values` prop and ICU plural rules:

```tsx
<Trans
  i18nKey="purchase-orders:errorCount"
  values={{ count: po.errors.length }}
/>
// purchase-orders.json:
// "errorCount_one": "{{count}} error",
// "errorCount_other": "{{count}} errors"
```

## Info

### IN-01: Duplicate `isParsing` guard is dead code

**File:** `apps/web/app/home/[account]/purchase-orders/_components/po-upload-page.tsx:49, 87`

**Issue:** `if (isParsing) return;` runs at line 49 and again at line 87 with no awaits/state mutations between them that could change `isParsing` (it is the same closure value). The second guard is unreachable when the first passes. The `// D-10 anti-double-fire — gate before any state mutation` comment suggests intent, but `useState` + `useTransition` snapshots `isParsing` for the entire render's event handler, so re-checking the same value is a no-op.

**Fix:** Remove line 87 and its comment. If the intent is to also guard against re-entry from drag/drop while a previous synchronous validation is running, use a `ref` (`isParsingRef.current`) updated alongside `startParsing`.

### IN-02: Magic sentinel string `'__no_po__'` duplicated across modules

**File:** `apps/web/app/home/[account]/purchase-orders/_components/po-preview-table.tsx:59`
**File:** `apps/web/app/home/[account]/purchase-orders/_components/po-upload-page.tsx:183`

**Issue:** The orphan-bucket sentinel is defined as `NO_PO_SENTINEL = '__no_po__'` in `po-upload-actions.ts:412` but consumed via the literal string in two other files. If the sentinel is ever renamed, the UI silently mis-classifies orphan rows as a real PO numbered `__no_po__`.

**Fix:** Export `NO_PO_SENTINEL` from `po-upload-actions.ts` and import it where compared:

```typescript
// in po-upload-actions.ts
export const NO_PO_SENTINEL = '__no_po__';

// in components:
import { NO_PO_SENTINEL } from '../_lib/server/po-upload-actions';
po.po_number === NO_PO_SENTINEL ? 'Unassigned rows' : po.po_number
parsedPos.filter((p) => p.po_number !== NO_PO_SENTINEL).length
```

### IN-03: "10MB" copy contradicts "10 MiB" code

**File:** `apps/web/app/home/[account]/purchase-orders/_components/po-upload-page.tsx:23, 81`

**Issue:** `MAX_FILE_SIZE = 10_485_760` is correctly labeled `// 10 MiB` in the constant comment but the user-facing toast says "File exceeds 10MB limit." 10 MiB ≈ 10.49 MB. A pedantic user uploading a 10.4 MB file will be confused when it succeeds.

**Fix:** Either pick MB and use `10_000_000`, or keep MiB and update copy to "File exceeds 10 MiB limit (≈10.5 MB)" or simply "10 MiB".

### IN-04: Redundant `⚠` glyph alongside lucide warning icon

**File:** `apps/web/app/home/[account]/purchase-orders/_components/po-preview-table.tsx:87, 95`

**Issue:** Both the error and warning status pills render `<AlertCircle />` / `<AlertTriangle />` and then a `⚠` Unicode warning glyph in front of the count. The icon already conveys "warning"; the glyph is duplicate visual noise and may render inconsistently across fonts/platforms (also a screen-reader announces it as "warning sign").

**Fix:** Drop the literal `⚠` from both spans; the lucide icon is sufficient.

### IN-05: `aria-expanded` on `<tr>` without an associated disclosure control

**File:** `apps/web/app/home/[account]/purchase-orders/_components/po-preview-table.tsx:71-73`

**Issue:** `aria-expanded` is intended for elements that act as a toggle (button, link, summary) and have an associated controllable region. The component intentionally has "No collapse interaction by design" (per the docblock at line 30), so applying `aria-expanded="true"` to a static `<tr>` doesn't match any expandable widget pattern and may confuse assistive tech that hears "expanded" without a way to collapse.

**Fix:** Remove the `aria-expanded` attribute. If the goal is to associate the parent row with its sub-rows for screen readers, prefer `aria-describedby` pointing at the IDs of the sub-rows, or restructure the sub-rows under a `<details>`/`<summary>` if a future iteration adds collapse.

### IN-06: `flowState === 'confirmed'` returns `null` with no UI affordance

**File:** `apps/web/app/home/[account]/purchase-orders/_components/po-upload-page.tsx:259`

**Issue:** The placeholder `if (flowState === 'confirmed') return null; // Phase 41 fills` will render a blank page if a future code path ever sets `flowState` to `'confirmed'` before Phase 41 lands. Today no path does, so this is informational, but a stray dispatch in a refactor would silently produce a blank screen.

**Fix:** Replace the bare `return null` with a `Spinner` or "Saving..." placeholder so a future regression is at least visible:

```tsx
if (flowState === 'confirmed') {
  return (
    <div className="flex justify-center py-12">
      <Spinner />
    </div>
  );
}
```

---

_Reviewed: 2026-04-25_
_Reviewer: Claude (gsd-code-reviewer)_
_Depth: standard_
