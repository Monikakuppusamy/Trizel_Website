---
phase: quick-14
plan: 01
subsystem: security
tags: [security, audit, npm-audit, rls, console-log, vendor-permissions]
key-files:
  created:
    - .planning/quick/14-security-scan-npm-audit-grep-patterns-fo/security-scan-report.md
  modified: []
decisions:
  - "No code changes made — report-only task as specified"
  - "vendor role having settings.manage identified as FAIL requiring a follow-up migration"
  - "Magic token logging in approval-actions.ts flagged as high-priority remediation"
metrics:
  duration: ~15 minutes
  completed: "2026-03-15"
  tasks: 1
  files: 1
---

# Quick Task 14: Security Scan — npm Audit + Grep Patterns Summary

**One-liner:** Security scan revealing 1 CRITICAL jspdf LFI, vendor role overpermissioned with `settings.manage`, 13 routes missing Zod validation, magic tokens logged to console, and 212 production console.log calls.

## What Was Done

Executed a comprehensive security scan across the codebase without making any code changes. Produced a detailed report covering 7 security dimensions:

1. **npm audit** — Identified 1 CRITICAL (jspdf LFI path traversal) and 9+ HIGH vulnerabilities including xlsx prototype pollution (no upstream fix), jspdf PDF injection, rollup file traversal, and minimatch ReDoS.

2. **Hardcoded secrets** — Found local Supabase development credentials committed in `.env.development`. No production secrets or hardcoded API keys found in TypeScript/JS source files. All API key references use `process.env`.

3. **Unauthenticated routes** — Identified 4 routes: `health` and `version` are intentionally public; `test-usage-limits` has no auth at all (returns real account data via RLS passthrough); `debug-rate-comparison` fetches user but does not reject unauthenticated callers.

4. **SEC-004 vendor permissions** — FAIL: Migration `20250108150000_add_vendor_role.sql` grants `settings.manage` to the vendor role. The later migration (`20250708`) notes "No specific permissions for vendor role" but never revokes the original grant. Vendors can potentially invoke settings-gated RLS policies.

5. **SEC-009 input validation** — 13 route handlers call `request.json()` without Zod schema validation. Priority fixes: `auth/partner-invitations/accept` and `auth/partner-invitations/decline` (user-accessible). All 11 admin routes also lack validation but have admin guards.

6. **SEC-011 auth bypass TODOs** — PASS. No TODO/FIXME/HACK comments mentioning auth, role, permission, bypass, skip, or disable in `app/home/`.

7. **SEC-010 console.log** — 212 occurrences in 49 files. Critical: `approval-actions.ts` logs `approver.magic_token` (the token that grants invoice approval without authentication). This is high-severity.

## Deviations from Plan

None - plan executed exactly as written.

## Self-Check

- security-scan-report.md: FOUND at `.planning/quick/14-security-scan-npm-audit-grep-patterns-fo/security-scan-report.md`
- 7 Status sections: CONFIRMED (grep -c "Status:" returns 7)
- No code changes: CONFIRMED (only new file added, git diff shows zero code modifications)
- Committed: 834af558

## Self-Check: PASSED
