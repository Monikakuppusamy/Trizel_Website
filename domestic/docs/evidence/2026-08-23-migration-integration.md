# Evidence · the 44 domestic migrations join the platform's history

**23 August 2026 · TRZ-INT, wave 6 · branch `lane/int` · commits `2a1775c`, `54f58b6`**
Decision and mapping: `docs/adr/ADR-016-migration-integration.md`.

Everything below is a measurement. Reproduce any line with the command beside it.

---

## 1 · The move

`domestic/migrations/sql/000_domain_enums.sql` … `066_notifiable_events.sql` →
`apps/web/supabase/migrations/20260823140001_dom000_domain_enums.sql` …
`20260823140044_dom066_notifiable_events.sql`.

```
git show --stat -M 2a1775c | tail -1
→ 44 renames, 0 insertions, 0 deletions, every one at 100% similarity
```

No file's contents changed in that commit. Two SQL **comments** were corrected in the next commit,
where they named `migrations/sql/043_report_touching_guard.sql`.

---

## 2 · The apply order, before and after

`scripts/schema-snapshot.sh` records every migration applied, in apply order, as
`<md5 of contents>  <name>`. The md5 column survives a rename, so comparing the md5 *sequence*
compares what actually ran, not what it was called.

| | Before | After |
|---|---|---|
| entries in `apply-order.txt` | 542 | 542 |
| applied / env-only skipped | 537 / 5 | 537 / 5 |
| domestic files' positions | 499-542 | 499-542 |
| **md5 sequence** | | **identical, 0 differing lines** |

```
diff <(cut -c1-32 snap-before/apply-order.txt) <(cut -c1-32 snap-after/apply-order.txt)
→ no output
```

---

## 3 · The schema, before and after

| | Before | After |
|---|---|---|
| `schema.txt` | 12,953 lines | 12,953 lines |
| tables / views | 222 / 51 | 222 / 51 |
| columns (with ordinal position) | 4,242 | 4,242 |
| policies | 683 | 683 |
| indexes / constraints | 934 / 1,210 | 934 / 1,210 |
| enum labels (with sort order) | 314 | 314 |
| functions / triggers | 1,601 / 151 | 1,601 / 151 |
| **differing lines** | | **1** |

**The one differing line is not ours, and that is measured rather than argued.** It is the platform
index `unique_lane_pair_charge_standard`, whose predicate embeds the uuid of the `charge_codes` row
for code 9999 — literalised by `format(...%L)` in platform migration
`20260410235014_fix_rate_card_charge_unique_constraint_include_currency.sql`. That uuid is generated
per build.

**Control run:** two snapshots of the *unchanged* layout, nothing touched between them, differ on
precisely the same line and nothing else.

```
bash scripts/schema-snapshot.sh /tmp/snap-after2
diff snap-after/schema.txt snap-after2/schema.txt | grep -c '^[<>]'   → 2   (one line, both sides)
```

Consequence worth recording separately: that platform constraint's shape depends on seeded data, so
it would change silently if charge code 9999 were ever seeded differently. Not fixed here; this lane
does not touch platform migrations.

---

## 4 · Rule 12 · three deliberate breaks

> *"Before trusting any green, make it go red on purpose. A verification you have never seen fail is
> a decoration."*

### Break 1 · a dependency violation inside the domestic block

`20260823140036_dom050_house_records_picked_up_at.sql` (which does
`alter table public.house_records add column …`) renamed to `20260823135959_…`, so it sorts before
`20260823140010_dom009_house_records.sql`, which creates that table. This is rule 9's original
failure, reproduced on purpose.

The clean-room said:

```
  ✗ 20260823135959_dom050_house_records_picked_up_at.sql
psql:…/20260823135959_dom050_house_records_picked_up_at.sql:15: ERROR:  relation "public.house_records" does not exist
  applied=536 (platform 493 + domestic 43/44) env-only-fail=5 unexpected-fail=0
  ← FAIL: fewer than 537 migrations applied
  ← FAIL: 43 of 44 domestic migrations applied
CLEAN-ROOM VERDICT: FAIL          (exit 1, 31s)
```

Six pgTAP suites then failed on plan mismatch (`portal_projection` ran 0 of 105,
`doc_generated_documents` 18 of 55) and one vitest file failed 3 tests. Restored; tree byte-identical.

### Break 2 · an interleaved file that applies perfectly

A harmless `20250101000000_dom999_shape_probe.sql` containing `select 1;`, dropped into the middle of
the platform block. It applies cleanly, so **step 2 reported no failure at all** —
`applied=538 (platform 493 + domestic 45/45) env-only-fail=5 unexpected-fail=0`.

Only the new step 3 caught it:

```
── step 3 · apply-order assertion: the domestic block is contiguous and last
  ✗ migration order is interleaved (sequence shape 'PDPD', expected 'PD')
    a file timestamped into the middle of the block will apply before something it needs;
    re-run scripts/schema-snapshot.sh before and after whatever introduced it.
CLEAN-ROOM VERDICT: FAIL          (exit 1, 40s)
```

That is the case for step 3 existing: step 2 cannot see it. Probe deleted.

### Break 3 · the one that matters · an order change the suites do not notice

`dom050` moved from position 36 to immediately after `dom009` — 26 places earlier. Every migration
still applies. The block is still contiguous. Only *when* `picked_up_at` is added changes.

**The clean-room passed:**

```
  applied=537 (platform 493 + domestic 44/44) env-only-fail=5 unexpected-fail=0
  ✓ 498 platform files, then 44 domestic, no interleaving
  17 suites, 682 ok, 0 not-ok · 366 vitest passed
CLEAN-ROOM VERDICT: PASS          (exit 0, 46s)
```

**And every count in the schema snapshot was identical too** — 222 tables, 4,242 columns, 683
policies, 934 indexes, 314 enum labels. A comparison of counts would have missed it.

The snapshot caught it because it records **ordinal position**:

```
< public.house_records.picked_up_at|41|timestamp with time zone|true|
> public.house_records.picked_up_at|38|timestamp with time zone|true|
< public.house_records.lr_date|38|…      > public.house_records.lr_date|39|…
< public.house_records.pickup_date|39|…  > public.house_records.pickup_date|40|…
< public.house_records.closed_at|40|…    > public.house_records.closed_at|41|…
```

10 differing lines in `schema.txt`, 6 in the md5 sequence. Restored; tree byte-identical.

**This is the whole reason the order was proven with a schema fingerprint rather than a test run.**
682 green pgTAP assertions and 366 green tests are compatible with the apply order having moved. If
this integration had been verified by re-running the suites, a reordering would have shipped
unnoticed.

---

## 5 · Final state

```
bash scripts/cleanroom-verify.sh
  applied=537 (platform 493 + domestic 44/44) env-only-fail=5 unexpected-fail=0
  ✓ 498 platform files, then 44 domestic, no interleaving
  GRANT BRIDGE: granted CRUD on 69 table(s)
  17 pgTAP suites · 682 ok / 682 planned · 0 not-ok
  366 vitest passed
CLEAN-ROOM VERDICT: PASS · the whole stack reproduces green from an empty database

npx tsc --noEmit   → exit 0, 78 project files type-checked (--listFiles, node_modules excluded)
```
