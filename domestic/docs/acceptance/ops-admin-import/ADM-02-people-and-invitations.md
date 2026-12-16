# ADM-02 · People and invitations · acceptance checklist

**Task:** prepared under TRZ-254 · checked against commit `2e53508` · executed under TRZ-138 on `develop` · accepts TRZ-035
**Desk:** promoted administration desk → People. Harness equivalent: `domestic/packages/ui-harness/src/admin/Members.tsx`
**Server:** `domestic/packages/demo-api/routes/rol.ts` · `GET /rol/members`, `POST /rol/members/role`, `GET /rol/invitations`, `GET /rol/audit` need `members.manage` or `roles.manage` · `POST /rol/invitations` and `POST /rol/invitations/revoke` need `invites.manage`. Behind each route a database function asks again (`trz_set_member_role`, `trz_invite_member`, `trz_role_grant_refusal`).
**Requirements (workbook v0.3):** 1A-IAM-004, 1A-IAM-003, 1A-IAM-010, 1A-IAM-014 (open)
**Harness evidence reproduced:** `domestic/docs/evidence/2026-08-23-role-management/README.md` · `01-seats-as-management.png` · `02-seat-picker-open.png` · `03-seat-changed.png` · `04-invitation-created.png` · `05-driver-cannot-reach-people.png` · `deliberate-breaks.txt`; `domestic/migrations/tests/rol_membership_authority.test.sql` (INV-11/12/13, VEN-07/08)
**Seats:** (demo seat → equivalent real-sign-in seat; role mapping unconfirmed, GAP-S01)
- `deepa/board` (`lsp_management`): holds `members.manage`, `roles.manage`, `invites.manage`; may re-seat and invite within its range.
- `bala/route` (`lsp_driver`), `nithya/dock` (`lsp_airport_staff`): the only two seats this checklist may re-seat (ROLE MUTATION OWNERSHIP in `scripts/seed-demo.sql`).
- `raghav/ledger` (`lsp_accounts`): no People access; invoicing is not administration.
- `ravi/pickup` (`lsp_driver`): no People access.
**Data:** from `domestic/scripts/seed-demo.sql` and `scripts/seed-demo-rol.sql`: 12 memberships on the Broekman demo account; invitee address `uat.newhire@svaan.local` (use a fresh address per run).

## Before you start
- Record the `develop` commit SHA as deployed (prepared against `2e53508`).
- Confirm `bala` is `lsp_driver` and `nithya` is `lsp_airport_staff`; put them back at the end through the same screen.
- Confirm no outstanding invitation exists for the invitee address.

## Steps
| # | Action | Expected result | Requirement | Reproduces | Result |
|---|---|---|---|---|---|
| 1 | Sign in as `deepa/board`; open People | One row per seat on the account (the evidence shows 12; `seed-demo-flt.sql` later seats `selvam` as `lsp_driver`, so expect 13; confirm with `select count(*) from public.accounts_memberships where account_id = <tenant>`). Each row shows seat, hierarchy level, handset persona, permission count and whether **this caller** may change it: `demo.owner` reads *Account owner*, `Deepa Krishnan` reads *This is you*, the four seats at levels 11–14 read *Out of your range*. Behind it: every seat below management is actionable (evidence: 6 of 12, `raghav`, `bala`, `ravi`, `anita`, `nithya`, `suresh`; with `selvam`, 7 of 13); `select count(*) from public.trz_persona_role_drift()` → 0 | 1A-IAM-004, 1A-IAM-010 | `2026-08-23-role-management/01-seats-as-management.png` | ☐ Pass ☐ Fail |
| 2 | Read the second table (every platform role with this seat's verdict) | All platform roles listed (25 at evidence time), each with a verdict and a reason from `public.trz_role_grant_refusal`, the same function the write path calls | 1A-IAM-003 | `2026-08-23-role-management/01-seats-as-management.png` | ☐ Pass ☐ Fail |
| 3 | Open the seat picker on `Bala Subramanian` | 25 options, **5 enabled**: Broekman Management, Broekman Accounts, Driver, Airport Team, Delivery Team; every other option disabled with its reason on hover. Behind it: `select count(*) filter (where assignable) from public.trz_assignable_roles(<account>)` → 5 | 1A-IAM-003 | `2026-08-23-role-management/02-seat-picker-open.png` | ☐ Pass ☐ Fail |
| 4 | Change Bala from Driver (`lsp_driver`) to Delivery Team (`lsp_delivery_staff`) | Banner reads the change back, including the handset. Rows: `accounts_memberships.account_role` = `lsp_delivery_staff`; `field_personas.persona` for `bala` = `delivery` (moved with the role); newest `trz_membership_audit` row = `role_changed · lsp_driver → lsp_delivery_staff · actor deepa`; drift census 0 | 1A-IAM-004 | `2026-08-23-role-management/03-seat-changed.png` | ☐ Pass ☐ Fail |
| 5 | Change Bala back to Driver | Membership `lsp_driver`, persona `driver`, a second `role_changed` audit row; drift 0 | 1A-IAM-004 | `2026-08-23-role-management/README.md` §03 (fixture restore) | ☐ Pass ☐ Fail |
| 6 | Invite `uat.newhire@svaan.local` as Delivery Team | The join link is shown **once** on screen with a note that no mail leaves the build. Rows: `public.invitations` has the address, role `lsp_delivery_staff`, `expires_at` 7 days out; audit `invited · lsp_delivery_staff · deepa`. Reload: the outstanding list shows the invitation **without** its token | 1A-IAM-004 | `2026-08-23-role-management/04-invitation-created.png` | ☐ Pass ☐ Fail |
| 7 | Open the link as the invitee (real sign-in on the promoted desk) and accept | The invitee lands in `accounts_memberships` with role `lsp_delivery_staff`; the invitation token is consumed (a second use fails) | 1A-IAM-004 | `rol_membership_authority.test.sql` INV-11/12/13 (no screenshot: acceptance happens as the invitee) | ☐ Pass ☐ Fail |
| 8 | Invite a second fresh address, then **Revoke** it | Screen: *"Revoked the invitation for …"*; the row leaves the outstanding list; audit shows the revocation with actor | 1A-IAM-004 | `Members.tsx` / `POST /rol/invitations/revoke` (no screenshot) | ☐ Pass ☐ Fail |
| 9 | Read the history panel | Every seat change and invitation from steps 4–8 appears with actor, from and to role, and time (`public.trz_membership_audit`) | 1A-IAM-004 | `2026-08-23-role-management/README.md` §03–04 | ☐ Pass ☐ Fail |

## Negative cases: a seat without the permission is refused
| # | Seat and action | Expected result | Requirement | Reproduces | Result |
|---|---|---|---|---|---|
| N1 | `ravi/pickup`: hover People, then call `GET /rol/members`, `GET /rol/invitations` and `POST /rol/members/role` (`"role":"owner"`) directly | Tab disabled, *"Your role does not hold members.manage or roles.manage"*. The **server** refuses each: 403 *"You need one of members.manage, roles.manage on this account to see who holds which seat."* / *"…to read the outstanding invitations."* / *"…to change a member's role."* | 1A-IAM-003, 1A-IAM-010 | `2026-08-23-role-management/05-driver-cannot-reach-people.png` | ☐ Pass ☐ Fail |
| N2 | `raghav/ledger` (accounts) repeats N1 | The same three 403s: the accounts seat does not administer people | 1A-IAM-003 | `2026-08-23-role-management/README.md` §05 (same matrix for `raghav`) | ☐ Pass ☐ Fail |
| N3 | `deepa/board` tries to seat or invite somebody as `customer` (also try `shipper_account_manager`) | Option disabled in the picker; the API refuses (403, raised as `42501` by `trz_set_member_role` / `trz_invite_member`) with the `trz_role_grant_refusal` sentence: *"You cannot seat anybody as 'customer' on this account: that role belongs to a party OUTSIDE the logistics operator…"*. Refused for the account owner too | 1A-IAM-003 | `2026-08-23-role-management/02-seat-picker-open.png`; VEN-07/08 | ☐ Pass ☐ Fail |
| N4 | `deepa/board` tries to give somebody `lsp_operations_manager`, or `owner` | Both refused (403): the ops role is out of management's range (13 out-ranks 16); `owner` is refused on this path outright (ownership moves only through `transfer_team_account_ownership`) | 1A-IAM-003 | `2026-08-23-role-management/README.md` §01 and "do NOT show" | ☐ Pass ☐ Fail |
| N5 | `deepa/board` invites an address that already holds a seat, then one that already has an invitation | 409 *"<email> already holds a seat on this account. Change their role instead of inviting them."* and 409 *"<email> already has an invitation to this account. Revoke it first, or change its role."* | 1A-IAM-004 | `trz_invite_member` in `apps/web/supabase/migrations/20260823151003_dom082_invite_member.sql` (no screenshot) | ☐ Pass ☐ Fail |

## Checked against TRZ-035
| TRZ-035 acceptance | How this checklist covers it |
|---|---|
| Available to management and ops seats per the permission matrix | Steps 1–9 as management. Per migration dom061, `lsp_operations_manager` holds none of `members.manage`, `roles.manage`, `invites.manage`, so **per the matrix** `priya/ops` is refused People exactly as in N1 (run N1 as `priya/ops` too and record it). The evidence does not show the ops desk on this tab; whether the ops supervisor should administer people is open (see below) |
| Served by the backend API | Every write goes through `/rol/*`; N1–N5 are made against the API, so the refusal is the server's |
| Screen-specific clause | Not applicable to this screen |

CR-42: these steps run on the promoted desk with real sign-in, served by the backend API; the harness evidence they reproduce is unchanged.

## Not covered, or open
- **Deactivating a person, and ending their sessions** (1A-IAM-004): People has no deactivate or remove action; only a role change and invitation revoke. No evidence that removal ends live sessions. Open for TRZ-035. Still true on `2e53508` (`routes/rol.ts` and `Members.tsx` unchanged).
- **Invitation by email** is not built (GAP-P14): the link is shown on screen and carried by hand. Still true on `2e53508`.
- **1A-IAM-014 maker-checker** (maker Admin, checker Business Head) is not built. Still true on `2e53508`.
- **Seven generic roles, workspaces, tool entitlements, branches and portal grants** (CR-42) are not in the evidence; the picker offers the five domestic roles. TRZ-035 must add them; expected picker contents cannot be written yet. Mapping to the client catalogue is GAP-S01.
- **Provider and customer wording** (CR-42) not yet in the evidence.
- **Ops desk access to People** is not shown in the evidence. The matrix (dom061) refuses it; TRZ-035 says "management and ops seats". Confirm with the client role catalogue (GAP-S01) whether the ops supervisor or Admin seat should hold it.
- **Self-service leave:** a field seat can delete its own membership (`SELF-01`), and the delete policy calls a raising function inside an `OR` (`SELF-02/03`). Known defect, not exercised here.
- **Ownership transfer** and a **customer administering its own account** are deliberately not on this surface.

## Recording
Record the commit SHA, the seat, and a screenshot plus the rows behind it for each step. Raise
failures with the "Bug Report" issue form, labelled `defect` and its severity under
`domestic/docs/test-strategy.md` §5 (anything touching isolation, cost visibility, tax identity or numbering is never below S2). Triage and priority: see the [README](README.md#how-to-run-them).
