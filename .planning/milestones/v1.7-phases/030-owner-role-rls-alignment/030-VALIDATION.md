---
phase: 030
slug: owner-role-rls-alignment
status: approved
nyquist_compliant: true
wave_0_complete: true
created: 2026-04-12
---

# Phase 030 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | pgTAP (via Supabase test runner) |
| **Config file** | `apps/web/supabase/tests/database/00000-makerkit-helpers.sql` (test helpers) |
| **Quick run command** | `pnpm --filter web supabase test db` |
| **Full suite command** | `pnpm --filter web supabase test db` |
| **Estimated runtime** | ~15 seconds |

---

## Sampling Rate

- **After every task commit:** Run `pnpm --filter web supabase test db`
- **After every plan wave:** Run `pnpm --filter web supabase test db`
- **Before `/gsd-verify-work`:** Full suite must be green
- **Max feedback latency:** 15 seconds

---

## Per-Task Verification Map

| Task ID | Plan | Wave | Requirement | Threat Ref | Secure Behavior | Test Type | Automated Command | File Exists | Status |
|---------|------|------|-------------|------------|-----------------|-----------|-------------------|-------------|--------|
| 30-01-01 | 01 | 1 | PERM-01 | T-30-01 | Owner-role user with settings.manage can UPDATE accounts | integration (pgTAP) | `pnpm --filter web supabase test db` | ✅ | ✅ green |
| 30-01-01 | 01 | 1 | PERM-02 | T-30-02 | Owner-role user with purchase_orders.manage can DELETE POs | integration (pgTAP) | `pnpm --filter web supabase test db` | ✅ | ✅ green |
| 30-02-01 | 02 | 2 | PERM-01 | T-30-01 | pgTAP assertion: owner UPDATE accounts succeeds | integration (pgTAP) | `pnpm --filter web supabase test db` | ✅ | ✅ green |
| 30-02-01 | 02 | 2 | PERM-02 | T-30-02 | pgTAP assertion: owner DELETE PO succeeds | integration (pgTAP) | `pnpm --filter web supabase test db` | ✅ | ✅ green |
| 30-02-01 | 02 | 2 | PERM-03 | — | pgTAP assertion: primary owner UPDATE + DELETE still works | integration (pgTAP) | `pnpm --filter web supabase test db` | ✅ | ✅ green |
| 30-02-01 | 02 | 2 | PERM-04 | — | pgTAP assertion: lsp_viewer blocked UPDATE, member blocked DELETE | integration (pgTAP) | `pnpm --filter web supabase test db` | ✅ | ✅ green |
| 30-02-01 | 02 | 2 | D-04 | T-30-03 | pgTAP assertion: protect trigger blocks 4 protected fields | integration (pgTAP) | `pnpm --filter web supabase test db` | ✅ | ✅ green |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

Existing infrastructure covers all phase requirements.

- pgTAP test runner pre-installed via Supabase CLI
- Test helpers available at `apps/web/supabase/tests/database/00000-makerkit-helpers.sql`
- Test file created: `apps/web/supabase/tests/database/owner-role-rls.test.sql` (10 assertions)

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| Owner-role user can update team name via `/home/[account]/settings` | PERM-01 | Browser form submission + page reload | Log in as owner-role user, change team name, verify save |
| Owner-role user can upload team logo | PERM-01 | Storage upload + image rendering | Log in as owner-role user, upload logo, verify avatar renders |
| Owner-role user can delete PO from detail page | PERM-02 | UI delete flow with confirmation dialog | Navigate to PO detail, delete, verify removal from list |
| Primary owner retains all above capabilities | PERM-03 | End-to-end regression check | Log in as primary owner, repeat above 3 tests |

*Note: Manual UAT was approved by user during Plan 02 execution (Task 3).*

---

## Validation Sign-Off

- [x] All tasks have `<automated>` verify or Wave 0 dependencies
- [x] Sampling continuity: no 3 consecutive tasks without automated verify
- [x] Wave 0 covers all MISSING references
- [x] No watch-mode flags
- [x] Feedback latency < 15s
- [x] `nyquist_compliant: true` set in frontmatter

**Approval:** approved 2026-04-12

---

## Validation Audit 2026-04-12

| Metric | Count |
|--------|-------|
| Requirements tracked | 5 (PERM-01, PERM-02, PERM-03, PERM-04, D-04) |
| Gaps found | 0 |
| Resolved | 0 |
| Escalated | 0 |
| pgTAP assertions | 10 |
| Manual-only items | 4 (all previously UAT-approved) |

---
*Phase: 030-owner-role-rls-alignment*
*Validated: 2026-04-12*
