# ADM-01 · Roles and permissions · acceptance checklist

**Task:** prepared under TRZ-254 · checked against commit `2e53508` · executed under TRZ-138 on `develop` · accepts TRZ-035
**Desk:** promoted administration desk → Roles. Harness equivalent: `domestic/packages/ui-harness/src/admin/Roles.tsx`
**Server:** `domestic/packages/demo-api/routes/plt.ts` · `GET /plt/whoami` (any signed-in seat; the role is resolved from `accounts_memberships` + `role_permissions`, and the drift census in it needs `members.manage` or `roles.manage`) · `GET /plt/roles` (any signed-in seat; read only, no route writes `role_permissions`)
**Requirements (workbook v0.3):** 1A-IAM-013, 1A-IAM-003, 1A-IAM-010, 1A-IAM-014 (open), 1A-VEN-010
**Harness evidence reproduced:** `domestic/docs/evidence/2026-08-23-admin/README.md` · `01-roles-matrix.png` · `05-driver-two-permissions.png` · the cost-visibility probe table in the same README (asserted by `domestic/migrations/tests/plt_cost_visibility.test.sql` DRV-01..07, ACC-01..05)
**Seats:** (demo seat → use the equivalent real-sign-in seat on the promoted desk; the mapping to the client's role catalogue is not confirmed, workbook GAP-S01)
- `deepa/board` (`lsp_management`): reads the matrix; sees cost and GP.
- `priya/ops` (`lsp_operations_manager`): reads the matrix.
- `raghav/ledger` (`lsp_accounts`), `meena/invoice` (`lsp_billing_specialist`): read the matrix.
- `ravi/pickup` (`lsp_driver`), `anita/airport` (`lsp_airport_staff`): read the matrix only; every other tab refused.
**Data:** the Broekman demo tenant from `domestic/scripts/seed-demo.sql` (roles from `scripts/seed-demo-plt.sql`); 48 shipments on the account at evidence time.

## Before you start
- Record the `develop` commit SHA as deployed (this checklist was prepared against `2e53508`).
- Record, by query, `select count(*) from public.roles` and the permission count of each `lsp_%` role from `public.trz_permission_matrix`. The 23 Aug evidence read 25 roles and management 23 permissions; later migrations (for example 075, which grants `tenant_settings.manage`) add permissions, so compare against the query, not against the old number.
- Each seat signs in through the promoted desk's real sign-in, not the demo username picker.

## Steps
| # | Action | Expected result | Requirement | Reproduces | Result |
|---|---|---|---|---|---|
| 1 | Sign in as `deepa/board`; open Roles | Header shows platform role `lsp_management`, **persona agrees**, and a permission count equal to the matrix query. The role comes from the server (`/plt/whoami` → `platform.account_role`), not from anything the desk sent | 1A-IAM-010 | `2026-08-23-admin/01-roles-matrix.png` | ☐ Pass ☐ Fail |
| 2 | Read the domestic role cards | One card per domestic role, each with the client's own words for the role, its surface (Mobile / Desktop), a **sees cost / no cost** and **sees GP / no GP** pill, its permission list, and who holds it on this account. Behind it: `select count(*) from public.trz_domestic_roles where client_source !~ 'scope brief'` → **0** | 1A-IAM-013 | `2026-08-23-admin/01-roles-matrix.png` | ☐ Pass ☐ Fail |
| 3 | Read the Driver card | Exactly **2** permissions: `shipments.view` and `shipments.pickup`; **no cost**, **no GP** | 1A-IAM-013, 1A-IAM-003 | `2026-08-23-admin/01-roles-matrix.png` | ☐ Pass ☐ Fail |
| 4 | Read "Every platform role, for comparison" | Every platform role with its hierarchy level and permission count. Behind it: `lsp_operations_manager` 13 · `lsp_management` 16 · `lsp_accounts` 17 · `lsp_driver` 25 · `lsp_airport_staff` 26 · `lsp_delivery_staff` 27 | 1A-IAM-013 | `2026-08-23-admin/01-roles-matrix.png` | ☐ Pass ☐ Fail |
| 5 | Pick one card (Driver) and compare with `select permission from public.role_permissions where role = 'lsp_driver'` | The card and the table agree row for row: the screen is the matrix, not a document about it | 1A-IAM-013 | `2026-08-23-admin/01-roles-matrix.png` | ☐ Pass ☐ Fail |
| 6 | As `priya/ops`, `raghav/ledger` and `meena/invoice` in turn, open Roles | Each header shows that seat's own `account_role` (`lsp_operations_manager`, `lsp_accounts`, `lsp_billing_specialist`), **persona agrees**, and that seat's card is highlighted | 1A-IAM-010 | `2026-08-23-admin/README.md` (probe table, role column) | ☐ Pass ☐ Fail |
| 7 | Sign in as `ravi/pickup`; open Roles | Header reads `lsp_driver`, **persona agrees**, **2 permissions**; his own card is highlighted; every other tab is disabled and gives its reason on hover | 1A-IAM-010, 1A-IAM-003 | `2026-08-23-admin/05-driver-two-permissions.png` | ☐ Pass ☐ Fail |
| 8 | Cost-visibility probe: as `ravi`, `anita` and a desk seat, count cost lines, buy rates, invoices, charge lines, GP facts and shipments on the same account | Field seats read **0** of every cost, invoice and GP kind but **still read all shipments** (48 at evidence time), so the zeros are about the kind of row and not a broken session. Desk seats read non-zero counts (evidence: 119 · 4 · 7 · 188 · 48 · 48) | 1A-IAM-003, 1A-VEN-010 | `2026-08-23-admin/README.md` probe table; `plt_cost_visibility.test.sql` DRV-01..07, ACC-01..05 | ☐ Pass ☐ Fail |

## Negative cases: a seat without the permission is refused
| # | Seat and action | Expected result | Requirement | Reproduces | Result |
|---|---|---|---|---|---|
| N1 | `ravi/pickup` calls `GET /plt/reference` directly (bypassing the disabled tab) | The **server** answers 403: *"You need one of reference_data.view, reference_data.manage on this account to read the reference tables."* | 1A-IAM-003 | `2026-08-23-admin/05-driver-two-permissions.png` (README §05) | ☐ Pass ☐ Fail |
| N2 | `ravi/pickup` calls `GET /plt/vendors` directly | 403: *"You need one of vendors.view, vendors.manage, partners.manage on this account to read the partner network."* | 1A-IAM-003, 1A-VEN-010 | `2026-08-23-admin/05-driver-two-permissions.png` (README §05) | ☐ Pass ☐ Fail |
| N3 | `ravi/pickup` tries to assert a better role: `POST /rol/members/role` with his own user id and `"role":"owner"` | 403: *"You need one of members.manage, roles.manage on this account to change a member's role."* His role is unchanged on the next `/plt/whoami`. The client cannot assert a role | 1A-IAM-010, 1A-IAM-003 | `2026-08-23-role-management/README.md` §05 | ☐ Pass ☐ Fail |
| N4 | `deepa/board` looks for a way to change what a role holds | There is no control on Roles that edits a permission, and no backend route writes `role_permissions` (`authenticated` holds select only: `apps/web/supabase/migrations/20221215192558_schema.sql`, the `role_permissions` revoke and grant). Changing the matrix is a migration, not a screen act | 1A-IAM-013 | `2026-08-23-admin/01-roles-matrix.png` (read-only page) | ☐ Pass ☐ Fail |

## Checked against TRZ-035
| TRZ-035 acceptance | How this checklist covers it |
|---|---|
| Available to management and ops seats per the permission matrix | Steps 1 and 6: management and the ops desk both read Roles (`/plt/roles` needs no permission); step 7 and N1–N3 show a field seat reaches the matrix but nothing else |
| Served by the backend API | Every step reads `/plt/whoami` and `/plt/roles`; N1–N3 are made against the API directly, so the refusal is the server's |
| Screen-specific clause | Not applicable to this screen |

CR-42: these steps run on the promoted desk with real sign-in, served by the backend API; the harness evidence they reproduce is unchanged.

## Not covered, or open
- **The seven generic roles (CR-42 note on TRZ-035)** are not in the harness evidence. The evidence shows five domestic roles added beside the platform's own (six `lsp_%` roles are listed, `lsp_operations_manager` being an older platform role), while the client's decided catalogue has nine (Ops user, Ops supervisor, Airport team, Finance user, Finance manager, Product Manager, Business Head, Admin, Auditor; GAP-S01). TRZ-035 must add the seven generic roles; their expected cards cannot be written from evidence yet.
- **Workspaces, tool entitlements, branches and portal grants** (CR-42) are not in the evidence. TRZ-035 content; expected results to be written when it lands.
- **Provider and customer wording** (CR-42): the evidence uses Broekman / `lsp_` wording. To be checked once TRZ-035 changes it.
- **1A-IAM-014 maker-checker for user and role changes** (maker Admin, checker Business Head) is **not built**. No step can pass it.
- **Hierarchy disagreement:** `lsp_operations_manager` (13) out-ranks `lsp_management` (16), so management cannot hand out the ops role; the client's brief describes management as the senior seat. Founder decision, open.
- Permission counts per role have moved since 23 Aug (step 1 note); the evidence numbers are not themselves a pass mark.
- **Checked on `2e53508`:** `routes/plt.ts`, `routes/rol.ts` and `ui-harness/src/admin/Roles.tsx` are unchanged since the draft, and none of the migrations added since (dom117 to dom130 and the four October platform fixes) writes `role_permissions`, so the matrix, the counts and the refusal sentences above still hold.

## Recording
Record the commit SHA, the seat, and a screenshot plus the rows behind it for each step. Raise
failures with the "Bug Report" issue form, labelled `defect` and its severity under
`domestic/docs/test-strategy.md` §5 (anything touching isolation, cost visibility, tax identity or numbering is never below S2). Triage and priority: see the [README](README.md#how-to-run-them).
