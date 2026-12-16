# T-0205 · which lane generation is canonical

**22 Aug 2026 · resolved against the live 493-migration baseline**

## Verdict

**`rate_card_lane_pairs` is canonical. `lane_pairs` is an orphan.** They are not two competing
generations of one idea, which is how the audit originally framed it. They are a used table and an
unused one.

| | `rate_card_lane_pairs` | `lane_pairs` |
|---|---|---|
| Columns | **41** | 12 |
| **Inbound foreign keys** | **5** | **0** |
| Referenced by app queries (`.from(...)`) | **23 files** | **0 files** |
| Referenced by a view | yes (`rate_card_lane_pairs_with_access`) | no |

`rate_card_charges.lane_pair_id` points at `rate_card_lane_pairs`. Nothing anywhere points at
`lane_pairs`. The query was sanity-checked against `accounts`, which returns 106 inbound FKs, so the
zero is a real zero and not a broken query.

## Nuance worth keeping

The 232 grep hits for `lane_pairs` in application code are almost all `lane_pairs_count` and
`rc.lane_pairs?.[0]?.count` · a PostgREST embedded-resource alias hanging off `rate_cards`, not a
query against the `lane_pairs` table. Counting raw grep hits would have inverted this answer.

`lane_pairs` is not junk, though. It is the only **normalised geography lane master** in the schema:
account-scoped, with real FKs out to `countries` and `locations` for origin and delivery
country/city/port. `rate_card_lane_pairs` denormalises lane identity into 41 columns hanging off a
rate card.

## What this means for the domestic build

1. **Rate lookups use `rate_card_lane_pairs`.** It is canonical, FK'd and exercised by the app.
2. **Do not "revive" `lane_pairs` by default.** Adopting it is a design choice, not an inheritance,
   and it would introduce a second lane concept next to the one the rate engine already uses.
3. If a normalised domestic lane master is later wanted, `lane_pairs` is a reasonable starting shape
   because its geography FKs already exist. That is an ADR-sized decision, not a migration detail.
4. **`rate_card_lane_pairs.container_size_id` still has no FK** · the `.skip` migration
   (`20250624120027_add_missing_container_size_fk.sql.skip`) was never applied, so referential
   integrity there remains unenforced. Separate open item.
