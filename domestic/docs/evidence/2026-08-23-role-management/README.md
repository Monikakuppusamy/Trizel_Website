# Evidence · role management and invitations · 23 August 2026

TRZ-ROL (wave 7), `AT-PLT-013`. TRZ-PLT made the five domestic roles real platform roles with real
permissions and then wrote, in its own evidence index, that **role management and invites were the
thing its screens did not show**. This folder is that half: the surface where Broekman puts their
own people into their own seats, without an engineer, in order to run their own UAT.

Each screenshot is paired with the Postgres rows behind it.

**How these were produced.** Working database `trizel_cleanroom_142815`, built from empty by
`scripts/cleanroom-verify.sh` (Supabase shim → 493 platform migrations → 48 SVaaN migrations →
grant bridge → makerkit helpers → `scripts/seed-demo.sql`). Demo API on port 8801
(`packages/demo-api/routes/rol.ts`), administration harness on 5276
(`packages/ui-harness/vite.admin.config.ts`, one added proxy line). Every screen ran as an
authenticated session with RLS in force — never service-role.

**Reproduce:**

```bash
bash domestic/scripts/cleanroom-verify.sh                       # verdict + a seeded database
TRIZEL_DEMO_MODE=1 TRIZEL_TEST_DB=<db> PORT=8801 npx tsx packages/demo-api/server.ts
TRIZEL_PLT_API=http://127.0.0.1:8801 npx vite --config packages/ui-harness/vite.admin.config.ts
# http://localhost:5276/admin.html  →  People
```

**Seats:** `deepa/board` (management), `raghav/ledger` (accounts), `ravi/pickup` (driver),
`bala/route` and `nithya/dock` (the two hires this lane owns and may re-seat).

> A rendering note, so nobody reads it as a defect: the full-page captures below show the sticky
> header a second time part-way down. That is Playwright's `fullPage` screenshot interacting with
> `position: sticky`, not something the page does in a browser.

---

## What the platform already gave, and what had to be built

Nothing here is a second membership system. The row a person holds is
`public.accounts_memberships`, the invitation is `public.invitations`, the acceptance is
`public.accept_invitation`, and the hierarchy comparison is the platform's own
`has_more_elevated_role` / `has_same_role_hierarchy_level`. What was added is the part the platform
does not have: **a check on the role being granted**, and a screen that can reach the five domestic
roles at all.

| Measured before this lane, on `trizel_cleanroom_142815` | |
|---|---|
| `roles-data-provider.tsx`, the platform's own member UI, for an `lsp` account | offers `owner · lsp_account_manager · lsp_owner · lsp_operations_manager · lsp_billing_specialist · lsp_viewer · customer` — **none of the five domestic roles**, so no screen in the product could seat a driver, an airport hand, a delivery hand, an accounts seat or a management seat |
| `select count(*) from pg_policies where tablename='accounts_memberships' and cmd='UPDATE'` | **0** — an `UPDATE` by `authenticated` therefore matches no row and reports `UPDATE 0`, **silently** |
| `select count(*) from pg_policies where tablename='invitations' and cmd='INSERT'` | **0** — dropped by `20260107093634_secure-invitations-function.sql`, which moved the whole invite gate into a server action |
| `can_action_account_member` | takes `(account, target_user)`. There is nowhere to pass the role being granted |

---

## 01 · Twelve seats, and what this one may do about each · `01-seats-as-management.png`

The directory, signed in as `deepa/board`. Each row carries the seat, its hierarchy level, the
handset persona the role projects to, its permission count, and whether **this** caller may change
it — the last of which is `public.can_action_account_member`, the platform's own function, asked per
row rather than guessed by the screen. `demo.owner` reads *Account owner*, `Deepa Krishnan` reads
*This is you*, and the four seats at levels 11-14 read *Out of your range*.

| Behind it | Value |
|---|---|
| `select count(*) from public.accounts_memberships where account_id=<broekman>` | 12 |
| seats management may action | 6 of 12 (`raghav`, `bala`, `ravi`, `anita`, `nithya`, `suresh`) |
| `select count(*) from public.trz_persona_role_drift()` | 0 |

The second table on the page is **every one of the 25 platform roles with this seat's own verdict
and the reason**, not just the five it may use. A picker that lists only what you can do teaches
nobody why the rest is missing, and "why can't I make him an ops manager" is the first question a
client asks. The verdicts come from `public.trz_role_grant_refusal`, which is the same function the
write path calls — so the screen cannot offer something the write would refuse.

**Two facts the table states rather than hides:**

- **`lsp_operations_manager` is a domestic role management cannot hand out.** Migration 061 put
  `lsp_management` at hierarchy 16 and the ops desk at 13, so the ops desk out-ranks management.
  The client's brief §21 describes management as the senior seat. That is a real disagreement
  between the brief and the hierarchy, it is visible on the screen, and it is a founder decision,
  not something this lane changed underneath one.
- **Six roles are refused for a different reason entirely** — see 02.

## 02 · The seat picker, and the roles it will not offer · `02-seat-picker-open.png`

Twenty-five options, **five enabled**: Broekman Management, Broekman Accounts, Driver, Airport Team,
Delivery Team. Every other option is disabled and carries its reason on hover.

`select count(*) filter (where assignable) from public.trz_assignable_roles(<broekman>)` → **5 of 25**
(it was **11 of 25** before the outside-party rule below).

**The six that matter, and why this lane closed them.** TRZ-VEN routed a finding here rather than
patching it under its own atomic: a seat holding the platform role `customer` reads the entire buy
side, because `20250708232001_add_customer_role_permissions.sql` grants `('customer','vendors.view')`
and every cost policy in migration 064 accepts `vendors.view`. Verified here, and it is **four
roles, not one**:

```
shipper_account_manager (19) · shipper_procurement_manager (20)
shipper_operations_coordinator (21) · customer (24)
```

It is not a live leak: no portal principal holds a membership on the operator's account at all
(ADR-013 — a customer principal holds `owner` on its OWN account), so nothing sits in that seat
today. The data layout is covering for the model. What made it this lane's problem is that the seat
was **one invite away from this screen** — `customer` is level 24 and every desk role out-ranks it,
so before this the hierarchy predicate answered "yes, go ahead".

`public.trz_role_grant_refusal` now refuses every outside-party role **before** the hierarchy
question, on the role-change path and the invite path, **for every caller including the account
owner** (`VEN-07/08`: an owner out-ranks `customer`, and is refused anyway). The set is not a new
list — it is the same set migration 061's `AT-COM-017` apply-time guard names, and `VEN-03` asserts
the two agree so they cannot drift.

| Behind it | Value |
|---|---|
| `select permission from role_permissions where role='customer'` | `analytics.view · rate_cards.view · vendors.view` |
| enabled options in the picker | `lsp_management · lsp_accounts · lsp_driver · lsp_airport_staff · lsp_delivery_staff` |
| `trz_role_grant_refusal(<broekman>,'customer')` | *"You cannot seat anybody as 'customer' on this account: that role belongs to a party OUTSIDE the logistics operator…"* |

**The root fix is not taken here, and the measurement for it is written down** (`VEN-09`, and the
header of `dom081`): dropping `vendors.view` from migration 064's cost gates would remove cost
visibility from exactly `member` (2), `shipper_operations_coordinator` (21) and `customer` (24), and
from no other role — all nine roles that should see cost hold `costs.view` / `vendors.manage` /
`partners.manage` and keep it. The blast radius **is** the defect. It is left as a named follow-up
because those five policies are `AT-PLT-014`'s contract and four other suites assert against them.

## 03 · A seat change, actually landing · `03-seat-changed.png`

`Bala Subramanian`, `lsp_driver` → `lsp_delivery_staff`, through
`public.trz_set_member_role`. The banner reads the change back including the handset, because the
handset is the part the person will actually notice.

| Behind it | Value |
|---|---|
| `select account_role from accounts_memberships where user_id=<bala>` | `lsp_delivery_staff` (level 27) |
| `select persona from field_personas where demo_username='bala'` | `delivery` — **moved with the role** |
| `select * from trz_membership_audit order by id desc limit 1` | `120 · role_changed · lsp_driver → lsp_delivery_staff · actor deepa@svaan.local` |
| `select count(*) from public.trz_persona_role_drift()` | **0** |

That last row is the point of the persona column. Migration 062 made `field_personas` a projection
of the platform role and put a trigger on it that refuses a contradiction. A role change that left
the persona behind would manufacture, on every single use, exactly the drift that migration's census
exists to detect. `PSN-01/02/03` assert it.

> The fixture was put back afterwards, through the same path (`lsp_delivery_staff → lsp_driver`), so
> the database matches what `scripts/seed-demo-rol.sql` leaves. `bala` and `nithya` are the only two
> seats this lane may re-seat; see ROLE MUTATION OWNERSHIP in `scripts/seed-demo.sql`.

## 04 · An invitation, and the link nobody emails · `04-invitation-created.png`

`uat.newhire@svaan.local` invited as **Delivery Team**. The invitation row is the PLATFORM's, with
the platform's token scheme and its 7-day expiry, so `public.accept_invitation` consumes it
unchanged and the invitee lands in `accounts_memberships` by the platform's own route.

| Behind it | Value |
|---|---|
| `select id, email, role, expires_at from public.invitations` | `57 · uat.newhire@svaan.local · lsp_delivery_staff · 2026-08-30` |
| `select action, to_role, actor_email from trz_membership_audit order by id desc limit 1` | `invited · lsp_delivery_staff · deepa@svaan.local` |
| the token, in `trz_account_invitations` | **not returned** — a directory is not a place to leave credentials lying. It comes back once, from the call that creates it |

**No mail leaves this build** (`nerv/SESSIONS.md` rule 7), so the screen shows the join link once
and says so. A screen that creates a credential it will not show has created nothing usable.

The end-to-end claim — that an invited person lands in the *named* seat — is proved in code rather
than by a screenshot, because acceptance happens as the invitee, who has no demo session:
`INV-11/12/13` call `public.accept_invitation` and assert the new membership is
`lsp_airport_staff` and that the token is consumed, and the vitest suite does the same over HTTP.

## 05 · The same system, as a driver · `05-driver-cannot-reach-people.png`

Signed in as `ravi/pickup`. The **People** tab is disabled and says why on hover: *"Your role does
not hold members.manage or roles.manage"*.

**The disabling is a courtesy. The server refuses independently:**

```
$ curl -H 'authorization: Bearer <ravi>' localhost:8801/rol/members
{"error":"forbidden","message":"You need one of members.manage, roles.manage on this account to see who holds which seat."}

$ curl -H 'authorization: Bearer <ravi>' localhost:8801/rol/invitations
{"error":"forbidden","message":"You need one of members.manage, roles.manage on this account to read the outstanding invitations."}

$ curl -X POST -d '{"user_id":"…","role":"owner"}' localhost:8801/rol/members/role
{"error":"forbidden","message":"You need one of members.manage, roles.manage on this account to change a member's role."}
```

**And the database refuses independently of the server.** That is the assertion migration 061's own
comment demands — *"a field handset must never be able to change anybody's membership"* — and a
route returning 403 proves it about the route. `rol_membership_authority.test.sql` asks Postgres
directly, as the driver's own authenticated session, with no route in the way:

| As `ravi` (`lsp_driver`, 2 permissions), RLS in force | Result |
|---|---|
| `select * from trz_account_members(<broekman>)` | `42501` naming `members.manage, roles.manage` |
| `select * from trz_assignable_roles(<broekman>)` | `42501` |
| `select * from trz_set_member_role(…, 'lsp_management')` — his own row | `42501` |
| `select * from trz_invite_member(…)` | `42501` naming `invites.manage` |
| `update accounts_memberships set account_role='owner'` | **0 rows** — there is no UPDATE policy for anybody |
| `insert into accounts_memberships …` | `new row violates row-level security policy` |
| `select count(*) from trz_membership_audit` | **0** (management sees 70+, so the zero is a refusal and not an empty table) |
| `select count(*) from accounts_memberships` | **12** — he is not locked out; the refusals are about *changing* |

The same matrix runs for `anita` (airport) and `suresh` (delivery), and for `raghav` (accounts) —
which is worth stating, because accounts is the one desk role a reader would guess administers
people. It does not: invoicing is not administration.

---

## What these screens do NOT show

- **Ownership transfer.** `owner` is refused by this path outright, for the primary owner too. The
  platform moves it with `public.transfer_team_account_ownership` behind a one-time code, and
  putting a second `owner`-role holder on an account through a role change would bypass all of that.
- **A customer administering their own account.** `trz_role_grant_refusal` refuses outside-party
  roles on this surface unconditionally. If a customer-side member screen is ever built it gets its
  own function with its own rule; it does not get this one widened.
- **Self-service leave.** A field seat *can* delete its own membership — the platform's
  `accounts_memberships_delete` policy is `user_id = auth.uid() OR can_action_account_member(...)`,
  and the first clause is Makerkit's "leave team". It is not an escalation, but it is a membership
  change from a handset. Recorded as `SELF-01`, together with a defect underneath it: that policy
  calls a **raising** function inside an `OR` in a `USING` clause, so the same delete of the same row
  by the same session succeeds or dies depending on whether the caller's own predicate is leakproof
  enough to be pushed below the security barrier (`SELF-02/03`).
