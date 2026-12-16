# ADR-021 · Portal grants replace guest seats

**Status** PROPOSED. Sai decides it, after his review. Monika (accountable) agreed the proposed answer to each of D1 to
D6 on 15 Nov 2026 (section 6). (Numbered ADR-021: ADR-020 is reserved.)
**Part 1 is built**: migration `dom182` (the table, named `trz_portal_grants` so that the containment census does not
take it for a `portal_*` customer projection), its functions, the backfill, and
`domestic/migrations/tests/plt_portal_grants.test.sql`. An independent review on 16 Nov found two defects in it (a guest
seat counted as working for a company; host and guest going stale when a relationship is re-pointed) and three
hardening gaps, all fixed before it was committed, and one Part 3 question (D8). Sai's review on 16 Nov changed three
things (section 3): a re-pointed relationship now revokes its grants instead of carrying them to the new company; a
`shipper_*` seat no longer counts as working for an LSP left typed `shipper`; and revoke answers one plain refusal.
Sai's second read of `1011285a` (16 Nov) changed six more:
- a guest vendor seat may no longer re-point, change the status of, insert or delete the shipper's vendor relationships,
  nor rewrite another vendor's row; it may still complete its own profile (section 3, "Vendor relationships");
- an LSP that has only partners so far also counts as an LSP for the `shipper_*` rule;
- revoke decides who is asking before it locks the row;
- the backfill reads its relationships `FOR SHARE`;
- the follow triggers name no columns, so a re-point made by another trigger is seen;
- a grant is unique per relationship, person **and the two companies**, so a person whose relationship was re-pointed
  can be granted again on the new companies.

Sai's third read (17 Nov) changed three more:
- removing a guest seat from the host, or changing its role away from the guest role, revokes that person's grant of
  that kind on that host (section 3, "A grant follows the seat");
- the vendor relationship rule counts a **guest seat**, not dom150's outside party, so the shipper's own `shipper_*`
  staff are not treated as guests;
- the vendor relationship guard acts only for a signed-in session (`current_user`), so definer functions such as
  `merge_vendor_rate_cards_to_lsp` are not refused.

Parts 2 to 4 are not built.
**Follows** ADR-013 (the customer principal), dom141 (TRZ-318, per-family role ladders) and dom150 (outside-party
containment). **Waits on, in part,** TRZ-174 (issue #188, open, Sai's lane), whose database rule this task has to extend.

## 1 · What is true today

The platform seats an outside party **on the inviting company's own account**, as a row in
`public.accounts_memberships`. There are four guest roles, all of them plain strings in app code, with no enum:

| Guest | Seated on | Written by |
|-------|-----------|------------|
| `customer` | the LSP's account | `inviteCustomerAction` → `add_invitations_to_account` → `accept_invitation` (`customer-actions.ts:292`); `accept_received_customer_invitation` (migration `20260331000002`) |
| `vendor` (a provider: an LSP serving a shipper) | the **shipper's** account | `inviteVendorAction`, a direct `invitations` insert with the admin client (`vendor-actions.ts:258`); `accept_received_vendor_invitation` (`20260331000002`) |
| `partner` | the LSP's account | `accept_partner_invitation` (dom175, line 83) |
| `subcontractor` | the LSP's account | no app code writes it today (no invite route exists) |

The relationship each seat stands for is already recorded on its own:
- `customer_relationships` (LSP ↔ customer account);
- `vendor_relationships` (shipper ↔ vendor account);
- `partner_relationships`;
- `subcontractor_relationships`.

The membership is a second copy of that fact. It is the copy that RLS and the app actually read.

**Measured on the local database (15 Nov):** 5 `customer` seats on `lsp` accounts and 1 `vendor` seat on a `shipper`
account. None of them is on the person's own account. A real database has not been counted (section 7, D6).

**What the seat is used for:**
- **Access:** `has_role_on_account` is true for any role. dom150 already contains these seats on the domestic tables, but
  on the platform tables the seat is how a guest reaches its data. A rough grep finds a guest-role test
  (`account_role = '<role>'` or `has_role_on_account(…, '<role>')`) in platform migration files: 17 for `vendor`
  (rate card submission, vendor PO and shipment visibility, notifications), 7 for `customer`, 4 for `partner` and 1
  for `subcontractor`, some of them the same file. Part 2 starts with an exact census of the live policies and
  functions, not this count.
- **Entering `/home/[account]`:** `loadTeamWorkspace` → `team_account_workspace` returns the account only to a member.
- **Choosing the guest's UI:** `get-account-membership-role.ts:25` is the single read behind `checkIsCustomer`,
  `checkIsVendor`, `checkIsPartner` and `checkIsSubcontractor`. Those pick the sidebar
  (`team-account-navigation-enhanced.config.tsx:486`), the dashboard (`page.tsx:49`), the rate-card views and the
  pricing page.
- **The team switcher.** This is why `20260331000002` added the seat to the received-invitation path.
- **Billing:** `acceptInvitationAction` calls `increaseSeats`, so a guest currently uses one of the host's paid seats.
- **Members screen:** guests appear in the host's member list and in `getMembersCount`.

**The risk the seat carries.** The guest roles hold permissions that are correct on the guest's own account and wrong on
the host's: `customer` holds `invoices.approve` and `rate_cards.approve`, and `vendor` holds `settings.manage` and
`rate_cards.create`. dom135, dom141 and dom150 each fenced one consequence of this. This ADR removes the cause.

## 2 · The decision

A guest holds **no membership on the host's account**. It holds a **portal grant** on the relationship. The grant
gives exactly what the guest's portal reads, and no team role. The relationship row stays the source of truth for
whether the two companies work together. The grant says which **person** may act on it.

## 3 · The grant record

```
public.trz_portal_grants
  id                 uuid pk
  kind               text    check in ('customer','vendor','partner','subcontractor')
  customer_relationship_id       uuid null  references customer_relationships       on delete cascade
  vendor_relationship_id         uuid null  references vendor_relationships         on delete cascade
  partner_relationship_id        uuid null  references partner_relationships        on delete cascade
  subcontractor_relationship_id  uuid null  references subcontractor_relationships  on delete cascade
  account_id         uuid not null references accounts   -- the HOST: the provider whose data is read (LSP, or shipper for vendor)
  guest_account_id   uuid not null references accounts   -- the guest company's OWN account
  user_id            uuid not null references auth.users -- the person
  status             text not null default 'active' check in ('active','revoked')
  granted_by, granted_at, revoked_by, revoked_at
  unique (<relationship>, user_id, account_id, guest_account_id)   -- one partial unique index per relationship column
  unique (<relationship>, user_id) where status = 'active'         -- at most one active grant per relationship and person
  check: exactly one relationship column is set, and it matches kind
  check: account_id <> guest_account_id   (ADR-013 §2.1: a self-referential relationship is never a portal; unconditional)
```

The host column is named `account_id`, not `host_account_id`, because the domestic isolation convention keys every
tenant table on `account_id` (`isolation-convention.md` section 1), and the dom150 containment policy and its census
read that column.

- **Four typed foreign keys, not one polymorphic id.** The database keeps referential integrity, and deleting a
  relationship removes its grants.
- **`account_id` and `guest_account_id` are copied from the relationship by a trigger when the grant is written,**
  never taken from the caller. Policies can then key on them without a join.
- **The person must work for the guest company.** An active grant requires the user to own `guest_account_id`, or to
  hold a seat there in a role **inside** its family (dom141 `trz_outside_role_on_account`); a guest seat on the guest
  company does not count. A `shipper_*` seat counts only on a company that is not an LSP: never for a vendor or
  subcontractor grant (their guest is an LSP), and never on a company that acts as an LSP anywhere, because
  `create_team_account` leaves an LSP typed `shipper` by default and dom141 then reads a `shipper_*` seat there as inside
  (Sai's review, 16 Nov). This is checked by the trigger on **every insert**, whichever path writes it, and again at
  read time by the helper below, so removing someone from their own company also ends their portal access. (Built first
  as "any membership"; the independent review on 16 Nov showed that a person seated as a vendor or subcontractor on
  another firm would then be that firm's person.)
- **A grant never changes what it is, or where it points.** Kind, relationship and person are fixed once written, and
  so are the host and guest it was written for. When a relationship row is re-pointed at another host or guest company
  (the LSP merge does this to vendor relationships, and relationship managers may through RLS), a trigger on the
  relationship table **revokes** its grants; they keep naming the companies they were written for. A grant is never
  carried to the new company: Sai's review showed that carrying it let a guest move its grant to another account by
  re-pointing the vendor relationship it hangs on. The people of the new company are granted on their own, the same
  person included: the unique key carries the two companies, so the revoked row does not block a new grant on the same
  relationship (`merge_vendor_rate_cards_to_lsp` moves a vendor from its personal account to its own LSP). No re-point
  is refused because of a grant (a partner re-pointed at a user with no personal account included). The follow triggers
  fire on every update and decide on the final row, so a re-point made by a `BEFORE` trigger
  (`validate_vendor_relationship`, on any update of a vendor relationship whose vendor is a personal account) is seen too.
- **Vendor relationships (Sai's second read, 16 Nov).**
  - **Today:** `vendor_relationships_shipper_all` lets any member of the shipper write every vendor relationship
    there. A guest vendor seat could therefore re-point one, change its status, insert or delete one, or rewrite
    another vendor's row.
  - **The rule now, for a caller who holds a guest seat on the shipper** (`trz_guest_seat_accounts`: a seat in the
    `customer`, `vendor`, `partner` or `subcontractor` role):
    - inserts and deletes are refused;
    - it may update only its own vendor row (the vendor account is one it works for);
    - on that row, only the profile columns the vendor onboarding and profile screens write.
  - **Why not "staff only":** those two screens complete the vendor's own row through the guest seat with the
    signed-in client, and would break.
  - **Why a guest seat and not dom150's outside party:** `trz_outside_party_role` counts every `shipper_*` role as
    outside on any account, and on a shipper those are its own staff (`shipper_procurement_manager` and
    `shipper_account_manager` hold `vendors.manage`). Keyed on outside parties, their status updates changed no row and
    their inserts and deletes were refused (Sai's third read, 17 Nov).
  - **Unaffected:** the shipper's own staff, the service role, the admin client, and definer functions: the guard reads
    `current_user`, as dom174 does, so `merge_vendor_rate_cards_to_lsp` still moves a vendor to its own LSP.
- **A grant follows the seat (Sai's third read, 17 Nov).** Until Part 4 the host manages a guest through its seat. When
  a seat in a guest role is deleted, or its role changes away from that role, a trigger on `accounts_memberships`
  revokes that person's active grants of that kind on that host, with the remover as `revoked_by`.
- **Who writes the table:**
  - `trz_issue_portal_grant` (service_role; Part 3's accept flows) and `trz_backfill_portal_grants` (service_role;
    run by the migration) insert grants;
  - `trz_revoke_portal_grant`, the relationship triggers and the seat trigger revoke them;
  - all of them are SECURITY DEFINER and check who is calling in their own body, or run only as triggers (CLAUDE.md
    safe pattern): `trz_issue_portal_grant` and `trz_backfill_portal_grants` refuse an API session (anon,
    authenticated) and admit service_role and owner sessions; Part 3 widens the issue check on purpose for the accept
    flows;
  - `authenticated` has no INSERT, UPDATE or DELETE on the table, and `revoke truncate` as for domestic tables.
- **RLS:**
  - the person reads their own grants;
  - host staff holding `members.manage` read and revoke grants on their account, **except on a shipper**: there every
    `shipper_*` seat counts as outside (dom150), so a `shipper_*` seat holding `members.manage` can neither read nor
    revoke the vendor grants and only the primary owner can (D10 below; `plt_portal_grants.test.sql` SHP-01 to SHP-04);
  - revoke answers one plain `not permitted` to anyone it turns away, and to a grant id that does not exist, so the
    answer says nothing about which grants exist. It decides who is asking before it locks the row, so a refused caller
    never waits on a busy grant (`scripts/portal-grant-lock-order.sh`, clean room step 6d).

**One helper replaces the seat in every policy:**

```
public.has_portal_grant(host_account uuid, kind text) returns boolean   -- stable, security definer, search_path ''
  -- true when the caller holds an active grant of that kind on host_account AND still holds a seat on that grant's guest account
```

Platform policies that today read `has_role_on_account(x, 'vendor')` (or test `account_role = 'vendor'`) read
`has_portal_grant(x, 'vendor')` instead. The same goes for customer, partner and subcontractor.

## 4 · What changes, in delivery order

Each part is its own pull request carrying `(part of TRZ-319)` and `Refs #362`. Only the last says `Closes #362`.

**Part 1 · The grant record and the backfill. Nothing reads it yet, so nothing changes for users.**
- Create the table, its triggers, policies and helper, plus `trz_issue_portal_grant` and `trz_revoke_portal_grant`.
- Backfill: for every guest-role membership on an account the user does not own, find the matching relationship and
  insert a grant. Memberships are **not** removed.
- Seats with no matching relationship are listed in a report table for a decision, never guessed (D6).
- Isolation tests: a grant reads only its own host; a revoked grant reads nothing; a grant held by someone no longer on
  the guest account reads nothing; a grant cannot be pointed at another host.

**Part 2 · Readers move to the grant. Users see no change, because the seat and the grant still agree.**
- SQL: rewrite every platform policy and function that keys on a guest role, so it calls `has_portal_grant` instead.
  `team_account_workspace` and the account switcher list hosts the user holds a grant on, marked as portal access.
- App:
  - `get-account-membership-role.ts` becomes `getAccountAccess`, answering `{ kind: 'member', role }` or
    `{ kind: 'portal', grant: 'customer' | 'vendor' | 'partner' | 'subcontractor', relationshipId }`;
  - the four `check*` helpers, the sidebar choice, the dashboard choice and the rate-card branches read it;
  - the direct `.eq('account_role', …)` reads listed in the inventory are changed one by one.

**Part 3 · Creation paths write grants, not seats.**
- Customer and vendor invitations, `accept_invitation` for a guest role, `accept_partner_invitation`, and both
  received-invitation functions issue a grant and **no** membership.
- `increaseSeats` is no longer called for a guest (D4).
- The members screen stops showing guests and gains a "Portal access" list with revoke.

**Part 4 · Remove the seats, and refuse them for good (`Closes #362`).**
- Delete every guest-role membership on an account the user does not own, after the Part 1 report has been settled on
  the real database.
- Extend TRZ-174's trigger from `customer` to all four guest roles, keyed on ownership of the account, not on
  `account_type` (CR-42).
- dom150's containment then becomes a second line of defence rather than the only one; leave it in place.
- The isolation suite (`sec_outside_party_seat`, `dom_web_seat_census` assertion 5) passes with the seats gone.

## 5 · What does not change

- The relationship tables, their codes and their life cycle.
- ADR-013's domestic portal. It never used a seat, and `portal_customer_relationships()` can later read the grant
  instead of "any role on the customer account" (D1).
- The shipper's own staff roles (`shipper_*`). App code never seats them as guests (they are a shipper account's own
  seats), so they are outside TRZ-319. dom141 already treats them as outside only on `lsp` accounts.

## 6 · Proposed answers (the proposal column of 15 Nov 2026, accepted as written; the ADR stays PROPOSED)

**Three more decisions are open.**
- **D10, before Part 3 (Sai's second read, 16 Nov).** Who may see and revoke the vendor grants on a shipper? Today a
  `shipper_admin` holding `members.manage` cannot. The grant table's containment policy and revoke's outside-party
  check count every `shipper_*` seat as outside on every account (dom150), so the shipper's own administrator is
  refused on their own shipper. It fails closed, so nothing leaks, but someone must be able to manage these grants
  before Part 3 makes them the only access. To decide with Sai.
  It waits for Part 3 rather than taking `trz_guest_seat_accounts` now: the read side is the grant table's dom150
  containment policy, whose exact shape `sec_outside_party_seat` REG-03 pins for every tenant table, so changing it
  changes the isolation convention, not just this table.
- **D7, for Part 2.** Should a relationship that is no longer active (`suspended`, `inactive`, `terminated`) close the
  portal? `has_portal_grant` does not read the relationship's status in Part 1. A seat works whatever that status today,
  and Part 2 must not change what a guest sees while it swaps the mechanism.
- **D8, for Part 3.** `trz_issue_portal_grant` re-activates a revoked grant. That is right for the grantee coming back,
  but once Part 3 calls it from the accept flows, accepting an old invitation would silently undo a revocation made by
  the host. Proposal: re-activate only a grant the grantee revoked themself, and refuse one the host revoked unless the
  caller asks for it explicitly (a fresh invitation from the host). Raised by the independent review on 16 Nov.

| # | Question | Proposal |
|---|----------|----------|
| D1 | Is a grant held by a **person** or by the **guest company** as a whole? | **Person** (`user_id`), and only while that person still holds a seat on the guest's own account. Today's seat is per person, revoking one person must not cut off the whole company, and it keeps "who approved this rate card" answerable. ADR-013's domestic portal is company-wide; it can stay that way, or move to per-person grants later |
| D2 | Are **vendors** (providers seated on shipper accounts) in scope? This is the largest part: the InAudit vendor portal, rate card submission and PO/shipment visibility all run through it | **Yes.** The issue names "providers", and `vendor` carries `settings.manage` on the shipper's account, which is the risk this task exists to remove |
| D3 | TRZ-174 (#188, open, Sai's lane) is the rule Part 4 extends. Build it here for all four roles, or wait for #188 to land the customer half? | Coordinate with Sai. Simplest: #188 lands the customer trigger, and Part 4 extends it. Parts 1 to 3 do not wait on it |
| D4 | Should a guest still use one of the host's **paid seats**? | **No.** A grant is not a team seat. It is a billing change, so it needs a product decision |
| D5 | One pull request or four? | **Four**, as in section 4. Each part leaves the product working, and only Part 4 removes anything |
| D6 | What happens to existing seats that match **no relationship**? | List them from the **real** dev and production databases before Part 4, and decide row by row (the TRZ-174 rule: "any found are listed for a decision before the migration is applied there") |

## 7 · Human steps (needs:human-step)

- D1 to D6 above.
- Counting guest seats on the hosted dev and production databases. This needs an account with access, which the agent
  does not have.
- Each part's sign-off in the product. The checks are: a customer, a vendor and a partner each still reach their portal
  after the part lands, and an LSP team member no longer sees guests among their seats after Part 3.
