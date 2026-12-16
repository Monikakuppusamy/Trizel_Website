# Phase 36: Upload Page Route + Empty Dropzone — Pattern Map

**Mapped:** 2026-04-23
**Files analyzed:** 2 (both new)
**Analogs found:** 4 / 4 (all candidate analogs from CONTEXT.md verified at claimed paths)

---

## File Classification

| New File | Role | Data Flow | Closest Analog | Match Quality |
|----------|------|-----------|----------------|---------------|
| `apps/web/app/home/[account]/purchase-orders/upload/page.tsx` | route / server component (auth + permission gate, layout shell) | request-response (server render) | `apps/web/app/home/[account]/shipments/upload/page.tsx` (shell structure) + `apps/web/app/home/[account]/purchase-orders/page.tsx` (permission check block) | exact (hybrid) |
| `apps/web/app/home/[account]/purchase-orders/_components/po-upload-page.tsx` | client component / 3-state container (dropzone + validation + state machine) | event-driven (drag/drop, click, file-pick) | `apps/web/app/home/[account]/shipments/_components/upload-template-page.tsx` (3-state scaffold + dropzone markup) + `apps/web/app/home/[account]/purchase-orders/_components/po-upload-dialog.tsx` (`validateFile` helper + drag handler shape) | exact (hybrid) |

**Why the hybrid:** Phase 36 fuses two established patterns deliberately — a tighter permission-gated route shell (from `purchase-orders/page.tsx`) with the clean `shipments/upload` `withI18n + TeamAccountLayoutPageHeader + PageBody` composition, and a 3-state `flowState` container (from `upload-template-page.tsx`) with a tightened-to-`.xlsx` validator (from `po-upload-dialog.tsx`).

---

## Pattern Assignments

### 1. `apps/web/app/home/[account]/purchase-orders/upload/page.tsx` (server component, request-response)

**Primary analog (shell):** `apps/web/app/home/[account]/shipments/upload/page.tsx` (52 lines)
**Secondary analog (permission check):** `apps/web/app/home/[account]/purchase-orders/page.tsx` (lines 27–38)

#### Imports pattern — mirror `shipments/upload/page.tsx:1-7` and add `requireUserInServerComponent` + `redirect`

```tsx
// FROM shipments/upload/page.tsx:1-7 (mirror exactly)
import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { AppBreadcrumbs } from '@kit/ui/app-breadcrumbs';
import { PageBody } from '@kit/ui/page';

import { withI18n } from '~/lib/i18n/with-i18n';
import { TeamAccountLayoutPageHeader } from '../../_components/team-account-layout-page-header';
// NOTE: path depth is `../../_components/...` because upload/ is one level deeper
// than purchase-orders/page.tsx (which uses `../_components/...`).

// ADD (from purchase-orders/page.tsx:6 + Next.js)
import { requireUserInServerComponent } from '~/lib/server/require-user-in-server-component';
import { redirect } from 'next/navigation';

// ADD (local client component)
import { PoUploadPage } from '../_components/po-upload-page';
```

#### Props + async shell — mirror `shipments/upload/page.tsx:9-25`

```tsx
// shipments/upload/page.tsx:9-25 (copy verbatim, rename Page)
interface UploadPageProps {
  params: Promise<{ account: string }>;
}

async function UploadPage({ params }: UploadPageProps) {
  const { account: accountSlug } = await params;
  const client = getSupabaseServerClient();

  const { data: account, error: accountError } = await client
    .from('accounts')
    .select('id, account_type')  // account_type optional — drop if unused
    .eq('slug', accountSlug)
    .single();

  if (accountError || !account) {
    throw new Error('Account not found');
  }
  // ... permission check goes here (see next block)
}
```

#### Permission gate — mirror `purchase-orders/page.tsx:27-38`, tighten branch

```tsx
// purchase-orders/page.tsx:27-38 — SAME RPC + SAME permission name
const user = await requireUserInServerComponent();

const { data: canUploadRaw } = await client.rpc('has_permission', {
  user_id: user.id,
  account_id: account.id,
  permission_name: 'purchase_orders.manage',
});
const canUpload = canUploadRaw ?? false;

// DIVERGE from purchase-orders/page.tsx: instead of passing canUpload down,
// redirect silently on false (per D-02, CONTEXT.md §decisions).
if (!canUpload) {
  redirect(`/home/${accountSlug}/purchase-orders`);
}
```

#### Render — mirror `shipments/upload/page.tsx:27-42`, swap title + client child

```tsx
// shipments/upload/page.tsx:27-42 (copy shape; swap title string + child component)
return (
  <>
    <TeamAccountLayoutPageHeader
      account={accountSlug}
      title="Upload Purchase Orders"   // hardcoded per D-17
      description={<AppBreadcrumbs />}
    />

    <PageBody>
      <PoUploadPage accountSlug={accountSlug} />
      {/* NOTE: PASS ONLY accountSlug per UI-SPEC §Route + Auth Shell Contract.
          DO NOT pass accountId — no server action is called in Phase 36. */}
    </PageBody>
  </>
);
```

#### Metadata + default export — mirror `shipments/upload/page.tsx:45-52`

```tsx
// shipments/upload/page.tsx:45-52 (shape verbatim; edit strings)
export async function generateMetadata() {
  return {
    title: 'Upload Purchase Orders',
  };
}

export default withI18n(UploadPage);
```

**Do NOT copy from `shipments/upload/page.tsx`:** the `account_type` column in the select is optional for Phase 36 — keep it or drop it (Claude's discretion; dropping reduces unused columns).

**Error handling note:** `throw new Error('Account not found')` on missing account is the codebase convention (`purchase-orders/page.tsx:25`, `shipments/upload/page.tsx:24`). Next.js error boundaries upstream render the error shell — no local try/catch needed.

---

### 2. `apps/web/app/home/[account]/purchase-orders/_components/po-upload-page.tsx` (client component, event-driven)

**Primary analog (3-state scaffold + dropzone markup):** `apps/web/app/home/[account]/shipments/_components/upload-template-page.tsx` (lines 1–17, 85–99, 188–216, 285–352, 407–409)
**Secondary analog (`validateFile` helper + drag handlers + MIME constants):** `apps/web/app/home/[account]/purchase-orders/_components/po-upload-dialog.tsx` (lines 1–5, 24–29, 49–58, 76–89, 91–97)

#### Imports pattern — compose from both analogs

```tsx
// TOP directive (from upload-template-page.tsx:1 and po-upload-dialog.tsx:1)
'use client';

// React primitives (from upload-template-page.tsx:3 — drop useTransition for Phase 36,
// drop useCallback (not needed without parser wiring); keep useRef, useState)
import { useRef, useState } from 'react';

// Icon — UI-SPEC §Component Inventory locks FileSpreadsheet (matches po-upload-dialog.tsx:5)
import { FileSpreadsheet } from 'lucide-react';

// UI primitives
import { Button } from '@kit/ui/button';
import { toast } from '@kit/ui/sonner';
import { cn } from '@kit/ui/cn';
// NOTE: DO NOT import Card/CardContent — UI-SPEC §Component Inventory locks bare <div>
// dropzone, no Card wrapper (diverges from po-upload-dialog.tsx:210-247).

// NOTE: DO NOT import server actions (parser is Phase 37/38/39; save is Phase 41).
// Phase 36 is parser-uncoupled per CONTEXT.md §code_context "Integration Points".
```

#### Component signature + props — tighten `upload-template-page.tsx:66-85`

```tsx
// upload-template-page.tsx:66-69 requires both accountId + accountSlug.
// Phase 36 (per UI-SPEC §Route + Auth Shell Contract) only needs accountSlug
// (used by the wrong-file-type toast's Download Template action URL).
interface PoUploadPageProps {
  accountSlug: string;
}

export function PoUploadPage({ accountSlug }: PoUploadPageProps) {
  // ... state + handlers + render
}
```

#### State declarations — mirror `upload-template-page.tsx:88, 92, 99` (tighten — drop parser-coupled state)

```tsx
// upload-template-page.tsx:88 — flowState shape copied VERBATIM
const [flowState, setFlowState] = useState<'empty' | 'preview' | 'confirmed'>('empty');

// upload-template-page.tsx:92 — isDragOver boolean
const [isDragOver, setIsDragOver] = useState(false);

// upload-template-page.tsx:99 — fileInputRef
const fileInputRef = useRef<HTMLInputElement>(null);

// DO NOT introduce (per CONTEXT.md §specifics bullet 5):
//   - parseResult / parsedPos (Phase 40)
//   - importResult (Phase 41)
//   - selectedRows (Phase 40)
//   - currentFile (Phase 36 does NOT hold the file; console.log only per D-14)
//   - useTransition (no async work in Phase 36)
```

#### File validation constants — mirror `po-upload-dialog.tsx:24-29`, **tighten to `.xlsx` only per D-08**

```tsx
// po-upload-dialog.tsx:24-29 SHAPE copied, .xls removed per D-08
const MAX_FILE_SIZE = 10_485_760; // 10 MiB (identical to po-upload-dialog.tsx:24)
const ALLOWED_EXTENSIONS = ['.xlsx']; // TIGHTENED — was ['.xlsx', '.xls']
const ALLOWED_MIME_TYPES = [
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
]; // TIGHTENED — dropped 'application/vnd.ms-excel'
```

These constants can live at the top of the file (module scope, matching `po-upload-dialog.tsx:24-29`) or inside the component — module scope is the established pattern.

#### File processing function — fuse `po-upload-dialog.tsx:49-58` (validation) + `upload-template-page.tsx:132-186` (shape) — tighten per D-09/D-10/D-11/D-14

```tsx
// SHAPE from upload-template-page.tsx:132-186 (processFile function)
// VALIDATION from po-upload-dialog.tsx:49-58 but returns toast-friendly messages
// MULTI-FILE REJECT is new per D-11 (no analog — Phase 36 invention)
// ACCEPTED-PATH IS console.log ONLY per D-14 (diverges from both analogs which
//   call server actions on accept)

function handleFiles(files: FileList | null) {
  if (!files || files.length === 0) return;

  // D-11: multi-file rejection FIRST (before any per-file validation)
  if (files.length > 1) {
    toast.error('Please upload one PO file at a time');
    if (fileInputRef.current) fileInputRef.current.value = ''; // D-15
    return;
  }

  const file = files[0];
  if (!file) return;

  // D-08: extension OR MIME check (tolerates browsers that mislabel MIME)
  // Pattern copied from po-upload-dialog.tsx:50-52, tightened to .xlsx
  const ext = '.' + (file.name.split('.').pop()?.toLowerCase() ?? '');
  const extensionOk = ALLOWED_EXTENSIONS.includes(ext);
  const mimeOk = ALLOWED_MIME_TYPES.includes(file.type);

  if (!extensionOk && !mimeOk) {
    // D-09: guided toast with Download Template action
    toast.error('Please upload a .xlsx file using the PO Upload Template', {
      action: {
        label: 'Download Template',
        onClick: () => {
          window.location.href = `/home/${accountSlug}/purchase-orders/download-template`;
        },
      },
    });
    if (fileInputRef.current) fileInputRef.current.value = ''; // D-15
    return;
  }

  // D-10: size check (copy from po-upload-dialog.tsx:54-56)
  if (file.size > MAX_FILE_SIZE) {
    toast.error('File exceeds 10MB limit. Please reduce file size.');
    if (fileInputRef.current) fileInputRef.current.value = ''; // D-15
    return;
  }

  // D-14: accepted path — console.log ONLY, NOTHING ELSE (no toast ack, no state change)
  console.log('PO upload file accepted:', file.name);
  if (fileInputRef.current) fileInputRef.current.value = ''; // D-15 — reset even on accept
}
```

#### Drag-over handlers — mirror `po-upload-dialog.tsx:76-89` exactly

```tsx
// po-upload-dialog.tsx:76-89 — copy VERBATIM (UI-SPEC §Interaction Contract locks this)
function handleDragOver(e: React.DragEvent) {
  e.preventDefault();
  setIsDragOver(true);
}

function handleDragLeave() {
  setIsDragOver(false);
}

function handleDrop(e: React.DragEvent) {
  e.preventDefault();
  setIsDragOver(false);
  handleFiles(e.dataTransfer.files);  // pass FileList, not files[0] — so handleFiles can run D-11 multi-file check
}

function handleInputChange(e: React.ChangeEvent<HTMLInputElement>) {
  handleFiles(e.target.files);
}
```

**Divergence from `po-upload-dialog.tsx:85-89`:** that file passes `e.dataTransfer.files[0] ?? null` to `handleFileChange`. Phase 36 passes the full `FileList` so `handleFiles` can run the D-11 multi-file rejection check.

#### Branch returns — mirror `upload-template-page.tsx:285, 411-ish, end` (3-branch shape, Phase 36 only ships empty)

```tsx
// upload-template-page.tsx:285 — empty branch early return
if (flowState === 'empty') {
  return <EmptyStateJSX />; // see next section
}

// upload-template-page.tsx ships full preview + confirmed branches;
// Phase 36 ships NULL stubs per UI-SPEC §State Machine Contract + D-12
if (flowState === 'preview') return null;    // Phase 40 fills
if (flowState === 'confirmed') return null;  // Phase 41 fills

return null; // exhaustiveness guard (TypeScript never-check via unreachable branch)
```

#### Empty-state JSX (dropzone markup) — mirror `upload-template-page.tsx:317-352`, simplify per UI-SPEC

```tsx
// upload-template-page.tsx:317-352 — copy dropzone DIV shape, keep className pattern
// UI-SPEC locks: bare <div> (NO <Card>), max-w-2xl mx-auto mt-8, border-muted-foreground/30
//                default, border-primary bg-primary/5 drag-over, Browse button variant="outline"

<div data-test="po-upload-page">
  <div
    className={cn(
      'relative cursor-pointer rounded-lg border-2 border-dashed p-8 text-center transition-colors',
      'max-w-2xl mx-auto mt-8',  // UI-SPEC §Spacing Scale
      isDragOver
        ? 'border-primary bg-primary/5'
        : 'border-muted-foreground/30 hover:border-muted-foreground/50',
    )}
    onDragOver={handleDragOver}
    onDragLeave={handleDragLeave}
    onDrop={handleDrop}
    onClick={() => fileInputRef.current?.click()}
    data-test="po-upload-dropzone"
  >
    {/* Hidden input — mirror upload-template-page.tsx:330-336, tighten accept to .xlsx */}
    <input
      ref={fileInputRef}
      type="file"
      accept=".xlsx"   // TIGHTENED from '.csv,.xlsx'
      className="hidden"
      onChange={handleInputChange}
      data-test="po-upload-file-input"
    />

    {/* Vertical stack — mirror upload-template-page.tsx:337-351 (flex col items-center gap-*) */}
    <div className="flex flex-col items-center gap-4">
      <FileSpreadsheet className="text-muted-foreground h-10 w-10" />

      <div className="space-y-2">
        <p className="text-sm font-medium">Drop Excel file here or browse</p>
        <p className="text-muted-foreground text-xs">
          Accepts .xlsx files using the PO Upload Template
        </p>
      </div>

      {/* Visible Browse button — UI-SPEC §Browse affordance locks variant="outline" */}
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={(e) => {
          // bubble to parent div click handler is fine (idempotent per UI-SPEC),
          // but explicit is cleaner:
          e.stopPropagation();
          fileInputRef.current?.click();
        }}
        data-test="po-upload-browse-btn"
      >
        Browse
      </Button>
    </div>
  </div>
</div>
```

**Icon sizing (`h-10 w-10`)** matches `upload-template-page.tsx:341` exactly. UI-SPEC §Copywriting Contract locks this.

**Copy strings are hardcoded** — no `<Trans>` wrapping (D-17, matches `po-list-client.tsx` / `po-upload-dialog.tsx` / Phase 35 download-template-button convention).

---

## Shared Patterns

### Server-side permission check

**Source:** `apps/web/app/home/[account]/purchase-orders/page.tsx:27-38`
**Apply to:** `upload/page.tsx` (this phase) and all future write-surface routes under `/purchase-orders/`.

```tsx
const user = await requireUserInServerComponent();
const { data: canUploadRaw } = await client.rpc('has_permission', {
  user_id: user.id,
  account_id: account.id,
  permission_name: 'purchase_orders.manage',
});
const canUpload = canUploadRaw ?? false;
```

**Phase 36 variant:** branches on `!canUpload` → `redirect(...)` instead of passing `canUpload` as a prop (D-02). The RPC call itself is identical.

### Native HTML5 drag-and-drop (no `react-dropzone`)

**Source:** `po-upload-dialog.tsx:76-89`, `upload-template-page.tsx:198-215`
**Apply to:** `po-upload-page.tsx` (this phase) and any future PO-domain file-drop surface.

```tsx
onDragOver={(e) => { e.preventDefault(); setIsDragOver(true); }}
onDragLeave={() => setIsDragOver(false)}
onDrop={(e) => { e.preventDefault(); setIsDragOver(false); /* handle files */ }}
```

`grep -rn "react-dropzone"` returns zero hits across the codebase (confirmed in CONTEXT.md §code_context). Phase 36 stays consistent.

### Hidden `<input type="file">` + click-on-dropzone triggers browse

**Source:** `upload-template-page.tsx:330-336`, `po-upload-dialog.tsx:249-258`
**Apply to:** `po-upload-page.tsx` (this phase).

```tsx
<input ref={fileInputRef} type="file" accept=".xlsx" className="hidden" onChange={handleInputChange} data-test="..." />
// ...
onClick={() => fileInputRef.current?.click()}
```

### File input reset after any validation outcome

**Source:** `po-upload-dialog.tsx:94-96` (remove handler), `upload-template-page.tsx:193` (reset on change)
**Apply to:** `po-upload-page.tsx` (this phase) on both accepted AND rejected paths (D-15).

```tsx
if (fileInputRef.current) fileInputRef.current.value = '';
```

### `toast.error` from `@kit/ui/sonner` for destructive feedback

**Source:** `upload-template-page.tsx:110, 135, 158, 163, 178` + `packages/ui/src/shadcn/sonner.tsx` (action button classes verified in UI-SPEC §Wrong-file-type toast shape)
**Apply to:** All three Phase 36 rejection cases (wrong type, oversize, multi-file) per D-09/D-10/D-11.

Wrong-type toast gets the `action` prop:
```tsx
toast.error('Please upload a .xlsx file using the PO Upload Template', {
  action: { label: 'Download Template', onClick: () => { window.location.href = '...'; } },
});
```

### Hardcoded strings (no `<Trans>`) in the PO feature

**Source:** `po-list-client.tsx`, `po-empty-state.tsx`, `po-upload-dialog.tsx`, Phase 35's `download-template-button.tsx` — codebase-wide pattern within `purchase-orders/_components/`
**Apply to:** `po-upload-page.tsx` (this phase) per D-17.

If/when the PO feature gets an i18n pass, lift every label in one change.

### `data-test="..."` attributes on every interactive element

**Source:** codebase-wide convention (`po-upload-dialog.tsx:216, 230, 257, 272, 278`, `upload-template-page.tsx:287, 306, 328`)
**Apply to:** `po-upload-page.tsx` per D-16.

Locked attrs:
- `po-upload-page` (root `<div>`)
- `po-upload-dropzone` (dropzone div)
- `po-upload-file-input` (hidden `<input>`)
- `po-upload-browse-btn` (visible `<Button>`)

---

## Key Divergences from Analogs (Important for Planner)

| Analog behavior | Phase 36 behavior | Decision ref |
|------------------|--------------------|--------------|
| `po-upload-dialog.tsx` accepts `.xls` + `.xlsx` | `.xlsx` only | D-08 |
| `po-upload-dialog.tsx` wraps dropzone in `<Card><CardContent>` | Bare `<div>` — no `Card` | UI-SPEC §Component Inventory |
| `upload-template-page.tsx` accepts `.csv,.xlsx` | `.xlsx` only | D-08 |
| `upload-template-page.tsx` calls `parseUploadTemplate` server action on file drop | `console.log('PO upload file accepted:', file.name)` only | D-14 |
| `upload-template-page.tsx` fills all 3 branches with real UI | Empty branch only; `preview` and `confirmed` return `null` | D-12, UI-SPEC §State Machine Contract |
| `upload-template-page.tsx` passes `accountId + accountSlug` as props | Passes `accountSlug` only (no server action, no storage path) | UI-SPEC §Route + Auth Shell Contract |
| `purchase-orders/page.tsx` passes `canUpload` as a prop to the client | Redirects silently on `!canUpload` — never reaches render | D-02 |
| `po-upload-dialog.tsx` auto-accepts first file silently from multi-drop | Rejects multi-drop with `toast.error('Please upload one PO file at a time')` | D-11 |
| `po-upload-dialog.tsx` shows inline `<Alert>` on error | Uses `toast.error` only — no inline alert UI | D-09, D-10, D-11 |
| `po-upload-dialog.tsx` has `useTransition` + uploading/extracting phases | No `useTransition`, no async, no phases — Phase 36 is parser-uncoupled | CONTEXT.md §specifics |

---

## No Analog Found

*(None — all Phase 36 needs have direct analogs in the codebase.)*

The multi-file rejection behavior (D-11) is a net-new invention (no analog), but it's a trivial `files.length > 1` check calling an existing `toast.error` pattern — it does not require a new pattern, just new logic inside the already-established `handleFiles` shape.

---

## Metadata

**Analog search scope:**
- `apps/web/app/home/[account]/shipments/upload/` (route shell analog)
- `apps/web/app/home/[account]/shipments/_components/` (3-state client container analog)
- `apps/web/app/home/[account]/purchase-orders/` (sibling feature — permission check, file validation, dialog dropzone)
- `apps/web/app/home/[account]/_components/` (shared `TeamAccountLayoutPageHeader`)
- `packages/ui/src/shadcn/sonner.tsx` (toast `action` API verification — already confirmed in UI-SPEC)

**Files fully read for pattern extraction:**
1. `apps/web/app/home/[account]/shipments/upload/page.tsx` (52 lines, full)
2. `apps/web/app/home/[account]/purchase-orders/page.tsx` (63 lines, full)
3. `apps/web/app/home/[account]/purchase-orders/_components/po-upload-dialog.tsx` (286 lines, full)
4. `apps/web/app/home/[account]/shipments/_components/upload-template-page.tsx` (lines 1–216, 285–409 — targeted; dropzone + state + handlers; middle preview/confirmed branches deliberately skipped — not needed for Phase 36)

**Context files read:**
- `.planning/phases/36-upload-page-route-empty-dropzone/36-CONTEXT.md` (all 17 decisions + canonical refs + specifics + deferred)
- `.planning/phases/36-upload-page-route-empty-dropzone/36-UI-SPEC.md` (all contracts, approval pending but content frozen)

**Pattern extraction date:** 2026-04-23
