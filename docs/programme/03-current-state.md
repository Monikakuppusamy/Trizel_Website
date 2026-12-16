# 03 — Current State of the Trizel Platform

**Version:** 1.0 · 18 August 2026
**Status:** EVIDENCE-GRADED — every claim carries a tag
**Primary source:** `TRIZEL_PLATFORM_OVERVIEW.md`, generated 13 August 2026 (lives alongside this file in `docs/`)

---

## 1. The evidence problem, stated once

**Every technical claim about the Trizel platform in this entire program traces to one document, and no engineer on this program has read the code.**

That document is repository-derived and credible — it cites a commit SHA with its message (`479012b5`, "latency issue in rate card and email trigger for rate card expiration"), component counts, real file paths, table names, permission strings, and a root-cause diagnosis of a production incident. Someone had the codebase open when they wrote it. `VERIFIED` as to provenance.

But it is **one source, five days old at the time of writing, unverified, and now several architectural generations upstream of the decisions being made from it.**

Consequences, which apply to every section below:

- **No claim in this document is tagged `VERIFIED` against the codebase.** The ceiling is `REPORTED`.
- **This document may only be updated from repository evidence**, never from another document. If you find yourself citing an architecture document here, stop.
- The list in §9 is what must be checked. Until it is, `04` holds the program at RED.

---

## 2. Technology baseline · `REPORTED`

| Layer | Technology |
|---|---|
| Framework | Next.js 15 (App Router, Turbopack), React 19 with React Compiler, TypeScript strict |
| Monorepo | Turborepo + pnpm workspaces — `apps/web`, `apps/dev-tool`, `apps/e2e`, `packages/*` |
| Database / backend | Supabase — PostgreSQL 17, Auth, Storage, Realtime, Edge Functions on Deno |
| Styling / UI | Tailwind CSS 4, Shadcn UI |
| Forms | react-hook-form + Zod |
| Data access | Server Components (RLS-protected) for reads; TanStack Query for interactive client data |
| AI | Google Gemini 2.5 Flash — raw REST, no SDK |
| Billing | Stripe (default) or LemonSqueezy |
| Email | Resend (outbound + inbound webhook) or Nodemailer/SMTP |
| Export | `xlsx`, `exceljs`, `papaparse`, `jspdf`, `html2canvas` |
| Maps | Leaflet / React Leaflet |
| Monitoring | Sentry, Grafana via OTLP, Microsoft Clarity (consent-gated) |
| Security | Cloudflare Turnstile, `@edge-csrf/nextjs`, `@nosecone/next` |
| CMS | Keystatic |
| Testing | Vitest, Testing Library, Playwright |

**Notably absent:** no OpenAI, no Anthropic SDK, no Vercel AI SDK, no LangChain, no local OCR or PDF parsing. All PDF understanding is delegated to Gemini's native PDF input.

> This stack matches the client's own stated technology context in `01` §3. It contains **no Java**, which is directly relevant to `DEC-02`.

---

## 3. What Trizel is today · `REPORTED`

A **two-sided freight logistics marketplace and invoice-audit platform** connecting shippers (freight owners who pay invoices) and LSPs (forwarders, carriers, 3PLs who quote and move freight).

On top of the marketplace sit **InAudit** (automated freight-invoice validation), a **shipment-tracking** module (ocean-freight milestone visibility) and a **purchase-order intake** module. All three share one Supabase database and one Next.js app.

**The current business loop:**

```
LSP builds priced rate cards for lanes
  → assigns them to a shipper
  → shipper issues purchase orders
  → freight moves as a tracked shipment
  → LSP/vendor invoices the shipper
  → invoice auto-extracted by Gemini
  → validated line-by-line against the contracted rate card
  → discrepancies surfaced, disputed, resolved
```

### 3.1 The single most important structural fact

**The platform is built for the buy side.** Its flagship capability is a shipper *receiving* a vendor invoice and validating it. LSPs get a task-centric view — they act on disputes the shipper raises, they do not own the audit.

Broekman is the **sell side**: it issues GST tax invoices to its customers. The effort estimate concedes the consequence directly — invoice generation, GP and AR score **0% reuse, "no equivalent exists."**

This is not a UI difference. It is the deepest architectural conflict in the program (`CONF-01` in doc 04).

---

## 4. Tenancy and personas · `REPORTED`

Built on Makerkit-style team accounts. Two independent axes determine the experience:

1. **Account type** — every team account is `'lsp'` or `'shipper'` (personal accounts are neither)
2. **Viewer relationship**, resolved per request from four checks:
   - **Vendor** — viewer's personal account has an active row in `vendor_relationships` pointing at this shipper account
   - **Customer** — viewer's membership role on this LSP account is `'customer'`
   - **Partner** — membership role is `'partner'` (LSP-to-LSP)
   - **Subcontractor** — membership role is `'subcontractor'`

Six dashboards result — LSP, Shipper, Vendor, Customer, Partner/Subcontractor, Personal — plus a separate Super Admin section.

**RLS enforces access at the database layer.** Server Components trust RLS and carry no manual authorization checks. Only the admin client bypasses RLS, and it requires explicit checks.

> `OPEN` — RLS *coverage* is unknown. Not one policy has been read. Every admin-client bypass site is an authorization surface and no inventory of them exists. This is the highest-value unknown in §9.

---

## 5. Modules that exist · `REPORTED`

### 5.1 LSP side (sell-side authoring)

| Module | Route | Substance |
|---|---|---|
| **Rate Cards** | `/rate-cards` | **The largest module — ~85 components.** Multi-lane cards with charges grid, Excel/async upload, V1/V2/V3 versioning with parent-child history, multi-step approval including magic-link external approvers, customer assignment with markup, spot rates, bulk export, charge-template propagation with deviation tracking |
| Charge Templates | `/charge-templates` | Reusable charge definitions scoped to lanes/modes/containers, with overlap detection and impact analysis before publishing |
| Charge Code Mappings | `/settings/charge-code-mappings` | Maps external/vendor charge labels to canonical charge codes |
| My Customers | `/customers` | Shipper customers, invite flow, received invitations |
| Partner Network | `/partners` | LSP-to-LSP relationships, invite, per-partner detail |
| Assigned POs | `/assigned-pos` | Inbound POs tendered by shippers |
| Invoice Tasks | `/invoices` | Task-centric view — disputes and tasks, **not** the audit |
| Company Profile | `/settings/profile` | Banking, certifications, freight modes, port coverage (`lsp_profiles`) |

### 5.2 Shipper side (buy-side audit)

| Module | Route | Substance |
|---|---|---|
| **Invoice Validation** | `/invoices` | The flagship. All / For Review / Failed tabs, bulk validation, AI-extraction preview with explicit confirmation before data is trusted, editable line items, multi-currency with exchange-rate summaries, discrepancy resolution, disputes, approval requests, per-invoice tasks, comments, audit trail, token usage |
| Purchase Orders | `/purchase-orders` | Register with stats, filters, status workflow, line items, linked shipments, Excel upload. **Vendor assignment is shipper-only** — matches assignable LSPs by lane, side-by-side comparison, bulk assign |
| Vendor Management | `/vendors` | Carriers and forwarders, invite, link to LSP profile |
| Shipments | `/shipments`, `/unmatched-pos` | Tracking; Owners/Admins get lead-time configuration |
| Rate Comparison | `/rate-cards/compare` | Compare multiple cards across lanes. **Pure SQL, no AI** |

### 5.3 Shipment tracking — the ocean model

- **14 milestone dates**: order placement → booking → empty pickup → container loading → gate-in → ETD/ATD/ETA/ATA → customs clearance → target/actual delivery → empty return
- **Hierarchy**: Master Bill (MBL) → House Bill (HBL) → Container → linked PO
- **Risk engine**: per-account lead-time benchmarks flag shipments "at risk"
- **ETA revision history** — every schedule change versioned with its source
- **Documents** — versioned, polymorphic store: bill of lading, packing list, commercial invoice, arrival notice, delivery order, customs entry, certificate of origin, DG declaration, insurance and fumigation certificates
- **Comments and tasks** scoped to a shipment or to a PO
- **Inbound email ingestion** — shipments created/updated by emailing CSV/XLSX to `shipment+<team-slug>@<domain>`, parsed on a 2-hourly cron, with an annotated error report emailed back on failure

> Every element above is ocean-shaped. The milestone set, the hierarchy and the document types are all wrong for domestic air. See `CONF-02`.

### 5.4 AI and automation

Gemini 2.5 Flash is used **only** for freight invoice document extraction — not for rate comparison, which is deterministic SQL.

- PDF sent as inline base64 to `generateContent`, raw REST, no SDK
- Two entry points (direct upload; inbound email on a 2-hourly cron) sharing **one prompt file** so behaviour cannot drift
- 3 retries with exponential backoff and jitter on 429/5xx, 10 MB cap, multi-strategy JSON parsing
- Anti-hallucination guard against tax summary rows becoming phantom line items
- **BYOK + metering** — accounts can supply their own key; usage tracked per invoice in `ai_token_usage`; schema already anticipates `claude`/`openai` providers though only Gemini is implemented

**Downstream Rate Validation Engine** (deterministic): confidence-weighted matching — route 40%, charge code 30%, amount proximity 20%, UOM 10%; per-account tolerance rules with per-vendor overrides; rate-card precedence spot > shorter validity > most recent; invoices with no active rate card parked as `pending_rate_card` and auto-revalidated on approval.

> This is production-grade engineering. It is also pointed at the wrong direction of trade for Broekman.

### 5.5 Scheduled jobs

| Job | Cadence |
|---|---|
| Process invoice emails | 2h |
| Process shipment emails | 2h |
| Validate invoices | Daily 16:00 |
| Auto-reject expired rate cards | Daily midnight |
| Rate card expiry notifications | 4h |
| Refresh exchange rates | External |
| Billing / billing-cycle | Scheduled |

---

## 6. Data model summary · `REPORTED`

Beyond Makerkit's accounts / memberships / roles / billing tables:

- **Reference data** — countries, locations with full UN/LOCODE import, carriers, container types and sizes, transport modes, service types, currencies, Incoterms
- **Lane pairs** — in **both** a legacy FK-based form and a modern UN/LOCODE-string form used by rate cards
- **Rate cards and charges** — header plus per-lane charge lines, normalised to a shared charge-code catalogue, converted to base currency, with **weight-break pricing for air freight** and tiered carrier tariffs as step functions
- **Charge templates** — with versioning and deviation tracking
- **Rate card approval** — sequenced multi-approver chains, magic-link approval, threaded comments, customer assignment
- **Invoices (InAudit)** — invoice → line items → validations → audit trail → comments → discrepancy resolutions
- **Rate Validation Engine** — validation results, per-line match results, matching rules, tolerance overrides, bulk batches
- **Invoice approval and tasks** — magic-link requests, multi-tier LSP→subcontractor chains
- **Email ingestion** — settings, incoming emails, attachments, send queue, lifecycle sequences
- **Shipment tracking** — shipments, containers, ETA history, audit log, lead-time config, master bills, documents, comments
- **Purchase orders** — POs, line items, PO↔shipment links, upload history, LSP assignment workflow
- **Trading relationships** — vendor, customer, partner/subcontractor, each with codes, tiers, performance metrics and per-charge-code markup rules
- **Pricing tiers, subscriptions, metered billing, usage** — account-type-aware
- **Tax** — jurisdictions, types, per-account rates
- **AI token tracking** — per-invoice usage, per-account BYOK keys

> **Weight-break pricing for air freight already exists.** That is a genuinely useful finding for `01` §9 and should be verified first in the repository audit — it may be the single largest reuse win available.

---

## 7. Known defects, stated by the source · `REPORTED`

| Defect | Detail |
|---|---|
| **Committed secret** | A live Gemini API key is checked into `apps/web/start-supabase-with-env.sh`. It is in git history — rotation is mandatory, removal is insufficient |
| **Schema duplication** | Two generations of core schema, `50-inaudit-core.sql` and `52-inaudit-core-fixed.sql`, define overlapping tables. The newer is authoritative; the older was never removed |
| **Stub pages** | Analytics/Spend Analytics, Connections, Services, RFQs, Banking & Payment settings, Certifications settings — all render "coming soon" with no backing data |
| **Dead navigation** | Partner Notifications and Partnership Details point at routes with no page |
| **Hardcoded placeholders** | Vendor dashboard performance metrics (on-time %, accuracy, dispute rate) and some dashboard widget values are not wired to real data |

## 8. A production incident worth learning from · `REPORTED`

Commit `479012b5`. The charges table's UUID primary key meant `ORDER BY id` paging degraded into a full unindexed scan re-run per page. **Under RLS this became quadratic** and blew the 8-second statement timeout, causing rate comparisons to **silently return empty results**. Fixed by chunking charge fetches to 40 lane-pairs per request with limited concurrency.

**Two lessons that bind the Broekman build:**
1. UUID primary keys with no sortable secondary index do not scale under paging.
2. RLS amplifies query cost, and the failure mode is *silence*, not an error.

Every new high-volume table — LR events, sync operations, charge lines, audit rows — needs a deliberate `(account, created_at, id)` index from day zero.

---

## 9. What must be verified — the repository audit checklist

Nothing above is confirmed. This is the list that clears `BLK-02` and moves the program off RED.

**Repository** — actual monorepo structure · package dependencies · module boundaries · route inventory · API inventory · server actions · Edge Functions · background jobs

**Database** — actual production schema · migrations · **RLS policies** · foreign keys · indexes · triggers · functions · views · materialized views

**Security** — secrets · RLS coverage · API authorization · storage policies · **service-role usage sites** · webhook authentication

**Performance** — expensive queries · rate-card queries · shipment queries · dashboard queries · report queries

**Testing** — unit, integration and E2E coverage · **RLS tests** · migration tests

**Deployment** — environments · CI/CD · Supabase projects · production config · secrets · domains · monitoring · **whether a staging environment exists for Broekman UAT**

### 9.1 Output required

Every requirement in `01` mapped to actual code evidence:

```
Repository → Modules → Routes → APIs → Database → Tables
  → Relationships → RLS → Jobs → Integrations → Tests → Deployment
```

On completion, re-run `04`, re-derive the reuse percentages in `02` §3.1 from measurement rather than assertion, and write `05` §schema against real tables.
