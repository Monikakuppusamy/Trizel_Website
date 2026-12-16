# Gap Analysis — Addendum 1: Sea Freight FCL Tracking

**vs. Shipment Module v1.0 (22/23 TRCK requirements complete)**

| | |
|---|---|
| **Date** | March 1, 2026 |
| **Prepared By** | Vijay Viswanathan |
| **Source** | Addendum 1 — Sea Freight FCL Tracking (Nagi Rangaraj, March 2026) |
| **Baseline** | Shipment Module Spec v1.2 — Milestone Audit: 22/23 TRCK satisfied, TRCK-05 (email) deferred |
| **Branch** | `feat/shipment-tracking-v1` |

---

## 1. Executive Summary

Nagi's Addendum 1 introduces 4 new requirement groups (R1–R4) on top of the existing Shipment Module v1.0. Of the 20 line items identified:

| Status | Count | % of Total | Effort Range |
|---|---|---|---|
| ✅ **DONE** (already built) | 1 | 5% | 0 hrs |
| 🟡 **PARTIAL** (foundation exists) | 4 | 20% | 53–77 hrs |
| 🔴 **NEW** (greenfield) | 15 | 75% | 277–367 hrs |
| **TOTAL** | **20** | **100%** | **330–444 hrs** |

**Key findings:**

- **R3 (Milestone Change History)** is fully implemented — no additional work required.
- **R1 (Hierarchy Drill-Down)** has partial coverage — the data model supports M:N relationships and the 3-phase timeline exists, but MBL entity and contextual milestone surfacing are new.
- **R2 (Document Management)** is the largest scope addition — a net-new subsystem requiring file storage, email ingestion, AI classification (OCR + Gemini), and version control.
- **R4 (Notifications)** has zero existing infrastructure — needs event bus, in-app + email channels, and tenant-scoped configuration. Blocked on email infra KT from Sanjeev.

---

## 2. Detailed Gap Analysis

### R1 — Flexible Hierarchy Drill-Down

**Current state:** Flat shipment model (shipment ≈ HBL). `shipment_containers` junction table exists. 3-phase milestone timeline and detail page built. No MBL entity. No hierarchy resolver.

| ID | Requirement | Status | Effort (hrs) | Notes / Gap Description |
|---|---|---|---|---|
| R1-01 | MBL → HBL → Container → PO hierarchy navigation | 🔴 NEW | 60–80 | Current model is flat (shipment = HBL). Need MBL entity + hierarchy resolver. DB schema change + new UI drill-down. |
| R1-02 | Initiate tracking from any of 4 reference points | 🟡 PARTIAL | 20–30 | Search exists by PO and shipment#. Need MBL and container# as additional entry points with hierarchy resolution. |
| R1-03 | Contextual milestone surfacing by entity level | 🟡 PARTIAL | 15–20 | 3-phase milestone timeline exists. Need to split milestone visibility per level (MBL=vessel, HBL=forwarder, Container=physical, PO=procurement). |
| R1-04 | M:N PO↔Container consolidated view | 🟡 PARTIAL | 10–15 | `shipment_containers` junction table exists. UI shows containers in collapsible section. Need consolidated milestone rollup across multiple containers. |
| R1-05 | Support all 4 cardinality scenarios (A–D) | 🟡 PARTIAL | 8–12 | Data model supports M:N via junction table. Need UI testing + edge case handling for all 4 scenarios from Ocean Freight Hierarchy v1.1. |

### R2 — Shipment Document Management

**Current state:** No document management exists. Supabase Storage available but not configured for shipment documents. LSP portal has template upload zone (can be extended). Email ingestion blocked on Sanjeev KT.

| ID | Requirement | Status | Effort (hrs) | Notes / Gap Description |
|---|---|---|---|---|
| R2-01 | Document upload with 6 named types + free-text custom | 🔴 NEW | 15–20 | No document management exists. Need `shipment_documents` table, file storage (Supabase Storage), upload UI with type selector. |
| R2-02 | Document–entity linking (HBL or Container level) | 🔴 NEW | 10–15 | Need polymorphic linking: document → HBL or document → container(s). Junction table for multi-container linking. |
| R2-03 | Direct upload via Forwarder portal | 🔴 NEW | 12–15 | LSP portal has upload zone for templates. Extend with document upload capability + HBL/container selector. |
| R2-04 | Intelligent email ingestion with subject line parsing | 🔴 NEW | 25–35 | Blocked on Sanjeev's email infra KT. Need inbound email → HBL matching → attachment extraction pipeline. Reuse Rate Card mail parsing pattern. |
| R2-05 | AI document classification (OCR + type identification) | 🔴 NEW | 30–40 | Net-new AI layer. OCR for scanned PDFs, classification model for document type. Aligns with predictive analysis AI backend. Gemini API already in stack. |
| R2-06 | Container number extraction from document content | 🔴 NEW | 15–20 | Regex + AI extraction of container numbers from document text. Auto-link to container entity. Fallback to HBL-level. |
| R2-07 | Multiple attachment processing (independent classification) | 🔴 NEW | 10–15 | Each email attachment → separate document record. Needs batch processing in email ingestion pipeline. |
| R2-08 | Error handling: manual review queue + admin alerts | 🔴 NEW | 12–15 | New admin UI: review queue for failed ingestions. Alert email to admin on failure. Items never silently dropped. |
| R2-09 | Document version control (re-submission handling) | 🔴 NEW | 10–12 | Same type + same entity = new version. Retain all prior versions with timestamp + uploader. Flag current version. |
| R2-10 | Document storage and retrieval (view + download) | 🔴 NEW | 8–10 | Supabase Storage integration. Document viewer in shipment detail page. Download functionality. |

### R3 — Milestone Change History

**Current state:** ✅ FULLY IMPLEMENTED. `shipment_eta_history` table tracks all ETD/ETA changes with previous value, new value, timestamp, source (template/manual/system), and `is_initial` flag. `shipment_audit_log` tracks all field-level changes.

| ID | Requirement | Status | Effort (hrs) | Notes / Gap Description |
|---|---|---|---|---|
| R3-01 | All milestone changes recorded with prev/new/timestamp/source | ✅ DONE | 0 | `shipment_audit_log` and `shipment_eta_history` tables fully implemented. Source tracking (template/manual/system) working. |

### R4 — Configurable Notification Triggers

**Current state:** No notification infrastructure. TRCK-05 (email notifications) deferred in v1.0 audit — blocked on Sanjeev's email infra KT. MakerKit has basic notification patterns that may be reusable.

| ID | Requirement | Status | Effort (hrs) | Notes / Gap Description |
|---|---|---|---|---|
| R4-01 | Notification configuration UI (per milestone, per user/role) | 🔴 NEW | 20–25 | New settings page: select which milestone events trigger notifications. Configurable by role or individual user. |
| R4-02 | In-app notification system | 🔴 NEW | 25–30 | No notification infrastructure exists. Need `notification_events` table, real-time subscription (Supabase Realtime), notification bell UI, read/unread state. |
| R4-03 | Email notification system | 🔴 NEW | 15–20 | Blocked on Sanjeev's email infra KT (TRCK-05 deferred). Need event-driven email triggers using established Resend/mailer pattern. |
| R4-04 | Multi-customer, multi-channel architecture (Phase 2 ready) | 🔴 NEW | 10–15 | Event bus / subscription pattern that supports future SMS, webhooks. Tenant-scoped notification preferences. Design for extensibility now. |

---

## 3. Blockers & Dependencies

| Blocker | Impacts | Owner | Deadline |
|---|---|---|---|
| 🔴 **Email infra KT** | R2-04 (email ingestion), R4-03 (email notifications), TRCK-05 | Sanjeev — Notion task assigned, email sent | EOD Mon Mar 2 (Melbourne) |
| 🔴 **Cloudflare access** | INFRA-01 to INFRA-04 (prod deployment) | Sanjeev — Notion task assigned, email sent | EOD Mon Mar 2 (Melbourne) |
| 🟡 **AI classification model** | R2-05 (OCR + type ID), R2-06 (container extraction) | Vijay — Gemini API already in stack | Sprint 4 (design decision needed) |
| 🟡 **Supabase Storage config** | R2-01, R2-10 (document upload + retrieval) | Vijay — can self-serve once Supabase prod access confirmed | Sprint 3–4 |
| 🔴 **Service inventory** | All INFRA tasks — migration to team distribution lists | Sanjeev — Notion task assigned, email sent | EOD Mon Mar 2 (Melbourne) |

---

## 4. Recommended Build Sequence

Addendum requirements integrated into existing sprint plan. R3 is complete. Remaining work phased by dependency chain and risk.

| Phase | Sprint | Scope | Effort | Dependencies |
|---|---|---|---|---|
| **Phase A** | Sprint 3 (current) | R1: MBL entity + hierarchy resolver. DB schema extension. Drill-down UI from any reference point. | 60–80 hrs | None — can start immediately |
| **Phase B** | Sprint 4 | R2 (core): Document upload, entity linking, version control, Supabase Storage. Forwarder portal upload. Storage + retrieval UI. | 55–72 hrs | Supabase Storage config |
| **Phase C** | Sprint 4–5 | R2 (email + AI): Email ingestion pipeline, AI document classification (Gemini), container extraction, error queue. | 80–110 hrs | Email infra KT (Sanjeev), AI model selection |
| **Phase D** | Sprint 5 | R4: Notification event bus, in-app notifications (Supabase Realtime), email notifications, configuration UI. | 70–90 hrs | Email infra KT (Sanjeev) |

---

## 5. Effort Summary

| Requirement | Min (hrs) | Max (hrs) | Status |
|---|---|---|---|
| R1 — Hierarchy Drill-Down | 113 | 157 | PARTIAL — extend existing |
| R2 — Document Management | 147 | 197 | NEW — greenfield |
| R3 — Milestone History | 0 | 0 | ✅ DONE |
| R4 — Notifications | 70 | 90 | NEW — greenfield |
| **TOTAL ADDENDUM EFFORT** | **330** | **444** | **~6–9 additional sprints** |

> **Note:** These estimates assume Vijay @ 20 hrs/week. With GSD + Claude Code, actual delivery may be faster based on v1.0 performance (22/23 requirements in ~5 days).

---

*Trizel · Malvin SCM Pty Ltd · Confidential · March 2026*
