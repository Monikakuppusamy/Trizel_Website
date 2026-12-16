# Phase 35: "Download Template" Button on PO List — Pattern Map

**Mapped:** 2026-04-23
**Files analyzed:** 3 (1 new, 2 edits)
**Analogs found:** 3 / 3 (all exact or role-match in-tree)

## File Classification

| File | Role | Data Flow | Closest Analog | Match Quality |
|------|------|-----------|----------------|---------------|
| `apps/web/app/home/[account]/purchase-orders/_components/download-template-button.tsx` (NEW) | component (client-safe presentational) | request-response (navigation/anchor download) | `apps/web/app/home/[account]/charge-templates/_components/create-charge-template-button.tsx` (structural) + `apps/web/app/claim-business/[token]/page.tsx` lines 119-121 (Button asChild + native `<a>` — exact) | exact |
| `apps/web/app/home/[account]/purchase-orders/_components/po-list-client.tsx` (EDIT) | component (client toolbar) | request-response | itself (lines 110-120 — the existing `<div className="flex-1" />` spacer + conditional Upload PO button) | self-edit (existing structure is the template for the diff) |
| `apps/web/app/home/[account]/purchase-orders/_components/po-empty-state.tsx` (EDIT) | component (client empty-state) | request-response | itself (lines 7-26 — the existing `PoEmptyStateProps` + single `<Button className="mt-4">`) | self-edit |

**Pattern landscape note:** this phase is almost entirely about *local convention matching* — the new `DownloadTemplateButton` component is a near-perfect structural twin of `create-charge-template-button.tsx` (same shape: `'use client'` + tiny props interface + `<Button asChild>` wrapping a link). The main divergence is the navigation primitive: `create-charge-template-button.tsx` wraps a Next.js `<Link>`, but Phase 35 D-03 mandates a native `<a href={...} download>` anchor because Phase 34's route streams binary XLSX bytes and `Link` prefetches / hijacks navigation — both behaviors break file download. The `claim-business/[token]/page.tsx` lines 119-121 analog confirms the `<Button asChild><a href="...">...</a></Button>` idiom is already used in-repo.

**No upstream overlap with Phase 34 patterns:** Phase 34 was server-side only (route handler + generator). Phase 35 is pure client-side presentation. No shared analogs carry over from `34-PATTERNS.md`; the only shared artifact is the URL contract (`/home/${accountSlug}/purchase-orders/download-template`).

---

## Pattern Assignments

### `apps/web/app/home/[account]/purchase-orders/_components/download-template-button.tsx` (NEW — component, request-response)

**Primary structural analog:** `apps/web/app/home/[account]/charge-templates/_components/create-charge-template-button.tsx` (entire file, 25 lines)
**`asChild` + native anchor analog:** `apps/web/app/claim-business/[token]/page.tsx` lines 119-121
**Icon sizing analog:** `apps/web/app/home/[account]/purchase-orders/_components/po-list-client.tsx` line 116 (existing `Upload` icon)
**`data-test` naming analog:** `po-list-client.tsx` line 115 (`data-test="upload-po-btn"`)

#### Full structural template to mirror

**Source:** `apps/web/app/home/[account]/charge-templates/_components/create-charge-template-button.tsx` lines 1-25

```tsx
'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { Plus } from 'lucide-react';
import { Button } from '@kit/ui/button';
import { Trans } from '@kit/ui/trans';

interface CreateChargeTemplateButtonProps {
  accountId: string;
}

export function CreateChargeTemplateButton({ accountId }: CreateChargeTemplateButtonProps) {
  const params = useParams();
  const accountSlug = params.account as string;

  return (
    <Button asChild>
      <Link href={`/home/${accountSlug}/charge-templates/new`}>
        <Plus className="h-4 w-4 mr-2" />
        <Trans i18nKey="Create Template" />
      </Link>
    </Button>
  );
}
```

**Apply to Phase 35 with these required divergences (per CONTEXT.md):**
1. **Drop `useParams()`** — D-02 mandates explicit `accountSlug: string` prop, not router-pulled. Matches the codebase convention of passing slugs as props rather than reading from router context. This also keeps the component trivially testable in isolation.
2. **Replace `Link` with native `<a>`** — D-03 + specifics bullet #3 ("Anchor-based download is non-negotiable"). Next.js `<Link>` prefetches and does client-side navigation, both of which break binary file download. Use the `claim-business/[token]/page.tsx:119-121` shape: `<Button asChild><a href={...}>...</a></Button>`.
3. **Add the `download` attribute to the `<a>`** — tells the browser to save rather than navigate. Value can be empty (browser uses `Content-Disposition: attachment; filename="..."` from Phase 34's route).
4. **Drop `<Trans>`** — D-03 + code_context "Established Patterns": labels in the PO feature are hardcoded. Use literal `"Download Template"` text (matches the sibling "Upload PO" hardcoded label convention).
5. **Swap icon `Plus` → `Download`** from `lucide-react` (D-03). `Download` is a valid lucide-react export (confirmed: imported in `apps/web/app/admin/locations/_components/import-locations-dialog.tsx:19` for the same visual purpose).
6. **Icon className** — use `mr-2 h-4 w-4` (mirrors `po-list-client.tsx:116` `<Upload className="mr-2 h-4 w-4" />` verbatim — canonical_refs "Icon sizing" bullet).
7. **Add `variant="outline"` and `size="sm"`** on `<Button>` — D-03 explicit spec. Outline subordinates it to the primary Upload PO button; sm matches the 32px toolbar height.
8. **Add `data-test="download-template-btn"`** on the `<a>` — D-09. Place on the anchor (not the `<Button>`) because `asChild` forwards the `<Button>` props to the child; placing `data-test` on `<Button>` actually lands on the DOM anchor either way, but putting it on the `<a>` makes the DOM contract self-documenting.

#### Resulting target shape (planner can paste this into the `<action>` field)

```tsx
'use client';

import { Download } from 'lucide-react';

import { Button } from '@kit/ui/button';

interface DownloadTemplateButtonProps {
  accountSlug: string;
}

export function DownloadTemplateButton({ accountSlug }: DownloadTemplateButtonProps) {
  return (
    <Button asChild variant="outline" size="sm">
      <a
        href={`/home/${accountSlug}/purchase-orders/download-template`}
        download
        data-test="download-template-btn"
      >
        <Download className="mr-2 h-4 w-4" />
        Download Template
      </a>
    </Button>
  );
}
```

#### `<Button asChild><a href="..."></a></Button>` — exact in-repo precedent

**Source:** `apps/web/app/claim-business/[token]/page.tsx` lines 119-121

```tsx
<Button asChild className="w-full">
  <a href="/">Go to Homepage</a>
</Button>
```

This confirms the shape is idiomatic in-repo. The `@kit/ui/button.tsx` implementation (lines 50-53) handles `asChild` via `radix-ui` `Slot.Root`, which forwards all `Button` class names and variants onto whatever element is passed as the child — so an `<a>` gets the full button styling without losing anchor semantics (including the `download` attribute and browser-native file-download behavior).

#### Client-component directive — should this file have `'use client'`?

**Source:** CONTEXT.md code_context bullet #4: `import 'server-only'` applies to `_lib/server/`, NOT to `_components/`. The new component does not use hooks, so technically a plain functional export works. But every sibling in `purchase-orders/_components/` starts with `'use client'` (confirmed: `po-list-client.tsx:1`, `po-empty-state.tsx:1`, `po-upload-dialog.tsx:1`), and the files that import this component (`po-list-client.tsx`, `po-empty-state.tsx`) are already client components.

**Decision for planner:** add `'use client'` at the top to match the sibling convention. There is zero cost (the import graph is already client-side via its consumers) and full consistency with the directory's established pattern.

---

### `apps/web/app/home/[account]/purchase-orders/_components/po-list-client.tsx` (EDIT — component, request-response)

**Self-edit analog:** the file itself, lines 110-120 (the existing toolbar-end structure).

#### Existing structure to replace (verbatim current code)

**Source:** `apps/web/app/home/[account]/purchase-orders/_components/po-list-client.tsx` lines 107-120

```tsx
        {/* Filter panel toggle + clear */}
        <PoFilterPanel filters={filtersFromUrl} onFiltersChange={handleFiltersChange} />

        {/* Spacer */}
        <div className="flex-1" />

        {/* Upload button */}
        {canUpload && (
          <Button onClick={() => setUploadOpen(true)} data-test="upload-po-btn">
            <Upload className="mr-2 h-4 w-4" />
            Upload PO
          </Button>
        )}
      </div>
```

#### Target structure per D-05 + D-07

Replace the `{canUpload && (...)}` block (lines 113-119) with a flex-row wrapper containing `DownloadTemplateButton` UNCONDITIONALLY followed by the existing `{canUpload && <Button>...Upload PO</Button>}` block:

```tsx
        {/* Filter panel toggle + clear */}
        <PoFilterPanel filters={filtersFromUrl} onFiltersChange={handleFiltersChange} />

        {/* Spacer */}
        <div className="flex-1" />

        {/* Download + Upload action group */}
        <div className="flex items-center gap-2">
          <DownloadTemplateButton accountSlug={accountSlug} />
          {canUpload && (
            <Button onClick={() => setUploadOpen(true)} data-test="upload-po-btn">
              <Upload className="mr-2 h-4 w-4" />
              Upload PO
            </Button>
          )}
        </div>
      </div>
```

**Crucial constraint (D-05):** `<DownloadTemplateButton />` must be OUTSIDE the `{canUpload && ...}` wrapper. Nesting it inside would silently gate the download button for read-only team members, which is the exact regression D-04 is designed to prevent.

**Preserve verbatim:**
- The outer `<div className="flex-1" />` spacer on line 111 — pushes the pair to the right edge of the toolbar.
- `data-test="upload-po-btn"` on the existing Upload PO button — do NOT rename.
- `<Upload className="mr-2 h-4 w-4" />` icon sizing on the Upload PO button.
- `onClick={() => setUploadOpen(true)}` handler on the Upload PO button.
- The `canUpload` prop on `PoListClient` (line 21) — unchanged.
- `accountSlug` is already in scope as a prop (line 19, 24) — no new prop threading needed.

#### Import to add

Add `import { DownloadTemplateButton } from './download-template-button';` to the existing import block (likely alongside the existing `./po-empty-state` / `./po-filter-panel` / `./po-table` / `./po-upload-dialog` imports at lines 12-15).

---

### `apps/web/app/home/[account]/purchase-orders/_components/po-empty-state.tsx` (EDIT — component, request-response)

**Self-edit analog:** the file itself, lines 7-26 (the entire current component).

#### Existing full source to modify

**Source:** `apps/web/app/home/[account]/purchase-orders/_components/po-empty-state.tsx` lines 1-27 (entire file)

```tsx
'use client';

import { FileSpreadsheet, Upload } from 'lucide-react';

import { Button } from '@kit/ui/button';

interface PoEmptyStateProps {
  onUpload?: () => void;
}

export function PoEmptyState({ onUpload }: PoEmptyStateProps) {
  return (
    <div className="flex flex-col items-center justify-center py-12 text-center" data-test="po-empty-state">
      <FileSpreadsheet className="text-muted-foreground mb-4 h-12 w-12" />
      <h3 className="mb-1 text-lg font-semibold">No purchase orders yet</h3>
      <p className="text-muted-foreground text-sm">
        Upload an Excel PO file to get started. Each file creates one Draft PO record.
      </p>
      {onUpload && (
        <Button className="mt-4" onClick={onUpload} data-test="empty-state-upload-btn">
          <Upload className="mr-2 h-4 w-4" />
          Upload PO
        </Button>
      )}
    </div>
  );
}
```

#### Target structure per D-06 + D-08 + Claude-discretion bullet #5 (`accountSlug` required)

Three edits, in order:

**Edit 1 — Props interface (line 7-9):** Add required `accountSlug: string`:

```tsx
interface PoEmptyStateProps {
  accountSlug: string;
  onUpload?: () => void;
}
```

**Edit 2 — Function signature (line 11):** Destructure the new prop:

```tsx
export function PoEmptyState({ accountSlug, onUpload }: PoEmptyStateProps) {
```

**Edit 3 — Button block (lines 19-24):** Replace the single `{onUpload && <Button>...}` with a centered 2-button row:

```tsx
      <div className="mt-4 flex items-center justify-center gap-2">
        <DownloadTemplateButton accountSlug={accountSlug} />
        {onUpload && (
          <Button onClick={onUpload} data-test="empty-state-upload-btn">
            <Upload className="mr-2 h-4 w-4" />
            Upload PO
          </Button>
        )}
      </div>
```

**Crucial constraint (D-06 + D-08):** `<DownloadTemplateButton />` is ALWAYS rendered; the Upload PO button remains conditional on `onUpload` presence. `mt-4` moves from the old Button to the new wrapping `<div>` so spacing from the paragraph above is preserved.

**Preserve verbatim:**
- `data-test="po-empty-state"` on the outer div (line 13).
- `data-test="empty-state-upload-btn"` on the Upload PO button.
- `<Upload className="mr-2 h-4 w-4" />` icon sizing.
- `<FileSpreadsheet className="text-muted-foreground mb-4 h-12 w-12" />` and the heading/description text.
- The `onUpload?: () => void` optional callback semantics — presence signals `canUpload`.

#### Import to add

Add `import { DownloadTemplateButton } from './download-template-button';` below the existing imports (after `@kit/ui/button` on line 5).

#### Call-site update in `po-list-client.tsx`

Separately, line 131 of `po-list-client.tsx` currently reads:

```tsx
<PoEmptyState onUpload={canUpload ? () => setUploadOpen(true) : undefined} />
```

Update to pass the new required prop:

```tsx
<PoEmptyState
  accountSlug={accountSlug}
  onUpload={canUpload ? () => setUploadOpen(true) : undefined}
/>
```

**No `page.tsx` change needed** — `accountSlug` is already a `PoListClient` prop (confirmed: `page.tsx:50`), so this threading is entirely intra-client-component.

---

## Shared Patterns

### `'use client'` directive at top of every `_components/*.tsx`
**Source:** all three sibling files — `po-list-client.tsx:1`, `po-empty-state.tsx:1`, `po-upload-dialog.tsx:1`.
**Apply to:** the new `download-template-button.tsx` (even though it uses no hooks — matches directory convention for zero cost).

### `data-test` on every interactive element
**Source:** `po-list-client.tsx:103` (`po-search-input`), `po-list-client.tsx:115` (`upload-po-btn`), `po-empty-state.tsx:13` (`po-empty-state`), `po-empty-state.tsx:20` (`empty-state-upload-btn`).
**Apply to:** new `<a>` inside `DownloadTemplateButton` → `data-test="download-template-btn"` (D-09). Consistent kebab-case, suffix `-btn` for button-like elements.
**Why:** Playwright E2E tests target these attributes. Naming collision avoidance: `download-template-btn` is unique across the codebase (grep-confirmed — no existing match).

### Hardcoded button labels in the PO feature (NO `<Trans>`)
**Source:** `po-list-client.tsx:117` ("Upload PO"), `po-list-client.tsx:143` ("Clear filters"), `po-empty-state.tsx:15` ("No purchase orders yet"), `po-empty-state.tsx:22` ("Upload PO").
**Apply to:** "Download Template" label — hardcoded string, no i18n namespace key. Consistent with neighbors per code_context "Established Patterns" bullet #1 and D-03.
**Do not introduce `<Trans>`** — Deferred bullet #1 in CONTEXT.md explicitly defers i18n for this phase to preserve parity.

### Icon sizing convention: `mr-2 h-4 w-4`
**Source:** `po-list-client.tsx:116` (`<Upload className="mr-2 h-4 w-4" />`), `po-empty-state.tsx:21` (`<Upload className="mr-2 h-4 w-4" />`).
**Apply to:** the `<Download />` icon in `DownloadTemplateButton` — verbatim `className="mr-2 h-4 w-4"`.

### `<Button asChild>` wrapping a native anchor for navigation/download
**Source:** `apps/web/app/claim-business/[token]/page.tsx:119-121` — `<Button asChild className="w-full"><a href="/">Go to Homepage</a></Button>`.
**Also:** `packages/ui/src/shadcn/button.tsx:50-53` — `const Comp = asChild ? Slot.Root : 'button';` confirms the shape is first-class on `@kit/ui/button`.
**Apply to:** `DownloadTemplateButton` renders `<Button asChild>` wrapping `<a href={...} download>`. Use native `<a>` (not Next.js `<Link>`) because Phase 34 serves binary XLSX bytes and `<Link>` prefetching / client-side navigation breaks file download (specifics bullet #3: "Anchor-based download is non-negotiable").

### Explicit `accountSlug` prop threading (no `useParams()` in leaf components)
**Source:** `po-list-client.tsx:19, 24` — `accountSlug` is a declared prop, passed from `page.tsx:50`.
**Counter-example to avoid:** `create-charge-template-button.tsx:14-15` uses `useParams()` + cast, which D-02 explicitly rules out for `DownloadTemplateButton`.
**Apply to:** both the new component and the empty-state edit — slugs flow top-down through explicit props.

---

## No Analog Found

None. All three files have direct in-tree analogs at exact or role-match quality. Phase 35 is purely about local convention matching and self-edits; no external library docs or new dependencies are in scope.

---

## Metadata

**Analog search scope:**
- `apps/web/app/home/[account]/purchase-orders/_components/*.tsx` (3 siblings — self-edit targets + co-location reference)
- `apps/web/app/home/[account]/**/_components/*.tsx` (sibling feature folders — found `create-charge-template-button.tsx` as closest new-component structural analog)
- Grep: `asChild` across `apps/web` (20 hits — `claim-business/[token]/page.tsx:119-121` is the cleanest `<Button asChild><a href="">` precedent)
- Grep: `Download,` lucide-react import across `apps/web` (confirmed valid export, already used at `admin/locations/_components/import-locations-dialog.tsx:19`)
- Grep: `data-test=` on sibling toolbar buttons (`upload-po-btn`, `empty-state-upload-btn`, `po-search-input`, `po-empty-state`) — naming convention locked as kebab-case with `-btn` suffix
- Read: `packages/ui/src/shadcn/button.tsx` (confirmed `asChild` support via `radix-ui` `Slot.Root`, confirmed `variant: 'outline'` and `size: 'sm'` exist per D-03)
- Read: upstream `34-PATTERNS.md` (no overlap — Phase 34 was server-side only, Phase 35 is pure client presentation)

**Files scanned:** ~15 (focused scope — client components in feature folders)
**Pattern extraction date:** 2026-04-23

---

## PATTERN MAPPING COMPLETE

**Phase:** 35 - "Download Template" Button on PO List
**Files classified:** 3 (1 new, 2 edits)
**Analogs found:** 3 / 3

### Coverage
- Files with exact analog: 1 (`download-template-button.tsx` — composite of `create-charge-template-button.tsx` structure + `claim-business/[token]/page.tsx` asChild-anchor shape)
- Files with role-match analog: 2 (self-edits on `po-list-client.tsx` and `po-empty-state.tsx`)
- Files with no analog: 0

### Key Patterns Identified
1. **Component shape for feature-scoped buttons:** `'use client'` + named functional export + tiny props interface + `<Button asChild>` wrapping link/anchor. Twin of `create-charge-template-button.tsx` with two deliberate divergences: explicit `accountSlug` prop (not `useParams()`), and native `<a download>` instead of Next.js `<Link>` (binary download requires it).
2. **`asChild` + native anchor for file downloads:** idiomatic in-repo via `packages/ui/src/shadcn/button.tsx` `Slot.Root`; precedent at `claim-business/[token]/page.tsx:119-121`. Never use `Link` when the target streams a binary body.
3. **`data-test` kebab-case with `-btn` suffix** for every interactive element — Playwright-targeted, collision-free (`download-template-btn` is new/unique).
4. **Hardcoded labels in PO feature — no `<Trans>`** — preserves parity with "Upload PO" / "Clear filters" neighbors; i18n deferred per CONTEXT.md.
5. **Icon sizing lock:** `mr-2 h-4 w-4` on lucide icons in toolbar buttons; matches Upload / Download visual pairing.
6. **Ungated Download Template, gated Upload PO** in both states — `<DownloadTemplateButton />` rendered outside the `{canUpload && ...}` wrapper in `po-list-client.tsx` and outside the `{onUpload && ...}` guard in `po-empty-state.tsx`. This is the critical layout invariant from D-05/D-06.

### File Created
`.planning/phases/35-download-template-button-on-po-list/35-PATTERNS.md`

### Ready for Planning
Pattern mapping complete. Planner can now reference analog patterns in PLAN.md tasks.
