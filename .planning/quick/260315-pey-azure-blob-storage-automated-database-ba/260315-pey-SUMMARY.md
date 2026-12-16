---
phase: quick
plan: 260315-pey
subsystem: infrastructure / ci-cd
tags: [github-actions, azure, database-backup, postgresql, supabase]
dependency_graph:
  requires: []
  provides: [automated-dev-db-backup]
  affects: [data-recovery, dev-environment]
tech_stack:
  added: [azure/cli@v2, actions/github-script@v7]
  patterns: [pg_dump-gzip-pipeline, azure-blob-lifecycle, failure-issue-notification]
key_files:
  created:
    - .github/workflows/db-backup-dev.yml
  modified: []
decisions:
  - Used azure/cli@v2 action for both upload and cleanup steps to avoid managing CLI installation separately
  - Relied on GitHub built-in failure emails plus explicit issue creation for belt-and-suspenders failure notification
  - Set cancel-in-progress false on concurrency group to protect in-flight backups from being killed
  - Used pg_dump flags --no-owner --no-acl --clean --if-exists for clean restore compatibility
metrics:
  duration_minutes: 5
  completed_date: "2026-03-15"
  tasks_completed: 1
  tasks_total: 1
  files_created: 1
  files_modified: 0
---

# Quick Task 260315-pey: Azure Blob Storage Automated Database Backup — Summary

**One-liner:** GitHub Actions workflow that backs up Dev Supabase via pg_dump to Azure Blob Storage twice daily (6am/6pm AEST) with gzip compression, 30-day retention, and GitHub issue failure alerts.

## What Was Built

`.github/workflows/db-backup-dev.yml` — A fully functional CI workflow that:

- Triggers on two cron schedules (`0 20 * * *` and `0 8 * * *` UTC = 6am/6pm AEST) plus `workflow_dispatch` for manual runs
- Installs `postgresql-client`, runs `pg_dump` with clean/safe flags, pipes output through `gzip`
- Names backup files `trizel-dev-YYYY-MM-DD-HH.dump.gz` for easy identification
- Verifies the backup file is non-empty before uploading (fails fast if pg_dump produced nothing)
- Uploads to Azure Blob container `trizel-dev-backups` using `azure/cli@v2`
- Purges blobs older than 30 days using Azure CLI query + bash loop
- Cleans up `/tmp` files in an `always()` step
- Creates a GitHub issue on failure via `actions/github-script@v7` with a direct link to the failing run
- Uses `concurrency: cancel-in-progress: false` so a running backup is never killed by a new trigger

## Required GitHub Secrets

Before the workflow can succeed, the following must be set at repo level:

| Secret | Value |
|--------|-------|
| `SUPABASE_DB_URL_DEV` | Dev Supabase direct DB URL (`postgresql://postgres.[ref]:[password]@[host]:5432/postgres`) |
| `AZURE_STORAGE_CONNECTION_STRING_DEV` | Azure Storage Account connection string with write + delete permissions on container `trizel-dev-backups` |

## Decisions Made

1. **azure/cli@v2 for both upload and cleanup** — avoids manual CLI setup; the official action handles auth context cleanly.
2. **Belt-and-suspenders failure notification** — GitHub's built-in failure emails plus an explicit issue creation step ensures visibility regardless of notification settings.
3. **`cancel-in-progress: false`** — a backup mid-flight must never be cancelled; a stale backup is worse than a delayed one.
4. **pg_dump flags** — `--no-owner --no-acl --clean --if-exists` ensures the dump can be restored to a fresh database without role dependency errors.

## Verification Status

Task 1 (workflow creation): COMPLETE — commit `950860cd`

Awaiting human verification: user must trigger a manual `workflow_dispatch` run and confirm the backup file appears in Azure container `trizel-dev-backups`.

## Deviations from Plan

None — plan executed exactly as written.

## Self-Check: PASSED

- `.github/workflows/db-backup-dev.yml` exists at the correct path
- Commit `950860cd` verified in git log
- All 11 plan checks passed (cron, pg_dump, container, secrets, workflow_dispatch, 30-day retention, failure step)
