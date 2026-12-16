# Fix CI TypeScript Errors — Recurring Build Failures

## Problem
TypeScript CI check fails on every PR/merge in the repo. CodeQL also flagged
as potentially failing (now confirmed already fixed in codeql.yml).

## Root Causes (from /gsd-scan)
1. 4 RPC functions missing from database.types.ts — SQL in migrations_backup/
   never moved to active migrations/ so types are stale:
   - cancel_approval_request
   - get_user_invoice_stats
   - debug_approval_request
   - import_sample_rate_cards_for_account
2. base_charge_code_ids missing in 3 charge template form dialogs
   (charge-template-form-dialog.tsx, create-charge-template-dialog.tsx,
   charge-templates/new/page.tsx)
3. account_name missing on inline type in publish-template-dialog.tsx —
   should import AffectedRateCard from rate-card-impact.service.ts
4. charge_code_id nullability — new/page.tsx produces undefined,
   schema expects string | null (fix: charge_code_id ?? null)
5. Invoice stats array access on Boolean — cascading from issue 1
6. @sentry/nextjs dependency not found — may also be causing
   NEXT_PUBLIC_SENTRY_ENVIRONMENT guard to fail (impacts UAT feedback button)

## Fix Order
1. Move backup migrations to active, regenerate types (pnpm supabase:web:typegen)
2. Fix base_charge_code_ids — add default [] at call sites
3. Fix account_name — import AffectedRateCard type
4. Fix nullability — charge_code_id ?? null in new/page.tsx
5. Investigate @sentry/nextjs — install or replace with alternative guard

## Affected Files
- apps/web/app/approve/page.tsx
- apps/web/app/home/(user)/_components/user-dashboard.tsx
- apps/web/app/home/[account]/charge-templates/_components/charge-template-form-dialog.tsx
- apps/web/app/home/[account]/charge-templates/_components/create-charge-template-dialog.tsx
- apps/web/app/home/[account]/charge-templates/_components/publish-template-dialog.tsx
- apps/web/app/home/[account]/charge-templates/new/page.tsx
- apps/web/app/home/[account]/invoices/_lib/server/approval-actions.ts
- apps/web/app/home/[account]/rate-cards/_lib/server/rate-card-actions.ts
- .github/workflows/codeql.yml (already fixed)

## Branch
fix/ci-codeql-ts-errors (from develop)

## Post-fix verification
- pnpm typecheck must return 0 errors locally before PR is raised
- CI TypeScript check must pass on PR