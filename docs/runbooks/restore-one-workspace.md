# Restore one workspace

How to recover one workspace's data from a backup without touching the others, and the drill that proves it
(TRZ-325). Every workspace shares one project per environment, and a Supabase restore is project-wide, so a
workspace is **never** restored in place. The backup goes into a separate scratch project, the workspace is read out
of it, and anything copied back into the live project is copied row by row on Sai's decision.

**Last reviewed:** 2026-12-02 (TRZ-325 review of #794: a row reached through a shared row is shared, the script refuses without `-v scratch=yes` and lists the tables it cannot follow, and a point-in-time copy loses its webhooks and cron jobs first; before that the first version, rehearsed locally; the hosted drill is still owed, section 6)

Read with [environments.md](./environments.md): section 3.1 (taking and restoring a snapshot) and section 4 (which
backups each environment has). No connection string, password or key is written here; each comes from the Supabase
dashboard when it is needed and is never pasted into a document, chat or ticket.

---

## 1. Who does what

| Step | Who | Why |
|---|---|---|
| Decide a restore is needed, and which point in time | Sai | A restore copies tenant data out of the live project |
| Create the scratch project, restore into it | Sai | Sai owns the Supabase organisation and holds the connection strings (environments.md, section 2.1) |
| Extract the workspace, compare, prepare the copy-back statements | Sai, or an engineer Sai gives the scratch project's connection string to | Works only in the scratch project |
| Copy anything back into the live project | Sai, statement by statement | A write to the live project |
| Delete the scratch project and the files | Sai | |

## 2. Which backup

| Source | Environments | How it reaches a scratch project |
|---|---|---|
| The snapshot taken before a push (environments.md, section 3.1) | staging, production | `pg_restore` into the scratch project (section 3, step 3a) |
| Point-in-time recovery, 7 days | production only (`trizel-prod`) | The dashboard's restore **to a new project**, if the project offers it (step 3b). Never the in-place restore: it rolls back every workspace at once |

Dev has neither; Dev is rebuilt (environments.md, section 4).

**Stored files are not in a database backup.** A backup holds the `storage.objects` rows (which file is where), not
the files. A file deleted from a bucket is not recovered by any of this; what can be recovered is the record that it
existed. Whether the buckets need their own backup is TRZ-087.

## 3. The procedure

Record the start time of each step in the drill record (section 5).

1. **Decide and record.** Sai records on the task: the workspace (its account id and name), why, the backup used and
   its time, and who will do steps 4 and 5. Find the account id from the live project's admin pages, or
   `select id, name, slug from public.accounts where slug = '<slug>'`.

2. **Create the scratch project.** In the Svaan Supabase organisation, in the region of the source (`ap-south-1` for
   the Mumbai environments), named `trizel-restore-<yyyymmdd>`. Its ref is **not** added to the deploy guard, so no
   workflow can push to it, and nothing is pointed at it: no Vercel deployment, no webhooks, no cron.

3. **Restore into it.**

   a. *From a snapshot.* From a machine with the PostgreSQL 17 client, restore the `public` schema only:

   ```
   pg_restore --no-owner --no-acl --schema public \
     --dbname "<the scratch project's connection string>" "trizel-<environment>-....dump"
   ```

   Restore `public` only, not the whole dump. A new project already holds Supabase's managed schemas (`auth`,
   `storage`, `realtime` and the rest), owned by roles the restore cannot act as, so a whole-dump restore fails on
   hundreds of them (section 4) and restores nothing more of `public`. Expect errors from `pg_restore` even so, and
   check them against the expected list in section 4: errors outside that list are a stop.

   b. *From point-in-time recovery* (production only). In the dashboard of `trizel-prod`, Database, Backups, choose the
   restore to a new project and the time. The new project is the scratch project of step 2. If the dashboard offers
   only an in-place restore, stop: use the snapshot instead.

   A point-in-time copy is a copy of production, so it keeps production's database webhooks and any cron jobs made
   in the dashboard. Before anything else, in the scratch project, remove them so nothing in it can call the app:

   ```
   -- the triggers that call the app (database webhooks): list them, then drop each one
   select format('drop trigger %I on %s;', t.tgname, t.tgrelid::regclass)
     from pg_trigger t join pg_proc p on p.oid = t.tgfoid join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'supabase_functions' and p.proname = 'http_request' and not t.tgisinternal;
   -- the scheduled jobs, if pg_cron is there
   select cron.unschedule(jobid) from cron.job;
   ```

   Run each `drop trigger` statement the first query prints. A snapshot restored with `--schema public` (step 3a)
   brings neither, as section 4 records.

   Then check the restore is complete: the number of tables in `public` and their row counts against the backup's
   (for a snapshot, `pg_restore --list` lists every table's data; for point-in-time recovery, against the live
   project's counts of tables that do not change often).

4. **Extract the workspace.** In the scratch project only:

   ```
   psql "<the scratch project's connection string>" -v workspace=<account id> -v scratch=yes \
     -v ON_ERROR_STOP=1 -f docs/runbooks/restore-one-workspace.sql
   ```

   The script ([restore-one-workspace.sql](./restore-one-workspace.sql)) copies the workspace's rows into a schema
   `restore_extract`: its own `public.accounts` row, then every row in `public` that references an extracted row
   through a foreign key, repeated until nothing new turns up. It follows the schema's own foreign keys, so a table
   added later is covered without editing the script. It refuses to run without `-v scratch=yes`, which is the
   operator's statement that this is the scratch project, if the account is not a team account in this database, or
   if `restore_extract` already exists.

   It prints one line per table with two numbers. **Extracted rows** is what was found. **Shared rows** is how many of
   them belong to another workspace too: a row that names another account in a column that references
   `public.accounts` (a vendor relationship, a customer relationship, another company's invoice that names this
   workspace), and every row reached through such a row (the line items and audit rows under that invoice). A shared
   row is never copied back without Sai's decision for that row, because it changes another workspace too.

   What it does not take: other accounts (members' personal accounts, the other party of a relationship), reference
   data that nothing of the workspace points down to (locations, currencies, the charge code catalogue), `auth.*` (the
   users still exist in the live project) and stored files (section 2). Nor the rows of a table that has an
   `account_id` column but no foreign key to `accounts` (`locations_backup` and `service_types_backup`, made with
   `CREATE TABLE AS`): the walk cannot follow them, so the script lists each such table, with how many rows it holds
   for this workspace, as a notice at the end. Copy any that matter by hand.

5. **Save the extract.** Still against the scratch project:

   ```
   pg_dump --format=custom --no-owner --no-acl --schema restore_extract \
     --file "trizel-<environment>-workspace-<slug>-<yyyymmdd-hhmm>.dump" "<the scratch project's connection string>"
   ```

   The file is tenant data: it is kept only in Svaan-owned storage, never on a shared drive or in a chat, and Sai
   records its name and SHA-256 on the task.

6. **Compare and copy back** (only when rows are to be recovered, not in a drill). Sai decides what comes back. The
   comparison is by primary key: rows in the extract that are missing in the live project (deleted since), and rows
   that differ (changed since). Each copy-back is a statement Sai reviews and runs against the live project, inside a
   transaction, with the row counts it should touch written down before it runs. Rows the live project still has are
   never overwritten blindly: the workspace has been working since the backup.

7. **Clean up.** Sai deletes the scratch project, and the extract file once its purpose is served, and records both
   on the task.

## 4. The local rehearsal (2 Dec 2026)

The commands above were rehearsed on a developer machine, not against a hosted project. The source was a local
Supabase database (Postgres 17.6, 226 tables in `public`, 1,256 rows of seed data, 40 MB). The scratch project was a
fresh container of the same Supabase Postgres image, which, like a new hosted project, starts with the managed
schemas in place.

| Step | Result |
|---|---|
| Dump (`pg_dump --format=custom`) | 4 MB file, under a second. Warnings only, about circular foreign keys, which are normal |
| Whole-dump restore | 465 errors, all in the managed schemas: owned by other roles, or their tables missing. `public` came out with the same tables, policies and functions as with the `public`-only restore, and nothing more |
| `public`-only restore | 52 errors. All 226 tables restored, with every row count matching the source; 806 policies and 512 functions, as in the source |
| Extraction, two workspaces | An LSP: 26 tables, 75 rows, 3 shared. A shipper: 15 tables, 43 rows, 12 shared. Under a second each |
| Check of the extraction | Every row whose direct account column names the workspace (23 such columns with rows) is in the extract, none missing |
| Shared rows, after review | Another company's invoice naming the LSP, with two line items, added to the copy: the invoice and both line items count as shared (the first version counted the line items as 0) |
| Guards | Without `-v scratch=yes` the script refuses and creates nothing; `locations_backup` and `service_types_backup` are listed as not followed |
| Save the extract | `pg_dump --schema restore_extract` read back with all its tables |

The 52 errors of the `public`-only restore, which are expected (step 3a):

| Errors | Cause | Effect on the extract |
|---|---|---|
| 24 | foreign keys to `auth.users`, whose rows a `public` restore does not bring | None: the extraction starts from `public.accounts`, and the users still exist in the live project |
| 16 | functions in the `kit` schema | None: they are used by triggers, and no row is written in the scratch project except by the script |
| 10 | the database webhook triggers in `supabase_functions` | None. In the scratch project these must not exist anyway: they would call the app. A `public`-only restore leaves them out; a point-in-time copy keeps them, so step 3b removes them |
| 1 | the `pgsodium` decryption view | None |
| 1 | a view that depends on that one (`lsp_profiles_decrypted`) | None |

Timings at this size say nothing about production. The hosted drill records the real ones (section 5).

## 5. The drill

The drill is the procedure run once, end to end, on production's backup, with no copy-back (step 6 is skipped):
steps 1 to 5, then 7. It is what TRZ-325 is done by, and a go-live needs one passed within the last 30 days
(environments.md, section 4). The targets are recovery point 1 hour and recovery time 4 hours (1A-PLT-015).

Choose a workspace with real rows of every kind it uses (rate cards, invoices, shipments), and record:

| Item | Value |
|---|---|
| Date, and who ran each step | |
| Source (snapshot file and its SHA-256, or point-in-time and the time chosen) | |
| Workspace (account id) | |
| Step 2: scratch project created (start, end) | |
| Step 3: restore (start, end), the `pg_restore` errors, and any not in section 4's list | |
| Step 3: tables and row counts checked against the source | |
| Step 4: extraction (start, end), tables, rows, shared rows | |
| Step 5: extract file name and SHA-256, where it is kept | |
| Step 7: scratch project deleted (when) | |
| Total time, against the 4-hour target | |
| What in this runbook was wrong or missing | |

Correct this runbook from what the drill finds, in the same pull request that records the result.

## 6. Open

- **The hosted drill** (section 5). Sai runs it, since it needs the organisation and production's backup.
- **Point-in-time recovery to a new project**: whether `trizel-prod`'s dashboard offers it is unconfirmed. Until
  it is, the snapshot is the source.
- **The buckets**: stored files are not recovered by a database backup (section 2); TRZ-087.
- **Where the extract file is kept**: the same open question as the snapshots (TRZ-087, TRZ-323).
