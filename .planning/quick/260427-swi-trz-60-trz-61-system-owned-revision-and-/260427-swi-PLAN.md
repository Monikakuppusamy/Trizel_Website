---
id: 260427-swi
title: TRZ-60 + TRZ-61 — system-owned PO revision + change history per re-upload
status: ready
mode: quick
created: 2026-04-26
branch: feat/trz13-multi-po-upload
scope:
  allow_migrations: true
tags:
  - trz-60
  - trz-61
  - purchase-orders
  - multi-po-upload
  - schema
  - rpc
  - audit
---

<objective>

Bundle two related changes to the multi-PO upload feature shipped in v1.10:

- **TRZ-60 — System-owned revision auto-increment.** Today `purchase_orders.revision` is a `varchar(20)` populated from the user's Excel "Revision" column, and Path C in the upload RPC treats `(account_id, po_number, revision)` as the natural key (so `LOV32306 / "A"` and `LOV32306 / "B"` are two distinct POs). Per the user brief, revision becomes a **system-owned monotonic counter** keyed on `(account_id, po_number)` only: first upload → 1, every re-upload → previous + 1. The Excel "Revision" column is **ignored entirely** at the DB layer.

- **TRZ-61 — Change history per re-upload.** Every confirmed upload (including the first) writes a history entry capturing post-increment revision, upload timestamp, uploaded filename, and a summary of changes (count of new line items inserted, derived from the TRZ-52 skip-if-exists merge).

**Recommended approach (the eight headline calls — full rationale in `<decisions>`):**

1. **Schema option β — additive.** Add `revision_number integer not null default 1` alongside the existing `revision varchar(20)`. Old column kept (defensive migration pattern per project memory; reversible if anything goes wrong in QA/Prod where schema drift exists).
2. **Audit option δ — dedicated `public.po_upload_history` table.** `po_audit_log` has no JSON details column and is a strict (field_name, old_value, new_value) tuple — an upload event is multi-field by nature and doesn't model cleanly. A dedicated table gives a clean data model and a clean read path for the "Change History" UI.
3. **Path C lookup change.** RPC drops `revision` from the natural-key SELECT; the lookup becomes `where account_id = X and po_number = Y` and is wrapped in a `FOR UPDATE` row lock on the matched PO row to serialise concurrent re-uploads.
4. **TS payload kept unchanged.** `confirmPoUpload` keeps sending `revision: po.header.revision ?? null` in `p_po`. The RPC simply does not read it. Existing tests at `po-upload-actions.confirm.test.ts:312, 387` continue to pass without modification.
5. **Excel "Revision" column kept in parser/template.** Parser still extracts it into `po.header.revision`; the value never reaches the DB. No template, parser, validator, or fixture changes — minimum touch surface.
6. **Summary of changes (minimum viable).** Count of `new_line_items` inserted = total payload rows minus rows skipped by ON CONFLICT — the RPC computes this as `affected_rows` from the `INSERT … RETURNING 1` and writes it to history. Header field changes are NOT tracked (out of scope; flagged as future work).
7. **First upload writes a history entry.** Revision = 1, summary = "Initial upload, N line items" — uniform timeline experience.
8. **Concurrency: SELECT … FOR UPDATE on the PO row** (recommendation 3) PLUS a unique constraint `unique(purchase_order_id, revision_number)` on the history table as defence in depth. Lovisa's concurrency is low; FOR UPDATE is simpler and atomic.

This plan has TWO atomic commits — one per Linear ticket — so they can be reverted independently if needed. Both ride on a SINGLE migration (cleaner than two: DDL changes are tightly coupled to the RPC rewrite, and one `migration new` + `db push` + `typegen` cycle is less manual ceremony).

</objective>

<exploration_findings>

### F-1. Current `revision` column origin and type

**Origin:** Migration `apps/web/supabase/migrations/20260328214331_create_purchase_orders.sql:60` creates `purchase_orders` with `revision varchar(20)` (NULLable; no default). Schema mirror at `apps/web/supabase/schemas/70-purchase-orders-core.sql:32` matches. Comment on the column reads: _"Revision identifier; NULL for the original, alphanumeric for revisions"_.

**Natural-key constraint:** `unique(account_id, po_number, revision)` — defined in both migration line 82 and schema line 54. This is the constraint that allows `(LOV32306, NULL)` and `(LOV32306, "A")` to coexist as two rows today.

### F-2. UI / TS surfaces that read or display `revision`

| File:line | Role | Action required for TRZ-60 |
|---|---|---|
| `apps/web/app/home/[account]/purchase-orders/_components/po-detail-client.tsx:48-50` | Renders `Revision: {po.revision ?? '—'}` in the PO summary card | **Change** to render `revision_number` (always defined, never `'—'`) |
| `apps/web/app/home/[account]/purchase-orders/_lib/server/po-queries.ts:38` | `PoForReview.revision: string \| null` | **Change** type to `revision: number` (non-null) |
| `apps/web/app/home/[account]/purchase-orders/_lib/server/po-queries.ts:72` | SELECT `revision` from `purchase_orders` | **Change** to SELECT `revision_number as revision` (alias keeps consumers stable) |
| `apps/web/app/home/[account]/purchase-orders/_lib/server/po-upload-actions.ts:706` | `revision: po.header.revision ?? null` in `p_po` payload | **Keep unchanged** — RPC ignores (D-04 in `<decisions>`) |
| `apps/web/app/home/[account]/purchase-orders/_lib/server/po-upload-actions.ts:461` | TS type for `header.revision` in `ParsedPo` | **Keep unchanged** — parser-side concern |
| `apps/web/app/home/[account]/purchase-orders/_lib/server/po-upload-page-actions.ts:160, 171` | Zod `revision: z.string().optional()` in `parsedPoSchema` | **Keep unchanged** — validates incoming TS payload, RPC ignores |
| `apps/web/app/home/[account]/purchase-orders/_lib/server/po-template-config.ts:31, 78` | Template column "Revision", `PoTemplateRow.revision?: string` | **Keep unchanged** — Excel parser still reads it |
| `apps/web/app/home/[account]/purchase-orders/_lib/server/__tests__/po-upload-actions.confirm.test.ts:312, 346, 387` | Asserts the RPC argument `p_po.revision` shape | **Keep unchanged** — TS payload preserved |

PO list page (`po-queries.ts:14` `getPurchaseOrders`) does NOT select revision — no change there.

### F-3. `po_audit_log` schema (the candidate for option γ)

Source: `apps/web/supabase/migrations/20260330045153_create_po_audit_log.sql:14-24`. Columns: `id uuid pk, account_id uuid, purchase_order_id uuid, field_name varchar(50), old_value text, new_value text, changed_by uuid, change_source enum('user','system'), created_at timestamptz`.

**Critical:** there is **no `details jsonb` column**. The model is a strict per-field old→new tuple.

**Loader:** `getPoAuditLog` at `apps/web/app/home/[account]/purchase-orders/_lib/server/po-queries.ts:275-345`. Returns `PoAuditLogEntry[]` keyed by `field_name` semantics.

**UI renderer:** `apps/web/app/home/[account]/purchase-orders/_components/po-audit-trail.tsx`. The `formatChange()` function at lines 44-51 special-cases `field_name === 'status'` and falls through to `{Humanized field} updated` — there is **no facility for multi-field event entries**. Forcing an upload event into this UI would require either a string-encoded `new_value` (ugly + breaks `humanizeFieldName`) or a UI rewrite (out of scope).

**No schema mirror exists** at `apps/web/supabase/schemas/` for `po_audit_log` — the migration is the sole source of truth. We need to create a schema mirror as part of this work for whatever audit table we land on (whether option γ extension or option δ new table).

**Existing audit writer:** `apps/web/app/home/[account]/purchase-orders/_lib/server/po-actions.ts:158-168` (status transitions, single insert via supabase-js client).

### F-4. Path C lookup — current behaviour and call sites

The lookup is on lines 95-99 of `apps/web/supabase/migrations/20260427232258_fix_po_upload_rpc_additive_merge.sql` (and mirrored in `apps/web/supabase/schemas/76-purchase-orders-bulk-upload-rpc.sql:51-55`):

```sql
select id into v_po_id
from public.purchase_orders
where account_id = p_account_id
  and po_number = v_po_number
  and coalesce(revision, '') = coalesce(v_revision, '');
```

This is the **only** call site that uses `(account_id, po_number, revision)` as a lookup key. `grep -rn "coalesce(revision" apps/web/supabase/` returns ONLY the RPC body. Removing `revision` from the predicate is safe.

### F-5. Live-DB pre-flight — DEFERRED to user

Per project memory ("Supabase db push always deferred to user"), the planner cannot execute against the live database. The pre-flight is embedded in `<manual_checkpoints>` step 1. Required because:

- TRZ-60's intent is "one PO row per `(account_id, po_number)`". If existing data has duplicates (e.g. `LOV32306 / NULL` AND `LOV32306 / "A"`), the migration must first reconcile them.
- Schema option β (additive) does NOT add a new unique constraint on `(account_id, po_number)` in this migration — it KEEPS the existing `unique(account_id, po_number, revision)`, which already prevents duplicates within a fixed revision string. **A new unique constraint on `(account_id, po_number)` is added IF the pre-flight passes, OR deferred if it doesn't.** See D-09.

If the pre-flight finds duplicate `(account_id, po_number)` groups, this plan transitions to `status: BLOCKED` and the developer chooses between (a) merge duplicates (manual decision, destructive), (b) keep them as separate POs (contradicts TRZ-60).

**Expected result:** Dev branch is fresh post-TRZ-13 with throwaway test data; pre-flight likely returns 0 rows. QA/Prod have not yet received the multi-PO upload feature on this branch (Lovisa cutover not done) and likely also clean.

### F-6. Parser preservation — Excel "Revision" still flows through TS

`po-template-config.ts:31` defines column `revision` as `required: false, scope: 'po', type: 'text'`. `po-upload-actions.ts:251-405` (`validateRow`) trims and stores it into `parsed.revision`. `groupByPoNumber` at line 568-576 hoists it onto `bucket.header.revision`. `confirmPoUpload` at line 706 sends it to the RPC.

After this plan: identical pipeline, RPC simply ignores `p_po->>'revision'`. **Zero parser/template/validator/fixture/test changes for the Excel "Revision" column.**

</exploration_findings>

<decisions>

### D-01. Schema for the new revision column → **Option β (additive)**

Add `revision_number integer not null default 1` ON TOP OF the existing `revision varchar(20)`. Keep the old column (no DROP).

**Rationale:**
- Project memory: "Supabase three-environment setup with schema drift / defensive migration pattern" — destructive DROPs in this monorepo have historically caused QA/Prod issues. The cost of carrying a now-unused 20-byte varchar column is negligible compared to the cost of a destructive migration that has to be reverted in production.
- Reversibility: if TRZ-60 needs to be rolled back (RPC issue, UAT failure), the old `revision` column is still there with its data intact.
- Decoupled migration: the new column is added as `not null default 1`, so the DDL is a single non-destructive `alter table ... add column`. Postgres backfills 1 for every existing row in O(table_size); no data migration needed.
- Path C still works because the RPC will be rewritten to use `(account_id, po_number)` as the lookup key — neither old nor new column appears in the predicate.

**Trade-off:** the legacy `revision varchar(20)` column persists indefinitely as cruft. Acceptable: we'll note it as deferred cleanup in `STATE.md`. If a future migration wants to drop it, that's a clean follow-up.

**Rejected: option α (repurpose).** Dropping the existing `revision varchar(20)` and adding a new `revision integer` requires either (a) a multi-step migration with a transient column or (b) `ALTER COLUMN ... TYPE integer USING ...` which fails on existing alphanumeric values. Both approaches fight the schema drift constraint.

### D-02. Change history table → **Option δ (dedicated `public.po_upload_history`)**

Create a new table:

```sql
create table public.po_upload_history (
    id uuid primary key default extensions.uuid_generate_v4(),
    account_id uuid references public.accounts(id) on delete cascade not null,
    purchase_order_id uuid references public.purchase_orders(id) on delete cascade not null,
    revision_number integer not null,            -- post-increment value
    raw_file_name varchar(500),                  -- nullable: matches purchase_orders.raw_file_name
    new_line_item_count integer not null default 0,
    summary text not null,                       -- e.g. "Initial upload, 132 line items" / "2 new line items added"
    uploaded_by uuid references auth.users on delete set null,
    uploaded_at timestamptz default current_timestamp not null,
    unique(purchase_order_id, revision_number)   -- defence-in-depth concurrency
);
```

**Rationale:**
- `po_audit_log` is field-level (`field_name`, `old_value`, `new_value`). An upload is a multi-attribute event (revision + filename + count + summary) that does not map onto that schema. Forcing it requires either (a) adding a `jsonb details` column to `po_audit_log` (changes contract for existing audit consumers, must update `getPoAuditLog` loader and `po-audit-trail.tsx` renderer), or (b) writing four `field_name` rows per upload (`field_name='revision'/'filename'/'count'/'summary'`, ugly and breaks the "field/old/new" semantic).
- A dedicated table gives a clean data model, a clean RLS policy, a clean read path (separate query in `po-queries.ts`), and a clean UI section on the PO detail page. The existing `po-audit-trail.tsx` UI for status changes remains untouched.
- The unique constraint `(purchase_order_id, revision_number)` is the defence-in-depth concurrency guard that complements D-08's `SELECT … FOR UPDATE`.

**Trade-off:** two history surfaces on the PO detail page (existing audit trail + new upload history). Acceptable — they answer different questions ("who changed status when?" vs "what files were uploaded when?"). Phase 41 already shipped with `po-audit-trail.tsx`; this plan adds a sibling component, not a replacement.

**Rejected: option γ (extend `po_audit_log`).** Would either contaminate the field-level model with a JSON details column (and force loader/renderer rewrites), or generate four messy field rows per upload. The data model mismatch is the deciding factor.

### D-03. Path C lookup change → **Drop `revision` from predicate, add `FOR UPDATE`**

```sql
-- before
select id into v_po_id from public.purchase_orders
where account_id = p_account_id and po_number = v_po_number
  and coalesce(revision, '') = coalesce(v_revision, '');

-- after
select id, revision_number into v_po_id, v_existing_rev
from public.purchase_orders
where account_id = p_account_id and po_number = v_po_number
for update;
```

**Rationale:**
- F-4 confirms this is the only call site using revision as a lookup key.
- `FOR UPDATE` row-locks the existing PO row (if any) for the duration of the RPC transaction. Two concurrent re-uploads of the same PO serialise: the second blocks until the first commits, then sees the incremented revision and increments again. This is the cleanest atomic counter.
- `FOR UPDATE` only locks rows it sees. On the INSERT branch (no existing row), there is no lock — but Postgres' transactional INSERT is naturally atomic; the unique constraint on `(purchase_order_id, revision_number)` in `po_upload_history` then catches the race.

### D-04. TS payload at `confirmPoUpload` → **Keep `revision: po.header.revision ?? null`**

The RPC's `p_po->>'revision'` extraction is removed (no read site after this plan). Sending it costs nothing and preserves backward compatibility with the test suite (avoids 3 test changes at `po-upload-actions.confirm.test.ts:312, 346, 387`). When/if a future cleanup sweep removes the parser-side `revision` field, the TS payload field can be dropped at the same time.

The RPC body explicitly drops both `v_revision` declaration and the `revision` column from the INSERT and UPDATE branches — so the value is silently discarded. Document this in the RPC migration header.

### D-05. Excel "Revision" column → **Parser preserved as-is**

`po-template-config.ts`, `po-upload-actions.ts` (parser/validator/grouper), and the upload-page UI all retain the "Revision" column as a free-text optional field. Per the user brief, the value is "ignored entirely" at the DB layer — meaning revision-as-system-counter does not look at the Excel value, but the parser still emits `parsed.revision` because (a) downstream consumers (Phase 40 review grid) might display it pre-confirm and (b) ripping it out of the parser is a cross-cutting change with high test churn for zero new behaviour.

The Phase 40 review grid reading `header.revision` is harmless: it shows what the user typed in Excel, which is no longer authoritative. Optional follow-up (deferred): collapse the "Revision" column from the template entirely; the user can decide later.

### D-06. Summary of changes for TRZ-61 → **Minimum viable: count of new line items**

```sql
-- inside the RPC, after the additive INSERT ... ON CONFLICT DO NOTHING:
get diagnostics v_new_line_items = row_count;

-- summary text:
if v_was_insert then
  v_summary := format('Initial upload, %s line items', v_new_line_items);
else
  v_summary := format('%s new line item(s) added', v_new_line_items);
end if;
```

`GET DIAGNOSTICS … ROW_COUNT` returns the number of rows actually inserted by the prior `INSERT` statement (which is total payload rows minus rows skipped by `ON CONFLICT DO NOTHING`). This is exactly the "new line items added" semantic the user asked for.

**Future work (NOT in scope, flagged):**
- Track header field changes (currency, supplier, store_name, etc.) by diffing pre/post values inside the UPDATE branch. Requires either a per-field comparison block in the RPC or piggy-backing on `po_audit_log` writes from the RPC.
- Track quantity changes on existing line items. NOT applicable today (TRZ-52 is skip-if-exists, so existing rows are never touched). Would need to swap to upsert.
- Listing specific `lovisa_item_no` values added. Storage is unbounded (a 200-line PO would have a 200-element array). Defer until a real ask.

### D-07. First upload writes a history entry → **Yes, revision_number = 1**

The RPC writes a history entry on BOTH branches:
- INSERT branch: `revision_number = 1`, summary = `format('Initial upload, %s line items', v_new_line_items)`.
- UPDATE branch: `revision_number = v_existing_rev + 1`, summary = `format('%s new line item(s) added', v_new_line_items)`.

Uniform timeline; users see "Revision 1 — Initial upload" on the very first re-open of the PO detail page. This is what the user brief asked for ("Confirm in the plan and document the entry shape").

### D-08. Concurrency → **`SELECT … FOR UPDATE` + unique constraint on history table**

Two layers:
1. **Primary:** the `SELECT id, revision_number INTO ... FOR UPDATE` (D-03) row-locks the existing PO. Concurrent re-uploads serialise atomically.
2. **Defence in depth:** `unique(purchase_order_id, revision_number)` on `po_upload_history` (D-02 schema). If somehow two transactions both compute `revision_number = N+1` and both try to insert, the loser fails on the unique-violation. The RPC propagates the error up — the user sees an error toast and retries; on retry the now-correct revision is used.

The `purchase_orders.revision_number` column itself does NOT need a unique constraint (it's keyed by `(account_id, po_number)` semantically, and that uniqueness is enforced elsewhere — see D-09).

### D-09. Unique constraint on `(account_id, po_number)` → **Add IF pre-flight is clean**

Today: `unique(account_id, po_number, revision)`. With revision becoming a counter, two rows with the same `(account_id, po_number)` would both have `revision_number` (each starting at 1 if separately created), which contradicts the new natural-key intent.

**Plan:**
- Pre-flight (manual checkpoint M-1): query the live DB for duplicate `(account_id, po_number)` groups.
- **If pre-flight returns 0 rows** (expected): the migration adds `unique(account_id, po_number)` and **keeps** the legacy `unique(account_id, po_number, revision)` (no drop — defensive). Both constraints will be satisfied by all existing rows (each row has a unique `(account_id, po_number)` already, and the legacy 3-tuple is automatically unique too).
- **If pre-flight returns rows**: this plan transitions to `status: BLOCKED`. Replace `<tasks>` with `<blocker>` and surface to user.

The legacy 3-tuple constraint becomes redundant once the new 2-tuple is in place. Dropping it is a future cleanup, NOT in scope.

</decisions>

<tasks>

<task id="T1" type="auto" ref="trz-60">
  <name>T1: TRZ-60 — system-owned revision_number on purchase_orders + RPC rewrite</name>
  <files>
    - apps/web/supabase/migrations/[NEW]_trz60_61_system_revision_and_upload_history.sql
    - apps/web/supabase/schemas/70-purchase-orders-core.sql
    - apps/web/supabase/schemas/76-purchase-orders-bulk-upload-rpc.sql
    - apps/web/app/home/[account]/purchase-orders/_lib/server/po-queries.ts
    - apps/web/app/home/[account]/purchase-orders/_components/po-detail-client.tsx
  </files>
  <action>

**Note:** T1 and T2 share a single migration file (one `migration new` cycle). T2's DDL is appended to T1's migration file. Both tasks ride on the same `db push` and `typegen` run. The TWO commits split the codebase changes by ticket; the migration is committed with T1.

**Step 1.1 — Create the migration scaffold (manual M-1 + M-2 prerequisites).**

After M-1 pre-flight passes and M-2 (`migration new`) creates the empty file, fill it with:

```sql
-- ─── TRZ-60 (system-owned revision counter) ──────────────────────────────────
-- 1. Add revision_number to purchase_orders. Default 1, not null. Existing rows
--    auto-backfill to 1. Old `revision varchar(20)` column kept (Option β —
--    defensive migration pattern; future cleanup task).
alter table public.purchase_orders
  add column if not exists revision_number integer not null default 1;

comment on column public.purchase_orders.revision_number is
  'TRZ-60: system-owned monotonic counter per (account_id, po_number). 1 on first upload, +1 each re-upload. The legacy varchar `revision` column is no longer authoritative — keep for rollback safety, do not read.';

-- 2. New unique constraint enforcing one row per (account_id, po_number). Legacy
--    3-tuple constraint kept as-is (will be cleaned up in a follow-up).
alter table public.purchase_orders
  add constraint purchase_orders_account_po_unique
  unique(account_id, po_number);
```

**Step 1.2 — Rewrite the RPC body.** Replace the body of `public.confirm_po_upload_one` in the SAME migration file:

```sql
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
  v_sort_offset int;
  v_existing_rev int;
  v_new_rev int;
  v_new_line_items int;
  v_summary text;
begin
  -- TRZ-60: Path C lookup keyed by (account_id, po_number) with FOR UPDATE row
  -- lock to serialise concurrent re-uploads. `revision` is no longer in the
  -- predicate; v_revision is intentionally not declared (RPC ignores p_po->>'revision').
  select id, revision_number
    into v_po_id, v_existing_rev
    from public.purchase_orders
   where account_id = p_account_id
     and po_number = v_po_number
   for update;

  if v_po_id is null then
    -- INSERT branch — first upload, revision_number = 1 (column default).
    insert into public.purchase_orders (
      account_id, po_number,
      store_name, store_number, country, currency, supplier, order_date,
      po_type, status, raw_file_name
      -- NB: `revision` (legacy varchar) intentionally NOT written. Stays NULL.
      -- `revision_number` defaults to 1.
    ) values (
      p_account_id, v_po_number,
      p_po->>'store_name', p_po->>'store_no', p_po->>'country',
      p_po->>'currency', p_po->>'supplier', (p_po->>'order_date')::date,
      'local_pick', 'active', p_po->>'raw_file_name'
    )
    returning id into v_po_id;

    v_was_insert := true;
    v_new_rev := 1;
  else
    -- UPDATE branch — increment revision_number atomically (under FOR UPDATE lock).
    v_new_rev := v_existing_rev + 1;
    update public.purchase_orders
       set store_name   = p_po->>'store_name',
           store_number = p_po->>'store_no',
           country      = p_po->>'country',
           currency     = p_po->>'currency',
           supplier     = p_po->>'supplier',
           order_date   = (p_po->>'order_date')::date,
           raw_file_name = p_po->>'raw_file_name',
           revision_number = v_new_rev
     where id = v_po_id;

    v_was_insert := false;
  end if;

  -- TRZ-52 (preserved verbatim): compute sort_order offset.
  select coalesce(max(sort_order), -1) + 1
    into v_sort_offset
    from public.purchase_order_line_items
   where purchase_order_id = v_po_id
     and account_id = p_account_id;

  -- TRZ-52 (preserved verbatim): additive merge.
  insert into public.purchase_order_line_items (
    account_id, purchase_order_id,
    lovisa_item_no, supplier_item_no, description, qty,
    price_per_unit, total_price, pick_warehouse, sort_order
  )
  select
    p_account_id, v_po_id,
    elem->>'item_no', elem->>'supplier_item_no', elem->>'description',
    (elem->>'qty')::int,
    (elem->>'unit_price')::numeric,
    ((elem->>'qty')::int * (elem->>'unit_price')::numeric),
    elem->>'pick_warehouse',
    (ord - 1 + v_sort_offset)::int
  from jsonb_array_elements(p_line_items) with ordinality as t(elem, ord)
  on conflict (purchase_order_id, lovisa_item_no)
    where lovisa_item_no is not null
    do nothing;

  -- TRZ-61: capture the count of newly-inserted line items via GET DIAGNOSTICS.
  get diagnostics v_new_line_items = row_count;

  -- TRZ-61: build summary + write history entry. (See T2 for the table DDL —
  -- DDL is appended to this same migration file in step 2.1.)
  if v_was_insert then
    v_summary := format('Initial upload, %s line items', v_new_line_items);
  else
    v_summary := format('%s new line item(s) added', v_new_line_items);
  end if;

  insert into public.po_upload_history (
    account_id, purchase_order_id,
    revision_number, raw_file_name, new_line_item_count, summary,
    uploaded_by
  ) values (
    p_account_id, v_po_id,
    v_new_rev, p_po->>'raw_file_name', v_new_line_items, v_summary,
    p_user_id
  );

  po_id := v_po_id;
  was_insert := v_was_insert;
  return next;
end;
$$ language plpgsql security invoker;

grant execute on function public.confirm_po_upload_one(uuid, uuid, jsonb, jsonb)
  to authenticated, service_role;
```

**Step 1.3 — Update schema mirrors (non-functional, declarative).**

In `apps/web/supabase/schemas/70-purchase-orders-core.sql`:
- Add `revision_number integer not null default 1` to the `create table` block (column list, after `revision varchar(20)`).
- Add `unique(account_id, po_number)` constraint to the table.
- Update the comment on `revision` to mark it as legacy.
- Add a comment on `revision_number` matching the migration.

In `apps/web/supabase/schemas/76-purchase-orders-bulk-upload-rpc.sql`:
- Replace the entire RPC body with the T1.2 version.
- Update the History block at the top of the file to add a new entry: `Patched via migration [NEW filename] (TRZ-60 + TRZ-61, quick task 260427-swi): revision becomes a system-owned monotonic counter; `revision` removed from Path C lookup; FOR UPDATE row lock added; po_upload_history insert at end of body.`

**Step 1.4 — Update TS query layer.** `apps/web/app/home/[account]/purchase-orders/_lib/server/po-queries.ts`:
- Line 38: change `revision: string | null;` → `revision: number;` in `PoForReview`.
- Line 72: change SELECT string from `'id, po_number, revision, store_name, ...'` to `'id, po_number, revision_number, store_name, ...'`. Then in the return mapper, alias: when constructing `po`, include `revision: data.revision_number as number`. (Or simpler: include `revision_number` in the SELECT list and the type, and update consumers.)

**Recommended exact edit:** keep the type field name as `revision` for minimal consumer-side churn. Change SELECT to fetch `revision_number` and rename in mapping:

```typescript
// po-queries.ts
export type PoForReview = {
  id: string;
  po_number: string;
  revision: number;        // CHANGED: was string | null
  // ... rest unchanged
};

// Inside getPurchaseOrderForReview:
const { data, error } = await client
  .from('purchase_orders')
  .select('id, po_number, revision_number, store_name, store_number, country, currency, po_type, status, raw_file_name')
  .eq('id', poId)
  .eq('account_id', accountId)
  .single();

// ... rename revision_number → revision in the returned object:
return {
  po: {
    ...data,
    revision: (data as { revision_number: number }).revision_number,
  } as PoForReview,
  lineItems: ...,
};
```

**Step 1.5 — Update PO detail UI.** `apps/web/app/home/[account]/purchase-orders/_components/po-detail-client.tsx:48-50`:

```tsx
// before
<p className="text-sm">{po.revision ?? '—'}</p>

// after
<p className="text-sm">{po.revision}</p>
```

(The `?? '—'` fallback is no longer needed; `revision` is a non-null `number`.)

  </action>
  <verify>
- TypeScript: `pnpm --filter web typecheck` passes.
- Lint: `pnpm --filter web lint` passes.
- Tests: `pnpm --filter web test po-upload` passes — specifically the three tests at `po-upload-actions.confirm.test.ts:312, 346, 387` that assert the RPC argument shape (these still pass because `revision: 'A' | null` is still being SENT in `p_po`; the RPC just doesn't read it).
- Manual smoke (after M-3 db push + M-4 typegen): upload `lovisa-test.xlsx` to a fresh account → PO detail page shows "Revision: 1". Re-upload same file → PO detail page shows "Revision: 2". Upload a third time → "Revision: 3". The "Revision" column from the Excel file (which the parser still reads) does not appear anywhere in the UI for the persisted PO.
  </verify>
  <done>
- Migration file created and committed.
- Schema mirrors (70 and 76) updated.
- `po-queries.ts` and `po-detail-client.tsx` updated.
- All existing tests pass without modification.
- Manual smoke confirms revision increments monotonically per `(account_id, po_number)`.
- Commit C-1 created (see `<commits>`).
  </done>
</task>

<task id="T2" type="auto" ref="trz-61">
  <name>T2: TRZ-61 — po_upload_history table + RLS + UI surface</name>
  <files>
    - apps/web/supabase/migrations/[SAME FILE AS T1]_trz60_61_system_revision_and_upload_history.sql (append-only)
    - apps/web/supabase/schemas/77-po-upload-history.sql (NEW)
    - apps/web/app/home/[account]/purchase-orders/_lib/po-schemas.ts
    - apps/web/app/home/[account]/purchase-orders/_lib/server/po-queries.ts
    - apps/web/app/home/[account]/purchase-orders/_components/po-upload-history.tsx (NEW)
    - apps/web/app/home/[account]/purchase-orders/_components/po-detail-client.tsx
    - apps/web/app/home/[account]/purchase-orders/[id]/page.tsx
  </files>
  <action>

**Step 2.1 — Append DDL to the SAME migration file as T1.**

```sql
-- ─── TRZ-61 (per-upload change history) ─────────────────────────────────────

-- 1. Table.
create table if not exists public.po_upload_history (
    id uuid primary key default extensions.uuid_generate_v4(),
    account_id uuid references public.accounts(id) on delete cascade not null,
    purchase_order_id uuid references public.purchase_orders(id) on delete cascade not null,

    revision_number integer not null,
    raw_file_name varchar(500),
    new_line_item_count integer not null default 0,
    summary text not null,

    uploaded_by uuid references auth.users on delete set null,
    uploaded_at timestamptz default current_timestamp not null,

    -- D-08 defence-in-depth: concurrent re-uploads computing the same revision
    -- number both fail the second insert via this constraint. RPC's FOR UPDATE
    -- (D-03) is the primary serialisation; this is the safety net.
    unique(purchase_order_id, revision_number)
);

comment on table public.po_upload_history is
  'TRZ-61: append-only history of PO uploads / re-uploads. One row per confirmed upload (including the first). Revision is the post-increment value from purchase_orders.revision_number.';

-- 2. RLS.
alter table public.po_upload_history enable row level security;

revoke all on public.po_upload_history from authenticated, service_role;
grant select, insert on table public.po_upload_history to authenticated, service_role;
-- No update / delete grant — append-only.

create policy "po_upload_history_select" on public.po_upload_history
  for select to authenticated using (
    public.can_view_purchase_orders(account_id)
  );

create policy "po_upload_history_insert" on public.po_upload_history
  for insert to authenticated with check (
    public.can_manage_purchase_orders(account_id)
  );

-- 3. Indexes.
create index if not exists ix_po_upload_history_purchase_order_id
  on public.po_upload_history(purchase_order_id);
create index if not exists ix_po_upload_history_account_id
  on public.po_upload_history(account_id);
```

**Step 2.2 — Create schema mirror `apps/web/supabase/schemas/77-po-upload-history.sql`.**

Mirror the table DDL, RLS policies, and indexes from step 2.1 (the schema mirror is the declarative source-of-truth for future `supabase:db:diff`).

**Step 2.3 — Add TS type to `po-schemas.ts`.**

```typescript
// Append to apps/web/app/home/[account]/purchase-orders/_lib/po-schemas.ts:
export type PoUploadHistoryEntry = {
  id: string;
  revision_number: number;
  raw_file_name: string | null;
  new_line_item_count: number;
  summary: string;
  uploaded_by: string | null;
  uploaded_by_name: string | null;
  uploaded_by_email: string | null;
  uploaded_at: string;
};
```

**Step 2.4 — Add loader in `po-queries.ts`.**

```typescript
// Append to apps/web/app/home/[account]/purchase-orders/_lib/server/po-queries.ts:
import type { PoUploadHistoryEntry } from '../po-schemas';

export async function getPoUploadHistory(
  poId: string,
  accountId: string,
): Promise<PoUploadHistoryEntry[]> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const client = getSupabaseServerClient() as any;

  const { data, error } = await client
    .from('po_upload_history')
    .select('id, revision_number, raw_file_name, new_line_item_count, summary, uploaded_by, uploaded_at')
    .eq('purchase_order_id', poId)
    .eq('account_id', accountId)
    .order('revision_number', { ascending: false });

  if (error) throw error;
  if (!data || data.length === 0) return [];

  // Enrich with uploaded_by_name / uploaded_by_email (mirrors getPoAuditLog
  // pattern at po-queries.ts:292-318 — accounts table where id = user_id).
  const userIds = [
    ...new Set(
      (data as Array<{ uploaded_by: string | null }>)
        .map((e) => e.uploaded_by)
        .filter(Boolean) as string[],
    ),
  ];

  const userMap = new Map<string, { name: string; email: string }>();
  if (userIds.length > 0) {
    const { data: accounts } = await client
      .from('accounts')
      .select('id, name, email')
      .in('id', userIds);

    if (accounts) {
      for (const acc of accounts as Array<{ id: string; name: string; email: string }>) {
        userMap.set(acc.id, { name: acc.name, email: acc.email });
      }
    }
  }

  return (data as Array<{
    id: string;
    revision_number: number;
    raw_file_name: string | null;
    new_line_item_count: number;
    summary: string;
    uploaded_by: string | null;
    uploaded_at: string;
  }>).map((entry) => ({
    ...entry,
    uploaded_by_name: entry.uploaded_by ? (userMap.get(entry.uploaded_by)?.name ?? null) : null,
    uploaded_by_email: entry.uploaded_by ? (userMap.get(entry.uploaded_by)?.email ?? null) : null,
  }));
}
```

**Step 2.5 — Create UI component `po-upload-history.tsx`.**

Mirror `po-audit-trail.tsx` structure (collapsible card, table with Date / User / Revision / File / Summary columns). Render in reverse-chronological order (already pre-sorted by the loader). Default collapsed.

```tsx
'use client';

import { useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { Badge } from '@kit/ui/badge';
import type { PoUploadHistoryEntry } from '../_lib/po-schemas';

const dateFormatter = new Intl.DateTimeFormat('en-AU', {
  day: '2-digit', month: 'short', year: 'numeric',
  hour: '2-digit', minute: '2-digit', hour12: false,
});

interface PoUploadHistoryProps {
  entries: PoUploadHistoryEntry[];
}

export function PoUploadHistory({ entries }: PoUploadHistoryProps) {
  const [isExpanded, setIsExpanded] = useState(false);

  return (
    <div className="rounded-md border">
      <div
        className="cursor-pointer flex items-center gap-2 py-3 px-4"
        onClick={() => setIsExpanded((p) => !p)}
        data-test="po-upload-history-toggle"
      >
        {isExpanded ? <ChevronDown className="h-4 w-4 shrink-0" /> : <ChevronRight className="h-4 w-4 shrink-0" />}
        <span className="font-semibold text-sm">Upload History</span>
        <Badge variant="secondary">{entries.length}</Badge>
      </div>
      {isExpanded && (
        entries.length === 0 ? (
          <p className="text-muted-foreground rounded-lg border border-dashed m-4 p-8 text-center text-sm">
            No upload history yet.
          </p>
        ) : (
          <div className="overflow-x-auto border-t">
            <table className="w-full text-sm" data-test="po-upload-history-table">
              <thead>
                <tr className="border-b">
                  <th className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground px-4 py-2 text-left w-20">Rev</th>
                  <th className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground px-4 py-2 text-left w-44">Date</th>
                  <th className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground px-4 py-2 text-left w-40">User</th>
                  <th className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground px-4 py-2 text-left">File</th>
                  <th className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground px-4 py-2 text-left">Summary</th>
                </tr>
              </thead>
              <tbody>
                {entries.map((e) => (
                  <tr key={e.id} className="border-b last:border-b-0" data-test="po-upload-history-row">
                    <td className="px-4 py-2 text-sm w-20">{e.revision_number}</td>
                    <td className="px-4 py-2 text-sm w-44">{dateFormatter.format(new Date(e.uploaded_at))}</td>
                    <td className="px-4 py-2 text-sm w-40">{e.uploaded_by_name ?? e.uploaded_by_email ?? 'System'}</td>
                    <td className="px-4 py-2 text-sm">{e.raw_file_name ?? '—'}</td>
                    <td className="px-4 py-2 text-sm">{e.summary}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      )}
    </div>
  );
}
```

**Step 2.6 — Wire the new component in.**

`apps/web/app/home/[account]/purchase-orders/_components/po-detail-client.tsx`: add `uploadHistory: PoUploadHistoryEntry[]` to `PoDetailClientProps`, render `<PoUploadHistory entries={uploadHistory} />` directly above the existing `<PoAuditTrail entries={auditLog} />` (lines 70-71).

`apps/web/app/home/[account]/purchase-orders/[id]/page.tsx`: load via `Promise.all`, pass to `PoDetailClient` as `uploadHistory={uploadHistory}`. (Inspect this file's existing data-loading pattern; mirror it.)

  </action>
  <verify>
- TypeScript: `pnpm --filter web typecheck` passes.
- Lint: `pnpm --filter web lint` passes.
- Manual smoke: upload `lovisa-test.xlsx` (132 lines) to a fresh PO → PO detail page shows "Upload History (1)" → expand → row reads `Rev 1 | <date> | <user> | lovisa-test.xlsx | Initial upload, 132 line items`. Re-upload the same file unchanged → "Upload History (2)" → top row reads `Rev 2 | <date> | <user> | lovisa-test.xlsx | 0 new line item(s) added`. Add 2 new lines and re-upload → top row reads `Rev 3 | ... | 2 new line item(s) added`.
- RLS spot-check: a member of a different account does NOT see entries (return empty array via `getPoUploadHistory`).
  </verify>
  <done>
- Schema mirror `77-po-upload-history.sql` created.
- Loader, type, and UI component land.
- Existing audit trail UI (status changes) untouched.
- Commit C-2 created (see `<commits>`).
  </done>
</task>

</tasks>

<manual_checkpoints>

Per project memory: every Supabase command is run by the user. Both tasks share a single migration / `db push` / `typegen` cycle (one `migration new` call).

**M-1. Live-DB pre-flight.** Run BEFORE creating the migration. If any rows return, this plan transitions to `BLOCKED` (replace `<tasks>` with `<blocker>` and surface options).

```sql
-- Are there any (account_id, po_number) groups with multiple rows?
SELECT account_id, po_number, COUNT(*) AS row_count, array_agg(revision) AS revisions
FROM public.purchase_orders
GROUP BY account_id, po_number
HAVING COUNT(*) > 1;

-- Sanity baseline.
SELECT
  COUNT(*) AS total_pos,
  COUNT(*) FILTER (WHERE revision IS NOT NULL) AS rows_with_user_revision,
  COUNT(DISTINCT revision) AS distinct_revision_values
FROM public.purchase_orders;

-- Uniqueness of the new natural key on existing data (must equal total_pos):
SELECT COUNT(*) AS distinct_account_po_pairs
FROM (SELECT DISTINCT account_id, po_number FROM public.purchase_orders) x;
```

Run on Dev (and ideally QA) via `mcp__supabase__execute_sql` or the Supabase Studio SQL editor.

**M-2. Create the migration scaffold.** USER runs:
```bash
pnpm --filter web supabase migration new trz60_61_system_revision_and_upload_history
```
This creates the file at `apps/web/supabase/migrations/[timestamp]_trz60_61_system_revision_and_upload_history.sql`. Claude then writes the body per T1 step 1.1-1.2 and T2 step 2.1.

**M-3. Apply the migration to Dev.** USER runs:
```bash
pnpm --filter web supabase db push
```

**M-4. Regenerate types.** USER runs:
```bash
pnpm supabase:web:typegen
```
This refreshes `packages/supabase/src/database.types.ts` with the new `revision_number` column on `purchase_orders` and the new `po_upload_history` table.

**M-5. Manual smoke test.** USER follows the verify section of T1 and T2 in the running Dev app.

**(Out-of-scope for this plan, USER does later when ready):** apply migration to QA, then Prod, in the same pattern. The migration is non-destructive (no DROP, no RPC argument-signature change), so it is safe to apply incrementally.

</manual_checkpoints>

<commits>

**C-1 (after M-3, M-4 complete and T1 verify passes):**

```
feat(po): TRZ-60 system-owned revision counter on purchase_orders

- Add revision_number int not null default 1 to purchase_orders (additive
  schema; legacy varchar `revision` retained for rollback safety).
- Add unique(account_id, po_number) constraint; legacy 3-tuple kept.
- Rewrite confirm_po_upload_one Path C lookup to key on (account_id,
  po_number) only, with SELECT ... FOR UPDATE for atomic concurrent
  re-upload serialisation. RPC ignores p_po->>'revision' (TS payload
  unchanged for backward compat with the test suite).
- Update PoForReview type and po-detail-client to render the new counter.

Quick task: 260427-swi (TRZ-60)
```

Files in C-1:
- `apps/web/supabase/migrations/[timestamp]_trz60_61_system_revision_and_upload_history.sql` (created with T1 + T2 DDL together)
- `apps/web/supabase/schemas/70-purchase-orders-core.sql`
- `apps/web/supabase/schemas/76-purchase-orders-bulk-upload-rpc.sql`
- `apps/web/app/home/[account]/purchase-orders/_lib/server/po-queries.ts` (T1 changes only)
- `apps/web/app/home/[account]/purchase-orders/_components/po-detail-client.tsx` (revision rendering only)
- `packages/supabase/src/database.types.ts` (typegen output)

**C-2 (after T2 verify passes):**

```
feat(po): TRZ-61 record per-upload change history

- New public.po_upload_history table: revision_number, raw_file_name,
  new_line_item_count, summary, uploaded_by, uploaded_at. RLS via the
  existing can_view_purchase_orders / can_manage_purchase_orders helpers.
  Append-only (no update/delete grant). Unique(po_id, revision_number)
  as concurrency defence-in-depth alongside the RPC's FOR UPDATE.
- RPC writes one history row per confirmed upload (including the first):
  GET DIAGNOSTICS captures the count of new line items inserted by the
  TRZ-52 additive merge; summary = "Initial upload, N line items" on
  insert / "M new line item(s) added" on re-upload.
- New PoUploadHistory client component (collapsible card mirroring
  PoAuditTrail). Wired into PoDetailClient above the audit trail.
- New getPoUploadHistory loader, PoUploadHistoryEntry type.

Quick task: 260427-swi (TRZ-61)
```

Files in C-2:
- `apps/web/supabase/schemas/77-po-upload-history.sql` (new)
- `apps/web/app/home/[account]/purchase-orders/_lib/po-schemas.ts`
- `apps/web/app/home/[account]/purchase-orders/_lib/server/po-queries.ts` (T2 additions only)
- `apps/web/app/home/[account]/purchase-orders/_components/po-upload-history.tsx` (new)
- `apps/web/app/home/[account]/purchase-orders/_components/po-detail-client.tsx` (wire-up)
- `apps/web/app/home/[account]/purchase-orders/[id]/page.tsx` (loader call + prop)

The history table DDL physically lives in the same migration file as T1's DDL (created in C-1) — that's intentional for a single `db push` cycle. The schema mirror `77-po-upload-history.sql` is the declarative artifact and lives in C-2 alongside its consumers.

</commits>

<follow_ups>

Not in this plan but flagged for future work:

1. **Drop legacy `revision varchar(20)` column** from `purchase_orders`. Defer until at least one full Lovisa upload cycle has run on the new system in production and we're confident the rollback path is unneeded.
2. **Drop `unique(account_id, po_number, revision)` constraint.** Redundant once the new 2-tuple constraint is in place.
3. **Remove "Revision" column from the Excel template / parser.** Per D-05, the parser still emits `parsed.revision` for harmless backward compatibility. A future PR can sweep this out alongside template version bump.
4. **Richer summaries in `po_upload_history.summary`.** Header field changes (currency, supplier...), specific lovisa_item_no values added. Defer until a real ask.

</follow_ups>
