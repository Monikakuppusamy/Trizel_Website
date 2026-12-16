# Phase 36 Deferred Items

## Pre-existing typecheck failures (out of scope for 36-01)

Discovered during `pnpm typecheck` while validating Task 1/2 of Plan 36-01. All errors are in `charge-templates/` files and are unrelated to Phase 36's upload page work. Plan 36-01 introduced zero new typecheck errors — both new files (`purchase-orders/upload/page.tsx` and `purchase-orders/_components/po-upload-page.tsx`) compile cleanly.

Errors (pre-existing on base commit `cf650bcf`):

- `apps/web/app/home/[account]/charge-templates/_components/charge-template-form-dialog.tsx:413` — missing `base_charge_code_ids` field
- `apps/web/app/home/[account]/charge-templates/_components/create-charge-template-dialog.tsx:327` — missing `base_charge_code_ids` field
- `apps/web/app/home/[account]/charge-templates/_components/publish-template-dialog.tsx:238-239` — `account_name` property not on type
- `apps/web/app/home/[account]/charge-templates/new/page.tsx:171` — `charge_code_id: string | null | undefined` not assignable to `string | null`

Action: Not fixed here (SCOPE BOUNDARY rule — only auto-fix issues directly caused by the current plan's changes). Should be addressed in a separate charge-templates maintenance plan.
