-- ============================================================================
-- Shipment Comments — Task extension
--
-- Adds the invoice module's "comment or task" pattern to shipment_comments:
-- a task is a shipment_comments row with is_action_item = true plus the extra
-- task fields below. Reuses the existing public.task_status enum and
-- public.task_categories table (both already generic, account_id-scoped, and
-- already used by invoice tasks) rather than duplicating them.
--
-- Because a task IS a shipment_comments row, it automatically inherits the
-- same shipment/PO scope-sharing visibility already built for comments (see
-- 83-shipment-comments.sql) — a PO-specific task shows up, and can be
-- actioned, on every shipment linked to that PO, exactly like a comment.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Task fields on shipment_comments
-- ----------------------------------------------------------------------------
alter table public.shipment_comments
  add column if not exists is_action_item boolean not null default false,
  add column if not exists due_date timestamptz,
  add column if not exists task_status public.task_status default 'open',
  add column if not exists task_category_id uuid references public.task_categories (id) on delete set null,
  add column if not exists resolved_by uuid references auth.users (id) on delete set null,
  add column if not exists resolved_at timestamptz;

comment on column public.shipment_comments.is_action_item is 'true = this row is a task (requires an assignee, has a task_status), not a plain comment.';

alter table public.shipment_comments
add constraint shipment_comments_task_status_check check (
  is_action_item = false
  or task_status is not null
);

alter table public.shipment_comments
add constraint shipment_comments_task_assignee_check check (
  is_action_item = false
  or assignee_user_id is not null
  or assignee_account_id is not null
);

create index if not exists idx_shipment_comments_is_action_item on public.shipment_comments (is_action_item)
where
  is_action_item = true;

create index if not exists idx_shipment_comments_task_status on public.shipment_comments (task_status)
where
  is_action_item = true;

create index if not exists idx_shipment_comments_task_category_id on public.shipment_comments (task_category_id)
where
  task_category_id is not null;

-- ----------------------------------------------------------------------------
-- 2. UPDATE support (status changes) — the original migration granted only
--    SELECT/INSERT since editing wasn't yet needed. Tasks need to be
--    updatable by their assignee (status changes) or the account owner.
-- ----------------------------------------------------------------------------
grant
update on table public.shipment_comments to authenticated,
service_role;

create policy "shipment_comments_update" on public.shipment_comments
for update
  to authenticated using (
    created_by = (select auth.uid ())
    or public.is_account_owner (account_id)
    or (
      is_action_item = true
      and (
        assignee_user_id = (select auth.uid ())
        or (
          assignee_account_id is not null
          and public.has_role_on_account (assignee_account_id)
        )
      )
    )
  )
with
  check (
    created_by = (select auth.uid ())
    or public.is_account_owner (account_id)
    or (
      is_action_item = true
      and (
        assignee_user_id = (select auth.uid ())
        or (
          assignee_account_id is not null
          and public.has_role_on_account (assignee_account_id)
        )
      )
    )
  );

-- ----------------------------------------------------------------------------
-- 3. Broaden task_categories write access to shipment users.
--    task_categories is account_id-scoped only (no invoice-specific column),
--    but its insert/update policies were written for invoice permissions
--    only. Add can_manage_shipments(account_id) as an additional grant so a
--    shipment-side user (who may hold no invoices.* permission at all) can
--    create/manage categories too. SELECT already works for any account
--    member via has_role_on_account, so it's untouched.
-- ----------------------------------------------------------------------------
drop policy if exists "task_categories_insert" on public.task_categories;

create policy "task_categories_insert" on public.task_categories for insert to authenticated
with
  check (
    public.has_permission (
      auth.uid (),
      account_id,
      'invoices.process'::app_permissions
    )
    or public.has_permission (
      auth.uid (),
      account_id,
      'invoices.admin'::app_permissions
    )
    or public.can_manage_shipments (account_id)
    or public.is_account_owner (account_id)
  );

drop policy if exists "task_categories_update" on public.task_categories;

create policy "task_categories_update" on public.task_categories
for update
  to authenticated using (
    public.has_permission (
      auth.uid (),
      account_id,
      'invoices.admin'::app_permissions
    )
    or public.can_manage_shipments (account_id)
    or public.is_account_owner (account_id)
  );
