---
phase: 43-schema-foundation
plan: 04
type: execute
wave: 3
depends_on: [43-02, 43-03]
files_modified:
  - packages/supabase/src/database.types.ts
autonomous: false
requirements:
  - POOPT-SCHEMA-01
  - POOPT-SCHEMA-02
  - POOPT-SCHEMA-03
  - POOPT-PARSE-05
must_haves:
  truths:
    - "Local Supabase database has Phase 43 migration applied"
    - "PgTAP suite phase43-po-optional-schema.sql exits 0"
    - "pnpm supabase:web:typegen completes without error"
    - "Tables<'shipments'> in generated types exposes po_link_status and raw_po_reference"
    - "supabase db diff post-push is a no-op (schema-file lockstep verified)"
  artifacts:
    - path: "packages/supabase/src/database.types.ts"
      provides: "Regenerated TypeScript types reflecting Phase 43 columns"
      contains: "po_link_status"
  key_links:
    - from: "packages/supabase/src/database.types.ts"
      to: "apps/web/supabase/migrations/<timestamp>_phase43_po_optional_schema.sql"
      via: "supabase typegen reads applied DB state"
      pattern: "po_link_status|raw_po_reference|shipment_po_link_status"
---

<objective>
Apply the Phase 43 migration to the local Supabase database, run the PgTAP regression suite, regenerate TypeScript types, and verify `Tables<'shipments'>` exposes the new columns. Per CONTEXT D-14: implementer presents commands; user runs them. Implementer never runs `db push`, never runs any `*reset*` command. This is the schema-push-detection-gate task.

Output: Updated `packages/supabase/src/database.types.ts` with `po_link_status` and `raw_po_reference` on the `shipments` table.
</objective>

<execution_context>
@$HOME/.claude/get-shit-done/workflows/execute-plan.md
@$HOME/.claude/get-shit-done/templates/summary.md
</execution_context>

<context>
@.planning/STATE.md
@.planning/phases/43-schema-foundation/43-CONTEXT.md
@CLAUDE.md
</context>

<tasks>

<task type="checkpoint:human-action" gate="blocking">
  <name>Task 1: User runs supabase db push (local)</name>
  <files>(no file write — DB state change)</files>
  <read_first>
    - CLAUDE.md (Migration Workflow section — `db push` is user-only)
    - .planning/phases/43-schema-foundation/43-CONTEXT.md (D-14)
    - The migration file from Plan 02 (verify it exists)
  </read_first>
  <what-built>
    Plan 02 wrote a hand-written migration; Plan 03 wrote a PgTAP test. Nothing has been applied to the database yet.
  </what-built>
  <how-to-verify>
    From repo root, run:

    ```bash
    pnpm --filter web supabase db push
    ```

    Expected output (look for these `[phase43]` notices in the push log):
    - `[phase43] po_number NOT NULL dropped`
    - `[phase43] enum/columns added`
    - `[phase43] backfilled N rows to no_po` (N is likely 0 in local dev — that is correct)
    - `[phase43] trigger NULL guard applied`

    Then verify the migration is recorded:

    ```bash
    pnpm --filter web supabase migration list
    ```

    The new `<timestamp>_phase43_po_optional_schema` row should appear with `Applied`.

    Optional: confirm column shape in psql:

    ```bash
    psql "$(pnpm --filter web supabase status -o env | grep DB_URL | cut -d= -f2-)" -c "\d public.shipments" | grep -E "po_number|po_link_status|raw_po_reference"
    ```

    Expect:
    - `po_number` column without `NOT NULL` marker
    - `po_link_status` of type `shipment_po_link_status` with default `'matched'::shipment_po_link_status`
    - `raw_po_reference` of type `text`
  </how-to-verify>
  <acceptance_criteria>
    - `db push` exits 0.
    - All four `[phase43]` RAISE NOTICEs appear in push output.
    - `supabase migration list` shows the Phase 43 migration as applied.
    - `\d public.shipments` shows `po_number` without NOT NULL, `po_link_status` with the new enum, and `raw_po_reference` of type text.
  </acceptance_criteria>
  <resume-signal>Confirm "applied" or paste any error.</resume-signal>
</task>

<task type="checkpoint:human-action" gate="blocking">
  <name>Task 2: User runs PgTAP regression suite</name>
  <files>(no file write — test execution)</files>
  <read_first>
    - apps/web/supabase/tests/phase43-po-optional-schema.sql (the test file from Plan 03)
    - The most recent prior PgTAP test invocation pattern in the repo (look in package.json scripts under apps/web for a `test:pgtap` or similar; if none, use direct `pg_prove`)
  </read_first>
  <what-built>Phase 43 migration is applied; PgTAP suite exists but has not been executed.</what-built>
  <how-to-verify>
    From repo root, run the project's PgTAP runner. If the project has a script:

    ```bash
    pnpm --filter web run test:pgtap
    ```

    Otherwise direct invocation against the local DB:

    ```bash
    pg_prove --ext .sql --recurse \
      -d "$(pnpm --filter web supabase status -o env | grep DB_URL | cut -d= -f2-)" \
      apps/web/supabase/tests/phase43-po-optional-schema.sql
    ```

    Expect: `Result: PASS` and exit code 0; all ~10 assertions green.

    If any assertion fails, paste the full pg_prove output back. Common adjustments will likely be in the seed-account / `purchase_orders` minimal-row construction, NOT in the migration.
  </how-to-verify>
  <acceptance_criteria>
    - pg_prove (or `test:pgtap` script) exits 0.
    - All ~10 assertions green; specifically the 5-success-criterion mapping (po_number nullable, raw_po_reference verbatim, enum + column + default, backfill, trigger NULL no-op) all pass.
  </acceptance_criteria>
  <resume-signal>Confirm "all green" or paste failure output.</resume-signal>
</task>

<task type="checkpoint:human-action" gate="blocking">
  <name>Task 3: User runs typegen and verifies generated types</name>
  <files>packages/supabase/src/database.types.ts</files>
  <read_first>
    - CLAUDE.md (Type Generation section — `pnpm supabase:web:typegen`)
    - packages/supabase/src/database.types.ts (current state — the file is auto-generated; we'll re-check after typegen)
  </read_first>
  <what-built>Migration applied + tests green. TypeScript types still reflect pre-Phase-43 schema.</what-built>
  <how-to-verify>
    From repo root, run:

    ```bash
    pnpm supabase:web:typegen
    ```

    Expect: command exits 0, `packages/supabase/src/database.types.ts` is regenerated.

    Then verify the new columns appear in the generated types:

    ```bash
    grep -n "po_link_status\|raw_po_reference\|shipment_po_link_status" packages/supabase/src/database.types.ts | head -20
    ```

    Expect:
    - `shipment_po_link_status` enum union (likely `"matched" | "unmatched" | "no_po"`) appears in the `Enums` section.
    - `po_link_status` appears in the `shipments` Row / Insert / Update types.
    - `raw_po_reference` appears in the `shipments` Row / Insert / Update types as `string | null`.

    Optional final lockstep check (proves schema-file lockstep is correct):

    ```bash
    pnpm --filter web run supabase:db:diff
    ```

    Expect: no diff output (or only the `_supabase_migrations` housekeeping). If a real diff is produced, the schema-file lockstep is broken — go back to Plan 01 and reconcile.
  </how-to-verify>
  <acceptance_criteria>
    - `pnpm supabase:web:typegen` exits 0.
    - `grep -c "shipment_po_link_status" packages/supabase/src/database.types.ts` returns at least 2 (enum definition + column reference).
    - `grep -c "po_link_status" packages/supabase/src/database.types.ts` returns at least 3 (Row, Insert, Update on shipments).
    - `grep -c "raw_po_reference" packages/supabase/src/database.types.ts` returns at least 3 (Row, Insert, Update on shipments).
    - `pnpm --filter web run supabase:db:diff` produces no real schema diff (lockstep verified).
  </acceptance_criteria>
  <resume-signal>Confirm typegen + diff results, or paste output.</resume-signal>
</task>

<task type="auto">
  <name>Task 4: Commit phase artifacts</name>
  <files>git working tree</files>
  <read_first>
    - .git/HEAD (confirm branch is `feat/v1.12-enh-st-002-po-optional`)
  </read_first>
  <action>
    After Tasks 1–3 confirmed green by the user, prepare a single commit on the feature branch covering all Phase 43 artifacts:

    ```bash
    git add \
      apps/web/supabase/schemas/63-shipment-tracking-core.sql \
      apps/web/supabase/schemas/78-shipment-po-auto-link-trigger.sql \
      apps/web/supabase/schemas/79-shipment-po-link-status.sql \
      apps/web/supabase/migrations/*phase43_po_optional_schema.sql \
      apps/web/supabase/tests/phase43-po-optional-schema.sql \
      packages/supabase/src/database.types.ts

    git commit -m "$(cat <<'EOF'
    feat(43): schema foundation for PO optional on shipment upload

    - Drop NOT NULL on shipments.po_number (POOPT-SCHEMA-01)
    - Add raw_po_reference column for verbatim LSP reference (POOPT-SCHEMA-02)
    - Add shipment_po_link_status enum + po_link_status column with backfill (POOPT-SCHEMA-03)
    - Add NULL guard to kit.trg_purchase_orders_auto_link_shipments (POOPT-PARSE-05)
    - Schema files 63/78/79 in lockstep with hand-written migration
    - PgTAP suite covers all 5 success criteria

    Co-Authored-By: Claude Opus 4.7 (1M context) <noreply@anthropic.com>
    EOF
    )"
    ```

    Do NOT push to remote. Do NOT amend prior commits.
  </action>
  <verify>
    <automated>git log -1 --pretty=%s | grep -c "feat(43): schema foundation"</automated>
  </verify>
  <acceptance_criteria>
    - `git log -1 --pretty=%s` returns a line containing `feat(43): schema foundation for PO optional on shipment upload`.
    - `git status` shows a clean working tree (or only unrelated untracked files).
    - The commit includes all six file paths listed above (verifiable by `git show --stat HEAD`).
  </acceptance_criteria>
  <done>Phase 43 artifacts committed on feat/v1.12-enh-st-002-po-optional.</done>
</task>

</tasks>

<verification>
- Migration applied locally with all four `[phase43]` notices
- PgTAP suite exits 0
- Typegen completed; new columns visible in generated types
- `supabase db diff` is a no-op (lockstep verified)
- Commit recorded on feature branch
</verification>

<success_criteria>
All 5 Phase 43 ROADMAP success criteria are demonstrably TRUE in the local DB and the generated types:
1. shipments.po_number accepts NULL — verified via PgTAP (Assertion 1, 2)
2. raw_po_reference column exists; 'LOV-999' stored verbatim — verified via PgTAP (Assertion 3, 4)
3. shipment_po_link_status enum + po_link_status column + backfill — verified via PgTAP (Assertion 5–9)
4. typegen succeeds; Tables<'shipments'> exposes po_link_status and raw_po_reference — verified via grep on generated types
5. Trigger function body has NULL guard at top; confirmed no-op on NULL po_number — verified via PgTAP (Assertion 10)
</success_criteria>

<output>
After completion, create `.planning/phases/43-schema-foundation/43-04-SUMMARY.md` documenting the push log (paste of `[phase43]` notices), pg_prove output, typegen confirmation lines from grep, and the commit SHA. Update `.planning/STATE.md` to mark Phase 43 complete.
</output>
