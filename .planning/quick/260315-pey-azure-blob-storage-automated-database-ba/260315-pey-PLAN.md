---
phase: quick
plan: 260315-pey
type: execute
wave: 1
depends_on: []
files_modified:
  - .github/workflows/db-backup-dev.yml
autonomous: true
requirements: [AZURE-BACKUP-DEV]

must_haves:
  truths:
    - "Dev database is backed up to Azure Blob Storage twice daily (6am/6pm AEST)"
    - "Backups older than 30 days are automatically purged"
    - "Backup can be triggered manually via workflow_dispatch"
    - "Failures send email notification via GitHub Actions"
  artifacts:
    - path: ".github/workflows/db-backup-dev.yml"
      provides: "Automated database backup workflow for Dev environment"
      contains: "cron"
  key_links:
    - from: ".github/workflows/db-backup-dev.yml"
      to: "GitHub Secrets"
      via: "secrets.SUPABASE_DB_URL_DEV, secrets.AZURE_STORAGE_CONNECTION_STRING_DEV"
      pattern: "secrets\\."
---

<objective>
Create a GitHub Actions workflow that automatically backs up the Dev Supabase database to Azure Blob Storage twice daily, with 30-day retention and failure notifications.

Purpose: Protect Dev environment data with automated, compressed backups stored in Azure.
Output: `.github/workflows/db-backup-dev.yml` — a fully functional CI workflow.
</objective>

<execution_context>
@/Users/vjvihsy/.claude/get-shit-done/workflows/execute-plan.md
@/Users/vjvihsy/.claude/get-shit-done/templates/summary.md
</execution_context>

<context>
@.github/workflows/deploy.yml (reference for existing workflow patterns)

<prerequisites>
## User Must Complete Before Execution

### Azure Setup (Step 1 — manual)
1. Create or reuse Azure Storage Account `trizelbackups` in Malvin SCM Pty Ltd directory
2. Create Blob container named `trizel-dev-backups`
3. Generate a connection string or SAS token with write + delete permissions

### GitHub Secrets (Step 3 — manual)
Add these to repo secrets at https://github.com/Malvin-SCM/trizel-ai/settings/secrets/actions:
- `AZURE_STORAGE_CONNECTION_STRING_DEV` — Azure Storage connection string from Step 1
- `SUPABASE_DB_URL_DEV` — Dev Supabase direct database URL (format: `postgresql://postgres.[ref]:[password]@[host]:5432/postgres`)
</prerequisites>
</context>

<tasks>

<task type="auto">
  <name>Task 1: Create Dev database backup GitHub Actions workflow</name>
  <files>.github/workflows/db-backup-dev.yml</files>
  <action>
Create `.github/workflows/db-backup-dev.yml` with the following specification:

**Triggers:**
- `schedule`: two cron entries — `0 20 * * *` and `0 8 * * *` (UTC, which equals 6am/6pm AEST)
- `workflow_dispatch`: for manual testing (no inputs needed)

**Job: `backup`**
- `runs-on: ubuntu-latest`
- `timeout-minutes: 30`

**Steps:**
1. **Install PostgreSQL client** — `sudo apt-get update && sudo apt-get install -y postgresql-client`
2. **Generate filename** — set output variable with format `trizel-dev-$(date -u +%Y-%m-%d-%H).dump.gz`
3. **Run pg_dump** — use `pg_dump` with `${{ secrets.SUPABASE_DB_URL_DEV }}` piped to `gzip > /tmp/$FILENAME`. Use `--no-owner --no-acl --clean --if-exists` flags for clean restorability. Set `PGCONNECT_TIMEOUT=30`.
4. **Verify backup file** — check file exists and is non-zero size, fail if empty
5. **Upload to Azure Blob Storage** — use `azure/cli@v2` action with inline script: `az storage blob upload --connection-string "${{ secrets.AZURE_STORAGE_CONNECTION_STRING_DEV }}" --container-name trizel-dev-backups --name $FILENAME --file /tmp/$FILENAME --overwrite`
6. **Cleanup old backups** — use `azure/cli@v2` action with inline script that lists blobs, filters those older than 30 days using `--num-results 1000`, and deletes them with `az storage blob delete`. Use a bash loop comparing blob dates with `date -d "30 days ago"`.
7. **Cleanup temp files** — `rm -f /tmp/trizel-dev-*.dump.gz`

**Failure notification:**
- Add a final step that runs `if: failure()` and uses `actions/github-script@v7` to create an issue comment or use the built-in GitHub Actions notification. Actually, simplest approach: just rely on GitHub's built-in email notifications for failed workflow runs — no custom notification step needed. GitHub sends failure emails to repo watchers by default.

- BUT also add a dedicated failure notification step using `if: failure()` that posts to the repo's issues as a fallback:
  ```
  - name: Notify on failure
    if: failure()
    uses: actions/github-script@v7
    with:
      script: |
        github.rest.issues.create({
          owner: context.repo.owner,
          repo: context.repo.repo,
          title: `DB Backup Failed: Dev (${new Date().toISOString().split('T')[0]})`,
          body: `Automated database backup for Dev environment failed.\n\nWorkflow run: ${context.serverUrl}/${context.repo.owner}/${context.repo.repo}/actions/runs/${context.runId}`,
          labels: ['bug', 'infrastructure']
        })
  ```

**Important:**
- Do NOT hardcode any secrets or connection strings
- Use `env` block to avoid secrets appearing in logs where possible
- Add comments explaining the AEST timezone conversion
- Add concurrency group `db-backup-dev` with `cancel-in-progress: false` (don't cancel running backups)
  </action>
  <verify>
    <automated>cat .github/workflows/db-backup-dev.yml && python3 -c "import yaml; yaml.safe_load(open('.github/workflows/db-backup-dev.yml'))" 2>/dev/null || python3 -c "import json; print('YAML validation requires pyyaml - checking syntax manually')" && grep -q 'cron' .github/workflows/db-backup-dev.yml && grep -q 'pg_dump' .github/workflows/db-backup-dev.yml && grep -q 'trizel-dev-backups' .github/workflows/db-backup-dev.yml && grep -q 'SUPABASE_DB_URL_DEV' .github/workflows/db-backup-dev.yml && grep -q 'AZURE_STORAGE_CONNECTION_STRING_DEV' .github/workflows/db-backup-dev.yml && grep -q 'workflow_dispatch' .github/workflows/db-backup-dev.yml && echo "All checks passed"</automated>
  </verify>
  <done>
    - Workflow file exists at `.github/workflows/db-backup-dev.yml`
    - Has two cron schedules (0 20 * * * and 0 8 * * *)
    - Has workflow_dispatch trigger
    - Uses pg_dump with secrets.SUPABASE_DB_URL_DEV
    - Uploads to Azure Blob container `trizel-dev-backups` using secrets.AZURE_STORAGE_CONNECTION_STRING_DEV
    - Deletes blobs older than 30 days
    - Has failure notification step
    - No hardcoded secrets
    - Filename format: trizel-dev-{YYYY-MM-DD-HH}.dump.gz
  </done>
</task>

<task type="checkpoint:human-verify" gate="blocking">
  <what-built>GitHub Actions workflow for automated Dev database backup to Azure Blob Storage</what-built>
  <how-to-verify>
    1. Confirm Azure setup is complete (Storage Account + container `trizel-dev-backups`)
    2. Confirm GitHub Secrets are set: `AZURE_STORAGE_CONNECTION_STRING_DEV` and `SUPABASE_DB_URL_DEV`
    3. Push the branch and merge to trigger availability
    4. Go to https://github.com/Malvin-SCM/trizel-ai/actions and find the "Dev Database Backup" workflow
    5. Click "Run workflow" to trigger a manual run
    6. Verify the run completes successfully (green check)
    7. Check Azure portal: Storage Account > trizel-dev-backups container > confirm backup file exists with correct name format and non-zero size
  </how-to-verify>
  <resume-signal>Type "approved" after confirming backup file appears in Azure, or describe any issues</resume-signal>
</task>

</tasks>

<verification>
- Workflow YAML is valid syntax
- All required triggers present (cron x2, workflow_dispatch)
- Secrets referenced correctly (never hardcoded)
- Backup filename follows format: `trizel-dev-{YYYY-MM-DD-HH}.dump.gz`
- 30-day retention cleanup is implemented
- Failure notification is configured
</verification>

<success_criteria>
- `.github/workflows/db-backup-dev.yml` exists and is valid YAML
- Manual workflow_dispatch run succeeds (verified by user)
- Backup file appears in Azure Blob container with correct naming
</success_criteria>

<output>
After completion, create `.planning/quick/260315-pey-azure-blob-storage-automated-database-ba/260315-pey-SUMMARY.md`
</output>
