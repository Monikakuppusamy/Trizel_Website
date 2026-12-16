# Security Scan Report

**Date:** 2026-03-15
**Branch:** develop
**Scanned by:** Automated security scan (quick task 14)

---

## Summary Table

| # | Scan | Status | Key Finding |
|---|------|--------|-------------|
| 1 | npm audit (CRITICAL/HIGH) | FAIL | 1 CRITICAL, 9+ HIGH vulnerabilities |
| 2 | Hardcoded secrets | WARN | Dev-only keys in .env.development (local only) |
| 3 | Unauthenticated API routes | FAIL | 3 routes lack auth: health, version, test-usage-limits, debug-rate-comparison |
| 4 | SEC-004: Vendor role permissions | FAIL | Vendor role has `settings.manage` since migration 20250108 |
| 5 | SEC-009: Input validation gaps | FAIL | 13 routes accept request.json() without Zod validation |
| 6 | SEC-011: Dashboard auth bypass TODOs | PASS | No auth bypass TODOs found in app/home/ |
| 7 | SEC-010: console.log pollution | FAIL | 212 console.log calls across 49 files in production code |

---

## 1. npm Audit — CRITICAL and HIGH Vulnerabilities

**Status:** FAIL
**Findings:**

### CRITICAL

| Package | Vulnerability | Fix Available |
|---------|--------------|---------------|
| `jspdf` (apps__web) | Local File Inclusion/Path Traversal (GHSA-f8cm-6447-x5h2) | Yes — upgrade to >=4.0.0 |

### HIGH

| Package | Vulnerability | Fix Available |
|---------|--------------|---------------|
| `xlsx` (apps__web) | Prototype Pollution in SheetJS (GHSA-4r6h-8v6p-xvw6) | No — patched: `<0.0.0` (no fix upstream) |
| `xlsx` (apps__web) | ReDoS via SheetJS (GHSA-5pgg-2g8v-p4x9) | No — patched: `<0.0.0` (no fix upstream) |
| `jspdf` (apps__web) | PDF Injection via AcroFormChoiceField (GHSA-pqxr-3g65-p328) | Yes — upgrade to >=4.1.0 |
| `jspdf` (apps__web) | DoS via Unvalidated BMP Dimensions (GHSA-95fx-jjr5-f39c) | Yes — upgrade to >=4.1.0 |
| `jspdf` (apps__web) | PDF Object Injection via addJS (GHSA-9vjf-qc39-jprp) | Yes — upgrade to >=4.2.0 |
| `jspdf` (apps__web) | DoS via Malicious GIF Dimensions (GHSA-67pg-wm7f-q7fj) | Yes — upgrade to >=4.2.0 |
| `minimatch` (tooling__eslint) | ReDoS via repeated wildcards (GHSA-3ppc-4f35-3m26, GHSA-7r86-cg39-jmmj, GHSA-23c5-xmqv-rm74) | Yes — upgrade eslint-config-next |
| `minimatch` (@keystatic/core) | ReDoS (GHSA-3ppc-4f35-3m26, GHSA-7r86-cg39-jmmj, GHSA-23c5-xmqv-rm74) | Awaiting @keystatic/core release |
| `rollup` (@sentry/nextjs) | Arbitrary File Write via Path Traversal (GHSA-mw96-cpmx-2vgc) | Yes — upgrade @sentry/nextjs (needs rollup >=4.59.0) |
| `serialize-javascript` | RCE via RegExp.flags / Date.prototype.toISOString() | Check pnpm audit for current path |

**Recommended fix:**
- Priority 1: `pnpm --filter web update jspdf@latest` (resolves CRITICAL + 4 HIGH, upgrade to >=4.2.0)
- Priority 2: Replace `xlsx` with a maintained alternative (e.g., `exceljs`) — no upstream fix available
- Priority 3: Update `@sentry/nextjs` to pull in rollup >=4.59.0
- Priority 4: Update `eslint-config-next` via `pnpm --filter tooling__eslint update`

---

## 2. Hardcoded Secrets Scan

**Status:** WARN
**Findings:**

### Pattern matches analyzed:

**`SUPABASE_SECRET_KEY` and `NEXT_PUBLIC_SUPABASE_PUBLIC_KEY` in `.env.development`:**
```
NEXT_PUBLIC_SUPABASE_PUBLIC_KEY=sb_publishable_ACJWlzQHlZjBrEguHvfOxg_3BJgxAaH
SUPABASE_SECRET_KEY=PLACEHOLDER_SUPABASE_KEY
SUPABASE_DB_WEBHOOK_SECRET=WEBHOOKSECRET
```
Assessment: These are **local development credentials** for the local Supabase instance (`http://127.0.0.1:54321`). They are not production secrets. However, `.env.development` is committed to the repository.

**`service_role` references:** All occurrences are in code comments or test descriptions — no hardcoded service_role keys found in TypeScript/JS code.

**`RESEND_API_KEY`:** Set to empty string in `.env.development` — not hardcoded.

**`bearer` token patterns:** Only found in test files (`Bearer test-cron-secret`, `Bearer wrong-secret`) and dynamic `Bearer ${RESEND_API_KEY}` template literals — no hardcoded bearer tokens in production code.

**No hardcoded production secrets found** in `*.ts`, `*.tsx`, or `*.js` files.

**Recommended fix:**
- Add `.env.development` to `.gitignore` or rotate the committed local dev Supabase keys if the repository is public/shared.
- The `SUPABASE_DB_WEBHOOK_SECRET=WEBHOOKSECRET` is a trivially guessable secret — use a stronger value even for local dev.

---

## 3. Unauthenticated API Routes

**Status:** FAIL
**Findings:**

Scanned all 83 route files under `apps/web/app/api/`.

### Routes with NO authentication:

| Route | Method | Risk Assessment |
|-------|--------|----------------|
| `app/api/health/route.ts` | GET | LOW — intentionally public health check, returns `{status: "ok"}` only |
| `app/api/version/route.ts` | GET | LOW — intentionally public, returns build timestamp only |
| `app/api/test-usage-limits/route.ts` | GET | HIGH — **no auth at all**, exposes account IDs and usage limits of a real account via `getSupabaseServerClient()` (relies on RLS but no explicit user check; returns first account found) |
| `app/api/debug-rate-comparison/route.ts` | GET | MEDIUM — checks `client.auth.getUser()` but does NOT reject unauthenticated users (only logs null user), exposes rate card and lane pair data |

### Routes with acceptable non-user auth:

| Route | Auth Method |
|-------|-------------|
| `app/api/billing/webhook/route.ts` | `auth: false` (webhook signature validation expected by billing provider) |
| `app/api/db/webhook/route.ts` | `auth: false` (Supabase DB webhook — secret-based) |
| `app/api/cron/*/route.ts` | `CRON_SECRET` header validation |
| `app/api/email/ingest/route.ts` | Resend webhook signature (`Authorization: Bearer ${resendApiKey}`) |
| `app/api/approve/route.ts` | Magic token validation (intentional — external approvers) |
| `app/api/log-drain/route.ts` | Authorization header check |

**Recommended fix:**
- Remove `app/api/test-usage-limits/route.ts` or add `isSuperAdmin()` check before any data access.
- Add explicit `if (!user) return 401` to `app/api/debug-rate-comparison/route.ts` or remove this debug endpoint.
- Consider removing both debug/test routes before production deployment.

---

## 4. SEC-004: Vendor Role Permission Check

**Status:** FAIL
**Findings:**

The `vendor` role **has** `settings.manage` permission. This was granted in migration `20250108150000_add_vendor_role.sql`:

```sql
INSERT INTO public.role_permissions(role, permission)
VALUES
  ('vendor', 'settings.manage')
ON CONFLICT (role, permission) DO NOTHING;
```

**Context:** The migration comment says "Vendors can only view settings (minimal permission)" and "We'll control access through RLS policies and vendor relationships." However, `settings.manage` is the **manage** permission (not a read-only permission), and it is reused throughout the codebase to gate invoice approval, LSP profile management, customer relationships, charge code mappings, and approval workflow configuration.

**Migration `20250708230000_implement_planned_roles_system.sql`** explicitly notes: "No specific permissions for vendor role (basic access only)" — but does not revoke the previously granted `settings.manage`.

**Impact:** Vendor users who are members of a shipper account can potentially:
- Create/update charge code mappings (RLS on `vendor_charge_code_mappings` uses `settings.manage`)
- Invoke LSP profile management functions
- Access invoice approval configuration endpoints

**Recommended fix:** Create a migration to revoke `settings.manage` from the vendor role:
```sql
DELETE FROM public.role_permissions WHERE role = 'vendor' AND permission = 'settings.manage';
```
Then verify vendor-specific RLS policies use `is_vendor_member()` rather than `has_permission(..., 'settings.manage')`.

---

## 5. SEC-009: Input Validation Gaps

**Status:** FAIL
**Findings:**

13 route handlers accept `request.json()` body input without Zod validation (no `enhanceRouteHandler` with schema, no `.parse()`, no `.safeParse()`):

| Route | Methods | Risk |
|-------|---------|------|
| `app/api/test/usage-alert/route.ts` | POST | MEDIUM — manual field extraction from body, admin-only but no schema |
| `app/api/auth/partner-invitations/accept/route.ts` | POST | HIGH — processes partner invitations |
| `app/api/auth/partner-invitations/decline/route.ts` | POST | HIGH — processes partner invitations |
| `app/api/admin/email-sequences/route.ts` | POST | MEDIUM — admin route |
| `app/api/admin/email-sequences/[id]/route.ts` | PUT/PATCH | MEDIUM — admin route |
| `app/api/admin/incoterms/route.ts` | POST | MEDIUM — admin route |
| `app/api/admin/incoterms/[id]/route.ts` | PUT/DELETE | MEDIUM — admin route |
| `app/api/admin/pricing-tiers/route.ts` | POST | MEDIUM — admin route |
| `app/api/admin/pricing-tiers/[id]/toggle/route.ts` | POST | MEDIUM — admin route |
| `app/api/admin/overage-rules/route.ts` | POST | MEDIUM — admin route |
| `app/api/admin/overage-rules/[id]/route.ts` | PUT/DELETE | MEDIUM — admin route |
| `app/api/admin/pricing-limits/route.ts` | POST | MEDIUM — admin route |
| `app/api/admin/pricing-limits/[limitId]/route.ts` | PUT/DELETE | MEDIUM — admin route |

Note: The `app/api/approve/route.ts` **does** validate using `ApprovalSchema.parse(body)` — correctly implemented.

**Recommended fix:** Wrap all routes with `enhanceRouteHandler` and add a Zod schema for body validation. Priority: `partner-invitations/accept` and `partner-invitations/decline` (accessible to authenticated non-admin users).

---

## 6. SEC-011: Dashboard Auth Bypass TODOs

**Status:** PASS
**Findings:**

Searched all `.ts` and `.tsx` files under `apps/web/app/home/` for TODO/FIXME/HACK comments mentioning: `role`, `auth`, `permission`, `bypass`, `skip`, `disable`.

**No auth bypass TODOs found.** The TODOs present in the codebase are feature TODOs (e.g., "TODO: Implement CSV export", "TODO: Calculate from lane pairs") — none disable or skip authentication/authorization checks.

**Recommended fix:** N/A

---

## 7. SEC-010: console.log Pollution

**Status:** FAIL
**Findings:**

**212 `console.log` calls** across **49 files** in `apps/web/app/` and `apps/web/lib/` (excluding test files).

### Top offenders by file:

| File | console.log calls | Concern |
|------|-------------------|---------|
| `app/home/[account]/invoices/_lib/hooks/use-invoice-realtime.ts` | ~15 | Leaks invoice IDs, subscription state, account IDs to browser console |
| `app/home/[account]/invoices/_lib/server/approval-actions.ts` | ~8 | Leaks magic tokens, approver emails, approval request IDs in server logs |
| `app/home/[account]/invoices/_lib/server/approval-email.service.ts` | ~6 | Logs magic links and expiry times — includes sensitive approval tokens |
| `app/home/[account]/invoices/_lib/utils/data-migration.ts` | ~5 | Logs migration details |
| `app/home/[account]/invoices/_lib/server/vendor-matching-actions.ts` | 2 | Logs vendor tax IDs and match details |
| `app/home/[account]/settings/profile/_components/shipper-compliance-form.tsx` | 3 | Logs file upload details including form data |
| `app/home/[account]/customer-rates/_components/customer-rate-cards-client.tsx` | 2 | Logs rate card and vendor info to browser console |

### Critical security concern:
`approval-actions.ts` logs magic tokens directly:
```typescript
console.log('Magic token:', approver.magic_token);
```
This is a HIGH severity issue — magic tokens grant ability to approve/reject invoices without additional authentication. These tokens should never be logged.

**Recommended fix:**
1. Immediate: Remove `console.log('Magic token:', approver.magic_token)` in `approval-actions.ts` and similar token/credential logging.
2. Replace all `console.log` calls with the project's structured logger (`getLogger()` from `@kit/shared/logger`) which supports log levels and can be configured to suppress in production.
3. Use ESLint `no-console` rule to prevent new additions.
