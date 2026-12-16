# Deferred Items — Phase 33

## Pre-existing typecheck errors (out of scope for Phase 33)

Discovered during `pnpm --filter web typecheck` run as part of Task 1 verification.
These errors exist in files completely unrelated to `po-template-config.ts` and are
pre-existing on `feat/trz13-multi-po-upload` as of commit 4778baf3 (before any Phase 33 work).

**Scope boundary rule applied:** Only auto-fix issues DIRECTLY caused by current task's changes.

| File | Error (abbreviated) |
|------|---------------------|
| app/home/[account]/charge-templates/_components/charge-template-form-dialog.tsx:413 | TS2322 — Property 'base_charge_code_ids' missing |
| app/home/[account]/charge-templates/_components/create-charge-template-dialog.tsx:327 | TS2322 — Property 'base_charge_code_ids' missing |
| app/home/[account]/charge-templates/_components/publish-template-dialog.tsx:238 | TS2339 — Property 'account_name' does not exist |
| app/home/[account]/charge-templates/_components/publish-template-dialog.tsx:239 | TS2339 — Property 'account_name' does not exist |
| app/home/[account]/charge-templates/new/page.tsx:171 | TS2322 — base_charge_code_ids type mismatch |

**Confirmation that new file is clean:**
`pnpm --filter web typecheck 2>&1 | grep po-template-config` returns no matches.
The new `po-template-config.ts` produces zero typecheck errors.

**Recommendation:** These errors should be tracked in a separate quick task
(suggested prefix `fix(charge-templates):`) or folded into a future charge-templates
phase. They block neither Phase 33 nor downstream Phase 34–41 work since charge-templates
code path is orthogonal to the purchase-orders upload chain.
