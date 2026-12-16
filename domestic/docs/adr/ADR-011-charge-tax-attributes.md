# ADR-011 · Where the SAC code and GST rate of a charge live

**Status** Accepted for the demo build (TRZ-FIN lane, migration `011_charge_tax_attributes.sql`, since renamed to
`20260823140012_dom011_charge_tax_attributes.sql` — ADR-016)
**Date** 22 August 2026
**Closes** the first half of `AT-FIN-006` (SAC on charge lines), which `docs/15` row 7 records as READY

## Context

`docs/01` §13.2 maps every domestic charge code to a SAC code and a GST treatment:
`FREIGHT`/`DUE_CARRIER`/`DELIVERY`/`TRANSPORT` → 996531, `PICKUP`/`HALTING` → 996532,
`DOCKET`/`HANDLING`/`PACKING`/`LOADING`/`FORKLIFT`/`OTHER` → 996763, and `MATHADI` as a
**disbursement**: no SAC, 0 % GST, its own line. An invoice cannot be generated without this map.

The platform already has a charge catalogue, `public.charge_codes`. Read against the live
baseline it is:

- **global**, not per-account (`20250617120015_make_service_types_charge_codes_global.sql`:
  RLS with `_global` policies, `GRANT SELECT … TO authenticated`)
- keyed by `charge_code INTEGER` (1024 "THC Origin", 2003 "Base Rate", 9999 "Other Charge") —
  13 rows on a fresh build, all ocean/freight-forwarding shaped
- carrying **no** `sac_code`, **no** tax rate and **no** disbursement flag

Three things were therefore true at once: the codes `docs/01` names do not exist in the
catalogue; the catalogue has nowhere to put a SAC or a rate; and the catalogue is global, so a
per-tenant rate could not live there even if the columns existed.

## Decision

**A new per-account extension table, `public.charge_tax_attributes`, keyed by the TEXT charge
code. `public.charge_codes` is not altered.** An optional `platform_charge_code_id` FK lets a row
point at the platform catalogue where a sensible counterpart exists, without depending on one.

The **GST rate is data on the row**, not a constant in code. The literal `18` appears exactly once
in the whole finance chain: as the seeded value of the `tenant_config` key `gst.default_rate_pct`.
`seed_default_charge_tax_attributes()` reads that key to seed the catalogue and **raises `FN003`
if it is absent** rather than falling back to a compiled-in number. `determineGst()` (`gst.ts`)
already takes the rate as a parameter, and every invoice line records the rate it was taxed at.

## Rationale

- **`BLK-05` drift.** The declarative `schemas/` directory is stale (27 of 44 tables drift,
  ~100+ columns missing), so a generated migration would emit `DROP COLUMN` against whatever it
  does not know about. The operating rule from that finding is hand-written migrations only and
  **do not alter platform tables**. Adding `sac_code`/`gst_rate_pct` to `charge_codes` would put
  new columns on a table whose declarative file already disagrees with production.
- **Tax attributes are tenant facts, not reference data.** `docs/isolation-convention.md` §5 is
  explicit: a global read-only table is correct only where the value means the same thing for
  every account. A GST rate does not — slabs change, and a second tenant may bill a code
  differently. The moment it varies per tenant it needs the four-verb policy template, which a
  global table cannot give it.
- **`REQ-PLT-06` configuration over hardcoding.** The proposal hard-codes "GST 18 %". Encoding
  that as a rate column plus one config key means a slab change is an `UPDATE`, not a release.
- **It composes.** `lr_charge_lines` snapshots `sac_code` and `is_disbursement` at the moment a
  line is added, so a later catalogue edit cannot silently restate an issued invoice; the rate is
  resolved at generation and stored per invoice line.

## Consequences

**Accepted:** two catalogues exist. A charge code known to the domestic build is not automatically
known to the platform's rate-card screens, and `charge_tax_attributes.charge_code` is validated by
a CHECK (uppercase, 2–32 chars) rather than by an FK to `charge_codes`.

**Mitigation:** `platform_charge_code_id` is the join when Malvin decides the two catalogues should
converge; `chargeLineService.validateChargeLines()` refuses any line whose code is absent or
inactive, so a typo cannot reach an invoice.

**Revisit when:** D-GIT lands and the real repository can be changed — at which point the right
question for Malvin is whether `charge_codes` should gain an `account_id` and these columns
outright. That is a platform decision, not ours to take unilaterally (same posture as the
`config.toml` `schema_paths` recommendation in `BLK-05`).

## Evidence

- Platform catalogue shape · `20250617120006_charge_codes_schema.sql`,
  `20250617120015_make_service_types_charge_codes_global.sql`; 13 rows, integer-keyed, no SAC
  column, on the clean-room baseline.
- The map itself · `docs/01-requirement-baseline.md` §13.2.
- The rule against altering platform tables · `docs/BLK-05-declarative-schema-drift.md` §4.
- Proven · `migrations/tests/fin_isolation.test.sql` (43/43): the four-verb template on the new
  table, the seed writing 13 codes at the account's configured rate, the disbursement shape CHECK
  refusing a SAC-less taxable code and a rated disbursement, and `FN003` when
  `gst.default_rate_pct` is not configured.
