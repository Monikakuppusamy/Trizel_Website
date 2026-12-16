# Phase 35 — Deferred / Out-of-Scope Items Noted During Execution

## Pre-existing typecheck errors in `apps/web/app/home/[account]/charge-templates/`

Running `pnpm --filter web typecheck` on the untouched baseline (pre-Task 1) reports 5 errors, all confined to `charge-templates/` files and all pre-dating Phase 35:

- `charge-template-form-dialog.tsx(413,9)` — missing `base_charge_code_ids`
- `create-charge-template-dialog.tsx(327,11)` — missing `base_charge_code_ids`
- `publish-template-dialog.tsx(238,35)` — `account_name` not on type
- `publish-template-dialog.tsx(239,83)` — `account_name` not on type
- `new/page.tsx(171,7)` — `charge_code_id` `undefined` incompatibility

These are already tracked in `.planning/GSD_Fix_CI_TS_Errors.md`. They are outside Phase 35's scope (`purchase-orders/` only) and must NOT be fixed here.

**Impact on Phase 35 verification:** `pnpm --filter web typecheck` exits non-zero due to these pre-existing errors, but grep on the tsc output confirms zero errors in any Phase 35-touched file (`download-template-button.tsx`, `po-list-client.tsx`, `po-empty-state.tsx`). Phase 35 type-level correctness is verified by exclusion — no new errors introduced.
