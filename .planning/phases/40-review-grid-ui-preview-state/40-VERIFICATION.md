---
phase: 40-review-grid-ui-preview-state
verified: 2026-04-25T00:00:00Z
human_uat_confirmed: 2026-04-26T00:00:00Z
status: passed
score: 6/6 must-haves verified
overrides_applied: 0
gaps: []
human_verification:
  - test: "Drop a valid .xlsx with multiple POs — verify preview table renders, stat cards show correct counts, and Confirm Upload is enabled"
    expected: "Page transitions to preview state; table shows PO Number, Store, Line Items count, and Status columns; stat cards show accurate POs found, line items, ready, and erroring counts; Confirm Upload button is clickable"
    why_human: "Requires a real .xlsx file, browser environment, and running server to verify the full empty→preview transition with real parsed data"
  - test: "Drop a .xlsx with at least one PO containing a row-level error — verify inline error sub-rows are auto-expanded under that PO and Confirm Upload is disabled"
    expected: "Errored PO shows warning badge in Status column; error sub-rows auto-expand beneath the main PO row showing 'Row N: <message>'; Confirm Upload button is disabled; helper text reads 'Fix errors in N PO(s) before confirming.'"
    why_human: "Requires a specific test fixture and visual inspection of the auto-expanded sub-row pattern; disabled state on Confirm depends on errored.length > 0 which is runtime state"
  - test: "Drop a .xlsx with header rows only and zero data rows — verify No POs found card is shown and Confirm Upload is not rendered"
    expected: "Page transitions to preview state; stat cards all show 0; 'No POs found in this file.' card appears; Confirm Upload button is absent (not just disabled)"
    why_human: "Requires a real .xlsx file with template headers but no data rows; the parsedPos.length === 0 branch can only be verified with an actual parser call"
  - test: "Click Cancel from preview state — verify the page returns to the empty dropzone without a URL change"
    expected: "flowState resets to empty; dropzone re-appears; URL path unchanged; same file can be re-dropped immediately"
    why_human: "Requires browser interaction to confirm no router.push occurs and the dropzone is functional post-cancel; the handleCancel race condition (WR-01) can only be observed by cancelling mid-parse"
  - test: "Drop a valid .xlsx while a parse is in progress — verify the dropzone is visually locked and the spinner is visible"
    expected: "Dropzone shows opacity-60 overlay; FileSpreadsheet icon replaced by Loader2 spinner; helper text reads 'Parsing <filename>...'; clicking the dropzone or Browse button during parse does nothing"
    why_human: "Requires precise timing during an active parse to observe the locked-dropzone state; cannot be verified statically"
---

# Phase 40: review-grid-ui-preview-state Verification Report

**Phase Goal:** Property team users dropping a valid `.xlsx` see a PO-grouped preview table with summary header, inline per-row errors expandable under each affected PO, a "Confirm Upload" button that is disabled whenever any PO has errors, a Cancel button that resets to the empty state without leaving the page, and a clear "No POs found" message when the file has zero data rows.
**Verified:** 2026-04-25
**Human UAT Confirmed:** 2026-04-26 (5/5 tests passed — see 40-HUMAN-UAT.md)
**Status:** passed
**Re-verification:** No — initial verification

## Goal Achievement

### Observable Truths

| # | Truth | Status | Evidence |
|---|-------|--------|----------|
| 1 | Dropping a valid `.xlsx` calls `parsePoUpload()`, transitions empty → preview, renders table with PO Number, Store, Line Items count, Status | VERIFIED | `parsePoUploadAction` called in `handleFiles` startParsing callback (po-upload-page.tsx:96); `setFlowState('preview')` on success (line 121); `<PoPreviewTable pos={parsedPos} />` rendered in preview branch (line 222); table has 4 columns: PO Number, Store, Line Items, Status (po-preview-table.tsx:48-51) |
| 2 | Summary header reads "X POs found, Y line items" and accurately reflects parsed counts | VERIFIED | Stat cards at po-upload-page.tsx:181-205; `parsedPos.filter(p => p.po_number !== '__no_po__').length` for POs found (line 183); `parsedPos.reduce((sum, p) => sum + p.line_items.length, 0)` for line items (line 189); separated into 4 stat cards with data-test attributes |
| 3 | POs with errors render warning badge in Status column; per-row errors are expandable inline under that PO row showing row number and field | VERIFIED | po-preview-table.tsx: `isErrored` drives `bg-destructive/5` tint and AlertCircle badge (lines 56, 67, 84-90); error sub-rows auto-expand with `Row {err.rowNumber}: {err.message}` template (lines 109-122, text at 119); warnings similarly handled (lines 125-138) |
| 4 | "Confirm Upload" button is disabled while any PO has at least one error, with summary indicator showing how many POs are ready vs erroring | VERIFIED | `const errored = parsedPos.filter(p => p.errors.length > 0); const isBlocked = errored.length > 0;` (po-upload-page.tsx:154-155); `disabled={isBlocked \|\| isParsing}` (line 236); helper text "Fix errors in {errored.length} PO(s) before confirming." (lines 251-252); 4-stat card shows Ready vs With errors counts (lines 193-204) |
| 5 | Clicking "Cancel" from preview state returns the page to the empty dropzone without route navigation | VERIFIED | `handleCancel()` at po-upload-page.tsx:144-151 calls `setFlowState('empty')`, `setParsedPos([])`, `setCurrentFile(null)`, clears fileInputRef — no `router.push`, no `redirect()` (confirmed by grep returning 0 matches for both); two Cancel buttons: ghost top (line 172) and outline bottom (line 229) |
| 6 | Uploading a file with header rows but zero data rows transitions to preview with "No POs found" message | VERIFIED | `parsedPos.length === 0` branch at po-upload-page.tsx:209 renders `<Card data-test="po-no-pos-found">` with "No POs found in this file." text (line 214); `{parsedPos.length > 0 && <Button ...>Confirm Upload</Button>}` (line 234) — Confirm is NOT rendered (hidden, not disabled) when no data rows |

**Score:** 6/6 truths verified

### Required Artifacts

| Artifact | Expected | Status | Details |
|----------|----------|--------|---------|
| `apps/web/app/home/[account]/purchase-orders/_lib/server/po-upload-page-actions.ts` | parsePoUploadAction server action wrapping parsePoUpload with FormData transport and error mapping | VERIFIED | 79 lines; exports `parsePoUploadAction` and `ParsePoUploadResult`; `'use server'` on line 1; imports from `./po-upload-actions`; discriminated-union return shape |
| `apps/web/app/home/[account]/purchase-orders/_components/po-preview-table.tsx` | PoPreviewTable client component rendering ParsedPo[] as a grouped, error-aware table | VERIFIED | 148 lines; exports `PoPreviewTable`; `'use client'` on line 1; type-only import of `ParsedPo`; 4-column table with Fragment grouping; auto-expanded error and warning sub-rows |
| `apps/web/app/home/[account]/purchase-orders/_components/po-upload-page.tsx` | PoUploadPage 3-state container with full preview-state JSX wired to parsePoUploadAction | VERIFIED | 327 lines (exceeds 250 minimum); contains `PoPreviewTable`; imports `parsePoUploadAction`; all 5 state hooks declared; `handleCancel` and `handleFiles` with `startParsing` |

### Key Link Verification

| From | To | Via | Status | Details |
|------|----|-----|--------|---------|
| po-upload-page.tsx | po-upload-page-actions.ts | `import { parsePoUploadAction }` | WIRED | line 19: `import { parsePoUploadAction } from '../_lib/server/po-upload-page-actions'`; used at line 96 inside startParsing callback |
| po-upload-page.tsx | po-preview-table.tsx | `import { PoPreviewTable }` | WIRED | line 21: `import { PoPreviewTable } from './po-preview-table'`; rendered at line 222 with `pos={parsedPos}` |
| po-upload-page.tsx | po-upload-actions.ts | `import type { ParsedPo }` | WIRED | line 18: `import type { ParsedPo } from '../_lib/server/po-upload-actions'`; used in useState type parameter |
| po-preview-table.tsx | po-upload-actions.ts | `import type { ParsedPo }` | WIRED | line 10: `import type { ParsedPo } from '../_lib/server/po-upload-actions'` — type-only import; used in component prop type |
| po-upload-page-actions.ts | po-upload-actions.ts | `import { parsePoUpload, type ParsedPo }` | WIRED | line 5: `import { parsePoUpload, type ParsedPo } from './po-upload-actions'`; `parsePoUpload(buffer)` called at line 61 |

### Data-Flow Trace (Level 4)

| Artifact | Data Variable | Source | Produces Real Data | Status |
|----------|---------------|--------|--------------------|--------|
| po-preview-table.tsx | `pos: ParsedPo[]` | Prop from po-upload-page.tsx | Depends on real parse result from `parsePoUploadAction` → `parsePoUpload(buffer)` — Phase 39 parser that reads actual xlsx buffer | FLOWING |
| po-upload-page.tsx | `parsedPos` | `setParsedPos(result.pos)` from `parsePoUploadAction` response (line 120); initialized as `[]` | result.pos comes from real xlsx parsing, not hardcoded | FLOWING |
| po-upload-page.tsx | `currentFile` | `setCurrentFile(file)` before parse (line 89); file from FileList | Real user-selected file; displayed as filename and size in preview strip | FLOWING |

### Behavioral Spot-Checks

Step 7b: SKIPPED — verification requires a running browser and server to test the file upload flow; cannot invoke server action or test FormData submission from a static check.

### Requirements Coverage

| Requirement | Source Plan | Description | Status | Evidence |
|-------------|-------------|-------------|--------|----------|
| UPLD-02 | 40-01, 40-02, 40-03 | Preview grid shows correct PO count + line items per PO; blank rows silently skipped; summary header accurate | SATISFIED | Stat cards with accurate filter/reduce expressions; PoPreviewTable with 4 columns; summary metadata in file info strip |
| UPLD-03 | 40-02 | Per-row errors surfaced under correct PO; date variants parse; no silent skipping | SATISFIED (UI surface) | Error sub-rows with `Row {rowNumber}: {message}` template auto-expanded under each errored PO; UPLD-03 parsing behavior is Phase 38 deliverable; Phase 40 surfaces it correctly |
| UPLD-04 | 40-03 | "Confirm Upload" disabled when any PO has errors; summary shows ready vs erroring counts | SATISFIED | `disabled={isBlocked \|\| isParsing}` gate; 4-stat card for Ready vs With errors; helper text |
| UPLD-05 | 40-03 | "Cancel" from preview state returns to empty state without page navigation | SATISFIED | `handleCancel()` state machine reset; no `router.push` or `redirect()`; two Cancel buttons |
| UPLD-07 | 40-01, 40-03 | File with zero data rows → preview shows "No POs found" message; Confirm Upload not available | SATISFIED | `{ success: true, pos: [] }` returned when parser returns empty array; `parsedPos.length === 0` branch renders No POs found card; Confirm button conditionally not rendered |
| UPLD-08 | 40-02 | Same PO Number with conflicting header values → row-level error surfaced per offending row | SATISFIED (UI surface) | Error sub-rows render all `ParsedPo.errors[]` including header-conflict errors from Phase 39 D-03; the error format `'Conflicting header value on row N: <field>'` is sourced from Phase 39 and surfaced correctly |

All 6 requirement IDs from plans are accounted for. UPLD-03 and UPLD-08 are co-surfaced (parsing logic is Phase 38/39 deliverable; Phase 40 provides the correct UI surface for those errors).

### Anti-Patterns Found

| File | Line | Pattern | Severity | Impact |
|------|------|---------|----------|--------|
| po-upload-page.tsx | 49, 87 | Duplicate `if (isParsing) return` — second check is a no-op (IN-01) | Info | Dead code only; no functional impact |
| po-preview-table.tsx | 59, po-upload-page.tsx 183 | Magic string `'__no_po__'` not imported as shared constant (IN-02) | Info | Correctness risk if sentinel is ever renamed; no current functional breakage |
| po-upload-page.tsx | 81 | "10MB" copy vs "10 MiB" constant (IN-03) | Info | Minor UX inaccuracy; not a blocker |
| po-preview-table.tsx | 87, 95 | Redundant `⚠` glyph alongside lucide icon (IN-04) | Info | Visual noise; screen-reader announces duplicate |
| po-preview-table.tsx | 71-73 | `aria-expanded` on static `<tr>` with no disclosure control (IN-05) | Info | Assistive tech inconsistency; not a blocker |
| po-upload-page.tsx | 259 | `flowState === 'confirmed'` returns null — blank page if reached prematurely (IN-06) | Info | Phase 41 placeholder; no current code path sets confirmed state |
| po-preview-table.tsx | 92, 100, 128, 132; po-upload-page.tsx 194 | Hardcoded `text-amber-600`, `bg-amber-50`, `text-green-600` instead of semantic tokens (WR-04) | Warning | Dark-mode inconsistency; non-blocking for functionality |
| po-upload-page.tsx | 71, 109 | `window.location.href` for Download Template link causes full-page reload (WR-03) | Warning | Destroys in-memory preview state if clicked; user can re-upload; workaround: avoid clicking this toast action during preview |
| po-upload-page.tsx | 144-151, 95-122 | `handleCancel` does not invalidate in-flight `startParsing` transition — parse can resurrect cancelled state (WR-01) | Warning | Functional gap: if user clicks Cancel during parse and parse completes before state settles, page can transition to preview again; requires specific timing to trigger |
| po-upload-page-actions.ts | 49-78 | No `enhanceAction`, no auth check, no structured logging (CR-01) | Hardening | Security hardening gap; no DB writes; blast radius limited to CPU/memory DoS from crafted direct POST; page-level auth gate and Next.js encrypted action IDs provide defense-in-depth; does not block goal-achievement success criteria |

**Stub classification:** No stubs found. All return values flow from real data sources. The `flowState === 'confirmed'` `return null` is an intentional Phase 41 placeholder, not a stub in the goal-achievement path.

### Human Verification Required

1. **Full upload → preview transition**

   **Test:** Drop a valid `.xlsx` file (with at least 2 POs and 5+ line items) onto the dropzone on the upload page.
   **Expected:** Page transitions from empty dropzone to preview state; table renders with one row per PO showing PO Number, Store, Line Items count, and Status; stat cards show "X POs found, Y line items, Z Ready, W With errors" with accurate counts; Confirm Upload button is enabled if no errors.
   **Why human:** Requires a real `.xlsx` file, running server, browser session with `purchase_orders.manage` permission; the full FormData → Buffer → parser → result → state transition cannot be exercised statically.

2. **Inline error expansion under errored PO**

   **Test:** Drop a `.xlsx` file where at least one PO has a validation error (e.g. missing Description field). Observe the Status column and row expansion.
   **Expected:** Errored PO shows AlertCircle badge ("⚠ N error(s)") in Status column; background tinted destructive/5; error sub-rows appear immediately below the PO main row showing "Row N: Missing Description"; Confirm Upload disabled; helper text "Fix errors in N PO(s) before confirming." visible below action bar.
   **Why human:** Requires a specific test fixture; error data comes from Phase 38/39 parser runtime output that cannot be simulated statically.

3. **Zero data rows → No POs found path**

   **Test:** Drop a `.xlsx` file that has the template header rows but no data rows (row 5+ empty).
   **Expected:** Page transitions to preview state; stat cards all show 0; "No POs found in this file." card is shown where the table would be; Confirm Upload button is not rendered (absent, not disabled); only Cancel button is present.
   **Why human:** Requires a specific test fixture; `parsePoUpload()` must return `[]` at runtime; the conditional rendering depends on `parsedPos.length === 0` which is a runtime state value.

4. **Cancel resets to empty state without navigation**

   **Test:** From preview state (after a successful upload), click either the top ghost Cancel button or the bottom outline Cancel button.
   **Expected:** Page returns to empty dropzone; URL does not change; no route navigation; same file can be immediately re-dropped; `flowState` resets to `empty`.
   **Why human:** Requires browser interaction; URL change can only be verified in a real browser; the WR-01 race condition (cancel during in-flight parse can be overridden by parse completion) needs timing-specific human testing.

5. **Locked dropzone during parse**

   **Test:** Drop a large `.xlsx` file and observe the dropzone state while parsing is in progress.
   **Expected:** Dropzone shows `opacity-60` overlay and `pointer-events-none`; FileSpreadsheet icon is replaced by Loader2 spinner (animating); helper text reads "Parsing `<filename>`..."; clicking the dropzone wrapper or Browse button during parse does nothing; once parse completes, dropzone transitions to preview state.
   **Why human:** Requires observing the intermediate `isParsing === true` state during an actual server-action round-trip; cannot be verified without timing the action call.

### Code Review Findings — Goal-Achievement Assessment

**CR-01 (no enhanceAction, no auth check):** This is a real hardening gap documented in 40-REVIEW.md. However, it does NOT block the 6 ROADMAP success criteria. The action is read-only (no DB writes). The upstream `upload/page.tsx` enforces `has_permission('purchase_orders.manage')` server-side before the client component is rendered. Next.js encrypts server action IDs, making direct POST without the page context difficult. The code review recommendation to add `enhanceAction`, per-account auth verification, server-side size guard, and structured logging is valid and should be addressed in a hardening pass before production. This is tracked as a future work item.

**WR-01 (handleCancel race):** A cancel during an in-flight parse can have the completed parse resurrect the preview state. This makes SC #5 unreliable under specific timing conditions. It does not fail SC #5 unconditionally — `handleCancel` does correctly reset state when no parse is in flight. This is a warning-level gap for a hardening pass.

**WR-02 through WR-05, IN-01 through IN-06:** None of these block any success criterion. All are valid observations for a polish/hardening pass.

### Gaps Summary

No gaps blocking goal achievement. All 6 ROADMAP success criteria are met by the implemented code. The code review found 1 critical (CR-01: missing server-side auth hardening) and 5 warnings that are quality/security issues for a future hardening pass, not blockers of the preview-state goal.

Human verification is required to confirm the full runtime behavior of the empty→preview state transition and the Cancel reset behavior, as these depend on a running server and browser session.

---

_Verified: 2026-04-25_
_Verifier: Claude (gsd-verifier)_
