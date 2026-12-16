# `domestic/migrations/`

**The SQL that used to live in `sql/` is gone from here on purpose.** On 23 August 2026 the 44
domestic migrations were renamed into the platform's Supabase timestamp scheme and moved into
`apps/web/supabase/migrations/`, so that the product has one migration history rather than two.
They are the files named `20260823140001_dom000_…` through `20260823140044_dom066_…`; the `domNNN`
in each slug is the lane range number the file was written under, kept so the provenance stays
legible. The reasoning, the full old→new table and the ordering proof are in
`../docs/adr/ADR-016-migration-integration.md`.

What remains here is harness, not product schema:

| | |
|---|---|
| `tests/` | 17 pgTAP suites, 682 assertions. They test the schema; they are not part of it, and they do not name a migration file. |
| `grants/GRANT-BRIDGE.sql` | the out-of-band grants a fresh local build cannot supply. Test-harness only — never shipped, never included in a PR (`../docs/SEC-finding-missing-grants.md`). |
| `shim/supabase-shim.sql` | the Supabase compatibility shim the clean-room applies before anything else, so a Homebrew Postgres can stand in for a real project. |
