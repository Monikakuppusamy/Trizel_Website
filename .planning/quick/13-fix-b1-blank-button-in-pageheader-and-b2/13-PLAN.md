---
phase: quick
plan: 13
type: execute
wave: 1
depends_on: []
files_modified:
  - packages/ui/src/makerkit/page.tsx
  - apps/web/app/home/[account]/shipments/[shipmentId]/_components/shipment-detail-header.tsx
autonomous: true
requirements: [B1, B2]

must_haves:
  truths:
    - "PageHeader renders no empty element when children prop is not provided"
    - "HBL detail header card has dark background matching MBL detail header"
    - "HBL header text is readable on dark background (white values, gray-500 labels)"
  artifacts:
    - path: "packages/ui/src/makerkit/page.tsx"
      provides: "Conditional children rendering in PageHeader"
      contains: "If condition"
    - path: "apps/web/app/home/[account]/shipments/[shipmentId]/_components/shipment-detail-header.tsx"
      provides: "Dark-styled HBL detail header card"
      contains: "bg-[#161616]"
  key_links:
    - from: "packages/ui/src/makerkit/page.tsx"
      to: "PageHeader consumers"
      via: "children prop conditional render"
      pattern: "condition.*children"
---

<objective>
Fix two UI bugs: B1 - remove blank button artifact in PageHeader when no children passed; B2 - add dark header styling to HBL detail view matching MBL pattern.

Purpose: Visual consistency across shipment detail views and clean PageHeader rendering.
Output: Two patched files with no downstream impact.
</objective>

<execution_context>
@/Users/vjvihsy/.claude/get-shit-done/workflows/execute-plan.md
@/Users/vjvihsy/.claude/get-shit-done/templates/summary.md
</execution_context>

<context>
@packages/ui/src/makerkit/page.tsx
@apps/web/app/home/[account]/shipments/[shipmentId]/_components/shipment-detail-header.tsx
</context>

<tasks>

<task type="auto">
  <name>Task 1: Fix B1 — Conditional children render in PageHeader</name>
  <files>packages/ui/src/makerkit/page.tsx</files>
  <action>
In the `PageHeader` component (line ~193), the `{children}` is rendered unconditionally inside the outer flex container. When no children are passed, this creates an empty element that appears as a blank button-like artifact.

Wrap the children render with a conditional check. Replace the bare `{children}` (line 193) with:

```tsx
{children ? (
  <div className={'flex items-center space-x-2'}>
    {children}
  </div>
) : null}
```

Note: The `If` component is already imported in this file and could be used, but since `children` can be `undefined` (not just falsy), a simple ternary is cleaner here. The wrapping div with flex+gap ensures proper spacing when children exist, matching the `PageHeaderActions` pattern already defined in the file.

Alternative simpler approach if the flex wrapper is not needed (children already come wrapped from callers like PageHeaderActions): just use `{children ?? null}` — but the key fix is ensuring no empty container div renders. Check how callers use it: if they always pass `<PageHeaderActions>`, then the simplest fix is:

```tsx
{children ? children : null}
```

This avoids double-wrapping. Use this simpler approach.
  </action>
  <verify>
    <automated>cd /Users/vjvihsy/claude-projects/trizel-ai && pnpm --filter @kit/ui typecheck 2>&1 | tail -5</automated>
  </verify>
  <done>PageHeader renders nothing on the right side when no children prop is provided. No visual blank button artifact.</done>
</task>

<task type="auto">
  <name>Task 2: Fix B2 — Add dark header styling to HBL detail</name>
  <files>apps/web/app/home/[account]/shipments/[shipmentId]/_components/shipment-detail-header.tsx</files>
  <action>
The HBL detail header uses a plain `<Card>` while the MBL detail header uses `<Card className="border-[#2a2a2a] bg-[#161616]">`. Apply matching dark styling:

1. Update the Card element (line 50) from:
   `<Card data-test="shipment-detail-header">`
   to:
   `<Card className="border-[#2a2a2a] bg-[#161616]" data-test="shipment-detail-header">`

2. Update label text colors — change all `text-muted-foreground` on label `<p>` tags (the uppercase tracking-wide ones like "PO Number", "Shipment #", "Origin Port", etc.) to `text-gray-500`. These are the `text-xs font-medium uppercase tracking-wide` paragraphs.

3. Update value text colors — change value `<p>` tags to use `text-white` for readability on the dark background. This includes:
   - PO number (text-2xl font-bold) -> add `text-white`
   - Shipment number value -> add `text-white`
   - Origin Port value, Destination value -> `text-white` instead of default
   - Order Date value, Current ETA value -> `text-white`
   - Container count badge can stay as-is (outline variant)
   - LSP value uses `text-muted-foreground` currently -> change to `text-gray-400`
   - Notes label -> `text-gray-500`, notes text -> `text-gray-400`

4. The ArrowRight icon (line 100) -> change from `text-muted-foreground` to `text-gray-500`

Match the visual pattern from `mbl-detail.tsx` which uses `text-gray-500` for labels and `text-white` for values.
  </action>
  <verify>
    <automated>cd /Users/vjvihsy/claude-projects/trizel-ai && pnpm --filter web typecheck 2>&1 | tail -5</automated>
  </verify>
  <done>HBL detail header has dark card background (bg-[#161616], border-[#2a2a2a]) with white value text and gray-500 label text, visually consistent with MBL detail header.</done>
</task>

</tasks>

<verification>
- `pnpm typecheck` passes for both packages
- Visual inspection: MBL and HBL detail headers have matching dark card styling
- Visual inspection: PageHeader without children shows no blank element
</verification>

<success_criteria>
- B1: PageHeader conditionally renders children — no empty artifact when children absent
- B2: HBL detail header card matches MBL dark styling (bg-[#161616], border-[#2a2a2a], text-white values, text-gray-500 labels)
</success_criteria>

<output>
After completion, create `.planning/quick/13-fix-b1-blank-button-in-pageheader-and-b2/13-SUMMARY.md`
</output>
