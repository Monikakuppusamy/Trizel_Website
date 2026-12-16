# Phase 40: Review Grid UI (Preview State) - Context

**Gathered:** 2026-04-25
**Status:** Ready for planning

<domain>
## Phase Boundary

Wire the existing empty-state dropzone in `po-upload-page.tsx` (Phase 36 deliverable) into a server action that calls `parsePoUpload(buffer)`, transition `flowState` from `empty → preview`, and render a PO-grouped review table with:

- A 4-card stat summary ("X POs found / Y line items / Z ready / N with errors") above a file-name + ghost-Cancel header row.
- One row per `ParsedPo`, with errored POs auto-expanded inline (errors first, then warnings as sub-rows), and ready POs collapsed to a single status row.
- A bottom-right action bar `[Cancel] [Confirm Upload]`, where Confirm is disabled when ANY `ParsedPo` (including the `__no_po__` orphan bucket) has `errors.length > 0`. Cancel resets to `empty` immediately, no confirmation modal.
- A "No POs found" full-width empty Card replacing the table when the file has zero data rows (Confirm hidden entirely).
- A locked dropzone + inline spinner during the active parse (no premature `flowState` transition).
- Catch-and-surface for `parsePoUpload` throws ("Invalid XLSX file" / "Workbook has no sheets") via destructive toast with a "Download Template" action — dropzone re-enables, NO transition to preview.

Files touched this phase:

- `apps/web/app/home/[account]/purchase-orders/_components/po-upload-page.tsx` — extend the existing 3-state container (Phase 36 D-12 scaffold). Add `parsedPos: ParsedPo[]` state, `currentFile: File | null` state, `isParsing: boolean` state, `handleCancel`, server-action call from `handleFiles`, and replace the current `if (flowState === 'preview') return null` stub with the real preview JSX.
- `apps/web/app/home/[account]/purchase-orders/_lib/server/po-upload-page-actions.ts` (new) — `'use server'` wrapper exporting `parsePoUploadAction(formData: FormData): Promise<{ success: true; pos: ParsedPo[] } | { success: false; error: 'invalid_xlsx' | 'empty_workbook' }>`. Extracts the `File` from FormData, converts to `Buffer` via `Buffer.from(await file.arrayBuffer())`, calls `parsePoUpload(buffer)`, catches Phase 39 D-17/D-19 throws and maps them to discriminated-union error codes the client maps to toast copy.

Files NOT touched this phase:

- `po-upload-actions.ts` — Phase 39's exports stay frozen. The only consumer is the new `po-upload-page-actions.ts` wrapper.
- `upload/page.tsx` — the auth + permission gate already shipped in Phase 36; no changes.
- `po-list-client.tsx` / `po-empty-state.tsx` — entry-point wiring is still deferred per Phase 36 D-03 (re-evaluate in Phase 41 review).

Out of scope for Phase 40:

- The Save action `confirmPoUpload(pos: ParsedPo[])` and the `confirmed` state branch — Phase 41.
- Any change to the parser layer (`extractPoRows`, `validateRow`, `groupByPoNumber`, `parsePoUpload`) — frozen by Phase 39.
- A `parsing` flowState branch — D-10 keeps the parser running synchronously inside `handleFiles` while the dropzone shows the locked-spinner state, so no new state literal.
- Per-row "Edit before save" inline editing in the preview grid — explicitly deferred in `REQUIREMENTS.md` §Future Requirements.
- A confirmation modal for Cancel when parsedPos is non-empty — D-07 takes the immediate-reset path.
- An entry-point button on the PO list page that links to `/upload` — Phase 36 D-03 deferral still in force.

</domain>

<decisions>
## Implementation Decisions

### Error display pattern

- **D-01:** Errored POs render with their per-row errors **auto-expanded** as inline sub-rows directly below the PO row; ready POs (`errors.length === 0`) render as a single compact row. Rationale: ROADMAP SC #3 requires "errors expandable inline under that PO row" — the click-to-expand interpretation puts a friction step between the user and what they came to fix, while the always-visible interpretation visually weights ready POs equally to errored ones in a file where most POs are typically ready. Auto-expand on errors only matches the actionable surface to the visual surface. Implementation: `pos.errors.length > 0` branches into a `<>` fragment that renders the PO row + N sub-rows; `errors.length === 0` renders the single PO row.

- **D-02:** Within an auto-expanded errored PO, sub-rows render **errors first, then warnings**, NOT mixed by `rowNumber`. Each sub-row colored per Phase 38 D-11 channel: errors use `text-destructive` / `bg-destructive/5`; warnings use `text-amber-600` / `bg-amber-50` (or the Tailwind v4 equivalent). Rationale: severity-first framing tells the user what they MUST fix before what they MAY want to fix — matches Phase 39 D-12 ("conflicts emit errors not warnings, block at the gate"). Within each severity channel, sub-rows still preserve `rowNumber` order from the underlying `ParsedPo.errors[]` / `warnings[]` arrays (which Phase 39 D-08 already orders correctly).

- **D-03:** A PO with **zero errors but ≥1 warnings** renders the Status badge as `⚠ N warnings (Ready)` (amber tone), still counts toward the "Ready" stat in the summary header (per Phase 39 D-10: warnings never block), AND auto-expands its warning sub-rows. Rationale: warnings are signal the validator already paid to compute; surfacing them at-a-glance lets the user fix them before re-upload without forcing a hover/click discovery. The `(Ready)` parenthetical confirms the PO will still upload — disambiguates from the `⚠ N errors` badge on truly-blocked POs.

### Summary header layout

- **D-04:** Summary renders as a **4-card stat row** above the table — exact pattern from `apps/web/app/home/[account]/shipments/_components/upload-template-page.tsx:436-460`. Card layout left-to-right: **POs found** (count of `pos.filter(p => p.po_number !== '__no_po__').length`) → **Line items** (sum of `pos.flatMap(p => p.line_items).length`) → **Ready** (count of `pos.filter(p => p.errors.length === 0).length`, green tone) → **With errors** (count of `pos.filter(p => p.errors.length > 0).length`, destructive tone). The orphan `__no_po__` bucket counts toward "With errors" (it always has errors per D-08) but NOT toward "POs found" (it isn't a real PO). Rationale: matches the proven shipments-upload pattern users already know; the four-stat split surfaces both the spec's "X POs found, Y line items" copy AND the gating ready-vs-errored split that ROADMAP SC #4 requires for the disabled button summary.

- **D-05:** Above the stat-card row sits a **file metadata + Cancel** strip — exact pattern from `upload-template-page.tsx:423-434`: left side `<p className="text-sm font-medium">{currentFile.name}</p>` + `<p className="text-muted-foreground text-xs">{formatBytes(currentFile.size)} · {pos.length} POs parsed</p>`; right side `<Button variant="ghost" size="sm" onClick={handleCancel}>Cancel</Button>`. The bottom action bar (D-09) carries a second Cancel — having two Cancels mirrors the shipments page and is intentional, NOT a bug. The top one is "bail out before reading", the bottom one is "I read, no thanks".

### Confirm + Cancel UX

- **D-06:** The Confirm button label stays the verbatim string `Confirm Upload` (NO dynamic count in the label). Disabled state is computed as `pos.some(p => p.errors.length > 0) || pos.length === 0 || isParsing`. When disabled because of errors, a small destructive helper line renders **directly below** the action bar reading `Fix errors in {N} PO{N>1 ? 's' : ''} before confirming.` where N is `pos.filter(p => p.errors.length > 0).length` (the orphan bucket counts as 1 of those N per D-08; the helper text does NOT distinguish "real PO with errors" from "unassigned-rows bucket" — both are blocking POs from the gate's POV). Rationale: clean button label + explicit reason for disabled state without tooltip discovery. Phase 41 will add a Confirm-running state ("Importing…" + spinner) — this phase only owns the disabled/enabled gate.

- **D-07:** Cancel from the preview state immediately resets all preview-related state and returns to `flowState === 'empty'`. Concretely `handleCancel = () => { setFlowState('empty'); setParsedPos([]); setCurrentFile(null); setIsParsing(false); if (fileInputRef.current) fileInputRef.current.value = ''; }`. NO confirmation modal even when `parsedPos` has errors the user might want to keep reviewing. Rationale: nothing has been persisted; Cancel is non-destructive; an extra click in the most common error-fixing exit path is friction without protection. The user can re-drop the same file (the fileInputRef reset preserves Phase 36 D-15 behavior).

- **D-08:** The `__no_po__` orphan bucket counts as **1 errored PO** in the disabled-Confirm gate AND in the "With errors" stat card (D-04) AND in the helper-text count (D-06). NO special-case branch — Phase 39's D-13/D-14 design intentionally makes the orphan a normal `ParsedPo` whose `errors[]` is non-empty by construction (every orphan row has a "Missing po_number" error from Phase 38). The helper text reads `Fix errors in 2 POs before confirming.` whether the 2 are two real POs OR one real PO + the orphan bucket. Rationale: simpler code path, simpler mental model for the user — there's no UPLD-XX requirement that asks for orphan-aware microcopy. If UAT later shows the user is confused by "2 POs" when one is the orphan group, revisit as a microcopy tweak.

- **D-09:** The action bar lives **below the table**, right-aligned, two buttons in order `[Cancel (variant="outline")] [Confirm Upload]` — mirrors `upload-template-page.tsx:582-601` verbatim including the variant choice. NO sticky-on-scroll behavior even for long preview tables — Lovisa's typical upload is well under 50 rows per the spec. Bottom helper text from D-06 sits below the action bar, right-aligned to match.

### Loading + 'No POs found'

- **D-10:** While `parsePoUpload` is running, **stay in `flowState === 'empty'`** but render the dropzone in a locked state: `pointer-events: none`, `opacity-60`, the FileSpreadsheet icon swapped for a centered `<Spinner>` from `@kit/ui/spinner` (or `Loader2` from lucide-react if Spinner isn't suitable), and the helper text replaced by `Parsing {currentFile.name}…`. The only flowState transition is `empty → preview` once the server-action promise resolves successfully, OR `empty → empty (re-enabled)` on a parser-failure error per D-12. Rationale: NO new flowState literal needed (the union stays `'empty' | 'preview' | 'confirmed'` per Phase 36 D-12); a separate `isParsing` boolean state composed onto the empty branch is enough. Lovisa's typical parse for ~50 rows runs sub-second; a skeleton-table approach would flicker. Implementation note: disable drag-and-drop AND the click-to-browse handlers while `isParsing === true` so a second drop during parse can't double-fire.

- **D-11:** When the file has zero data rows (`pos.length === 1 && pos[0].po_number === '__no_po__'` is impossible because the orphan bucket only exists if there are rows missing po_number; the actual signal is `pos.length === 0` — Phase 39 returns an empty array when `extractPoRows` finds no data rows past the 4 header rows), the page transitions to `flowState === 'preview'` and renders:
  - Top file-name + Cancel strip (D-05) — preserved.
  - Stat cards row (D-04) — all four cards show 0.
  - **In place of the preview table:** a centered, full-width Card with the message `📄 No POs found in this file. Make sure your data starts on row 5 below the template headers.` (text + lucide `FileSpreadsheet` icon).
  - Action bar: **`[Cancel]` only** — Confirm Upload is **hidden entirely** (NOT rendered, NOT disabled). Helper text from D-06 is also suppressed (no errors to fix → no helper text). Rationale: ROADMAP SC #6 says "Confirm Upload affordance is either hidden or disabled — never clickable" — hidden is the cleaner of the two; disabled would invite a hover/click "why?" investigation when the answer is structurally "there's nothing to confirm".

- **D-12:** When `parsePoUpload` throws (Phase 39 D-19: `'Invalid XLSX file'` from corrupt buffers, `'Workbook has no sheets'` from genuinely empty workbooks), the `'use server'` wrapper catches and returns `{ success: false, error: 'invalid_xlsx' | 'empty_workbook' }` (discriminated-union, not a thrown error to the client — Next.js server actions handle thrown errors as 500-class flashes which is wrong UX for an expected validation failure). The client maps the error code to toast copy:
  - `'invalid_xlsx'` → `toast.error('This file isn't a valid .xlsx', { action: <Download Template action per D-13> })`
  - `'empty_workbook'` → `toast.error('The file appears empty or corrupted', { action: <Download Template action per D-13> })`
  
  After the toast is dispatched, the dropzone re-enables (`isParsing = false`), `currentFile = null`, fileInputRef cleared. NO transition to preview. Rationale: same UX shape as the Phase 36 wrong-file-type toast — destructive feedback, dropzone stays in empty state, user re-attempts. Mapping happens at the client per Phase 39 D-19 (parser owns structural distinction; UI owns wording).

- **D-13:** The parser-failure toast (D-12, both error codes) includes a sonner `action` prop labeled `Download Template` that navigates to `/home/${accountSlug}/purchase-orders/download-template` — exact mirror of the Phase 36 D-09 wrong-file-type toast. If the current `@kit/ui/sonner` wrapper does not support the `action` prop cleanly (Phase 36 already chose this — verify at execute time), fall back to `toast.error(<>This file isn't a valid .xlsx — <a href="..." className="underline">Download Template</a></>)`. Rationale: most common cause of an invalid-xlsx error is that the user opened the template, edited it in a way that corrupted the workbook (saved as `.xls`/`.xlsm`/`.csv` then renamed back), or downloaded a competing template — the recovery path is "get a fresh template". Surfacing this in the toast is the correct affordance.

### Claude's Discretion

- **Server-action wrapper file location.** Recommended: new file `apps/web/app/home/[account]/purchase-orders/_lib/server/po-upload-page-actions.ts` exporting `parsePoUploadAction`. Rationale: keeps `po-upload-actions.ts` (the parser-pure file) free of `'use server'` directives per Phase 39 D-18. Naming mirrors the convention `po-list-client.tsx` ↔ `po-empty-state.tsx` (route-scoped, feature-suffixed). Alternative — appending to `po-upload-actions.ts` — would force file-level `'use server'` and violate Phase 37 D-07 / Phase 39 D-18.

- **The `'use server'` action's return shape.** Recommended: discriminated union `{ success: true; pos: ParsedPo[] } | { success: false; error: 'invalid_xlsx' | 'empty_workbook' }`. Rationale: thrown errors from server actions render as Next.js error overlays in dev and as 500s in prod — wrong UX for an expected validation failure. The discriminated-union return lets the client switch on `.success` cleanly without try/catch. Other shapes that work: a `Result<ParsedPo[], ParseFailureCode>` newtype if the codebase already has one (it doesn't — checked against `packages/shared/src` and `_lib/`); a pair `[error, data]` tuple is less idiomatic for this codebase.

- **Sentinel rendering label.** When iterating `pos`, render `po.po_number === '__no_po__'` as the literal user-facing label `'Unassigned rows'` per Phase 39 D-14 default. The Status cell still shows `⚠ N errors` and the row auto-expands per D-01. Phase 39 D-16 guarantees this row sorts last so it appears at the bottom of the table.

- **Table column order + content.** Recommended: `[PO Number] [Store] [Line Items] [Status]` — exact ROADMAP SC #1 spec. The "Store" column shows `po.header.store_name` (the canonical header per Phase 39 D-05); for the orphan bucket where `po.header` may be empty per D-06, show `—`. The `store_no` field (DB column reconciled to `store_number` per Phase 33 D-09) is NOT shown in the preview table — keeping the table to 4 columns matches the spec ASCII exactly. The full `ParsedPo.header` is reserved for Phase 41's persistence path.

- **Tailwind class details on the stat cards, expanded sub-rows, and the empty-state Card.** Match `upload-template-page.tsx` patterns at execute time. Color tokens: green-600 for Ready / line item icons, destructive (rose) for errors / errored count, amber-600 for warnings.

- **`data-test` attributes on new surfaces.** Continue Phase 36 D-16 convention — every interactive element gets a `data-test`. New attributes for Phase 40:
  - Page root in preview state: `data-test="po-preview-page"` (separate from `po-upload-page` so e2e tests can assert on flowState transition by selector visibility).
  - Stat cards: `data-test="preview-stat-pos-found" | "preview-stat-line-items" | "preview-stat-ready" | "preview-stat-errored"`.
  - Table: `data-test="preview-table"` (matches shipments pattern).
  - PO row: `data-test="preview-po-row"` with a `data-po-number` attribute carrying the PO number (or `__no_po__` for the orphan).
  - Sub-row: `data-test="preview-error-row"` for errors, `data-test="preview-warning-row"` for warnings.
  - Confirm button: `data-test="po-confirm-upload-btn"`. Cancel button: `data-test="po-cancel-btn"` (top + bottom can share — they have the same handler).
  - Empty-state Card on No-POs-found: `data-test="po-no-pos-found"`.
  - Spinner during parse: `data-test="po-parsing-spinner"`.

- **Whether to memoize the derived stats** (`readyCount`, `erroredCount`, `lineItemCount`, `posFoundCount`). For a typical Lovisa upload of ~50 POs the recompute cost is negligible — skip `useMemo`. Add only if profiler shows a measurable cost during scroll.

- **i18n posture.** Continue Phase 36 D-17 — strings hardcoded, no `<Trans>` wrapping. The PO feature surface stays internally consistent until a single i18n pass lifts every label in one change.

- **Accessibility.** Auto-expanded sub-rows get `aria-expanded="true"` on the parent row (semantically expanded by default) but no toggle button — there's no collapse interaction by design (D-01). Sub-rows themselves use semantic `<tr>` inside the same `<tbody>` so screen-reader table navigation still works. The disabled Confirm button gets `aria-describedby` pointing at the helper-text element ID so screen readers explain the disabled state.

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Milestone spec (primary)
- `.planning/GSD_TRZ13_MultiPO_Upload.md` §Phase 8 "Review Grid UI (25 min)" lines 393-426 — file paths, ASCII sketch of preview state, 5 pass criteria.
- `.planning/GSD_TRZ13_MultiPO_Upload.md` §Verification Matrix lines 468-483 — tests #4 (missing required → row error visible in preview), #8 (wrong file type → toast, no crash — relevant via the parser-throw fallback at D-12), #9 (empty file → "No POs found" — D-11), #11 (header conflict → error surfaced — D-01/D-02 surface the Phase 39 D-03 emission).

### Roadmap + requirements
- `.planning/ROADMAP.md` §Phase 40 lines 249-268 — 6 success criteria (canonical SC list). D-01..D-13 map back to SC #1–#6 explicitly.
- `.planning/REQUIREMENTS.md` §UPLD-02 lines 35 — preview grid grouped by PO Number, summary header, blank rows skipped (Phase 37 already handled; Phase 40 surfaces the count).
- `.planning/REQUIREMENTS.md` §UPLD-03 line 37 — per-row validation errors rendered inline; date variants parse — D-01/D-02 expose Phase 38's already-correct error stream.
- `.planning/REQUIREMENTS.md` §UPLD-04 line 39 — Confirm Upload disabled while errors present — D-06.
- `.planning/REQUIREMENTS.md` §UPLD-05 line 41 — Cancel from preview returns to empty without route navigation — D-07.
- `.planning/REQUIREMENTS.md` §UPLD-07 line 45 — zero-data-rows → "No POs found", Confirm not available — D-11.
- `.planning/REQUIREMENTS.md` §UPLD-08 line 47 — header conflict surfaced as row-level error per offending row — surfaced via D-01 from Phase 39 D-03's emission.

### Upstream phase contexts (consumed by this phase)
- `.planning/phases/36-upload-page-route-empty-dropzone/36-CONTEXT.md` — D-12 locks the 3-state machine literal scaffold (`'empty' | 'preview' | 'confirmed'`) Phase 40 fills the `preview` branch of. D-13 locks the hand-off contract: Phase 40 adds `parsedPos`, `currentFile`, `handleCancel` — Phase 36 deliberately did not. D-09 locks the wrong-file-type toast pattern that D-13 mirrors. D-15 locks the fileInputRef reset behavior that `handleCancel` (D-07) preserves. D-16 locks the `data-test` convention that Phase 40 extends. D-17 locks the no-`<Trans>` posture.
- `.planning/phases/39-parser-group-by-po-number/39-CONTEXT.md` — D-09 locks `ParsedPo.warnings[]` (separate channel from `errors[]`) — D-02 separates them visually. D-10 locks "warnings never block" — D-03/D-06 both rely on this. D-12 locks "header conflicts emit errors not warnings" — D-08 inherits this in the gate computation. D-13 locks `__no_po__` routing (orphan rows always carry "Missing po_number" errors) — D-08's "no special case" depends on this. D-14 locks the `__no_po__` literal that Claude's-discretion sentinel rendering uses. D-16 locks the orphan-sorts-last ordering that D-04's stat counting relies on. D-17/D-18/D-19 lock the parser throw semantics + signature that the new `'use server'` wrapper catches and maps.
- `.planning/phases/38-parser-row-level-validation/38-CONTEXT.md` — D-11 locks the "warnings render amber, errors render destructive" channel — D-02 inherits. D-15 locks raw-key in `field` and self-contained `message` — D-01's sub-row template `'Row N: <message>'` does NOT need to prefix the field again.

### Downstream phase contracts (Phase 40 scaffolds for these)
- Phase 41 (Save Action + Confirmed State) — consumes `parsedPos` (the `ParsedPo[]` already in component state), filters to `errors.length === 0`, calls `confirmPoUpload`, transitions `flowState` from `'preview' → 'confirmed'`. Phase 40's preview-state JSX is wrapped so Phase 41 only adds: (a) the Confirm button onClick handler that calls `confirmPoUpload`, (b) the `confirmed` state JSX branch, (c) the Confirm button's running state. Phase 40 declares `parsedPos` as React state (NOT prop-drilled) so Phase 41 can read + clear it on success.

### Pattern to mirror
- `apps/web/app/home/[account]/shipments/_components/upload-template-page.tsx:415-604` — preview-state JSX from the shipments multi-row upload page. Specifically:
  - Lines 423-434 — file-info + ghost Cancel header strip (D-05 mirror).
  - Lines 436-460 — 4-stat Card row (D-04 mirror).
  - Lines 462-580 — preview table rendering with status icons + warning column. D-01's auto-expand pattern is structurally similar to this table but adds a sub-row branch for errored POs.
  - Lines 582-601 — bottom action bar with `Cancel | Confirm Import` (D-09 mirror, with our copy `Confirm Upload`).
- `apps/web/app/home/[account]/purchase-orders/_components/po-upload-page.tsx` (current) — Phase 36's empty-state implementation that D-10's locked-spinner state extends, and that D-07's `handleCancel` resets back into.
- `apps/web/app/home/[account]/purchase-orders/_components/po-upload-dialog.tsx` — sibling toast usage with sonner `action` prop (Phase 36 D-09 already validated this works in the wrapper). D-13 mirrors the `action` shape.

### Sibling code (consumed during this phase)
- `apps/web/app/home/[account]/purchase-orders/_lib/server/po-upload-actions.ts` — exports `parsePoUpload`, `ParsedPo`, `RowError`, `ValidatedRow` (Phase 39 ships). The new `po-upload-page-actions.ts` file imports `parsePoUpload` and `ParsedPo` from this file.
- `apps/web/app/home/[account]/purchase-orders/_lib/server/po-template-config.ts` — Phase 33's `PoTemplateRow` type (used in `ParsedPo.header`) — Phase 40 doesn't import directly but the renderer reads `header.store_name` etc. via the `ParsedPo` shape.

### UI components
- `@kit/ui/card`, `@kit/ui/button`, `@kit/ui/sonner` — standard primitives, already used by sibling components.
- `@kit/ui/spinner` — used during the locked-dropzone parse state (D-10) if a `Spinner` component exists; otherwise lucide-react `Loader2` with `animate-spin`.
- `@kit/ui/cn` — existing class-merge helper.
- `lucide-react` — `FileSpreadsheet`, `Loader2`, `CheckCircle`, `AlertCircle` (or `AlertTriangle` for warnings) for icons in stat cards + sub-rows + status badges.

### Schema + permission context
- `apps/web/supabase/schemas/06-roles-permissions.sql` — `purchase_orders.manage` permission already gates the route at `upload/page.tsx`. Phase 40 doesn't add server-side gating; the new server action runs only on user input from an already-gated page.
- `apps/web/app/home/[account]/purchase-orders/upload/page.tsx` — auth + permission gate already shipped in Phase 36 (server-side `has_permission('purchase_orders.manage')` → `redirect` if false). Phase 40 reuses this — the new `parsePoUploadAction` does NOT need to re-verify permission, the calling client component is already behind the gate.

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets

- **Phase 36's `po-upload-page.tsx` 3-state shell** — `flowState` already declared, empty-state branch already implemented. Phase 40 only ADDS state (`parsedPos`, `currentFile`, `isParsing`) and replaces `if (flowState === 'preview') return null;` with the real preview JSX. Drag/drop handlers at lines 73-90 and the `handleFiles` validation at lines 30-71 stay structurally intact — `handleFiles` gains a server-action call after the validation block instead of the current `console.log` placeholder (line 69).
- **`upload-template-page.tsx` preview-state JSX** — the shipments multi-row upload page renders a structurally identical preview state (file-info row, stat cards, preview table, action bar). Phase 40 mirrors the structure but adapts the row-level rendering for `ParsedPo` instead of `PreviewRow`.
- **`po-upload-dialog.tsx` toast patterns** — sonner `action` prop usage validated by Phase 36 D-09 in the wrong-file-type toast.
- **Phase 39's `parsePoUpload` + `ParsedPo`** — the entire parser pipeline is consumed via a single import in the new `po-upload-page-actions.ts` wrapper.
- **`@kit/ui/sonner`** — destructive toasts already shape-matched to `toast.error(message, { action: { label, onClick } })`. Phase 40 uses this shape twice for the two parser-failure error codes (D-13).
- **`requireUserInServerComponent` + `getSupabaseServerClient`** — already gated `upload/page.tsx`. Phase 40's server action does NOT need to re-verify auth/permission — the page that hosts the calling client is already gated.

### Established Patterns

- **`'use server'` per-function (NOT file-level)** — Phase 37 D-07 / Phase 39 D-18 convention. The new `po-upload-page-actions.ts` follows this; `parsePoUploadAction` is the single `'use server'` export. If the file has multiple actions in the future, each gets its own directive.
- **Discriminated-union return for fallible server actions** — used across the codebase for actions that can fail in expected ways (e.g. invoice approval). Avoids Next.js error-overlay flash for validation failures.
- **`File → Buffer` conversion via `Buffer.from(await file.arrayBuffer())`** — standard FormData server-action transport for binary uploads. Phase 34's download route consumes the inverse direction; Phase 40 establishes the upload-direction precedent for the PO feature.
- **`@kit/ui/cn` for conditional classes** — already used by Phase 36's drag-over state computation (line 99 of `po-upload-page.tsx`). Phase 40 extends with `isParsing && 'pointer-events-none opacity-60'` for the locked-dropzone state.
- **Hardcoded labels in PO feature** — Phase 36 D-17 / Phase 35 D-03 / sibling files. Phase 40 preserves this — the PO feature gets a single i18n pass later, not per-phase wrapping.
- **`data-test` on every interactive element** — Phase 36 D-16 / sibling components codebase-wide. Phase 40 extends with the new preview-state surfaces.
- **`'use client'` on interactive components, server route stays server-side** — `upload/page.tsx` (server) hosts `po-upload-page.tsx` (`'use client'`). Phase 40 does NOT change this split.

### Integration Points

- **Upstream:** Phase 36's empty-state dropzone, Phase 39's `parsePoUpload`, Phase 33's `PoTemplateRow` (transitively via `ParsedPo.header`).
- **Downstream:** Phase 41 reads `parsedPos` from component state, calls `confirmPoUpload`, transitions to `confirmed` state.
- **Parallel:** None — Phase 40 has no parallel siblings in the v1.10 milestone (Phases 33–39 already complete; Phase 41 depends on this phase).
- **Out of scope but adjacent:** The PO list page entry-point (a button that links to `/upload`) — explicitly deferred per Phase 36 D-03 until after Phase 40 ships and UAT compares the multi-PO flow against the existing single-PO dialog.

</code_context>

<specifics>
## Specific Ideas

- **The shipments preview pattern is the visual + structural reference, not a copy source.** `upload-template-page.tsx:415-604` is the proven pattern Phase 40 mirrors for stat cards, file-info strip, action bar. But the row-level rendering differs: shipments has `PreviewRow` with status enum (`import | error | skip`); PO upload has `ParsedPo` with errors/warnings arrays. The auto-expand sub-row pattern (D-01) is genuinely new — no existing PO or shipments upload component does this. Pattern fidelity matters for the wrapper layout; row-rendering is bespoke.

- **The orphan bucket (`__no_po__`) is a UI rendering concern, not a data concern.** Phase 39 already ensured the orphan ParsedPo is structurally identical to a real PO (same shape, same error/warning channels). D-08 explicitly says "no special-case branch in the gate computation". The ONE place the orphan needs custom logic is the user-facing label ("Unassigned rows" instead of `__no_po__`) — Claude's discretion handles this with a `po.po_number === '__no_po__' ? 'Unassigned rows' : po.po_number` ternary at render. Do NOT thread `__no_po__` through the type system as a branded type or union.

- **Auto-expand on errored POs is the central UX bet of this phase.** Three alternatives were considered (always visible, click-to-expand, auto-expand-errored). The auto-expand-errored choice trades a minor implementation cost (one branching `<>` fragment in the row renderer) for the user not having to click into every errored PO to see what to fix. ROADMAP SC #3 says "errors expandable inline" — D-01 satisfies this by rendering them already expanded; "expandable" is met because the structure supports a future collapse interaction if UAT requests one.

- **Confirm Upload's helper text is positionally below the action bar, not inline with the button.** D-06 places the destructive helper line under the bottom action bar right-aligned. Reasoning: button labels stay clean (D-06's "verbatim Confirm Upload"); the disabled-reason is locatable but not crowding. Inline-with-button (a `<p>` inside the same flex container) is also acceptable — Claude picks at execute time based on visual balance.

- **The `parsePoUpload` server-action wrapper MUST handle the file-to-buffer conversion AND the catch.** Two concerns in one place: (1) `Buffer.from(await formData.get('file').arrayBuffer())` to satisfy the Buffer-only signature of `parsePoUpload` per Phase 39 D-18; (2) try/catch to convert thrown `'Invalid XLSX file'` / `'Workbook has no sheets'` into the discriminated-union return per D-12. Don't split these across two functions — the catch is meaningful only at the same boundary as the conversion (the only thing that throws is `parsePoUpload`).

- **The locked-dropzone state during parse is NOT a new flowState.** D-10 explicitly extends the `empty` branch with an `isParsing` boolean composition. Adding a `'parsing'` literal to the union would force Phase 36's tests to update and Phase 41 to consider a state that exists for sub-second windows. The composed boolean is enough.

- **No POs found is a preview-state branch, NOT a separate state.** D-11 transitions to `flowState === 'preview'` even when `pos.length === 0`. This honors ROADMAP SC #6 ("transitions to preview state with a clear No POs found message") and keeps the state machine minimal. The render branch is `pos.length === 0 ? <NoPosFoundCard /> : <PreviewTable pos={pos} />` inside the preview-state JSX.

- **The Cancel button at the top + Cancel button at the bottom share the SAME handler.** Both call `handleCancel`. They are NOT semantically different actions. Phase 36 D-15's fileInputRef reset is preserved by `handleCancel` (D-07). UAT may discover the duplicate is unnecessary; if so, drop the top one in a follow-up tweak. For now, mirror shipments which has the same dual-Cancel.

</specifics>

<deferred>
## Deferred Ideas

- **Inline 'Edit before save' editing in the preview grid.** REQUIREMENTS.md §Future Requirements explicitly defers this — current scope is "fix errors in the spreadsheet, re-upload". Inline editing would let the user fix a missing Description without re-uploading; rejected for v1.10 to keep the upload flow stateless. Revisit if Property team feedback warrants.
- **Click-to-collapse on auto-expanded errored POs.** D-01 auto-expands but does not provide a collapse toggle. If UAT shows users with many errored POs want to collapse-to-overview, add a chevron toggle that flips the sub-row visibility (controlled by a `collapsedPoSet: Set<string>` state). Not needed for the typical Lovisa upload.
- **Sticky bottom action bar on long preview tables.** D-09 declines this. If a real-world upload exceeds ~30 POs and users complain about scroll-to-confirm friction, add `position: sticky; bottom: 0` with safe-area handling.
- **Memoizing derived stats (`useMemo` on the four card counts).** Skipped per Claude's-discretion. Add only if profiler shows measurable cost during scroll on large tables.
- **Aria-live region announcing "X POs ready, Y with errors" on parse completion.** Accessibility polish — would help screen readers know the state has changed. Defer until an a11y audit pass; not in scope for the success criteria.
- **Copy of the spec ASCII frame ('Preview — 3 POs found, 15 line items') as a single-line banner.** D-04 chose stat cards instead. The single-line banner is preserved as an alternate UX should stat cards prove visually heavy in UAT.
- **Microcopy variant for the disabled Confirm helper text that distinguishes orphan from real-PO errors.** D-08 chose the simple "N POs" formulation. If UAT shows users are confused by "2 POs" when one is the orphan group, swap to "Fix errors in 1 PO and 3 unassigned rows before confirming." (more precise but special-cased).
- **Toast-on-parse-success ("3 POs ready to import").** Considered redundant — the preview-state transition itself is the success signal. Skip unless UAT shows users miss the silent transition.
- **Memoization or virtualization of the preview table for >100 POs.** Not in scope — Lovisa typical upload is tens of POs. If batch historical import (deferred per REQUIREMENTS.md) ever ships, revisit.
- **Re-using `react-hook-form` for the confirm button gating.** Considered; not idiomatic — the gating is a single computed boolean from `parsedPos`, not form state. RHF would add complexity without benefit.
- **Server-action retry on `'Workbook has no sheets'` (offer "Try again with another file").** D-12 maps this to a clean error toast; auto-retry is wrong UX (the same file will fail again). The Download Template action covers the recovery path.
- **Telemetry on parse-failure rate.** Would be useful for understanding template adoption issues; defer with the Phase 35 deferred analytics decision (no analytics scaffolding in this feature yet).

</deferred>

---

*Phase: 40-review-grid-ui-preview-state*
*Context gathered: 2026-04-25*
