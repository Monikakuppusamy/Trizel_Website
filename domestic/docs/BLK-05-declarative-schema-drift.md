# BLK-05 — RESOLVED · declarative schema drift

**22 Aug 2026 · task T-0204 · verified against the live 493-migration baseline database**

## Verdict

BLK-05 is **not** the "duplicate `purchase_orders` definition" it was recorded as. The duplicate is
harmless. The real defect sitting underneath it is **systemic staleness of the declarative
`schemas/` directory**, and it is a data-loss trap rather than a clarity problem.

**Operating rule for every TRZ-DB session, effective now: write migrations BY HAND. Never run
`supabase db diff` or any declarative-schema generation against this repository.**

## 1 · The duplicate is a no-op

`public.purchase_orders` is created by two migrations one day apart:

| File | Lines | Effect |
|---|---|---|
| `20260328214331_create_purchase_orders.sql` | 288 | **Wins** — runs first, creates the table |
| `20260329000000_create_purchase_orders_tables.sql` | 158 | **No-op** — 7 × `create table if not exists` |

Both use `if not exists`, so the second silently does nothing. Runtime confirms one table with 20
columns. This is why 493/498 migrations still apply cleanly: the duplication is inert.

## 2 · The real defect

`supabase/config.toml` line 109 declares `schema_paths = ["./schemas/*.sql"]`, enabling Supabase's
**declarative** workflow, where `schemas/*.sql` is the *desired state* and `supabase db diff`
generates migrations to reach it. Those files have not kept pace with the migrations.

Measured across the 44 tables parsed from `schemas/` against the built database:

- **27 of 44 tables drift.**
- Roughly **150 columns exist in the database but are absent from the declarative files.**
  Spot-verification of 6 sampled columns confirmed 4 as genuinely absent and 2 as present but
  declared in a form the scan did not match, so **treat the count as "on the order of 100+,
  approximately two-thirds confirmed" — not as an exact figure.**

Confirmed by direct grep (0 occurrences in the declarative file):

| Table | Columns in DB, absent from `schemas/` |
|---|---|
| `purchase_orders` (`70-purchase-orders-core.sql`) | `currency`, `order_date`, `required_delivery_date` |
| `rate_cards` (`52-inaudit-core-fixed.sql`) | `approval_status`, `applied_markup_percentage`, `approved_by`, `markup_type`, … |

**Drift direction is confirmed:** `20260421090900_trz13_po_upload_schema.sql` (April 2026) added PO
upload columns; the declarative file was never updated to match.

## 3 · Why it matters

`rate_cards` is the single largest reuse asset in the programme. Its declarative file is missing a
large share of its real columns. A generated migration would emit `DROP COLUMN` for every column the
desired state does not know about — **silent, wholesale data loss on the most valuable table in the
platform**, produced by a workflow the repo's own config invites you to use.

## 4 · Actions

1. **Adopted now:** hand-written migrations only. Recorded in the isolation convention.
2. **Owed to Malvin (founder gate, external comms):** the declarative directory is stale and unsafe;
   either regenerate it from the live database or delete `schema_paths` from `config.toml`. Not ours
   to change unilaterally.
3. The `.skip` migration leaving `rate_card_lane_pairs.container_size_id` unenforced is a separate,
   still-open item.

## 5 · Reproduce

```bash
psql -d <baseline_db> -c "select column_name from information_schema.columns
  where table_schema='public' and table_name='rate_cards' order by 1;"
grep -c "approval_status" apps/web/supabase/schemas/52-inaudit-core-fixed.sql   # -> 0
```
