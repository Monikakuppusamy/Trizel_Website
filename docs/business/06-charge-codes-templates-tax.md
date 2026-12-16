# Charge Codes, Templates & Tax

The shared "vocabulary and pricing-building-blocks" layer that sits underneath rate cards and invoice
audit: the canonical charge-code catalog, per-vendor code mappings, reusable charge templates, and the
tax model. This doc explains what each is, who manages it, and the workflows.

**Last reviewed:** 2026-11-23 (TRZ-526: the account-side services placeholder page is removed)

> Prerequisites: [Accounts & RBAC](./01-accounts-rbac.md), [Rate cards](./02-rate-cards.md).
> Feature code: `apps/web/app/home/[account]/{charge-codes,charge-templates,units-of-measurement}/`
> and `settings/{charge-code-mappings,tax-rates}/`; admin at `apps/web/app/admin/{charge-codes,tax-management,uom-management,service-types}/`.

---

## 1. Why this layer exists

Rate cards and invoices both need to talk about the *same* charges in the *same* language. This layer
provides that:

- **Charge codes** — the canonical catalog every charge references (global, super-admin owned).
- **Vendor charge-code mappings** — translate a vendor's private codes into canonical ones (so invoice
  audit can match).
- **Charge templates** — reusable, location-scoped charge bundles an LSP applies to rate cards.
- **Tax** — jurisdictions → tax types → account-specific rates, applied to template charges.
- **UoM / service types / carrier tariffs** — supporting reference data.

---

## 2. Charge codes (the canonical catalog)

A charge code is a **numeric-keyed canonical billing line** (e.g. `1024 THC Origin`, `2003 Base Rate`,
`3031 Customs Clearance`). Table `charge_codes`.

- **Segment** (`ORG` / `PTP` / `DEST` / `MGMT`) classifies where in the journey the charge sits — this
  is the authority for charge segmentation everywhere (never a numeric range).
- **The `9999` "Other" fallback:** when a real charge isn't in the catalog, users pick code `9999`
  ("Other Charge") and disambiguate by **charge name + UoM**. Multiple `9999` charges can coexist on one
  lane (special uniqueness handling).
- **Global, not account-scoped** — the catalog is shared across all tenants.

**Who manages it:** **super admin only** (`admin/charge-codes/`, `AdminGuard`) — create/edit/import/delete.
**Who views it:** any account member (`home/[account]/charge-codes/`, read-only, grouped by segment).

---

## 3. Vendor charge-code mappings

Vendors put their own codes/labels on invoices (e.g. "ADM", "1024"). A mapping row translates each to a
canonical `charge_codes` id, so **invoice audit can match a vendor's line to the rate card**.

- Table `vendor_charge_code_mappings` (`vendor_account_id`, `vendor_charge_code` text, →
  `trizel_charge_code_id`), unique per `(vendor, code)`.
- **Who manages:** the account (LSP/vendor) itself — `settings/charge-code-mappings/`, via the REST route
  `api/vendor/charge-code-mappings` (GET/POST/PUT/DELETE). RLS scopes each account to its own mappings.

This is the bridge that makes cross-vendor invoice validation work — see
[Invoice audit §6](./03-invoice-audit.md#6-validation--how-a-line-is-checked-against-the-rate-card).

---

## 4. Charge templates (LSP-only, reusable charge bundles)

A charge template is a **reusable, location-scoped set of charges** an LSP defines once and applies to
many rate-card lanes (e.g. "China → Australia FCL sea" → THC Origin + Base Rate + Docs + Customs). It
cuts repetitive data entry and keeps pricing consistent. **Only LSP accounts** can access templates
(enforced at the page level).

### Structure (v2 "location-based")

- `charge_templates` — header: name, `publish_status` (`draft`/`published`/`propagating`/`propagated`),
  plus legacy single-location columns (kept for back-compat).
- `charge_template_charges` — the charge lines (code, UoM, currency, amount; percentage charges reference
  base charges via `base_charge_code_ids`).
- `charge_template_charge_taxes` — per-charge tax rows (override rate or fall back to account rate).
- **Multi-location junctions** — a template can target *lists* of places/modes via junction tables:
  transport modes, container types/sizes, origins, POLs, PODs, destinations, and origin/destination
  countries. An **empty junction = wildcard** (matches all); max 50 entries per dimension.

### How a lane finds its template

`get_matching_charge_template(...)` scores candidates: exact location match = 1.0, country fallback =
0.5, wildcard = 0.0, plus points for specific transport/container. **Tiebreaker: narrowness** (fewer
selections = more specific wins), then oldest.

### Attaching to rate cards

`rate_card_charges` carries linkage columns: `charge_template_id` (current link, cleared on manual edit),
`original_template_id` (preserved after unlink), `is_template_linked`, `template_snapshot`, and override
tracking (`is_overridden`, `overridden_fields`). A backfill flow can link *existing* rate-card charges to
a template **without changing amounts**.

**Who manages templates:** requires the **`rate_cards.manage`** permission (and an LSP account). All CRUD,
junction editing, versioning, deviations, and publish/propagate go through
`charge-templates/_lib/server/charge-template-actions.ts`.

---

## 5. Template versioning & propagation

When an LSP changes a template, the change can flow out to the rate cards that use it — but only when the
LSP **explicitly publishes** (no silent auto-apply in the current flow).

- **Versions** (`charge_template_versions`) — each publish snapshots the full template (header + charges +
  junctions + taxes) with a version number and change summary.
- **Deviations** (`charge_template_deviations`) — tracks acknowledged differences when a template deviates
  from a more general "parent" template it inherits from (`EXCLUDED` / `MODIFIED` / `ADDED`).
- **Propagation workflow (explicit publish):**
  1. **Preview impact** — `getPublishImpact` shows how many linked rate cards are affected (total, linked,
     overridden).
  2. **Publish** — sets `publishing`, snapshots a version, creates a `template_update_batches` batch, and
     for each linked rate card calls `propagate_template_to_rate_card`.
  3. **Propagate** — for an **approved** card it creates a **new draft version** (v+1) with the updated
     charges; for a **draft** card it updates in place. **Charges marked `is_overridden` are preserved**
     (the LSP's manual overrides win). Batch completes; affected users can be notified.

So propagation respects both approval state (never edits an approved card in place — it versions) and
manual overrides.

---

## 6. Tax

A three-tier model:

| Tier | Table | Managed by | What |
|------|-------|-----------|------|
| **Jurisdiction** | `tax_jurisdictions` | Super admin | A tax region (IN, SG, DE…) |
| **Tax type** | `tax_types` | Super admin | A tax within a jurisdiction (CGST, SGST, VAT…) with a guidance `default_rate` |
| **Account rate** | `account_tax_rates` | Team admin | The account's *effective* rate for a tax type, with validity dates |

Applied to charges via `charge_template_charge_taxes.override_rate` (NULL → fall back to the account rate).

**Permissions:** `tax_rates.view` (owner, invoice_admin/approver/processor/viewer, member) and
`tax_rates.manage` (owner, invoice_admin). Jurisdictions/types are **super-admin** managed
(`admin/tax-management/`); account rates are managed at `settings/tax-rates/` and authorized via RLS
(`tax_rates.manage`).

---

## 7. UoM, service types & carrier tariffs

- **Units of Measurement** (`units_of_measurement`) — global lookup (M3, CNT, %, EA, DAY…). Super-admin
  managed (`admin/uom-management/`, also manages container sizes); any member can view
  (`home/[account]/units-of-measurement/`).
- **Service types** (`service_types`) — global (FCL, LCL, Air Freight…). Super-admin managed
  (`admin/service-types/`). There is no account-side services page: the placeholder was removed by TRZ-526.
- **Carrier tariffs / tiered charges** (`carrier_tariffs`, `carrier_tariff_bands`, `event_trigger_types`) —
  for event-triggered tiered charges (detention, demurrage, storage) where the amount depends on days/
  bands. Charge codes can be marked `is_tiered` with a `tier_uom_id` (e.g. DAY). No dedicated UI route —
  consumed by rate-card + invoice-audit logic.

---

## 8. Who can do what

| Capability | Gate |
|------------|------|
| Charge-code **catalog** create/edit/import/delete | **Super admin** |
| Charge-code **view** | Any account member |
| **Vendor charge-code mappings** | Account members (own account) |
| **Charge templates** — all CRUD, versioning, publish/propagate | **`rate_cards.manage`** + LSP account |
| **Tax jurisdictions & types** | **Super admin** |
| **Account tax rates** manage / view | `tax_rates.manage` / `tax_rates.view` |
| **UoM / service types / container sizes** manage | **Super admin** |
| UoM / service types **view** | Any account member |

---

## Key files & references

- Charge codes: `admin/charge-codes/_lib/charge-codes-actions.ts`; view
  `home/[account]/charge-codes/`. Table `charge_codes` (migration `20250617120006`, common seed
  `20250708200000`, `9999` in `20250731042214`).
- Vendor mappings: `api/vendor/charge-code-mappings/route.ts`; table `vendor_charge_code_mappings`
  (`20250710130000`).
- Charge templates: `home/[account]/charge-templates/_lib/server/charge-template-actions.ts` (hub),
  `template-propagation.service.ts`, `template-version.service.ts`, `template-inheritance.service.ts`.
  Migrations: v2 rebuild `20251128075808`, multi-location junctions `20260405225946`, propagation
  `20260407122353`.
- Tax: `admin/tax-management/`, `settings/tax-rates/`; migrations `20251201021037…021449`.
- Tables: `charge_codes`, `vendor_charge_code_mappings`, `charge_templates` (+ charges, taxes, junctions,
  versions, deviations), `template_update_batches`, `tax_jurisdictions`, `tax_types`, `account_tax_rates`,
  `units_of_measurement`, `service_types`, `carrier_tariffs` → see [Data model](../database/01-data-model.md).

**Related:** [Rate cards](./02-rate-cards.md) · [Invoice audit](./03-invoice-audit.md) ·
[Admin & master data](./07-admin-master-data.md)
