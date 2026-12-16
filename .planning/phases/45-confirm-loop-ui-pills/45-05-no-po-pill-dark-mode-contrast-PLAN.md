---
phase: 45-confirm-loop-ui-pills
plan: 05
type: execute
wave: 2
depends_on: [45-04]
gap_closure: true
files_modified:
  - apps/web/app/home/[account]/shipments/_components/po-link-status-pill.tsx
autonomous: true
requirements: [POOPT-PILL-02, POOPT-PILL-03]
provides:
  - po-link-status-pill.dark_mode_contrast_legible
affects:
  - apps/web/app/home/[account]/shipments/_components/po-link-status-pill.tsx
threat_flags: []
must_haves:
  truths:
    - "The 'No PO' grey pill renders with WCAG-AA-acceptable contrast in both light and dark mode across all surfaces it appears on (shipment list table, shipment detail header, upload preview row table)."
    - "Light-mode rendering of the 'No PO' pill is unchanged or improved; the amber 'Unmatched' pill is untouched."
    - "Existing data-test selectors (po-link-pill-no-po, po-link-pill-unmatched) are preserved so 45-03 / future E2E coverage is regression-free."
  artifacts:
    - path: "apps/web/app/home/[account]/shipments/_components/po-link-status-pill.tsx"
      provides: "no_po Badge switched from variant='secondary' to variant='outline' with semantic token classes (bg-muted text-foreground border-border) so it remains legible on dark theme card surfaces. Unmatched branch unchanged."
  key_links:
    - from: "po-link-status-pill.tsx :: no_po branch (line 23)"
      to: "packages/ui/src/shadcn/badge.tsx :: outline variant (line 15) — text-foreground border-border"
      via: "variant swap + explicit bg-muted className for fill so the pill reads as a 'chip' rather than ghost text on busy table backgrounds"
---

<objective>
Close the Phase 45 minor visual gap logged against UAT Test 1: the 'No PO' grey pill (PoLinkStatusPill no_po branch, Badge variant='secondary') has insufficient contrast in dark mode — the text is barely readable on dark theme card surfaces. Light mode is fine; the amber 'Unmatched' pill is fine.

Purpose: Restore legibility on dark theme so Phase 45 can close cleanly with all six render surfaces (45-03 list/detail + 45-04 upload preview) passing visual UAT.
Output: A single-file patch to `po-link-status-pill.tsx`. No data, type, or render-site changes — every consumer of `PoLinkStatusPill` stays byte-identical.
</objective>

<execution_context>
@$HOME/.claude/get-shit-done/workflows/execute-plan.md
@$HOME/.claude/get-shit-done/templates/summary.md
</execution_context>

<context>
@.planning/phases/45-confirm-loop-ui-pills/45-UAT.md
@.planning/phases/45-confirm-loop-ui-pills/45-04-SUMMARY.md
@apps/web/app/home/[account]/shipments/_components/po-link-status-pill.tsx
@packages/ui/src/shadcn/badge.tsx

<interfaces>
<!-- Badge variants in scope. The 'secondary' variant maps to bg-secondary/text-secondary-foreground
     which can land too close to the card surface tokens in the dark theme. The 'outline' variant
     maps to text-foreground/border-border with a transparent background — combine with an explicit
     bg-muted to render as a legible chip on both themes. -->

From packages/ui/src/shadcn/badge.tsx (lines 11–19):

```tsx
variant: {
  default: 'bg-primary text-primary-foreground border-transparent',
  secondary: 'bg-secondary text-secondary-foreground border-transparent',  // <-- current no_po (low contrast on dark)
  destructive: 'text-destructive border-destructive bg-destructive/10',
  outline: 'text-foreground border-border',                                 // <-- target for no_po
  success: 'border-green-500/50 text-green-600 dark:text-green-400 bg-green-500/10',
  warning: 'border-orange-500/50 text-orange-600 dark:text-orange-400 bg-orange-500/10',
  info: 'border-blue-500/50 text-blue-600 dark:text-blue-400 bg-blue-500/10',
},
```

Current consumers of `PoLinkStatusPill` (verified during 45-03 / 45-04 — all pass `status` and `rawPoReference` props only; no className override on the no_po branch):
- `apps/web/app/home/[account]/shipments/_components/shipment-table.tsx` (list PO column)
- `apps/web/app/home/[account]/shipments/[shipmentId]/_components/shipment-detail-header.tsx` (detail header card)
- `apps/web/app/home/[account]/shipments/_components/upload-template-page.tsx` (upload preview PO Link column — added in 45-04)
</interfaces>
</context>

<tasks>

<task type="auto" tdd="false">
  <name>Task 1: Switch no_po Badge to outline variant with bg-muted for dark-mode legibility</name>
  <files>apps/web/app/home/[account]/shipments/_components/po-link-status-pill.tsx</files>
  <behavior>
    - The `no_po` branch (currently `<Badge variant="secondary" ...>` at lines 22–30) renders with `variant="outline"` and an explicit `bg-muted` className, producing a chip with: `text-foreground border-border bg-muted` — semantic tokens that auto-resolve to legible foreground/background pairs in both light and dark themes.
    - The `className` prop continues to compose via `cn()` so callers can still extend styles.
    - The `data-test="po-link-pill-no-po"` attribute is preserved verbatim.
    - The `unmatched` branch (lines 33–45) is byte-identical post-edit. The `matched` early return (line 19) is unchanged.
  </behavior>
  <action>
    Open `apps/web/app/home/[account]/shipments/_components/po-link-status-pill.tsx` and apply these edits:

    1. **Add `cn` import** at the top (after the `Badge` import, line 3):
       ```ts
       import { cn } from '@kit/ui/utils';
       ```
       (Per `packages/ui/AGENTS.md`, always use `@kit/ui/utils` for `cn`. Required because we now compose semantic tokens with the optional `className` prop.)

    2. **Replace the `no_po` branch (lines 21–31)**:
       ```tsx
       if (status === 'no_po') {
         return (
           <Badge
             variant="outline"
             className={cn('bg-muted text-foreground', className)}
             data-test="po-link-pill-no-po"
           >
             No PO
           </Badge>
         );
       }
       ```
       Rationale: `variant="outline"` gives `text-foreground border-border` (semantic tokens that resolve to legible pairs on both themes). Adding `bg-muted` fills the chip with the muted surface token so it reads as a distinct pill rather than a ghost outline on busy table backgrounds. `text-foreground` is redundant with the variant default but kept explicit so a reader sees the contrast contract at the call site.

    3. **Do NOT modify the `unmatched` branch** (lines 33–45) — `variant="warning"` already includes `dark:text-orange-400` and renders correctly per the user's UAT report.

    4. **Do NOT touch any other file** — `shipment-table.tsx`, `shipment-detail-header.tsx`, `upload-template-page.tsx`, `badge.tsx`, and the seed/test fixtures stay untouched. Every consumer's call site is unchanged because the prop signature (`status`, `rawPoReference`, `className`) is preserved.

    Commit message:
    `fix(45-05): restore no_po pill dark-mode contrast via outline+bg-muted`
  </action>
  <verify>
    <automated>
    cd /Users/vjvihsy/claude-projects/trizel-ai &amp;&amp; \
    F=apps/web/app/home/\[account\]/shipments/_components/po-link-status-pill.tsx &amp;&amp; \
    echo "--- cn imported from @kit/ui/utils ---" &amp;&amp; \
    grep -c "from '@kit/ui/utils'" "$F" &amp;&amp; \
    echo "--- secondary variant gone from no_po branch (must be 0) ---" &amp;&amp; \
    grep -c 'variant="secondary"' "$F" &amp;&amp; \
    echo "--- outline variant present ---" &amp;&amp; \
    grep -c 'variant="outline"' "$F" &amp;&amp; \
    echo "--- bg-muted + text-foreground composed ---" &amp;&amp; \
    grep -c "bg-muted text-foreground" "$F" &amp;&amp; \
    echo "--- data-test selector preserved ---" &amp;&amp; \
    grep -c 'data-test="po-link-pill-no-po"' "$F" &amp;&amp; \
    echo "--- unmatched branch untouched (warning variant present) ---" &amp;&amp; \
    grep -c 'variant="warning"' "$F" &amp;&amp; \
    echo "--- typecheck ---" &amp;&amp; \
    pnpm --filter web typecheck 2>&amp;1 | tail -5
    </automated>

    Expected counts:
    - `from '@kit/ui/utils'`: 1
    - `variant="secondary"`: **0** (must be gone)
    - `variant="outline"`: 1
    - `bg-muted text-foreground`: 1
    - `data-test="po-link-pill-no-po"`: 1
    - `variant="warning"`: 1 (unmatched branch unchanged)
    - typecheck: zero new errors in `po-link-status-pill.tsx` (pre-existing unrelated errors per 45-04 SUMMARY are out of scope).

    Visual sanity (manual, after merge):
    - In dark mode: 'No PO' pill text legible against shipment list rows, detail header card, and upload preview row table.
    - In light mode: 'No PO' pill still renders as a clear grey chip, no regression vs pre-fix.
    - Amber 'Unmatched LOV-...' pill: unchanged.
  </verify>
  <done>
    - All grep counts match.
    - Typecheck passes (zero new errors).
    - Manual visual confirmation in dark mode that the 'No PO' pill text is legible on all three surfaces (list, detail, upload preview).
    - Light-mode rendering unchanged or improved.
    - No edits to any file other than `po-link-status-pill.tsx`.
  </done>
</task>

</tasks>

<threat_model>
## Trust Boundaries
None changed. Pure presentational change in a leaf client component with no data flow, prop, or contract change.

## STRIDE Threat Register
| Threat ID | Category | Component | Disposition | Mitigation Plan |
|-----------|----------|-----------|-------------|-----------------|
| T-45-05-01 | I (Information disclosure) | PoLinkStatusPill rendering | accept | No new data surfaced. The pill text ('No PO') is a constant string; `rawPoReference` is unchanged in this plan and remains user-supplied CSV cell text the same user uploaded. |
| T-45-05-02 | T (Tampering) | className prop | accept | `className` was already accepted and composed; no new attack surface. Tailwind class strings are static literals — no template injection. |
</threat_model>

<verification>
## Regression Surface
Every existing consumer of `PoLinkStatusPill` (shipment-table, shipment-detail-header, upload-template-page) must render byte-identically except for the visual treatment of the no_po pill. The prop signature is unchanged.

```bash
cd /Users/vjvihsy/claude-projects/trizel-ai
# Phase 45-02 vitest baseline (server-side, unaffected, but smoke-check)
pnpm --filter web vitest run upload-actions.po-optional
pnpm --filter web vitest run upload-actions.upsert
```
Expected: 18/18 + 9/9 still green (this plan touches no server code, but ratchets the 45-04 baseline).

## Manual Visual UAT
Re-run UAT Test 1 dark-mode pill check:
1. Toggle to dark mode.
2. Open Shipments list → confirm 'No PO' rows show a legible grey chip with readable text.
3. Open a no_po shipment detail page → confirm the header pill is legible.
4. Re-upload the no_po/unmatched fixture CSV → confirm the upload preview row table 'No PO' pill in the PO Link column is legible.
5. Toggle to light mode → confirm no regression.

## Compile-time Verification
```bash
pnpm --filter web typecheck
```
Expected: zero new errors in `po-link-status-pill.tsx`. The added `cn` import is the only new symbol.
</verification>

<success_criteria>
- All grep checks in the task `<verify>` block pass with exact expected counts.
- `pnpm --filter web typecheck` passes (no new errors in modified files).
- `pnpm --filter web vitest run upload-actions.po-optional` and `upload-actions.upsert` remain at 18/18 + 9/9 green.
- Manual dark-mode visual UAT confirms the 'No PO' pill is legible on all three render surfaces.
- Light-mode 'No PO' rendering unchanged or improved (no regression).
- Amber 'Unmatched' pill rendering byte-identical (variant='warning' branch untouched).
- Only `po-link-status-pill.tsx` is modified.
</success_criteria>

<output>
After completion, create `.planning/phases/45-confirm-loop-ui-pills/45-05-SUMMARY.md` documenting:
- The single commit SHA.
- Grep-acceptance results table.
- Typecheck + vitest regression run results.
- Confirmation that no other files were modified.
- Note that the dark-mode contrast gap from 45-UAT.md (Test 1, severity: minor) is closed; UAT Test 1 'issues' counter can drop to 1 (the original blocker line) once the user re-confirms visually.
</output>
