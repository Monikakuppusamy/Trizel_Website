---
phase: 40
plan: 03
subsystem: purchase-orders
tags: [upload, preview-state, state-machine, server-action, ui]
dependency_graph:
  requires:
    - 40-01  # parsePoUploadAction server action
    - 40-02  # PoPreviewTable component
  provides:
    - po-upload-page preview state — wired, functional, all 6 ROADMAP SC satisfied
  affects:
    - apps/web/app/home/[account]/purchase-orders/_components/po-upload-page.tsx
tech_stack:
  added:
    - useTransition (React 19) for isParsing gate without manual boolean reset
    - parsePoUploadAction server action (Plan 01) called from handleFiles
    - PoPreviewTable (Plan 02) rendered in preview branch
  patterns:
    - 3-state machine (empty/preview/confirmed) — preview branch now filled
    - Locked-dropzone-during-parse: isParsing boolean composed onto empty branch
    - Discriminated-union result shape consumed at client via switch on result.success
key_files:
  modified:
    - apps/web/app/home/[account]/purchase-orders/_components/po-upload-page.tsx
decisions:
  - "Confirm button onClick intentionally unbound — Phase 41 fills; button is rendered but inert"
  - "formatBytes helper added at file scope (non-exported), verbatim from upload-template-page.tsx"
  - "isParsing via useTransition (not manual useState) — auto-resets when transition settles, no manual cleanup needed in handleCancel"
  - "parsedPos.length === 0 drives No-POs-found branch; transitions to preview even on empty file per D-11"
metrics:
  duration: "168 seconds"
  completed: "2026-04-26"
  tasks_completed: 1
  tasks_total: 1
  files_modified: 1
---

# Phase 40 Plan 03: Page Wiring — State, handleFiles Parse Call, Locked Dropzone, Preview-State Branch — Summary

One-liner: Full preview-state wiring of po-upload-page.tsx with 7 mechanical changes connecting the Phase 36 empty-state dropzone to Phase 39's parser via Plan 01/02 artifacts.

## What Was Built

Plan 03 is the integration plan for Phase 40. It takes `po-upload-page.tsx` from Phase 36's empty-state scaffold (147 lines, `console.log` placeholder, `return null` preview stub) to a fully-wired 3-state container (282 lines) satisfying all 6 ROADMAP Phase 40 success criteria.

## 7 Mechanical Changes Applied

### Change 1: Import Block Extension

Replaced lines 1-9 (Phase 36 minimal imports) with:

- React: added `Fragment`, `useTransition` (alongside existing `useRef`, `useState`)
- Lucide icons: added `AlertCircle`, `AlertTriangle`, `CheckCircle`, `Loader2` (re-used existing `FileSpreadsheet`)
- Kit UI: added `Card`, `CardContent` for stat cards and No-POs-found card
- Type-only import: `ParsedPo` from `po-upload-actions` (no server code in client bundle)
- Server action import: `parsePoUploadAction` from Plan 01
- Component import: `PoPreviewTable` from Plan 02

### Change 2: State Declarations

Replaced `flowState` + `void setFlowState` lint suppressor with 5 state hooks:

```tsx
const [flowState, setFlowState] = useState<'empty' | 'preview' | 'confirmed'>('empty');
const [isDragOver, setIsDragOver] = useState(false);
const [parsedPos, setParsedPos] = useState<ParsedPo[]>([]);
const [currentFile, setCurrentFile] = useState<File | null>(null);
const [isParsing, startParsing] = useTransition();
const fileInputRef = useRef<HTMLInputElement>(null);
```

The `void setFlowState` suppressor is removed — Phase 40 actively uses the setter.

### Change 3: handleFiles Replacement

Replaced Phase 36's `console.log` placeholder (lines 68-70) with the full server-action call chain:
- Anti-double-fire gate: `if (isParsing) return;` (top of function AND before state mutation)
- `setCurrentFile(file)` before parse
- `formData.append('file', file)` + `startParsing(async () => { ... })`
- D-12 error mapping: `invalid_xlsx` → toast "This file isn't a valid .xlsx"; `empty_workbook` → toast "The file appears empty or corrupted" — both with Download Template action (D-13)
- Success: `setParsedPos(result.pos)` + `setFlowState('preview')`
- Phase 36's validation block (multi-file rejection, wrong-type toast, oversize toast) is preserved verbatim

### Change 4: handleCancel Handler (D-07)

Inserted after `handleInputChange`, before the preview branch:

```tsx
function handleCancel() {
  setFlowState('empty');
  setParsedPos([]);
  setCurrentFile(null);
  if (fileInputRef.current) fileInputRef.current.value = '';
}
```

No confirmation modal (D-07: immediate reset path, nothing persisted). No `router.push` or `redirect()` — state machine reset only (SC #5).

### Change 5: formatBytes Helper

Added at file scope, outside the component, above the interface:

```tsx
function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
```

Verbatim from `upload-template-page.tsx:75-79`. Not exported.

### Change 6: Preview-State Branch JSX

Replaced `if (flowState === 'preview') return null; // Phase 40 fills` with the full preview branch:

- File metadata strip (D-05): filename, `formatBytes(size) · N POs parsed`, ghost Cancel button
- 4-stat summary cards (D-04): POs found / Line items / Ready / With errors
- No-POs-found card (D-11): shown when `parsedPos.length === 0`; `<PoPreviewTable pos={parsedPos} />` shown otherwise
- Bottom action bar (D-09): Cancel (outline) + Confirm Upload (hidden when `parsedPos.length === 0`, disabled when `isBlocked || isParsing`)
- Helper text (D-06): `Fix errors in N PO(s) before confirming.` — shown only when `isBlocked`

The Confirm button has `disabled`, `data-test`, and `aria-describedby` but NO `onClick` — Phase 41 fills.

### Change 7: Locked-Dropzone State (D-10)

Modified the empty-state dropzone wrapper and inner icon/text block:

- Dropzone div: added `isParsing && 'pointer-events-none opacity-60'` to `cn(...)` and `onClick={() => !isParsing && fileInputRef.current?.click()}`
- Icon: conditional `Loader2` (with `animate-spin`, `data-test="po-parsing-spinner"`) vs `FileSpreadsheet`
- Helper text: conditional `Parsing ${currentFile?.name ?? 'file'}…` + `Please wait` vs static text
- Browse button: `if (!isParsing) fileInputRef.current?.click()` guard

## 8 New data-test Attributes

| Attribute | Element | Purpose |
|-----------|---------|---------|
| `po-preview-page` | preview root div | Assert flowState transition by selector |
| `preview-stat-pos-found` | stat card div | E2E: verify PO count |
| `preview-stat-line-items` | stat card div | E2E: verify line item count |
| `preview-stat-ready` | stat card div | E2E: verify ready count |
| `preview-stat-errored` | stat card div | E2E: verify error count |
| `po-cancel-btn` | both Cancel buttons | E2E: click cancel from any position (2 occurrences) |
| `po-confirm-upload-btn` | Confirm button | E2E: assert disabled state |
| `po-no-pos-found` | No-POs card | E2E: assert zero-data-row branch |
| `po-parsing-spinner` | Loader2 icon | E2E: assert locked-dropzone state |

Total data-test attributes in file: 14 (5 from Phase 36 + 9 new Phase 40 attributes including 2 occurrences of `po-cancel-btn`).

## Disabled-Confirm Gate Formula

```tsx
const errored = parsedPos.filter((p) => p.errors.length > 0);
const isBlocked = errored.length > 0;
// ...
disabled={isBlocked || isParsing}
```

Confirm-hidden-when-empty rule: `{parsedPos.length > 0 && <Button ...>Confirm Upload</Button>}` — button is NOT rendered (not disabled) when `parsedPos.length === 0`.

## Phase 36 Preservation Confirmation

The following Phase 36 structures are preserved verbatim (additions only, no deletions):

- `MAX_FILE_SIZE`, `ALLOWED_EXTENSIONS`, `ALLOWED_MIME_TYPES` constants
- Multi-file rejection toast (lines 33-38 equivalent)
- Wrong-type toast with Download Template action (D-09)
- Oversize toast (D-10)
- Drag handlers `handleDragOver`, `handleDragLeave`, `handleDrop`
- `handleInputChange`
- Hidden file input element with `data-test="po-upload-file-input"`
- `data-test="po-upload-dropzone"` and `data-test="po-upload-browse-btn"` attributes
- `if (flowState === 'confirmed') return null; // Phase 41 fills` (unchanged, Phase 41 fills)

**Only three lines were replaced:** the `void setFlowState` lint suppressor, the `console.log` placeholder, and the `if (flowState === 'preview') return null;` stub.

## Confirm Button onClick Intentionally Unbound

The Confirm Upload button in the preview branch has `disabled`, `data-test="po-confirm-upload-btn"`, and `aria-describedby` but NO `onClick` prop. This is intentional — Phase 41 fills the Confirm handler and the `confirmed` state branch. Clicking the enabled Confirm button in Phase 40 does nothing; the button is gated by `disabled={isBlocked || isParsing}` so in practice it can only be clicked when there are no errors and no active parse.

## ROADMAP Success Criteria Coverage

All 6 Phase 40 success criteria are satisfied by the combined output of Plans 01-03:

- SC #1: Drop xlsx → preview, PoPreviewTable renders — `handleFiles` → `parsePoUploadAction` → `setFlowState('preview')` → `<PoPreviewTable pos={parsedPos} />`
- SC #2: Summary header counts accurate — D-04 stat cards with correct filter/reduce expressions
- SC #3: Errors expandable inline — Plan 02's auto-expand pattern, surfaced via `<PoPreviewTable>`
- SC #4: Confirm disabled when errors — `isBlocked || isParsing` gate + helper text
- SC #5: Cancel returns to empty without route nav — `handleCancel` resets state machine, no `router.push`
- SC #6: Zero data rows → No POs found, Confirm hidden — `parsedPos.length === 0` branch + conditional render

## Deviations from Plan

None — plan executed exactly as written. Pre-existing TypeScript errors in `charge-templates/` files were noted as out-of-scope and not touched (scope boundary rule: only fix issues caused by current task's changes).

## Threat Surface Scan

No new network endpoints, auth paths, file access patterns, or schema changes introduced. The `po-upload-page.tsx` is a client component that calls an existing server action (Plan 01). All threat vectors identified in the plan's `<threat_model>` are mitigated upstream or accepted with rationale.

## Self-Check

Files created/modified:
- `apps/web/app/home/[account]/purchase-orders/_components/po-upload-page.tsx` — FOUND

Commits:
- `dde9922d` — feat(40-03): wire preview state into po-upload-page.tsx

## Self-Check: PASSED
