# ADM-05 · Notification settings · acceptance checklist

**Task:** prepared under TRZ-254 · checked against commit `2e53508` · executed under TRZ-138 on `develop` · accepts TRZ-035
**Desk:** promoted administration desk → Notifications. Harness equivalent: `domestic/packages/ui-harness/src/admin/Notifications.tsx`
**Server:** `domestic/packages/demo-api/routes/plt.ts` · `GET /plt/notification-settings` needs one of `notifications.view`, `notifications.manage`, `notifications.dispatch` · `POST /plt/notification-settings` needs `notifications.manage`; behind it `public.trz_set_notification_config` is the authority and branches on `tenant_config` `notifications.settings_owner`
**Requirements (workbook v0.3):** 1A-NOT-001, 1A-NOT-002, 1A-NOT-003 (open), 1A-CUS-002, 1A-IAM-003
**Harness evidence reproduced:** `domestic/docs/evidence/2026-08-23-admin/README.md` · `03-notification-settings.png` · `05-driver-two-permissions.png`; `packages/domain/tests/pltNegativePaths.integration.test.ts`
**Seats:** (demo seat → equivalent real-sign-in seat; role mapping unconfirmed, GAP-S01)
- `deepa/board` (`lsp_management`): `notifications.view` + `.manage`; reads and changes.
- `priya/ops` (`lsp_operations_manager`): `notifications.view` + `.manage` + `.dispatch`; reads and changes.
- `raghav/ledger` (`lsp_accounts`), `meena/invoice` (`lsp_billing_specialist`): `notifications.view`; read only.
- `ravi/pickup` (`lsp_driver`): none; refused.
**Data:** from `domestic/scripts/seed-demo.sql`: customer `DEMO-C1` Sample Industries Pvt Ltd with 13 `notification_configs` rows (all enabled) and three contacts (ops Priya Natarajan, finance Accounts Payable, destination agent Bombay Cargo Agents · BOM); `notifications.settings_owner` = `"ops_managed"`.

## Before you start
- Record the `develop` commit SHA as deployed (prepared against `2e53508`).
- Record `select count(*) from public.notification_configs where customer_id = <DEMO-C1>` and the value of `notifications.settings_owner`.
- Choose one cell to toggle in step 8 and note its current state; put it back at the end.

## Steps
| # | Action | Expected result | Requirement | Reproduces | Result |
|---|---|---|---|---|---|
| 1 | Sign in as `deepa/board`; open Notifications; select `DEMO-C1` | Pill *"You may change these"*. **Every** event × channel is shown, configured or not: 14 event rows at evidence time, the client's own wording quoted under each canonical name | 1A-NOT-002 | `2026-08-23-admin/03-notification-settings.png` | ☐ Pass ☐ Fail |
| 2 | Find the events the client list does not name | Two rows flagged **NOT ON THE CLIENT LIST**; no configured event is hidden (the read unions the catalogue with what is configured) | 1A-NOT-002 | `2026-08-23-admin/03-notification-settings.png` | ☐ Pass ☐ Fail |
| 3 | Find `VEHICLE_NUMBER_NOTIFICATION` | Row present and configured | 1A-NOT-002 | `2026-08-23-admin/03-notification-settings.png` | ☐ Pass ☐ Fail |
| 4 | Compare cells with rows | On cells match the 13 enabled `notification_configs` rows; configured events are `DELIVERY_COMPLETED · INVOICE_ISSUED · LR_ASSIGNED · PICKUP_COMPLETED · POD_CAPTURED · POD_RECEIVED · PRE_ALERT_GENERATED · SPEND_EXHAUSTED · SPEND_THRESHOLD_REACHED · VEHICLE_NUMBER_NOTIFICATION`. A cell never configured reads **—**, which the legend says is not the same as Off | 1A-NOT-001 | `2026-08-23-admin/03-notification-settings.png` | ☐ Pass ☐ Fail |
| 5 | Read the owner statement | The screen states settings are **ops-managed** and names the reversal; `notifications.settings_owner` = `"ops_managed"` | 1A-NOT-001 | `2026-08-23-admin/03-notification-settings.png` | ☐ Pass ☐ Fail |
| 6 | Read the recipients of `PRE_ALERT_GENERATED` by email | 2 contacts: the customer's ops contact and the destination agent (DEC-21) | 1A-CUS-002, 1A-NOT-001 | `2026-08-23-admin/03-notification-settings.png` | ☐ Pass ☐ Fail |
| 7 | Read the WhatsApp column | Shown **disabled with its reason**, not omitted: the channel set is email and in-app only in 1A | 1A-NOT-001 | `2026-08-23-admin/03-notification-settings.png` | ☐ Pass ☐ Fail |
| 8 | Sign in as `priya/ops`; switch the chosen On cell off, then on again | Cell reads **Off** (configured, switched off), visibly different from **—**; the row's `enabled` follows; then back to On | 1A-NOT-001 | `POST /plt/notification-settings` (no screenshot) | ☐ Pass ☐ Fail |

## Negative cases: a seat without the permission is refused
| # | Seat and action | Expected result | Requirement | Reproduces | Result |
|---|---|---|---|---|---|
| N1 | `ravi/pickup`: hover Notifications, then call `GET /plt/notification-settings` | Tab disabled with its reason; the **server** answers 403: *"You need one of notifications.view, notifications.manage, notifications.dispatch on this account to read notification settings."* | 1A-IAM-003 | `2026-08-23-admin/05-driver-two-permissions.png`; `pltNegativePaths.integration.test.ts` | ☐ Pass ☐ Fail |
| N2 | `raghav/ledger`: open Notifications, then call `POST /plt/notification-settings` for one cell | Screen: pill *"Read only for your role"*, toggles disabled. Server: 403 *"You need one of notifications.manage on this account to change notification settings."* Nothing changed | 1A-IAM-003 | route check in `plt.ts`; `pltNegativePaths.integration.test.ts` | ☐ Pass ☐ Fail |

## Checked against TRZ-035
| TRZ-035 acceptance | How this checklist covers it |
|---|---|
| Available to management and ops seats per the permission matrix | Steps 1–7 as management; step 8 as the ops desk, which holds `notifications.manage` per dom061; N2 shows a read-only desk seat |
| Served by the backend API | Every read and toggle goes through `/plt/notification-settings`; N1 and N2 are made against the API |
| Screen-specific clause | Not applicable to this screen |

CR-42: these steps run on the promoted desk with real sign-in, served by the backend API; the harness evidence they reproduce is unchanged.

## Not covered, or open
- **Templates and template versioning** (1A-NOT-003): no screen is built. Open.
- **A customer editing its own settings**: deliberately absent (ops-managed decision, ADR-016). The `customer_editable` database branch exists and is tested, but there is no screen to accept.
- **That a rule actually sends** (dispatch) is not shown here; it belongs to the notification dispatch checks.
- **Maintaining contacts** (1A-CUS-002): contacts are read here, not edited; a configured event with no contact sends nothing.
- WhatsApp is excluded from 1A (client scope brief §22, DEC-21).
- **Tab and route disagree by one permission:** the harness tab needs `notifications.view` or `notifications.manage` (`App.tsx`), while `GET /plt/notification-settings` also admits `notifications.dispatch`. A seat holding only `.dispatch` would see the tab disabled and still be served by the API. No seeded role is in that state; courtesy defect only.
- **Checked on `2e53508`:** `routes/plt.ts`, `Notifications.tsx` and dom064/dom065 are unchanged since the draft; dom124's new gate is on `notification_dispatches`, not `notification_configs`.

## Recording
Record the commit SHA, the seat, and a screenshot plus the rows behind it for each step. Raise
failures with the "Bug Report" issue form, labelled `defect` and its severity under
`domestic/docs/test-strategy.md` §5 (anything touching isolation, cost visibility, tax identity or numbering is never below S2). Triage and priority: see the [README](README.md#how-to-run-them).
