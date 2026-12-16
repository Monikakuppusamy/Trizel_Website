---
id: 260427-pdv
title: TRZ-52 — RPC additive merge on PO re-upload (preserve existing line items)
status: ready
mode: quick
created: 2026-04-27
branch: feat/trz13-multi-po-upload
scope:
  allow_migrations: true
tags: [trz-52, purchase-orders, supabase-migration, rpc, po-upload, multi-po, line-items]
---

<objective>

TRZ-52 — Switch the multi-PO upload RPC `public.confirm_po_upload_one` from full-replace
(DELETE + INSERT) to **additive merge** on PO re-upload. Existing `purchase_order_line_items`
rows for a re-uploaded PO MUST be preserved; only line items NEW to the upload payload are
inserted. Confirmed by Nagi 2026-04-27 — Option B: Additive.

**Recommended dedup behaviour (Dedup-A): skip-if-exists on
`(purchase_order_id, lovisa_item_no)`**. New rows in the upload whose `lovisa_item_no` is
not yet attached to the PO are INSERTed; rows whose `lovisa_item_no` is already on the PO
are SKIPPED (no update — preserves existing values, matches "preserve" wording). Rows
whose payload `lovisa_item_no` is NULL are always INSERTed (no dedup possible without a
key). Implementation uses a partial unique index + `INSERT ... ON CONFLICT DO NOTHING`
for constraint-safe concurrency.

The TS payload contract (`po-upload-actions.confirm` server action) does NOT change. Tests
in `po-upload-actions.confirm.test.ts` mock the RPC at the call boundary and assert
payload shape only — they remain green with no edits.

This change is SQL-only: one migration patches the RPC, the schema mirror at
`schemas/76-purchase-orders-bulk-upload-rpc.sql` is updated alongside, and a partial
unique index is added to enforce dedup at the constraint layer.

</objective>

<exploration_findings>

## 1. Current RPC line-items section (the wipe-and-replace block to be replaced)

Source: `apps/web/supabase/migrations/20260427230150_add_raw_file_name_to_po_upload_rpc.sql:117-148`
(also mirrored verbatim at `apps/web/supabase/schemas/76-purchase-orders-bulk-upload-rpc.sql:93-121`).

```sql
  -- TRZ-48: full-replace line items into canonical purchase_order_line_items
  delete from public.purchase_order_line_items
   where purchase_order_id = v_po_id
     and account_id = p_account_id;

  -- Insert line items in input order via jsonb_array_elements WITH ORDINALITY
  insert into public.purchase_order_line_items (
    account_id,
    purchase_order_id,
    lovisa_item_no,
    supplier_item_no,
    description,
    qty,
    price_per_unit,
    total_price,
    pick_warehouse,
    sort_order
  )
  select
    p_account_id,
    v_po_id,
    elem->>'item_no',
    elem->>'supplier_item_no',
    elem->>'description',
    (elem->>'qty')::int,
    (elem->>'unit_price')::numeric,
    ((elem->>'qty')::int * (elem->>'unit_price')::numeric),
    elem->>'pick_warehouse',
    (ord - 1)::int
  from jsonb_array_elements(p_line_items) with ordinality as t(elem, ord);
```

**Failure mode:** every re-upload wipes ALL existing line items and re-inserts only what
the file contains. A user who re-uploads with one new row loses every other line. TRZ-52
demands additive behaviour.

## 2. Schema state — no unique constraint exists

Confirmed in `apps/web/supabase/schemas/70-purchase-orders-core.sql:71-101`. The
`purchase_order_line_items` table has a surrogate `id uuid` primary key only. There is
NO unique index on `(purchase_order_id, lovisa_item_no)` or any other natural key.
Therefore a naive `INSERT ... ON CONFLICT (purchase_order_id, lovisa_item_no) DO NOTHING`
is currently impossible — the conflict target requires a matching unique index.

The new migration MUST create a partial unique index BEFORE the RPC body changes can
use `ON CONFLICT`. The partial index excludes NULL `lovisa_item_no` (PostgreSQL treats
NULL as distinct in unique constraints, but a partial WHERE clause makes intent
explicit and saves index space).

## 3. Dedup options — explicit trade-off review

| Option | Behaviour | Trade-off | Verdict |
|---|---|---|---|
| **Dedup-A** | skip-if-exists on `(purchase_order_id, lovisa_item_no)` — duplicate `lovisa_item_no` SKIPPED, new ones INSERTed; existing values preserved unchanged | Simple, matches "preserve existing" wording, single natural key per PO. NULL `lovisa_item_no` always inserts (no dedup possible) | **RECOMMENDED** |
| Dedup-B | skip-if-exists on `(purchase_order_id, lovisa_item_no, supplier_item_no)` | More forgiving but lets duplicates slip in if `supplier_item_no` varies; Lovisa items are typically single-source per PO | Rejected — false-negative risk |
| Dedup-C | pure append — every payload row inserts | Re-uploading the same file 3× creates 3× the rows | Rejected — "additive" ≠ "duplicate-everything" |
| Dedup-D | upsert on `(purchase_order_id, lovisa_item_no)` — existing rows UPDATEd | UPDATE mutates existing values (qty, price, etc.); contradicts the user's "preserve existing" wording | Rejected — violates user intent |

## 4. Live-DB duplicate pre-flight — NOT YET VERIFIED

The migration adds `create unique index on (purchase_order_id, lovisa_item_no) where lovisa_item_no is not null`.
This DDL FAILS if any PO already has duplicate `(purchase_order_id, lovisa_item_no)` rows
in any environment (Dev / QA / Prod). Per project memory the user runs all migrations
themselves on three environments with known schema drift, so the duplicate check MUST
be run by the developer in Dev/QA/Prod **before** the migration is applied.

**Pre-flight query** — the developer MUST run this in each environment before applying
the migration:

```sql
SELECT purchase_order_id,
       lovisa_item_no,
       COUNT(*) AS dup_count
FROM public.purchase_order_line_items
WHERE lovisa_item_no IS NOT NULL
GROUP BY purchase_order_id, lovisa_item_no
HAVING COUNT(*) > 1
ORDER BY dup_count DESC;
```

**Acceptance:** zero rows returned in every target environment.

**If any rows return:** STOP. Surface the count and an example (purchase_order_id,
lovisa_item_no, dup_count) to the user. The user decides how to handle — possibilities
include (a) backfill: keep one row per pair (lowest sort_order wins), or (b) re-scope
the dedup key. The plan as written assumes zero duplicates; non-zero requires a
revision before execution.

The branch under work (`feat/trz13-multi-po-upload`) is the canonical PO upload feature
branch and PO test data on the branch is from TRZ-13 / TRZ-48 dev testing. Duplicates
are POSSIBLE in dev because every prior re-upload appended via full-replace (no chance
of accumulation under the old DELETE-then-INSERT pattern), so a clean Dev DB is likely.
But QA and Prod may have organic data — the pre-flight is mandatory.

## 5. Concurrency / correctness

The new INSERT uses `INSERT ... ON CONFLICT (purchase_order_id, lovisa_item_no)
WHERE lovisa_item_no IS NOT NULL DO NOTHING`. Postgres allows this conflict target only
when a partial unique index with the same WHERE clause exists, which the migration
creates. Two concurrent confirms for the same PO will:

- Serialize on the row-level locks of the existing `purchase_orders` UPDATE (via the
  Path C SELECT-then-INSERT/UPDATE).
- For NEW line items, the unique index guarantees that two concurrent inserts of the
  same `(purchase_order_id, lovisa_item_no)` cannot both succeed — one wins, the
  loser's row is silently dropped via `ON CONFLICT DO NOTHING`. This is correct for
  additive semantics.
- For NULL `lovisa_item_no` rows the partial index is bypassed; both concurrent
  inserts succeed. This is acceptable: rows without a Lovisa item number have no
  natural identity to dedup against, and the additive contract says "add new rows".

## 6. sort_order behaviour on additive insert

Existing rows on a PO have `sort_order` 0..N-1 (assigned at original insert time).
Naive `(ord - 1)::int` for new rows would assign 0..M-1 where M is the upload row
count, COLLIDING with existing sort_order values and producing a non-obvious UI ordering
(new and old interleave).

**Fix:** offset the new rows' `sort_order` by `coalesce(max(existing sort_order), -1) + 1`
per PO. New rows append AFTER existing rows in the UI. This matches the expected
"additive" UX where re-uploaded items show at the bottom of the line-item table.

Implementation: a CTE computes `v_sort_offset` once per RPC call; the INSERT projection
uses `(ord - 1 + v_sort_offset)::int` instead of `(ord - 1)::int`. For a fresh PO with
no existing rows the COALESCE returns `-1 + 1 = 0`, so the offset is a no-op (matches
prior behaviour).

## 7. TS contract — no change

Confirmed `apps/web/app/home/[account]/purchase-orders/_lib/server/po-upload-actions.ts:701-727`:
the RPC TS call site sends `p_account_id`, `p_user_id`, `p_po` (with 9 keys including
`raw_file_name`), and `p_line_items` (array of `{item_no, supplier_item_no?, description,
qty, unit_price, pick_warehouse?}`). The RPC reads these keys verbatim. Adding additive
merge requires NO change to the TS payload, the RPC signature, the return type, or the
TS server action.

## 8. Tests — no change required

`apps/web/app/home/[account]/purchase-orders/_lib/server/__tests__/po-upload-actions.confirm.test.ts`
mocks `client.rpc` and asserts the **payload shape** (`p_account_id`, `p_user_id`, `p_po`,
`p_line_items`) and **orchestration invariants** (sequential ordering, error capture,
revalidatePath). It does NOT assert SQL semantics — no DELETE/INSERT/ON CONFLICT
expectations. All 11 tests in this file remain valid.

Verified via grep: the only `delete from public.purchase_order_line_items` references
in the entire codebase are in two prior migrations (the schemas being replaced) and one
GRANT statement (table-level DELETE permission for authenticated users — orthogonal to
the RPC body). No test or production code asserts the wipe-and-replace contract.

</exploration_findings>

<dedup_decision>

**RECOMMENDED: Dedup-A — skip-if-exists on `(purchase_order_id, lovisa_item_no)` via
`INSERT ... ON CONFLICT DO NOTHING` against a partial unique index.**

**Rationale:**
1. Matches the user's wording "preserve existing line items" exactly — existing values
   are NOT mutated; only genuinely new rows are added.
2. `lovisa_item_no` is the canonical Lovisa item identifier per Lovisa's data model;
   it's the natural dedup key for "is this the same line item?".
3. Constraint-safe under concurrency via the partial unique index.
4. NULL handling is intentional: rows missing `lovisa_item_no` always insert (the
   dedup key is absent), which is the only sensible default — the alternative would
   require a fabricated key and risks data corruption.

**Rejected (one-line each):**
- **Dedup-B** ((PO, lovisa_item_no, supplier_item_no) skip): would let duplicates slip
  in when supplier_item_no differs across uploads of the same Lovisa item.
- **Dedup-C** (pure append): re-uploading the same file 3× would create 3 copies of
  every row; near-certainly wrong.
- **Dedup-D** ((PO, lovisa_item_no) UPSERT update): mutates existing values on
  re-upload; violates the user's "preserve existing" wording.

If the user prefers a different dedup behaviour, this plan must be revised before
execution.

</dedup_decision>

<task>

**Task 1 — Patch `confirm_po_upload_one` to additive-merge line items + add partial
unique index for dedup safety.**

<files>
- apps/web/supabase/migrations/&lt;new&gt;_fix_po_upload_rpc_additive_merge.sql (NEW — created via the migration-new checkpoint)
- apps/web/supabase/schemas/76-purchase-orders-bulk-upload-rpc.sql (UPDATE — schema mirror)
</files>

<action>

**Step A — Pre-flight gate (developer-run; PLAN BLOCKED until verified):**

Before any file changes, the developer MUST run the duplicate-pair query (see
exploration_findings §4) against each Supabase environment they intend to deploy to
(Dev / QA / Prod). Acceptance: zero rows returned in every environment. If any rows
return, halt and surface to the user — do NOT proceed with the migration body below.

**Step B — Create migration file (manual checkpoint — see manual_checkpoints):**

After the developer creates the migration file via the supabase CLI, the executor
writes the body below into the new migration file.

**Step C — Migration body (verbatim — copy into the new migration file):**

```sql
-- TRZ-52: Switch multi-PO upload RPC to additive merge on re-upload.
--
-- Quick task: 260427-pdv
-- Branch:     feat/trz13-multi-po-upload
-- Apply:      Dev → QA → Prod via standard migration pipeline
--
-- ─── Bug ────────────────────────────────────────────────────────────────────
-- The current `public.confirm_po_upload_one`
-- (migration 20260427230150_add_raw_file_name_to_po_upload_rpc.sql) deletes
-- every existing `public.purchase_order_line_items` row for the target PO
-- before re-inserting from the upload payload. A user re-uploading a file
-- with one new row loses every other line item on the PO. Unacceptable per
-- TRZ-52.
--
-- ─── Fix (Dedup-A — skip-if-exists on (purchase_order_id, lovisa_item_no)) ──
-- 1. Add a partial unique index
--      idx_pol_unique_lovisa_item_no
--    on (purchase_order_id, lovisa_item_no) WHERE lovisa_item_no IS NOT NULL.
--    This enables `INSERT ... ON CONFLICT (...) WHERE ... DO NOTHING` and
--    enforces dedup at the constraint layer (defence in depth against
--    concurrent confirms).
-- 2. Rewrite `confirm_po_upload_one` line-items section to:
--      - Compute v_sort_offset = coalesce(max(sort_order), -1) + 1 of the
--        existing line items on the PO. New rows append AFTER existing rows
--        in the UI (matches expected additive UX).
--      - INSERT line items with ON CONFLICT DO NOTHING. Rows whose
--        `lovisa_item_no` is already on the PO are SKIPPED (existing values
--        preserved unchanged). Rows whose `lovisa_item_no` is NULL always
--        insert (no dedup key available; this is intentional).
--      - Remove the prior DELETE.
-- All other RPC behaviour preserved verbatim from
-- 20260427230150_add_raw_file_name_to_po_upload_rpc.sql:
--   - D-01/D-02 NULL-revision normalization (Path C SELECT-then-INSERT/UPDATE)
--   - D-08 INSERT vs UPDATE branch protections (po_type, status, created_*,
--     raw_file_url unchanged on UPDATE)
--   - TRZ-57 raw_file_name latest-wins on UPDATE
--   - Canonical line-items target purchase_order_line_items with the TRZ-48
--     column mapping
-- Function signature, return type, search_path, language, and security model
-- (SECURITY INVOKER) all unchanged.
--
-- ─── Pre-flight verified ────────────────────────────────────────────────────
-- Developer must run, in every target environment, BEFORE applying:
--   SELECT purchase_order_id, lovisa_item_no, COUNT(*)
--     FROM public.purchase_order_line_items
--    WHERE lovisa_item_no IS NOT NULL
--    GROUP BY purchase_order_id, lovisa_item_no
--   HAVING COUNT(*) > 1;
-- If any rows return, the unique-index DDL below FAILS. Resolve duplicates
-- (or revise the dedup key) before proceeding.
--
-- ─── Concurrency / correctness ─────────────────────────────────────────────
-- The unique index serializes concurrent inserts of the same
-- (purchase_order_id, lovisa_item_no): one wins, the loser's row is silently
-- dropped via ON CONFLICT DO NOTHING. Rows with NULL lovisa_item_no bypass
-- the partial index — both concurrent inserts succeed; this is correct for
-- additive semantics on rows without a natural identity.
-- ────────────────────────────────────────────────────────────────────────────

-- 1. Partial unique index for dedup safety.
create unique index if not exists idx_pol_unique_lovisa_item_no
  on public.purchase_order_line_items (purchase_order_id, lovisa_item_no)
  where lovisa_item_no is not null;

comment on index public.idx_pol_unique_lovisa_item_no is
  'TRZ-52: enforces dedup on additive PO re-upload. Partial: NULL lovisa_item_no rows are not constrained.';

-- 2. Rewrite RPC with additive merge.
create or replace function public.confirm_po_upload_one(
  p_account_id uuid,
  p_user_id uuid,
  p_po jsonb,
  p_line_items jsonb
)
returns table(po_id uuid, was_insert boolean)
set search_path = ''
as $$
declare
  v_po_id uuid;
  v_was_insert boolean;
  v_po_number text := p_po->>'po_number';
  v_revision text := p_po->>'revision';  -- NULL-safe: ->> returns NULL for missing keys
  v_sort_offset int;                      -- TRZ-52: append new rows after existing
begin
  -- D-01/D-02: Path C lookup with NULL-revision normalization
  select id into v_po_id
  from public.purchase_orders
  where account_id = p_account_id
    and po_number = v_po_number
    and coalesce(revision, '') = coalesce(v_revision, '');

  if v_po_id is null then
    -- INSERT branch (D-08: po_type='local_pick', status='active'; raw_file_url
    -- stays NULL per D-09; TRZ-57: raw_file_name writes from p_po).
    insert into public.purchase_orders (
      account_id,
      po_number,
      revision,
      store_name,
      store_number,
      country,
      currency,
      supplier,
      order_date,
      po_type,
      status,
      raw_file_name
    ) values (
      p_account_id,
      v_po_number,
      v_revision,
      p_po->>'store_name',
      p_po->>'store_no',
      p_po->>'country',
      p_po->>'currency',
      p_po->>'supplier',
      (p_po->>'order_date')::date,
      'local_pick',
      'active',
      p_po->>'raw_file_name'
    )
    returning id into v_po_id;

    v_was_insert := true;
  else
    -- UPDATE branch (D-08: NEVER touch po_type, status, created_at, created_by,
    -- raw_file_url; TRZ-57: raw_file_name DOES update on each re-upload).
    update public.purchase_orders
       set store_name = p_po->>'store_name',
           store_number = p_po->>'store_no',
           country = p_po->>'country',
           currency = p_po->>'currency',
           supplier = p_po->>'supplier',
           order_date = (p_po->>'order_date')::date,
           raw_file_name = p_po->>'raw_file_name'
     where id = v_po_id;

    v_was_insert := false;
  end if;

  -- TRZ-52: compute sort_order offset so new rows append AFTER existing rows.
  -- COALESCE(MAX,-1)+1 = 0 for fresh POs (no-op vs prior behaviour); = N for
  -- a PO with existing sort_order values 0..N-1.
  select coalesce(max(sort_order), -1) + 1
    into v_sort_offset
    from public.purchase_order_line_items
   where purchase_order_id = v_po_id
     and account_id = p_account_id;

  -- TRZ-52: ADDITIVE merge. ON CONFLICT DO NOTHING against the partial unique
  -- index idx_pol_unique_lovisa_item_no — rows with a lovisa_item_no already
  -- on this PO are SKIPPED (existing values preserved). Rows with NULL
  -- lovisa_item_no bypass the index and always INSERT.
  insert into public.purchase_order_line_items (
    account_id,
    purchase_order_id,
    lovisa_item_no,
    supplier_item_no,
    description,
    qty,
    price_per_unit,
    total_price,
    pick_warehouse,
    sort_order
  )
  select
    p_account_id,
    v_po_id,
    elem->>'item_no',                                                  -- TS sends 'item_no'  → 'lovisa_item_no'
    elem->>'supplier_item_no',
    elem->>'description',
    (elem->>'qty')::int,
    (elem->>'unit_price')::numeric,                                    -- TS sends 'unit_price' → 'price_per_unit'
    ((elem->>'qty')::int * (elem->>'unit_price')::numeric),            -- derived total_price
    elem->>'pick_warehouse',
    (ord - 1 + v_sort_offset)::int                                     -- TRZ-52: append after existing rows
  from jsonb_array_elements(p_line_items) with ordinality as t(elem, ord)
  on conflict (purchase_order_id, lovisa_item_no)
    where lovisa_item_no is not null
    do nothing;

  po_id := v_po_id;
  was_insert := v_was_insert;
  return next;
end;
$$ language plpgsql security invoker;

-- D-05: SECURITY INVOKER (NOT DEFINER) — RLS still enforces account_id scope on every
-- operation inside the function; the wrapper's has_permission re-check is the auth
-- layer, RLS is the defense in depth.

grant execute on function public.confirm_po_upload_one(uuid, uuid, jsonb, jsonb)
  to authenticated, service_role;
```

**Step D — Update schema mirror at `apps/web/supabase/schemas/76-purchase-orders-bulk-upload-rpc.sql`:**

Replace the entire file with:

1. Updated header comment block referencing TRZ-52 in the History section (append a
   new bullet after the TRZ-57 entry).
2. The exact same RPC body as Step C (everything from `create or replace function ...`
   through the final `grant execute ...`), so future `pnpm --filter web supabase:db:diff`
   runs do NOT regenerate the wipe-and-replace pattern.
3. The partial unique index `create unique index if not exists idx_pol_unique_lovisa_item_no
   on public.purchase_order_line_items ...` SHOULD ALSO be added to the schema mirror,
   placed near the bottom of the existing `apps/web/supabase/schemas/70-purchase-orders-core.sql`
   index block (alongside `ix_purchase_order_line_items_purchase_order_id`). The schema
   mirror at `76-...sql` keeps the RPC body only; the index belongs in the table-defining
   schema file `70-...sql`.

Schema-mirror edit specifics:

- `schemas/70-purchase-orders-core.sql` — append after line 122 (the existing
  `ix_purchase_order_line_items_account_id` index):

  ```sql
  -- TRZ-52: dedup partial unique index for additive PO re-upload
  create unique index if not exists idx_pol_unique_lovisa_item_no
    on public.purchase_order_line_items (purchase_order_id, lovisa_item_no)
    where lovisa_item_no is not null;
  ```

- `schemas/76-purchase-orders-bulk-upload-rpc.sql` — replace the function body and
  update the History block:

  ```
  - Patched via migration <new-migration-filename>.sql (TRZ-52, quick task
    260427-pdv): switch line-items section from full-replace (DELETE+INSERT)
    to additive merge — skip-if-exists on (purchase_order_id, lovisa_item_no)
    via INSERT ... ON CONFLICT DO NOTHING against partial unique index
    idx_pol_unique_lovisa_item_no. Existing line items are preserved on
    re-upload; new rows append after existing via sort_order offset.
  ```

</action>

<verify>

1. **Pre-flight (developer-run before migration):**
   - Duplicate-pair query (see exploration_findings §4) returns ZERO rows in every
     target environment.

2. **After migration applied (developer-run):**
   - `pnpm typecheck` passes (no TS contract changed; baseline expected to pass).
   - Manual smoke test on Dev:
     - (a) Upload a PO with 5 line items via the multi-PO upload UI. Confirm 5 rows
       in `purchase_order_line_items` for the new PO with `sort_order` 0..4.
     - (b) Re-upload the SAME file (5 same-`item_no` rows). Confirm `purchase_order_line_items`
       still has exactly 5 rows for that PO. The RPC `was_insert` returned `false`
       (UPDATE branch). No duplicates.
     - (c) Re-upload a modified file with 6 rows: the original 5 + 1 NEW
       `item_no`. Confirm `purchase_order_line_items` now has 6 rows. The new row's
       `sort_order` = 5 (max(prior) + 1). The original 5 rows are byte-for-byte
       unchanged (qty, price, description, last_modified all preserved).
     - (d) Re-upload a file with 5 rows where one has a CHANGED qty for an existing
       `item_no`. Confirm the existing row's qty is UNCHANGED (Dedup-A skip-if-exists,
       not upsert). Document this expectation in user-facing docs if relevant.

3. **Existing unit tests:** `pnpm --filter web vitest run po-upload-actions.confirm.test.ts`
   passes unchanged (TS payload contract is preserved).

</verify>

<done>

- Migration `<timestamp>_fix_po_upload_rpc_additive_merge.sql` created via supabase CLI
  (manual checkpoint), populated with the body in Step C, and applied to Dev via
  `pnpm --filter web supabase db push` (manual checkpoint).
- `pnpm supabase:web:typegen` re-run (manual checkpoint) — no TS type changes expected
  (function signature unchanged), but typegen is mandatory after every db push per
  project memory.
- `apps/web/supabase/schemas/76-purchase-orders-bulk-upload-rpc.sql` updated with the
  new RPC body and History block.
- `apps/web/supabase/schemas/70-purchase-orders-core.sql` updated with the partial
  unique index DDL.
- Smoke tests (a)-(d) above pass in Dev.
- Single git commit covering migration + schema mirrors. No TS code changes.

</done>

</task>

<manual_checkpoints>

Per project memory and the user's explicit task brief: every Supabase command is
deferred to the developer. The executor MUST stop and present each command for the
developer to run.

**Checkpoint 1 — Pre-flight duplicate check (BLOCKING, run BEFORE migration creation):**

The developer runs the following query in every target environment (Dev, QA, Prod) via
Supabase Studio SQL editor or `psql`:

```sql
SELECT purchase_order_id,
       lovisa_item_no,
       COUNT(*) AS dup_count
FROM public.purchase_order_line_items
WHERE lovisa_item_no IS NOT NULL
GROUP BY purchase_order_id, lovisa_item_no
HAVING COUNT(*) > 1
ORDER BY dup_count DESC;
```

- **Acceptance:** zero rows in every environment.
- **If any rows return:** STOP. Surface the (count, example pairs) to the user. The plan
  is BLOCKED pending a backfill decision.

**Checkpoint 2 — Create migration file:**

Developer runs:

```bash
pnpm --filter web supabase migration new fix_po_upload_rpc_additive_merge
```

Then the executor writes the migration body (Step C) into the newly-created
`apps/web/supabase/migrations/<timestamp>_fix_po_upload_rpc_additive_merge.sql`.

**Checkpoint 3 — Apply migration to Dev:**

Developer runs:

```bash
pnpm --filter web supabase db push
```

- Verify: migration applies cleanly (no UNIQUE INDEX failure — the pre-flight in
  Checkpoint 1 guarantees this).

**Checkpoint 4 — Regenerate types:**

Developer runs:

```bash
pnpm supabase:web:typegen
```

- No TS type changes expected (function signature unchanged) but mandatory per project
  memory after every `db push`.

**QA / Prod deployment** is a separate step the developer runs at their own cadence —
NOT part of this plan's execution scope. The pre-flight (Checkpoint 1) MUST be re-run
on QA and Prod environments before applying there.

</manual_checkpoints>

<commits>

One atomic commit:

```
fix(po-upload): additive merge on PO re-upload — preserve existing line items (TRZ-52)

Switch confirm_po_upload_one from full-replace (DELETE + INSERT) to additive
merge: skip-if-exists on (purchase_order_id, lovisa_item_no) via
ON CONFLICT DO NOTHING against a new partial unique index
idx_pol_unique_lovisa_item_no.

Existing line items are preserved unchanged; only payload rows whose
lovisa_item_no is not yet on the PO are inserted. New rows append after
existing rows via sort_order offset = coalesce(max(existing), -1) + 1.
NULL-lovisa_item_no rows always insert (no dedup possible).

Schema mirror at schemas/76-purchase-orders-bulk-upload-rpc.sql updated;
partial unique index added to schemas/70-purchase-orders-core.sql.

Pre-flight: duplicate-pair check on (purchase_order_id, lovisa_item_no)
verified zero rows in target environments before applying.

TS payload contract unchanged; no test edits required.
```

Files in this commit:

- `apps/web/supabase/migrations/<timestamp>_fix_po_upload_rpc_additive_merge.sql` (new)
- `apps/web/supabase/schemas/76-purchase-orders-bulk-upload-rpc.sql` (RPC body update)
- `apps/web/supabase/schemas/70-purchase-orders-core.sql` (partial unique index)

</commits>
