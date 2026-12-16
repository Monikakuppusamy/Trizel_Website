# Platform finding · the clean room cannot verify any security statement that sits after a missing extension

**9 Oct 2026 · opened by the question "is RLS off on the two AI token tables?" · the question is still open on production, the gate defect behind it is closed**

## The short version

`domestic/scripts/cleanroom-verify.sh` tolerates platform migrations that fail on
`/pg_cron|pgsodium|revoke_nonce|public.nonces/`, counts them as `env-only-fail` and prints PASS.
A tolerated failure is not a harmless one. The file stops at its first unavailable extension and
**everything after that point never runs**, including `ENABLE ROW LEVEL SECURITY`, `CREATE POLICY`,
`GRANT` and `REVOKE`.

So the gate was green while two tables sat in every clean room with RLS off and no policies,
although their own migration enables RLS and writes four policies. It did not lie; it was never
asked. The count was printed, the names were not, and nothing asserted either.

## What was measured, and on which database

On a clean-room database, 9 Oct 2026:

```
select c.relname, c.relrowsecurity, (select count(*) from pg_policies p where p.tablename=c.relname)
-> ai_provider_api_keys | f | 0
-> ai_token_usage       | f | 0
```

with zero privileges to `authenticated` on either. Their owning migration
`20251124204140_create_ai_token_tracking.sql` creates them at lines 48 and 79, reaches
`create extension if not exists pgsodium` at line 107 and aborts there under `ON_ERROR_STOP`. Its
`ENABLE ROW LEVEL SECURITY` is at lines 189 and 190, its four policies after that. The tables are
bare because the migration died, **not** because anything disabled them: every
`DISABLE ROW LEVEL SECURITY` in the migration set was read, and the three that exist name
`service_types`, `charge_codes` and `locations`.

## The five tolerated files, and what each one did not reach

Measured by applying all 568 migrations in the gate's own order and recording the stop point.
Three are a genuinely absent extension. **Two are cascades of the first**, tolerated only because
the object they cannot find is named in the same regex, which is worth knowing before anyone reads
"5 env-only fails" as "5 environment limitations".

| # | File | Stops at | Why | Security statements never reached |
|---|---|---|---|---|
| 1 | `20250301095452_one-time-tokens.sql` | line 1 of 346 | `extension "pg_cron" is not available` | `public.nonces` is never created at all, so its `ENABLE ROW LEVEL SECURITY` (L34) and its one policy (L38) never run |
| 2 | `20250304104340_set-otp-search-path.sql` | line 195 of 202 | `could not find a function named "public.revoke_nonce"` · **cascade of 1** | none |
| 3 | `20250712001000_add_lsp_profile_encryption.sql` | line 7 of 108 | `extension "pgsodium" is not available` | `lsp_profiles_decrypted_select` policy (L97) and two `GRANT EXECUTE` (L92, L93). `lsp_profiles` itself has RLS on and 4 policies from an earlier file, so the clean room is MORE restrictive here than production, not less |
| 4 | `20251024141215_optimize-verify-nonce-performance.sql` | line 4 of 124 | `relation "public.nonces" does not exist` · **cascade of 1** | none |
| 5 | `20251124204140_create_ai_token_tracking.sql` | line 107 of 392 | `extension "pgsodium" is not available` | `ENABLE ROW LEVEL SECURITY` on both AI tables (L189, L190), all four policies (L195-L228), four `GRANT EXECUTE` (L181, L182, L349, L391) |

Only #1, #3 and #5 lose anything. #5 is the one that mattered.

## The second half of the defect: the detector existed and ran nowhere

`domestic/scripts/rls-coverage-audit.sql` has been in this repository since 22 Aug. Run against the
clean room it reports, exactly:

```
RLS_DISABLED | ai_provider_api_keys | RLS is not enabled on public.ai_provider_api_keys though it carries account_id
RLS_DISABLED | ai_token_usage       | RLS is not enabled on public.ai_token_usage though it carries account_id
```

Two findings, both of them this gap, available since the day the file was written. It was referenced
by two prose documents and executed by **nothing**: not the clean room's twenty-odd steps, not CI.
A detector nobody runs is not a control.

## What production actually is: still unknown, and why

The hosted project is `fdzlhlgcytfcmgyelgme.supabase.co` (named in `apps/web/.env.production`). It
is alive: an unauthenticated `GET /rest/v1/` returns 401, so the project exists and is reachable.
Its catalogue was **not** read, because nothing in reach can read it:

- no `SUPABASE_DB_PASSWORD`, `SUPABASE_ACCESS_TOKEN`, service-role key or secret key is present in
  the environment, in any `.env*` file in the repository, or in any gitignored local env file
  (`apps/web/.env.local`, `apps/web/supabase/.env`, `apps/web/supabase/.env.local` are all absent);
- the Supabase CLI is not installed and no project is linked (no `supabase/.temp`);
- there is no `.vercel` link to pull production env from.

And this repository has **never deployed to a hosted project at all**.
`.github/workflows/supabase-deploy.yml` runs `supabase db push` on pushes to `main`, `qa` or
`develop`. `svaanglobaltech/trizel-ai` was created 2026-08-23, is not a fork, and has **none of
those branches**; its default branch is `domestic/phase-1a`. GitHub reports the workflow as "not
found on the default branch", it has never run, and the repository has no configured environments,
so it holds none of the three secrets that workflow reads. Whatever is in that Supabase project was
put there from Malvin's upstream repository, which SVaaN does not have.

**So the production state of these two tables is not knowable from here.** It is also not knowable
from a clean room, which is the whole point of this finding.

### The check the founder owes, in full

`domestic/scripts/rls-coverage-audit.sql` is read-only by construction (`pg_catalog` and
`information_schema` only, no DDL, no writes) and is the right instrument. With the production
connection string in hand:

```bash
psql "$PROD_DATABASE_URL" -f domestic/scripts/rls-coverage-audit.sql
```

Three outcomes:

1. **No `RLS_DISABLED` row for either table** · production ran the migration to completion, RLS and
   the platform's four policies are in place, and migration `dom106` is a no-op there (it is written
   to be: its `enable row level security` is idempotent and its two policy names do not collide
   with the platform's four). That holds for its RLS and policy statements; it says nothing about
   the SELECT grant, which is the second question below.
2. **`RLS_DISABLED` for either table** · the gap is real in production too, and `dom106` is the fix.
   Check the grants in the same breath: with RLS off, a table-level `SELECT` to `authenticated`
   would mean a live cross-tenant read, which is a different and much worse finding than the one
   written up here.
3. **The tables do not exist** · the migration never reached production either, and nothing is
   owed until it does.

**The second question, same connection (TRZ-199, `dom128`).** `dom106` grants `authenticated` SELECT
on seven named columns of `ai_provider_api_keys` so that `encrypted_api_key` stays unreadable, and a
column grant cannot narrow a table-level one. Where the platform migration ran to completion and
`authenticated` holds table-level SELECT, a signed-in session that passes the row policy can read
the ciphertext. On a host where the platform migration completes (it needs pgsodium, as on the
Engine) the rehearsal baseline has that grant, because `GRANT-BRIDGE.sql` gives it; a host without
pgsodium does not. A stock hosted project probably has it through default privileges, which is an
inference and not a reading. `dom128` removes the table-level SELECT and grants the seven columns
again.

The audit above cannot tell which case production is in: check e (`MISSING_GRANT`) counts a
column-level SELECT as a grant and reports only a table with neither, so an excess table-level grant
is invisible to it. Ask the catalogue directly. Both statements are read-only; run them before and
after `dom128` is pushed:

```sql
select has_column_privilege('authenticated', 'public.ai_provider_api_keys', 'encrypted_api_key', 'SELECT');
select has_table_privilege('authenticated', 'public.ai_provider_api_keys', 'SELECT');
```

`true` on the first is the exposure and `true` on the second is the table-level grant behind it.
After `dom128` both should be `false`, and the migration stops with `42501` if the second is still
`true`. If the tables do not exist (outcome 3) there is nothing to ask.

Either way, record the answer against this file.

## Decision: report and pin now, do not stub pgsodium

The gate now names the tolerated files, prints what each one did not reach, asserts the set has not
changed, and runs the RLS audit with `RLS_DISABLED` asserted at zero. It does **not** stub the
missing extensions. Reasons, in order of weight:

1. **pgsodium cannot be faked in place.** `create extension if not exists pgsodium` only
   short-circuits when the extension is already in `pg_extension`. Creating a `pgsodium` schema full
   of stub functions does not satisfy that statement, and there is no homebrew formula for pgsodium
   (`brew search pgsodium` returns nothing, checked 9 Oct 2026). The only routes are a real pgsodium
   build, a control file written into the Postgres installation directory, or rewriting the
   migration text before applying it.
2. **Rewriting the text would cost the gate its claim.** Its whole purpose is that a fresh clone
   reproduces green from the files as they are. A gate that edits 3 of 573 files to make them pass
   is a weaker instrument than one that applies all 573 verbatim and states precisely which
   statements it could not reach. The report is the honest version of the same information.
3. **The cheap fix was never the stub.** The detector already existed. Wiring it in costs nothing
   and catches the class of defect, not just this instance.

### The follow-up that is worth doing, measured separately

`pg_cron` **is** installable (`brew search pg_cron` finds it). Installing it on the gate host should
take the tolerated set from five files to the two pgsodium ones, because files #2 and #4 above fail
only as cascades of #1, and it would bring `public.nonces` and its RLS under verification for the
first time. That is a host provisioning change rather than a repository change, it alters three of
the five outcomes at once, and it must be **measured rather than assumed**: pin the set first, make
one change, re-run, re-pin. The pinned list in the script is what makes that safe to attempt.

## Closed by this change

- `apps/web/supabase/migrations/20260823194001_dom106_ai_token_tables_rls.sql` · RLS on both
  tables, the canonical account-scoped read policy on each, explicit grants. Nothing registered in
  `trz_write_paths`: no HTTP route reaches either table, and the writer is an Edge Function on the
  service-role client, which carries `bypassrls`.
- `domestic/migrations/grants/GRANT-BRIDGE.sql` · stops widening a deliberately narrowed grant.
  This was load-bearing, not hygiene: the bridge grants CRUD to `authenticated` on every
  RLS-enabled table lacking a table-level `authenticated` SELECT, and column-level grants do not
  appear in `role_table_grants`. Verified on the clean room 9 Oct 2026 that the old condition
  selects `ai_provider_api_keys` and the new one does not. Without the patch, enabling RLS would
  itself have handed `authenticated` full CRUD including `encrypted_api_key`, so the fix for the
  finding would have opened a worse hole than the finding.
- `domestic/scripts/cleanroom-verify.sh` · step 2b and step 4b.

Measured after the change, on a fresh clean-room database: `RLS_DISABLED` 2 to **0**;
`MISSING_POLICY` 85 to 83; `POLICY_PATTERN_MISMATCH` 249 unchanged; `MISSING_ACCOUNT_ID_INDEX` 12
unchanged; both tables `relrowsecurity = t` with one policy each; `encrypted_api_key` confirmed
withheld from `authenticated` while the other seven columns are readable; 76 of 76 domestic
migrations applied, zero unexpected failures, the tolerated set still exactly the five pinned files.

## Standing rule this produces

**Never read a security property off a clean-room database without checking whether the migration
that sets it ran to completion.** The measurement can be real and the database still be the wrong
one. The gate now says which properties it could not reach, so the question is answerable from its
output rather than from a re-reading of 573 files.

## Side effect worth knowing: what `schema-conditions` is red for now

`apps/web/supabase/tests/database/schema-conditions.test.sql` asserts that **every** table in
`public` has RLS enabled. It is in the gate's `PLAT_KNOWN_RED` register and was red for three
tables. After `dom106` exactly one remains:

```
tablename             | rls_enabled
trz_mawb_write_ticket | f
```

That one is **correct and deliberate**. `dom089` creates it as a one-transaction permit to write
`master_shipments.mawb_number`, carries `revoke all ... from public`, grants nothing to
`authenticated`, `anon` or `service_role`, and says so in a table comment: it is readable only from
inside the `SECURITY DEFINER` functions that open and close it, which is what makes migration
`090`'s trigger unforgeable from a session.

**Do not make `schema-conditions` green by enabling RLS on it.** The grant bridge grants CRUD to
`authenticated` on every RLS-enabled public table that does not already let `authenticated` read
something, so enabling RLS there would hand every signed-in user insert and update on the permit
table and the MAWB write gate would stop being a gate. If that suite is ever to go green, the
premise needs an explicit exemption for a table that deliberately withholds every grant, not an
`ALTER TABLE`.

### Decided 9 Oct 2026: it stays quarantined, and the exemption is asserted on our side

The choice was between putting the exemption in the platform suite's own premise and leaving the
suite red. It stays red, for three reasons:

1. **The exemption would be an assertion inside Malvin's file.** Step 6b rewrites each platform
   suite before running it, and the rule in `CLEANROOM.md` is that both rewrites are fixture
   plumbing, *neither an assertion*. Teaching `check_schema_conditions()` to skip a table changes
   what the suite claims, which is the one thing that convention excludes.
2. **It would not survive.** `apps/web/supabase/tests/database/` is re-exported from upstream. An
   edit there is dropped on the next export, silently, taking the exemption with it and leaving the
   trap unguarded at exactly the moment nobody is looking at it.
3. **There is already a precedent for this shape.** `super-admin-delete-user-fk` is a platform
   suite whose assertion this project disagrees with on a decision it does not own, and it "stays
   visibly red until that decision lands" with the reason in the register. Same treatment here.

What changed instead:

- **The register entry now states the real reason.** It blamed `ai_token_usage`, which `dom106`
  fixed, and called the cause "not ours", which the remaining table is not. The register's
  self-check only fires when a quarantined suite *passes*, so a stale reason is invisible to it;
  this one had already rotted.
- **The exemption is asserted in the suite that owns the table.** `MOD-13` in
  `domestic/migrations/tests/mas_master_shipments.test.sql` pins the RLS-off set in `public` to
  *exactly* `{trz_mawb_write_ticket}`, read the same way `schema-conditions` reads it. It fails if a
  second table loses RLS, and it fails if anyone enables RLS on this one.

That last point is the part worth keeping even if the platform suite is someday fixed upstream,
because **the quarantine was a blind spot and not merely a red line.** Two checks cover RLS and this
table falls between them: step 4b asserts `RLS_DISABLED` at zero but only over tables *carrying*
`account_id`, and this table carries none; `schema-conditions` covers every public table but is
quarantined wholesale, so its red is expected and unread. A new public table with no `account_id`
and no RLS was caught by nothing at all. `MOD-13` closes that, and turns the prose warning above
into a tripwire.

One detail for whoever revisits the bridge: the column-level-grant clause `GRANT-BRIDGE.sql` gained
in PR 40 does **not** protect this table. That clause spares a table whose `authenticated` SELECT
was deliberately narrowed column by column, as `ai_provider_api_keys` is. The permit table holds no
grant of any kind, at table or column level, so both `not exists` clauses are satisfied and the
bridge would widen it to full CRUD the moment `relrowsecurity` flipped to true. Verified against the
bridge's current condition on this branch.

## What the verification run did and did not cover

The modified gate was run end to end on this host. Steps 1 through 6b executed: 569 of 574
migrations applied (493 platform, 76 of 76 domestic), zero unexpected failures, the apply-order
assertion green, the grant bridge granting CRUD on 69 tables, step 2b printing the five tolerated
files with their stop points, step 4b asserting `RLS_DISABLED` at zero, and pgTAP at 47 of 58 suites
green with 1474 assertions and 11 known red. No suite changed red-to-green or green-to-red, which
the gate checks itself: `PLAT_KNOWN_RED` fails the run if a quarantined suite starts passing, and it
did not fire.

Steps 7 through 8o are vitest and the demo API. They **did not run**: the verification worktree has
no `node_modules`, so each printed its header and produced nothing. That is a pre-existing property
of the script worth separate attention, because a run where a third of the steps silently did
nothing is the same shape of defect as this finding. Those steps exercise routes and services;
`dom106` adds no route and no service, so nothing in them is expected to move, but that is reasoning
rather than measurement and is recorded as such.

**Taken up and closed, 9 Oct 2026: [GATE-finding-silently-skipped-steps.md](GATE-finding-silently-skipped-steps.md).**
One correction to the paragraph above, measured while closing it: the script exited **1**, not 0.
It did so by accident rather than by decision - no step checked its preconditions, and the run
reached FAIL only because `npx vitest` happened to exit non-zero from a cache outside the tree - and
step 4, the grant bridge, was a step that structurally could not fail at all. The gate now refuses
up front, or runs in a labelled degraded mode that cannot reach PASS.
