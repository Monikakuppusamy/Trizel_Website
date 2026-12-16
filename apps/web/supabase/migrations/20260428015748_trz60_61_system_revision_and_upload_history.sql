-- TRZ-60 + TRZ-61: System-owned PO revision counter + per-upload change history.
--
-- Quick task: 260427-swi
-- Branch:     feat/trz13-multi-po-upload
-- Apply:      Dev → QA → Prod via standard migration pipeline
--
-- ─── Bug summary ────────────────────────────────────────────────────────────
-- TRZ-60: today purchase_orders.revision is a varchar(20) populated from the
-- user's Excel "Revision" column, and Path C in confirm_po_upload_one treats
-- (account_id, po_number, revision) as the natural key. Per the user brief,
-- revision becomes a SYSTEM-OWNED monotonic counter keyed on
-- (account_id, po_number). First upload → 1, every re-upload → previous + 1.
-- The Excel value is ignored entirely at the DB layer.
--
-- TRZ-61: every confirmed upload (including the first) writes a history entry
-- capturing post-increment revision, upload timestamp, uploaded filename, and
-- a summary of changes (count of new line items inserted, derived from the
-- TRZ-52 skip-if-exists merge via GET DIAGNOSTICS ROW_COUNT).
--
-- ─── Decisions (full rationale in 260427-swi-PLAN.md) ───────────────────────
-- • Schema option β (additive): add `revision_number int not null default 1`
--   alongside the existing `revision varchar(20)`. Old column kept (defensive
--   migration pattern; project memory: schema drift across Dev/QA/Prod).
-- • New unique(account_id, po_number) constraint added; legacy 3-tuple
--   unique(account_id, po_number, revision) kept for now (cleanup deferred).
-- • Audit option δ (dedicated table): new public.po_upload_history table.
--   po_audit_log is field-level (field_name, old_value, new_value) and does
--   not model multi-attribute upload events. Existing audit-trail UI
--   untouched.
-- • Path C lookup keyed on (account_id, po_number) only, with
--   SELECT ... FOR UPDATE for atomic concurrent re-upload serialisation.
-- • TS payload at confirmPoUpload kept unchanged. RPC ignores
--   p_po->>'revision' (preserves test fixtures, minimum touch surface).
-- • Excel "Revision" column kept in parser/template; value never reaches the
--   DB (parser-side display only).
--
-- ─── Pre-flight verified ────────────────────────────────────────────────────
-- Live DB pre-flight on 2026-04-27 returned 0 (account_id, po_number)
-- duplicate groups in Dev (3 total POs). Unique constraint applies cleanly.
-- QA/Prod must re-run the same query before applying.
--
-- ─── Concurrency / correctness ─────────────────────────────────────────────
-- Two layers:
--   1. SELECT ... FOR UPDATE row-locks the existing PO row (if any) for the
--      duration of the RPC transaction. Concurrent re-uploads serialise.
--   2. unique(purchase_order_id, revision_number) on po_upload_history is
--      defence-in-depth. If two transactions somehow both compute revision
--      N+1, the loser fails on the unique-violation; user retries.
-- ────────────────────────────────────────────────────────────────────────────


-- ═══ TRZ-60 — system-owned revision counter ═════════════════════════════════

-- 1. Add revision_number column. Default 1 → existing rows backfill atomically.
alter table public.purchase_orders
  add column if not exists revision_number integer not null default 1;

comment on column public.purchase_orders.revision_number is
  'TRZ-60: system-owned monotonic counter per (account_id, po_number). 1 on first upload, +1 each re-upload. The legacy varchar `revision` column is no longer authoritative — keep for rollback safety, do not read.';

comment on column public.purchase_orders.revision is
  'Legacy: user-supplied revision string from Excel uploads pre-TRZ-60. NO LONGER READ — ignored entirely by the bulk-upload RPC. Retained for rollback safety only. New code must read revision_number.';

-- 2. New unique constraint enforcing one row per (account_id, po_number).
--    Legacy 3-tuple unique(account_id, po_number, revision) kept (defensive).
alter table public.purchase_orders
  add constraint purchase_orders_account_po_unique
  unique(account_id, po_number);


-- ═══ TRZ-61 — per-upload change history table ═══════════════════════════════

create table if not exists public.po_upload_history (
    id uuid primary key default extensions.uuid_generate_v4(),
    account_id uuid references public.accounts(id) on delete cascade not null,
    purchase_order_id uuid references public.purchase_orders(id) on delete cascade not null,

    revision_number integer not null,            -- post-increment value (matches purchase_orders.revision_number)
    raw_file_name varchar(500),                  -- nullable: matches purchase_orders.raw_file_name
    new_line_item_count integer not null default 0,
    summary text not null,                       -- e.g. "Initial upload, 132 line items" / "2 new line item(s) added"

    uploaded_by uuid references auth.users on delete set null,
    uploaded_at timestamptz default current_timestamp not null,

    -- Defence-in-depth concurrency: complements the RPC's SELECT ... FOR UPDATE.
    unique(purchase_order_id, revision_number)
);

comment on table public.po_upload_history is
  'TRZ-61: append-only history of PO uploads / re-uploads. One row per confirmed upload (including the first). Revision is the post-increment value from purchase_orders.revision_number.';

-- RLS — read with view permission, insert with manage permission. No update/delete.
alter table public.po_upload_history enable row level security;

revoke all on public.po_upload_history from authenticated, service_role;
grant select, insert on table public.po_upload_history to authenticated, service_role;

create policy "po_upload_history_select" on public.po_upload_history
  for select to authenticated using (
    public.can_view_purchase_orders(account_id)
  );

create policy "po_upload_history_insert" on public.po_upload_history
  for insert to authenticated with check (
    public.can_manage_purchase_orders(account_id)
  );

-- Indexes for common query patterns: PO detail page (by purchase_order_id)
-- and per-account exports (by account_id).
create index if not exists ix_po_upload_history_purchase_order_id
  on public.po_upload_history(purchase_order_id);
create index if not exists ix_po_upload_history_account_id
  on public.po_upload_history(account_id);


-- ═══ Rewrite confirm_po_upload_one ══════════════════════════════════════════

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
  -- lock to serialise concurrent re-uploads. The legacy `revision` column is
  -- intentionally NOT in the predicate; p_po->>'revision' is intentionally
  -- ignored (RPC reads only the system counter from now on).
  select id, revision_number
    into v_po_id, v_existing_rev
    from public.purchase_orders
   where account_id = p_account_id
     and po_number = v_po_number
   for update;

  if v_po_id is null then
    -- INSERT branch — first upload, revision_number = 1 (column default).
    -- D-08 (preserved): po_type='local_pick', status='active'; raw_file_url
    -- stays NULL per D-09. TRZ-57: raw_file_name writes from p_po.
    insert into public.purchase_orders (
      account_id,
      po_number,
      store_name,
      store_number,
      country,
      currency,
      supplier,
      order_date,
      po_type,
      status,
      raw_file_name
      -- NB: legacy `revision` (varchar) intentionally NOT written — stays NULL.
      -- `revision_number` defaults to 1.
    ) values (
      p_account_id,
      v_po_number,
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
    v_new_rev := 1;
  else
    -- UPDATE branch — increment revision_number atomically (under FOR UPDATE).
    -- D-08 (preserved): NEVER touch po_type, status, created_at, created_by,
    -- raw_file_url. TRZ-57 Option B: raw_file_name DOES update each re-upload.
    -- TRZ-60: revision_number increments here.
    v_new_rev := v_existing_rev + 1;
    update public.purchase_orders
       set store_name      = p_po->>'store_name',
           store_number    = p_po->>'store_no',
           country         = p_po->>'country',
           currency        = p_po->>'currency',
           supplier        = p_po->>'supplier',
           order_date      = (p_po->>'order_date')::date,
           raw_file_name   = p_po->>'raw_file_name',
           revision_number = v_new_rev
     where id = v_po_id;

    v_was_insert := false;
  end if;

  -- TRZ-52 (preserved): compute sort_order offset so new rows append AFTER
  -- existing rows. COALESCE(MAX,-1)+1 = 0 for fresh POs (no-op).
  select coalesce(max(sort_order), -1) + 1
    into v_sort_offset
    from public.purchase_order_line_items
   where purchase_order_id = v_po_id
     and account_id = p_account_id;

  -- TRZ-52 (preserved): ADDITIVE merge. ON CONFLICT DO NOTHING against the
  -- partial unique index idx_pol_unique_lovisa_item_no — rows whose
  -- lovisa_item_no is already on this PO are SKIPPED (existing values
  -- preserved). NULL lovisa_item_no rows bypass the index and always INSERT.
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
    (ord - 1 + v_sort_offset)::int
  from jsonb_array_elements(p_line_items) with ordinality as t(elem, ord)
  on conflict (purchase_order_id, lovisa_item_no)
    where lovisa_item_no is not null
    do nothing;

  -- TRZ-61: capture the count of newly-inserted line items via GET DIAGNOSTICS.
  -- ROW_COUNT = total payload rows minus rows skipped by ON CONFLICT.
  get diagnostics v_new_line_items = row_count;

  -- TRZ-61: build summary text. First upload reports total; re-upload reports new.
  if v_was_insert then
    v_summary := format('Initial upload, %s line items', v_new_line_items);
  else
    v_summary := format('%s new line item(s) added', v_new_line_items);
  end if;

  -- TRZ-61: write history entry (every confirmed upload, including the first).
  insert into public.po_upload_history (
    account_id,
    purchase_order_id,
    revision_number,
    raw_file_name,
    new_line_item_count,
    summary,
    uploaded_by
  ) values (
    p_account_id,
    v_po_id,
    v_new_rev,
    p_po->>'raw_file_name',
    v_new_line_items,
    v_summary,
    p_user_id
  );

  po_id := v_po_id;
  was_insert := v_was_insert;
  return next;
end;
$$ language plpgsql security invoker;

-- D-05: SECURITY INVOKER — RLS enforces account_id scope on every operation
-- inside the function; the wrapper's has_permission re-check is the auth
-- layer, RLS is the defense in depth.

grant execute on function public.confirm_po_upload_one(uuid, uuid, jsonb, jsonb)
  to authenticated, service_role;
