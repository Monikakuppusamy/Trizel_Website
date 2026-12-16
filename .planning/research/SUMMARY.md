# Research Summary — v1.12 ENH-ST-002 PO Optional on Shipment Upload

**Project:** Trizel — Phase 43 (ENH-ST-002)
**Domain:** Freight/Logistics SaaS — deferred entity linking, unmatched-reference reconciliation, PO-optional shipment import
**Researched:** 2026-05-01
**Confidence:** HIGH (all four researchers derived findings from direct codebase inspection)

---

## Executive Summary

Phase 43 is a brownfield extension to an existing shipment upload pipeline. The core problem is surgical: the current parser at `upload-actions.ts:362–373` hard-rejects any shipment row whose PO field is blank or unrecognised, causing the real-world failure of "37 rows uploaded, 37 errors." The fix requires making `shipments.po_number` nullable, adding a `raw_po_reference TEXT` staging column, bifurcating the parser into three branches (Matched / Unmatched / No PO), and surfacing unresolved rows through a dedicated mapping view and notification loop. Every requirement maps to existing stack primitives — zero new npm packages, zero new Supabase extensions.

The recommended approach is an application-layer state machine rather than a DB-generated column. A plain `po_link_status` enum column (`matched / unmatched / no_po`) on the `shipments` table is set by the parser on INSERT and updated by the mapping view confirm action on resolution. The Phase 42 trigger (`trg_purchase_orders_auto_link_shipments`) handles the existing "new PO auto-links an already-matched shipment" direction and must be extended for Section 4.6 Path A (new PO resolves an Unmatched shipment whose `raw_po_reference` normalizes to the new `po_number`). Section 4.6 Path B (No PO rows matched by Container/HBL) is blocked by a schema gap — `purchase_orders` does not currently carry `container_number` or `shipment_number` fields — and must be deferred.

The two critical risks are: (1) migration sequencing in the three-environment pipeline (Dev → QA → Prod), where schema drift from v1.11 is a documented failure mode — all migrations must be written idempotently with `IF NOT EXISTS` and `DO` block guards; and (2) normalization consistency — all PO reference comparisons (parser storage, auto-link SQL, manual resolution query) must use `kit.normalize_po_number()` as the single source of truth, never a TypeScript-side raw string comparison. A third risk specific to this feature is notification flooding: notifications must be aggregated per upload batch (one notification for N unresolved rows), not emitted per row.

---

## Key Findings

### Recommended Stack

No new libraries are required. The existing stack covers every Phase 43 requirement.

**Core technologies:**

- **Schema migration pipeline** (`supabase/migrations/`) — two surgical changes: drop NOT NULL on `po_number`, add `raw_po_reference TEXT` and `shipment_po_link_status` enum. Migration must be idempotent.
- **`shipment_po_link_status` Postgres enum** — new type with values `matched / unmatched / no_po`. Distinct from the existing `po_status` enum (`draft/active/shipped/closed`) on `purchase_orders`. Column name `po_link_status` on `shipments` avoids naming collision.
- **`upload-actions.ts` (TypeScript server action)** — three targeted changes: blank field → No PO branch, unrecognised reference → Unmatched branch, confirmed match → existing Matched branch. `ParsedRow.status` union gains `'no_po' | 'unmatched'`.
- **`@kit/ui/badge` (Shadcn)** — amber pill for Unmatched, grey pill for No PO. No new UI library.
- **`@kit/notifications/api` + `getMailer()`** — the "ADDM1-R4 framework" referenced in the spec is not a named library in the codebase; it is the existing `@kit/notifications/api` (in-app) and `@kit/mailers` (email) infrastructure, confirmed operational via the invoices module. ADDM1 is a user-supplied label for these two existing primitives.
- **`schemas/78-shipment-po-auto-link-trigger.sql`** — Phase 42 trigger, extended (not replaced) via `CREATE OR REPLACE` to handle Section 4.6 Path A Unmatched auto-link. No second trigger needed.

**What NOT to add:** Background job/cron, new permission enum values, GraphQL subscriptions, soft-delete, parallel notification system, or per-resolution events table.

### Expected Features

**Must have (table stakes for this feature to be shippable):**

- Two distinct unresolved states (Unmatched vs No PO) — resolution action differs per state; collapsing them hides operator error
- Never block or drop a row during import — 37-error failure is the immediate defect being fixed
- Store raw LSP reference verbatim in `raw_po_reference` — operators cannot map without seeing what the forwarder sent
- Visual pill indicators in Shipment List and Shipment Detail — operators must see data-quality state at point of display
- Mapping / Resolution View (Shipments → Unmatched POs) — first-class closure path for the import-time notification loop
- In-app notification on Unmatched or No PO import — creates the data-maintenance loop; uses existing `createNotificationsApi`
- Auto-link Path A on PO batch upload: `raw_po_reference` vs new `po_number`, confident-single-match only

**Should have (differentiators, in spec):**

- Email notification alongside in-app — closes loop when Lovisa is offline. Verify Resend/SMTP configured before treating as hard dependency.
- Aggregated import summary toast showing Unmatched/No PO counts after upload confirmation

**Defer to v1.13+:**

- Section 4.6 Path B: No PO rows auto-linked via Container/HBL — blocked by missing fields on `purchase_orders`. Flag in planning.
- Batch resolution (multi-select) from mapping view — not in spec
- Resolution audit trail entries in `shipment_audit_log` — easy add-on, not in 35 ACs

**Anti-features (explicitly must not build):**

- Auto-link on ambiguous match (multiple POs could apply) — spec is explicit: when in doubt, surface for manual resolution
- Collapsing Unmatched + No PO into a single NULL state — destroys the two-state distinction the mapping view depends on
- Storing `raw_po_reference` pre-normalized — column name "raw" is the contract; normalize at query time, not at storage time
- Per-row notification on bulk upload — a 37-row upload would generate 37 bell notifications

### Architecture Approach

This is a pure brownfield extension across four architectural layers: schema, parser, UI, and notification. All new code is added alongside existing code; no existing Phase 42 infrastructure is replaced. The trigger topology remains strictly unidirectional (`purchase_orders → po_shipment_links` via trigger; never `shipments → purchase_orders`). The mapping view follows the existing Server Component + server action pattern (no client-side Supabase calls for mutations). The notification service follows the `validation-notification.service.ts` pattern: admin client for INSERT, feature-flag gate, non-fatal error handling.

**Major components:**

1. **Schema 79 (`79-shipment-po-status.sql`)** — enum creation, column additions, backfill of existing rows to `matched`, partial index `WHERE po_number IS NULL` for mapping view query performance
2. **Upload parser extension (`upload-actions.ts`)** — No PO and Unmatched branches in `parseUploadTemplate`; corresponding confirm branches in `confirmTemplateImport`; `createShipment` in `shipment-mutations.ts` gains `poNumber: string | null`
3. **`po-link-status-pill.tsx`** — new component rendering amber/grey Badge or plain text based on `po_link_status`; used in `shipment-table.tsx` and `[shipmentId]/page.tsx`
4. **`upload-notification.service.ts`** — new service, single aggregated notification per upload batch (not per row), admin client, non-fatal
5. **`shipments/unmatched-pos/` route** — Server Component page, `unmatched-po-table.tsx` Client Component with `po-autocomplete-combobox.tsx` reuse, `resolvePoMapping` server action, nav registration in `team-account-navigation.config.tsx`
6. **Extended trigger function (`78-shipment-po-auto-link-trigger.sql`)** — `CREATE OR REPLACE` to add Path A: match `raw_po_reference` against `NEW.po_number` using `kit.normalize_po_number()` for Unmatched rows; confident-single-match guard; preserve `raw_po_reference` after resolution (do not null out — audit value)

**Files unchanged:** `po_shipment_links` table and RLS, `kit.normalize_po_number()`, `confirm_po_upload_one` RPC, `po-upload-actions.ts` confirm loop, `ShipmentListFilters`.

### Critical Pitfalls

1. **Migration sequencing in three-environment pipeline** — All migration SQL must use idempotent guards (`IF NOT EXISTS`, `DO $$ BEGIN ... EXCEPTION WHEN duplicate_object THEN NULL; END $$`). The NOT NULL drop, column add, enum creation, backfill, and partial index must all be in one migration file so QA and Prod can apply them atomically. No index in a separate migration after the constraint change. (Pitfalls 1, 4, 10)

2. **Naming collision: `po_link_status` vs `po_status`** — The new column on `shipments` must be named `po_link_status` with type `shipment_po_link_status`. The existing `po_status` enum (`draft/active/shipped/closed`) lives on `purchase_orders`. The spec uses "po_status" as a conceptual label in Section 4.5 — this is not the column name. Any plan, PR description, or code comment that uses "po_status" for the shipment-side state will cause confusion during review.

3. **Trigger NULL guard is mandatory, not optional** — After `po_number` becomes nullable, the Phase 42 trigger's join `kit.normalize_po_number(s.po_number) = kit.normalize_po_number(NEW.po_number)` produces `NULL = anything → FALSE` for No PO rows, which is safe by Postgres semantics but silent. Add an explicit `IF NEW.po_number IS NULL THEN RETURN NEW; END IF;` guard at the top of the trigger function for clarity. The Phase 43 trigger extension for Path A also needs a `pg_trigger_depth() > 1` cycle-break guard.

4. **Normalization consistency across all three callsites** — `kit.normalize_po_number()` is the single source of truth. Auto-link Path A must compare using `kit.normalize_po_number(s.raw_po_reference) = kit.normalize_po_number(NEW.po_number)` in SQL — never a TypeScript-side raw string comparison. Store verbatim in `raw_po_reference`; normalize at query time only. (Pitfalls 3, 9)

5. **Notification aggregation per batch, not per row** — Insert a single `notifications` row after the entire `confirmTemplateImport` loop completes. A 37-row CSV must produce exactly 1 notification row, not 37. Email must also be a single batched message. (Pitfall 6)

6. **Vitest regression — test-first discipline** — Run `pnpm test` for baseline 9/9 before touching the parser. Add new failing tests for Unmatched and No PO branches first. Then change parser. (Pitfall 5)

7. **Section 4.6 Path B is unimplementable at v1.12** — `purchase_orders` does not carry `container_number` or `shipment_number` fields. Path B must be explicitly closed as "deferred to v1.13" in the plan — do not leave it as a TODO in the implementation. (All four researchers flagged this independently.)

---

## Implications for Roadmap

Based on research, the natural sub-phase structure for Phase 43 is:

### Sub-Phase 43-A: Schema Foundation

**Rationale:** Every other sub-phase is blocked until the DB schema reflects the new states. TypeScript types are generated from the schema — the parser cannot compile against nullable `po_number` until `pnpm supabase:web:typegen` runs after the migration.

**Delivers:** Nullable `po_number`, `raw_po_reference varchar(100)`, `shipment_po_link_status` enum, `po_link_status` column with `'matched'` default (backward-compatible for all existing rows), partial index `WHERE po_number IS NULL`, extended trigger function for Path A (with NULL guard and pg_trigger_depth guard), migration file (idempotent).

**Addresses:** ACs 1.1–1.5 (schema), partial AC 6.1–6.5 (trigger foundation)

**Avoids:** Migration sequencing pitfalls (1, 4, 10); naming collision; trigger NULL propagation; trigger recursion

**Open question to close first:** Run `\d purchase_orders` to confirm container/HBL fields are absent. If absent, close Path B in plan; if present, Path B becomes implementable via additional trigger clause.

**Research flag:** LOW risk — no additional research needed.

### Sub-Phase 43-B: Upload Parser (Test-First)

**Rationale:** Parser changes are the core behavioral fix. Must follow 43-A (so types exist) and must be developed test-first to protect the 9/9 Vitest baseline.

**Delivers:** No PO branch, Unmatched branch, updated `ParsedRow` and `ConfirmImportSchema` types, `createShipment` nullable `poNumber`, duplicate-PO check skip for null. New Vitest tests for both new paths; 9 original tests remain green.

**Addresses:** ACs 2.1–2.5

**Avoids:** Dual-state conflation; raw vs normalized storage confusion; Vitest regression

**Research flag:** LOW risk.

### Sub-Phase 43-C: Notification Service

**Rationale:** Must exist before the confirm loop (43-D) can call it. Separating prevents the aggregation requirement from being forgotten during parser implementation.

**Delivers:** `upload-notification.service.ts` — single aggregated in-app notification per batch, single aggregated email (non-fatal if mailer unconfigured), admin client, feature-flag gate.

**Addresses:** ACs 5.1–5.3

**Avoids:** Notification flood (pitfall 6)

**Prerequisite check:** Verify Resend/SMTP configured in Dev/QA/Prod. If not, implement as non-fatal — do not block shipment import.

**Research flag:** LOW risk — exact copy of existing service pattern.

### Sub-Phase 43-D: Confirm Loop Extension

**Rationale:** Depends on parser types (43-B) and notification service (43-C).

**Delivers:** `'unmatched'` and `'no_po'` branches in `confirmTemplateImport` writing correct DB state; notification service called once after loop with counts; import result summary includes `unmatchedCount` and `noPoCount`.

**Addresses:** ACs 2.1–2.5 (confirm side), 5.1–5.3 (notification trigger)

**Research flag:** LOW risk.

### Sub-Phase 43-E: UI Pills

**Rationale:** Depends on 43-A (schema types) and query projection update. Can overlap with 43-D.

**Delivers:** `po-link-status-pill.tsx`; `shipment-queries.ts` updated projection; `shipment-table.tsx` PO column uses pill; `[shipmentId]/page.tsx` PO field uses pill with `raw_po_reference` shown alongside Unmatched pill.

**Addresses:** ACs 3.1–3.5

**Research flag:** LOW risk.

### Sub-Phase 43-F: Mapping / Resolution View

**Rationale:** Depends on schema, pills (visual contract for post-resolution state), and confirm action patterns.

**Delivers:** `shipments/unmatched-pos/page.tsx`, `unmatched-po-table.tsx`, `resolvePoMapping` server action (validates `shipments.manage` permission, updates shipment, upserts `po_shipment_links`, `revalidatePath`), nav item in `team-account-navigation.config.tsx`.

**Security requirement:** Server action validates `shipments.manage` as first call. Submitted `po_number` validated against `purchase_orders` for same `account_id` before UPDATE.

**Addresses:** ACs 4.1–4.5

**Avoids:** RLS blocking resolution UI (pitfall 8); client-side mutation anti-pattern

**Research flag:** LOW risk.

### Sub-Phase 43-G: Auto-Link Validation + UAT

**Rationale:** Trigger extension was written in 43-A but must be validated end-to-end with real Unmatched rows. UAT sequence: upload CSV with Unmatched row → amber pill → upload PO batch with matching PO → pill disappears.

**Delivers:** Confirmed end-to-end auto-link Path A; Path B explicitly closed in plan; all 7 AC sections UAT-verified; migrations pushed to Dev, QA, Prod; `/gsd-verify-work 43` run.

**Addresses:** ACs 6.1–6.5, 7.1–7.10

**Research flag:** MEDIUM risk — trigger extension SQL needs smoke-testing against local DB with Unmatched rows before QA push. The confident-single-match guard needs an explicit test case (two Unmatched rows with same `raw_po_reference` — neither should auto-link if the same PO matches both).

### Phase Ordering Rationale

- Schema first: TypeScript types are generated from DB schema; nothing else compiles without it.
- Parser before confirm loop: same file, same types; parser defines the `ParsedRow` discriminant the confirm loop switches on.
- Notification service before confirm loop: confirm loop imports the notification service.
- Pills before mapping view: resolution UAT cannot verify "pill removed" without pills.
- Auto-link validation last: requires Unmatched rows to exist in DB (parser) and mapping view to be available for comparison.

### Research Flags

Needs additional verification before coding:
- **43-A:** Run `\d purchase_orders` on local DB to confirm/deny container/HBL fields. Closes Path B status definitively.
- **43-G:** Write explicit SQL test for confident-single-match guard in psql before marking trigger extension complete.

Standard patterns (no additional research needed):
- **43-B, 43-C, 43-D, 43-E, 43-F:** All follow well-established codebase patterns with direct file references.

---

## Confidence Assessment

| Area | Confidence | Notes |
|------|------------|-------|
| Stack | HIGH | Direct inspection of all relevant schema files, upload-actions.ts, notification and email infrastructure. Zero ambiguity. |
| Features | HIGH | 35 ACs across 7 sections in spec. Table stakes and anti-features all confirmed against codebase. Email readiness is MEDIUM — depends on runtime env config. |
| Architecture | HIGH | All integration points confirmed by direct file reading. Trigger topology, component boundaries, and data flows fully mapped. |
| Pitfalls | HIGH | 10 pitfalls derived from codebase inspection and documented failure modes from v1.10 and v1.11. |

**Overall confidence:** HIGH

### Gaps to Address

1. **Section 4.6 Path B (Container/HBL for No PO rows) — schema-uncertain.** All four researchers flagged this independently. `purchase_orders` appears to lack `container_number` / `shipment_number` fields. First task of 43-A must confirm by reading `70-purchase-orders-core.sql` directly. If absent: close Path B as deferred to v1.13, update or annotate affected ACs (6.2 partial). If present: Path B becomes implementable.

2. **"ADDM1-R4 framework" — label maps to existing primitives only.** No `ADDM1` identifier exists anywhere in the codebase. The spec's ADDM1-R4 reference maps to `@kit/notifications/api` (in-app) + `@kit/mailers` (email). Do not search for or create an ADDM1 module. The label is user-supplied shorthand.

3. **Email notification runtime configuration.** `getMailer()` exists but whether Resend/SMTP env vars are set in Dev/QA/Prod is unverifiable from codebase alone. Implement as non-fatal so an unconfigured mailer does not block shipment import. Confirm with Vijay at 43-C time.

4. **Trigger NULL guard — explicit vs implicit.** Postgres semantics safely exclude No PO rows from the trigger (NULL = anything is FALSE). The explicit `IF NEW.po_number IS NULL THEN RETURN NEW; END IF;` guard should still be added for defensive coding and author clarity. Mark as required, not optional.

5. **`raw_po_reference` column type.** Use `varchar(100)` not `TEXT` to cap LSP input and match the `po_number varchar(50)` pattern. Confirm in 43-A schema task.

---

## Sources

### Primary (HIGH confidence — direct codebase inspection)
- `apps/web/supabase/schemas/63-shipment-tracking-core.sql` — `po_number varchar(50) not null` current state
- `apps/web/supabase/schemas/78-shipment-po-auto-link-trigger.sql` — Phase 42 trigger and `kit.normalize_po_number()` definition
- `apps/web/supabase/schemas/74-po-shipment-links.sql` — junction table + Phase 42 RLS OR clause
- `apps/web/supabase/schemas/70-purchase-orders-core.sql` — existing `po_status` enum; no container/HBL fields found
- `apps/web/supabase/schemas/11-notifications.sql` — `authenticated` cannot INSERT; `service_role` can
- `apps/web/supabase/schemas/64-shipment-tracking-permissions.sql` — permission helpers
- `apps/web/app/home/[account]/shipments/_lib/server/upload-actions.ts` — hard-reject at lines 357–413; parser and Zod schema structure
- `apps/web/app/home/[account]/shipments/_lib/server/__tests__/upload-actions.upsert.test.ts` — 9/9 Vitest baseline
- `packages/features/notifications/src/server/notifications.service.ts` — `createNotification()` API
- `packages/mailers/shared/src/mailer.ts` — `Mailer` abstraction
- `apps/web/app/home/[account]/invoices/_lib/server/validation-notification.service.ts` — notification service pattern
- `apps/web/app/home/[account]/invoices/_lib/server/email.service.ts` — email service pattern
- `apps/web/supabase/migrations/20260429231314_phase42_shipment_po_auto_link.sql` — Phase 42 migration
- `.planning/GSD_ENH-ST-002_PO_Optional.md` — spec v1.1, Nagi 01 May 2026 (35 ACs)
- `.planning/PROJECT.md` — out-of-scope items; v1.10 SAVE-01/SAVE-02 failure modes
- `.planning/MILESTONES.md` — v1.11 two-push idempotency failure mode

### Secondary (MEDIUM confidence — pattern inference)
- `apps/web/config/team-account-navigation.config.tsx` — nav registration pattern
- `apps/web/app/home/[account]/shipments/_components/po-autocomplete-combobox.tsx` — reuse candidate for mapping view PO search
- User memory: `project_supabase_envs.md` — three-environment setup with documented schema drift risk
- User memory: `feedback_supabase_db_push.md` — db push always deferred to user; migrations must be idempotent

---
*Research completed: 2026-05-01*
*Ready for roadmap: yes*
*Sub-phases: 7 (43-A through 43-G)*
*Blocking open question: Section 4.6 Path B (Container/HBL) — confirm in first task of 43-A*
