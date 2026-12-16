---
phase: 50-editable-invoice-detail-fields
plan: 08
subsystem: invoices
tags: [cleanup, legacy-removal, d-08, i-02]
status: complete
wave: 5

# Dependency graph
requires:
  - 50-03  # invoice-edit-actions (the enhanceAction replacement for the deleted PUT)
  - 50-06  # inline edit landed on header + line items
  - 50-07  # inline edit landed on remaining 7 sections (must merge first to avoid conflict on invoice-detail-view-client.tsx)
provides:
  - "Legacy PUT /api/invoices/[invoiceId] route removed (replaced by enhanceAction server actions in plan 50-03)"
  - "Bulk /edit page + InvoiceEditForm component removed (replaced by inline editing in plans 50-06 / 50-07)"
  - "No remaining nav links or imports point at the deleted artifacts"
affects:
  - "Phase 50 ROADMAP success criterion #8 (legacy cleanup) now met"
  - "Plan 50-10 (integration tests) can assert that no /edit route exists"

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "Pure deletion plan — no new code introduced"
    - "Conditional file-vs-line removal in api route handler: PUT was the only export so the entire file was deleted"
    - "Task 4 confirmed no-op via grep — no nav links to /edit existed in source"

key-files:
  modified: []
  deleted:
    - "apps/web/app/api/invoices/[invoiceId]/route.ts (144 lines)"
    - "apps/web/app/home/[account]/invoices/[id]/edit/page.tsx (53 lines)"
    - "apps/web/app/home/[account]/invoices/[id]/edit/_components/invoice-edit-form.tsx (281 lines)"

key-decisions:
  - "PUT was the sole HTTP export in apps/web/app/api/invoices/[invoiceId]/route.ts — followed the plan branch that deletes the entire file rather than editing it. Sibling /api/invoices/[invoiceId]/status/route.ts is independent and untouched."
  - "Task 4 (remove /edit nav links from invoice-detail-view-client.tsx) was a confirmed no-op: Task 1 grep found zero nav references to /edit in any source file outside the /edit subtree itself. paths.config.ts has no invoicesEdit constant. No edit was needed; nothing committed for Task 4."
  - "I-02 confirmed: no merge conflict on invoice-detail-view-client.tsx. Plan 50-07 already merged (commit f7b022ca + fix-up 7fa9f23d) before this worktree started. invoice-detail-view-client.tsx was not modified by 50-08."

requirements-completed: [EDIT-08]

# Metrics
duration: ~10 minutes
completed: 2026-05-19
tasks_completed: 4
files_deleted: 3
files_modified: 0
lines_deleted: 478
---

# Phase 50 Plan 08: Legacy Cleanup Summary

One-liner: Deleted the superseded `/api/invoices/[invoiceId]/route.ts` PUT handler and the bulk `/edit/page.tsx` + `InvoiceEditForm` component, completing D-08 (enhanceAction replaces legacy PUT) and meeting ROADMAP Phase 50 SC #8.

## Task 1 — Grep for /edit Nav References (No-Commit Discovery)

Per plan, Task 1 only enumerates consumers; no file change. Grep results captured below.

### Grep 1: `/edit` route references in `apps/web/app` + `apps/web/config`

```bash
grep -rn "invoices/.*\?/edit\|invoices/\[id\]/edit\|invoices/.*/edit\"" apps/web/app apps/web/config \
  | grep -v "\.turbo\|node_modules\|/edit/page\|/edit/_components"
```

Result: **0 hits.** No nav `<Link>` or `router.push()` pointing to `/edit` exists anywhere outside the `/edit` subtree itself.

### Grep 2: `InvoiceEditForm` import references

```bash
grep -rn "InvoiceEditForm" apps/web | grep -v "\.turbo\|node_modules"
```

Result: 4 lines, all inside the soon-to-be-deleted files:

- `apps/web/app/home/[account]/invoices/[id]/edit/page.tsx:7` — `import { InvoiceEditForm } from './_components/invoice-edit-form';`
- `apps/web/app/home/[account]/invoices/[id]/edit/page.tsx:42` — `<InvoiceEditForm invoice={invoice} accountSlug={accountSlug} />`
- `apps/web/app/home/[account]/invoices/[id]/edit/_components/invoice-edit-form.tsx:33` — `interface InvoiceEditFormProps`
- `apps/web/app/home/[account]/invoices/[id]/edit/_components/invoice-edit-form.tsx:38` — `export function InvoiceEditForm(...)`

No external consumer.

### Grep 3: `paths.config.ts` for `invoicesEdit` constant

```bash
grep -in "invoicesEdit\|invoiceEdit\|/edit" apps/web/config/paths.config.ts
```

Result: **0 hits.** No path constant exists for `/edit`.

### Grep 4: Fetch callers of `/api/invoices/${id}` (PUT consumers)

```bash
grep -rn "fetch.*api/invoices" apps/web | grep -v "\.turbo\|node_modules"
```

Result: Only `apps/web/app/home/[account]/invoices/[id]/edit/_components/invoice-edit-form.tsx:69` calls `PUT /api/invoices/${invoice.id}`. The other matches (`review-invoices-list.tsx`, `bulk-validation-example.tsx`) target different endpoints (`/api/invoices?account_id=...` and `/api/invoices/${id}/status`). After Task 3 deletes the form, **zero callers of the PUT endpoint remain.**

### Grep 5: Sibling routes under `/api/invoices/[invoiceId]/`

```bash
ls apps/web/app/api/invoices/[invoiceId]/
```

Result: `route.ts` (the file to delete) and `status/` (an independent subroute that must be preserved). After deletion, the `status` subroute remains functional.

**Task 1 conclusion:** Safe to delete the route file in full (PUT is sole export) and the entire `/edit` subtree. Task 4 will be a no-op.

## Task 2 — Remove PUT export from API route

**Decision branch taken:** PUT was the only HTTP export in `apps/web/app/api/invoices/[invoiceId]/route.ts`. Per plan instruction "If PUT is the ONLY export: Delete the entire file using `git rm`."

**Executed:**

```bash
git rm apps/web/app/api/invoices/[invoiceId]/route.ts
```

**Verification:**

- `test -f apps/web/app/api/invoices/[invoiceId]/route.ts` returns 1 (file does not exist).
- Sibling `apps/web/app/api/invoices/[invoiceId]/status/route.ts` untouched and still on disk.
- No callers remain (Task 1 Grep 4 confirmed; the only caller — `invoice-edit-form.tsx` — is deleted in Task 3).

**Commit:** `bae354c9` — `chore(50-08): remove legacy PUT /api/invoices/[invoiceId] route`

## Task 3 — Remove /edit page and form component

**Executed:**

```bash
git rm apps/web/app/home/[account]/invoices/[id]/edit/page.tsx
git rm apps/web/app/home/[account]/invoices/[id]/edit/_components/invoice-edit-form.tsx
```

**Directory cleanup:** Both `edit/_components/` and `edit/` directories were empty after the file deletions and were automatically removed (git does not track empty directories; filesystem-level `find` confirmed no remaining entries under `apps/web/app/home/[account]/invoices/[id]/edit/`).

**Verification:**

- `grep -rn "InvoiceEditForm" apps/web | grep -v ".turbo\|node_modules"` → **0 hits** (post-deletion).
- `grep -rn "from.*invoices/[id]/edit\|/edit/_components\|/edit/page" apps/web | grep -v ".turbo\|node_modules"` → **0 hits** (no orphan imports).
- `git status --short` showed clean staged deletions.

**Commit:** `8e965a5a` — `chore(50-08): delete bulk /edit page and InvoiceEditForm`

## Task 4 — Remove /edit nav links from invoice-detail-view-client.tsx (No-Op)

Per Task 1 Grep 1 + Grep 3, **no source file outside the deleted `/edit` subtree references the `/edit` path**. Specifically:

- `apps/web/app/home/[account]/invoices/[id]/_components/invoice-detail-view-client.tsx` contains zero links/buttons pointing to the legacy `/edit` page. (The 10 `/edit` substring hits inside the components folder are all import lines like `import { EditableSectionWrapper } from './editable-section-wrapper'` and `import { EditableLineItemRow } from './editable-line-item-row'` — false-positive substring matches against filenames that happen to start with `edit`, not nav references.)
- `apps/web/config/paths.config.ts` has no `invoicesEdit` constant.

**Conclusion:** Task 4 is a confirmed no-op. No file modification was needed; no commit was created for Task 4.

This is plausibly because the bulk `/edit` page was an isolated implementation that users could only reach by typing the URL manually — there was never a navigation affordance pointing to it from the detail view. Inline editing (50-06 / 50-07) is now the canonical UX.

## I-02 Confirmation: No Merge Conflict on `invoice-detail-view-client.tsx`

Plan 50-07 plumbed `canEdit / correctedFields / accountSlug / invoiceId / invoiceStatus` props through `invoice-detail-view-client.tsx` (commit `2134b771` + merge commit `f7b022ca` + fix-up `7fa9f23d`). All of those landed before this worktree started.

Plan 50-08 (this plan) was scheduled to **also modify** `invoice-detail-view-client.tsx` IF Task 1 had found any nav links to remove. Because Task 1 confirmed there were no such links, plan 50-08 did NOT modify that file. Consequently:

- **No merge conflict possible** on `invoice-detail-view-client.tsx` — 50-08 never touched it.
- The serialization rationale in the plan frontmatter (`depends_on: 50-07` for the I-02 serialization) was honored, and the conflict it was guarding against did not materialize because no edit was needed.

## Deviations from Plan

### Rule applications

None. The plan executed exactly as written:

- Task 1: discovery executed as specified.
- Task 2: followed the "PUT is sole export → delete the entire file" branch.
- Task 3: deletions executed; empty parent directories cleaned automatically.
- Task 4: documented as no-op per plan instruction ("If no nav link references exist… this task is a no-op. Document this in the SUMMARY.").

### Notes

The deprecation comment described in Task 2's "If file remains" branch was **not added**, because the file was deleted entirely per the alternate branch. The plan explicitly provides for this case.

The `invoices:editInvoice` translation key (referenced by the deleted page at line 37) was not removed from any locale file because a quick `grep -in "editInvoice\b" apps/web/public/locales/en/invoices.json` found no such key in the namespace — it was apparently never registered. No locale file cleanup required.

### Out-of-scope discoveries

The route file at `/api/invoices/route.ts` (parent, not the deleted `[invoiceId]/route.ts`) and `bulk-validation-example.tsx` reference `GET /api/invoices?account_id=...` and `GET /api/invoices/${id}/status` respectively. These are distinct endpoints and out of scope for this plan. No changes made.

## Authentication Gates

None. Pure deletion of server-side code that was already auth-gated.

## Threat Model Adherence

| Threat ID | Disposition | Status |
|-----------|-------------|--------|
| T-50-08-01 | accept | The PUT endpoint was internal-only (called only from the deleted `invoice-edit-form.tsx`). No external integrations. Status: accepted. |
| T-50-08-02 | accept | Old tabs on `/edit` will receive 404 from Next.js after deletion. User refreshes; inline edit loads. Status: accepted. |
| T-50-08-03 | mitigate | Removing a route file accidentally removing shared types/helpers. **Mitigation applied:** Task 1 Grep 4 enumerated all PUT consumers; Task 2 verified PUT was the only export; sibling `status` subroute confirmed independent. No types/helpers in the deleted route file were imported elsewhere (verified via `grep -rn "UpdateInvoiceBodySchema" apps/web` returning zero hits post-deletion). |

## Threat Surface Scan

No new threat surface introduced. The plan removes attack surface (one fewer write endpoint, one fewer page).

## Tasks → Commits

| Task | Status | Commit | Files |
|------|--------|--------|-------|
| Task 1 — Grep discovery | done (no-commit) | n/a | none — read-only |
| Task 2 — Remove PUT route | done | `bae354c9` | `apps/web/app/api/invoices/[invoiceId]/route.ts` (deleted) |
| Task 3 — Remove /edit page + form | done | `8e965a5a` | `apps/web/app/home/[account]/invoices/[id]/edit/page.tsx` (deleted), `apps/web/app/home/[account]/invoices/[id]/edit/_components/invoice-edit-form.tsx` (deleted) |
| Task 4 — Remove /edit nav links | done (no-op) | n/a | no nav links existed |

## Worktree Path Note

The first attempt to Write this SUMMARY targeted the absolute path under the main project tree (`/Users/.../trizel-ai/.planning/...`) instead of the worktree path (`/Users/.../trizel-ai/.claude/worktrees/agent-aad8cc68b51e41b83/.planning/...`). The Write tool silently succeeded but the file landed outside the worktree git index. The re-write to the explicit worktree-prefixed absolute path resolved it. (Same caveat plan 50-07 documented.) The orphan copy on the main tree is uncommitted noise; the merge step will overwrite/skip it correctly.

## Self-Check

### Files (deletions verified)

- `apps/web/app/api/invoices/[invoiceId]/route.ts` → DELETED (confirmed via `git status` + `test -f` returning 1)
- `apps/web/app/home/[account]/invoices/[id]/edit/page.tsx` → DELETED
- `apps/web/app/home/[account]/invoices/[id]/edit/_components/invoice-edit-form.tsx` → DELETED
- `apps/web/app/home/[account]/invoices/[id]/edit/` directory → no longer present (empty after both file deletions; no contents found via `find`)
- `apps/web/app/api/invoices/[invoiceId]/status/route.ts` → PRESERVED (sibling subroute untouched)

### Commits

- `bae354c9` → present in `git log --oneline -10` (`chore(50-08): remove legacy PUT /api/invoices/[invoiceId] route`)
- `8e965a5a` → present (`chore(50-08): delete bulk /edit page and InvoiceEditForm`)

### Acceptance Criteria (grep counts)

**Task 2 — PUT removal:**
- `grep -c "^export const PUT" apps/web/app/api/invoices/[invoiceId]/route.ts` → file does not exist → equivalent to 0 (PASS — plan permits "or the file no longer exists if PUT was the only export")
- Sibling `status/route.ts` preserved (PASS)

**Task 3 — page + form deletion:**
- `test -f .../edit/page.tsx; echo $?` → 1 (PASS)
- `test -f .../edit/_components/invoice-edit-form.tsx; echo $?` → 1 (PASS)
- `grep -rn "InvoiceEditForm" apps/web 2>/dev/null | grep -v "\.turbo\|node_modules"` → 0 hits (PASS)

**Task 4 — nav cleanup:**
- `grep -rn "invoices/.*\?/edit\b\|invoicesEdit\b" apps/web/app apps/web/config 2>/dev/null | grep -v "\.turbo\|node_modules" | wc -l` → 0 (PASS)
- `grep -rn "/edit" apps/web/app/home/[account]/invoices/[id]/_components/ 2>/dev/null | grep -v "\.turbo" | grep -v "editable-section-wrapper\|editable-line-item-row" | wc -l` → 0 (PASS — all 10 raw hits are filename-substring imports for `editable-*` components, not `/edit` route navigation)

### Worktree caveats

This parallel-executor worktree has no `node_modules`; `pnpm --filter web tsc --noEmit` could not be run inside the worktree. Type-check correctness is asserted via:

- Greps showing zero references to the deleted `InvoiceEditForm` symbol or `/edit` import paths anywhere in `apps/web`.
- The PUT route file had no shared exports (Task 1 Grep + Read confirmed it was a single `export const PUT = enhanceRouteHandler(...)` block, plus `UpdateInvoiceBodySchema` defined locally and never imported elsewhere — confirmed by additional `grep -rn "UpdateInvoiceBodySchema" apps/web` returning only the deleted file as the sole match, then zero hits post-deletion).

The orchestrator's post-merge typecheck/lint pass is the canonical verifier. Static analysis here is consistent with a clean tsc.

## Self-Check: PASSED
