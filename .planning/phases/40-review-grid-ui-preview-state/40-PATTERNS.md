# Phase 40: Review Grid UI (Preview State) - Pattern Map

**Mapped:** 2026-04-25
**Files analyzed:** 2 (1 modified + 1 new)
**Analogs found:** 2 / 2

## File Classification

| New/Modified File | Role | Data Flow | Closest Analog | Match Quality |
|-------------------|------|-----------|----------------|---------------|
| `apps/web/app/home/[account]/purchase-orders/_components/po-upload-page.tsx` (MODIFY) | client component (3-state container) | request-response (client → server action → render) | `apps/web/app/home/[account]/shipments/_components/upload-template-page.tsx` lines 415-604 (preview-state JSX) + current Phase 36 self (empty-state branch + drag/drop) | exact (same role: 3-state upload page; same data flow: file → parse action → preview JSX) |
| `apps/web/app/home/[account]/purchase-orders/_lib/server/po-upload-page-actions.ts` (NEW) | server action wrapper (`'use server'`) | request-response (FormData → discriminated-union return) | `apps/web/app/home/[account]/shipments/_lib/server/upload-actions.ts` lines 1-9, 264-305 (`parseUploadTemplate` action) | role-match (same role: parse-file server action; data flow differs: shipments uses string `fileContent`, ours needs FormData → Buffer for binary `.xlsx`) |

## Pattern Assignments

### `po-upload-page.tsx` (MODIFY — client component, 3-state container)

**Primary analog:** `apps/web/app/home/[account]/shipments/_components/upload-template-page.tsx`
**Self-reference:** existing Phase 36 implementation lines 1-147 (preserve empty-state + drag/drop scaffolding)

#### A. Existing Phase 36 imports — extend, don't replace (current file lines 1-9)

```typescript
'use client';

import { useRef, useState } from 'react';
import { FileSpreadsheet } from 'lucide-react';

import { Button } from '@kit/ui/button';
import { cn } from '@kit/ui/cn';
import { toast } from '@kit/ui/sonner';
```

**Phase 40 ADD:**
- `useTransition` from `react` (replaces ad-hoc `isParsing` boolean — see analog line 95: `const [isParsing, startParsing] = useTransition();`)
- `Card`, `CardContent` from `@kit/ui/card` (stat cards + No-POs-found card per D-04, D-11)
- `Spinner` from `@kit/ui/spinner` (locked-dropzone state per D-10) OR `Loader2` from `lucide-react`
- `CheckCircle`, `AlertCircle`, `AlertTriangle` from `lucide-react` (status badges + sub-row icons per D-02)
- `parsePoUploadAction` from `../_lib/server/po-upload-page-actions` (Phase 40 NEW file)
- `type { ParsedPo }` from `../_lib/server/po-upload-actions` (Phase 39's export — type-only import to avoid pulling server code)

#### B. State extension (D-07 hand-off contract)

**Existing Phase 36 state (lines 22-24) — preserve verbatim:**
```typescript
const [flowState, setFlowState] = useState<'empty' | 'preview' | 'confirmed'>('empty');
const [isDragOver, setIsDragOver] = useState(false);
const fileInputRef = useRef<HTMLInputElement>(null);
```

**Phase 40 ADD (after the existing 3 lines, before `void setFlowState`):**
```typescript
const [parsedPos, setParsedPos] = useState<ParsedPo[]>([]);
const [currentFile, setCurrentFile] = useState<File | null>(null);
const [isParsing, startParsing] = useTransition();
```

**REMOVE the `void setFlowState` line at line 28** — Phase 40 actually uses the setter, so the lint suppressor is no longer needed.

#### C. `handleFiles` — replace the line-69 `console.log` placeholder

**Current Phase 36 placeholder (lines 68-70):**
```typescript
// D-14: accepted — console.log ONLY, NOTHING ELSE
console.log('PO upload file accepted:', file.name);
if (fileInputRef.current) fileInputRef.current.value = '';
```

**Replace with the parse-action call. Mirrors analog `processFile` lines 132-186.** Adapted for Buffer transport + discriminated-union return per D-12:

```typescript
setCurrentFile(file);

const formData = new FormData();
formData.append('file', file);

startParsing(async () => {
  try {
    const result = await parsePoUploadAction(formData);

    if (!result.success) {
      // D-12: map error code → toast copy with Download Template action (D-13)
      const message =
        result.error === 'invalid_xlsx'
          ? "This file isn't a valid .xlsx"
          : 'The file appears empty or corrupted';

      toast.error(message, {
        action: {
          label: 'Download Template',
          onClick: () => {
            window.location.href = `/home/${accountSlug}/purchase-orders/download-template`;
          },
        },
      });

      setCurrentFile(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      return; // NO transition — stay in 'empty'
    }

    setParsedPos(result.pos);
    setFlowState('preview'); // D-11: preview even when result.pos.length === 0
  } catch {
    // Defensive: any non-mapped throw still keeps user in empty state
    toast.error('Failed to parse file. Please try again.');
    setCurrentFile(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  }
});
```

**Toast `action` shape source — `po-upload-dialog.tsx` is sibling but NOT the model. Use the existing wrong-file-type toast from current `po-upload-page.tsx` lines 49-56 verbatim:**
```typescript
toast.error('Please upload a .xlsx file using the PO Upload Template', {
  action: {
    label: 'Download Template',
    onClick: () => {
      window.location.href = `/home/${accountSlug}/purchase-orders/download-template`;
    },
  },
});
```

#### D. `handleCancel` (D-07 — NEW handler)

**Pattern source:** `upload-template-page.tsx` lines 273-279 (`handleReset`):
```typescript
const handleReset = useCallback(() => {
  setFlowState('empty');
  setParseResult(null);
  setImportResult(null);
  setSelectedRows(new Set());
  setCurrentFile(null);
}, []);
```

**Phase 40 adaptation — D-07 verbatim spec:**
```typescript
function handleCancel() {
  setFlowState('empty');
  setParsedPos([]);
  setCurrentFile(null);
  // isParsing is managed by useTransition — auto-resets when transition settles.
  // No manual reset; transition will end naturally.
  if (fileInputRef.current) fileInputRef.current.value = '';
}
```

#### E. Empty-state dropzone — extend with `isParsing` locked state (D-10)

**Current Phase 36 dropzone (lines 96-146) — preserve structure, add locked-state via `cn`.** Pattern source: `upload-template-page.tsx` lines 318-352 (the `isParsing` composition):

```tsx
<div
  className={cn(
    'relative cursor-pointer rounded-lg border-2 border-dashed p-8 text-center transition-colors',
    'mx-auto mt-8 max-w-2xl',
    isDragOver
      ? 'border-primary bg-primary/5'
      : 'border-muted-foreground/30 hover:border-muted-foreground/50',
    isParsing && 'pointer-events-none opacity-60', // D-10
  )}
  onDragOver={handleDragOver}
  onDragLeave={handleDragLeave}
  onDrop={handleDrop}
  onClick={() => !isParsing && fileInputRef.current?.click()} // D-10: lock click during parse
  data-test="po-upload-dropzone"
>
  ...
  <div className="flex flex-col items-center gap-4">
    {isParsing ? (
      <Spinner className="h-10 w-10" data-test="po-parsing-spinner" />
    ) : (
      <FileSpreadsheet className="text-muted-foreground h-10 w-10" />
    )}

    <div className="space-y-2">
      <p className="text-sm font-medium">
        {isParsing
          ? `Parsing ${currentFile?.name ?? 'file'}…`
          : 'Drop Excel file here or browse'}
      </p>
      <p className="text-muted-foreground text-xs">
        {isParsing ? 'Please wait' : 'Accepts .xlsx files using the PO Upload Template'}
      </p>
    </div>
    ...
  </div>
</div>
```

Also gate `handleFiles` early entry on `isParsing` (Phase 36 D-15 fileInputRef reset still applies):
```typescript
function handleFiles(files: FileList | null) {
  if (isParsing) return; // D-10 anti-double-fire
  if (!files || files.length === 0) return;
  ...
}
```

#### F. PREVIEW state JSX — REPLACE the `if (flowState === 'preview') return null` stub (current line 92)

**Pattern source:** `upload-template-page.tsx` lines 415-604. Adapt for `ParsedPo[]` shape (no `selectedRows` checkboxes — D-08 makes confirm an all-or-nothing gate).

##### F.1 File-info + ghost Cancel header strip (D-05)

**Analog lines 423-434 — verbatim adaptation:**
```typescript
{/* shipments analog */}
<div className="flex items-center justify-between">
  <div>
    <p className="text-sm font-medium">{currentFile?.name}</p>
    <p className="text-muted-foreground text-xs">
      {currentFile ? formatBytes(currentFile.size) : ''} &middot;{' '}
      {parseResult.totalRows} rows parsed
    </p>
  </div>
  <Button variant="ghost" size="sm" onClick={handleReset}>
    Cancel
  </Button>
</div>
```

**Phase 40 adaptation:**
```tsx
<div className="flex items-center justify-between">
  <div>
    <p className="text-sm font-medium">{currentFile?.name}</p>
    <p className="text-muted-foreground text-xs">
      {currentFile ? formatBytes(currentFile.size) : ''} &middot; {parsedPos.length} POs parsed
    </p>
  </div>
  <Button variant="ghost" size="sm" onClick={handleCancel} data-test="po-cancel-btn">
    Cancel
  </Button>
</div>
```

**Reuse `formatBytes` helper** — copy from analog lines 75-79:
```typescript
function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
```

##### F.2 4-stat Card row (D-04)

**Analog lines 436-460 — adapted for the 4 PO-specific counts.** D-04 spec: POs found / Line items / Ready / With errors.

```tsx
<Card>
  <CardContent className="flex gap-6 py-3">
    <div className="text-center" data-test="preview-stat-pos-found">
      <p className="text-2xl font-bold">
        {parsedPos.filter((p) => p.po_number !== '__no_po__').length}
      </p>
      <p className="text-muted-foreground text-xs">POs found</p>
    </div>
    <div className="text-center" data-test="preview-stat-line-items">
      <p className="text-2xl font-bold">
        {parsedPos.reduce((sum, p) => sum + p.line_items.length, 0)}
      </p>
      <p className="text-muted-foreground text-xs">Line items</p>
    </div>
    <div className="text-center" data-test="preview-stat-ready">
      <p className="text-2xl font-bold text-green-600">
        {parsedPos.filter((p) => p.errors.length === 0).length}
      </p>
      <p className="text-muted-foreground text-xs">Ready</p>
    </div>
    <div className="text-center" data-test="preview-stat-errored">
      <p className="text-destructive text-2xl font-bold">
        {parsedPos.filter((p) => p.errors.length > 0).length}
      </p>
      <p className="text-muted-foreground text-xs">With errors</p>
    </div>
  </CardContent>
</Card>
```

##### F.3 Preview table — D-01 auto-expand on errored POs (NEW pattern, structure from analog lines 462-580)

**Analog table shell (lines 462-477) verbatim:**
```typescript
<Card>
  <CardContent className="p-0">
    <div className="overflow-x-auto">
      <table className="w-full text-sm" data-test="preview-table">
        <thead>
          <tr className="border-b bg-muted/50">
            <th className="px-3 py-2 text-left font-medium">PO Number</th>
            <th className="px-3 py-2 text-left font-medium">Store</th>
            <th className="px-3 py-2 text-left font-medium">Line Items</th>
            <th className="px-3 py-2 text-left font-medium">Status</th>
          </tr>
        </thead>
        <tbody>
          ...
```

**Row-rendering — bespoke per D-01/D-02 (no analog has this exact pattern, so this is new but follows the analog's `<tr>` + `<td>` conventions):**

```tsx
{parsedPos.map((po) => {
  const isErrored = po.errors.length > 0;
  const hasWarnings = po.warnings.length > 0;
  const displayPoNumber = po.po_number === '__no_po__' ? 'Unassigned rows' : po.po_number;

  return (
    <Fragment key={po.po_number}>
      {/* Main PO row */}
      <tr
        className={cn(
          'border-b last:border-0',
          isErrored && 'bg-destructive/5',
        )}
        data-test="preview-po-row"
        data-po-number={po.po_number}
        aria-expanded={isErrored || hasWarnings ? 'true' : undefined}
      >
        <td className="px-3 py-2 font-mono text-xs">{displayPoNumber}</td>
        <td className="px-3 py-2">{po.header.store_name ?? '—'}</td>
        <td className="px-3 py-2">{po.line_items.length}</td>
        <td className="px-3 py-2">
          {isErrored ? (
            <div className="text-destructive flex items-center gap-1">
              <AlertCircle className="h-3.5 w-3.5" />
              <span className="text-xs">⚠ {po.errors.length} error{po.errors.length > 1 ? 's' : ''}</span>
            </div>
          ) : hasWarnings ? (
            <div className="flex items-center gap-1 text-amber-600">
              <AlertTriangle className="h-3.5 w-3.5" />
              <span className="text-xs">⚠ {po.warnings.length} warning{po.warnings.length > 1 ? 's' : ''} (Ready)</span>
            </div>
          ) : (
            <div className="flex items-center gap-1 text-green-600">
              <CheckCircle className="h-3.5 w-3.5" />
              <span className="text-xs">Ready</span>
            </div>
          )}
        </td>
      </tr>

      {/* D-02: errors sub-rows first, then warnings sub-rows */}
      {po.errors.map((err, i) => (
        <tr
          key={`err-${po.po_number}-${i}`}
          className="bg-destructive/5 border-b last:border-0"
          data-test="preview-error-row"
        >
          <td className="text-destructive px-3 py-1 pl-8 text-xs" colSpan={4}>
            Row {err.rowNumber}: {err.message}
          </td>
        </tr>
      ))}
      {po.warnings.map((w, i) => (
        <tr
          key={`warn-${po.po_number}-${i}`}
          className="border-b bg-amber-50 last:border-0"
          data-test="preview-warning-row"
        >
          <td className="px-3 py-1 pl-8 text-xs text-amber-600" colSpan={4}>
            Row {w.rowNumber}: {w.message}
          </td>
        </tr>
      ))}
    </Fragment>
  );
})}
```

**Note:** `Fragment` import needed — `import { Fragment, useRef, useState, useTransition } from 'react'`. Sub-row template `'Row N: <message>'` per Phase 38 D-15 (field NOT prefixed — message is self-contained).

##### F.4 No-POs-found card (D-11)

**Replaces F.3 table when `parsedPos.length === 0`. No analog — bespoke:**

```tsx
{parsedPos.length === 0 ? (
  <Card data-test="po-no-pos-found">
    <CardContent className="flex flex-col items-center gap-3 py-12 text-center">
      <FileSpreadsheet className="text-muted-foreground h-10 w-10" />
      <p className="text-sm font-medium">No POs found in this file.</p>
      <p className="text-muted-foreground text-xs">
        Make sure your data starts on row 5 below the template headers.
      </p>
    </CardContent>
  </Card>
) : (
  <Card>{/* preview table from F.3 */}</Card>
)}
```

##### F.5 Bottom action bar (D-09)

**Analog lines 582-601 verbatim shape, our copy + gate:**

```tsx
{/* When parsedPos.length === 0, render Cancel only (D-11) */}
<div className="flex justify-end gap-3">
  <Button variant="outline" onClick={handleCancel} data-test="po-cancel-btn">
    Cancel
  </Button>
  {parsedPos.length > 0 && (
    <Button
      onClick={() => {/* Phase 41 fills */}}
      disabled={parsedPos.some((p) => p.errors.length > 0) || isParsing}
      data-test="po-confirm-upload-btn"
      aria-describedby="po-confirm-helper-text"
    >
      Confirm Upload
    </Button>
  )}
</div>

{/* D-06 helper text — only when blocked by errors */}
{parsedPos.some((p) => p.errors.length > 0) && (
  <p
    id="po-confirm-helper-text"
    className="text-destructive text-right text-xs"
  >
    Fix errors in {parsedPos.filter((p) => p.errors.length > 0).length} PO
    {parsedPos.filter((p) => p.errors.length > 0).length > 1 ? 's' : ''} before confirming.
  </p>
)}
```

##### F.6 Top-level wrapper for the preview branch

```tsx
return (
  <div className="space-y-4" data-test="po-preview-page">
    {/* F.1 file-info + Cancel */}
    {/* F.2 stat cards */}
    {/* F.3 table OR F.4 no-pos-found */}
    {/* F.5 action bar + helper text */}
  </div>
);
```

---

### `po-upload-page-actions.ts` (NEW — server action wrapper)

**Primary analog:** `apps/web/app/home/[account]/shipments/_lib/server/upload-actions.ts` (`parseUploadTemplate`, lines 1-9 + 264-305 for the `'use server'` + discriminated-union pattern)
**Secondary analog:** existing PO server action `apps/web/app/home/[account]/purchase-orders/_lib/server/po-actions.ts` lines 1-9 (file-level `'use server'` convention in this feature)
**FormData → Buffer reference:** `apps/web/content/documentation/features/file-uploads.mdoc` lines 107-145 (canonical doc'd pattern) + `apps/web/app/api/admin/documents/[id]/preview/route.ts` line 45 (`Buffer.from(await fileData.arrayBuffer())`)

#### A. File-level directives (analog lines 1-3)

```typescript
'use server';

import 'server-only';
```

**Note on Phase 39 D-18 / Phase 37 D-07 "per-function not file-level":** Next.js requires the directive at file-level for any file with action exports. The Phase 37/39 phrasing means *"keep `'use server'` files separate from pure helper files"* — i.e. don't put `'use server'` on `po-upload-actions.ts` (which exports `parsePoUpload(buffer)` accepting a non-serializable Buffer, plus type-only exports). The new `po-upload-page-actions.ts` IS a `'use server'` file because all its exports cross the RPC boundary. This is the correct factoring per D-18.

#### B. Imports (analog lines 5-9, adapted)

```typescript
import { enhanceAction } from '@kit/next/actions';
import { z } from 'zod';

import { parsePoUpload, type ParsedPo } from './po-upload-actions';
```

**Note:** No `getSupabaseServerClient` / `requireUser` needed — page-level gate at `upload/page.tsx` already enforces auth + `purchase_orders.manage` permission per CONTEXT line 162. The action runs on user input from an already-gated page; re-verifying would be defensive code (CLAUDE.md: "Avoid defensive code — use RLS instead").

#### C. Discriminated-union return type (D-12 contract)

**Analog pattern (lines 71-88):**
```typescript
interface ParseResult {
  success: true;
  fileName: string;
  totalRows: number;
  rows: ParsedRow[];
  summary: { ... };
}

interface ParseError {
  success: false;
  error: string;
  expected?: string[];
  actual?: string[];
}
```

**Phase 40 adaptation (D-12 verbatim shape):**
```typescript
type ParsePoUploadResult =
  | { success: true; pos: ParsedPo[] }
  | { success: false; error: 'invalid_xlsx' | 'empty_workbook' };
```

#### D. Action body — FormData → Buffer + try/catch + error mapping

**Pattern composition:**
- `enhanceAction` wrapper from `po-actions.ts` lines 31-57
- Discriminated-union return from `upload-actions.ts` lines 264-305
- `Buffer.from(await file.arrayBuffer())` from `apps/web/app/api/admin/documents/[id]/preview/route.ts:45`
- Throw → discriminated-union mapping (D-12, this is bespoke):

```typescript
export const parsePoUploadAction = enhanceAction(
  async function (formData: FormData): Promise<ParsePoUploadResult> {
    const file = formData.get('file');

    if (!(file instanceof File)) {
      return { success: false, error: 'invalid_xlsx' };
    }

    const buffer = Buffer.from(await file.arrayBuffer());

    try {
      const pos = await parsePoUpload(buffer);
      return { success: true, pos };
    } catch (err) {
      // Phase 39 D-19: parser throws verbatim 'Invalid XLSX file' / 'Workbook has no sheets'
      const message = err instanceof Error ? err.message : '';

      if (message === 'Workbook has no sheets') {
        return { success: false, error: 'empty_workbook' };
      }
      // Default: 'Invalid XLSX file' OR any other XLSX-parsing error → invalid_xlsx
      return { success: false, error: 'invalid_xlsx' };
    }
  },
  {
    auth: true,
    // No schema — FormData is not Zod-friendly; the File-instance check above is the validation.
  },
);
```

**Important — `enhanceAction` schema field is omitted** because Zod doesn't natively parse `FormData` instances. The `file instanceof File` check at the top of the action body IS the validation. This matches the doc'd pattern at `file-uploads.mdoc:113-118`:
```typescript
async (formData: FormData, user) => {
  const file = formData.get('file') as File;
  if (!file) throw new Error('No file provided');
  ...
}
```
We replace the `as File` cast + truthy check with `instanceof File` + discriminated-union return (no thrown error to client per D-12 rationale).

---

## Shared Patterns

### `data-test` attribute on every interactive surface (Phase 36 D-16)
**Source:** existing `po-upload-page.tsx` lines 97, 110, 118, 139 (`data-test="po-upload-page"`, `data-test="po-upload-dropzone"`, etc.)
**Apply to:** every new clickable / asserted-on element in Phase 40 per CONTEXT D-Discretion list (lines 97-105 of CONTEXT.md):
- Page root preview state: `data-test="po-preview-page"`
- Stat cards: `data-test="preview-stat-{pos-found|line-items|ready|errored}"`
- Table: `data-test="preview-table"`
- PO row: `data-test="preview-po-row"` + `data-po-number={po.po_number}`
- Sub-rows: `data-test="preview-error-row"` / `data-test="preview-warning-row"`
- Buttons: `data-test="po-confirm-upload-btn"`, `data-test="po-cancel-btn"`
- No-POs card: `data-test="po-no-pos-found"`
- Spinner: `data-test="po-parsing-spinner"`

### `cn()` for conditional classes (Phase 36 line 99 already)
**Source:** existing `po-upload-page.tsx` lines 99-105 (drag-over computation)
**Apply to:** the new `isParsing && 'pointer-events-none opacity-60'` D-10 composition.

### sonner `toast.error(message, { action: { label, onClick } })` (Phase 36 D-09)
**Source:** existing `po-upload-page.tsx` lines 49-56 (wrong-file-type toast)
**Apply to:** D-13 parser-failure toasts (both `invalid_xlsx` and `empty_workbook` codes navigate to the same `download-template` URL):
```typescript
toast.error(message, {
  action: {
    label: 'Download Template',
    onClick: () => {
      window.location.href = `/home/${accountSlug}/purchase-orders/download-template`;
    },
  },
});
```

### Hardcoded strings — NO `<Trans>` wrapping (Phase 36 D-17)
**Source:** existing `po-upload-page.tsx` lines 125-128 (English literal labels)
**Apply to:** all new labels in Phase 40 ("POs found", "Line items", "Ready", "With errors", "Confirm Upload", "Unassigned rows", helper text, No-POs-found message). Per CONTEXT line 109, the PO feature gets a single i18n pass later, not per-phase wrapping.

### Existing helper preserved — `formatBytes`
**Source:** `upload-template-page.tsx:75-79`
**Apply to:** D-05 file-info strip in the new preview state. Copy as a top-level function in `po-upload-page.tsx` (not exported — inner helper, like the analog).

### Preserve Phase 36 D-15 — fileInputRef reset on every exit path
**Source:** existing `po-upload-page.tsx` lines 36-37, 57-58, 64-65, 70 (5 spots)
**Apply to:** the new `handleCancel` (D-07) AND every error-path `return` in the new `handleFiles` parse block. The `if (fileInputRef.current) fileInputRef.current.value = '';` line MUST appear before each early return so the same file can be re-dropped.

---

## No Analog Found

| Surface | Reason |
|---------|--------|
| **Auto-expand on errored POs (D-01) — main row + N error sub-rows + M warning sub-rows in same `<tbody>`** | The shipments analog renders one row per `ParsedRow` with errors/warnings as `<td>` content within that row. PO upload's grouped-by-PO pattern with severity-stacked sub-rows is genuinely new. Use the `<tr>` + `<td>` shell from the analog (lines 478-575) but the sub-row branching is bespoke per D-01/D-02. |
| **No-POs-found Card (D-11)** | No prior empty-state card in upload flows — `upload-template-page.tsx` shows error rows when CSV is invalid, but doesn't have a "successfully parsed but zero rows" branch. The pattern follows generic `<Card>` + `<CardContent>` with `lucide-react FileSpreadsheet` icon (already imported by Phase 36). |
| **Disabled-Confirm helper text positioned BELOW the action bar (D-06)** | Shipments' analog has no equivalent — its disabled state hinges on `selectedImportCount === 0` with no explanatory copy. Bespoke `<p>` element with `id="po-confirm-helper-text"` + `aria-describedby` link from the disabled Confirm button per CONTEXT line 111 a11y note. |

---

## Metadata

**Analog search scope:**
- `apps/web/app/home/[account]/shipments/_components/upload-template-page.tsx` (preview-state JSX, drag/drop + parse flow)
- `apps/web/app/home/[account]/shipments/_lib/server/upload-actions.ts` (server-action with discriminated-union return)
- `apps/web/app/home/[account]/purchase-orders/_components/po-upload-page.tsx` (current Phase 36 self — empty-state branch and drag/drop handlers)
- `apps/web/app/home/[account]/purchase-orders/_components/po-upload-dialog.tsx` (sibling sonner toast + Spinner usage)
- `apps/web/app/home/[account]/purchase-orders/_lib/server/po-upload-actions.ts` (Phase 39's `parsePoUpload`/`ParsedPo`/`RowError` exports — frozen)
- `apps/web/app/home/[account]/purchase-orders/_lib/server/po-actions.ts` (file-level `'use server'` convention in this feature)
- `apps/web/content/documentation/features/file-uploads.mdoc` (canonical FormData → File pattern doc)
- `apps/web/app/api/admin/documents/[id]/preview/route.ts` (`Buffer.from(await file.arrayBuffer())` precedent)
- `packages/next/src/actions/index.ts` (`enhanceAction` signature)

**Files scanned:** 9 source files + 1 doc + the `parsePoUpload` interface confirmed via Grep on the frozen file.

**Pattern extraction date:** 2026-04-25
