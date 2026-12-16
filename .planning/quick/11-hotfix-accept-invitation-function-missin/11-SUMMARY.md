---
phase: 11-hotfix-accept-invitation-function-missin
plan: "01"
subsystem: database
tags: [hotfix, security-definer, invitations, memberships]
dependency_graph:
  requires: []
  provides: [accept_invitation function with SECURITY DEFINER]
  affects: [accounts_memberships, invitations]
tech_stack:
  added: []
  patterns: [SECURITY DEFINER for privilege-elevated database functions]
key_files:
  created:
    - apps/web/supabase/migrations/20260314165500_fix_accept_invitation_security_definer.sql
  modified:
    - apps/web/supabase/schemas/07-invitations.sql
    - apps/web/supabase/migrations/20221215192558_schema.sql
decisions:
  - "Added SECURITY DEFINER to accept_invitation so membership INSERT bypasses RLS restrictions on accounts_memberships"
metrics:
  duration: "~5 minutes"
  completed: "2026-03-14"
  tasks_completed: 2
  files_changed: 3
---

# Phase 11 Plan 01: Fix accept_invitation SECURITY DEFINER Summary

**One-liner:** Added SECURITY DEFINER to accept_invitation Postgres function so invitation acceptance correctly inserts a membership row instead of silently consuming the invite token with no access granted.

## What Was Done

The `accept_invitation` function was missing `SECURITY DEFINER`, causing it to run as the calling user (SECURITY INVOKER). RLS policies on `accounts_memberships` block authenticated users from inserting their own memberships directly, so the INSERT failed silently — the invitation token was deleted but no membership row was created, leaving invited users unable to access the team account.

## Tasks Completed

| Task | Name | Commit | Files |
|------|------|--------|-------|
| 1 | Add SECURITY DEFINER to schema and initial migration | 20954e15 | 07-invitations.sql, 20221215192558_schema.sql |
| 2 | Create new migration file with fixed function | 6355ebf6 | 20260314165500_fix_accept_invitation_security_definer.sql |

## Deviations from Plan

None - plan executed exactly as written.

## Self-Check: PASSED

- `/Users/vjvihsy/claude-projects/trizel-ai/apps/web/supabase/schemas/07-invitations.sql` - FOUND, contains `security definer`
- `/Users/vjvihsy/claude-projects/trizel-ai/apps/web/supabase/migrations/20221215192558_schema.sql` - FOUND, contains `security definer`
- `/Users/vjvihsy/claude-projects/trizel-ai/apps/web/supabase/migrations/20260314165500_fix_accept_invitation_security_definer.sql` - FOUND, contains `security definer`
- Commit 20954e15 - FOUND
- Commit 6355ebf6 - FOUND
