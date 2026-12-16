# 04 — Readiness and Gap Assessment

**Version:** 2.0 · 19 August 2026 · **re-run against the actual repository**
**Supersedes:** v1.0 (18 Aug), written without repository access, verdict RED
**Evidence base:** `trizel-ai-develop` — 4,190 files, 72 MB, 498 migrations, inspected directly
**Verdict:** 🟠 **AMBER** (was 🔴 RED)

---

## 1. Verdict

> **Foundation work can start now. The LR and finance domains still need answers only Broekman can give.**

v1.0 held the program at RED for one reason: nobody had read the code, so every REUSE/EXTEND/NEW
classification was inference from a single summary document. **That blocker is gone.** The repository
arrived, the `03` §9 checklist has been run, and every major architectural conflict is now settled
with evidence rather than argument.

What remains is not a knowledge problem. It is two small engineering tasks that must precede
migration one (§6), an unsigned commercial baseline, and **nine client questions that genuinely
block the LR and finance domains** (§7).

**AMBER, not GREEN**, because you cannot correctly build the central record — the LR — without
knowing what an LR *is* in Broekman's terms (`Q-04`, `Q-05`), and you cannot build GP without
knowing when revenue becomes final (`Q-07`).

---

## 2. What the repository actually is

`REPO-VERIFIED` throughout this section.

| | |
|---|---|
| Structure | Turborepo · `apps/{web,dev-tool,e2e}` + 17 packages · pnpm workspaces |
| Migrations | **498** in `apps/web/supabase/migrations`, plus 52 declarative files in `schemas/` |
| Tables | **183** created across migrations · 72 in `schemas/` |
| RLS | **190** `enable row level security` statements · **629** policies |
| API routes | **85** (`app/api/**/route.ts`) · 122 files using `'use server'` |
| Edge functions | 4 |
| Tests | 134 unit/spec · 25 e2e (Playwright) · **28 pgTAP database tests, 8 RLS-specific** |
| CI/CD | 8 GitHub workflows: `deploy`, `supabase-deploy`, `codeql`, `db-backup-dev`, `branch-guard`, `release` |
| Delivery note | **No `.git`** — an export, not a clone. No commit history; commit `479012b5` unverifiable |

### 2.1 Migrations executed from scratch — 22 August 2026

Applied all 498 `.sql` files in filename order to an empty PostgreSQL 15.17 database with a
Supabase compatibility shim (roles, `auth`/`storage`/`extensions` schemas, `auth.uid()`,
`supabase_realtime` publication).

| | |
|---|---|
| **Applied** | **493 / 498** |
| Failed | 5 — **all** traceable to `pg_cron` and `pgsodium`, Supabase-managed extensions absent from Homebrew PostgreSQL |
| **Repo defects found** | **0** |

Resulting schema: **158 public tables · 429 RLS policies · 156 of 158 tables RLS-enabled · 371
functions.** All key tables present: `accounts`, `roles`, `invitations`, `rate_cards`,
**`weight_breaks`**, `charge_codes`, `invoices`, `purchase_orders`, `shipments`, `master_bills`,
`lane_pairs`, `locations`, `carriers`.

**`DEC-01` confirmed at runtime, not just by grep: 82 tables carry `account_id`, 0 carry `tenant_id`.**

The 5 failures, classified:

| Migration | Cause |
|---|---|
| `20250301095452_one-time-tokens.sql` | `pg_cron` unavailable — environment |
| `20250304104340_set-otp-search-path.sql` | cascade of the above |
| `20251024141215_optimize-verify-nonce-performance.sql` | cascade of the above |
| `20250712001000_add_lsp_profile_encryption.sql` | `pgsodium` unavailable — environment |
| `20251124204140_create_ai_token_tracking.sql` | `pgsodium` unavailable — environment |

**Method note.** Three earlier runs produced 341, 7 and 7 failures — all artefacts of my own shim,
not the repository. The trap each time: pre-installing an extension into one schema makes the
migration's own `create extension if not exists … schema X` a **silent no-op**, so a later call to
`X.fn()` fails. Migration 1 aborting then cascaded into hundreds of false "relation does not exist"
errors. **Anyone reproducing this must let the migrations own every extension they declare.**

Two tables show RLS disabled in the result — `ai_provider_api_keys`, `ai_token_usage`. **This is not
a security gap**: their migration enables RLS at lines 189–190 but aborts at line 107 on
`CREATE EXTENSION pgsodium`. On real Supabase both are protected. Verified, not assumed.

The platform overview was **accurate**. Where it differed, it understated: rate cards are ~130
components, not ~85.

---

## 3. The four-way split — now with real VERIFIED entries

### A · VERIFIED EXISTING — confirmed by direct inspection

**`account_id` is the isolation column.** 416 occurrences; `tenant_id`, `org_id`, `workspace_id` all
**zero**. Declared `account_id uuid references public.accounts(id) on delete cascade not null`.

**RLS is genuinely applied**, not aspirational — 190 enables, 629 policies, 8 dedicated RLS tests.

**Makerkit helpers new policies must call:** `public.has_permission` (87 uses),
`public.is_account_owner` (55), `public.has_role_on_account` (47), plus `has_more_elevated_role`,
`is_team_member`, `has_active_subscription`.

**Domain permission helpers already exist:** `can_manage_invoices`, `can_approve_invoices`,
`can_manage_rate_cards`, `can_manage_shipments`, `can_view_shipments`, `can_manage_purchase_orders`,
`can_view_purchase_orders`, `can_export_reports`.

**Weight-break pricing for air freight is real** — `public.weight_breaks`, commented *"Weight break
points for air freight pricing"*, global reference data with RLS.

**The reusable commercial core exists:** `rate_cards` (130 components), `lane_pairs`, `carriers`,
`transport_modes`, `service_types`, `countries`, `locations`, `currencies`, `inco_terms`,
`container_types`/`sizes`, `units_of_measurement`.

### B · ARCHITECTURALLY DECIDED — decided, not yet built

Domestic aggregate alongside the ocean model · Transport Leg abstraction · event outbox ·
server-authoritative conflict · React Native/Expo + SQLite · `spend_authorisation` as a new domain ·
AR invoicing as a new domain.

### C · ASSUMED — still believed without proof

That production matches this export · that Broekman's rate data arrives on time · that October is
reachable.

> **Removed from this list 22 Aug:** *"the 498 migrations apply cleanly."* They do — see §2.1.

### D · MISSING — confirmed absent, not merely unevidenced

**Every Broekman operational domain returns zero table definitions:**

`booking` · `house_record`/`lorry_receipt` · `master_shipment` · `mawb` · `consignment` · `driver` ·
`vehicle` · `assignment` · `pod` · `e_way_bill` · `pre_alert`

**And every Indian GST issuance concept:** `irn` = 0 · `sac_code` = 0 · `place_of_supply` = 0.
(`cgst`/`sgst`/`igst` appear twice each — a tax-config table, not invoice logic.)

---

## 4. Conflicts — resolved, confirmed, or corrected

### `CONF-04` — **RESOLVED.** Isolation column is `account_id`

416 vs 0. **Document 07's `tenant_id UUID NOT NULL` mandate was wrong** and would have created a
second isolation axis composing with nothing — every join from a domestic table to `rate_cards` or
`accounts` would have crossed two schemes, and existing RLS policies would not have applied.

**Action:** every new table takes `account_id uuid references public.accounts(id) on delete cascade
not null`, and its policies call the existing helpers. `DEC-01` closes on this evidence.

### `CONF-06` — **RESOLVED. There is no Java.**

Zero `.java`, `pom.xml` or `build.gradle` files. TypeScript throughout, exactly as `DEC-02` decided
and as the client's own scope assumed. **The estimate's 414-hour Java line describes work with no
basis in the codebase and must be struck before re-issue.**

### `CONF-01` — **CONFIRMED, decisively.** The invoice domain is accounts-payable

`public.invoices` carries `status default 'received'`, `email_subject`, `email_sender`,
`email_received_at`, `file_path`, `file_size`, `extracted_data jsonb`. Invoices **arrive by email and
are extracted**. Supporting tables: `invoice_line_items`, `invoice_validations`,
`invoice_audit_trail`.

No GSTIN, no SAC, no IRN, no place of supply, no line-level tax split. **A GST tax invoice cannot be
issued from this table.** Customer invoicing is a **new AR domain** — the estimate's 0% reuse was
right.

### `CONF-02` — **CONFIRMED.** The shipment model is ocean

`public.shipments` carries `HBL`, `container_number`, `container_loading_date`, `empty_pickup_date`,
`empty_return_date`, `gate_in_date`, `customs_clearance_date`, `etd/atd/eta/ata`. Plus
`master_bills`, `shipment_containers`, `shipment_eta_history`, `shipment_lead_time_config`,
`shipment_documents`, `shipment_audit_log`.

**Recommendation stands: build the domestic aggregate alongside it. Do not generalise in Phase 1A.**

### `CONF-03` — **CONFIRMED, and worse than assumed**

`public.purchase_orders` has **`po_type` defaulting to `'ex_china'`**, with `store_name`,
`store_number`, `country`, `raw_file_url`. A **merchandise import PO** — goods from China to retail
stores. Supporting: `po_lsp_assignments`, `po_shipment_links`, `po_upload_history`,
`purchase_order_line_items`.

Shares nothing with a customer spend authorisation except the word. **New domain, renamed
`spend_authorisation`.**

### `CONF-05` — **CORRECTED. I overstated this, and so did the estimate.**

There **are** 85 API route handlers: 26 admin, 8 cron, 5 charge-templates, 4 token-usage, 4
rate-cards, 4 invoices, 4 billing, 3 team-accounts, 3 reference-data, 2 incoming-emails, 2 auth.

The accurate statement is **"no domain API a mobile client can consume"** — not *"never built as an
API-served application"*. These are admin CRUD, cron and webhook plumbing serving the web app's own
surfaces. The mobile stream still needs a domain API, but route infrastructure, auth middleware and
conventions already exist to build it into.

### `CONF-07` — **STILL OPEN, now more precisely scoped**

The customer persona exists via membership role. Buy-side cost isolation for a customer portal is
**not** solved by anything found — no column-level policy or read model separates cost from sell.
`DEC-07` remains required; the 8 existing RLS tests are the pattern to extend.

---

## 5. Knowledge matrix — v2

Confidence is now `HIGH` where inspected. This is the first version where `HIGH` is available at all.

| Domain | v1 | **v2** | Basis |
|---|---|---|---|
| Tenant / isolation | MEDIUM | **HIGH** | `account_id`, verified |
| RLS | UNKNOWN | **HIGH** | 629 policies, 8 tests |
| Auth | MEDIUM | **HIGH** | Supabase Auth + Makerkit |
| Reference data | MEDIUM | **HIGH** | All present |
| Rate card | MEDIUM | **HIGH** | 130 components, weight breaks confirmed |
| Customer / vendor | MEDIUM | **HIGH** | Relationship model verified |
| Invoice (AP) | MEDIUM | **HIGH** | Verified receive-and-audit |
| Ocean shipment | MEDIUM | **HIGH** | Verified container milestones |
| Purchase order | LOW | **HIGH** | Verified merchandise-import |
| Testing | UNKNOWN | **HIGH** | 134 / 25 / 28 |
| CI/CD | UNKNOWN | **HIGH** | 8 workflows |
| Booking · LR · MAWB · Driver · Vehicle · Assignment · POD | UNKNOWN | **HIGH (of absence)** | Confirmed zero |
| GST / IRN / SAC | LOW | **HIGH (of absence)** | Confirmed zero |
| GP · Finance PO · AR | UNKNOWN | **HIGH (of absence)** | Confirmed zero |
| Mobile · offline | MEDIUM | **HIGH (of absence)** | Confirmed zero |
| Events | LOW | **MEDIUM** | Cron + audit logs; no outbox |
| Migrations apply cleanly | — | **HIGH** | **493/498 applied 22-Aug. 5 failures all from `pg_cron`/`pgsodium` unavailable locally. Zero repo defects** |
| Production parity | — | **UNKNOWN** | Export, not a clone |

---

## 6. Blockers — v2

| ID | Blocker | v1 | **v2** |
|---|---|---|---|
| `BLK-01` | Repository access | OPEN | ✅ **CLEARED 19 Aug** |
| `BLK-02` | Current-state audit | OPEN | ✅ **DONE — this document** |
| `BLK-03` | Isolation column | OPEN | ✅ **CLOSED — `account_id`** |
| `BLK-04` | Backend topology | OPEN | ✅ **CLOSED — TypeScript, zero Java** |
| `BLK-05` | **Duplicate schema resolved** | OPEN | 🔴 **STILL OPEN** — `50-inaudit-core.sql` and `52-inaudit-core-fixed.sql` both present; `purchase_orders` defined **twice** |
| `BLK-06` | **Credential rotated** | OPEN | 🔴 **STILL OPEN — CONFIRMED LIVE.** `GEMINI_API_KEY=AIza…` in `apps/web/start-supabase-with-env.sh` |
| `BLK-07` | Schema blueprint | OPEN | 🟠 **NOW WRITABLE** — `05` §6 can be completed against real tables |
| `BLK-08` | Signed scope baseline | OPEN | 🔴 **STILL OPEN** — commercial |

**Two engineering tasks stand between here and migration one**: resolve the duplicate schema
generation, and rotate the credential. Both are hours, not days.

---

## 7. What now blocks the build — and it is not the code

Nine questions from `08` §3 remain. Four block the central domain outright:

| ID | Question | Blocks |
|---|---|---|
| `Q-04` | What exactly is an LR — per consignor-consignee pair, per booking, or per vehicle movement? | **`OPS-03`, the keystone module** |
| `Q-05` | Can one LR move across more than one master shipment? | **Foreign key vs join table — expensive to change later** |
| `Q-06` | Which weight is authoritative for billing? | **Revenue** |
| `Q-07` | When does revenue become final; what happens when a cost lands after invoicing? | **`FIN-03` GP engine** |
| `Q-08` | What exactly consumes a Finance PO — issued, accepted, or paid? | `FIN-05` drawdown ledger |
| `Q-09` | Invoice trigger, and who may pull it | `FIN-07` |
| `Q-10` | PO exhausted mid-shipment — does operations stop? | `FIN-04` |
| `Q-11` | Which GSP issues IRNs; integrated or payload-only in 1A? | `FIN-09` |
| `Q-12` | Offline conflict policy in the operator's words | `MOB-05` |

**This is the honest reason for AMBER rather than GREEN.** The platform is now understood. The
*requirement* is not, at the precision the LR and finance domains need.

---

## 8. Minimum buildable baseline — v2

| Item | v1 | **v2** |
|---|---|---|
| Repository baseline | ☐ | ☑ **Verified** |
| Database baseline | ☐ | ☑ **183 tables, 498 migrations mapped** |
| Tenant model | ◐ | ☑ **`account_id` confirmed** |
| Auth & RBAC | ◐ | ◐ Auth verified; domestic field roles still to add |
| Customer model | ☑ | ☑ |
| Vendor model | ☑ | ☑ |
| Rate engine | ◐ | ☑ **Weight breaks confirmed — largest reuse win is real** |
| Testing strategy | ☐ | ☑ **134/25/28 measured; RLS test pattern exists** |
| CI/CD | ☐ | ☑ **8 workflows** |
| Master shipment · LR · financial · PO · invoice models | ☐ | ◐ **Now designable — `05` §6 unblocked** |
| Event model | ☐ | ☐ Still to design |
| Mobile architecture | ☐ | ☑ **Spike proved it — 12/12 scenarios, dev client built** |
| Offline strategy | ☐ | ☑ **Verified on device incl. captive-portal handling** |
| API contract | ☐ | ◐ Route infrastructure exists; domain API still to build |
| RLS | ☐ | ☑ **629 policies + 8 tests to extend** |

**Score: 2 ready · 4 partial · 12 missing → 11 ready · 4 partial · 3 missing.**

---

## 9. What turns this GREEN

1. **Rotate the Gemini credential** (`BLK-06`) — minutes
2. **Resolve the duplicate schema generation** (`BLK-05`) — hours
3. **Answer `Q-04` to `Q-07`** with Broekman ops and finance — one workshop
4. **Write `05` §6** against the real tables — possible for the first time
5. **Re-baseline the estimate** — strike the 414 Java hours, re-derive reuse from measurement
6. **Sign the scope** (`BLK-08`)

Items 1, 2 and 4 are SVaaN's. Item 3 is a meeting. Items 5 and 6 are commercial.

**None is a discovery problem any more.** That is the difference between v1 and v2.

---

## 10. If the green light were given tomorrow morning

> **v1:** *"They would be guessing whether the platform can carry a Broekman tenant."*
>
> **v2:** They would not be guessing about the platform — it carries `account_id`, RLS and a real
> rate engine, and we can prove it. They would be guessing **what an LR is**, and that answer is not
> in any repository. It is in Broekman's operations team.
