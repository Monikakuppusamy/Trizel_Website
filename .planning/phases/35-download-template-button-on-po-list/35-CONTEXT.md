# Phase 35: "Download Template" Button on PO List - Context

**Gathered:** 2026-04-23
**Status:** Ready for planning

<domain>
## Phase Boundary

Render a secondary outline "Download Template" button immediately to the left of the existing primary "Upload PO" button on the PO list page (`/home/[account]/purchase-orders`) in **both** the empty state (no POs yet) and the populated state (one or more POs). The button is a native anchor (`<a href download>`) pointing at the Phase 34 route `/home/[account]/purchase-orders/download-template`, so clicking it triggers a direct browser download of `PO_Upload_Template_v1.xlsx` with no client-side fetch indirection.

Files touched:
- `apps/web/app/home/[account]/purchase-orders/_components/download-template-button.tsx` (new — shared component)
- `apps/web/app/home/[account]/purchase-orders/_components/po-list-client.tsx` (edit — populated-state toolbar)
- `apps/web/app/home/[account]/purchase-orders/_components/po-empty-state.tsx` (edit — empty-state layout + new `accountSlug` prop)

Out of scope for Phase 35:
- Any changes to the template-generation route or generator (Phase 34 locked)
- The upload page `/purchase-orders/upload` and its dropzone (Phase 36)
- Parser, validator, grouper, save action (Phases 37–41)
- Styling or content changes to the existing single-PO `po-upload-dialog.tsx` (that dialog is the target of the primary "Upload PO" button in both states and is unchanged by this phase)

</domain>

<decisions>
## Implementation Decisions

### Component structure
- **D-01:** Extract a shared `<DownloadTemplateButton accountSlug={...} />` component at `apps/web/app/home/[account]/purchase-orders/_components/download-template-button.tsx`. Both `po-list-client.tsx` (populated state) and `po-empty-state.tsx` (empty state) render it. Co-located with the other PO-list components so it lives alongside `po-empty-state.tsx` and `po-upload-dialog.tsx`, not in a generic UI package.
- **D-02:** `accountSlug` is passed as an explicit prop — no `useParams()` inside the button component. `PoListClient` already receives `accountSlug` as a prop from the page; `PoEmptyState` gains a new `accountSlug: string` prop, threaded through alongside the existing `onUpload?: () => void` callback. Explicit props keep the component testable in isolation and match the codebase's convention of passing slugs as props rather than pulling from router context.
- **D-03:** The button renders as `<Button variant="outline" size="sm" asChild><a href={`/home/${accountSlug}/purchase-orders/download-template`} download><Download className="mr-2 h-4 w-4" /> Download Template</a></Button>` — mirrors the spec JSX verbatim. Uses the lucide `Download` icon (not `DownloadIcon` — that's illustrative in the spec; the actual lucide-react export is `Download`). Hardcoded "Download Template" label matches the hardcoded "Upload PO" label convention in the same files (no i18n pass in this phase).

### Permission gating
- **D-04:** No permission gate on the button. Visible to every team member of the account. Matches the Phase 34 route's own auth model (team membership via `has_role_on_account`, not `purchase_orders.manage`). Gating the button while leaving the route ungated would be inconsistent, and the template itself contains no tenant data — it's a generic reference XLSX. Downloading is harmless for read-only members.
- **D-05:** In the populated-state toolbar (`po-list-client.tsx`), `<DownloadTemplateButton />` renders **outside** the existing `{canUpload && ...}` conditional wrapping "Upload PO". Order: `[Download Template] [Upload PO]` for users with `canUpload`, `[Download Template]` alone for users without. Do NOT nest Download Template inside the `canUpload &&` — that would silently gate it.
- **D-06:** Same pattern in the empty state: `PoEmptyState` always renders `<DownloadTemplateButton />`, and renders the "Upload PO" button only when `onUpload` is defined (as today). Side effect: read-only team members who previously saw a dead-end empty state with zero buttons now see the Download Template button alone. This is a small UX improvement, not a regression — confirm during UAT.

### Layout
- **D-07:** Populated-state toolbar (`po-list-client.tsx` lines ~94–120): replace the existing trailing `<Button>...Upload PO</Button>` with a flex row containing Download Template + Upload PO. Structure:
  ```tsx
  <div className="flex items-center gap-2">
    <DownloadTemplateButton accountSlug={accountSlug} />
    {canUpload && (
      <Button onClick={() => setUploadOpen(true)} data-test="upload-po-btn">...</Button>
    )}
  </div>
  ```
  The outer `<div className="flex-1" />` spacer above this block stays — pushes the pair to the right edge of the toolbar.
- **D-08:** Empty state (`po-empty-state.tsx`): replace the single `<Button className="mt-4">` with a centered 2-button row. Structure:
  ```tsx
  <div className="mt-4 flex items-center justify-center gap-2">
    <DownloadTemplateButton accountSlug={accountSlug} />
    {onUpload && (
      <Button onClick={onUpload} data-test="empty-state-upload-btn">...</Button>
    )}
  </div>
  ```
  Preserves narrative order download → fill → upload. "Upload PO" stays primary variant; "Download Template" is outline/secondary. Visual hierarchy communicates that Upload is the main action — new users often already have a template file from a teammate.

### Testing attributes
- **D-09:** `DownloadTemplateButton` anchor carries `data-test="download-template-btn"`. Mirrors the existing `data-test="upload-po-btn"` / `data-test="empty-state-upload-btn"` convention on the sibling buttons. Consistent naming lets Playwright target both states with the same selector since the button is identical in both.

### Claude's Discretion
- Exact wording of the component file's JSDoc/comments (if any) — keep minimal per project CLAUDE.md guidance.
- Whether to memoize the href via `useMemo` — not needed; string template is cheap and the component rerenders rarely.
- Small flex/gap tuning in the empty-state layout (`gap-2` vs `gap-3`) — Claude picks whatever matches sibling toolbars visually.
- TypeScript prop shape for `DownloadTemplateButtonProps` — `{ accountSlug: string }`, no optional `className`/`variant` overrides in v1 (YAGNI — extract when a second use site actually needs a variant).
- Whether `PoEmptyState`'s new `accountSlug` prop is required or defaulted — default to required (no fallback); the parent always knows the slug.

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Milestone spec (primary)
- `.planning/GSD_TRZ13_MultiPO_Upload.md` §Phase 3 (lines 209–236) — exact JSX snippet, pass criteria, 15-min scope budget.

### Roadmap + requirements
- `.planning/ROADMAP.md` §Phase 35 (lines 158–171) — 4 success criteria, outline-variant requirement, dual-state visibility.
- `.planning/REQUIREMENTS.md` §TPLT-01 — "User can download a PO upload template by clicking a 'Download Template' button shown next to the existing 'Upload PO' button on the PO list page (visible in both empty state and populated state)."

### Upstream (Phase 34 — consumed by this phase)
- `.planning/phases/34-template-download-server-action-route/34-CONTEXT.md` — locked decisions: route URL, filename, anchor-based download requirement, membership-only auth model.
- `apps/web/app/home/[account]/purchase-orders/download-template/route.ts` — the GET handler the button points at. Read to confirm URL path + auth behavior (403 for non-members, 200 with XLSX bytes for members).

### Edit targets
- `apps/web/app/home/[account]/purchase-orders/_components/po-list-client.tsx` §lines 113–120 — the existing "Upload PO" button in the populated-state toolbar. Download Template inserts immediately before it.
- `apps/web/app/home/[account]/purchase-orders/_components/po-empty-state.tsx` — the existing "Upload PO" button in the empty state. Gains a new `accountSlug` prop and a 2-button flex row.
- `apps/web/app/home/[account]/purchase-orders/page.tsx` §lines 48–54 — confirms `accountSlug` is already in scope at `PoListClient` props; no page-level change needed.

### Pattern to mirror
- No existing "download template" button in the codebase to mirror structurally. The nearest analogue is the `Button` + `asChild` + anchor pattern used in `@kit/ui/button` docs — render a `<Button asChild>` wrapping a native `<a>` when the action is a navigation/download rather than a JS handler.
- Icon sizing: `className="mr-2 h-4 w-4"` (matches existing `Upload` icon usage in `po-list-client.tsx` line 116 and `po-empty-state.tsx` line 22).

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- **`Button` from `@kit/ui/button`** with `asChild` prop — already used extensively; wraps a native `<a>` without losing Button styling. Exactly the right primitive for an anchor-based download.
- **`lucide-react` `Download` icon** — already available as a peer of `Upload` (imported in `po-list-client.tsx:5`) and `FileSpreadsheet` (imported in `po-empty-state.tsx:3`). No new icon dependency.
- **`accountSlug` prop threading** — `PoListClient` already receives `accountSlug` from the server component at `page.tsx:50`. Only `PoEmptyState` needs a new prop.

### Established Patterns
- **Hardcoded button labels** in the PO feature ("Upload PO", "Clear filters", "No purchase orders yet"). No `<Trans>` wrapping in this slice of the app — keeps parity with neighbors.
- **`data-test` attributes** on every interactive element (`po-search-input`, `upload-po-btn`, `empty-state-upload-btn`, `po-empty-state`). Playwright e2e tests target these.
- **`_components/` co-location** — feature-scoped components live inside the route folder, not in a shared package. `DownloadTemplateButton` follows this.
- **`import 'server-only'`** applies to `_lib/server/` modules, NOT to `_components/`. The new component is a client component (no `'use client'` needed unless it uses hooks — it doesn't, so a plain functional export works; but the files that import it are already `'use client'`, so a server-safe component is fine either way).

### Integration Points
- **Upstream:** The Phase 34 route already serves at the exact URL `/home/[account]/purchase-orders/download-template`. No new server code.
- **Consumer:** Phase 36 (upload page) is parallel and does not depend on this phase — it lands independently at a different route.
- **Permission signal:** `canUpload` is computed once in `page.tsx` and passed only to `PoListClient`. `PoEmptyState` receives the already-bound `onUpload` callback (presence = permission). This phase preserves that split — Download Template is ungated, so no new permission signal threads through.

</code_context>

<specifics>
## Specific Ideas

- **Narrative order in empty state is download → upload** — "Download Template" is visually left of "Upload PO" because the user journey is download-the-template-first-then-upload-a-filled-one. The outline variant on Download Template subordinates it to Upload PO as the dominant CTA without hiding it.
- **Read-only team members should not be a dead-end** — Today, a user with team membership but no `purchase_orders.manage` permission sees an empty PO list with zero action affordances. After this phase, they see Download Template alone. Treat that as intentional: they can at least inspect what the import format looks like, even if they can't upload.
- **Anchor-based download is non-negotiable** — Phase 34 already ships real XLSX bytes, so a native `<a href download>` works in every browser including no-JS scenarios. Do NOT introduce a `fetch() → blob → createObjectURL` indirection; that violates Phase 35 SC#4 and adds failure modes the phase deliberately avoids.
- **Button must mirror v1 template's download experience visually** — The spec is prescriptive on variant (`outline`), size (`sm`), icon (download), and positioning (left of Upload PO). Treat the spec JSX as the style spec; implementation should read 1:1 against it.

</specifics>

<deferred>
## Deferred Ideas

- **i18n wrapping for "Download Template"** — Not in scope for this phase; neighbor labels are hardcoded. If/when the PO feature gets an i18n pass, lift all labels together rather than one-offing this one.
- **Tooltip on hover explaining what the template is** — Considered for discoverability. Deferred: the label "Download Template" plus the download icon is self-explanatory, and there's no existing tooltip pattern in this feature. Add if UAT reveals confusion.
- **Analytics event on click** — Would be useful to measure template-download rate vs upload-success rate in TRZ-13 telemetry. Deferred: no analytics scaffolding in this feature yet; adding here would be a larger pattern decision. Revisit when the TRZ-13 metrics dashboard is scoped.
- **"Download sample filled-in PO" button** — Would help users see a real-world example, not just a blank template. Deferred: new capability, would need a separate curated fixture, and the Instructions sheet in the Phase 34 template already covers how to fill it.

</deferred>

---

*Phase: 35-download-template-button-on-po-list*
*Context gathered: 2026-04-23*
