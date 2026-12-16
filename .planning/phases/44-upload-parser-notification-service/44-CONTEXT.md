# Phase 44: Upload Parser + Notification Service - Context

**Gathered:** 2026-05-01
**Status:** Ready for planning

<domain>
## Phase Boundary

Extend the shipment CSV upload parser with two new top-level statuses (`'no_po'`, `'unmatched'`) so no row is ever rejected or silently dropped due to PO state, and add a dedicated `upload-notification.service.ts` that emits exactly one aggregated in-app notification + one aggregated email per upload batch when unmatched or blank-PO rows were imported.

In scope: parser logic in `apps/web/app/home/[account]/shipments/_lib/server/upload-actions.ts`, `ParseResult.summary` count fields, new service file co-located with upload-actions, Vitest coverage of new branches.

Out of scope (other phases): UI pills (Phase 45), mapping view (Phase 46), Path A auto-link extension (Phase 47), schema/migration (Phase 43 — done).

</domain>

<spec_lock>
## Locked by ROADMAP success criteria (do NOT re-discuss)

- New top-level statuses `'no_po'` and `'unmatched'` (additive to current `update | create | skip | error` union).
- Blank PO field → `status = 'no_po'`, `rawPoReference = null`. Never `'error'`, never dropped.
- PO Number provided but absent from `purchase_orders` → `status = 'unmatched'`, `rawPoReference = <verbatim CSV value>`. Never `'error'`.
- `ParseResult.summary` gains `unmatchedCount` and `noPoCount` alongside existing `updateCount / createCount / skipCount / errorCount` (note: existing parser uses `updateCount`/`createCount`, not `matchedCount` as the ROADMAP wording suggests — see D-04).
- New file `upload-notification.service.ts` exists.
- When a confirmed batch has `unmatchedCount + noPoCount ≥ 1`, the service inserts exactly ONE `notifications` row (`channel = 'in_app'`, `type = 'warning'`) AND attempts exactly ONE email send. Never one notification per row.
- Mailer failure caught and logged as a warning; non-fatal — the shipment import is NOT rolled back.
- Vitest: 9/9 baseline `upload-actions` tests stay green + ≥2 new tests for `'no_po'` branch + ≥2 new tests for `'unmatched'` branch, all in the same commit as the parser change.

</spec_lock>

<decisions>
## Implementation Decisions

### Parser branching
- **D-01:** Extend the existing Phase 42 batched lookup against `purchase_orders` (currently at upload-actions.ts:594+) to also drive unmatched classification. Single IN-list query per upload — same DB cost as today. After the post-loop lookup returns, walk the `'create'` rows: if a row's normalized `poNumber` is non-blank and absent from the result set, reclassify it from `'create'` to `'unmatched'` and set `rawPoReference` to the verbatim CSV cell value (pre-normalization). No per-row purchase_orders query.
- **D-02:** `'no_po'` classification happens inline at the start of the row loop, replacing today's early-return `status: 'error', errorReason: 'PO Number is required'` branch (upload-actions.ts:355-368). Blank/whitespace-only PO field → `status: 'no_po'`, `poNumber: ''`, `rawPoReference: null`, no shipments lookup, no purchase_orders lookup.
- **D-03:** `rawPoReference` is the **pre-normalization** CSV value for unmatched rows (verbatim, including original case/whitespace per success criterion #2 — `'LOV-UNKNOWN'` must round-trip). For `'no_po'` rows it is `null`. For `'matched'`/`'create'`/`'update'`/`'skip'`/`'error'` rows it is `undefined` / not set (carried as optional field on `ParsedRow`).
- **D-04:** `ParseResult.summary` field naming. Existing parser uses `updateCount` and `createCount` (renamed from `importCount` per Phase 26 D-09/D-10); the ROADMAP success criterion #4 mentions `matchedCount` which doesn't actually exist in the codebase. Decision: keep existing `updateCount`/`createCount`/`skipCount`/`errorCount`, ADD `unmatchedCount` and `noPoCount`. Do not rename existing fields. Researcher must verify `matchedCount` is not consumed downstream and the ROADMAP wording is informal.

### Update-vs-create dedup for no_po / unmatched rows
- **D-05:** For `'matched'`/`'create'`/`'update'` rows, dedup continues to use `po_number` lookup against `shipments` (no change from today).
- **D-06:** For `'no_po'` and `'unmatched'` rows, dedup falls back to `shipment_number` lookup. If the CSV `shipment_number` cell is non-blank AND a shipment with that `shipment_number` exists for this account, the row's status stays `'no_po'` / `'unmatched'` BUT the row carries `shipmentId` populated and a flag indicating it's an update against the existing shipment (the parser still needs to expose update-vs-create semantics to the confirm step). If the shipment_number is blank or no match → row is a create.
- **D-07:** Implement the shipment_number fallback as a single batched query: post-loop, collect every `(account_id, shipment_number)` pair from no_po + unmatched rows where shipment_number is non-blank, run one `.in('shipment_number', […])` against `shipments`, stamp `shipmentId` back. Same pattern as the Phase 42 batched purchase_orders lookup. This adds ONE additional DB query per upload (only when no_po / unmatched rows exist).
- **D-08:** Status union does NOT split into `'no_po_create' | 'no_po_update' | 'unmatched_create' | 'unmatched_update'`. The top-level `status` stays `'no_po'` or `'unmatched'` per the success criterion's exact wording. The create-vs-update semantic for the confirm step is carried by `shipmentId` being null (create) or non-null (update). Phase 45 confirm loop branches on `status` for pill rendering AND on `shipmentId` for insert-vs-upsert.

### Notification service location & invocation
- **D-09:** Service file: `apps/web/app/home/[account]/shipments/_lib/server/upload-notification.service.ts`. Co-located with `upload-actions.ts` per Makerkit route-specific service pattern. Not in `@kit/notifications` (the per-row notification primitives there are reused, but the upload-aggregation logic is shipment-feature-specific).
- **D-10:** Single exported factory `createUploadNotificationService(client)` returning a class with one method `notifyUploadOutcome({ accountId, fileName, summary })` that:
  1. Returns early (no-op) if `summary.unmatchedCount === 0 && summary.noPoCount === 0`.
  2. Inserts ONE `public.notifications` row via `@kit/notifications/api` (`createNotificationsService(client).createNotification(...)`) — `channel = 'in_app'`, `type = 'warning'`, `account_id = accountId`, body and link per D-13/D-14.
  3. Sends ONE email via `@kit/mailers` to the resolved recipient (D-12) with subject and body per D-13.
  4. Step 2 failure throws (the in-app notification is the load-bearing artifact for Phase 45 UI). Step 3 failure is caught, logged at `warn` level via `@kit/shared/logger`, and swallowed (spec-locked).
- **D-11:** The confirm/save server action (the action that persists the previewed rows — currently in `apps/web/app/home/[account]/shipments/_lib/server/upload-actions.ts` or a sibling action; researcher to confirm exact location) `await`s `notifyUploadOutcome(...)` AFTER the upsert/insert succeeds. Awaited — not fire-and-forget — for deterministic Vitest coverage and so a logged mailer failure surfaces in the same request scope.

### Recipient resolution + body wording (Claude's discretion — defaults)
- **D-12:** Email recipient = every account member with `shipments.manage` permission (use existing `public.has_permission(user_id, account_id, 'shipments.manage'::app_permissions)` via `accounts_memberships` join). If zero such members exist (edge case), fall back to the account's `primary_owner_user_id` and pull email from `auth.users.email` via the admin client. One email is sent per recipient — but this still counts as "exactly one email send per batch" if we interpret "send" as "one mailer invocation" rather than "one envelope"; **researcher should confirm with the user whether 'one email' means one envelope (BCC all recipients) or one-per-recipient (multiple envelopes, one mailer call each)**. Default for planning: BCC all recipients → one envelope.
- **D-13:** In-app body wording: `Upload {fileName} imported {unmatchedCount} unmatched and {noPoCount} blank-PO shipment(s). Review in Unmatched POs.` Email subject: `Action required: {unmatchedCount + noPoCount} shipment(s) need PO mapping`. Email body mirrors the in-app body plus the link.
- **D-14:** In-app `link` column and email link href both point at `/home/{accountSlug}/shipments/unmatched-pos` — the Phase 46 route. The route does not exist yet in Phase 44; the link is a placeholder that resolves correctly once Phase 46 ships. Acceptable per ROADMAP Phase 46 success criterion #1 which defines that route. No 404 risk in production because Phase 44 ships only as part of the v1.12 milestone alongside Phase 46.

### Test coverage
- **D-15:** New Vitest tests added to `apps/web/app/home/[account]/shipments/_lib/server/__tests__/` (existing `upload-actions.upsert.test.ts` is the test surface — add a sibling file `upload-actions.po-optional.test.ts` to keep diffs reviewable). At least:
  - 2 tests for `'no_po'`: blank PO field → `status='no_po'`, `rawPoReference=null`, summary `noPoCount` increments; blank PO + matching `shipment_number` → `shipmentId` populated (update path).
  - 2 tests for `'unmatched'`: unknown PO `'LOV-UNKNOWN'` → `status='unmatched'`, `rawPoReference='LOV-UNKNOWN'` verbatim; unmatched PO + matching `shipment_number` → `shipmentId` populated.
- **D-16:** Add a Vitest unit test file for `upload-notification.service.ts` (`__tests__/upload-notification.service.test.ts`) covering: no-op when both counts zero; single in-app insert when counts ≥ 1; mailer rejection caught and logged (does not throw); recipient resolution falls back to primary owner when no members have permission. Mock `createNotificationsService`, `@kit/mailers`, and the recipient-resolution query.
- **D-17:** Confirm-action integration test (light): mock the parser output with one `'no_po'` and one `'unmatched'` row, run the confirm action, assert `notifyUploadOutcome` was called exactly once with the expected summary. Use existing test patterns in `upload-actions.upsert.test.ts`.

### Deploy / workflow guards
- **D-18:** No schema changes in Phase 44 — phase is application-layer only. No `db push`, no migration. User runs only `pnpm --filter web test upload-actions` and `pnpm --filter web build` to verify.
- **D-19:** Researcher must verify the **exact location of the confirm/save server action** before planning. Phase 41 docs name it "save action upsert pos insert line items confirmed state" but Phase 44 is for shipments — there's a parallel save action in shipments. Read upload-actions.ts and any sibling action files to confirm the call site for the new service.

### Folded todos
- None applicable to Phase 44 from `.planning/todos/` at gather time.

### Claude's Discretion
- Internal helper function names (e.g., `classifyUnmatched`, `resolveShipmentIdsByNumber`) — implementer's call.
- Logger context names — follow existing `upload-actions` convention.
- Exact column ordering in test fixtures — match the existing `upload-actions.upsert.test.ts` style.
- BCC vs per-envelope email send (D-12) — researcher to confirm with user during /gsd-plan-phase.

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Direct phase inputs
- `.planning/ROADMAP.md` lines 181–196 — Phase 44 goal + 5 success criteria.
- `.planning/REQUIREMENTS.md` §POOPT-PARSE (01–04) and §POOPT-NOTIFY (01–03).
- `.planning/phases/43-schema-foundation/43-CONTEXT.md` — Phase 43 decisions; Phase 44 builds on `shipments.po_number nullable`, `shipments.po_link_status` enum column, `shipments.raw_po_reference` text column.

### Existing parser (the file being modified)
- `apps/web/app/home/[account]/shipments/_lib/server/upload-actions.ts` (923 lines)
  - lines 75–102: `ParsedRow` and `ParseResult` interfaces — extend with `'no_po'`/`'unmatched'` and `rawPoReference?: string | null`.
  - lines 355–411: per-row PO/shipments lookup — replace blank-PO `'error'` branch with `'no_po'` (D-02).
  - lines 588–610: Phase 42 post-loop batched purchase_orders lookup — extend with unmatched classification (D-01).
- `apps/web/app/home/[account]/shipments/_lib/server/__tests__/upload-actions.upsert.test.ts` — existing 9-test baseline; add sibling `upload-actions.po-optional.test.ts`.

### Notification primitives
- `packages/features/notifications/src/server/notifications.service.ts` — `createNotificationsService(client).createNotification({ account_id, type, body, link, channel })`. Reused as-is.
- `apps/web/supabase/schemas/11-notifications.sql` — `notifications` table; channel enum (`'in_app' | 'email'`); type enum (`'info' | 'warning' | 'error'`); body varchar(5000); link varchar(255).
- `packages/mailers/CLAUDE.md` and `packages/mailers/core` — mailer interface for the email send.

### Permission resolution
- `apps/web/supabase/schemas/06-roles-permissions.sql` — `public.has_permission(user_id, account_id, permission_name)`.
- `apps/web/supabase/schemas/51-inaudit-permissions.sql` — `app_permissions` enum; verify `shipments.manage` exists (CLAUDE.md lists it).
- `apps/web/supabase/schemas/05-memberships.sql` — `accounts_memberships` for the recipient-list join.

### Logging + framework patterns
- `packages/shared/src/logger/logger.ts` — `getLogger()` for the `warn`-level mailer failure log.
- `CLAUDE.md` §"Server Actions Implementation" — `enhanceAction` from `@kit/next/actions`; researcher to verify whether confirm action already uses it.
- `CLAUDE.md` §"Error Handling & Logging" — structured logger context shape `{ name, ...ctx }`.

### Phase 42 precedent
- `apps/web/app/home/[account]/shipments/_lib/server/upload-actions.ts:588-610` — batched purchase_orders lookup; Phase 44 D-01 mirrors this pattern.
- `kit.normalize_po_number(text)` (schema 78 / migration 20260429231314) — already used in upload-actions.ts:252; Phase 44 reuses unchanged.

### Project-level guards
- `CLAUDE.md` §"Server Actions Implementation" — `enhanceAction`, Zod schema, auth: true.
- `CLAUDE.md` §"Migration Workflow" — N/A for Phase 44 (no schema changes), but reaffirms: never run reset, never run db push.
- Auto-memory `feedback_supabase_db_push.md` — N/A in Phase 44.

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- **Phase 42 batched purchase_orders lookup** at upload-actions.ts:594+ — extend in place for unmatched classification. Same `account_id`-scoped IN-list query, just walk the result set differently.
- **`kit.normalize_po_number(text)`** SQL function and its TypeScript mirror at upload-actions.ts:252 — already canonical; reused unchanged for the unmatched-vs-matched comparison key.
- **`createNotificationsService`** at `packages/features/notifications/src/server/notifications.service.ts` — single `createNotification(params)` method; Phase 44 wraps it.
- **`@kit/mailers` core** — existing mailer abstraction; researcher to confirm send signature (likely `mailer.send({ to, subject, html, text })`).
- **`getLogger()`** from `@kit/shared/logger` — used throughout server actions; Phase 44 reuses the same pattern in the new service.

### Established Patterns
- **Route-specific service files** in `apps/web/app/home/[account]/<feature>/_lib/server/` — Phase 44 service file follows this exactly.
- **Batched lookups post-loop** instead of per-row queries (Phase 42 / Phase 26) — Phase 44 D-01 and D-07 follow.
- **Vitest unit tests under `__tests__/`** mirroring the action filename — Phase 44 D-15/D-16 follow.
- **`enhanceAction` for confirm/save server actions** — confirm the existing shipments confirm action uses this; Phase 44 does not change auth wiring.

### Integration Points
- `ParsedRow` type union expands from `'update' | 'create' | 'skip' | 'error'` to `'update' | 'create' | 'skip' | 'error' | 'no_po' | 'unmatched'`. Every consumer of `ParsedRow.status` (Phase 41 confirm action; Phase 40 review grid UI) is implicitly affected — but Phase 45 explicitly takes ownership of the UI side and the confirm-action update is already part of Phase 44 (the notification call site).
- `ParseResult.summary` shape grows two fields. Any TypeScript consumer using `summary.matchedCount` will break — none expected (D-04).
- The notifications table (`public.notifications`) — Phase 44 inserts via the existing service, no schema change.
- Email recipient query — joins `accounts_memberships` × `role_permissions` × `auth.users.email`; researcher to draft exact query.

### Risks / Watch-Outs
- **`'matchedCount'` ROADMAP wording vs `'updateCount'/'createCount'` codebase reality** (D-04) — researcher should grep for any consumer that expects `matchedCount` and confirm with the user that the fix is to extend, not rename.
- **`shipment_number` column** — Phase 44 D-06/D-07 assume `shipments.shipment_number` exists and is queryable per account. Researcher must verify the column name and that `(account_id, shipment_number)` is indexed (or accept the cost of a non-indexed lookup at upload time, which is small — uploads are bounded).
- **Empty CSV column for shipment_number** — common case; the no_po/unmatched fallback must skip the lookup when shipment_number is blank/whitespace.
- **One-email-per-batch interpretation** (D-12) — BCC vs per-recipient envelope needs user confirmation during plan-phase. Default to BCC.
- **`auth.users.email` access from a non-admin client** — recipient resolution requires reading email addresses for users in the same account. RLS may block this; researcher should confirm whether the confirm action runs server-side with the standard client (RLS on) or whether `getSupabaseServerAdminClient` is needed for the recipient query (with explicit auth check, per CLAUDE.md §"Admin Client Usage").
- **Test parallelism** — the new Vitest file should not share state with `upload-actions.upsert.test.ts`. Use independent mocks per file.

</code_context>

<specifics>
## Specific References

- New Vitest file: `apps/web/app/home/[account]/shipments/_lib/server/__tests__/upload-actions.po-optional.test.ts`.
- New Vitest file: `apps/web/app/home/[account]/shipments/_lib/server/__tests__/upload-notification.service.test.ts`.
- New service file: `apps/web/app/home/[account]/shipments/_lib/server/upload-notification.service.ts`.
- Modified file: `apps/web/app/home/[account]/shipments/_lib/server/upload-actions.ts` (parser + status union + summary fields + confirm-action call to notifier).
- Status union (final): `'update' | 'create' | 'skip' | 'error' | 'no_po' | 'unmatched'`.
- Summary fields (final): `{ updateCount, createCount, skipCount, errorCount, unmatchedCount, noPoCount }`.
- Mapping view URL placeholder: `/home/{accountSlug}/shipments/unmatched-pos` (Phase 46 route).
- In-app body template: `Upload {fileName} imported {unmatchedCount} unmatched and {noPoCount} blank-PO shipment(s). Review in Unmatched POs.`
- Email subject template: `Action required: {unmatchedCount + noPoCount} shipment(s) need PO mapping`.

</specifics>

<deferred>
## Deferred Ideas

- **Per-row notifications** — explicitly rejected by spec (must be aggregated). Out of scope forever; v1.12 treats unmatched as a batch concern.
- **Configurable recipient (e.g., Lovisa-admin role)** — defer; Phase 44 uses the `shipments.manage` permission set as the recipient list. If product wants a single named recipient, add an `accounts.notification_recipient_email` column in v1.13.
- **Real-time toast on the uploader's screen** when notification fires — out of scope; Phase 44 only ships the in-app notifications row and email.
- **Retry / dead-letter for failed mailer sends** — out of scope; spec locks "logged warning, non-fatal".
- **Path B auto-link via Container/HBL** — Phase 47 deferred to v1.13 per ROADMAP; not Phase 44's concern.
- **`matchedCount` rename** — explicitly NOT renaming `updateCount`/`createCount`; if downstream wants a single `matchedCount`, do it in a separate naming-cleanup phase.

</deferred>

---

*Phase: 44-Upload Parser + Notification Service*
*Context gathered: 2026-05-01*
