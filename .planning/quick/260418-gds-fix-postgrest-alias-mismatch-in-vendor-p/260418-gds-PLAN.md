---
phase: 260418-gds-fix-postgrest-alias-mismatch-in-vendor-p
plan: 01
type: execute
wave: 1
depends_on: []
files_modified:
  - apps/web/app/home/[account]/_components/vendor-dashboard.tsx
autonomous: true
requirements:
  - QUICK-260418-GDS-01
must_haves:
  truths:
    - "Vendor dashboard 'Pending Approvals' count reflects only the current vendor's own rate_card_approvals (scoped by vendor_relationship_id), not all vendors sharing the LSP tenant."
    - "PostgREST filter reference in the pending approvals query matches the embed alias (`rate_card`, singular) — no silently-ignored filter."
    - "TypeScript compiles with no new errors introduced by the change."
  artifacts:
    - path: "apps/web/app/home/[account]/_components/vendor-dashboard.tsx"
      provides: "Corrected pending approvals query where filter uses the `rate_card` alias consistently with the embed."
      contains: ".eq('rate_card.vendor_relationship_id'"
  key_links:
    - from: "apps/web/app/home/[account]/_components/vendor-dashboard.tsx"
      to: "rate_card_approvals (via embedded rate_cards alias `rate_card`)"
      via: "PostgREST embedded-resource filter using the alias"
      pattern: "rate_card:rate_cards!inner.*\\n.*rate_card\\.vendor_relationship_id"
---

<objective>
Fix a PostgREST alias/filter mismatch introduced by the preceding debug fix in the vendor dashboard's pending-approvals query.

Purpose: The current embed is aliased as `rate_card` (singular) via `rate_card:rate_cards!inner(...)`, but the filter references the original table name `rate_cards` (plural). PostgREST resolves embedded-resource filters by the name as it appears in the query tree — here, the alias. The mismatched filter is silently ignored, which allows all pending approvals under the shared LSP tenant (that pass RLS) to be counted instead of only the current vendor's. The `!inner` join does not prune these rows because every pending approval has a parent rate_card. The correct codebase pattern (3 verified examples) is to reference the alias in the filter.

Output: One-character/one-word change to a string literal in `vendor-dashboard.tsx` plus a small comment update, aligning the query with existing codebase convention.
</objective>

<execution_context>
@$HOME/.claude/get-shit-done/workflows/execute-plan.md
@$HOME/.claude/get-shit-done/templates/summary.md
</execution_context>

<context>
@.planning/quick/260418-gds-fix-postgrest-alias-mismatch-in-vendor-p/../../../.planning/STATE.md
@apps/web/app/home/[account]/_components/vendor-dashboard.tsx
@apps/web/app/home/[account]/tasks/_lib/server/tasks.loader.ts
@apps/web/app/home/[account]/rate-cards/_lib/server/location-search-actions.ts

<interfaces>
<!-- PostgREST embedded-resource alias convention used elsewhere in this codebase -->
<!-- All three examples: alias the embed, then reference that alias in `.eq(...)`. -->

From apps/web/app/home/[account]/tasks/_lib/server/tasks.loader.ts (line 72):
```typescript
.select(`
  invoice:invoice_id (
    id,
    invoice_number,
    status,
    account_id,
    ...
  ),
  ...
`)
.eq('invoice.account_id', accountId);   // ← filter uses alias "invoice"
```

From apps/web/app/home/[account]/rate-cards/_lib/server/location-search-actions.ts (line 59):
```typescript
.select(`
  *,
  country:countries!inner(
    id,
    country_code,
    country_name
  )
`)
.eq('country.country_code', countryCode);   // ← filter uses alias "country" (singular, not "countries")
```

From apps/web/app/home/[account]/rate-cards/_lib/server/rate-card-actions.ts (line ~2430):
```typescript
.select(`
  *,
  charges: rate_card_charges!inner (*)
`)
.eq('charges.id', chargeId);   // ← filter uses alias "charges"
```

Rule the fix must follow: `aliasName:tableName!inner(...)` + `.eq('aliasName.column', value)`.
</interfaces>

<current_broken_code>
apps/web/app/home/[account]/_components/vendor-dashboard.tsx lines 64–71:

```typescript
// Pending approvals count - scoped to this vendor's rate cards only via vendor_relationship_id.
// Joining through rate_cards ensures we only count approvals for rate cards belonging to this
// specific vendor relationship, not all vendors under the same LSP tenant account.
vendorRelationship ? client
  .from('rate_card_approvals')
  .select('id, rate_card:rate_cards!inner(vendor_relationship_id)')
  .eq('approval_status', 'pending')
  .eq('rate_cards.vendor_relationship_id', vendorRelationship.id) : Promise.resolve({ data: [] }),
```

Problem: embed alias is `rate_card`; filter uses `rate_cards` → silently ignored.
</current_broken_code>
</context>

<tasks>

<task type="auto">
  <name>Task 1: Correct the PostgREST filter alias in the pending-approvals query</name>
  <files>apps/web/app/home/[account]/_components/vendor-dashboard.tsx</files>
  <action>
In `apps/web/app/home/[account]/_components/vendor-dashboard.tsx` at lines 64–71 (the "Pending approvals count" branch inside the `Promise.all([...])` of `VendorDashboard`), make exactly two textual edits:

1. Change the filter on line 71 from:
   ```
   .eq('rate_cards.vendor_relationship_id', vendorRelationship.id)
   ```
   to:
   ```
   .eq('rate_card.vendor_relationship_id', vendorRelationship.id)
   ```
   Rationale: the embed is aliased as `rate_card` via `rate_card:rate_cards!inner(vendor_relationship_id)` on line 69. PostgREST resolves the filter against the name in the query tree, which is the alias when one is supplied. The plural-table filter is silently ignored; the alias-form correctly restricts the inner-joined rows to this vendor's rate cards.

2. Update the inline comment on lines 64–66 to make the alias usage explicit and self-documenting. Replace the existing three-line comment with:
   ```
   // Pending approvals count - scoped to this vendor's rate cards only via vendor_relationship_id.
   // Uses an aliased embed (`rate_card:rate_cards!inner(...)`) and references that alias in the
   // filter (`rate_card.vendor_relationship_id`) so PostgREST actually applies the filter —
   // matches the codebase convention used in tasks.loader.ts, location-search-actions.ts, and
   // rate-card-actions.ts. Without the alias, all pending approvals visible under the shared
   // LSP tenant would be counted.
   ```

Do NOT change:
- The embed itself on line 69 (`rate_card:rate_cards!inner(vendor_relationship_id)`) — it is already correct.
- The `.eq('approval_status', 'pending')` filter on line 70 — columns on the primary table use their bare name.
- The `rateCardsStats` / `recentSubmissions` / `performanceMetrics` branches — they do not use embedded-resource filters and were not implicated by the debug session.
- Any surrounding logic (RLS, vendorRelationship derivation, downstream consumer of `pendingApprovals`).

Scope discipline: this is a one-line functional fix plus a comment rewrite. No other files should be touched.
  </action>
  <verify>
    <automated>pnpm --filter web typecheck</automated>
  </verify>
  <done>
- Line 71 reads `.eq('rate_card.vendor_relationship_id', vendorRelationship.id)` (singular alias).
- The comment above the query describes the alias/filter correspondence and references the three convention examples.
- `grep -n "rate_cards.vendor_relationship_id" apps/web/app/home/[account]/_components/vendor-dashboard.tsx` returns no matches (the mismatched plural filter is gone).
- `pnpm --filter web typecheck` exits 0 with no new errors attributable to this file.
  </done>
</task>

</tasks>

<verification>
Static checks (automated):
- `pnpm --filter web typecheck` — must succeed. String-literal change carries no type impact; this confirms no unrelated breakage was introduced during the edit.
- Grep confirmation: `grep -n "rate_card\.vendor_relationship_id\|rate_cards\.vendor_relationship_id" apps/web/app/home/[account]/_components/vendor-dashboard.tsx` — the only match should be the new `rate_card.` (singular, with the dot) form.

Behavioral verification (to be performed by the user after merge, not gated here):
- Log in as a vendor under an LSP that hosts multiple vendors, each with pending approvals.
- Visit `/home/[lsp-account]` as that vendor and observe the Pending Approvals tile.
- Expected: the count equals only that vendor's own pending `rate_card_approvals` rows (those whose parent `rate_cards.vendor_relationship_id` matches `vendorRelationship.id`), not the sum across all vendors under the LSP.
</verification>

<success_criteria>
- [ ] Line 71 filter uses the alias: `.eq('rate_card.vendor_relationship_id', ...)`.
- [ ] Comment on lines 64–66 (pre-edit) is rewritten to document the alias/filter correspondence and the codebase convention.
- [ ] No other lines in `vendor-dashboard.tsx` changed.
- [ ] `pnpm --filter web typecheck` passes.
- [ ] No occurrences of `'rate_cards.vendor_relationship_id'` remain in `apps/web/app/home/[account]/_components/vendor-dashboard.tsx`.
</success_criteria>

<output>
After completion, create `.planning/quick/260418-gds-fix-postgrest-alias-mismatch-in-vendor-p/260418-gds-SUMMARY.md` summarizing:
- The one-line change made (old → new filter string).
- Comment update rationale.
- Typecheck result.
- Pointer to the three convention examples used to justify the fix.
</output>
