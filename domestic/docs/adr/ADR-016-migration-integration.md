# ADR-016 · The domestic migrations join the platform's migration history

**Status** Accepted · integration step 1 of the five in `domestic/README.md`, and the only one taken
here. Steps 2-5 (the demo API, `field_personas`, the UI harness, the seed) are untouched.
**Date** 23 August 2026 · TRZ-INT, wave 6
**Supersedes nothing.** It closes `AT-FIN-011` and `AT-OPS-018`, which were written as "land all
FIN / OPS work in the hosted repository" back when landing was still the open question. The work
landed on 23 August; what was left was integrating it.

---

## 1 · Context

The 44 domestic migrations were written by nine parallel build lanes between 18 and 23 August, in
per-lane reserved number ranges (`nerv/SESSIONS.md` rule 5: finance 011-019, services 020-029,
web/portal 030-039, reports 040-049, mobile 050-059, platform 060-069). That numbering existed to
stop two lanes both creating an `011_`. It did its job, and it is not a scheme a product ships with.

The platform numbers by Supabase timestamp — `20260813120000_add_base_currency_to_accounts.sql` is
its 500th and last — and Supabase applies migrations in **filename order**. So two numbering schemes
in two directories meant two migration histories for one product, held together by a shell script
that applied one directory and then the other.

The order within the 44 is load-bearing. Rule 9 exists because a lane's DSR view projected
`house_records.picked_up_at`, a column created by migration 050 in a higher range: it worked on that
lane's own database, where every range was already present, and failed from empty, aborting the file
and silently taking the rest of it with it. That cost a clean-room run to find. **Any renaming that
disturbs the relative order re-introduces exactly that failure, and it will not show up on a
developer's existing database — only from empty.**

---

## 2 · Decision

**One migration history.** The 44 move into `apps/web/supabase/migrations/` alongside the platform's
500 and take the platform's scheme.

**The name.** `20260823HHMMSS_domNNN_<original slug>.sql`

| Part | Value | Why |
|---|---|---|
| `20260823` | the integration date | These files enter *this repository's* history today. That is the date `supabase db push` orders by, and the date a reader needs. When each file was authored is in the git log and in section 5 below, which is where authorship belongs. |
| `HHMMSS` = `1400` + `01`…`44` | sequence position, one second apart | A contiguous 44-second block, `140001` to `140044`, in exactly the old order. Hand-written platform migrations use round `HHMM00` stamps (`120000` appears eleven times), so a block ending in non-zero seconds will not be collided with by a human picking a timestamp. |
| `domNNN` | the lane range number the file was written under | The provenance requirement. Six months from now, `dom050` says "mobile/devices lane, range 050-059" and rule 5 says who that was. It also means the old name survives as a substring: a grep for `043_report_touching_guard.sql` still finds the file. |
| `<original slug>` | unchanged | Nothing about what the migration does changed, so nothing about how it reads should. |

**Not renumbered into one flat sequence.** Flattening 000-066 to 000-043 would have destroyed the
one thing rule 5 and rule 9 are written in terms of. The gaps (023-029, 038-039, 044-049, 052-059,
067-069) are the reserved-but-unused ranges, and they are information.

**`domestic/migrations/tests/` did not move.** The 17 pgTAP suites test the schema; they are not
part of it, and no suite names a migration file — checked, not assumed. `grants/GRANT-BRIDGE.sql`
and `shim/supabase-shim.sql` did not move either: both are test-harness stand-ins that must never
reach a PR (`docs/SEC-finding-missing-grants.md`).

---

## 3 · How the order was proven, rather than asserted

A green test suite is not evidence that an apply order survived. The suites run against whatever
schema comes out the other end; if the order changed and the schema still happened to build, they
would pass and tell you nothing. **The schema is the evidence.**

`domestic/scripts/schema-snapshot.sh` was written for this and stays in the repository for the next
person who moves a migration. It builds the whole schema from an empty database and writes two files:

- **`apply-order.txt`** · every migration applied, in apply order, as `<md5 of contents>  <name>`.
  The md5 column survives a rename, so an identical md5 *sequence* proves the same SQL ran in the
  same order under a different set of filenames.
- **`schema.txt`** · schemas, tables (with RLS flags), columns **with ordinal position**, enum
  labels **with sort order**, constraints, indexes, policies, triggers, views, functions, sequences
  and table grants, plus a counts block. Ordinal position and enum sort order are in there
  deliberately: they are the two things that change when migrations apply in a different order but
  otherwise produce "the same" schema.

Run before the move and after it:

| | Before | After | |
|---|---|---|---|
| migrations applied | 537 (+5 env-only) | 537 (+5 env-only) | |
| apply-order md5 sequence | 542 entries | 542 entries | **identical** |
| domestic files' positions | 499-542 | 499-542 | still after every platform file |
| schema.txt | 12,953 lines | 12,953 lines | **one differing line** |
| tables / columns / policies | 222 / 4,242 / 683 | 222 / 4,242 / 683 | identical |

**The one differing line is not ours.** Platform migration
`20260410235014_fix_rate_card_charge_unique_constraint_include_currency.sql` looks up the
`charge_codes` row for code 9999 and `format(...%L)`s its uuid into the predicate of
`unique_lane_pair_charge_standard`. That uuid is generated per build, so the index definition differs
between any two builds. Two snapshots of the **unchanged** layout differ on precisely the same line,
which is what makes this a measurement and not an excuse. It is a real (small) non-determinism in the
platform's own migrations: the index depends on data, and if 9999 is ever seeded differently the
constraint silently changes shape. Recorded here; not fixed here, because this lane does not touch
platform migrations.

---

## 4 · What the clean-room does now

`scripts/cleanroom-verify.sh` used to have a step 2 that applied the platform directory and a step 3
that applied `domestic/migrations/sql/`. It now has **one ordered pass over one directory** — because
two passes would keep passing even if a domestic file were timestamped into the *middle* of the
platform's history, which is the failure this whole change has to avoid re-introducing.

Step 3 is now the assertion that replaces the second pass: sort every migration filename, mark each
as platform or domestic, collapse runs, and require the shape to be exactly `PD` — one run of
platform files followed by one run of domestic files, no interleaving. It also requires that all 44
domestic migrations are present and that every one of them applied; a domestic migration is never
covered by the `pg_cron`/`pgsodium` env-failure tolerance, which belongs to the platform's history
and not to ours.

Per rule 12, both checks were made to fail on purpose before being trusted. See
`docs/evidence/2026-08-23-migration-integration.md`.

The script also stopped reading the iCloud export by default and now reads the repository it lives
in. Rule 12's corollary: a verification script may only read inputs that are in the repository.

---

## 5 · The mapping

Old name, new name, and the wave that wrote it. The order of this table is the apply order.

| # | Was | Is | Lane |
|---|---|---|---|
| 01 | `000_domain_enums.sql` | `20260823140001_dom000_domain_enums.sql` | foundation |
| 02 | `001_spend_authorisations.sql` | `20260823140002_dom001_spend_authorisations.sql` | foundation |
| 03 | `002_tenant_config.sql` | `20260823140003_dom002_tenant_config.sql` | foundation |
| 04 | `003_indian_reference_data.sql` | `20260823140004_dom003_indian_reference_data.sql` | foundation |
| 05 | `004_transport_modes_and_divisors.sql` | `20260823140005_dom004_transport_modes_and_divisors.sql` | foundation |
| 06 | `005_devices_processed_operations.sql` | `20260823140006_dom005_devices_processed_operations.sql` | foundation |
| 07 | `006_operational_2a.sql` | `20260823140007_dom006_operational_2a.sql` | foundation |
| 08 | `007_operational_2b.sql` | `20260823140008_dom007_operational_2b.sql` | foundation |
| 09 | `008_domain_events.sql` | `20260823140009_dom008_domain_events.sql` | foundation |
| 10 | `009_house_records.sql` | `20260823140010_dom009_house_records.sql` | foundation |
| 11 | `010_field_personas_documents.sql` | `20260823140011_dom010_field_personas_documents.sql` | foundation |
| 12 | `011_charge_tax_attributes.sql` | `20260823140012_dom011_charge_tax_attributes.sql` | FIN (011-014) |
| 13 | `012_lr_charge_and_cost_lines.sql` | `20260823140013_dom012_lr_charge_and_cost_lines.sql` | FIN |
| 14 | `013_customer_invoices.sql` | `20260823140014_dom013_customer_invoices.sql` | FIN |
| 15 | `014_spend_drawdown_ledger.sql` | `20260823140015_dom014_spend_drawdown_ledger.sql` | FIN |
| 16 | `015_rate_catalogue.sql` | `20260823140016_dom015_rate_catalogue.sql` | COM (015-016) |
| 17 | `016_lr_line_rate_provenance.sql` | `20260823140017_dom016_lr_line_rate_provenance.sql` | COM |
| 18 | `017_credit_notes.sql` | `20260823140018_dom017_credit_notes.sql` | FIN2 (017-019) |
| 19 | `018_provision_and_ar_tracking.sql` | `20260823140019_dom018_provision_and_ar_tracking.sql` | FIN2 |
| 20 | `019_portal_finance_projection.sql` | `20260823140020_dom019_portal_finance_projection.sql` | FIN2 |
| 21 | `020_customer_contacts_notification_configs.sql` | `20260823140021_dom020_customer_contacts_notification_configs.sql` | SVC (020-022) |
| 22 | `021_pre_alerts_notification_dispatches.sql` | `20260823140022_dom021_pre_alerts_notification_dispatches.sql` | SVC |
| 23 | `022_dsr_view_outbox_guard.sql` | `20260823140023_dom022_dsr_view_outbox_guard.sql` | SVC |
| 24 | `030_bookings_request_payload.sql` | `20260823140024_dom030_bookings_request_payload.sql` | WEB-OPS (030-032) |
| 25 | `031_house_records_ops_columns.sql` | `20260823140025_dom031_house_records_ops_columns.sql` | WEB-OPS |
| 26 | `032_lr_numbering.sql` | `20260823140026_dom032_lr_numbering.sql` | WEB-OPS |
| 27 | `033_portal_customer_principal.sql` | `20260823140027_dom033_portal_customer_principal.sql` | PORTAL (033-036) |
| 28 | `034_customer_safe_projection.sql` | `20260823140028_dom034_customer_safe_projection.sql` | PORTAL |
| 29 | `035_portal_projector_and_commands.sql` | `20260823140029_dom035_portal_projector_and_commands.sql` | PORTAL |
| 30 | `036_lr_document_vocabulary.sql` | `20260823140030_dom036_lr_document_vocabulary.sql` | PORTAL |
| 31 | `037_generated_documents.sql` | `20260823140031_dom037_generated_documents.sql` | DOC (037) |
| 32 | `040_reporting_projection.sql` | `20260823140032_dom040_reporting_projection.sql` | RPT (040-043) |
| 33 | `041_reporting_projector.sql` | `20260823140033_dom041_reporting_projector.sql` | RPT |
| 34 | `042_report_definitions.sql` | `20260823140034_dom042_report_definitions.sql` | RPT |
| 35 | `043_report_touching_guard.sql` | `20260823140035_dom043_report_touching_guard.sql` | RPT |
| 36 | `050_house_records_picked_up_at.sql` | `20260823140036_dom050_house_records_picked_up_at.sql` | MOBILE (050-051) |
| 37 | `051_field_persona_phone.sql` | `20260823140037_dom051_field_persona_phone.sql` | MOBILE |
| 38 | `060_domestic_permission_values.sql` | `20260823140038_dom060_domestic_permission_values.sql` | PLT (060-066) |
| 39 | `061_domestic_roles_and_grants.sql` | `20260823140039_dom061_domestic_roles_and_grants.sql` | PLT |
| 40 | `062_persona_role_binding.sql` | `20260823140040_dom062_persona_role_binding.sql` | PLT |
| 41 | `063_write_path_registry.sql` | `20260823140041_dom063_write_path_registry.sql` | PLT |
| 42 | `064_permission_gated_visibility.sql` | `20260823140042_dom064_permission_gated_visibility.sql` | PLT |
| 43 | `065_admin_surface.sql` | `20260823140043_dom065_admin_surface.sql` | PLT |
| 44 | `066_notifiable_events.sql` | `20260823140044_dom066_notifiable_events.sql` | PLT |

---

## 6 · Consequences

**A migration added from here on is a normal platform migration.** `supabase migration new <name>`
produces a stamp later than `20260823140044`, so it lands after the domestic block automatically.
Rule 5's reserved ranges have done their job and stop applying to new work; the `domNNN` in these 44
names is history, not a namespace to keep allocating from. Anything that must run *inside* the
domestic block — it should not, but if it must — has to argue with step 3's assertion first.

**The platform's deploy pipeline now owns these 44 files.**
`.github/workflows/supabase-deploy.yml` fires on any push to `main`, `qa` or `develop` that touches
`apps/web/supabase/migrations/**` and runs `supabase db push` against the linked project. That is
what integration *means*, and it is also the single most consequential line in this ADR: **the first
time this branch reaches a hosted branch, 44 migrations will be applied to a real Trizel database.**
This local repository has no remote, so nothing has been pushed anywhere. Before it does, the founder
needs to say which environment goes first, and `AT-PLT-007` (the apply-and-reverse rehearsal, held
back to wave 6b precisely because it needs a new migration) should be done first. Recorded as owed;
not decided here.

**The hosted `develop` has moved since the export was taken** (`docs/D-GIT-DAY1-RUNBOOK.md`). If it
has gained migrations dated between `20260813120000` and `20260823140001`, they will sort *before*
the domestic block, which is correct and harmless. If it has gained one dated after
`20260823140044`, it sorts after, which is also correct. The only bad case is a stamp inside the
44-second window `20260823140001`-`20260823140044`, and step 3 will fail loudly if that ever happens
rather than letting it apply in the middle.

**Reverting is a rename, not a rebuild.** Section 5 is the inverse map, and the move was 44 renames
at 100% similarity with zero content change, so `git mv` back is the whole rollback.
