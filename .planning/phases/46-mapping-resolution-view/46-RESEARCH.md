# Phase 46: Mapping / Resolution View — Research

**Researched:** 2026-05-03
**Domain:** Next.js 16 App Router server action + SECURITY DEFINER PG function + reused PO autocomplete combobox
**Confidence:** HIGH

## Summary

Phase 46 is largely a wiring exercise. Every primitive the planner needs already exists in the codebase: `PoAutocompleteCombobox`, `PoLinkStatusPill`, `searchPurchaseOrdersAction`, `enhanceAction` + `client.rpc` patterns, `has_permission` helper, the `po_shipment_links` junction with the right unique constraint, vitest mocks for upload-actions, the PgTAP harness in `apps/web/supabase/tests/`, and a literal-`[account]`-placeholder convention for `revalidatePath`. The CONTEXT decisions (D-01..D-30) hold up cleanly with **one factual correction** — the `ON CONFLICT` tuple in D-15 step 5 must be `(purchase_order_id, shipment_id)`, not `(account_id, purchase_order_id, shipment_id)` — because that is the only `UNIQUE` declared on the junction table.

**Primary recommendation:** Plan three waves: (1) PG function schema file + migration + PgTAP, (2) server action + page/loader + table component + nav entry + `mappingMode` prop, (3) vitest. Defer `db push` and `typegen` to user-run steps per project convention. No audit-log row is auto-written by triggers today; D-15 produces only the shipment UPDATE + junction INSERT.

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|------------------|
| POOPT-MAP-01 | Dedicated route `/home/[account]/shipments/unmatched-pos` lists shipments with `po_link_status IN ('unmatched','no_po')`; shipper-only | Loader pattern resolved (D-20 confirmed); account_type gating verified — `'shipper'` is a real account_type value (migrations/20250801033500). Nav entry insertion point confirmed at `team-account-navigation-enhanced.config.tsx:78–82` |
| POOPT-MAP-02 | Inline `raw_po_reference` shown for unmatched rows alongside shipment_number/eta/container_number | `ShipmentListItem` already includes `raw_po_reference` (`shipment-queries.ts:17`) but mapping page uses inline projection per D-21 — no widening needed |
| POOPT-MAP-03 | PO typeahead → confirm → atomic update of `po_number` + `po_link_status='matched'` + junction insert | `searchPurchaseOrdersAction` exists at `purchase-orders/_lib/server/po-actions.ts:29`; `client.rpc(...)` pattern verified across codebase (customer-actions, tolerance-actions, settings/page) |
| POOPT-MAP-04 | `raw_po_reference` MUST be cleared on resolve | Resolved by `UPDATE ... SET raw_po_reference = NULL` inside `resolve_po_mapping` PG function body (D-15 step 4) |
| POOPT-MAP-05 | Caller without `shipments.manage` gets authorization error, no data mutation | `has_permission(auth.uid(), p_account_id, 'shipments.manage')` check at top of SECURITY DEFINER body (D-15 step 1) — short-circuits before any UPDATE/INSERT, so PG transaction guarantees no partial mutation |
</phase_requirements>

## Resolved Researcher Callouts

| # | Callout | Resolution | Evidence |
|---|---------|-----------|----------|
| 1 | D-02: simplest stable ORDER BY | Use `ORDER BY po_link_status DESC, eta NULLS LAST` (DESC because alphabetically `'unmatched' > 'no_po'`, surfacing unmatched-with-raw-reference rows first; `eta NULLS LAST` matches existing shipment-list ordering). Loader call: `.order('po_link_status', { ascending: false }).order('eta', { ascending: true, nullsFirst: false })` per Postgres semantics — verified against existing list patterns. | `apps/web/app/home/[account]/shipments/_lib/server/shipment-queries.ts:184` (existing projection includes po_link_status); `79-shipment-po-link-status.sql` (enum values `'matched','unmatched','no_po'`) |
| 2 | D-15 step 5: ON CONFLICT tuple | **CORRECTION REQUIRED.** The only UNIQUE on `po_shipment_links` is `unique(purchase_order_id, shipment_id)` — no `account_id` in the tuple. The `ON CONFLICT (...)` clause must therefore be `ON CONFLICT (purchase_order_id, shipment_id) DO NOTHING`. Treat `account_id` as denormalized for RLS only. | `apps/web/supabase/schemas/74-po-shipment-links.sql:14–23` — table definition shows `unique(purchase_order_id, shipment_id)` as the only UNIQUE besides `id` |
| 3 | D-17: revalidatePath syntax | Use the literal-placeholder form: `revalidatePath('/home/[account]/shipments/unmatched-pos')` and `revalidatePath('/home/[account]/shipments')`. Optional `'page'` second arg is used in newer files. **Do NOT** interpolate `${account}` — the project consistently uses the bracket-literal form because Next.js App Router's revalidate matches the route segment shape, not the resolved URL. | `apps/web/app/home/[account]/shipments/_lib/server/mbl-actions.ts:99,136,169,202` (literal `'/home/[account]/shipments', 'page'`); `milestone-actions.ts:194–195`; `purchase-orders/_lib/server/po-actions.ts:60,86` (`'/home/[account]/purchase-orders'`); `document-actions.ts:386` (no second arg also works) |
| 4 | D-25: PgTAP harness | Tests live in `apps/web/supabase/tests/` (flat — not in `database/` subfolder; that subfolder holds `00000-*` helpers). Naming: `<feature-name>.test.sql` (e.g., `po-auto-link-trigger.test.sql`, `po-shipment-links-rls.test.sql`). Boilerplate per Phase 43 PgTAP plan: `begin; select plan(N); ...assertions...; select * from finish(); rollback;`. The Phase 43 file is `apps/web/supabase/tests/phase43-po-optional-schema.sql` and uses transactional rollback for isolation. Run command: `pnpm --filter web supabase test db` (Supabase CLI default). Recommended new file: `apps/web/supabase/tests/resolve-po-mapping.test.sql`. | `apps/web/supabase/tests/` listing; `.planning/phases/43-schema-foundation/43-03-pgtap-tests-PLAN.md:89–254` (boilerplate template) |
| 5 | D-11: lucide icon | All three (`Link2Off`, `Unlink`, `AlertCircle`) exist in `lucide-react@0.563.0` (catalog version per `pnpm-workspace.yaml`). **Recommend `Link2Off`** — the existing nav already uses `Link` (line 11) for a related concept, so `Link2Off` reads as the visual inverse and signals "broken/missing link" most clearly. Other shipper-routes icons currently in use: `Package`, `ClipboardList`, `Truck`, `Building2` — `Link2Off` is consistent with the line-icon style. | `apps/web/package.json` (`"lucide-react": "catalog:"`); `pnpm-workspace.yaml` (`lucide-react: 0.563.0`); `team-account-navigation-enhanced.config.tsx:1–21` (existing icon imports) |
| 6 | D-21: projection re-use | **Confirmed already widened.** `ShipmentListItem` at `shipment-queries.ts:13–31` already has `po_link_status` (line 16) and `raw_po_reference` (line 17), and the SELECT at `:184` already pulls both. So the mapping page can either use inline-projection (per D-21 — preferred for smaller surface) or import `ShipmentListItem` for free. No widening required. | `apps/web/app/home/[account]/shipments/_lib/server/shipment-queries.ts:13–31, 184, 242–243, 274–275` |
| 7 | Audit log on UPDATE | **No trigger writes to `shipment_audit_log` on shipment UPDATE today.** The only UPDATE trigger on `public.shipments` is `shipments_update_last_modified` (sets `last_modified` timestamp). The `shipment_audit_log` table exists but is populated only by explicit application-code INSERTs (mirroring the `po_audit_log` pattern in `po-actions.ts:158–168`). Therefore: `resolve_po_mapping` will NOT auto-produce an audit row. If audit is required, add an explicit INSERT inside the SECURITY DEFINER function — but per the deferred section in CONTEXT this is out of scope for v1.12. Plan should explicitly note "no audit row written" so this is not a surprise during UAT. | `apps/web/supabase/schemas/63-shipment-tracking-core.sql:135–146` (audit log table); `:194–196` (only `last_modified` trigger on shipments) |

## Implementation Patterns

### enhanceAction + client.rpc (canonical for D-17)

Pattern is well-established. Mirror the body shape from `tolerance-actions.ts:45` and `customer-actions.ts:517`:

```ts
'use server';
import { revalidatePath } from 'next/cache';
import { enhanceAction } from '@kit/next/actions';
import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { ResolvePoMappingSchema } from '../mapping-schemas'; // new file or inline

export const resolvePoMapping = enhanceAction(
  async function (data) {
    const client = getSupabaseServerClient();
    const { error } = await client.rpc('resolve_po_mapping', {
      p_account_id: data.accountId,
      p_shipment_id: data.shipmentId,
      p_purchase_order_id: data.purchaseOrderId,
    });
    if (error) throw error;
    revalidatePath('/home/[account]/shipments/unmatched-pos', 'page');
    revalidatePath('/home/[account]/shipments', 'page');
    return { success: true };
  },
  { auth: true, schema: ResolvePoMappingSchema },
);
```

Evidence: `apps/web/app/home/[account]/customers/_lib/server/customer-actions.ts:517` (rpc + error check + return shape); `apps/web/app/home/[account]/shipments/_lib/server/mbl-actions.ts:99` (literal `[account]` revalidate).

### SECURITY DEFINER + has_permission gate (canonical for D-15)

Mirror `create_team_account` (`schemas/03-accounts.sql`) and the helpers in `06-roles-permissions.sql`. Critical attributes:
- `language plpgsql security definer`
- `set search_path = ''` (mandatory per CLAUDE.md security rules — present in every existing SECURITY DEFINER function in the codebase)
- Permission check FIRST, before any DML, with `RAISE EXCEPTION` short-circuit
- Schema-qualify every reference (`public.shipments`, `public.po_shipment_links`, `public.app_permissions`) because `search_path = ''`
- `GRANT EXECUTE ... TO authenticated;` at the bottom

Evidence: `apps/web/supabase/schemas/03-accounts.sql:create_team_account` body; `06-roles-permissions.sql:has_permission` signature.

### Vitest mock setup (canonical for D-22)

Copy `upload-actions.po-optional.test.ts:17–80` wholesale. Required mocks:
- `vi.mock('server-only', () => ({}))`
- `vi.mock('next/cache', () => ({ revalidatePath: revalidatePathMock }))` — hoisted for assertion access
- `vi.mock('next/navigation', () => ({ redirect: vi.fn() }))`
- `vi.mock('@kit/next/actions', () => ({ enhanceAction: (fn) => async (data) => fn(data, FAKE_USER) }))` — bypasses auth/schema, lets test hit body directly
- `vi.mock('@kit/shared/logger', ...)` — silent logger
- `vi.mock('@kit/supabase/server-client', () => ({ getSupabaseServerClient: () => mockClient }))` — `mockClient.rpc = vi.fn()` to return `{ error: null }` or an error per case

Evidence: `apps/web/app/home/[account]/shipments/_lib/server/__tests__/upload-actions.po-optional.test.ts:17–80`.

### Account-type gating (canonical for D-10)

```tsx
const workspace = await loadTeamWorkspace(account);
if (workspace.account.account_type !== 'shipper') {
  notFound(); // from 'next/navigation'
}
```

Evidence: `apps/web/app/home/[account]/page.tsx:55,60–66` (uses `account.account_type === 'lsp'` branching); migrations enforce `account_type` enum includes `'shipper'`, `'lsp'`, etc. (`migrations/20250801033500_fix_vendor_invitation_complete.sql:49`).

### Nav insertion (canonical for D-08)

Insert immediately after the existing Shipments item (line 78–82):

```tsx
{
  label: 'Shipments',
  path: `/home/${account}/shipments`,
  Icon: <Package className={iconClasses} />,
},
{
  label: 'Unmatched POs',
  path: `/home/${account}/shipments/unmatched-pos`,
  Icon: <Link2Off className={iconClasses} />,
},
```

Add `Link2Off` to the lucide imports at lines 1–21. **Only modify the `getShipperRoutes` function** — do NOT touch LSP/customer/vendor/partner/subcontractor branches.

Evidence: `apps/web/config/team-account-navigation-enhanced.config.tsx:78–82`.

## Schema / Migration Constraints

### Next schema file number

Highest current: `79-shipment-po-link-status.sql`. Use **`80-resolve-po-mapping.sql`**.

### ON CONFLICT clause (CORRECTED)

Junction table's only UNIQUE is `unique(purchase_order_id, shipment_id)` (no `account_id`). The `INSERT INTO public.po_shipment_links ...` MUST use:

```sql
on conflict (purchase_order_id, shipment_id) do nothing
```

NOT the 3-tuple version written in CONTEXT D-15 step 5. This is the single factual correction the planner must apply.

Evidence: `apps/web/supabase/schemas/74-po-shipment-links.sql:22`.

### Migration workflow (per CLAUDE.md + MEMORY.md)

1. Author `apps/web/supabase/schemas/80-resolve-po-mapping.sql` (source-of-truth, idempotent `create or replace function ...`).
2. Plan instructs USER to run `pnpm --filter web supabase migration new resolve_po_mapping_function`.
3. Plan instructs Claude to copy the function body into the generated `apps/web/supabase/migrations/<timestamp>_resolve_po_mapping_function.sql` file.
4. Plan instructs USER to run `pnpm --filter web supabase db push` (Dev → QA → Prod, three envs per `MEMORY.md:project_supabase_envs.md`).
5. Plan instructs USER to run `pnpm supabase:web:typegen` after Dev push so `Database['public']['Functions']['resolve_po_mapping']` is typed.

**Critical:** Never run `supabase:web:reset` or `supabase:web:db:reset` (CLAUDE.md). Never run `db push` from Claude (MEMORY.md `feedback_supabase_db_push.md`). Always present the command for the user.

### `searchPurchaseOrdersAction` signature (D-13 verification)

```ts
// apps/web/app/home/[account]/purchase-orders/_lib/server/po-actions.ts:29
export const searchPurchaseOrdersAction = enhanceAction(
  async function (data) {
    return searchActivePurchaseOrders(data.accountId, data.query);
  },
  { auth: true, schema: SearchPurchaseOrdersSchema },
);
```

Confirmed drop-in. Returns active POs scoped to `accountId`. The mapping page combobox already calls this in `create-shipment-dialog.tsx`; same `mappingMode={true}` reuse path works because the search action signature is unchanged.

## Validation Architecture

> Test framework: **Vitest 2.1.8** (`apps/web/package.json`). Run command: `pnpm --filter web test:run` (one-shot) or `pnpm --filter web test` (watch). PgTAP via `pnpm --filter web supabase test db`.

### Test Framework
| Property | Value |
|----------|-------|
| Framework | Vitest 2.1.8 + PgTAP |
| Config file | `apps/web/vitest.config.ts` (existing) |
| Quick run command | `pnpm --filter web test:run -- mapping-actions` |
| Full suite command | `pnpm --filter web test:run` |
| PgTAP run | `pnpm --filter web supabase test db` |

### Phase Requirements → Test Map
| Req ID | Behavior | Test Type | Automated Command | File |
|--------|----------|-----------|-------------------|------|
| POOPT-MAP-01 | Route exists, lists unmatched+no_po, shipper-only | unit (loader) + manual UAT | `pnpm --filter web test:run -- mapping-loader` | new — or covered by component test |
| POOPT-MAP-02 | `raw_po_reference` rendered in row | component | `pnpm --filter web test:run -- unmatched-pos-table` | `apps/web/app/home/[account]/shipments/_components/__tests__/unmatched-pos-table.test.tsx` |
| POOPT-MAP-03 | resolvePoMapping atomically updates shipment + junction | vitest (action mock) + PgTAP (real DB) | `pnpm --filter web test:run -- mapping-actions` AND `pnpm --filter web supabase test db` | `apps/web/app/home/[account]/shipments/_lib/server/__tests__/mapping-actions.test.ts` + `apps/web/supabase/tests/resolve-po-mapping.test.sql` |
| POOPT-MAP-04 | `raw_po_reference` cleared on resolve | PgTAP | `pnpm --filter web supabase test db` | same PgTAP file (assertion: post-resolve, raw_po_reference IS NULL) |
| POOPT-MAP-05 | Caller without `shipments.manage` gets exception, no mutation | PgTAP | `pnpm --filter web supabase test db` | same PgTAP file (assertion: throws_ok + row count unchanged) |

### Testable Invariants

For PgTAP file `apps/web/supabase/tests/resolve-po-mapping.test.sql`:

1. **Authorization gate** — caller without `shipments.manage` permission → `throws_ok(...)` and shipment row UNCHANGED (po_link_status, po_number, raw_po_reference all unchanged).
2. **Happy path** — caller with permission, shipment in `'unmatched'`, valid PO → after call: `po_number = <po>.po_number`, `po_link_status = 'matched'`, `raw_po_reference IS NULL`, exactly one `po_shipment_links` row with the (purchase_order_id, shipment_id) pair.
3. **Idempotency** — calling the function twice with the same args → still exactly one junction row (ON CONFLICT DO NOTHING), shipment fields unchanged second call.
4. **Cross-account isolation** — caller authenticated as Account A user attempts to resolve Account B's shipment → exception, no mutation.
5. **No_po path** — shipment in `'no_po'` (po_number IS NULL, raw_po_reference IS NULL) → resolves to `'matched'`, junction row inserted, raw_po_reference still NULL.
6. **Already-matched short-circuit** — shipment in `'matched'` → exception (per D-15 step 2: must be in `('unmatched','no_po')`).

For Vitest `mapping-actions.test.ts`:
- Schema validation rejects non-UUID inputs before rpc invoked.
- rpc returns `{ error: null }` → action returns `{ success: true }`, both `revalidatePath` calls invoked with literal `[account]` paths.
- rpc returns `{ error: <PostgrestError> }` → action throws, no revalidate.

### Sampling Rate
- **Per task commit:** `pnpm --filter web test:run -- mapping`
- **Per wave merge:** `pnpm --filter web test:run` + `pnpm --filter web supabase test db`
- **Phase gate:** Full suite green + PgTAP green before `/gsd-verify-work`

### Wave 0 Gaps
- None. All test infrastructure exists. New files added in their respective task waves.

## Project Constraints (from CLAUDE.md / AGENTS.md / MEMORY.md)

- **Forbidden commands:** `pnpm supabase:web:reset`, `pnpm supabase:web:db:reset` — never run, ever (CLAUDE.md, AGENTS.md).
- **`supabase db push` always deferred to user** (MEMORY.md `feedback_supabase_db_push.md`) — Claude presents the command, user runs it. Applies to all three envs (Dev/QA/Prod per `project_supabase_envs.md`).
- **SECURITY DEFINER:** must include explicit permission validation FIRST + `set search_path = ''` (CLAUDE.md security section). Never use SECURITY DEFINER without an access-control gate.
- **RLS:** New `resolve_po_mapping` is a SECURITY DEFINER function — RLS is bypassed inside, so the in-function `has_permission` call IS the security boundary.
- **Server actions:** Always use `enhanceAction` from `@kit/next/actions` (CLAUDE.md).
- **Migrations vs seed:** Function definition belongs in a migration (DDL), not seed (CLAUDE.md "Migrations vs Seed Data").
- **Type generation:** Run after every schema change to keep `Database['public']['Functions']['resolve_po_mapping']` typed (CLAUDE.md).
- **i18n:** Use `<Trans i18nKey="..."/>` for any user-facing strings on the new page (CLAUDE.md). Phase 45 carries an English-only deferral that this phase inherits — but the `Trans` component should still be used so future i18n adoption is mechanical.
- **Testing attributes:** Add `data-test="..."` to the Confirm button and combobox row (CLAUDE.md).

## Open Questions for Planner

1. **Audit log entry on resolve** (deferred in CONTEXT) — confirmed there is NO existing trigger on `shipments` UPDATE that writes to `shipment_audit_log`. The planner should explicitly mark "no audit row written by this phase" in the SUMMARY so reviewers don't expect one. If product wants an audit row later, the SECURITY DEFINER function adds an `INSERT INTO public.shipment_audit_log (...)` step (template visible in `po-actions.ts:158–168` for the parallel `po_audit_log` pattern).

2. **PgTAP seed strategy for permission test** — the existing PgTAP suites use the project's `tests.create_supabase_user` helper or direct `auth.users` + `accounts` inserts. The planner should explicitly direct the test author to mirror `po-shipment-links-rls.test.sql` (already in `apps/web/supabase/tests/`) which sets up the same surface. (Not blocking — observable via grep in the plan.)

3. **Combobox `mappingMode` test placement** — there is currently no `__tests__/po-autocomplete-combobox.test.tsx`. D-23 says "extend existing tests for combobox (or create one if none exists)" — recommend the planner schedule a minimal new test file (≤30 lines) rather than skipping; the regression risk on the default-false path is otherwise unchecked.

## Sources

### Primary (HIGH confidence — verified against codebase)
- `apps/web/supabase/schemas/74-po-shipment-links.sql:22` — junction unique constraint
- `apps/web/supabase/schemas/63-shipment-tracking-core.sql:135–196` — audit log table and only-`last_modified` trigger
- `apps/web/supabase/schemas/03-accounts.sql:create_team_account` — SECURITY DEFINER pattern reference
- `apps/web/supabase/schemas/06-roles-permissions.sql:has_permission` — permission helper signature
- `apps/web/supabase/schemas/79-shipment-po-link-status.sql` — enum values
- `apps/web/app/home/[account]/shipments/_lib/server/shipment-queries.ts:13–31, 184` — projection already widened
- `apps/web/app/home/[account]/shipments/_lib/server/mbl-actions.ts:99,136,169,202` — literal-`[account]` revalidate convention
- `apps/web/app/home/[account]/shipments/_lib/server/__tests__/upload-actions.po-optional.test.ts:17–80` — vitest mock harness
- `apps/web/app/home/[account]/purchase-orders/_lib/server/po-actions.ts:29,43–94` — searchPurchaseOrdersAction + enhanceAction reference shape
- `apps/web/config/team-account-navigation-enhanced.config.tsx:1–82` — nav structure + insertion point
- `.planning/phases/43-schema-foundation/43-03-pgtap-tests-PLAN.md:89–254` — PgTAP boilerplate template
- `apps/web/package.json` + `pnpm-workspace.yaml` — Vitest 2.1.8, lucide-react 0.563.0
- `apps/web/supabase/migrations/20250801033500_fix_vendor_invitation_complete.sql:49` — `'shipper'` is a real account_type value

### Secondary (MEDIUM confidence — by inspection / convention)
- Lucide-react 0.563.0 includes `Link2Off`, `Unlink`, `AlertCircle` (all standard icons since v0.300; not directly probed because node_modules not installed in this checkout, but the package version is well-attested).
- PgTAP run command `pnpm --filter web supabase test db` — standard Supabase CLI; not probed in repo but matches CLI documentation and Phase 43 plan referenced run target.

## Metadata

**Confidence breakdown:**
- ON CONFLICT correction (callout #2): HIGH — direct schema file inspection
- Revalidate path syntax (callout #3): HIGH — 6+ existing usages in shipments folder
- PgTAP harness (callout #4): HIGH — Phase 43 plan + existing test directory listing
- Audit log absence (callout #7): HIGH — schema 63 inspection (only `last_modified` trigger on shipments)
- ORDER BY (callout #1): HIGH — Postgres semantics + matches existing list orderings
- Account type gating: HIGH — verified in migrations
- Lucide icon availability (callout #5): MEDIUM — version is 0.563.0, icons standard but node_modules not probed

**Research date:** 2026-05-03
**Valid until:** 2026-06-02 (30 days; codebase patterns are stable)
