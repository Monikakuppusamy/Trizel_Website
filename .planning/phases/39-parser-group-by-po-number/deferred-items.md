# Phase 39 — Deferred / Out-of-Scope Items

## Pre-existing typecheck errors (unrelated to Phase 39 changes)

Encountered during `pnpm --filter web typecheck` at Phase 39-01 execution.
All errors are in `apps/web/app/home/[account]/charge-templates/` — entirely
unrelated to the PO upload parser pipeline.

- `charge-template-form-dialog.tsx(413,9)`: missing `base_charge_code_ids` property
- `create-charge-template-dialog.tsx(327,11)`: missing `base_charge_code_ids` property
- `publish-template-dialog.tsx(238,35)` / `(239,83)`: missing `account_name` property
- `new/page.tsx(171,7)`: incompatible `charge_code_id` type (undefined vs null)

These failures exist on the base commit (73dfa8dd) prior to Phase 39 edits
and are in separate subsystem ownership. Not addressed by this phase per
the executor SCOPE BOUNDARY rule (only auto-fix issues DIRECTLY caused by
the current task's changes).

Grep verification: `pnpm --filter web typecheck 2>&1 | grep -E "po-upload-actions|po-template-config|purchase-orders"` returns zero matches.
