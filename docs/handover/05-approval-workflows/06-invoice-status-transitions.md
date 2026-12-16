# Invoice Status Transitions

**Audience:** developers + business stakeholders working on the freight-invoice pipeline.
**Last updated:** 2026-05-24 (Plan 50-18 + Phase 49 email-ingest gate).

## TL;DR

An invoice flows through nine possible statuses. Four are **editable** (users can amend fields and re-validate); four are **terminal** (read-only — paid, disputed, validated, approved); one (`pending_rate_card`) is a transient waiting state.

Two services own automated transitions:

- **`process-invoice` / `process-incoming-emails` edge functions** — write `extracted` when AI extraction completes.
- **`/api/cron/validate-invoices` (Vercel cron, prod-only, 16:00 UTC daily)** — promotes `extracted` → `validated` or `discrepancy_found`.

All other transitions are user-initiated through the invoice detail UI or list bulk actions.

## Status enum

| Status | Meaning | Category |
|---|---|---|
| `received` | Manual upload or pre-extraction state. Invoice row exists but AI hasn't run. | Editable |
| `processing` | AI extraction in flight, OR legacy validation-in-progress marker. | Editable |
| `extracted` | AI extraction complete. Awaiting validation cron. **Primary editable state.** | Editable |
| `pending_rate_card` | Invoice extracted but no matching rate card was available at validation time. Will be picked up on next validation cycle. | Transient |
| `validated` | Validation passed cleanly. No discrepancies. | Terminal (read-only) |
| `discrepancy_found` | Validation found issues. Awaiting user resolution. | Editable |
| `approved` | User/admin signed off (regardless of validation outcome). | Terminal (read-only) |
| `disputed` | User marked the invoice as disputed (the codebase has no separate "rejected" status — disputed covers both). | Terminal (read-only) |
| `paid` | Payment confirmed. End of pipeline. | Terminal (read-only) |

**Source of truth:** `apps/web/app/home/[account]/invoices/_lib/server/check-invoice-editable.ts`.

## End-to-end happy path

```
                                                     ┌────────────────┐
   PDF arrives                                       │  validated     │
   (upload or                ┌──────────────┐  ✓no   └────────────────┘
    email)         ┌────────▶│  extracted   │──────▶
       │           │         └──────────────┘  ✗yes  ┌────────────────┐
       ▼           │                ▲                │ discrepancy_   │
┌────────────┐     │            cron│                │ found          │
│  received  │─────┤            16:00              ──┘
└────────────┘     │                                     │
       │           │                                     ▼
       ▼           │                              user resolves
┌────────────┐     │                                     │
│ processing │─────┘                                     ▼
└────────────┘                                    ┌────────────────┐
                                                  │   approved     │
                                                  └────────────────┘
                                                         │
                                                         ▼
                                                  ┌────────────────┐
                                                  │     paid       │
                                                  └────────────────┘
```

## Transitions in detail

### 1. Upload PDF → `received` → `processing` → `extracted`

| From | To | Trigger | Code |
|---|---|---|---|
| (new row) | `received` | User uploads PDF | `upload-actions.ts:129` |
| `received` | `processing` | Upload server action enqueues AI extraction | `upload-actions.ts:287` |
| `processing` | `extracted` | `process-invoice` edge function completes | `process-invoice/index.ts` |

### 2. Email ingest → `extracted`

| From | To | Trigger | Code |
|---|---|---|---|
| (`incoming_emails` row) | `pending` | Resend webhook hits `/api/email/ingest` | `api/email/ingest/route.ts:440` |
| (`incoming_emails`) | `processing` | Same request, after attachments stored | `api/email/ingest/route.ts:525` |
| (new `invoices` row) | `extracted` | `process-incoming-emails` edge function INSERT path | `supabase/functions/process-incoming-emails/index.ts` |
| (`invoices`) | (unchanged) | Re-extraction of an existing invoice — UPDATE path. **Does NOT touch `status`.** | Same file, UPDATE branch |

> **Note** — until PR #263 promoted Phase 49 past develop, Resend webhooks (account-wide) caused dev test emails to write into qa + prod `incoming_emails`. That leak is now closed by the env-isolation gate in `/api/email/ingest`.

### 3. Cron-driven validation promotion (`extracted` → `validated` / `discrepancy_found`)

`/api/cron/validate-invoices` runs **daily at 16:00 UTC on production only** (Vercel cron is prod-only — dev/QA never auto-promote).

| From | To | Trigger | Code |
|---|---|---|---|
| `extracted` | `validated` | Validation runs and finds zero discrepancies | `api/cron/validate-invoices/route.ts:148` |
| `extracted` | `discrepancy_found` | Validation finds ≥ 1 discrepancy | Same file, same block |

Both writes carry the `WHERE status='extracted'` precondition (Plan 50-18 T-50-18-03 race guard) so a concurrent user-initiated transition can never be silently overwritten.

### 4. Manual Validate Invoice button (detail page)

The "Validate Invoice" / "Re-validate" button on the detail page calls `validateInvoiceAction` → `rate-validation.service.ts::validateInvoice()` → `autoUpdateInvoiceStatus()`. Aligned with the cron promotion path as of PR #277.

| From | To | Condition | Code |
|---|---|---|---|
| `received`, `processing`, `pending_rate_card`, or `extracted` | `validated` | totalDiscrepancies = 0 | `rate-validation.service.ts::autoUpdateInvoiceStatus` |
| `received`, `processing`, `pending_rate_card`, or `extracted` | `discrepancy_found` | totalDiscrepancies > 0 | Same |
| `validated`, `discrepancy_found`, `approved`, `disputed`, `paid` | unchanged | Status not in updatable set — re-validation is a no-op on terminal states | Same |

Both writes carry a `WHERE status=<observed>` race guard, mirroring the cron's `eq('status','extracted')` precondition — a concurrent user-initiated transition (e.g., the user disputes mid-validation) is never silently overwritten.

### 5. Review-tab quick actions

The Review tab in the invoices dashboard exposes per-row "Validate" / "Dispute" buttons.

| From | To | Trigger | Code |
|---|---|---|---|
| any | `validated` | "Mark validated" button | `review-invoices-list.tsx:65` |
| any | `disputed` | "Mark disputed" button | `review-invoices-list.tsx:69` |

### 6. Approval

| From | To | Trigger | Code |
|---|---|---|---|
| any (with `canApprove` gate) | `approved` | "Approve" button (detail page) | `invoice-actions.ts:244` |
| `validated` or `discrepancy_found` | `approved` | Bulk-approve action | `resolution-actions.ts:415` |

`canApprove` requires: zero open tasks (or admin override with reason), zero unresolved discrepancies. Enforced in `check-invoice-status.ts`.

### 7. Dispute resolution

| From | To | Trigger | Code |
|---|---|---|---|
| `discrepancy_found` or `disputed` | `validated` | "Resolve as validated" | `resolve-dispute-action.ts:174` |
| `discrepancy_found` or `disputed` | `approved` | "Resolve as approved" | `resolve-dispute-action.ts:116` |

### 8. Payment

`paid` is reached only through the manual `updateInvoiceStatus` server action (no automation). Caller must pass `status='paid'`.

## Edit vs read-only gating

Every Phase 50 inline-edit server action calls `checkInvoiceEditable(invoiceId)` first. The contract:

- **`EDITABLE_STATUSES`** = `['received', 'processing', 'extracted', 'discrepancy_found']` → returns `isEditable: true`.
- **`TERMINAL_STATUSES`** = `['validated', 'approved', 'paid', 'disputed']` → returns `isEditable: false` with reason `Invoice is <status> and cannot be edited`.
- Any other value (e.g., `pending_rate_card`) returns `isEditable: false` with reason `Invoice status <status> is not editable`.

This is **defense in depth** — the UI also hides edit controls based on the same status, but the server action re-checks before mutating.

## Audit trail

Every status change is logged in `invoice_audit_trail` with the previous + new status and reason. For system-initiated transitions (cron, edge fn `autoUpdateInvoiceStatus`), `user_id` is `null`.

Queries to inspect a single invoice's history:

```sql
SELECT timestamp, action, user_id, changed_data
FROM public.invoice_audit_trail
WHERE invoice_id = '<uuid>'
ORDER BY timestamp DESC;
```

## Environment-specific notes

- **Production**: cron promotes `extracted` → `validated`/`discrepancy_found` daily at 16:00 UTC.
- **Dev + QA**: cron does NOT run (Vercel cron is prod-only). Two options to advance `extracted` rows:
  1. Click the **"Process pending emails"** button on the invoices dashboard — see next section for the full visibility + behaviour rules.
  2. Use the **"Validate Invoice"** button on the detail page to trigger validation per-invoice.
- **Email ingest leaks**: prior to PR #263 (env-isolation gate), dev test emails leaked into qa + prod. The gate is now live on all three envs; new test traffic targeted at `mail.dev.trizel.ai` stays in dev.

## "Process pending emails" button (dev/QA escape hatch)

A small button rendered on the invoices dashboard header that manually invokes the `process-incoming-emails` Supabase edge function. Exists because Vercel cron only fires against Production deployments, so dev + qa never auto-process the `incoming_emails` rows that land via Resend webhooks.

### Where it lives

- **Code**: `apps/web/app/home/[account]/invoices/_components/process-pending-emails-button.tsx` (component) and `apps/web/app/home/[account]/invoices/_lib/server/trigger-process-emails-action.ts` (server action).
- **Mounted in**: `invoice-dashboard.tsx`, right between the Upload section and the Filters section.

### When it's visible

Three rules combine — all must be true for the button to render:

| Rule | Source | Notes |
|---|---|---|
| Route = team invoices dashboard (`/home/[account]/invoices`) | Component is only mounted there | Not on invoice detail page, admin, personal home, marketing, etc. |
| Account type = shipper/freight | The shipper `InvoiceDashboard` renders it; the separate `LspInvoiceDashboard` does not | LSP, vendor, customer-portal accounts never see it |
| `process.env.NEXT_PUBLIC_VERCEL_ENV !== 'production'` | Build-time check inside the component | Production bundle tree-shakes the component entirely |

The Vercel env-variable values used by rule 3:

| Vercel deployment | `NEXT_PUBLIC_VERCEL_ENV` | Button? |
|---|---|---|
| `main` → Production | `production` | ❌ hidden |
| `qa` → QA Custom Env | `preview` (Vercel collapses Custom Envs to `preview`) | ✅ visible |
| `develop` → Preview alias | `preview` | ✅ visible |
| Other PR previews | `preview` | ✅ visible |
| Local `next dev` | `undefined` | ✅ visible |

### What it does NOT gate on

- **Invoice status** — the button is not tied to any invoice status. It operates on the `incoming_emails` table (different enum: `pending | processing | processed | failed`), not the `invoices` table. The button is always visible regardless of how many invoices exist or what statuses they're in.
- **Pending count** — the button does not currently display a pending-emails count. Clicking it when there's nothing to process returns a friendly "No pending emails to process" info toast.

### Permission — server-side, on click

The button itself shows to every authenticated user in non-prod (route + account-type rules apply). The actual server action checks `invoices.process` permission (same gate as Resolve Discrepancy actions) and refuses if the caller lacks it — the toast then shows the error.

### What the click does

1. Server action verifies `invoices.process` permission.
2. Calls `supabase.functions.invoke('process-incoming-emails')` with an empty body.
3. The edge function scans `incoming_emails` for rows where `status='processing'` and processes up to **5 per invocation** (the edge function's own batch limit — `.limit(5)` in its query).
4. For each processed email it:
   - Downloads the attached PDF(s) from the `email-attachments` storage bucket.
   - Calls Gemini for invoice extraction.
   - Either INSERTs a new `invoices` row at `status='extracted'`, or UPDATEs an existing one (matched by `account_id + invoice_number`) without touching its `status`.
   - Inserts `invoice_line_items` with resolved `currency_id` (per #264).
   - Updates the source `incoming_emails` row to `status='processed'`.
5. Toast shows `Processed N email(s) (M succeeded, K failed)` — or the info-toast variant if nothing pending.

### Production safety

Belt-and-braces: the server action itself ALSO refuses to run if `NEXT_PUBLIC_VERCEL_ENV === 'production'` and throws "Manual email processing is disabled on production. Use the scheduled cron." So even if a misconfiguration ever shipped the component to prod, the action would still fail closed.

## Open gaps / TODO

- `processing` status is overloaded (AI-in-flight vs validation-in-flight). Consider splitting into `extracting` + `validating` for clarity.
- `pending_rate_card` is documented as transient but the UI shows the same pill as `processing` in some places. Worth a UX audit.

## Recently resolved

- Manual `validateInvoiceAction` now aligns with the cron — re-validation from the UI writes `discrepancy_found` when discrepancies are found (instead of the legacy `processing`), and `extracted` is now in the updatable-statuses set so re-validating an extracted invoice from the UI takes effect. Includes a `WHERE status=<observed>` race guard. (PR #277)
