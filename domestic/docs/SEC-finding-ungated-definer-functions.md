# Finding · seven SECURITY DEFINER functions that answer for every tenant

**13 Oct 2026 · surfaced by `scripts/rls-coverage-audit.sql` check f (UNGATED_DEFINER) on its
first run · RULED AND CLOSED the same day: the founder's instruction was to gate all four, and
dom115 does. With dom114 (#64) merged the same day, the census now reads **ZERO** and step 4b
asserts it rather than ratcheting a debt. This page is kept as the record of what was found, what
was decided, and what gating the fourth one turned out to cost.**

## The shape

A `SECURITY DEFINER` function runs as its owner, so every table it touches is read with RLS
already satisfied. If it is also executable by `authenticated` and never consults the caller, it
answers for every tenant on the database. **Row-level security being green on all 69
account-scoped tables says nothing about it.** `rls-coverage-audit.sql` checks a..e were clean on
the day each of the four holes below was open.

This family has now been found by hand twice, and both times it was found while looking for
something else:

| when | function | migration | what it returned to any signed-in session |
|---|---|---|---|
| dom113 | `trz_fleet_identity_drift()` | dom093 | every tenant's driver identities, with phone numbers |
| dom114 | `trz_persona_role_drift()` | dom062 | every tenant's staff names, personas and platform roles |
| dom114 | `trz_config_actor(uuid)` | dom075 | a display name for **any** user id on the database |
| dom114 | `trz_customer_dependents(uuid, uuid)` | dom085 | **any** account's billing counts against **any** customer |

dom113 found its one by accident while closing a different hole in the same file. dom114 then
found three more by reading all 125 domestic function bodies, one at a time, and its own header
says what was still missing: *"It does not add the CENSUS that would have found these three
without a person reading 125 function bodies."*

That census is now check f, and it is wired into `cleanroom-verify.sh` step 4b with a ceiling. It
reproduces all four hand findings and **it found four more on its first run.**

## The honest first measurement

Taken 13 Oct 2026 on a database at the state step 4b sees (shim + 576 migrations + GRANT-BRIDGE,
and deliberately **not** step 5's blanket harness grant, which would make the number meaningless):

```
UNGATED_DEFINER               7     ← domestic. The failing set. Ceiling.
UNGATED_DEFINER_PLATFORM     91     ← Malvin's. Context, not pinned.
DEFINER_CENSUS_UNMEASURABLE   0
DEFINER_SEARCH_PATH_UNPINNED 30     ← a different hazard, all platform. Context.
```

Three of the seven are dom114's, found by hand. With dom114 applied the same check measures **4**,
and exactly those three drop out, which is this census reproducing a hand finding it was built
after. So the four below are what the census contributed on its own, and nobody had looked at any
of them.

## The four nobody has looked at

### 1 · `promote_customer_gst_identity(p_account_id uuid DEFAULT NULL)` - dom071

**The most severe of the seven, and the only one that is strictly worse than anything dom113 or
dom114 closed, because it WRITES.** It is `VOLATILE`, `SECURITY DEFINER` and granted to
`authenticated`. Called with no argument - and its one parameter defaults to null - it loops over
**every row of `customer_relationships` on the database** and upserts into
`customer_tax_identities` and `customer_contacts` for every tenant it finds.

The upsert is `on conflict (account_id, customer_id) do update set`, so it does not only create
rows: it **overwrites** another tenant's stored `legal_name`, `gstin`, `pan`, `billing_address`,
`state_of_supply`, `registration_type` and `invoice_format`, re-deriving all of them from whatever
that tenant's `customer_relationships.customer_data` currently says. These are the values printed
on a tax invoice.

A caller gets one of two outcomes, and both are bad:

- **it completes**, and has written across every tenant on the database, or
- **it aborts**, and the abort message quotes another tenant's data back:

```
'promote_customer_gst_identity: customer % has state "%" which is not a GST state'
'promote_customer_gst_identity: customer % carries an invalid GST identity in customer_data (%): %'
```

The first fires on any customer whose `state` is not a GST state and names that customer's code;
the second fires on a `check_violation` and interpolates `r.d - 'notes'`, which is that customer's
whole `customer_data` minus one key - GSTIN, PAN and billing address included. Both are
conditional on another tenant holding malformed data rather than available on demand, and a raise
rolls the transaction back, so the disclosure and the write are alternatives rather than a pair.
Either is a cross-tenant effect reachable by any signed-in session.

It is also the one domestic definer function that does not pin `search_path` to the empty string
(`public, extensions`). Pinned, so not a hijack risk, but worth noting while the file is open.

### 2 · `trz_driver_history(p_driver uuid)` - dom093

Counts lorry receipts, transport legs, signed documents and recorded events for **any** driver
uuid, resolving that driver's own `account_id` from the row to do it. Counts only, no names. This
is the same shape as `trz_customer_dependents`, which dom114 gated: an entity id the caller has
no relationship with, and a true count returned because the function is definer.

### 3 · `trz_vehicle_history(p_vehicle uuid)` - dom093

The same, for a vehicle, and it does not read `account_id` at all - it counts `house_records` and
`transport_legs` by `vehicle_id` with no tenant term anywhere in the body.

### 4 · `trz_notification_settings_owner(p_account uuid)` - dom065

Returns one text value: `notifications.settings_owner` from another account's `tenant_config`, or
the literal `'ops_managed'`. The smallest disclosure in the set - one configuration choice per
account - and the only one of the seven that could reasonably be argued as a deliberately
unscoped leaf lookup rather than a hole.

## The ruling, and the split as it was proposed

The proposal was to gate the first three and think about the fourth. **The founder's instruction
was to gate all four**, and `20260823200007_dom115_definer_gates_census_findings.sql` does.

| | proposed | ruled | what it took |
|---|---|---|---|
| `promote_customer_gst_identity` | gate now | **gated** | `customers.manage`, the write bar. A signed-in session may not pass NULL at all |
| `trz_driver_history` | gate now | **gated** | `trz_fleet_read_permissions()`, against the account read off the driver's own row |
| `trz_vehicle_history` | gate now | **gated** | the same, off the vehicle's row; the body carried no tenant term at all |
| `trz_notification_settings_owner` | pin as debt | **gated** | the notifications triple, **plus a re-definition of `trz_set_notification_config`** (below) |

### Two things the finding got wrong, found by auditing the callers

**1 · The exception-message leak needed no separate fix.** This page called
`promote_customer_gst_identity`'s two `raise exception` messages a second defect, for quoting
another tenant's `customer_code` and `customer_data` back to the caller. They are not: that was a
disclosure only BECAUSE the caller could aim the function at a tenant that was not theirs. With
the gate, every row the loop reaches belongs to an account the caller holds `customers.manage` on,
so the message quotes the caller their own data. The messages are deliberately left alone, because
rewriting them would cost the diagnostic that dom071 wrote them for ("naming the customer, instead
of reaching an invoice") and that `gst_customer_tax_identity` PRM-08 asserts.

**2 · Gating the fourth one costs a fifth function, and the obvious implementation is wrong.**
This is why that one was proposed as debt, and the reason turned out to be sharper than expected.
`dom065`'s `trz_set_notification_config` is SECURITY DEFINER *for the express purpose* of serving a
caller who holds nothing at all on the operator's account - its own header says so - and its first
statement is

```sql
v_owner := public.trz_notification_settings_owner(p_account);
```

read BEFORE any permission check, because `v_owner` is what decides WHICH permission applies. Gate
the helper and a customer acting on its own relationship is refused by that nested read before it
can reach the `customer_editable` branch it is entitled to. That path is live in demo-api
`routes/plt.ts`, in `packages/domain/src/settingsConfig.ts` and in the admin Notifications screen,
and **it had no test coverage of any kind**, so the breakage would have been silent.

dom115 stops laundering an authorisation decision through a disclosure function: the write path
reads `tenant_config` directly, because what it needs is an authorisation INPUT it never returns to
the caller, and the shared helper carries the strict bar for the read surfaces that do hand the
value out. The rejected alternative was widening the helper's bar to also accept any customer of
the account, which would have made one disclosure function the union of two unrelated entitlements
in order to keep one caller working.

`migrations/tests/plt_definer_gates_dom115.test.sql` gives the branch its first coverage, and was
proved against the obvious implementation: fifteen assertions report ok and then DGC-01 does not
merely fail, it ABORTS, with the customer being told it needs a permission on an operator it has
no seat on in order to change its own notification preference.

## The ceiling: 7, then 3, and 0 in sight

It was pinned at 7 for the length of PR #65 - the honest measurement on the tree the census was
built on - because pinning 0 would have made the gate red on its own base, and a gate that is red
on arrival is a gate that gets switched off. That is this repository's stated failure mode for
`rls-coverage-audit` check c, which had to be taken from 249 to 191 on this same day for the same
reason.

Then **7 -> 3 -> 0**, over three merges, every step measured by the check itself on the tree in
front of it and never computed by subtraction: 7 before either fix, 3 with dom115 alone on a tree
without dom114, and 0 with both. So `RLS_CEIL_UNGATED_DEFINER` is now an assertion at zero rather
than a ceiling over debt, the second of step 4b's six checks to get there after RLS_DISABLED. It
may never be raised: an eighth ungated definer function fails the run and is named in the log,
which is the whole reason the census was built as a gate rather than read a third time by hand.

## Validation of the check itself

Proven both ways, which is this repository's standard. Full measurements, with the SQL to
reproduce them, are in `scripts/rls-coverage-audit.sql`'s SELF-TEST block, item (g):

- **baseline** on the migrated clean room: 7 domestic, 91 platform
- **a planted ungated definer function** granted to `authenticated` takes it to **8**, names
  itself in the log, and **fails the run**
- **a planted definer function that calls `trz_require_any`** does not move it: **7**
- **dom114 applied** takes it to **4**, and exactly its three targets drop out
- **the harness blanket grant applied** raises `DEFINER_CENSUS_UNMEASURABLE` to 44, which is
  pinned at 0, so the gate refuses the inflated number instead of reporting it
- **no `authenticated` role** raises it too, rather than aborting the file: the name form of
  `has_function_privilege` errors, which would have taken checks a..e down on a database where
  they work, so check f resolves the role to an OID once and reports its absence as a reason the
  census is empty

The detector was also wrong twice before it was right, and both corrections are recorded in the
check's own header because both are the kind of mistake that would have got it switched off:

- **A direct-mention rule over four named gate helpers reported 14 findings where 7 is right**,
  and six of the seven extra were correctly-gated functions. The brief's own list of signals
  (`trz_require_any`, `trz_has_any`, `trz_may_see`, `auth.uid()`) is incomplete on this
  repository: `trz_account_invitations` gates through `trz_require_membership_admin` and
  `portal_carriers` scopes through `portal_customer_relationships()`. The check walks the call
  graph to `auth.uid()` instead, and has no list of helper names to keep up to date.
- **A version that read the migration files reported eight**, because dom097 makes
  `seed_default_supplier_identity` invoker with `alter function ... security invoker` and never
  re-defines it, so the last `create or replace` in the set still says `security definer`. The
  files know who wrote a function; only `pg_proc` knows what it currently is.

## Related

- `docs/SEC-finding-missing-grants.md` - the same audit, check e, and the same platform/domestic split
- `docs/SEC-finding-env-tolerated-security-gap.md` - how `ai_token_usage` came to sit in every clean room with RLS off
- `apps/web/supabase/migrations/20260823200005_dom113_role_isolation_money_and_credentials.sql` - the first of the four, found by accident
- `apps/web/supabase/migrations/20260823200006_dom114_definer_function_tenant_gates.sql` - the next three, found by hand, and the request for this census
- `scripts/domestic-function-names.py` - where the domestic/platform split comes from, and the three in-database substitutes that were measured and rejected
