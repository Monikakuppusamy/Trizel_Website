# D-GIT Day 1 · from "access granted" to first reviewed PR in one working day

**Trigger:** Nagi grants collaborator access (or a fork path) to `trizel-ai`.
**Goal by end of day:** real clone proven green, drift since the export measured, first PR open, parallel sessions running on distinct file sets.
**Rule throughout:** PRs only, off `develop`, under their `branch-guard`. Never a direct push. Malvin merges.

## Hour 0–1 · clone and prove

```bash
git clone git@github.com:<org>/trizel-ai.git ~/projects/trizel-ai   # LOCAL disk, never iCloud
cd ~/projects/trizel-ai && git checkout develop
cd domestic && npm ci && bash scripts/cleanroom-verify.sh   # reads the repo it lives in
```

Expected: `applied=493 env-only-fail=5 unexpected-fail=0` and `VERDICT: PASS`. If the real
`develop` has migrations the export lacks, the count rises; **any `unexpected-fail > 0` stops the
day** until understood. That is the whole point of running it first.

## Hour 1–2 · measure the drift since 24 May

The export is a snapshot; `develop` has moved. Before touching anything:

```bash
diff -rq ~/projects/trizel-ai/apps/web/supabase/migrations "<export>/apps/web/supabase/migrations" | grep -v "Only in.*_backup"
git log --oneline --since=2026-05-24 -- apps/web/supabase/migrations | wc -l
```

Record the new-migration count and any table our 8 migrations touch. Re-run the clean-room if
anything in `accounts`, `customer_relationships`, `carriers`, `locations`, `role_permissions` or
`app_permissions` changed, because our migrations and tests reference them by name.

## Hour 2–4 · PRs in dependency order · one migration group per PR

> **23 Aug 2026 · the migration names in this table are the old ones.** All 44 were renamed into
> the platform's timestamp scheme and moved into `apps/web/supabase/migrations/` — `000_domain_enums.sql`
> is now `20260823140001_dom000_domain_enums.sql`, and so on. The full old→new map is
> `docs/adr/ADR-016-migration-integration.md` §5. The PR grouping below still holds; only the
> filenames changed. Note also that `apps/web/supabase/migrations/**` is what
> `.github/workflows/supabase-deploy.yml` watches, so the first of these PRs to land on `develop`
> applies migrations to a real database. That is a founder decision, not a session's.

| # | Branch | Contents | Evidence to cite in the PR body |
|---|---|---|---|
| 1 | `feature/svaan-domain-enums` | `000_domain_enums.sql` | lr_status byte-identical to the mobile state machine; idempotent re-apply |
| 2 | `feature/svaan-spend-authorisations` | `001_spend_authorisations.sql`, `002_tenant_config.sql`, `004_transport_modes_and_divisors.sql` | one-active-per-customer rule proven; pgTAP `spend_auth_isolation` 8/8 |
| 3 | `feature/svaan-reference-data` | `003_indian_reference_data.sql` | 10 airports into existing `locations`; idempotent; ISO-2 fix documented |
| 4 | `feature/svaan-device-registry` | `005_devices_processed_operations.sql` | cross-account pgTAP in the isolation pack |
| 5 | `feature/svaan-operational-spine` | `006_operational_2a.sql`, `007_operational_2b.sql` | pgTAP `operational_2_isolation` 14/14 |
| 6 | `feature/svaan-pgtap-harness` | `tests/database/*.test.sql` (our 3 files), `00000-makerkit-helpers` untouched | clean-room 31/31 |
| 7 | `feature/svaan-spend-auth-service` | service + actions + integration tests, mounted where their server-actions convention puts them | integration 10/10 as real sessions; browser e2e screenshot |

PR 1 must merge before 5 (enums). 2, 3, 4 are independent of each other and can be open in
parallel. 7 depends on 2. Keep each PR body to: what, why, evidence, what it does NOT touch.

**Every PR includes the grants for its own tables** (we learned this the hard way). Do not include
`GRANT-BRIDGE.sql` in any PR: it is a test-harness stand-in. The production grants are Malvin's to
export, per the findings note.

## Hour 4–5 · open the parallel sessions

Spawn only once PR 1 is open and the clone is proven. Distinct file ownership is the precondition:

| Session | Owns | First task |
|---|---|---|
| TRZ-DB | `apps/web/supabase/migrations/*svaan*`, `tests/database/*svaan*` | raise PRs 1–6 |
| TRZ-BE-FIN | spend-auth service/actions path | raise PR 7 once PR 2 merges |
| TRZ-BE-OPS | master-shipment service/actions path | `AT-OPS-009` drop-in after PR 5 |
| TRZ-QA | `.github/workflows` additions only | propose the strict `tsc --noEmit` gate (passes today; 0 errors / 1,721 files) |

Nobody touches ocean tables, InAudit, or Makerkit core (DEC-03, CONF-01). A session that needs a
file outside its set asks, it does not take.

## Hour 5–6 · close the day

- Clean-room re-run on the clone after PRs 1–6 are open (proves branches apply on top of `develop`)
- NERV: flip `T-0410` to DONE on the real dev environment, `AT-OPS-018` (land OPS work) to IN_PROGRESS
- Scoreboard regenerated; founder gets the compact line plus the PR links

## Do-not list for Day 1

- No `supabase db diff` against this repo, ever (BLK-05: declarative schemas are stale, a diff emits DROP COLUMN)
- No build-workaround.sh invocation; strict `tsc` is clean, use it
- No touching `.planning/` or the team's paused invoice-edit remediation
- No secrets in any branch; the Gemini key is Malvin's rotation, not our cleanup
