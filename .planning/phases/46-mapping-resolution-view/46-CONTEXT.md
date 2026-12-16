# Phase 46: Mapping / Resolution View — Context

**Gathered:** 2026-05-03
**Status:** Ready for planning

<domain>
## Phase Boundary

A new authenticated page at `/home/[account]/shipments/unmatched-pos` (shipper accounts only) that lists every shipment with `po_link_status IN ('unmatched', 'no_po')` and lets a Lovisa admin assign the correct PO via typeahead and confirm. On confirm, a new `resolvePoMapping` server action atomically updates the shipment (`po_number`, `po_link_status='matched'`, `raw_po_reference=NULL`) and inserts the `po_shipment_links` junction row. The pill disappears, the row drops off the queue.

In scope:
- New route `apps/web/app/home/[account]/shipments/unmatched-pos/page.tsx` + server data loader.
- New `_components/unmatched-pos-table.tsx` with inline `PoAutocompleteCombobox` per row + Confirm button.
- New `resolvePoMapping` server action (`upload-actions.ts` or new `mapping-actions.ts`) wrapping a new `public.resolve_po_mapping(...)` SECURITY DEFINER PG function.
- Migration: new PG function + GRANT EXECUTE to authenticated.
- Nav registration: shipper-routes branch in `team-account-navigation-enhanced.config.tsx`.
- `mappingMode` prop addition to `PoAutocompleteCombobox` to suppress free-text fallback.
- Vitest for the action; component test for the table.

Out of scope:
- Phase 47 (Path A auto-link extension when a matching PO is later created).
- Hierarchy / MBL / Export / LSP-entity surfaces.
- Page-level search/filter (deferred — see deferred section).
- Bulk-resolve (multi-select). Single-row resolve only.
- Playwright e2e (consistent with Phase 45 D-20).

</domain>

<spec_lock>
## Locked by ROADMAP success criteria (do NOT re-discuss)

1. Route `/home/[account]/shipments/unmatched-pos` lists all shipments where `po_link_status IN ('unmatched', 'no_po')`. Reachable via "Unmatched POs" nav under Shipments. Shipper accounts only — not rendered for LSP/customer/vendor.
2. For Unmatched rows, `raw_po_reference` is visible inline alongside shipment identifiers (shipment_number, ETA, container_number).
3. Admin uses PO typeahead over `purchase_orders` for the same account, selects a PO, clicks Confirm — `po_number`, `po_link_status='matched'`, and `po_shipment_links` row updated atomically inside `resolvePoMapping`.
4. After confirm, the resolved shipment no longer appears in the unmatched-pos list on next render; the pill is absent on the Shipment List for that shipment.
5. Calling `resolvePoMapping` from a user lacking `shipments.manage` returns an authorization error without modifying any data.

POOPT-MAP-04 also requires `raw_po_reference` to be cleared on resolve.

</spec_lock>

<decisions>
## Implementation Decisions

### Page layout & resolve UX

- **D-01 (Inline typeahead per row):** One table row per unresolved shipment. Columns left-to-right: `Shipment` (number), `Status` (pill — reuse `PoLinkStatusPill` from Phase 45 D-01), `Raw PO` (raw_po_reference for unmatched, em-dash for no_po), `ETA`, `Container`, `Assign PO` (inline `<PoAutocompleteCombobox mappingMode />`), `Action` (Confirm button). No modal, no drawer.
- **D-02 (Single mixed table sorted by status):** One `<Table>` containing both Unmatched and No PO rows. ORDER BY `po_link_status` ASC so 'no_po' (alphabetically first) and 'unmatched' interleave naturally — Researcher: pick the simplest stable sort that surfaces Unmatched-with-raw-reference rows first (likely `ORDER BY po_link_status DESC, eta NULLS LAST`). Status pill column carries the visual distinction. No section headers.
- **D-03 (Extra context columns):** Show ETA and Container number alongside Shipment + Status + Raw PO + combobox. Skip Phase, skip Created date — keeps the row compact and respects the 'spreadsheet' mental model from D-01.
- **D-04 (Immediate commit on Confirm):** Click Confirm → server action → toast.success → row removed (revalidatePath; if optimistic UX preferred, local state filter is fine — implementer's call). No 'are you sure?' popover, no modal. Mistakes are recoverable via the existing Phase 26 unlink flow on the PO detail page.
- **D-05 (Confirm button disabled until selectedPoId is non-null):** Local state per row tracks the combobox's `selectedPoId`. Confirm is `disabled` when null. This is the load-bearing client-side enforcement of 'must select a real PO' (combobox's `mappingMode` from D-12 hides the free-text affordance, but Confirm-disable is the ground truth).
- **D-06 (Empty state):** When the loader returns zero rows, render a centered empty-state card with a generic message ('All shipments are mapped to a PO.') and no CTA. Reuse `shipment-empty-state.tsx` pattern if convenient; otherwise an inline `<div>` is fine.
- **D-07 (Per-row pending state):** While `resolvePoMapping` is in-flight for a row, disable that row's Confirm button + show a small spinner inline. Other rows remain interactive.

### Nav placement & visibility

- **D-08 (Flat sibling nav item):** Add a new entry `{ label: 'Unmatched POs', path: \`/home/${account}/shipments/unmatched-pos\`, Icon: <Link2Off /> }` (or similar lucide icon) to the **shipper routes children array only** in `apps/web/config/team-account-navigation-enhanced.config.tsx` (immediately after the Shipments item at line ~80). Do NOT add to LSP, customer, vendor, partner, or subcontractor branches. Do NOT touch `BorderedNavigationMenuItem` (no children-rendering changes).
- **D-09 (Always-visible, no count badge):** Item is rendered unconditionally for every shipper account. No count query in nav render path. Empty state inside the page (D-06) handles the 'no work' case. No badge.
- **D-10 (Route guard):** The `page.tsx` server component MUST check `account_type === 'shipper'` (via `loadTeamWorkspace(account).account.account_type`) and return a 404 (or redirect to `/home/[account]/shipments`) for non-shipper accounts. This is the security backstop for the nav-side gate (D-08) — direct URL navigation must also be blocked.
- **D-11 (Icon choice):** Researcher: pick a sensible lucide icon — `Link2Off`, `Unlink`, or `AlertCircle`. Implementer's call if unspecified.

### Combobox reuse (mapping mode)

- **D-12 (Add `mappingMode?: boolean` prop):** Single source of truth, no fork. In `apps/web/app/home/[account]/shipments/_components/po-autocomplete-combobox.tsx`:
  - Add optional prop `mappingMode?: boolean` (default `false`).
  - When `mappingMode === true`, the `<CommandEmpty>` block renders only the 'No active POs found' line — the 'Use \'X\' as free text' button is omitted.
  - All other behavior unchanged (debounce, search, selection emit). Existing callers (`create-shipment-dialog.tsx`) are unaffected because the prop defaults to `false`.
- **D-13 (Reuse `searchPurchaseOrdersAction`):** No new search action. The existing action returns active POs scoped to `accountId`, which is exactly what mapping needs. Adding 'matched-or-unmatched' status filter to the search is out of scope — the link is many-to-one (a PO can be linked to multiple shipments) and the operator may legitimately want to map a freshly-created PO that already links to other rows.

### resolvePoMapping action shape

- **D-14 (Schema — IDs only, no client-supplied po_number):** Zod schema:
  ```ts
  ResolvePoMappingSchema = z.object({
    accountId: z.string().uuid(),
    shipmentId: z.string().uuid(),
    purchaseOrderId: z.string().uuid(),
  })
  ```
  No `po_number` from client. The PG function looks up `po_number` from `purchase_orders.id` inside its transaction — single source of truth, no client/server drift.
- **D-15 (SECURITY DEFINER PG function):** New function `public.resolve_po_mapping(p_account_id uuid, p_shipment_id uuid, p_purchase_order_id uuid)` returns `void`. `LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''`. Body order:
  1. `IF NOT public.has_permission(auth.uid(), p_account_id, 'shipments.manage'::public.app_permissions) THEN RAISE EXCEPTION 'Access denied: shipments.manage required'; END IF;`
  2. Validate the shipment belongs to `p_account_id` and is currently in (`'unmatched'`, `'no_po'`) — `RAISE EXCEPTION` if not.
  3. Validate the PO belongs to `p_account_id` and is active — `RAISE EXCEPTION` if not. Read `po_number` into a local variable.
  4. `UPDATE public.shipments SET po_number = v_po_number, po_link_status = 'matched', raw_po_reference = NULL, updated_at = now(), updated_by = auth.uid() WHERE id = p_shipment_id AND account_id = p_account_id;`
  5. `INSERT INTO public.po_shipment_links (account_id, purchase_order_id, shipment_id) VALUES (...) ON CONFLICT (account_id, purchase_order_id, shipment_id) DO NOTHING;` (Researcher: confirm the unique constraint name on `po_shipment_links` matches this column tuple — likely the PK or a composite UNIQUE.)
  6. `GRANT EXECUTE ON FUNCTION public.resolve_po_mapping(uuid, uuid, uuid) TO authenticated;`
  Single PG transaction — true atomicity.
- **D-16 (Permission gate):** `shipments.manage` only (single check). Roadmap allows `(and purchase_orders.manage)` as a nice-to-have but it's not load-bearing. The action is conceptually 'finalize a shipment-PO link' — ownership of the shipment side is the meaningful gate.
- **D-17 (Server action wrapper):** `enhanceAction` with `auth: true, schema: ResolvePoMappingSchema`. Body:
  ```ts
  const client = getSupabaseServerClient();
  const { error } = await client.rpc('resolve_po_mapping', {
    p_account_id: data.accountId,
    p_shipment_id: data.shipmentId,
    p_purchase_order_id: data.purchaseOrderId,
  });
  if (error) throw error;
  revalidatePath(\`/home/[account]/shipments/unmatched-pos\`);
  revalidatePath(\`/home/[account]/shipments\`);
  return { success: true };
  ```
  Researcher: confirm the correct revalidate path syntax for App Router segment params; may need explicit per-account paths.
- **D-18 (Idempotency):** The `ON CONFLICT DO NOTHING` on the junction row + the unconditional shipment UPDATE means a double-click or a race against Phase 47 auto-link both result in the same end state (shipment matched, junction row exists exactly once, raw_po_reference cleared). Function returns success in both cases.
- **D-19 (Where the action lives):** New file `apps/web/app/home/[account]/shipments/_lib/server/mapping-actions.ts` (sibling to `upload-actions.ts`). Keeps `upload-actions.ts` focused on the upload/confirm-import path; mapping is its own concern.

### Data loading

- **D-20 (Server component loader):** `page.tsx` is a server component. Calls `getSupabaseServerClient()` directly with `.from('shipments').select('id, shipment_number, po_link_status, raw_po_reference, eta, container_number').eq('account_id', accountId).in('po_link_status', ['unmatched', 'no_po']).order('po_link_status', { ascending: false }).order('eta', { ascending: true, nullsFirst: false })`. RLS handles auth. Pass results to a client component table.
- **D-21 (Projection re-use):** Do NOT extend the existing `getShipmentListData` projection in `shipment-queries.ts`. The mapping page needs a smaller, targeted projection — keep it inline in the loader. Phase 45 D-15 already added the relevant columns to the broader list query, so client-side types don't need widening.

### Tests

- **D-22 (Vitest — server action):** New file `apps/web/app/home/[account]/shipments/_lib/server/__tests__/mapping-actions.test.ts`:
  - Happy path: mocked rpc returns `{ error: null }` → action returns `{ success: true }` and rpc called with correct params.
  - rpc returns permission error → action throws, no revalidate.
  - Schema validation: missing/invalid UUID rejected before rpc called.
- **D-23 (Vitest — combobox mappingMode):** Extend existing component tests for `po-autocomplete-combobox.tsx` (or create one if none exists):
  - With `mappingMode={true}`: the 'Use as free text' button is NOT rendered when search has no matches.
  - With `mappingMode={false}` (default): existing behavior preserved (regression).
- **D-24 (Vitest — table component):** New `__tests__/unmatched-pos-table.test.tsx`:
  - Renders one row per shipment passed in.
  - Confirm button is disabled when no PO selected.
  - Selecting a PO via combobox enables Confirm.
  - Clicking Confirm calls `resolvePoMapping` with the right IDs.
- **D-25 (PgTAP — function):** New PgTAP test in `apps/web/supabase/tests` covering: (a) unauthorized user (no shipments.manage) gets exception; (b) happy path updates shipment + inserts junction; (c) double-call is idempotent (junction row exists exactly once); (d) shipment from a different account can't be resolved by another account's user. Researcher: confirm the existing PgTAP harness/patterns from `43-03-pgtap-tests-PLAN.md`.
- **D-26 (No e2e Playwright):** Consistent with Phase 45 D-20. Visual verification covered in HUMAN-UAT.

### Migration / deploy

- **D-27 (Schema files + migration):** Add the new function definition to a new schema file `apps/web/supabase/schemas/<next-num>-resolve-po-mapping.sql` (mirrors Phase 43 pattern). Then create a hand-written migration via `pnpm --filter web supabase migration new resolve_po_mapping_function`. Migration body: `CREATE OR REPLACE FUNCTION public.resolve_po_mapping(...)` + `GRANT EXECUTE ... TO authenticated;`. Idempotent (CREATE OR REPLACE).
- **D-28 (Deploy command):** Per CLAUDE.md, ALL `supabase db push` commands are user-run, not Claude-run. Plan must include a step like 'User runs `pnpm --filter web supabase db push` against Dev'. Three environments per `MEMORY.md` (Dev/QA/Prod).
- **D-29 (Typegen):** After push, user runs `pnpm supabase:web:typegen`. The new function will appear under `Database['public']['Functions']` and be callable via `client.rpc('resolve_po_mapping', ...)` with typed args.

### No search / filter on the page

- **D-30:** No page-level search bar or filter panel in v1.12. Volume expected to be small at launch. If queue grows past one screen post-launch, add client-side search by `shipment_number` + `raw_po_reference` in v1.13.

### Out of scope / deferred

- Phase 47 (Path A auto-link retroactively flips qualifying unmatched rows when a matching PO is later created).
- Bulk-resolve / multi-select on the mapping page.
- Page-level search / filter / sort.
- Hierarchy, MBL, Export, LSP-entity surfaces.
- Pill i18n (deferred from Phase 45 D-02; this phase inherits the same English-only labels).

### Folded todos

- None applicable. Researcher should run `gsd-tools list-todos` and double-check, but a manual scan turned up nothing pill/mapping/po_link_status-related under `.planning/todos/pending/`.

### Claude's discretion

- Lucide icon for the nav item (D-11) — implementer picks `Link2Off`, `Unlink`, or `AlertCircle`.
- Exact ORDER BY tie-breaker in the loader (D-20) once D-02's stable sort is finalized.
- Whether to use `revalidatePath` or `revalidateTag` in D-17 — implementer's call based on caching strategy in adjacent shipment routes.
- Local state shape on the table component for tracking per-row selectedPoId — implementer's call (Map vs object vs per-row useState).
- Whether to extract the server-side loader into a `_lib/server/mapping-queries.ts` file or keep inline in `page.tsx` — implementer's call based on size.

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Direct phase inputs
- `.planning/ROADMAP.md` — Phase 46 section (lines 216–231): goal, depends-on, requirements POOPT-MAP-01..05, 5 success criteria.
- `.planning/REQUIREMENTS.md` lines 50–56 — POOPT-MAP-01..05 definitions; lines 120–124 status table.
- `.planning/phases/43-schema-foundation/43-CONTEXT.md` — schema baseline (`shipment_po_link_status` enum, nullable `po_number`, `raw_po_reference`, NULL-guard on auto-link trigger).
- `.planning/phases/43-schema-foundation/43-02-migration-SUMMARY.md` — confirms enum default `'matched'`.
- `.planning/phases/45-confirm-loop-ui-pills/45-CONTEXT.md` — pill component and projection extension; D-15/D-16 widened `ShipmentListItem`. The mapping table reuses `PoLinkStatusPill`.
- `.planning/STATE.md` — current milestone status; Phase 47 follow-up scope.

### Existing assets to reuse (not modified except D-12)
- `apps/web/app/home/[account]/shipments/_components/po-autocomplete-combobox.tsx` — D-12 adds `mappingMode?: boolean` prop.
- `apps/web/app/home/[account]/shipments/_components/po-link-status-pill.tsx` — Phase 45 D-01; reused as-is in the mapping table Status column.
- `apps/web/app/home/[account]/purchase-orders/_lib/server/po-actions.ts:29` — `searchPurchaseOrdersAction` (active POs by account); reused via the combobox.
- `apps/web/app/home/[account]/purchase-orders/_lib/po-schemas.ts:22` — `PoSearchResult` type.
- `apps/web/app/home/[account]/shipments/_lib/server/upload-actions.ts:43-110` (around `linkShipmentToPo`) — model for action shape (enhanceAction + revalidatePath).
- Actually the canonical model is `apps/web/app/home/[account]/purchase-orders/_lib/server/po-actions.ts:43–95` (`linkShipmentToPo`, `unlinkShipmentFromPo`).

### New files
- `apps/web/app/home/[account]/shipments/unmatched-pos/page.tsx` — server component + loader (D-20).
- `apps/web/app/home/[account]/shipments/_components/unmatched-pos-table.tsx` — client component table (D-01..D-07).
- `apps/web/app/home/[account]/shipments/_lib/server/mapping-actions.ts` — `resolvePoMapping` server action (D-17, D-19).
- `apps/web/supabase/schemas/<next>-resolve-po-mapping.sql` — schema source-of-truth (D-27).
- `apps/web/supabase/migrations/<timestamp>_resolve_po_mapping_function.sql` — applied migration (D-27).
- `apps/web/app/home/[account]/shipments/_lib/server/__tests__/mapping-actions.test.ts` — vitest (D-22).
- `apps/web/app/home/[account]/shipments/_components/__tests__/unmatched-pos-table.test.tsx` — vitest (D-24).
- `apps/web/supabase/tests/<next>-resolve-po-mapping.sql` — PgTAP (D-25). Researcher: confirm folder name from Phase 43 PgTAP plan.

### Modified files
- `apps/web/config/team-account-navigation-enhanced.config.tsx` lines 60–95 (shipper routes children array) — D-08 adds the nav item.
- `apps/web/app/home/[account]/shipments/_components/po-autocomplete-combobox.tsx` — D-12 adds `mappingMode` prop and conditionally hides the free-text fallback.

### Schema / RLS / permissions reference
- `apps/web/supabase/schemas/06-roles-permissions.sql` — `has_permission` helper signature (used in D-15 PG function).
- `apps/web/supabase/schemas/65-shipment-tracking-rls-policies.sql` — `shipments.manage` permission usage in RLS.
- `apps/web/supabase/schemas/72-purchase-orders-rls.sql` — `purchase_orders.manage` (NOT used per D-16 but worth knowing).
- `apps/web/supabase/schemas/74-po-shipment-links.sql` — junction table schema; Researcher: read this to confirm the unique-constraint column tuple referenced in D-15 step 5.

### Generated types
- `apps/web/lib/database.types.ts` — after D-29 typegen, the new function appears under `Database['public']['Functions']['resolve_po_mapping']`.

### Account-type gating reference (D-10)
- `apps/web/app/home/[account]/_lib/server/team-account-workspace.loader.ts:57` — `accountType` plumbed.
- `apps/web/app/home/[account]/_components/freight-dashboard.tsx:46` — pattern for `account.account_type === 'lsp'` branching.
- `apps/web/app/home/[account]/_components/team-account-navigation-menu.tsx:20` — `accountType as 'lsp' | 'shipper' | undefined` cast.

### Existing PG function patterns
- `apps/web/supabase/schemas/03-accounts.sql` — `create_team_account` SECURITY DEFINER pattern with permission validation; mirror this style for `resolve_po_mapping`.

</canonical_refs>

<code_context>
## Reusable Assets and Patterns

- **`PoAutocompleteCombobox`** (Phase 26) — already debounced, scoped by accountId, uses Popover + Command primitives. D-12 adds a single `mappingMode` prop without forking.
- **`PoLinkStatusPill`** (Phase 45 D-01) — drop-in for the Status column on the mapping table.
- **`linkShipmentToPo` / `unlinkShipmentFromPo`** (Phase 26, `po-actions.ts`) — the canonical pattern for `enhanceAction` + `client.rpc` is also visible in the shipment workspace loader; the simpler insert/delete here is a structural model for `resolvePoMapping`.
- **`searchPurchaseOrdersAction`** — already returns active POs by account; works as-is for mapping. No new search.
- **Account-type-gated nav** — `team-account-navigation-enhanced.config.tsx` already takes `accountType` and routes via `getShipperRoutes` / `getLSPRoutes`. Adding the item to the shipper branch only is a one-line surgical change.
- **SECURITY DEFINER + has_permission pattern** — `kit.handle_update_user_email`, `create_team_account`, and the helper functions in `06-roles-permissions.sql` are all canonical references for the `resolve_po_mapping` body shape required by CLAUDE.md.
- **Existing test harness** — `upload-actions.po-optional.test.ts` (Phase 44/45) already mocks `getSupabaseServerClient`, `enhanceAction`, and revalidate; the new `mapping-actions.test.ts` can copy its setup wholesale.

</code_context>

<deferred>
## Noted for Later

- **Phase 47** — Path A auto-link extension: when a PO is created later with a matching `po_number`, retroactively flip qualifying unmatched shipments to `matched` and insert junction rows. The `resolve_po_mapping` PG function from this phase may be reusable from the trigger.
- **Bulk resolve** — multi-select rows + 'Resolve N selected' (e.g., when a single PO maps cleanly to multiple shipments). v1.13 candidate if operator workflow demands it.
- **Page-level search/filter** — search by `shipment_number` + `raw_po_reference`, filter by phase / ETA. Add when queue routinely exceeds one screen.
- **Count badge in nav** — `Unmatched POs (N)` if Lovisa team finds the always-on item too easy to ignore.
- **Pill i18n** — carried from Phase 45 deferred list; covers this phase's reuse.
- **Hierarchy / MBL / Export / LSP-entity surfaces** — extend with `po_link_status` + `raw_po_reference` projections so pills render there too.
- **Audit-log entry on resolve** — if the mapping action should produce a `shipment_audit_log` row, add to D-15 step 4–5. Researcher to clarify whether existing triggers cover this.
- **`purchase_orders.manage` permission gate** — Roadmap allows it as a 'and' clause; revisit if a Lovisa role profile actually has shipments.manage but not purchase_orders.manage and the strict reading becomes load-bearing.

</deferred>
