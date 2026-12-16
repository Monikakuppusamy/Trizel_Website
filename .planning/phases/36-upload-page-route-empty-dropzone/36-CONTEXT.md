# Phase 36: Upload Page Route + Empty Dropzone - Context

**Gathered:** 2026-04-23
**Status:** Ready for planning

<domain>
## Phase Boundary

Ship a standalone, shippable upload page at `GET /home/[account]/purchase-orders/upload` that renders an empty-state dropzone for the new multi-PO flow. The dropzone accepts `.xlsx` (via drag/drop or file picker browse), rejects everything else with a destructive toast that guides the user to the Phase 34 template download, and does **nothing else** beyond logging the accepted file name to the console. The 3-state machine (`empty | preview | confirmed`) is declared and wired with all three branches returning JSX (preview/confirmed are placeholder-only), so Phase 40 can fill the preview branch in and Phase 41 can fill the confirmed branch in without restructuring.

Files introduced:
- `apps/web/app/home/[account]/purchase-orders/upload/page.tsx` (new — server component, auth + `purchase_orders.manage` gate, renders the client container)
- `apps/web/app/home/[account]/purchase-orders/_components/po-upload-page.tsx` (new — `'use client'` 3-state container; empty state fully implemented, preview/confirmed stubbed)

Files touched (none this phase):
- `po-list-client.tsx` and `po-upload-dialog.tsx` stay UNCHANGED. The existing "Upload PO" button continues to open the single-PO AI-extraction dialog as Lovisa's production path.

Out of scope for Phase 36:
- Parser (extract/validate/group) — Phases 37/38/39
- Preview grid UI and `parsePoUpload()` wiring — Phase 40
- Save action and confirmed-state content — Phase 41
- Any entry-point change on the PO list page (new button, dropdown, replacement of Upload PO) — explicitly deferred; URL-only access is acceptable for Phase 36
- Any change to the single-PO dialog flow at `/purchase-orders/[id]/review`

</domain>

<decisions>
## Implementation Decisions

### Route-level permission + auth
- **D-01:** The `/upload` page is gated by `has_permission(purchase_orders.manage)` — NOT team-membership-only. It is a write-action surface; gating matches the existing `po-list-client.tsx` "Upload PO" button's `canUpload` computation (`page.tsx:33-38`). Note the asymmetry with Phase 34's `/download-template` route, which is intentionally team-membership only (template is a harmless reference file); the upload page writes data and tightens accordingly.
- **D-02:** The permission check runs server-side in `upload/page.tsx` exactly like `purchase-orders/page.tsx:33-38`: look up `account.id` by slug, then `client.rpc('has_permission', { user_id, account_id, permission_name: 'purchase_orders.manage' })`. If `false`, `redirect('/home/${accountSlug}/purchase-orders')` silently — no toast, no 403 page, no `notFound()`. A read-only team member landing on the URL simply bounces back to the PO list.

### Entry-point strategy
- **D-03:** No entry-point wiring in Phase 36. `po-list-client.tsx:117-122` keeps the existing `<Button onClick={() => setUploadOpen(true)}>Upload PO</Button>` pointing at the single-PO `PoUploadDialog` unchanged. Access to `/upload` is URL-only this phase. Rationale: the production path Lovisa uses today is the single-PO dialog; changing it before the multi-PO parser ships would break production. Entry-point wiring (new button, dropdown, or replacement) will be decided during or after Phase 40 once the preview grid is functional and UAT can compare flows side-by-side.
- **D-04:** UAT implication captured here: testers on Phase 36 must navigate to `/home/{slug}/purchase-orders/upload` by URL — there is no link. This is intentional and not a UI bug.

### Page layout + framing
- **D-05:** Full-page centered empty state exactly as the spec ASCII sketch (`GSD_TRZ13_MultiPO_Upload.md` lines 245–257):
  ```
  ┌─────────────────────────────────────────┐
  │  📄 Upload Purchase Orders              │
  │                                         │
  │  [  Drop Excel file here or browse  ]   │
  │                                         │
  │  Accepts .xlsx files using the          │
  │  PO Upload Template                     │
  └─────────────────────────────────────────┘
  ```
  NO inline "Download Template" shortcut on `/upload` (duplicate of Phase 35's prominent placement on the PO list page). NO Instructions panel next to the dropzone (YAGNI — the Phase 34 template already carries Instructions + Legend sheets inside the `.xlsx` itself).
- **D-06:** Page chrome: `TeamAccountLayoutPageHeader` with `title="Upload Purchase Orders"` and `description={<AppBreadcrumbs />}`, wrapped in `PageBody`, wrapped in `withI18n(...)` — mirrors `shipments/upload/page.tsx:28-42` structure verbatim. Keeps the upload page visually consistent with the shipments template upload page that users already know.
- **D-07:** Dropzone visual style: reuse the `upload-template-page.tsx:318-352` dropzone pattern — rounded `border-2 border-dashed` box with `FileUp` (or `FileSpreadsheet`) icon, drag-over hover state (`border-primary bg-primary/5`), click-to-browse via hidden `<input type="file">`. Claude picks the final Tailwind classes to match the spec ASCII framing at execute time; no new component extraction (single-use, inline in `po-upload-page.tsx`).

### File validation
- **D-08:** Validation mirrors `po-upload-dialog.tsx:24-58` but tightens `.xls` out:
  - `ALLOWED_EXTENSIONS = ['.xlsx']` only (drop `.xls`)
  - `ALLOWED_MIME_TYPES = ['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet']` only (drop `application/vnd.ms-excel`)
  - `MAX_FILE_SIZE = 10_485_760` (10 MiB) — identical to `po-upload-dialog.tsx:24`
  - Validation order: extension OR MIME matches → accepted (tolerates browsers that mislabel MIME); size > max → rejected
- **D-09:** Wrong-file-type toast copy is **guided, not neutral**: `"Please upload a .xlsx file using the PO Upload Template"` via `toast.error(...)` from `@kit/ui/sonner`. Includes a sonner `action` prop rendering a "Download Template" button that navigates to `/home/{slug}/purchase-orders/download-template` (the Phase 34 route). Sonner's `action` API is cleaner than embedding an `<a>` inside the toast message body. If sonner's `action` prop is incompatible with the current `@kit/ui/sonner` wrapper, fall back to `toast.error(<>Please upload a .xlsx file using the <a href="...">PO Upload Template</a></>)` — the key is the user can go get the template from the toast without leaving the upload page.
- **D-10:** Oversize-file toast copy: `"File exceeds 10MB limit. Please reduce file size."` — identical to `po-upload-dialog.tsx:55` for consistency.
- **D-11:** Multi-file drop rejection: if `e.dataTransfer.files.length > 1` OR `e.target.files.length > 1` on the hidden input, `toast.error("Please upload one PO file at a time")` and do NOT process any of the files. No "take the first silently" behavior — that could mask an intent to upload N files in a batch (which the future flow may support differently) and sets a wrong mental model.

### State machine + accept-side behavior
- **D-12:** Literal `const [flowState, setFlowState] = useState<'empty' | 'preview' | 'confirmed'>('empty')`. All three branches render: `if (flowState === 'empty') return <EmptyStateJSX />;` `if (flowState === 'preview') return <PreviewPlaceholderJSX />;` `if (flowState === 'confirmed') return <ConfirmedPlaceholderJSX />;`. Placeholder branches return either `null` or a minimal `<div>Preview coming soon</div>` — Claude's call, but the branches MUST exist so Phase 40 fills them without restructuring the component.
- **D-13:** Phase 40 hand-off contract: Phase 40 will (a) replace the `PreviewPlaceholderJSX` branch with the real preview grid, (b) add a `parsedPos: ParsedPo[]` state variable, (c) add a `handleCancel` that calls `setFlowState('empty')` and clears `parsedPos`. Phase 36 does NOT introduce `parsedPos` state or `handleCancel` stubs — those are Phase 40's concern. Phase 36 only declares the minimum to pass its own success criteria.
- **D-14:** On successful `.xlsx` drop/browse in Phase 36, do `console.log('PO upload file accepted:', file.name)` and NOTHING ELSE. No toast ack, no state transition, no `setCurrentFile` state. Rationale: a toast like "File received" would be premature positive feedback for an unprocessed file — users would think their POs were uploaded. The `console.log` is explicitly a placeholder per spec (`GSD_TRZ13_MultiPO_Upload.md` line 262: "for now, log file name to console").
- **D-15:** `fileInputRef` value reset after every accepted-or-rejected file: `if (fileInputRef.current) fileInputRef.current.value = ''` — so the user can re-select the same file during the same session. Matches `upload-template-page.tsx:193`.

### Testing attributes + i18n
- **D-16:** `data-test` attributes:
  - Page root: `data-test="po-upload-page"`
  - Dropzone container: `data-test="po-upload-dropzone"`
  - Hidden file input: `data-test="po-upload-file-input"`
  - Browse button (if the spec "or browse" maps to a visible button separate from click-on-dropzone): `data-test="po-upload-browse-btn"` — Claude's call whether to expose this as a separate button or rely on click-on-dropzone opening the picker.
- **D-17:** Strings are hardcoded (no `<Trans>` wrapping), matching all sibling PO-feature components (Phase 35 D-03, `po-list-client.tsx`, `po-empty-state.tsx`, `po-upload-dialog.tsx`). If/when the PO feature gets an i18n pass, lift every label in one change.

### Claude's Discretion
- Exact Tailwind class names on the dropzone wrapper — match spec ASCII framing, reuse `upload-template-page.tsx:318-352` shape.
- Whether to wrap the dropzone in a `<Card>` or render a bare `<div>` — shipments uses `Card`; spec ASCII suggests bare. Claude picks whichever looks cleaner on the full-page layout.
- Icon choice: `FileUp` (used by `upload-template-page.tsx`) vs `FileSpreadsheet` (used by `po-upload-dialog.tsx`) vs `Upload`. Any lucide icon that says "drop a file here".
- Drag-over class names and transition timing.
- Whether the placeholder preview/confirmed branches return `null`, a minimal `<div>`, or a `<Card>{"TODO: Phase 40"}</Card>`. All three are fine — Phase 40 replaces regardless.
- Whether the "or browse" affordance is a visible `<Button>` below the drop area or a clickable-anywhere dropzone that opens the file picker. Both meet SC #1 which only requires "a drop area, a browse button, and helper text" — if Claude picks the clickable-dropzone shortcut, still include a `<Button>Browse</Button>` below for explicit discoverability since SC #1 names it.
- Final wording of the dropzone helper text: the spec proposes "Accepts .xlsx files using the PO Upload Template" verbatim — Claude can match or mildly tighten (e.g. "Drop your .xlsx file here or browse").
- Sonner `action` API vs inline `<a>` in the toast — whichever the current `@kit/ui/sonner` wrapper supports cleanly at execute time.
- Unauthorized redirect target — `/home/${accountSlug}/purchase-orders` (the PO list) per D-02. Silent (no query-param flash).

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Milestone spec (primary)
- `.planning/GSD_TRZ13_MultiPO_Upload.md` §Phase 4 (lines 239–269) — exact file paths, ASCII sketch, pass criteria, 20-min scope budget.
- `.planning/GSD_TRZ13_MultiPO_Upload.md` §Verification Matrix — test #8 (wrong file type → error toast, no crash) maps directly to Phase 36 SC #3.

### Roadmap + requirements
- `.planning/ROADMAP.md` §Phase 36 (lines 175–187) — 4 success criteria, "page renders correctly even before parser server actions exist" invariant.
- `.planning/REQUIREMENTS.md` §UPLD-01 (line 33) — `.xlsx` drop/browse accepted, other file types trigger error toast and stay in empty state.
- `.planning/REQUIREMENTS.md` §UPLD-06 (line 43) — empty-state dropzone is the initial view, independent of parser readiness.

### Upstream phase contexts (consumed by this phase)
- `.planning/phases/34-template-download-server-action-route/34-CONTEXT.md` — locked route URL `/home/[account]/purchase-orders/download-template` that the Phase 36 wrong-file-type toast links to (D-09).
- `.planning/phases/35-download-template-button-on-po-list/35-CONTEXT.md` — establishes that the "Download Template" button is on the PO list page (explains D-05 "NO inline Download Template on /upload" as non-duplication).

### Downstream phase contracts (Phase 36 scaffolds for these)
- Phase 40 (Review Grid UI): will fill the `preview` branch of `flowState`. Depends on `.planning/phases/36-*/36-CONTEXT.md` §D-12 and §D-13 for the hand-off contract.
- Phase 41 (Save Action + Confirmed State): will fill the `confirmed` branch of `flowState`. Same hand-off contract as above.

### Pattern to mirror
- `apps/web/app/home/[account]/shipments/upload/page.tsx` — idiomatic upload page shell: `getSupabaseServerClient()` → look up account by slug → render client component inside `<TeamAccountLayoutPageHeader>` + `<PageBody>`, wrapped in `withI18n`. Phase 36's `upload/page.tsx` mirrors this exactly, PLUS a `has_permission('purchase_orders.manage')` check before rendering.
- `apps/web/app/home/[account]/shipments/_components/upload-template-page.tsx` — the 3-state client component pattern. `useState<'empty'|'preview'|'confirmed'>`, early-return per state, inline dropzone with drag-over state. Phase 36 mirrors the structure but ships only the empty branch populated.
- `apps/web/app/home/[account]/purchase-orders/_components/po-upload-dialog.tsx` lines 24–58 — file validation: extensions array, MIME types array, size check, `validateFile(): string | null` helper. Phase 36 tightens to `.xlsx` only but keeps the validation shape.
- `apps/web/app/home/[account]/purchase-orders/page.tsx` lines 33–38 — permission check pattern: `client.rpc('has_permission', { user_id, account_id, permission_name: 'purchase_orders.manage' })`. Phase 36's server component runs the same check but redirects on `false` instead of passing a `canUpload` boolean down.

### Schema + permission context
- `apps/web/supabase/schemas/06-roles-permissions.sql` — `public.has_permission(user_id, account_id, permission_name)` helper. Confirms the `purchase_orders.manage` value is valid (seeded in `51-inaudit-permissions.sql` per CLAUDE.md Available app_permissions enum values).
- `apps/web/supabase/schemas/05-memberships.sql` — `has_role_on_account(account_id)` reference (NOT used by Phase 36 — tighter gate per D-01).

### UI components
- `@kit/ui/sonner` — `toast.error(message, { action?: { label, onClick } })`. Used for D-09, D-10, D-11.
- `@kit/ui/button`, `@kit/ui/card` — standard Shadcn primitives.
- `@kit/ui/page` — `PageBody` for the route page shell.
- `TeamAccountLayoutPageHeader` from `apps/web/app/home/[account]/_components/team-account-layout-page-header.tsx`.
- `AppBreadcrumbs` from `@kit/ui/app-breadcrumbs`.
- `lucide-react` — `FileUp`, `FileSpreadsheet`, `Upload` available; Claude picks at execute time.

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- **`upload-template-page.tsx` 3-state container** — 653-line shipments sibling that implements the exact same 3-state pattern (empty → preview → confirmed) this phase scaffolds. Lines 85–93 declare `flowState` + related state; lines 285–409 render the empty branch (including dropzone, validation, and placeholder action buttons). Phase 36 mirrors this structure but ships only the empty branch populated and leaves preview/confirmed as stubs.
- **`po-upload-dialog.tsx` validation helpers** — `validateFile(file: File): string | null` (lines 49–58), `handleFileChange(file: File | null)` (lines 60–70), `handleDragOver/Leave/Drop` (lines 76–89), `fileInputRef` reset on remove (lines 91–97). Copy the SHAPE, tighten to `.xlsx`-only per D-08.
- **Server-component permission check** — `page.tsx` lines 33–38 already runs `has_permission('purchase_orders.manage')` and returns `canUpload`. Phase 36's `upload/page.tsx` runs the same RPC but branches on the result into `redirect(...)` instead of passing a prop.
- **`withI18n` + `TeamAccountLayoutPageHeader` + `PageBody` trio** — used on every authenticated team page; `shipments/upload/page.tsx` is the closest structural analogue.
- **`@kit/ui/sonner` `toast.error`** — used across the codebase for destructive feedback (e.g. `upload-template-page.tsx:110`, `:135`, `:158`, `:163`).

### Established Patterns
- **Native HTML5 drag-and-drop, no `react-dropzone`** — `grep -rn "react-dropzone"` returns zero hits. Both `upload-template-page.tsx` and `po-upload-dialog.tsx` use native `onDragOver`/`onDragLeave`/`onDrop` with `e.dataTransfer.files`. Phase 36 stays consistent.
- **Hidden `<input type="file" className="hidden">` + click-on-dropzone triggers browse** — `upload-template-page.tsx:330-336` and `po-upload-dialog.tsx:249-258` both do this. No separate visible file input.
- **`_components/` co-location** — feature-scoped components live inside the route folder (Phase 35 D-01 reiterated this). `po-upload-page.tsx` follows.
- **`data-test=` attributes on every interactive element** — Phase 35 D-09, codebase-wide convention. Phase 36 D-16 aligns.
- **`'use client'` on interactive components; route `page.tsx` stays server-side** — `shipments/upload/page.tsx` (server) + `upload-template-page.tsx` (`'use client'`) model. Phase 36 matches.
- **Hardcoded labels in PO feature** — `po-list-client.tsx`, `po-empty-state.tsx`, `po-upload-dialog.tsx`, Phase 35's `download-template-button.tsx` all hardcode strings. Phase 36 D-17 preserves parity.

### Integration Points
- **Upstream:** Phase 34's `download-template` route is the target of the wrong-file-type toast's action button (D-09). Phase 35 also consumes this route; Phase 36 is the third consumer.
- **Downstream:** Phases 40/41 extend the same `po-upload-page.tsx` component — Phase 36 establishes the 3-state scaffold so those phases only fill branches.
- **Parallel:** Phase 37 (parser extract) and Phase 38 (parser validate) run in parallel with Phase 36; they land server-side code in `_lib/server/po-upload-actions.ts`. Phase 36 does NOT import from `po-upload-actions.ts` yet (no parser wiring).

</code_context>

<specifics>
## Specific Ideas

- **Spec ASCII is the visual spec.** The dropzone frame from `GSD_TRZ13_MultiPO_Upload.md` lines 245–257 is the reference. Dashed border, centered layout, title above, helper text below. Implementation reads 1:1 against it.
- **The three-branch scaffold is the key Phase 36 deliverable for Phase 40's sake.** SC #4 explicitly says the state machine is "declared but only the `empty` state is rendered" — Phase 36 satisfies this by rendering branches for all three states but with placeholder JSX for preview/confirmed. Phase 40 replaces `PreviewPlaceholderJSX` without touching empty-branch code.
- **`.xlsx` strictness is intentional.** The sibling `po-upload-dialog.tsx` accepts `.xls` too, because it ships files to Supabase Storage for AI extraction which can read both. The new multi-PO parser (Phase 37) uses exceljs on `.xlsx` buffers specifically — accepting `.xls` would silently fail downstream. Tighten at the UI boundary now (D-08).
- **Never silently swallow multi-file drops.** If the user drops 3 files intending a batch, taking the first silently creates a "why was only one processed?" debugging scenario. Explicit toast per D-11 prevents it.
- **Do NOT change `po-list-client.tsx` "Upload PO" behavior this phase.** The single-PO dialog is Lovisa's production path. Entry-point wiring is explicitly deferred (D-03). If Claude is tempted to "helpfully" add a second button or a dropdown, STOP — that decision belongs to the post-Phase-40 review.
- **Do NOT introduce `parsedPos` state, `handleCancel`, or any parser-coupled state in Phase 36.** Those are Phase 40's deliverables. Phase 36 adds only `flowState` + `fileInputRef` + drag-over boolean. Over-scaffolding creates dead code that Phase 40 has to reconcile.
- **Silent redirect on unauthorized is the right UX.** A toast saying "you can't upload POs" to a read-only team member landing on the URL is noise — they got there by typing the URL or following a shared link, and the PO list is where they belong. Match the codebase's silent-redirect convention.

</specifics>

<deferred>
## Deferred Ideas

- **Entry point from the PO list page to `/upload`** — New button, dropdown-menu replacing "Upload PO", or outright replacement of the single-PO dialog. Explicitly deferred (D-03, D-04) until Phase 40 ships the preview grid and UAT can compare flows. Re-scope during or after Phase 40.
- **Toast with inline `<a>` instead of sonner `action` prop** — The choice between `toast.error(msg, { action })` and `toast.error(<>msg <a href>link</a></>)` is Claude's discretion at execute time (D-09). If the current `@kit/ui/sonner` wrapper lacks `action` support, fall back to the inline anchor form; otherwise prefer `action` for cleaner semantics.
- **Separate visible "Browse" button vs clickable-dropzone-only** — Spec SC #1 names a browse button. Claude picks whether that's a standalone `<Button>` below the dropzone or the dropzone itself triggering the file picker on click. Both meet SC #1; picking the visible-button path is more explicit for discoverability.
- **Instructions / column-reference panel on the upload page** — YAGNI for Phase 36 (D-05); the Phase 34 template itself carries Instructions + Legend sheets. Revisit only if UAT reveals users landing on `/upload` are confused about what file to drop.
- **Realtime progress indicator during future `parsePoUpload()` call** — Phase 40 concern; Phase 36 has nothing to show progress for (parser not wired).
- **Analytics event on valid-file-drop** — Would be useful to measure funnel (drop rate vs successful upload rate) in TRZ-13 telemetry. Deferred: no analytics scaffolding in this feature yet; Phase 35's deferred "analytics on template-download click" is the same decision surface. Batch with that.
- **Supporting `.xls` legacy files** — Explicitly tightened out (D-08). The parser uses exceljs which reads `.xlsx` (Office Open XML). `.xls` (binary BIFF) is a different format and would need a second parser path. Not worth the scope for Lovisa's template-driven flow. Revisit only if a customer insists on `.xls`.
- **Supporting multi-file batch upload** — D-11 rejects. The current mental model is "one .xlsx contains N POs", not "N .xlsx files each contain M POs". If batch-of-files becomes a need, revisit as a separate feature.

</deferred>

---

*Phase: 36-upload-page-route-empty-dropzone*
*Context gathered: 2026-04-23*
