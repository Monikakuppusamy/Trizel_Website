# Phase 35: "Download Template" Button on PO List - Discussion Log

> **Audit trail only.** Do not use as input to planning, research, or execution agents.
> Decisions are captured in CONTEXT.md — this log preserves the alternatives considered.

**Date:** 2026-04-23
**Phase:** 35-download-template-button-on-po-list
**Areas discussed:** Component structure, Permission gating, Empty-state layout, Empty-state affordance strategy

---

## Gray area selection

| Option | Description | Selected |
|--------|-------------|----------|
| Component structure | Extract shared `<DownloadTemplateButton accountSlug={...}/>` vs inline the button in both files | ✓ |
| Permission gating | Gate behind `canUpload` vs no gate (team membership only) | ✓ |
| Empty-state layout | Centered 2-button row vs stacked vs smaller affordance for Download Template | ✓ |
| Empty-state affordance strategy | Download Template primary / Upload PO secondary on empty state, vs keep Upload PO primary | ✓ |

**User's choice:** All 4

---

## Component structure

**Options considered:**
- Shared `<DownloadTemplateButton accountSlug={...}/>` component in `_components/`
- Inline `<Button asChild><a download></a></Button>` in both `po-list-client.tsx` and `po-empty-state.tsx`
- Utility that returns JSX from a shared helper file

**User's choice:** Shared `<DownloadTemplateButton accountSlug={...}/>` component. Thread `accountSlug` through `PoEmptyState`'s existing `onUpload` pattern extended with a new `accountSlug` prop.

**Notes:** DRY — a single place to update the route URL, label, icon, or variant if the spec changes. Co-located with `po-empty-state.tsx` and `po-upload-dialog.tsx` under `_components/`. `accountSlug` passed as explicit prop, no `useParams()` inside the component.

---

## Permission gating

**Options considered:**
- Gate behind `canUpload` (same as Upload PO button — `purchase_orders.manage` permission)
- No permission gate — visible to all team members
- Custom new permission `purchase_orders.view_template`

**User's choice:** No permission gate — visible to all team members. Matches the Phase 34 route's own auth model (team membership only). Gating the button but not the route creates inconsistent posture.

**Notes:** Template contains no tenant data — it's a generic reference XLSX. Read-only team members benefit: they previously saw a dead-end empty state; now they see Download Template alone. Implementation implication: Download Template renders **outside** the `{canUpload && ...}` wrapper in the populated toolbar; same pattern in the empty state (always render Download Template, render Upload PO only when `onUpload` is defined).

---

## Empty-state layout

**Options considered:**
- Centered 2-button row, Download Template LEFT (outline), Upload PO RIGHT (primary)
- Stacked vertically — Upload PO on top, Download Template below as a smaller link
- Download Template as a text link below the helper copy, Upload PO as the only button
- Inline text link "Need the template? Download it" above the Upload PO button

**User's choice:** Centered 2-button row, Download Template LEFT (outline/secondary variant), Upload PO RIGHT (primary). Narrative order: download → fill → upload.

**Notes:** Replaces the single `<Button className="mt-4">` with `<div className="mt-4 flex items-center justify-center gap-2">` wrapping both buttons.

---

## Empty-state affordance strategy

**Options considered:**
- Keep Upload PO primary, Download Template secondary (visual hierarchy = intent frequency)
- Flip to Download Template primary on empty state (argument: user can't upload if they haven't downloaded the template yet)
- Both equally weighted (two primary buttons)

**User's choice:** Keep Upload PO primary, Download Template secondary. Visual hierarchy = intent frequency. New users may already have a template from a teammate.

**Notes:** Matches spec SC#2 ("Upload PO button remains the visually dominant CTA"). Aligns with the outline variant requirement on the Download Template button.

---

## Claude's Discretion

- Exact wording of JSDoc/comments on `DownloadTemplateButton` — kept minimal per CLAUDE.md "write no comments unless WHY is non-obvious".
- Memoization of the href string — not needed; cheap template literal, rare rerenders.
- Small flex/gap tuning (e.g. `gap-2` vs `gap-3`) — match sibling toolbars.
- TypeScript prop shape — `{ accountSlug: string }`, no optional overrides in v1 (YAGNI).
- Whether `PoEmptyState`'s new `accountSlug` prop is required vs defaulted — required; parent always knows.

## Deferred Ideas

- i18n wrapping for "Download Template" — neighbor labels are hardcoded; batch an i18n pass later.
- Tooltip on hover explaining what the template is — self-explanatory label; add if UAT reveals confusion.
- Analytics event on click — no analytics scaffolding in the feature yet; wider decision.
- "Download sample filled-in PO" button — new capability, separate curated fixture needed.
