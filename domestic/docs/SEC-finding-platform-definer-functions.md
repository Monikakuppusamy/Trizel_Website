# Platform finding · the SECURITY DEFINER functions in Malvin's layer that answer for every tenant

**13 Oct 2026 · surfaced by `scripts/rls-coverage-audit.sql` check f, the same census that found the
domestic seven · FIRST INCREMENT DONE: dom117 withdrew EXECUTE from `authenticated` on the three
that asked nothing and that nothing calls, taking the census 95 -> 92, and dom118 the fourth, 92 -> 91 · 91 remain, and gating them
is a programme rather than a patch · the founder's decision was to revoke rather than gate, which
the measurement below is what argued for**

## Why this page exists and why it is not a migration

The census built for the domestic layer finds the same shape in the platform's: a `SECURITY
DEFINER` function that `authenticated` may EXECUTE and that never consults the caller, so it runs
as its owner with RLS satisfied on every table it touches and answers for every tenant.

The domestic seven were closed in two migrations (dom114, dom115). **These 84 cannot be, and the
reason is recorded in three separate places in this repository before anyone asked:**

- dom114's header: *"It does not touch the platform layer. Several platform functions are definer
  and granted to authenticated; they are Malvin's and already applied, and a domestic migration
  changing one is how a merge becomes a production incident."*
- `scripts/check-stale-redefinition.py`: *"Malvin's history is immutable and already applied;
  going red on it would be noise nobody can act on."*
- check f's own header, written the same day: the same rule, for the same reason.

These functions are live in production and called from `apps/web` - server actions, route
handlers, React Query hooks. Gating one means auditing its callers across an application this
repository does not own the design of, and getting it wrong breaks a running business. dom115 is
the calibration: **four** functions needed a full caller audit, and one of them forced a *fifth*
unrelated function to be re-defined because it read the gated one before checking any permission.
Eighty-four is not that work times twenty-one; it is a programme.

So the census pins the number and does not pretend to fix it.

## What the ratchet does, and what it does not claim

`RLS_CEIL_UNGATED_DEFINER_PLATFORM=92` in step 4b. It is **not a target**. It asks nobody to fix
them. It asks only that the number never grow, because the platform layer is not frozen -
Makerkit migrations get pulled in, dependabot bumps land - and an 85th arriving would otherwise be
a silent increment in a line nobody diffs. That is the defect the whole step exists to object to,
left standing in the one half of the census nobody had pinned.

Proven both ways, 13 Oct: the measured set passes at its ceiling, and a planted definer function
granted to `authenticated` takes it to 85 and fails the run.

**It read 91 until the same day.** Seven of the platform's functions are `returns trigger`, and a
trigger function cannot be called by a caller at all. Measured as `authenticated` rather than taken
from the documentation:

```
=> select public.track_rate_card_usage();
ERROR:  trigger functions can only be called as triggers
```

Postgres refuses at compile time, before the body runs, so no gate inside one could ever fire and
no absence of a gate can be exploited. Counting them was inventing findings, and check f no longer
does. None of ours was that shape, so the domestic assertion at zero did not move.

## The triage of the 84 the census could see on 13 Oct

> **Read the count caveat first.** This triage was taken while `cleanroom-verify.sh` step 5 still
> held a blanket `grant execute on all functions in schema public`, which runs AFTER the census -
> so a platform function whose own migration never granted EXECUTE was invisible to the
> measurement. PR #73 moved the function grants into `GRANT-BRIDGE.sql` at step 4, ahead of the
> census, which is the more honest position because that is the grant production actually holds.
> **The census now reads 95 before dom117 and 92 after.** The buckets below are a true triage of 84
> real functions; roughly **eleven more are now in the census and have not been read by anyone.**
> They are the ones whose migrations never granted EXECUTE and which the bridge now grants.

Buckets are mechanical (return type, whether the body touches a table at all, argument count,
whether it writes) and are a starting point for review, not a verdict. The boundary cases are
named below the table.

| | count | what it is | priority |
|---|---|---|---|
| pure computation | 2 | touches no table; `calculate_subcontractor_markup_amount`, `calculate_vendor_performance` | none |
| argument-free | 3 | `get_active_container_sizes`, `get_port_pairs`, `get_invoice_table_status` | none |
| reads tenant rows | 56 | takes an account or entity id and returns rows for it | **review** |
| **writes** | **23** | INSERT / UPDATE / DELETE as the owner, on an id the caller supplies | **highest** |

**The 56 "reads" bucket is impure and must not be gated as a block.** A dozen or so of its members
are *global reference data* and are unscoped by design, not by accident: `get_locations_by_type`,
`search_locations`, `get_uom_by_type`, `convert_uom_value`, `get_transport_mode_container_options`,
`get_enum_values`. A port list is not a tenant's secret. Gating those would break the product and
teach everyone that this census cries wolf, which is the failure mode check f's own header spends
two paragraphs avoiding. Each needs reading before it is touched.

## The one confirmed by execution, not by reading

Everything above is classification. This one was probed:

### `admin_import_unlocode_file(file_content text, user_id uuid)`

`SECURITY DEFINER`, granted to `authenticated`, and its body contains **zero** references to
`is_super_admin`, `has_permission`, `has_role_on_account` or `auth.uid()`. It takes the acting
user as an *argument*. Called as `authenticated` with a syntactically valid uuid, it does not
refuse on authorisation - it gets past the function entry entirely and fails only on a foreign key
when the supplied uuid is not a real user:

```
=> set role authenticated;
=> select public.admin_import_unlocode_file('x', '00000000-0000-0000-0000-000000000000'::uuid);
ERROR:  insert or update on table "audit_logs" violates foreign key constraint "audit_logs_user_id_fkey"
CONTEXT:  SQL statement "INSERT INTO public.audit_logs ( ..."
```

Two things follow. Any signed-in user can import UNLOCODE reference data, a function whose name
says `admin_`. And the `audit_logs` row it writes attributes the action to **whatever user id the
caller passed**, so the audit trail is forgeable by the caller it exists to record. A real user id
is not a secret: they are returned by this product's own member listings.

Three more in the writes bucket have the same zero-authorisation shape and take a target account or
user as an argument. Not probed, named for whoever picks this up:

- `delete_rate_card_cascade(p_rate_card_id uuid, p_account_id uuid)` - a cascading DELETE
- `send_billing_summary_for_account(p_account_id uuid)`
- `create_partner_notification(p_partner_user_id uuid, p_lsp_account_id uuid, ...)`

`verify_nonce(p_token, p_purpose, p_user_id, ...)` is in the writes bucket and is deliberately
**not** on that list: it takes a user id by design because the token is the secret, and it carries
its own attempt limiting. It is the clearest example of why this set needs reading rather than
gating in bulk.

## What a decision looks like

The founder's call is the shape, not the patch:

**DONE, 13 Oct: option 2.** dom117 revoked the three. What follows is kept as the record of the
options and why that one won.

1. **Ratchet only.** The set cannot grow; nothing is gated; the risk stays where it has been since
   the platform was written. Zero production risk today.
2. **REVOKE rather than gate, for the 36 with no reference of any kind** ← **TAKEN** - starting with
   `admin_import_unlocode_file`, `delete_rate_card_cascade` and `send_billing_summary_for_account`,
   which have zero callers in TypeScript and zero references in SQL. One line each, no body
   touched, reversible. **This is the recommendation**: see the measurement below for why it
   dominates gating on risk-closed per risk-taken.
2b. **Gate the zero-authorisation writes that ARE referenced**, in the shape dom115 established:
   a caller audit across `apps/web`, a permission decision, a pgTAP negative path.
3. **The whole writes bucket**, 23 functions, as a sequence of small PRs with the ceiling dropping
   each time. Weeks, not a session.
4. **All of them.** Needs a decision about who owns the platform layer's design, because several of its
   members are correct as they are and the rest need product decisions about who may see what.

## And the measurement that should change the shape of the answer

Before choosing any of those four, I measured which of the 84 are actually *called*. This was going
to be a one-line suggestion in this page; it turned out to be the most useful number in it.

| | count |
|---|---|
| in the census | **84** |
| have a hand-written caller in `apps/web` or `packages` | 30 |
| **no hand-written TypeScript caller** | **54** |
| **no TypeScript caller AND no reference from any SQL function or RLS policy** | **36** |

The first cut has to exclude `apps/web/lib/database.types.ts` and
`packages/supabase/src/database.types.ts`: those are generated and name *every* function in the
schema, so an unfiltered grep reports 84 of 84 as called, which is how this almost went in the
page as "all of them are in use".

**For those 36, the fix is not a gate.** `REVOKE EXECUTE ON FUNCTION ... FROM authenticated` is one
line per function, changes no body, re-defines nothing, has no caller to audit and is undone by one
more line. Set against re-defining a live production function in a domestic migration - the thing
every header in this repository warns about - it is a different order of risk entirely. Three of
the four zero-authorisation writes named above are in that set with **zero references of any kind**:

- `admin_import_unlocode_file` - 0 SQL references, 0 TypeScript callers
- `delete_rate_card_cascade` - 0 and 0
- `send_billing_summary_for_account` - 0 and 0
- (`create_partner_notification` has 1 SQL reference, so it is not in the 36)

**"No static reference" is not "unused", and this page does not claim it is.** A function can be
reached by a computed `.rpc(name)` string, from a Supabase Edge Function living outside this
repository, from the Supabase dashboard, or from tooling nobody has inventoried. So a revoke is
still a decision with a blast radius, and it should be taken per function with someone who knows
the deployment. But it is a decision about an ACL, reversible in one line and visible immediately
in a 401, rather than a decision to rewrite a function that invoices depend on.

If option 2 is taken, the honest sequence is: revoke the three confirmed-unreferenced writes first,
watch production, then gate what remains reachable.

## Related

- `docs/SEC-finding-ungated-definer-functions.md` - the domestic seven, found by the same census, all closed
- `scripts/rls-coverage-audit.sql` check f - the census, and why it is a transitive closure rather than a list of helper names
- `docs/SEC-finding-missing-grants.md` - the same audit, check e, and the same platform/domestic split
- `docs/adr` ADR-007 - why the platform's inherited debt is pinned rather than fixed


## What dom117 actually did, and what it proved

`20260823200008_dom117_revoke_unreferenced_platform_writes.sql`. Three `revoke execute` statements
and three `comment on function`. **No function body is touched, nothing is re-defined, no signature
or policy changes.** Undoing it is three `GRANT` statements, written out in its own header.

Measured before and after on a migrated clean room:

| | before | after |
|---|---|---|
| `admin_import_unlocode_file` acl | `sr=X/sr authenticated=X/sr` | `sr=X/sr` |
| `delete_rate_card_cascade` acl | `sr=X/sr authenticated=X/sr` | `sr=X/sr` |
| `send_billing_summary_for_account` acl | `sr=X/sr authenticated=X/sr` | `sr=X/sr` |
| check f platform count | 95 | **92** |

And the call that previously got past the function entry and reached `audit_logs`:

```
=> set role authenticated;
=> select public.admin_import_unlocode_file('x', '00000000-...-0000'::uuid);
ERROR:  permission denied for function admin_import_unlocode_file
```

### The end state is stronger than "one role lost a privilege"

All three were granted to `authenticated` **and nothing else** - `service_role=false`,
`anon=false`, PUBLIC already revoked. So they are now callable by the database **owner** only: a
migration, a seed, a psql session. For a function nothing calls, that is the correct end state, and
anybody who later needs one re-grants it deliberately, with a gate, naming the caller it is being
re-granted for.

### How it is asserted, and the argument this page got wrong

**Two ways**, and an earlier version of this section said there could only be one. It argued that a
pgTAP suite *could not* assert the revoke, because `cleanroom-verify.sh` step 5 ran
`grant execute on all functions in schema public to authenticated, anon, service_role` as test
plumbing and step 6 runs every suite after it, so `authenticated` had the privilege back before any
suite could look. That was true when it was written and PR #73 made it false by removing the
blanket line. The paragraph is replaced rather than softened, because a page explaining why
something is impossible, next to the thing being done, is worse than no page.

1. **The census, at step 4b.** `RLS_CEIL_UNGATED_DEFINER_PLATFORM` drops with the count, so a later
   re-grant to `authenticated` takes it back up and fails the run.
2. **`migrations/tests/plt_platform_revokes_dom117.test.sql`**, 9 assertions, which runs in step 6
   and therefore *after* the grant bridge - the position being the point, since the bridge is the
   thing that would have undone a bare revoke. Proven both ways: drop dom117's `service_role`
   grants on a copy, re-run the bridge, and PLR-01..03 go red.

### `create_partner_notification`: dom118, and the claim this page got wrong

dom117 left it open and this page said why: *"it carries one SQL reference, so revoking it is a
behaviour change that needs that caller read first."* **The caller has now been read and that
conclusion was wrong. Revoking it is not a behaviour change**, and dom118 revokes it.

The caller is `notify_partner_on_rate_card_change()`, an AFTER UPDATE trigger on
`public.rate_cards`. It is **itself SECURITY DEFINER and owned by the same role**, so the privilege
check on its nested call is made against the **owner**, not against the session that did the
UPDATE. Revoking `authenticated` closes the direct call and leaves the trigger untouched. Measured
on the real function as a genuine signed-in session with `request.jwt.claims` set, after applying
the revoke:

```
may execute create_partner_notification directly = false
DIRECT call                       -> permission denied for function create_partner_notification
the same call from a SECURITY DEFINER function owned by that role
                                  -> SUCCEEDED, and the row was written
```

The hole it closes is a **forgery** primitive rather than a disclosure: the body is one INSERT into
`partner_rate_notifications` with no check of any kind, so any signed-in session could write a
notification addressed to any partner user, attributed to any `lsp_account_id`, with a message of
its choosing. A row in that list reads to the partner as something the platform said.

**It grants `service_role`, exactly as dom117 did, and the first attempt got this wrong.** The
first draft claimed no grant was needed because the function "was already granted to service_role".
That came from reading the ACL on a database where the **grant bridge had already run**, and the
bridge's own last line grants `service_role` every routine in the schema - so the entry was the
bridge's, not the migration's. `20250820214115` line 80 grants only `authenticated`.

**The clean room caught it**, which is the system working: `UNGATED_DEFINER_PLATFORM 92 exceeds its
ceiling of 91`, with the new suite at `ok=5/7` and PLR-01 and PLR-05 red. The bridge had granted
`authenticated` straight back at step 4. The lesson is worth more than the fix: **an ACL read after
the grant bridge tells you what the bridge produced, not what the migration decided.** Ask the
migration file, or a database at a point before step 4.

**A gate would have been the wrong instrument**, which is worth recording since a gate is what was
asked for. There is no caller left to authorise - the legitimate path's authorisation is the UPDATE
privilege on `rate_cards` plus that table's RLS, enforced by the platform before this function is
reached. And a gate keyed on `auth.uid()` *fires inside a definer body*, because SECURITY DEFINER
changes `current_user` and does not clear the JWT claims, so the trigger path would have needed
carving out of it. A gate with a carve-out for its only caller is a revoke written the long way, in
a platform function body, with a behaviour risk a revoke does not carry.

**What could not be proved end to end, stated rather than glossed.** Firing the real trigger by
UPDATEing `rate_cards` as an authenticated session was attempted twice, as the LSP owner and as the
partner, and both updated **zero rows** - that table's own RLS hid the fixture row. The first
version of that measurement was worthless for exactly that reason: an UPDATE matching zero rows
raises nothing, so it "succeeded" while the trigger had never fired, which is the decoration family
`CLEANROOM.md` records the GST lane paying four green assertions to learn. `get diagnostics
row_count` is what exposed it. The isolated test above asks the one question the trigger's
behaviour depends on, with no RLS in the way, and
`migrations/tests/plt_partner_notification_revoke_dom118.test.sql` carries the same shape.

**The census is now 91.** All four zero-authorisation writes are closed. dom117's own header still
carries the superseded sentence; it is a merged migration and is deliberately not edited, since an
applied migration's text should keep saying what was applied.


## Correction, same day: the count went UP, and dom117 changed shape

Two things landed between this page being written and dom117 merging, both of them PR #73's doing,
and both worth recording because the first nearly shipped a no-op.

**1 · A bare revoke would have been undone by the grant bridge.** #73 moved function grants out of
step 5's blanket line and into `GRANT-BRIDGE.sql`, which repairs the missing-grant defect by
granting `authenticated` EXECUTE on any public function whose ACL names no grantee but the owner -
exactly the state a bare `REVOKE ... FROM authenticated` produces. The bridge runs at step 4 and
the census at step 4b, so the revoke would have been reversed before anything measured it. Measured
on a copy by dropping dom117's `service_role` grants and re-running the bridge:

```
GRANT BRIDGE: granted EXECUTE to authenticated on 3 function(s), withheld from 22 the migrations
              had already decided
```

So dom117 grants `service_role` as well, which puts a grantee in the ACL that is neither PUBLIC nor
the owner and is the signal the bridge reads as "a migration decided this". That is not a widening:
the bridge's own last line already grants `service_role` every routine in the schema.

**2 · The census number rose from 84 to 95, and that is the harness getting honest.** Under the old
step 5 the blanket grant came after the measurement, so functions production grants out of band did
not count. They do now. `RLS_CEIL_UNGATED_DEFINER_PLATFORM` is therefore pinned at **92** rather
than the 81 an earlier draft carried - not a raised ceiling, because the platform half had never
carried one on `domestic/phase-1a`: #73 merged first, and the 84 and 81 were only ever measured on
a harness that no longer exists.

**And a pgTAP suite is now possible**, which the earlier draft argued at length it could not be.
With the blanket grant gone, the revoke survives into step 6:
`migrations/tests/plt_platform_revokes_dom117.test.sql`, 9 assertions, proven both ways - the
bare-revoke experiment above turns PLR-01..03 red. PLR-04..06 stay green through it, because the
bridge hands `service_role` back regardless, so they record the mechanism rather than guard it.


## The eleven, triaged (13 Oct, and the finding is about the BRIDGE)

The triage above covers the 84 the census could see under the old harness. PR #73 moved function
grants ahead of the measurement and the honest count rose to 95, leaving eleven that nobody had
read. Here they are, and identifying them needed no judgement: they are exactly the set difference
between the census measured **before** `GRANT-BRIDGE.sql` runs and **after** it. Measured on a
migrated clean room:

```
census BEFORE the bridge (what the migrations alone grant):  80
GRANT BRIDGE: granted EXECUTE to authenticated on 30 function(s), withheld from 26
census AFTER  the bridge (what step 4b measures):            91
```

### The headline: the bridge grants `authenticated` on functions the product never granted to anyone

`GRANT-BRIDGE.sql` repairs the missing-grant defect by granting `authenticated` EXECUTE on any
public function whose ACL names no grantee but the owner, on the premise that **production holds
that grant out of band**. Its own header is careful to say it cannot tell that state apart from one
production never granted. The eleven are the cases where it cannot, and where the premise is
**false**:

- **`cleanup_old_realtime_events()`** takes no arguments and its whole body is
  `DELETE FROM usage_realtime_events WHERE created_at < NOW() - INTERVAL '7 days'`. A **global
  delete across every tenant**, with no caller anywhere in this repository.
- **`reset_usage_alerts()`** takes no arguments and its whole body is
  `UPDATE usage_alerts SET notified_at = NULL WHERE ...`. A **global update across every tenant**,
  no caller.

These are cron jobs. pg_cron invokes them as the owner; no client role was ever meant to hold
EXECUTE, and no migration grants them. The bridge grants them because their ACL is owner-only,
which is precisely the shape a never-granted function has.

**So the fix for most of the eleven is not eleven revokes in a domestic migration. It is that the
bridge should not grant them**, and `domestic/migrations/grants/GRANT-BRIDGE.sql` is OUR file
(last touched by #73), so this needs no platform change at all. That is a decision about the
bridge's repair set rather than a patch, which is why this page proposes it instead of doing it.

### The eleven

| function | args | writes | callers (hand-written TS / other SQL fns) | read |
|---|---|---|---|---|
| `cleanup_old_realtime_events` | none | **global DELETE** | 0 / 0 | **cron. Bridge should not grant it** |
| `reset_usage_alerts` | none | **global UPDATE** | 0 / 0 | **cron. Bridge should not grant it** |
| `create_team_account(text, text)` | name, type | yes | 5 / 0 | see below. Both product call sites use the ADMIN client |
| `aggregate_ai_token_usage` | account, period | yes | 0 / 0 | no caller; account-scoped arg |
| `calculate_billing` | account, period | no | 0 / 0 | no caller; account-scoped arg |
| `has_custom_role` | user, account | no | 0 / 0 | no caller |
| `mark_validation_in_progress` | validation id | yes | 0 / 0 | no caller |
| `track_usage` | account, metric | yes | 1 / 5 | **has callers. Read them before touching** |
| `check_usage_alerts` | account, metric | yes | 0 / 1 | has an SQL caller |
| `get_customized_email_template` | account, slug | no | 1 / 0 | has a TS caller |
| `process_billing_cycle_end` | billing cycle id | yes | 1 / 0 | has a TS caller |

Six have **no caller of any kind**: `cleanup_old_realtime_events`, `reset_usage_alerts`,
`aggregate_ai_token_usage`, `calculate_billing`, `has_custom_role`,
`mark_validation_in_progress`. Four have callers and must be read first.

### `create_team_account` is two functions, and the census flagged the wrong thing about it

There are two overloads and the distinction is the whole story:

| overload | ACL after the bridge | who calls it |
|---|---|---|
| `(account_name text, user_id uuid, account_slug text)` | `sr=X/sr service_role=X/sr` | the product, via the admin client. `20250708120001` **revokes it from authenticated** and grants `service_role` only, and its own comment says "Called by service_role only" |
| `(account_name text, account_type text)` | `sr=X/sr authenticated=X/sr service_role=X/sr` | the product, also via `getSupabaseServerAdminClient()` |

The migrations locked down the three-argument one deliberately. **The bridge granted
`authenticated` on the two-argument one**, which no migration ever granted and which the product
calls with the service-role key. So the grant is both unnecessary and unwanted. It also has **no
`SET search_path`**, making it one of the unpinned definer functions as well.

**And it is a false positive of check f, for a reason the detector cannot see.** Its body never
mentions `auth.uid()`, which is why the census flags it - but `public.accounts.primary_owner_user_id`
is `not null default auth.uid()`, so the row it inserts is owned by the caller. It is not a
cross-tenant disclosure. The real defect is different and still worth fixing: it creates the
account **without the `accounts_memberships` row** that the three-argument overload inserts
atomically (that overload's comment says so explicitly), so calling it directly produces a team
account whose owner has no membership, bypassing whatever the service layer enforces.

That is a limitation of check f worth recording: **a column DEFAULT can scope a function to its
caller without the function body mentioning `auth.uid()`**, and a closure over function bodies
cannot see it. One of 91 today.

### Recommended order

1. **Fix the bridge** so it stops granting the cron functions. Cheapest, closes the two global
   mutations and several others at once, touches no platform function, and is in our own file.
2. **Then re-measure.** The census will fall by however many the bridge stops granting, and the
   remainder is a much shorter list to rule on.
3. **Only then** consider revokes for anything still granted with no caller.

Doing it in the other order means writing revokes for grants the bridge will keep re-applying.


## Done: the bridge is fixed, and the census fell 91 to 80

The recommendation above was to fix the bridge first and re-measure. Done, 13 Oct.

**The measurement that settled it.** The function half of `GRANT-BRIDGE.sql` was replaced with a
record of what it *would* grant, and the harness was then run against the result. It granted
**thirty** functions. The suites needed **three**:

```
gst_state_code              com_cross_tenant_rls, cus_customer_master, gst_customer_tax_identity
trz_personas_for_role       flt_fleet_management
seed_default_tenant_config  rdy_tenant_provisioning
```

Iterated to a fixed point rather than read off one pass, because a suite aborts at its first
permission error and hides the rest: four passes over our 39 suites and three over the platform's
26, and the set stopped growing at three. **All three are ours and all three are SECURITY
INVOKER**, so granting them hands the caller nobody else's privileges and they do not enter this
census at all. `dom119` grants them, where this lane's other 124 function grants already live.

**Not one of the twenty-seven platform functions was needed by any suite.** The loop is removed.

### Two things the measurement overturned

**The loop was not repairing the case its own header described.** That header justified the
derivation by `has_role_on_account`, `is_mfa_compliant` and `trz_may_see` - functions RLS policies
invoke as the calling role, so `authenticated` must hold them or `accounts` cannot be read. But
every one of those is *already* granted by a migration, so none was ever in the loop's reach, and
**zero of the thirty appears in any RLS policy expression**. The loop was granting the residue.

**It also un-breaks a platform suite, which the old header predicted.** That header admitted
`has_role_on_account` and `create_invitation` were catalogue-identical, that production grants the
first and not the second, and that granting both is "why team-accounts.test.sql still wants
`permission denied for function create_invitation` and does not get it". With the loop gone it gets
it: `team-accounts` now runs 46/48, and its two remaining failures are assertions 16 and 17 about
member updates, unrelated to function grants. It stays in `PLAT_KNOWN_RED`, correctly.

### What is left of the eleven

Nothing to revoke. All eleven were in the census only because the bridge granted them, and the
bridge no longer does. The two global mutations are unreachable by `authenticated` on a fresh
build, measured: `cleanup_old_realtime_events` and `reset_usage_alerts` both report
`authenticated=false`, as does `create_invitation`.

That leaves the **80** the migrations themselves grant, which is the set the original triage was
taken over. The honest remaining question is no longer "what are the eleven" but whether any of the
80 deserves the same treatment dom117 and dom118 gave their four - and for those, a revoke is a
real behaviour change, because a migration granted them on purpose.
