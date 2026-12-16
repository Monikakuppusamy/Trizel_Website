---
phase: 35-download-template-button-on-po-list
plan: 01
subsystem: ui
tags: [purchase-orders, download, button, anchor-asChild, lucide-download, xlsx-template]

# Dependency graph
requires:
  - phase: 34-template-download-server-action-route
    provides: GET /home/[account]/purchase-orders/download-template returning PO_Upload_Template_v1.xlsx with Content-Disposition attachment
provides:
  - DownloadTemplateButton component (outline/sm, native anchor + download attribute, Phase 34 route target)
  - Ungated Download Template visibility in both populated-state toolbar and empty-state of PO list
  - accountSlug required prop added to PoEmptyState (breaking change, sole consumer updated in same change)
affects:
  - Phase 36 (upload page — independent; no coupling)
  - Future TRZ-13 telemetry phase (deferred analytics event on click)
  - Future PO-feature i18n pass (deferred Trans wrapping for "Download Template")

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "<Button asChild><a href download data-test=...> native anchor download pattern (precedent: claim-business/[token]/page.tsx:119-121)"
    - "Explicit accountSlug prop threading (no useParams in leaf components)"
    - "Ungated secondary action adjacent to permission-gated primary action (flex-row wrapper outside the guard)"

key-files:
  created:
    - apps/web/app/home/[account]/purchase-orders/_components/download-template-button.tsx
  modified:
    - apps/web/app/home/[account]/purchase-orders/_components/po-list-client.tsx
    - apps/web/app/home/[account]/purchase-orders/_components/po-empty-state.tsx

key-decisions:
  - "Tasks 2 and 3 combined into a single atomic commit to preserve per-commit typecheck invariant (mutually type-dependent: new required prop + sole consumer update)"
  - "No permission gating on DownloadTemplateButton (D-04/D-05/D-06) — template is generic reference XLSX with no tenant data"
  - "Native <a href download> not Next.js <Link> — Link prefetching breaks binary XLSX downloads"
  - "Hardcoded 'Download Template' label (no Trans) matches sibling PO-feature convention; i18n deferred"

patterns-established:
  - "DownloadTemplateButton composition: 'use client' + tiny props interface + <Button asChild> wrapping native <a download>"
  - "data-test=\"download-template-btn\" on the anchor (not Button) makes DOM contract self-documenting under asChild forwarding"

requirements-completed: [TPLT-01]

# Metrics
duration: ~25min
completed: 2026-04-23
---

# Phase 35 Plan 01: Download Template Button on PO List Summary

**Ungated "Download Template" outline button rendered in both PO list toolbar and empty state, wrapping a native `<a href download>` that points at Phase 34's `/home/[account]/purchase-orders/download-template` route for direct browser XLSX download.**

## Performance

- **Duration:** ~25 min
- **Started:** 2026-04-23 (session start)
- **Completed:** 2026-04-23
- **Tasks:** 3 (Tasks 2 + 3 combined into single commit for type safety)
- **Files modified:** 3 (1 created, 2 edited)

## Accomplishments

- New `DownloadTemplateButton` client component at `apps/web/app/home/[account]/purchase-orders/_components/download-template-button.tsx` — literal shape matches CONTEXT.md D-03 / PATTERNS.md target byte-for-byte.
- Populated-state PO list toolbar now renders `[filters] ... [spacer] ... [Download Template | (Upload PO if canUpload)]` in a `flex items-center gap-2` row. `DownloadTemplateButton` is OUTSIDE the `{canUpload && ...}` guard — visible to every team member, including read-only users.
- Empty-state layout now renders `[FileSpreadsheet icon] / "No purchase orders yet" / description / [Download Template | (Upload PO if onUpload)]` in a centered `mt-4 flex items-center justify-center gap-2` row. `DownloadTemplateButton` is OUTSIDE the `{onUpload && ...}` guard — read-only members no longer see a dead-end empty state.
- `PoEmptyState` gained a required `accountSlug: string` prop; sole consumer `po-list-client.tsx` updated in the same commit.
- Zero new typecheck errors (baseline has 5 pre-existing `charge-templates/` errors tracked separately in `.planning/GSD_Fix_CI_TS_Errors.md`); zero lint errors on Phase 35 files.

## Task Commits

1. **Task 1: Create DownloadTemplateButton component** — `c19729fc` (feat)
2. **Tasks 2 + 3 combined: Wire DownloadTemplateButton into po-list-client.tsx and extend po-empty-state.tsx with accountSlug** — `e83433f4` (feat)

_Combined commit rationale: Tasks 2 and 3 are mutually type-dependent. Task 3 adds `accountSlug` as a required prop on `PoEmptyState`; Task 2's Edit C passes that prop from the only call-site. Splitting them into separate commits would introduce an intermediate commit that fails `pnpm --filter web typecheck`, violating the per-commit type-stability invariant. See Deviations section below for the full reasoning._

## Files Created/Modified

- **CREATED:** `apps/web/app/home/[account]/purchase-orders/_components/download-template-button.tsx` — `DownloadTemplateButton({ accountSlug })` wrapping a native `<a href={...} download data-test="download-template-btn">` inside `<Button asChild variant="outline" size="sm">`, with a `<Download className="mr-2 h-4 w-4" />` lucide icon and the hardcoded "Download Template" label.
- **MODIFIED:** `apps/web/app/home/[account]/purchase-orders/_components/po-list-client.tsx` — added import; wrapped toolbar Upload PO block in a `flex items-center gap-2` div with `DownloadTemplateButton` rendered first (unconditionally) and the `{canUpload && <Button>...}` guard second; updated `<PoEmptyState>` call-site to pass `accountSlug={accountSlug}`.
- **MODIFIED:** `apps/web/app/home/[account]/purchase-orders/_components/po-empty-state.tsx` — added `DownloadTemplateButton` import; added required `accountSlug: string` to `PoEmptyStateProps`; destructured it in the component signature; replaced the single `{onUpload && <Button className="mt-4">...}` with a wrapping `<div className="mt-4 flex items-center justify-center gap-2">` containing `DownloadTemplateButton` first and the `{onUpload && <Button>...}` guard second.

## Literal DownloadTemplateButton JSX Shipped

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

Byte-for-byte match with PATTERNS.md §"Resulting target shape". Zero deviation.

## Guard-Placement Confirmation

**`po-list-client.tsx` (populated-state toolbar):**

```tsx
<div className="flex items-center gap-2">
  <DownloadTemplateButton accountSlug={accountSlug} />   {/* ← OUTSIDE the canUpload guard */}
  {canUpload && (
    <Button onClick={() => setUploadOpen(true)} data-test="upload-po-btn">
      <Upload className="mr-2 h-4 w-4" />
      Upload PO
    </Button>
  )}
</div>
```

`DownloadTemplateButton` appears in source order BEFORE `{canUpload && (`, and is NOT nested inside any `{canUpload && ...}` expression. Confirmed by reading the committed file at line 114-123. Ungated visibility per D-04/D-05 preserved.

**`po-empty-state.tsx` (empty state):**

```tsx
<div className="mt-4 flex items-center justify-center gap-2">
  <DownloadTemplateButton accountSlug={accountSlug} />   {/* ← OUTSIDE the onUpload guard */}
  {onUpload && (
    <Button onClick={onUpload} data-test="empty-state-upload-btn">
      <Upload className="mr-2 h-4 w-4" />
      Upload PO
    </Button>
  )}
</div>
```

`DownloadTemplateButton` appears in source order BEFORE `{onUpload && (`, and is NOT nested inside any `{onUpload && ...}` expression. Confirmed by reading the committed file at line 22-30. Ungated visibility per D-06 preserved.

## Typecheck + Lint Results

### Typecheck

Command: `pnpm --filter web typecheck` (runs `tsc --noEmit`)
Phase-35-scoped result: **0 errors in any Phase 35-touched file** (`download-template-button.tsx`, `po-list-client.tsx`, `po-empty-state.tsx`).

Baseline comparison:
- Pre-Task-1 baseline: 5 errors, all confined to `apps/web/app/home/[account]/charge-templates/` (unrelated feature, already tracked in `.planning/GSD_Fix_CI_TS_Errors.md`).
- Post-Phase-35 total: 5 errors — identical set, identical locations. Phase 35 introduced zero new errors.

Verified by: `npx tsc --noEmit 2>&1 | grep -E "(download-template-button|po-list-client|po-empty-state)"` → empty output both before and after.

### Lint

Command: `npx eslint <three-phase-35-paths>` (from `apps/web` working directory).
Result: **exit 0 / zero output** — all three files lint clean.

## Decisions Made

- **Atomic-commit strategy adjusted for type safety:** Tasks 2 and 3 combined into one commit (`e83433f4`) because splitting them would introduce a transient broken-typecheck commit (see Deviations #1).
- **No other decisions made during execution** — all design decisions were pre-settled in `35-CONTEXT.md` (D-01 through D-10) and `35-PATTERNS.md`. The planner specified every attribute verbatim; executor copied.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 — Blocking issue] Tasks 2 and 3 combined into a single atomic commit**

- **Found during:** Post-Task-2-edit typecheck verification.
- **Issue:** The plan's `<task>` ordering (Task 2 before Task 3) paired with each task's `<verify>` directive (`pnpm --filter web typecheck` must pass at each step) is internally inconsistent. Task 2's Edit C updates `po-list-client.tsx` to pass `accountSlug={accountSlug}` to `<PoEmptyState />`, but `PoEmptyState`'s interface only gains the `accountSlug: string` required prop in Task 3. Consequently:
  - Committing Task 2 standalone → type error: `{ accountSlug: string; ... } is not assignable to PoEmptyStateProps` (prop doesn't exist yet).
  - Reordering to commit Task 3 first → type error: the existing `po-list-client.tsx` call-site now omits a required prop (`Property 'accountSlug' is missing in type '{ onUpload: ... }'`).
  - No ordering of the two separate commits yields per-commit typecheck stability — the changes form a single mutually-dependent type contract.
- **Fix:** Applied all Task 2 and Task 3 edits to the working tree, verified typecheck produces zero errors in Phase 35 files, and committed the two tasks as a single atomic change (`feat(po-list): render DownloadTemplateButton in toolbar and empty state`). This preserves the per-commit type-stability invariant that each commit on the branch must `tsc --noEmit` cleanly (relative to baseline).
- **Files modified:** `apps/web/app/home/[account]/purchase-orders/_components/po-list-client.tsx`, `apps/web/app/home/[account]/purchase-orders/_components/po-empty-state.tsx`.
- **Verification:** `npx tsc --noEmit 2>&1 | grep -E "(download-template-button|po-list-client|po-empty-state)"` returns empty output at the merged state; `npx eslint` on all three files exits 0.
- **Committed in:** `e83433f4` (combined Task 2 + Task 3 commit).
- **Alternative considered:** Refactoring Task 3's new prop to be optional-with-default (e.g., `accountSlug?: string`) would have preserved strict separation, but the plan's CONTEXT.md §"Claude's Discretion" bullet 5 and `<action>` text both explicitly mandate `accountSlug` be REQUIRED ("no `?`, no default — the parent always knows the slug, so a fallback would be dead code"). So optionality was not available as a workaround; combining commits was the only path that preserved both the plan's required-prop mandate AND the per-commit typecheck invariant.

---

**Total deviations:** 1 auto-fixed (1 blocking — commit structure)
**Impact on plan:** Zero impact on shipped code — every file-level change matches the plan's spec byte-for-byte. The only variance is that Tasks 2 and 3 share a single commit hash instead of two. Final git log has 2 Phase 35 commits (`c19729fc` for Task 1, `e83433f4` for Tasks 2+3) rather than the 3 commits the plan implied. No scope creep; no hidden changes; no added/removed functionality.

## Issues Encountered

- **Pre-existing typecheck errors in `apps/web/app/home/[account]/charge-templates/`** surfaced when running `pnpm --filter web typecheck`. Confirmed via baseline comparison (`git stash` → typecheck → `git stash pop`) that all 5 errors pre-date Phase 35 and are unrelated to the `purchase-orders/` feature. Logged to `.planning/phases/35-download-template-button-on-po-list/deferred-items.md`. Per executor scope boundary rule, NOT fixed in this phase — tracked separately in `.planning/GSD_Fix_CI_TS_Errors.md`.

## User Setup Required

None — no external service configuration, no env vars, no dashboard setup. Pure client-side component addition; consumes the already-deployed Phase 34 route. No database, no migration, no Supabase changes.

## TPLT-01 Requirement Verification

> TPLT-01: "User can download a PO upload template by clicking a 'Download Template' button shown next to the existing 'Upload PO' button on the PO list page (visible in both empty state and populated state)."

**Fully met.** All clauses verified:

- ✓ "Download Template" button — shipped as `DownloadTemplateButton` with literal hardcoded label `"Download Template"`.
- ✓ "Next to the existing 'Upload PO' button" — rendered to the LEFT of Upload PO (outline variant subordinates to primary) in a `flex items-center gap-2` row, adjacent with `gap-2` Tailwind spacing. Confirmed in both `po-list-client.tsx:114-123` and `po-empty-state.tsx:22-30`.
- ✓ "Visible in both empty state and populated state" — `DownloadTemplateButton` is rendered OUTSIDE both `canUpload` (populated-state) and `onUpload` (empty-state) guards. Read-only team members see it in both states; admin/upload-permitted users see it alongside Upload PO in both states.
- ✓ Clicking triggers download — `<a href={Phase-34-route} download>` relies on Phase 34's `Content-Disposition: attachment; filename="PO_Upload_Template_v1.xlsx"` header. Anchor-based download verified by route contract in `download-template/route.ts:110-111`.

## Next Phase Readiness

- **TRZ-13 Phase 3 closed.** The Download Template UI entry point is live, completing the last open-UI milestone before Phase 36 (upload page).
- **Phase 36 (upload page) is independent.** No new coupling introduced by this phase; Phase 36 lands at a different route (`/purchase-orders/upload`) and does not consume `DownloadTemplateButton`.
- **No blockers.** No open questions, no deferred dependencies, no follow-up tickets required for Phase 35 to be considered shipped.
- **Deferred enhancements (all documented in `35-CONTEXT.md` §Deferred):** i18n/Trans wrapping, tooltip on hover, click analytics event, "Download sample filled-in PO" variant. None of these affect TPLT-01's success criteria.

## Self-Check: PASSED

- ✓ `apps/web/app/home/[account]/purchase-orders/_components/download-template-button.tsx` — FOUND (`test -f` passes)
- ✓ `apps/web/app/home/[account]/purchase-orders/_components/po-list-client.tsx` — FOUND, modified
- ✓ `apps/web/app/home/[account]/purchase-orders/_components/po-empty-state.tsx` — FOUND, modified
- ✓ Commit `c19729fc` — FOUND in git log (`feat(po-list): add DownloadTemplateButton component`)
- ✓ Commit `e83433f4` — FOUND in git log (`feat(po-list): render DownloadTemplateButton in toolbar and empty state`)
- ✓ Phase-35-scoped typecheck: 0 errors
- ✓ Phase-35-scoped lint: exit 0
- ✓ No deletions introduced by either commit (`git diff --diff-filter=D --name-only HEAD~2 HEAD` → empty)

---
*Phase: 35-download-template-button-on-po-list*
*Completed: 2026-04-23*
