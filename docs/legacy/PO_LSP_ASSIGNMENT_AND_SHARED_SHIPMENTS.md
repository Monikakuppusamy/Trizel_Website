# PO → LSP Assignment & Cross-Account Shared Shipments — Build Status & Handover

**Branch:** `feature/trizel-kt`
**Last updated:** 2026-06-12
**Status:** Three features shipped. Re-assignment / cancel-after-accept (Section 6) is now **BUILT** (DB guards + server actions + RLS regression suite). Nothing pending.

This doc lets a fresh context window continue without re-deriving anything.

---

## 0. TL;DR — what to do next

Nothing pending. The **"Re-assignment & cancel-after-accept"** work (Section 6) is built — see **Section 6.3** for exactly what shipped. Remaining items are the non-blocking follow-ups in Section 9.

---

## 1. The two features already built

### A. Purchase Order → LSP assignment (shipper assigns a PO to a vendor/LSP)
A shipper compares vendor rate-card lanes for a PO (cost / transit / charges, "lowest cost" + "fastest" highlights), assigns the PO to an LSP (per-row drawer or route-validated bulk), and the LSP accepts/declines under **Assigned POs**. On accept, a **draft shipment** is auto-created (owner = shipper, tagged with the vendor relationship) and linked to the PO.

### B. Model 2 — cross-account shared shipments
A shipment is shared between **its owner (shipper)** and **the LSP named by `shipments.vendor_relationship_id`** — and ONLY those two accounts (strict RLS). Both can view + edit shipment fields, status, HBL, the full milestone timeline, **containers**, and **documents**. Built in 3 phases.

---

## 2. Commits (all on `feature/trizel-kt`)

| Commit | What |
|---|---|
| `8ffa01bc` … `5a9122ef` (earlier) | PO→LSP assignment: matcher, assign/cancel/accept/decline actions, shipper assign UI (detail + list drawer + bulk), LSP Assigned POs UI, nav, seed, e2e |
| `65993e95` | fix: `rate_card_version_history` view (joined `auth.users` under `security_invoker` → broke for app users); now sources email from `public.accounts` |
| `be845c18` | Model 2 **Phase 1 core**: `is_shipment_party` + additive RLS on shipments / eta_history / audit_log + shipper-role permission alignment; cross-account list/detail/update |
| `8ffa01bc` | Model 2 **Phase 1** linking (create-shipment counterparty selector + assign-to-existing) + list counterparty badge |
| `49b65b68` | Model 2 **Phase 2**: cross-account **containers** (RLS + queries/actions) |
| `56b0b994` | Model 2 **Phase 3**: cross-account **documents** (table RLS + storage-bucket RLS) |
| `6c650b24` | fix: Assigned-POs detail dialog always renders `DialogTitle` (Radix a11y) |

> Note: git commit author is auto-derived (`senthilkumara@…local`). Set `git config user.name/email` if desired.

---

## 3. Key architecture & conventions (FOLLOW THESE)

- **DB changes = new migration file** in `apps/web/supabase/migrations/<UTC-timestamp>_<name>.sql`. Get timestamp via `date -u +%Y%m%d%H%M%S`. Apply LOCALLY with `pnpm --filter web supabase migration up --local` (**NEVER reset**). Then `pnpm supabase:web:typegen` if tables/columns/functions changed.
- **Every migration ships a rollback** in `docs/migrations-rollback/<same-name>.down.sql` (drops only what it added).
- **RLS = additive**: never modify existing policies; add new, separately-named permissive policies (PostgreSQL OuRs permissive policies). Existing single-account behaviour must stay intact.
- **The cross-account authorization primitive** is `public.is_shipment_party(p_account_id uuid, p_vendor_relationship_id uuid, p_level text)` — `'view'` or `'manage'`. SECURITY DEFINER, `search_path=''`. Returns true if the user can_view/can_manage shipments on the owner account OR on either side of the vendor relationship. **Reuse this everywhere.**
- **Cross-account server reads**: load by id / shipment_id and **rely on the RLS party policy** (drop `.eq('account_id', accountId)`). For write actions, additionally call `is_shipment_party(...,'manage')` via `client.rpc` as defence-in-depth, target by id, and write child rows (audit / eta history) under the **shipment owner's** account_id so both parties see complete history.
- **File-size rule (client request): keep each script file 200–300 lines; do NOT grow files already >300 lines** — put new logic in new files. (Exception already noted: `shipment-queries.ts` is ~337; isolate new logic in `shipment-scope.ts`.)
- **All `SECURITY DEFINER` functions** must `SET search_path = ''` (advisor-checked).
- **Coding standards**: server actions use `enhanceAction` + Zod + `try/catch` + `getLogger`, return `{ success, error }`; non-fatal side effects (notifications) are logged, never throw.

---

## 4. Where the code lives

### PO → LSP assignment
- Shipper server: `apps/web/app/home/[account]/purchase-orders/_lib/server/`
  - `po-assignment-schemas.ts`, `po-assignment-queries.ts` (`getMatchingVendorLanesForPo`, `getPoAssignment`), `po-assignment-actions.ts` (`assignPoToLspAction`, `cancelPoAssignmentAction`), `po-assignable-vendors.ts` (batched list matcher), `po-route-utils.ts`, `po-bulk-assignment-actions.ts`, `po-assignment-schemas.ts` (`BulkAssignPosToLspSchema`).
  - `use-po-selection.ts` (list multi-select hook).
- Shipper UI: `purchase-orders/_components/` — `po-assignment-section.tsx`, `po-assignment-status-badge.tsx`, `po-vendors-cell.tsx`, `po-bulk-assign-bar.tsx`, `vendor-compare-table.tsx`, `vendor-comparison-drawer.tsx`; page `purchase-orders/[id]/assign-vendor/`.
- LSP server: `app/home/[account]/assigned-pos/_lib/server/` — `assigned-po-queries.ts`, `assigned-po-actions.ts` (`acceptPoAssignmentAction`, `declinePoAssignmentAction`, `getAssignedPoDetailAction`).
- LSP UI: `assigned-pos/page.tsx`, `assigned-pos/_components/assigned-pos-client.tsx`.
- Nav item "Assigned POs" in `apps/web/config/team-account-navigation-enhanced.config.tsx` (LSP routes).

### Model 2 shared shipments (extends the existing **Shipments** module — single source of truth, no second module)
- `shipments/_lib/server/shipment-scope.ts` (NEW): `getShipmentRelationshipIds`, `shipmentScopeOr` (broadens list/KPI to own + linked-relationship shipments), `getCounterparties`.
- `shipments/_lib/server/shipment-queries.ts`: list/KPI use the scope filter (`.or(shipmentScopeOr(...))`).
- `shipments/[shipmentId]/_lib/server/shipment-detail-queries.ts`: `getShipmentDetail` / `getShipmentContainers` load by id (RLS party).
- `shipments/_lib/server/shipment-actions.ts`: `updateShipmentAction` (party-authorized, by id); `createShipmentAction` carries optional `vendorRelationshipId`.
- `shipments/_lib/server/shipment-mutations.ts`: `createShipment` persists `vendor_relationship_id`.
- `shipments/_lib/server/milestone-actions.ts`: `updateMilestone` (party-authorized, audit/eta under owner account).
- `shipments/_lib/server/shipment-link-actions.ts` (NEW): `assignShipmentCounterpartyAction` (link/unlink existing shipment), `getLinkableCounterpartiesAction`.
- `shipments/container/[containerId]/_lib/server/container-detail-actions.ts`: `updateContainerMilestoneAction` (party-authorized).
- `shipments/_lib/server/container-queries.ts`: `getContainerDetail` by id (RLS party).
- `shipments/_lib/server/document-actions.ts` / `document-queries.ts`: unchanged — already rely on RLS (download/list/upload via the user's client → storage RLS).
- UI: `shipments/_components/create-shipment-dialog.tsx` (counterparty selector), `shipment-table.tsx` (counterparty badge, fetches via `getLinkableCounterpartiesAction`), `shipment-dashboard.tsx` (passes `accountId` to table), `shipments/[shipmentId]/_components/assign-counterparty-control.tsx` (NEW — assign existing shipment to LSP/customer on detail page).

---

## 5. DB objects added (Model 2)

Migrations (apply order by timestamp; all already applied locally):
- `20260610191246_create_po_lsp_assignments.sql` — `po_lsp_assignments` table + `po_lsp_assignment_status` enum + RLS + additive PO read policies for assigned LSP.
- `20260612070912_shipment_cross_account_party_access.sql` — `is_shipment_party()` + additive RLS on `shipments` (select/update), `shipment_eta_history` (select/insert), `shipment_audit_log` (select/insert) + grant shipper roles `shipments.view`+`shipments.manage`.
- `20260612110313_fix_rate_card_version_history_auth_users.sql` — view fix.
- `20260612121603_shipment_containers_party_access.sql` — additive party RLS on `shipment_containers`.
- `20260612122930_shipment_documents_party_access.sql` — `kit.get_storage_path_entity_type/_entity_id`, `is_shipment_document_party()`, additive party RLS on `shipment_documents` table + `shipment-documents` storage objects.

Key facts:
- Document storage path = `<ownerAccountId>/<entity_type>/<entity_id>/<file>` (entity_type `hbl`→shipment id; `container`→container id). Storage policy resolves the shipment from the path so it authorizes even at upload time.
- `shipment_documents.entity_type` is an **enum** (`document_entity_type`) — cast `entity_type::text` when calling helpers in policies.
- `shipments` status enum: `created, booked, in_transit, arrived, customs, delivered, completed, cancelled` (`cancelled` added in Section 6 — terminal voided state).
- `role_permissions` identity sequence can lag behind seeded explicit ids — when inserting role_permissions in a migration, first `select setval(pg_get_serial_sequence('public.role_permissions','id'), greatest((select coalesce(max(id),1) from public.role_permissions),1));`

---

## 6. Re-assignment & cancel-after-accept (BUILT)

### 6.1 Problem & approved decisions
**Today's gaps:** (1) cancelling an *accepted* assignment leaves the draft shipment fully editable by the de-assigned LSP and the shipper; (2) the accept step finds a shipment by PO and only sets `vendor_relationship_id` if null → on re-assignment the new LSP gets no access and the old keeps it (stale link).

**Client-approved decisions:**
1. On cancel-after-accept → **void the shipment** (mark `cancelled`) and make it **read-only for everyone**.
2. **Block** cancelling an accepted assignment once its shipment has progressed **past `created`** (clear error). (Business rule: extra/split shipments are only created after the shipment starts, and you can't cancel once started.)
3. **One shipment per assignment** — track via a new `po_lsp_assignments.shipment_id` pointer; cancel/void & re-accept act on exactly that shipment, never on manual split shipments.
4. Re-assignment of the **same PO to the same LSP** → a **brand-new shipment** each time.
5. Old LSP keeps **(a) read-only visibility** of the cancelled shipment (history) — do NOT null out its `vendor_relationship_id`.

### 6.3 What shipped (implementation as built)

**Migrations (+ rollbacks in `docs/migrations-rollback/`):**
- `20260612154813_add_cancelled_shipment_status.sql` — adds `'cancelled'` to `public.shipment_status` (own migration so the value commits before use; enum values can't be dropped → down is a documented no-op).
- `20260612154814_po_assignment_shipment_pointer_and_cancel_guard.sql`:
  - `po_lsp_assignments.shipment_id uuid → shipments(id) on delete set null` (+ index) — the one-shipment-per-assignment pointer.
  - `public.is_shipment_manageable(p_shipment_id uuid)` SECURITY DEFINER, `search_path=''` — returns `is_shipment_party(owner, rel, 'manage') AND status <> 'cancelled'`. **Reuse this in every write action** (replaces the raw `is_shipment_party(...,'manage')` call).
  - `public.prevent_cancelled_shipment_update()` + `BEFORE UPDATE` trigger on `shipments` — hard DB guard: raises (`check_violation`, message "This shipment has been cancelled and is read-only.") on any update where `OLD.status='cancelled'`. The transition *into* `cancelled` is allowed.

**Server:**
- `acceptPoAssignmentAction` (`assigned-pos/_lib/server/assigned-po-actions.ts`) — **always creates a fresh shipment** on accept (removed the reuse-existing-link / set-rel-only-if-null logic), tags it with the accepting LSP's `vendor_relationship_id`, writes `po_lsp_assignments.shipment_id`, and still maintains the `po_shipment_links` junction.
- `cancelPoAssignmentAction` (`purchase-orders/_lib/server/po-assignment-actions.ts`) — for an *accepted* assignment, loads `assignment.shipment_id`; if that shipment's status is **past `created`** returns `{success:false, error:'…already started…'}`; otherwise sets the shipment `status='cancelled'` (keeps `vendor_relationship_id` so the old LSP keeps read-only history).
- Write-path guards now call `is_shipment_manageable` (rejects cancelled + non-party): `updateShipmentAction`, `updateMilestone`, `updateContainerMilestoneAction`, `assignShipmentCounterpartyAction`, and `uploadDocumentAction` (resolves the parent shipment from `hbl`/`container` entity first). `UpdateShipmentSchema.status` intentionally does **not** include `cancelled` (voiding is only via cancel-after-accept).

**Tests:** `apps/web/supabase/tests/shipment-reassignment-cancel-rls.test.sql` — 13-assertion pgTAP suite (runs under the `supabase test db` harness which provides the basejump helper extension) covering: party can manage while `created`; void → read-only for both parties + trigger hard-block; old LSP retains read-only history; re-assign to different LSP → new LSP manages, old LSP can't see it; same-LSP re-assign → fresh shipment; unrelated LSP denied throughout. Verified locally via the Section 7 RLS-simulation pattern (all 13 pass). The "cancel blocked past `created`" rule lives in `cancelPoAssignmentAction` (action layer), not the trigger.

### 6.2 Implementation plan (original — for reference)

**DB migration (+ rollback):**
1. `alter type public.shipment_status add value if not exists 'cancelled';` (enum add value — note: cannot be done inside a txn with its use in same migration in some PG versions; if `migration up` complains, put the ADD VALUE in its own migration before the one that uses it).
2. `alter table public.po_lsp_assignments add column shipment_id uuid references public.shipments(id) on delete set null;`
3. Make a `cancelled` shipment read-only for everyone: update `public.is_shipment_party` so that for `p_level='manage'` it returns **false** if the shipment is cancelled. Simplest robust approach: add a wrapper or check at the action layer AND add an RLS guard. Recommended: keep `is_shipment_party` as-is (it doesn't know status) and instead add to each shipment **UPDATE** party/owner policy a `... AND status <> 'cancelled'` — BUT existing policies can't be modified (additive rule). Cleanest: create `public.is_shipment_manageable(shipment_id uuid)` SECURITY DEFINER that returns `is_shipment_party(owner, rel, 'manage') AND status <> 'cancelled'`, and have the **write server actions** call it; for the DB guard, add a new restrictive policy is not OR-compatible, so prefer enforcing read-only in the actions (defence in depth) + a CHECK-style trigger if a hard DB guard is required. **Decision for builder:** enforce read-only primarily in the write actions (all of them already load the shipment); optionally add a `BEFORE UPDATE` trigger on `shipments` that raises if `OLD.status='cancelled'` (covers all child writes too). A trigger is the cleanest hard guard — recommend it.

**Server:**
4. `acceptPoAssignmentAction`: **always create a fresh shipment** (ignore cancelled ones when checking existing links), set `vendor_relationship_id` to the accepting LSP, and write `po_lsp_assignments.shipment_id`. Remove the "reuse PO shipment / set rel only-if-null" logic.
5. `cancelPoAssignmentAction`: if assignment was `accepted` → load `assignment.shipment_id`; if that shipment's status is past `created` → return `{success:false, error:'shipment already started…'}`; else set shipment `status='cancelled'` (keep its `vendor_relationship_id`), notify both parties.
6. Write-path guards: `updateShipmentAction`, `updateMilestone`, `updateContainerMilestoneAction`, document upload/`assignShipmentCounterpartyAction` → reject when the shipment status is `cancelled`. (A `BEFORE UPDATE` trigger on `shipments` raising on `OLD.status='cancelled'` is the belt-and-braces option; container/doc/eta writes target child tables, so guard those in the actions.)

**Tests (Playwright + RLS sim):**
- void → cancelled shipment read-only for BOTH parties; old LSP retains read-only history.
- re-assign to a **different** LSP → new LSP can view+edit new shipment, old LSP cannot see it.
- re-assign to **same** LSP → fresh shipment.
- cancel **blocked** once shipment status > `created`.
- unrelated LSP denied throughout (negative test).

---

## 7. How to run & verify (local)

- Local Supabase is running (DB `postgresql://postgres:postgres@127.0.0.1:54322/postgres`). **Never reset.**
- Apply a migration: `pnpm --filter web supabase migration up --local`; then `pnpm supabase:web:typegen`.
- Typecheck: `pnpm --filter web typecheck` (must be 0). Lint a file: `cd apps/web && npx eslint "<path>"` (admin-query `any` warnings are acceptable).
- **Dev server for e2e:** the project's app must be on a clean port (port 3000 is occupied by an unrelated app on this machine). Run:
  `pnpm --filter web exec next dev --port 3100` (kill stale: `pkill -f "next dev"; rm -f apps/web/.next/dev/lock`).
- e2e: `BASE_URL=http://localhost:3100 pnpm --filter web-e2e exec playwright test <spec> --no-deps --workers=1 --retries=0 --reporter=line`
  - `--no-deps` skips the unrelated TOTP `[setup]` project. Seeded users have **no MFA** → plain email+password sign-in.
  - Existing specs: `po-lsp-assignment.spec.ts`, `po-list-assignment.spec.ts`, `shipment-cross-account.spec.ts`, plus the page object `po-assignment.po.ts`.
  - Dev-mode RSC can transiently double-render → use `toHaveCount(1)` waits and exact-text row matching (already applied in specs).
- RLS simulation pattern (in Supabase SQL):
  ```sql
  set local role authenticated;
  select set_config('request.jwt.claims','{"sub":"<user-uuid>","role":"authenticated"}', true);
  -- then run the query as that user
  ```

---

## 8. Seed / test data (local)

Accounts (all team accounts; users password `testingpassword`, no MFA):
- Shipper **Lovisa Corp** `b4000000-0000-0000-0000-000000000004` slug `lovisa-corp`, owner `lovisa@trizel.ai` (`a6…0006`).
- LSP **Seko Logistics** `b5…0005` slug `seko-logistics`, owner `sekologistics@trizel.ai` (`a7…0007`), rel `fa14992d-8e02-4bf7-a048-21375e0c9366`.
- LSP **CIMC** `b6…0006` rel `5ff38968-…`; LSP **DP World** `b7…0007` slug `dp-world`, owner `dpworld@trizel.ai` (`a9…0009`), rel `289bf3a5-…`; LSP **Yusen** `b8…0008` rel `ced95eaa-…`.

Seed files (idempotent, applied): `apps/web/supabase/seeds/po-assignment-seed.sql` (Lovisa AU PO demos LOV-AU-DEMO-01/02 + Seko/DP World AU rate cards), `po-assignment-routes-seed.sql` (UK / US / France showcase routes: 2-vendor trade-off, 4-lane/3-vendor, single-vendor). Re-apply with `psql "$LOCAL_DB" -f <file>`.

Demo PO ids: `0a551611-1111-1111-1111-00000000000{1..5}`. Rate cards `0a55ca5d-…`, lanes `0a551a0e-…`.

---

## 9. Known caveats / follow-ups (not blocking)
- `shipment-queries.ts` is ~337 lines (>300) — candidate for a split (separate KPI/list/scope). New logic was isolated in `shipment-scope.ts`.
- Per-PO **LCL/CBM costing** (option "b" from the PO-assignment design) was deferred — comparison shows rate-card lane charges, not volume-priced totals. Fine for FCL; needed only if comparing LCL by volume.
- Container/document **cross-account UI editing** verified via RLS simulation, not a full browser e2e (would need real file uploads). Add Playwright coverage if desired.
- The `master_bills` table has RLS policies but RLS is **disabled** (pre-existing security advisor ERROR, unrelated to this work) — worth fixing separately (`alter table public.master_bills enable row level security;` in a migration).
