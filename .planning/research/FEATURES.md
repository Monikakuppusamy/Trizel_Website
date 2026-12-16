# Feature Landscape — v1.12 ENH-ST-002 PO Optional on Shipment Upload

**Domain:** Freight/logistics SaaS — deferred entity linking, unmatched-reference reconciliation, PO-optional shipment import
**Researched:** 2026-05-01
**Milestone context:** Phase 43 — adding graceful PO-optional behavior to an existing shipment CSV/Excel upload flow. Phase 42 (v1.11) infrastructure already exists: `po_shipment_links`, `kit.normalize_po_number()`, `trg_purchase_orders_auto_link_shipments`.

---

## Table Stakes

Features users in this domain universally expect. Missing any of these means the product feels broken.

| Feature | Why Expected | Complexity | Dependencies on Existing Capabilities |
|---------|--------------|------------|---------------------------------------|
| **Two distinct unresolved states (Unmatched vs No PO)** | Operators must distinguish "forwarder sent a reference we don't recognize" from "forwarder sent no reference at all" — the resolution action differs for each. Conflating them hides operator error. | Low (enum column + parser branch) | Requires `shipments.po_number` made nullable + new `raw_po_reference TEXT` column (schema migration). Parser changes to `upload-actions.ts` at lines 357-373. |
| **Never block or drop a row during import** | Forwarders submit milestone data that has time value independent of PO linkage. Blocking import (current behavior: 37 rows uploaded, 37 errors) destroys the core tracking value. A graceful import that flags for later resolution is industry standard for freight TMS systems. | Low (parser logic change) | Must preserve all existing Vitest tests for the happy path. Zero silent drops — every row must appear in the shipment list immediately. |
| **Store raw forwarder-submitted reference in `raw_po_reference`** | Operators cannot perform manual mapping unless they can see what the forwarder originally sent. This is the bridge between the import event and the resolution UI. Without it, the mapping view has no data to work with. | Low (column write in parser) | `raw_po_reference TEXT` column must exist before parser changes land. Populated only for Unmatched rows; NULL for No PO rows. |
| **Visual pill indicators in Shipment List and Detail** | B2B data-import UIs universally surface data-quality state inline, at the point of data display, not in a separate admin panel only. Operators need to see at a glance which rows need action without navigating away. | Low (UI-only, reuse existing pill pattern) | Amber pill for Unmatched, grey pill for No PO. Raw PO reference displayed alongside Unmatched pill on the detail view. |
| **Mapping / Resolution View (operator can assign a PO)** | Once unresolved rows exist, there must be a first-class UI path to resolve them. Expecting operators to use a raw DB editor or indirect workaround is not acceptable for a production SaaS. This view is the closure mechanism for the import-time notification loop. | Medium (new page + PO search autocomplete + confirm action) | Depends on Unmatched/No PO rows existing in DB (schema + parser). PO search reuses existing `purchase_orders` query patterns. Confirmation updates `po_number`, `raw_po_reference`, inserts into `po_shipment_links`, clears unresolved state. |
| **In-app notification on Unmatched or No PO import** | Freight TMS and ERP import workflows universally use notifications to create a data-maintenance loop — import fires, admin is alerted, admin resolves. Without this, unresolved rows silently accumulate. The `notifications` table and `NotificationsService` already exist in this codebase. | Low (call `createNotification()` from parser action) | Depends on import path (parser action) completing successfully. Notification target is the Lovisa admin user. Uses existing `@kit/features/notifications` service — no new infrastructure. |
| **Auto-link on PO batch upload (confident-match-only)** | When Lovisa uploads a PO batch, the expectation is that newly uploaded POs should automatically resolve any pending Unmatched rows whose `raw_po_reference` matches the new `po_number`. This is the "eventual consistency" contract of a deferred-linking system. Phase 42's DB trigger already handles new-PO-to-existing-shipment links; this extends the pattern to the inverse direction (new PO resolves a previously Unmatched shipment). | Medium (post-upload sweep, application-layer logic) | Depends on `raw_po_reference` column being populated. Triggered from the PO batch upload confirm action (`confirm_po_upload_one` RPC path). Container Number / HBL Number secondary key matching for No PO rows requires those fields to exist on both shipment and PO records. |

---

## Differentiators

Features that would add genuine value but are not required for the workflow to be complete.

| Feature | Value Proposition | Complexity | Notes |
|---------|-------------------|------------|-------|
| **Email notification on Unmatched/No PO import** | Closes the notification loop even when Lovisa is not logged in. Creates an audit trail outside the app. | Medium | `getMailer()` and email template infrastructure exist. The spec requires this (Section 4.4 / ADDM1-R4). However the codebase's TRCK-05 email notifications were previously deferred due to missing email infrastructure. Verify Resend/mailer is configured in production before treating as a hard requirement at implementation time. |
| **Batch resolution from the mapping view** | Operators can select multiple Unmatched rows and map them all to the same PO in one action, reducing resolution time for bulk mismatches. | High | Not in spec v1.1. Defer post-v1.12. |
| **Resolution history / audit trail for mapping actions** | Append to `shipment_audit_log` when an operator manually resolves an Unmatched row, recording old `raw_po_reference`, assigned PO, timestamp, user. | Low (reuse existing audit log pattern) | Good hygiene; easy to add alongside the mapping confirm server action. Not in the 35 ACs but costs little. |
| **Import summary toast showing Unmatched/No PO counts** | After upload confirmation, the result toast shows "X created, Y updated, Z Unmatched, W No PO" rather than just error counts. Gives the operator immediate quantitative awareness without navigating to the mapping view. | Low | Extends the existing ParsedRow result aggregation pattern. |

---

## Anti-Features

Features to explicitly NOT build. These are patterns that appear tempting but create incorrect or unsafe behavior.

| Anti-Feature | Why Avoid | What to Do Instead |
|--------------|-----------|-------------------|
| **Auto-link on ambiguous match (multiple POs could apply)** | Guessing the wrong PO creates an incorrect `po_shipment_links` row that is harder to detect and correct than an unresolved state. Silent data corruption in a freight tracking system has downstream consequences (invoicing, compliance, reporting). The spec is explicit: "when in doubt, surface for manual resolution." | Surface in the Section 4.3 mapping view. Never auto-link when more than one PO matches. |
| **Auto-link No PO rows using fuzzy container/HBL matching without a single confident result** | Container numbers may be reused across voyages or may partially match. A "close enough" match on a text field is not a confident match. | Require exact, unambiguous match on Container Number or HBL Number. If zero or multiple matches → row stays in No PO state, surfaces in mapping view. |
| **Hard-reject rows at import time when PO field is blank or unrecognized** | This is the current broken behavior (lines 357-373 in `upload-actions.ts`). It blocks all tracking value for the affected rows. | Replace with graceful fallback: import row in Unmatched or No PO state, store `raw_po_reference`, fire notification. |
| **Treating Unmatched and No PO as the same state** | Collapsing them into a single "PO missing" state hides whether the forwarder provided a reference. The resolution UI and notification messaging differ: Unmatched prompts "check if this reference matches a PO in your system," No PO prompts "check if this shipment should have a PO assigned." | Two separate enum values, two separate pill colors (amber vs grey), two separate notification message templates. |
| **Building a parallel notification system** | The codebase already has `NotificationsService` with `createNotification()`. Introducing a second notification channel (e.g., a custom webhook) adds maintenance burden and splits the notification UX. | Use the existing service. The `notifications` table insert is one call. |
| **Storing po_status as a new enum on the `purchase_orders` table** | The spec's Section 4.5 uses "po_status" as a conceptual label for the shipment's PO-linkage state, not a PO lifecycle status. The `purchase_orders` table already has a `po_status` enum (`draft/active/shipped/closed`). Adding Matched/Unmatched/No PO to that enum conflates shipment-side and PO-side lifecycle. | Model the link state on the `shipments` table (as a nullable `po_link_status` enum or derived from `po_number IS NULL` + `raw_po_reference IS NOT NULL`). Keep `purchase_orders.status` clean. |
| **Inline "edit PO before import" in the upload preview grid** | Explicitly deferred from v1.10 per PROJECT.md "Out of Scope." Adding it here balloons scope and adds a different UX surface. | The spec's model is: import first (gracefully), resolve later (mapping view). Do not conflate the import preview step with the resolution step. |
| **Soft-delete or suppression of No PO shipments from the main tracking list** | Hiding unresolved rows from the main list means operators lose sight of shipments in transit. No PO rows must appear in the tracking view immediately after upload, just with a grey pill. | Keep all shipments visible. The mapping view is additive, not a filter that removes them from the main list. |

---

## Feature Dependencies

```
Schema migration (nullable po_number + raw_po_reference column)
  → Upload parser changes (Unmatched/No PO branch)
    → UI pill indicators (data exists to render)
    → In-app notification (fires from parser action on import)
      → Email notification (fires alongside in-app, if mailer configured)
    → Mapping view (queries shipments with unresolved state)
      → Confirm mapping server action
        → Inserts into po_shipment_links
        → Clears Unmatched/No PO state (nulls raw_po_reference or sets po_number)
        → Appends to shipment_audit_log (differentiator)

PO batch upload confirm path (existing confirm_po_upload_one RPC)
  → Post-upload auto-link sweep (application layer, Phase 43 new code)
    → Match Unmatched rows: raw_po_reference vs new po_number (exact, normalized)
    → Match No PO rows: container_number or shipment_number vs PO records (secondary key)
    → Single confident match only → insert po_shipment_links, clear state
    → Ambiguous or zero match → leave in current state, surface in mapping view
```

**Critical ordering constraint:** The schema migration must be applied before any parser or UI work begins. Without `raw_po_reference` on the `shipments` table, the upload parser cannot store forwarder references, and the mapping view has no data to display.

**Existing infrastructure that Phase 43 must reuse (not recreate):**
- `kit.normalize_po_number(text)` — use for all PO reference comparisons in auto-link logic
- `trg_purchase_orders_auto_link_shipments` — fires on PO INSERT/UPDATE; handles the existing-shipment-to-new-PO direction; Phase 43 auto-link sweep handles the complementary direction (new PO resolves an Unmatched shipment row)
- `po_shipment_links` table + RLS — final destination for all confirmed links
- `NotificationsService.createNotification()` — call from the upload server action after rows are persisted
- `getMailer()` — existing mailer abstraction for email notification (verify mailer is configured in target environments before hard-wiring)

---

## MVP Recommendation

**Build in this order:**

1. **Schema migration** — drop NOT NULL on `po_number`, add `raw_po_reference TEXT`. This is the only blocking dependency for everything else.
2. **Upload parser changes** — replace hard-reject with Unmatched/No PO graceful import. Store `raw_po_reference`. Add Vitest tests for both new paths. Happy path tests must remain green.
3. **UI pills** — Amber `Unmatched` + Grey `No PO` in Shipment List and Shipment Detail. Display `raw_po_reference` alongside Unmatched pill on detail view.
4. **In-app notification** — call `createNotification()` from the upload server action when rows are persisted in unresolved state.
5. **Mapping / Resolution View** — new page (Shipments → Unmatched POs), shows unresolved rows, PO search autocomplete, confirm server action that writes `po_shipment_links` and clears state.
6. **Auto-link sweep on PO batch upload** — post-confirm hook in the PO upload path, matching `raw_po_reference` for Unmatched rows and Container/HBL for No PO rows. Confident-single-match only.
7. **Email notification** — fire alongside in-app notification if mailer is configured. If not configured, log and continue (non-fatal, same pattern as the existing audit log insert).

**Defer indefinitely:**
- Batch resolution from mapping view (multi-select) — not in spec
- Per-resolution audit trail entries — easy add-on, but not in the 35 ACs; can add as a 1-line addition to the confirm server action without a separate phase

---

## Confidence Assessment

| Area | Confidence | Basis |
|------|------------|-------|
| Two distinct states (Unmatched/No PO) | HIGH | Explicit in spec Section 4.1 with pill colors; confirmed by codebase inspection showing no existing enum for these states |
| Schema changes (nullable po_number + raw_po_reference) | HIGH | Spec Section 4.5 explicit; codebase confirms `po_number varchar(50) not null` in schema 63 line 51 |
| Parser hard-reject location | HIGH | Codebase confirmed: `upload-actions.ts` lines 357-413 contain the hard-reject logic to replace |
| Notification infrastructure readiness | HIGH | `NotificationsService.createNotification()` exists and is a single table insert. In-app notification is straightforward. |
| Email notification readiness | MEDIUM | `getMailer()` abstraction exists; whether Resend/SMTP is configured in Dev/QA/Prod for this project is not verified from codebase inspection alone |
| Auto-link sweep correctness | MEDIUM | Phase 42 trigger handles PO→shipment direction; Phase 43 inverse sweep is new application-layer code. `kit.normalize_po_number()` must be used for consistency. No PO secondary-key matching (container/HBL) requires both fields to be non-null on the shipment row, which is not guaranteed. |
| Anti-feature: conflating Unmatched/No PO | HIGH | Spec explicit; validated by industry pattern where resolution action differs per state |
| Anti-feature: auto-link on ambiguous match | HIGH | Spec explicit (Section 4.6 "confident match" rule); validated by general B2B data-import principle |

---

## Sources

- Spec: `.planning/GSD_ENH-ST-002_PO_Optional.md` (Nagi v1.1, 01 May 2026) — PRIMARY
- Codebase: `apps/web/app/home/[account]/shipments/_lib/server/upload-actions.ts` — lines 340-516 (hard-reject logic and parser structure)
- Codebase: `apps/web/supabase/schemas/63-shipment-tracking-core.sql` — line 51 (`po_number not null` constraint)
- Codebase: `apps/web/supabase/migrations/20260429231314_phase42_shipment_po_auto_link.sql` — Phase 42 trigger and `kit.normalize_po_number()`
- Codebase: `packages/features/notifications/src/server/notifications.service.ts` — `createNotification()` API
- Codebase: `packages/mailers/shared/src/mailer.ts` — `Mailer` abstraction
- Codebase: `apps/web/supabase/schemas/70-purchase-orders-core.sql` — existing `po_status` enum (draft/active/shipped/closed) confirming the naming collision risk
- Project history: `.planning/PROJECT.md` — "Out of Scope" section confirming deferred items
