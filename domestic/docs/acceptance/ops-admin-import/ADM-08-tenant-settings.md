# ADM-08 · Tenant settings and supplier identity · acceptance checklist

**Task:** prepared under TRZ-254 · checked against commit `2e53508` · executed under TRZ-138 on `develop` · accepts TRZ-035
**Desk:** promoted administration desk → Settings. Harness equivalent: `domestic/packages/ui-harness/src/admin/Settings.tsx`
**Server:** `domestic/packages/demo-api/routes/cfg.ts` · `GET /cfg/settings`, `POST /cfg/settings`, `DELETE /cfg/settings?key=` need `tenant_settings.manage` (not the broader `settings.manage`); asked again inside `trz_tenant_settings` / `trz_set_tenant_config` and refused by migration 075's restrictive policies · `GET /cfg/supplier-identity` is open to any signed-in seat (it is what the document generator asks). Documents: `GET /doc/invoices/:id/preview`.
**Requirements (workbook v0.3):** 1A-PLT-005, 1A-PLT-006, 1A-DOC-002, 1A-IAM-003
**Harness evidence reproduced:** `domestic/docs/evidence/2026-08-23-tenant-settings/README.md` · `01-settings-registry.png` · `02-supplier-verdict-default.png` · `03-banner-survives-the-flag.png` · `04-ops-desk-refused.png` · `05-tax-invoice-with-flag-set.html`; `domestic/migrations/tests/cfg_tenant_settings.test.sql` (BAN-01..09, WR-03, WR-08, MEM-01)
**Seats:** (demo seat → equivalent real-sign-in seat; role mapping unconfirmed, GAP-S01)
- `deepa/board` (`lsp_management`): `tenant_settings.manage`; reads and changes settings.
- `priya/ops` (`lsp_operations_manager`): holds `settings.manage` but **not** `tenant_settings.manage`; refused.
- `raghav/ledger` (`lsp_accounts`): refused settings; previews the tax invoice in step 5.
- `ravi/pickup` (`lsp_driver`): refused.
**Data:** from `domestic/scripts/seed-demo.sql` via `public.seed_default_supplier_identity`: `supplier.legal_name` = Broekman Demo Logistics Private Limited · `supplier.gstin` = `33AAACB0000B1Z9` · `supplier.pan` = `AAACB0000B` · `supplier.cin` = `U63090TN2026PTC000000` · `supplier.identifiers_verified` = `false` · `supplier.identity_placeholder` (read only). Invoice `BLIS/INV/26-27/09006`. Test identity for steps 6–7, from BAN-05: GSTIN `33ZZZZZ9999Z9Z9`, PAN `ZZZZZ9999Z`, CIN `U63090TN2026PTC999999`, legal name Broekman Logistics India Private Limited.

## Before you start
- Record the `develop` commit SHA as deployed (prepared against `2e53508`).
- Record the four supplier values and the flag; steps 6–8 change them and **must** be put back. Do not issue, send or file any document while they are changed.
- Steps 6–7 use invented test identifiers on `develop` only, never on `qa` or production.

## Steps
| # | Action | Expected result | Requirement | Reproduces | Result |
|---|---|---|---|---|---|
| 1 | Sign in as `deepa/board`; open Settings | Seven groups built from the registry: Supplier identity (13), Invoicing and GST (11), Weights (7), Numbering (3), Notifications (3), Operations board (3), LR options (1) = 41 keys. Behind it: 36 stored rows (1 a per-customer override), 6 on the product default, **0 stored but unregistered** | 1A-PLT-005 | `2026-08-23-tenant-settings/01-settings-registry.png` | ☐ Pass ☐ Fail |
| 2 | Read the row states | Each row says **product default** or **set by this tenant**; `lr.number_format` and the six volumetric divisors carry a **required** chip | 1A-PLT-005 | `2026-08-23-tenant-settings/01-settings-registry.png` | ☐ Pass ☐ Fail |
| 3 | Read the Supplier identity group | The four values above, flag `false`, `supplier.identity_placeholder` shown read only; verdict chip **"Documents carry the placeholder banner"** | 1A-PLT-006 | `2026-08-23-tenant-settings/02-supplier-verdict-default.png` | ☐ Pass ☐ Fail |
| 4 | Set `supplier.identifiers_verified` to `true` **through the screen**, changing nothing else | Verdict still **"Documents carry the placeholder banner"**, flag shows *yes*. Behind it: `trz_supplier_identity(...)` → `is_placeholder` true, `placeholder_fields` `["cin","gstin","legal_name","pan"]`, `show_placeholder_banner` **true**; the row's `updated_by` = deepa with the time | 1A-PLT-006, 1A-PLT-005 | `2026-08-23-tenant-settings/03-banner-survives-the-flag.png` | ☐ Pass ☐ Fail |
| 5 | With the flag still `true`, sign in as `raghav/ledger` and preview `BLIS/INV/26-27/09006` | The rendered invoice still carries the `placeholder-strip`, the diagonal **PLACEHOLDER IDENTIFIERS** watermark, the headline *"PLACEHOLDER REGISTRATION NUMBERS — NOT A VALID DOCUMENT"*, and GSTIN `33AAACB0000B1Z9` / PAN `AAACB0000B` | 1A-DOC-002, 1A-PLT-006 | `2026-08-23-tenant-settings/05-tax-invoice-with-flag-set.html` | ☐ Pass ☐ Fail |
| 6 | As `deepa`: set the flag back to `false`, then set the four identity fields to the test identity | `is_placeholder` becomes **false**, but the banner **stays** (nobody has confirmed the new numbers) | 1A-PLT-006 | BAN-05, BAN-06 in `cfg_tenant_settings.test.sql` (no screenshot) | ☐ Pass ☐ Fail |
| 7 | Now set `supplier.identifiers_verified` to `true` | Only now does the verdict clear: `show_placeholder_banner` **false**; a preview no longer carries the strip. **Supplier identity can be set, and both conditions were needed** | 1A-PLT-006, 1A-DOC-002 | BAN-07 (no screenshot) | ☐ Pass ☐ Fail |
| 8 | Restore: flag `false`, then the four as-shipped values | Verdict back to **"Documents carry the placeholder banner"**; values match the "Before you start" record | 1A-PLT-006 | `2026-08-23-tenant-settings/02-supplier-verdict-default.png` | ☐ Pass ☐ Fail |

## Negative cases: a seat without the permission is refused
| # | Seat and action | Expected result | Requirement | Reproduces | Result |
|---|---|---|---|---|---|
| N1 | `priya/ops`: hover Settings, then call `GET /cfg/settings` | Tab disabled, *"Your role does not hold tenant_settings.manage"*. The **server** answers 403: *"You need one of tenant_settings.manage on this account to read this account's configuration."* — although she holds `settings.manage` | 1A-IAM-003, 1A-PLT-005 | `2026-08-23-tenant-settings/04-ops-desk-refused.png` | ☐ Pass ☐ Fail |
| N2 | `ravi/pickup` calls `POST /cfg/settings` with key `lr.number_format` | 403: *"You need one of tenant_settings.manage on this account to change lr.number_format."* Value unchanged | 1A-IAM-003 | `2026-08-23-tenant-settings/README.md` §04 | ☐ Pass ☐ Fail |
| N3 | `raghav/ledger` calls `GET /cfg/settings` and `POST /cfg/settings` | 403 with the same sentences: accounts does not set tenant configuration | 1A-IAM-003 | route check in `cfg.ts`; MEM-01 (exactly three roles hold the permission) | ☐ Pass ☐ Fail |
| N4 | The flag alone: steps 4–5 read as a refusal | Setting `supplier.identifiers_verified` to `true` with placeholder values does **not** clear the banner on the screen or on the document (`show_placeholder_banner = (not identifiers_verified) OR is_placeholder`) | 1A-PLT-006, 1A-DOC-002 | `2026-08-23-tenant-settings/03-banner-survives-the-flag.png`; BAN-04 | ☐ Pass ☐ Fail |
| N5 | `deepa/board` sets `volumetric_divisor.AIR_A2A` to `banana`, then sets an unregistered key | 400 with the key's own message, nothing stored; an unregistered key is 404 — the screen cannot invent keys | 1A-PLT-005 | `cfg.ts` (registry parse; no screenshot) | ☐ Pass ☐ Fail |

## Checked against TRZ-035
| TRZ-035 acceptance | How this checklist covers it |
|---|---|
| Available to management and ops seats per the permission matrix | Steps 1–8 as management. Per migration 075 only `owner`, `lsp_owner` and `lsp_management` hold `tenant_settings.manage`, so the ops desk is **refused** (N1). That is the matrix, and it matches 1A-PLT-005's own words ("a settings screen restricted to management"); whether the ops supervisor should hold it is open |
| Served by the backend API | Every read and write goes through `/cfg/*`; N1–N3 and N5 are made against the API |
| Tenant settings can set supplier identity with the two-condition banner rule intact | Steps 4–8 and N4: the flag alone does not clear the banner (4, 5, N4); changed values alone do not (6); changed **and** confirmed does (7) |

CR-42: these steps run on the promoted desk with real sign-in, served by the backend API; the harness evidence they reproduce is unchanged.

## Not covered, or open
- **"Changes audited with old value" (1A-PLT-005) is not met.** Migration 075 stamps `updated_by` and `updated_at` only and states it keeps no history; the old value is not recorded anywhere. Raise against TRZ-035 or the owning task. Still true on `2e53508`: no migration after dom075 adds a history for `tenant_config`.
- **Steps 6–7 have no screenshot**; they reproduce pgTAP BAN-05..07 on the desk for the first time.
- **Broekman's real registrations** are not known (ASM-11); every supplier value on `develop` is a placeholder by design.
- **`settings.manage` is held by ten roles** including `vendor` and `subcontractor`; this screen does not use it, but other surfaces might. Recorded finding.
- Removing a stored key (`DELETE /cfg/settings`) to fall back to the product default is not exercised; the screen has a restore control (`Settings.tsx`, *"… restored to the product default."*), but no evidence shows it.
- **Checked on `2e53508`:** `routes/cfg.ts`, `Settings.tsx`, dom074 to dom076 and `cfg_tenant_settings.test.sql` are unchanged since the draft; dom129 only revokes TRUNCATE on `tenant_config`.

## Recording
Record the commit SHA, the seat, and a screenshot plus the rows behind it for each step. Raise
failures with the "Bug Report" issue form, labelled `defect` and its severity under
`domestic/docs/test-strategy.md` §5 (anything touching isolation, cost visibility, tax identity or numbering is never below S2). Triage and priority: see the [README](README.md#how-to-run-them).
