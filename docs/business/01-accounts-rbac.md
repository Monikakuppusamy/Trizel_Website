# Accounts, Relationships & Access Control (RBAC)

Who exists on the platform, how they connect to each other, and **who can do what**. Every other
business module (rate cards, invoices, shipments, POs, billing) builds on the model described here.

**Last reviewed:** 2026-11-26 (TRZ-530, TRZ-531: LSP pages and shipper pages refuse every other kind of account on the server, §7; #433: an invitation opened by another signed-in address says so and offers to switch account; before that 2026-11-25 #429: a customer invitation lasts 7 days on the list, the in-app card and the link, and an expired link says so on `/join`; invoice decisions need `invoices.approve`, enforced in the database; before that 2026-11-25 invoice decisions need `invoices.approve`, enforced in the database; before that 2026-11-24 TRZ-314: withdrawing a PO assignment needs `purchase_orders.manage` on the shipper account, and linking a shipment to an LSP needs a role on the acting account; before that 2026-11-23 TRZ-526: LSP Web's coming-soon pages, links and unbuilt controls are removed, section 7; before that 2026-11-17 TRZ-319 Part 1: portal grants recorded beside guest seats, `dom182`, nothing reads them yet; a guest vendor seat may edit only its own vendor profile on the shipper; removing a guest seat ends its grant; before that 2026-11-13 TRZ-314: the custom-role actions run as the signed-in user and need `roles.manage` on the account; their hierarchy check is defence in depth; before that 2026-11-11 TRZ-318: one role ladder per tenant family, `trz_role_rank`, `dom141`; a role change on an outside seat keeps the old comparison; the rule holds fully on accounts typed `lsp`; before that 2026-11-02 TRZ-316: sign-up is by invitation only, enforced by the `before_user_created` hook, `dom137`, and by `/auth/sign-up`; before that TRZ-032: team invitations, the invite token is a credential, the invite link signs in only a new address, and a role change on an invitation or a member follows the hierarchy; password reset and business claim no longer create a sign-in for an address the request names; before that 2026-10-18 TRZ-203: filing (INSERT) a POD photo document needs `shipments.deliver` or `documents.generate`; TRZ-202: the outbox send pass calls a channel adapter only for a dispatch its session can update; before that TRZ-201: the demo API's field and ops command handlers count the rows their UPDATEs change; before that TRZ-180: the photo-upload route counts the rows its staging writes change; before that the same gates on the reporting projection, the numbering series and the staging tables; TRZ-195: CR-36 narrows who may add or remove a charge or cost line, and TRZ-179: database write gates on the LSP domestic tables)

> **Source of truth:** roles and permissions are seeded in `apps/web/supabase/migrations/`.
> The exact grants below were compiled from those migrations (cited inline). If you change a role
> or permission, update the seed migration **and** the two hard-coded TS lists (see §9 Gotchas).

---

## 1. Account types

Every business on the platform is a **team account** with an `account_type` of one of two values
(a CHECK-constrained text column on `accounts`, *not* an enum):

| Type | Who they are | What they own / do |
|------|--------------|--------------------|
| **`shipper`** | Importers, exporters, freight forwarders who **receive and pay** freight invoices (e.g. **Lovisa**). | Vendor relationships, negotiated rate cards, invoices to audit, shipments, purchase orders. |
| **`lsp`** | Logistics Service Providers / forwarders who **issue** invoices and provide freight services (e.g. **CEVA/DSV**). | Customer relationships, partner relationships, rate cards they submit/assign, their LSP profile. |

**Personal accounts** also exist (one per user, created automatically on signup) but are a MakerKit
internal construct — they are not used as business entities. They have `account_type = null` and no
slug. A personal user can be *upgraded* into a shipper or LSP (see §8).

The account type drives three things: **which dashboard** a user sees, **which navigation** they get,
and **which pricing tiers** apply. See the Application doc for the routing mechanics.

---

## 2. The relationship graph

The B2B value of Trizel is the graph connecting shippers and LSPs. Three tables model it (they live
only in migrations — see the Database doc):

```
   ┌──────────────┐     vendor_relationships      ┌──────────────┐
   │              │  shipper_account_id ─────────▶│              │
   │   SHIPPER    │     (shipper's LSP vendor)    │     LSP      │
   │  account_type│◀───────────────────────────  │ account_type │
   │  = 'shipper' │     customer_relationships    │   = 'lsp'    │
   │              │  lsp_account_id  ────────────▶│              │
   └──────────────┘   (LSP's shipper customer)    └──────┬───────┘
                                                          │ partner_relationships
                                                          │ primary_lsp_account_id
                                                          ▼
                                                   ┌──────────────┐
                                                   │  PARTNER LSP │  (sub-LSP / subcontractor,
                                                   │  (a user)    │   carries markup %)
                                                   └──────────────┘
```

| Relationship | Table | Connects | Meaning |
|--------------|-------|----------|---------|
| **Vendor** | `vendor_relationships` | `shipper_account_id` → `vendor_account_id` | A shipper's LSP vendor. The shipper invites the LSP; the LSP can then submit rate cards/invoices and be assigned to shipments. |
| **Customer** | `customer_relationships` | `lsp_account_id` → `customer_account_id` | The mirror image — an LSP's shipper customer. **Auto-created** from a vendor relationship by trigger, so adding an LSP vendor makes the shipper appear in that LSP's customer list. |
| **Partner** | `partner_relationships` | `primary_lsp_account_id` → `partner_user_id` | LSP-to-LSP subcontracting. Note: keyed by **user**, not account. Carries `markup_percentage` / `markup_type` applied when the primary LSP re-assigns the partner's rate cards. |

Each relationship has a companion invitation table (`vendor_invitations`, `customer_invitations`,
`partner_invitations`) and a status (`active` / `inactive` / `pending` / `suspended` — partners use
`pending`/`active`/`suspended`/`terminated`).

**A customer invitation lasts 7 days (#429).** It is two rows: `customer_invitations`, which the LSP's Pending
Invitations list, the invitee's in-app card and `accept_received_customer_invitation` read, and the `invitations` row
behind the emailed link, which `add_invitations_to_account` gives 7 days and `invitations_update_expiry_cap` holds to
7. The first row's own default, and `resend_customer_invitation`, still give it 30 days, so Invite and Resend copy the
link's expiry onto it (`matchCustomerInvitationExpiry`). The list then shows the link's real days left, flags the last
day, and says Expired once it has passed. An expired or unknown link on `/join` shows "Invite not found or expired"
whether or not the invitee is signed in; before, a signed-out invitee got a bare 404. Invitations sent before this
change keep their 30-day date until they are resent.

**An invitation opened by someone signed in as another address (#433)** says "This invitation is for another address",
names the address that is signed in, and offers **Sign in with a different account**: it signs out, then sends the
person to sign-in and back to the same invitation. It does not show the address the invitation was sent to, because
holding the link does not make you its owner. Before, this case showed "Invite not found or expired", the wrong
reason. This applies to every invitation that opens on `/join` (team, customer), including the inviter opening their
own sent link.

---

## 3. Users, memberships & roles

A user belongs to a team account through **`accounts_memberships`** `(user_id, account_id, account_role)`.
A user can belong to multiple accounts with different roles. The `account_role` is the primary driver
of access; the relationship tables back it with business data.

### The role hierarchy

Roles live in the `roles` table with a **unique `hierarchy_level`** — **lower number = higher
authority**. Trizel extends MakerKit's two base roles (`owner`, `member`) with ~18 more, grouped by
band:

| Level | Role | Group | Acts as |
|------:|------|-------|---------|
| 1 | `owner` | base | Full control of the account; can transfer ownership |
| 2 | `member` | base | Read-only baseline |
| 4 | `invoice_admin` | invoice (InAudit) | Full invoice + rate-card + master-data management |
| 5 | `invoice_approver` | invoice | Approve/dispute invoices |
| 6 | `invoice_processor` | invoice | Process/validate invoices |
| 7 | `invoice_viewer` | invoice | Read-only invoices/reports |
| 8 | `partner` | partner LSP | Submit rate cards scoped to a partner relationship |
| 9 | `subcontractor` | sub-LSP | Legacy of partner (pre-rename) |
| 10 | `vendor` | vendor | LSP user acting inside a shipper account |
| 11 | `lsp_account_manager` | LSP | The de-facto **owner** of an LSP account |
| 12 | `lsp_owner` | LSP (legacy) | Kept for compatibility |
| 13 | `lsp_operations_manager` | LSP | Day-to-day operations |
| 14 | `lsp_billing_specialist` | LSP | Invoicing/billing |
| 15 | `lsp_viewer` | LSP | Read-only |
| 19 | `shipper_account_manager` | shipper | The de-facto **owner** of a shipper account |
| 20 | `shipper_procurement_manager` | shipper | Vendors, RFQs, rate-card approval |
| 21 | `shipper_operations_coordinator` | shipper | Shipments |
| 22 | `shipper_finance_controller` | shipper | Invoice approval, spend analytics |
| 23 | `shipper_auditor` | shipper | Audit + read invoices |
| 24 | `customer` | relationship | Shipper user acting inside an LSP account |

(Levels 3 and 18 are free. The domestic seats added later are `lsp_management` 16, `lsp_accounts` 17 and the
field seats `lsp_driver` 25, `lsp_airport_staff` 26, `lsp_delivery_staff` 27.) The hierarchy is enforced by SQL
helpers `has_more_elevated_role` / `has_same_role_hierarchy_level` and by `can_action_account_member` (you can
only manage members strictly below you; the primary owner can never be actioned).
**Changing a member's role** (`updateMemberRoleAction`) runs as the signed-in user through
`public.update_account_member_role` (`dom136`, TRZ-032), which applies three rules: you must hold a seat on the
account and be able to action the member, the new role must not belong to a party outside the account (`customer`,
`vendor`, `partner`, `subcontractor`, and the shipper roles on an operator's account), and it must be at or below
your own level. Before that, the action checked only the member and then wrote any role with the admin client, so
a seat with `members.manage` could grant `owner`. Now only the account's primary owner can grant `owner` (a seat
that merely holds the `owner` role cannot: `trz_owner_grant_refused`, dom135; ownership is otherwise transferred),
and `update_account_member_role` grants no outside party's role to anyone (a `customer` seat is created by the
customer invitation path, `inviteCustomerAction`, which pins that role itself; see the known residuals). The
outside-party list is `trz_outside_party_role` (dom080), asked through
`trz_outside_party_grant_refused` (dom135), which differs from the domestic desk's `trz_role_grant_refusal` in one
way: a shipper account's own `shipper_*` roles are not outside parties on a shipper account. The desk's own path
(`trz_set_member_role`, dom081) also refuses `owner`.

### One ladder per tenant family (TRZ-318)

`hierarchy_level` is one global number, but which side of the counter a role stands on depends on the account it
is held on. So every hierarchy comparison reads the role's **rank on that account**,
`public.trz_role_rank(account, role)` (migration `dom141`):

- A role **inside** the account's family keeps its `hierarchy_level`.
- A role **outside** it ranks `1000 + hierarchy_level`: below every inside seat, in the same order among
  themselves.

| Account type | Outside roles on it |
|---|---|
| `lsp` | `customer`, `partner`, `subcontractor`, `vendor`, every `shipper_*` |
| `shipper` | `customer`, `partner`, `subcontractor`, `vendor` |

So no outside role outranks `owner` or the family's own top seats (`lsp_account_manager`, `lsp_owner`,
`shipper_account_manager`), and on an account typed `lsp` a `shipper_*` seat ranks below the LSP's drivers.

An inside seat with `members.manage` may now **remove** an outside seat on its own account. It may not **change
that seat's role**: only the primary owner may, on both role-change paths (`update_account_member_role` and
`trz_set_member_role`, which ask one function, `trz_outside_seat_role_change_refused`, `dom141` sections 3 and 3b),
so another tenant's user is not turned into one of the account's own seats. A seat held in a role the domestic module
calls an outside party's (`trz_outside_party_role`, the set `dom150` contains) gains nothing from the ladder:
`can_action_account_member` also holds it to the global comparison, so on an LSP tenant typed `shipper` a
`shipper_account_manager` seat cannot remove the partner, subcontractor or vendor seated there. A refusal to grant a
role quotes each role's rank on the account (`trz_role_grant_refusal`). `account_type` itself cannot be changed from a
signed-in session, whatever the seat holds (`dom174`); service_role and a super admin still change it.

**Known limit: the rule holds fully only on accounts typed `lsp`.** On an LSP tenant typed `shipper`, `shipper_*`
seats keep their raw level, so they are not ranked below that LSP's drivers there, and `lsp_*` on a `shipper` account
is not treated as outside. `account_type` is
`NOT NULL DEFAULT 'shipper'`, and an account created by `create_team_account` keeps that default. The domestic
LSP tenants are created that way (the demo tenant `Broekman Demo` is typed `shipper`). Reading `lsp_*` as outside
there would demote every LSP seat on those tenants. Once LSP tenants carry `account_type = 'lsp'`, the mirror
rule is one line in `trz_outside_role_on_account`. Two roles on the same side of an account compare exactly as before, and no role or
membership was rewritten. `get_account_members` and `team_account_workspace` return this rank as
`role_hierarchy_level`, so the members screen offers the same actions the database allows.

Two related rules are separate questions:

- **Who may be seated on an operator account at all** is `trz_outside_party_role` (dom080).
- **Mapping today's roles onto the seven generic roles** is TRZ-071.

The invitation gate (`invitations_update`, dom135) and `update_account_member_role` (dom136) compare
levels through `has_more_elevated_role` / `has_same_role_hierarchy_level`, so they read the same per-family
rank.

Per-account **custom roles** are also supported via `account_custom_roles` /
`account_role_permissions` (Settings → Roles). The create, update and delete actions
(`apps/web/app/home/[account]/settings/roles/_lib/server/role-actions.ts`) run as the signed-in user, so the
`roles.manage` RLS policies on both tables apply. Before writing they check that the caller holds `roles.manage` on
the account (`has_permission`); that is the rule that decides. They also check that the role's hierarchy level,
current and new, does not rank above the caller's own (a lower number ranks higher, as in `public.roles`; an equal
level is allowed). That second check is defence in depth and refuses nothing today: system roles sit at levels 1 to
27, the CHECK on `account_custom_roles` keeps custom roles at 50 or more, and a seat cannot hold a custom role
(`accounts_memberships.account_role` references `public.roles`), so any seat with `roles.manage` outranks every
custom role. An update writes only the permissions added and removed. Custom role rules are enforced in the
database; see migration dom179.

---

## 4. How access is enforced (permission model)

Two complementary mechanisms:

1. **The permission enum + `role_permissions`.** Capabilities are values of the `app_permissions`
   enum (e.g. `rate_cards.manage`, `invoices.approve`, `shipments.manage`, `purchase_orders.view`).
   The `role_permissions` table maps each role to the permissions it holds (global mapping, not
   per-account). The check function is `public.has_permission(user_id, account_id, permission)`.

2. **Row Level Security (RLS).** Every tenant-scoped table has policies that call `has_permission`,
   `has_role_on_account`, or `is_account_owner`. Reads through the standard client are automatically
   filtered; the **primary owner** and RLS together mean most access is enforced at the database, not
   in app code. (See the Database doc for the helper functions and policy patterns.)

**The primary owner** (`accounts.primary_owner_user_id`) always has full access regardless of role
grants — several helpers short-circuit to `true` for the owner.

**Writes to the LSP domestic tables are checked by the database as well as by the services (TRZ-179).**
The permission a service asserts in code (`invoices.create` to issue an invoice, `shipments.manage` to
create an LR, `rate_cards.create` to author a card, `notifications.dispatch` to run the outbox) is also a
restrictive RLS policy on the table it writes, so a seat without it is refused when it writes the table
directly, whatever route or script it takes. A read-only seat (`lsp_viewer`) can read an issued invoice and
can no longer change or delete it; an **issued invoice is sealed** for every role, and the instrument for
correcting one is a credit note. Adding or removing a charge or cost line, including by applying an
approved rate card, needs `shipments.manage`, `invoices.create` or `invoices.admin`: a seat holding only
`shipments.view` (the field seats, `lsp_viewer`, `lsp_management`, the platform `member` role) is refused (CR-36, TRZ-195; until
18 Oct it was admitted). TRZ-180 applies the same rule to the reporting projection (`reports.rebuild`, or `invoices.process`
for the finance seats, to rebuild or catch up the report tables), the invoice, credit-note and LR numbering series
(`invoices.create` or `invoices.admin`; `shipments.manage`), booking references, POD photo staging (`shipments.deliver`)
and the outbox claim (`notifications.dispatch`). Two differences between a route and the permission it is registered
with are stated rather than hidden. The report-rebuild routes admit the finance persona, whose roles (`lsp_accounts`,
`lsp_billing_specialist`) do not hold `reports.rebuild`, so the gate also admits `invoices.process` and the route's flow
is unchanged; they refuse the management persona, whose role (`lsp_management`) does hold it, so the database admits it
and the route refuses it. The POD photo route checks no permission at all; the gate follows the registry's
`shipments.deliver` because the route's only product is a POD photo that the capture step consumes, and that step
already requires it. A seat without it cannot finish an upload another seat started either: the route counts the
rows its writes to the staging row change and refuses the chunk when one changes none. The field and ops command
handlers admit a seat by its persona, which the database does not look at, so a seat whose role no longer matches its
persona is hidden from the rows it tries to change: each UPDATE a handler issues must change the one row it names, or
the command fails with HTTP 500 and nothing is recorded (TRZ-201). The outbox run (`POST /svc/outbox/run`)
admits a seat by persona too, and then asks for `notifications.dispatch` itself: a seat whose role lacks it is refused with
HTTP 403 naming the permission, before anything is claimed. Underneath that check the send pass calls a channel adapter only
for a dispatch the session can update, and a send the session cannot record stops the run with HTTP 500 (TRZ-202). The send
stage is not yet scoped to the tenant a run names, so on a second tenant where the seat holds the permission it still sends
(isolation-convention.md §2.2, rules 3 and 7). Filing (INSERT) a document of
kind `pod_photo` against a lorry receipt (the table `lr_documents`) needs `shipments.deliver`, which the handset's photo
route is registered on, or `documents.generate`, which the desk's document upload asserts: 7 of the 25 roles hold
either, and the other kinds of document are unchanged (TRZ-203). That gate covers the INSERT only. A seat that can see a
document can still change it, including its kind, so the gate bounds who can file a POD photo directly and not every way
such a row can come to exist; whether to gate the UPDATE is not decided. Which role should hold which
permission is a decision about this matrix and not about the gates. The tables and sets are in `domestic/docs/isolation-convention.md` §2.2.

### Capability → required permission (what gates each action)

| Capability | Permission(s) |
|------------|---------------|
| View / manage vendors | `vendors.view` / `vendors.manage` |
| Create / edit / approve rate cards | `rate_cards.create` / `rate_cards.edit` / `rate_cards.approve` (LSP) · view `rate_cards.view` · shipper approval `rate_cards.approve` |
| Manage rate-card master data | `rate_cards.manage` |
| Upload / process invoices | `invoices.create` / `invoices.process` |
| Approve / dispute / mark paid / reject invoices, or undo one of those | `invoices.approve` · full admin `invoices.admin` (or the account's owner): `can_approve_invoices`, enforced on every update by the trigger `guard_invoice_decision` (20261125090000) and in the server actions. Reopening a disputed invoice also allows `invoices.process` |
| View shipments / manage shipments | `shipments.view` / `shipments.manage` / `shipments.admin` · linking a shipment to an LSP needs a managing party on the shipment (`is_shipment_manageable`) and, since TRZ-314, a role on the acting account named in the request |
| View / manage purchase orders | `purchase_orders.view` / `purchase_orders.manage` (also assigning a PO to an LSP and withdrawing that assignment, checked on the shipper account in the server action, TRZ-314) |
| RFQs | `rfq.create` / `rfq.manage` |
| Connections (approve relationships) | `connections.approve` / `connections.manage` |
| Analytics | `analytics.view` / `analytics.export` |
| Audit trail | `audit.view` / `audit.manage` |
| Team members / settings / billing | `members.manage` / `settings.manage` / `billing.manage` |
| Tax rates | `tax_rates.view` / `tax_rates.manage` |

---

## 5. Who can do what (role → capability matrix)

Compiled from the seed migrations (`20250616120002_inaudit_roles.sql`,
`20250708232000_assign_platform_permissions_to_roles.sql`,
`20250708232001_add_customer_role_permissions.sql`,
`20260226120000_seed_shipment_permissions_to_roles.sql`,
`20260330163029_seed_po_permissions_to_roles.sql`, and later additions). ✔ = granted.

### Base & relationship roles

| Capability | owner | member | vendor | customer |
|------------|:----:|:-----:|:-----:|:-------:|
| Vendors view / manage | ✔ / ✔ | view | – | view |
| Rate cards view | ✔ | ✔ | ✔ | ✔ |
| Rate cards create | ✔ | – | ✔ | – |
| Rate cards approve | ✔ | – | – | ✔ *(added later)* |
| Invoices view | ✔ | ✔ | ✔ | ✔ |
| Invoices create / process | ✔ | – | – | create |
| Invoices approve / admin | ✔ | – | – | approve |
| Shipments view / manage / admin | ✔ / ✔ / ✔ | view | view | – |
| Purchase orders view / manage | ✔ / ✔ | view | view | view *(added later)* |
| Analytics view | ✔ | ✔ | – | ✔ |
| Members / settings / billing | ✔ | – | – | – |

- **owner** effectively holds *everything* (base perms + all InAudit/platform/shipment/PO perms).
- **member** is read-only across the app.
- **vendor** = an LSP user working inside a shipper account: submit & view rate cards, view invoices/shipments/POs.
- **customer** = a shipper user inside an LSP account (the LSP's customer portal): view rates, view/submit/approve invoices, view analytics; later also approve rate cards.

> **Guest seats are being replaced (TRZ-319, ADR-021).** `vendor`, `customer`, `partner` and `subcontractor`
> are *guest seats*: the outside person is a member of the **host's** account, so the permissions above apply on
> the host's data. TRZ-319 replaces each guest seat with a **portal grant** (`trz_portal_grants`, `dom182`): one
> person, one relationship, no team role, valid only while the person still holds a seat on their own company.
> **Part 1 (dom182)** creates the table, the check `has_portal_grant(host, kind)`, the issue and revoke
> functions, and backfills a grant for every existing guest seat. Seats with no matching relationship are listed by
> the service-only view `trz_guest_seats_without_grant`. **Nothing reads the grant yet**, and no seat is removed, so
> access is unchanged. Part 2 moves the readers to the grant, Part 3 makes invitations issue grants instead of seats
> (and stops guests using paid seats), and Part 4 deletes the guest seats.
>
> **One change a vendor can notice (dom182).** Through its guest seat, a vendor may still complete its own vendor
> profile on a shipper: name, contacts, tax id and onboarding data. It can no longer:
> - change the relationship's status or move it to another company;
> - add or delete vendor relationships on the shipper;
> - edit another vendor's row.
>
> The shipper's own staff, including `shipper_procurement_manager` and `shipper_account_manager`, manage vendor
> relationships as before, and a vendor can still merge its relationships into its own LSP.
>
> **Removing a guest from the host also ends its portal.** When the host removes a guest's seat, or changes its role away
> from the guest role, that person's portal grant on the host is revoked.

### Invoice roles (InAudit)

| Capability | invoice_admin | invoice_approver | invoice_processor | invoice_viewer |
|------------|:------------:|:---------------:|:----------------:|:-------------:|
| Invoices view | ✔ | ✔ | ✔ | ✔ |
| Invoices process | ✔ | – | ✔ | – |
| Invoices approve | ✔ | ✔ | – | – |
| Invoices admin | ✔ | – | – | – |
| Rate cards view / manage | ✔ / ✔ | view | view | view |
| Carriers / organizations (master data) | view+manage | view+manage | view | view |
| Email settings | view+manage | view | view | – |
| Reports view / export | ✔ / ✔ | ✔ / ✔ | view | view |
| Members / settings manage | ✔ | – | – | – |
| Shipments view · POs view | view · view | – | – | – |

### LSP roles

| Capability | lsp_account_manager | lsp_owner | lsp_operations_manager | lsp_billing_specialist | lsp_viewer |
|------------|:------------------:|:--------:|:---------------------:|:---------------------:|:---------:|
| Rate cards create/edit | ✔ / ✔ | ✔ / ✔ | ✔ / ✔ | – | – |
| Rate cards approve | ✔ | ✔ | – | – | – |
| Rate cards view | ✔ | ✔ | ✔ | – | ✔ |
| Invoices create/process/view | ✔ | ✔ | – | ✔ | – |
| Connections approve/manage | ✔ | ✔ | – | – | – |
| RFQ manage | – | – | ✔ | – | – |
| Analytics view / export | ✔ / ✔ | ✔ / ✔ | view | – | view |
| Shipments view / manage / admin | view+manage | view+manage+admin | view+manage | view | view |
| Purchase orders view / manage | ✔ / ✔ | ✔ / ✔ | ✔ / ✔ | view | view |

`lsp_account_manager` is the intended day-one LSP admin (acts as owner). `lsp_owner` is a legacy
equivalent kept for compatibility.

### Shipper roles

| Capability | shipper_account_manager | shipper_procurement_manager | shipper_operations_coordinator | shipper_finance_controller | shipper_auditor |
|------------|:----------------------:|:--------------------------:|:-----------------------------:|:-------------------------:|:--------------:|
| Vendors view / manage | ✔ / ✔ | ✔ / ✔ | view | – | – |
| Rate cards view | ✔ | – | ✔ | – | – |
| Rate cards approve | ✔ | ✔ | – | – | – |
| RFQ create / manage | ✔ / ✔ | ✔ / ✔ | – | – | – |
| Connections approve/manage | ✔ | approve | – | – | – |
| Invoices view / approve | ✔ / ✔ | – | – | ✔ / ✔ | view |
| Shipments create / track | ✔ | – | ✔ | – | – |
| Analytics view / export | ✔ / ✔ | – | – | ✔ / ✔ | view |
| Audit view / manage | ✔ / ✔ | – | – | – | ✔ / ✔ |

`shipper_account_manager` is the intended shipper admin (acts as owner).

### Partner / subcontractor roles

`partner` (and legacy `subcontractor`) are scoped to a `partner_relationship`: they submit rate cards
into the primary LSP (starting as `draft`) and see only their own cards
(`partner_relationship_id` / `created_by_partner_id`). Their grants are seeded in
`20250822222832_add_partner_role.sql` / `20250722000002_add_subcontractor_permissions.sql` — verify
those files for the exact list before relying on it.

---

## 6. Role → dashboard & navigation

At render time, `home/[account]/page.tsx` runs three checks in parallel and picks a dashboard by
**priority**:

1. `isPartner` → **PartnerDashboard**
2. `isCustomer && account_type === 'lsp'` → **CustomerDashboard**
3. `isVendor` → **VendorDashboard**
4. else → **FreightDashboard** (the default, invoice-centric dashboard for shipper owners/admins)

The `checkIs{Vendor,Customer,Partner,Subcontractor}` helpers
(`home/[account]/_lib/server/check-*-status.ts`) resolve from the membership `account_role` (with a
fallback to the relationship tables for vendors). The **sidebar navigation** is built by
`getTeamAccountSidebarConfig(...)` in `config/team-account-navigation-enhanced.config.tsx`, which
selects a route set per role/type (Partner Portal, Customer Portal, Vendor Portal, LSP Portal,
Shipper workspace). See the Application doc for the full routing mechanics.

---

## 7. What each account type sees (quick reference)

- **Shipper workspace:** Vendor Management, Rate Cards (+ comparison), Invoice Validation,
  Purchase Orders, Shipments, Settings.
- **LSP workspace:** Dashboard, My Customers, Partner Network, Rate Cards, Assigned POs,
  Shipments, Settings (Charge Templates, Charge Code Mappings).
- **Vendor portal (LSP user inside a shipper):** Dashboard, Vendor Profile, Purchase Orders,
  Shipments, Rate Cards, Charge Codes, UoM.
- **Customer portal (shipper user inside an LSP):** Dashboard, Rate Cards (+ compare), Shipments.
- **Partner portal:** Dashboard, Rate Cards.

**The menu is not the only gate (TRZ-530, TRZ-531).** An LSP page (My Customers, Partner Network and the partner
portal's rate cards, Assigned POs, Charge Templates, Charge Code Mappings) answers 404 to an account that is not typed
`lsp`, and a shipper page (Vendor Management, Purchase Orders, Unmatched POs, the vendor portal's Vendor Profile and
onboarding, Charge Codes, UoM, the shipper's customer-rates view) answers 404 to one not typed `shipper`, even when the
address is typed in. Rate Cards, Shipments, Invoices, Settings, Members, Billing and Tasks serve both. The full list,
page by page, is `home/[account]/__tests__/page-account-types.test.ts`. Because the domestic LSP tenants are still
typed `shipper` (§3, known limit), they reach the shipper pages and not the LSP ones, as their menu already shows;
TRZ-564, which types them `lsp`, has to check which of the shipper pages they use before it does.

Tasks, Unmatched POs, Tax Rates, Roles & Permissions, Pricing Plans and Billing have menu entries in the config but
are hidden by `config/hidden-nav-items.ts`, so they are not listed above.

RFQs, Analytics (and Spend Analytics), and the partner Notifications and Partnership Details links were coming-soon
pages or pages that never existed; they were removed from the menus, and the `rfqs`, `services`, `analytics`,
`settings/banking` and `settings/certifications` addresses closed (404), by TRZ-526. Banking and certifications
are edited in the Company Profile tabs. The same change removed the unbuilt controls from the LSP, vendor and
customer screens:

- coming-soon controls: the customer dashboard's Cost Savings card and its Request Quote and View Analytics links,
  the disabled Effective Date Range filters, the partner rate-card preview button, the "by customer" spot-rate tab,
  the View Services button on the vendor LSP link, and the Activity tab on an LSP's customer detail page (customer
  activity is not recorded, so the tab could only say so);
- figures that were never calculated: the vendor dashboard's Performance Metrics card (fixed on-time, accuracy,
  dispute and response-time values), the Total Shipments and Average Monthly cards on an LSP's customer detail page,
  and the Total Spend and Avg. Usage cards on customer rates, all of which always showed the same value;
- the Export Parsed Data button in the rate-card upload preview, which did nothing;
- the Shipments page's email-address card while shipment email ingestion is off (see the Shipments doc).

---

## 8. Onboarding & invitation flows (summary)

- **Account creation:** super admin creates business accounts (`create_team_account` /
  `create_lsp_account`). Nobody else can create an account without an invitation (TRZ-316), once the hosted hook is
  switched on; today the page check is the only gate in Dev, QA and Production:
  - **The database refuses it.** Supabase Auth's `before_user_created` hook calls
    `public.trz_before_user_created` (migration `dom137`) before it creates any user. The address must
    hold an open invitation: a row in `invitations` (team, customer and claim-business invitations)
    that has not expired, or a `partner_invitations` / `vendor_invitations` row that is `pending` and
    not expired, and in each case expiring no more than 30 days ahead (`dom138`); a row with a longer
    expiry never grants sign-up. Writing a `vendor_invitations` row needs `invites.manage` on the
    inviting account (membership alone still reads it). The match ignores case and surrounding spaces.
    Anything else (no invitation, an expired one, a partner or vendor invitation that is no longer pending, a
    phone sign-up, an anonymous sign-in) is refused by the function with an error object carrying 403 and the
    message "Sign-up is by invitation only". A claim-business row in `invitations` is not deleted by the claim
    and stays open until it expires, so it keeps allowing sign-up for that address until then. **Read from
    source, not run:** that the sign-up form shows that message as a translated error, and which Auth flows
    call the hook (browser sign-up, magic-link/OTP sign-in that would create a user, OAuth/SSO first sign-in,
    the admin invite and generate-link calls), come from reading the Auth source and this repo's code. None of
    it has been run against a live Auth. The same reading says the hook **may not**
    run for the admin `createUser` call, which is the super-admin "create user" action; the repo does not
    depend on it, because that action and the e2e `bootstrapUser` record an invitation for the address first
    (`allowSignUpFor`, `packages/supabase/src/sign-up-allowance.ts`).
  - **The hook is not yet switched on in any hosted environment.** `docs/infra/01-devops.md` records it as
    enabled locally only: Dev, QA and Production are all "Not yet". Until it is switched on there, the page
    check below is the only gate, and anybody can still create an account by calling the Auth API directly
    with the public key.
  - **Who may write a vendor invitation.** `invites.manage` on the inviting account. The role literally named
    `member` holds `invites.manage` (`20250708230000_implement_planned_roles_system.sql`, lines 136 to 139),
    so a seat with that role may write vendor invitations, and with them the right to sign up an address.
    This is **recorded as a product decision for the owner of the roles model**; it is not changed here, and
    the pgTAP file pins the fact (`plt_invite_only_sign_up.test.sql`, WG-09). The read-only seat tested there
    is `lsp_viewer`, not `member`.
  - **The page refuses it.** `/auth/sign-up` shows its form only when the link carries the token of an
    open invitation: `invite_token` (team), `token` (partner) or `vendor_token` (vendor onboarding).
    Otherwise it shows an "invitation only" notice. The `enableSignup` flag still only hides the
    sign-up links.
  - **Supabase's own "Allow new users to sign up" stays on**, because partner and vendor invitees
    create their account through the public sign-up. The hook is what makes it invite-only; it must be
    switched on in each hosted project (`docs/infra/01-devops.md` §1, "Supabase Auth settings").
- **LSP onboarding:** a 7-step wizard populates `lsp_profiles` (company info → services → coverage →
  certifications → banking → pricing → complete); a completion gate lives in `home/[account]/page.tsx`.
- **Upgrades:** a personal/vendor user can upgrade to an LSP (`upgrade-to-lsp`) or shipper
  (`upgrade-to-shipper`); both create an application reviewed by a super admin.
- **Invitations** (each with an email + acceptance route that deliberately survives corporate email
  scanners):
  - Team member: MakerKit core (`invitations` table). The rules (TRZ-032, `dom135`):
    - **The invite token is a credential.** The platform sends it to the invitee by email (on invite, and
      from the Members page with Resend): signed-in sessions cannot read the `invitations.invite_token`
      column, `trz_invite_member` does not return it, and the customer, vendor and partner actions and lists no
      longer return or pass the tokens of their own invitation tables to the browser: the lists select named
      columns, the two received-invitation actions read the rows and then strip the token, and the invite and
      resend actions return ids only. Exceptions are residuals 8 and 11 below (the admin claim link, and the
      vendor invitation token placed in redirect URLs). The app code no longer returns these tokens, but the
      database still serves them (residual 12). These paths do not write the token to application logs (the
      resend, accept and invitation-email code log the invitation id, never the row or the link). The domestic
      desk's invite only creates the invitation and sends no email. Known residual 5: the sign-in and
      claim-business links carry the token in the query string or path
      (`apps/web/lib/server/invitation-sign-in.ts`), so any web access log in front of the app records it.
    - **The link signs in only a new address.** `/join/accept` and `/join` create a Supabase invite link
      for an address with no account. An existing user is sent to the normal sign-in (password, then MFA)
      and accepts on `/join`, which checks that the signed-in email matches the invitation.
    - **Changing an invitation's role follows the same rule as creating one:** `invites.manage`, no
      role above your own, no role that belongs to a party outside the account, and `owner` only from the
      primary owner (`invitations_update`, `updateInvitationAction` and `checkInvitationPermissions`, which
      all ask `trz_outside_party_grant_refused` and `trz_owner_grant_refused`). The team-invite and
      role-change dialogs offer only roles those checks accept. There is no exception for "cross-account"
      roles. Only `role` and `expires_at` can be changed from a signed-in session.
    - **Resending** an invitation needs `invites.manage`.
    - Invitation emails are stored lowercase and compared case-insensitively on accept.
  - **Sign-in links in general (TRZ-032).** Nothing in the app creates a sign-in for an address a
    request names. The one helper that asks Supabase Auth for a link
    (`apps/web/lib/server/invitation-sign-in.ts`) takes the address from the invitation found by its
    token, asks only for an *invite* link, and sends an address that already has an account to the
    normal sign-in instead.
    - **Password reset:** `/auth/reset-password-accept` forwards the token from the recovery email to
      `/auth/verify-email` unchanged and creates nothing. It used to mint a fresh recovery link for the
      `email` in the URL. Trade-off: an email scanner that runs JavaScript can use up the token, and
      the user then requests a new reset email.
    - **Business claim:** `generateAuthLinkAction` (claim-business) ignores any email the browser sends
      and uses the claim invitation's.
  - **Known residuals (TRZ-032, not fixed in this change; the base has the same gaps). Detail is kept in the
    security register, not in this repository:**
    1. The role gates compare rank, party family and `owner`, not full permission sets. A permission-subset rule
       is open work.
    2. The `shipper_*` exemption reads `accounts.account_type`, which operator accounts do not set until
       TRZ-318's backfill, so on such accounts `shipper_*` roles are not refused.
    3. `dom135` and `dom136` carry timestamps earlier than platform migrations already on the base, so
       `supabase db push` needs `--include-all` on environments that already applied those. Apply the
       migrations before the app is deployed: an app deployed first refuses every invite and role change
       (it fails closed, which is an outage).
    4. Renewing an invitation's expiry has no upper bound.
    5. Invitation links carry the token in the query string or path (including the vendor and partner
       shapes), so any web access log in front of the app records it.
    6. The token also reaches error monitoring (Sentry): the browser client does not scrub URLs. Open work:
       scrub URLs in `beforeSend`.
    7. A business claim does not consume its invitation, so it can be repeated until the invitation expires.
    8. The admin business-account create and resend routes return the claim link in the response so a super
       admin can copy it.
    9. The party-family rule is only partly enforced (`lsp_*` roles on a shipper account). Tracked with the
       TRZ-318 allow-list work.
    10. Invitation creation was enforced only in the app (the base `invitations` table has no insert policy),
        so any server code that writes `invitations` with the service role has to enforce the role rules
        itself. The redundant `sendTeamInvitationAction`, which enforced nothing, was removed in this change;
        the Invite Customer dialog now calls only `inviteCustomerAction`. The customer and vendor paths
        (`inviteCustomerAction`, `resendCustomerInvitationAction`, `inviteVendorAction` and the vendor
        `resendInvitationAction`) cannot use `checkInvitationPermissions`, which refuses outside-party roles
        by design; they rely on `has_permission(invites.manage)` and on the role being pinned in the action.
    11. A seat holding `invites.manage` (the role `member` holds it) can still create a `customer` seat through
        `inviteCustomerAction`; the same class as residual 1. The vendor invitation token is also placed in a
        redirect URL for the email-matched user, and `/vendor-onboarding` echoes the token to the visitor who
        supplied it.
    12. `invitation_token` on the customer, partner and vendor invitation tables is still readable by members
        of the account at the database level, with no column withholding like dom135's for `invitations`. The
        app no longer returns it. The real fix is a column revoke (open work); the grants on the hosted
        project are unverified.
  - Shipper → LSP (vendor) — `vendors/.../vendor-actions.ts`; on accept, creates
    `vendor_relationships` and flips role `member` → `vendor`.
  - LSP → shipper (customer) — `customers/.../customer-actions.ts`.
  - LSP → partner LSP — `partners/.../partner-actions.ts`.

Full flows will be documented per module; the mechanics live in `packages/features/team-accounts`
and the respective feature folders.

---

## 9. Gotchas & things to keep in sync

- **Two hard-coded TS role lists can drift from the DB.**
  `packages/features/team-accounts/src/lib/role-helpers.ts` (`ROLE_DISPLAY_INFO`) and
  `.../components/members/roles-data-provider.tsx` do not list every DB role (e.g.
  `partner`/`subcontractor`/invoice roles fall through to a generic label). When you add/rename a
  role, update the **seed migration, both TS files, and this doc**.
- **Shipment permission coverage for shipper sub-roles:** shipment RLS uses
  `shipments.view/manage/admin`, but the platform seed granted shipper roles the older
  `shipments.create/track`; the dedicated shipment seed granted `view/manage/admin` to owner/member/
  LSP roles/vendor/invoice_admin — **not** the shipper sub-roles. The primary owner and
  `member` (view) still work; verify non-owner shipper-role shipment access against
  `can_view_shipments` / `can_manage_shipments` before relying on it.
- **`account_type` is CHECK text, not an enum** — only `shipper`/`lsp` on live accounts (application
  tables allow a broader set including `personal`/`vendor`).
- **`accounts.base_currency` means two different things depending on the row.** Personal and team
  accounts share the `accounts` table, so the column is the organisation default on a team row and
  a personal override on a personal row. Resolution is `personal ?? team ?? 'AUD'` via
  `apps/web/lib/server/resolve-base-currency.ts` — read it through that helper rather than querying
  the column directly, or the two meanings get conflated. It is presentation only: it drives which
  currency amounts are *shown* in (and seeds the rate-card display-currency selector), and never
  changes a stored amount. Set at `/home/[account]/settings` (org, needs `settings.manage`) and
  `/home/settings` (personal override).
- **Customer role permissions are reset then re-seeded** (`DELETE ... WHERE role='customer'` in
  `20250708232001`) — apply changes there, not scattered inserts.

---

## Key files & references

- Account type: migration `20250708120001_unified_platform_phase1.sql`; schema `03-accounts.sql`.
- Relationship tables: `20250108121001` (vendor), `20250719000001` (customer),
  `20250820213810` (partner rename); vendor→customer sync `20260331000001`.
- Role seeds: `20240319163440` (MakerKit base), `20250616120002` (invoice roles),
  `20250708230000` (LSP/shipper roles), `20250108150000` (vendor), `20250109000002` (customer),
  `20250822222832` (partner).
- Permission grants: `20250616120002`, `20250708232000`, `20250708232001`,
  `20260226120000` (shipments), `20260330163029` (POs), `20260427215054` (customer rate approve),
  `20260504020850` (shipper/customer PO view).
- Role checks / nav: `home/[account]/_lib/server/check-*-status.ts`,
  `config/team-account-navigation-enhanced.config.tsx`,
  `packages/features/team-accounts/src/lib/role-helpers.ts`.
- SQL helpers: `has_permission`, `has_role_on_account`, `is_account_owner`,
  `can_action_account_member`, `has_more_elevated_role` (schemas `05-memberships.sql`,
  `06-roles-permissions.sql`).

**Related:** [Application architecture](../application/01-architecture.md) ·
[Rate cards](./02-rate-cards.md) · [Invoice audit](./03-invoice-audit.md) ·
[Shipments & PO](./04-shipments-po.md) · [Billing](./05-billing-subscriptions.md) ·
[Data model](../database/01-data-model.md)
