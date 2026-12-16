# Platform finding · 34 tables with RLS policies the authenticated role cannot reach

**22 Aug 2026 · surfaced by the MISSING_GRANT audit check added during AT-MOB-010 · REVIEW, not necessarily defect**

## What was found

34 public tables carry `account_id` and RLS policies but **no SELECT grant to `authenticated`**
(e.g. `account_documents`, whose policies explicitly target `authenticated`; `activities`;
`account_custom_roles`; full list from `scripts/rls-coverage-audit.sql` check e).

For these tables, a direct PostgREST query as a signed-in user fails with **permission denied
before RLS is consulted** · the policies written for them can never fire.

## Why this is REVIEW rather than defect

The platform routes much of its data access through server actions on the service-role client
(122 sites, T-0208). If these 34 tables are *only* touched server-side, missing authenticated
grants is accidental defense-in-depth. But then the `authenticated`-targeted policies on them are
dead code that misleads a reader about the access model · and any future client-side query will
fail in a way that looks like an RLS bug.

## Validation of the check itself

`purchase_orders`, whose migration grants explicitly, shows the grants and is NOT flagged.
`account_documents` has an `authenticated` policy and no grant · flagged correctly.

## Action

Ours: every new SVaaN migration carries explicit grants (isolation convention updated; all four
existing migrations fixed 22-Aug). Malvin's: reconcile the 34 · either grant intentionally or
delete the dead policies. Routes with the other findings via the founder gate.

## ESCALATION · 22 Aug, later the same day

The finding is not theoretical. Reproduced bluntly on the from-scratch build:

```sql
set role authenticated;  -- with a valid JWT claim
select count(*) from public.accounts;
-- ERROR: permission denied for table customer_relationships
```

`accounts` — the ROOT table of the Makerkit model — is unreadable by authenticated users, because
its `accounts_read_via_relationships` policy references `customer_relationships`, which carries no
grant. RLS policies execute with the caller's privileges over every table they touch.

**Consequence:** the 498-migration set applies cleanly but does not produce a functioning
authorisation surface. Production must hold grants applied OUT-OF-BAND (dashboard or SQL editor,
never captured in a migration). Therefore any environment stood up from migrations alone — disaster
recovery, a new region, a fresh developer instance — arrives broken at the first authenticated
query. This also qualifies the earlier "493/498 apply, zero repo defects" verdict: they APPLY;
they are not SELF-SUFFICIENT.

**Ask of Malvin (added to the bundle):** export the out-of-band grants from production
(`information_schema.role_table_grants` diff) into a checked-in migration, so the repository can
rebuild the system it claims to describe.

## FINAL MEASURE · the complete out-of-band set

Three sequential passes (each computed after granting the previous, so the sets are disjoint):

| Pass | Detection | Tables |
|---|---|---|
| 1 | `account_id` column + policies, no authenticated SELECT | 34 |
| 2 | referenced inside RLS policy bodies, ungranted | 19 |
| 3 | any remaining RLS-enabled table, ungranted — global reference data (`carriers`, `currencies`, `inco_terms`, `location_aliases`…) | 15 |
| **Union** | **tables production must have granted out-of-band** | **68** |

Pass 3 matters most for day-one UX: `carriers` and `currencies` feed dropdowns on core screens —
a from-scratch environment renders them empty-with-errors before any domain work is even attempted.
