-- --------------------------------------------------------
-- Migration: create_po_audit_log
-- Creates the po_change_source enum and po_audit_log table
-- with RLS policies and indexes.
-- --------------------------------------------------------

-- 1. Enum: change source (simpler than shipment's 3-value enum)
do $$ begin
  create type public.po_change_source as enum ('user', 'system');
exception when duplicate_object then null;
end $$;

-- 2. Table: po_audit_log — append-only audit trail for PO field changes
create table if not exists public.po_audit_log (
    id uuid default extensions.uuid_generate_v4() primary key,
    account_id uuid references public.accounts(id) on delete cascade not null,
    purchase_order_id uuid references public.purchase_orders(id) on delete cascade not null,
    field_name varchar(50) not null,
    old_value text,
    new_value text,
    changed_by uuid references auth.users,
    change_source public.po_change_source default 'user' not null,
    created_at timestamptz default current_timestamp not null
);

comment on table public.po_audit_log is 'Append-only audit trail for all PO field changes including status transitions.';

-- 3. Enable RLS
alter table public.po_audit_log enable row level security;

-- 4. Grant permissions (append-only — no update or delete)
revoke all on public.po_audit_log from authenticated, service_role;
grant select, insert on table public.po_audit_log to authenticated, service_role;

-- 5. RLS policies (following shipment_audit_log pattern)
-- Drop existing policies if they exist (idempotent)
drop policy if exists "po_audit_log_select" on public.po_audit_log;
drop policy if exists "po_audit_log_insert" on public.po_audit_log;

create policy "po_audit_log_select" on public.po_audit_log
  for select to authenticated using (
    public.can_view_purchase_orders(account_id)
  );

create policy "po_audit_log_insert" on public.po_audit_log
  for insert to authenticated with check (
    public.can_manage_purchase_orders(account_id)
  );

-- 6. Indexes
create index if not exists ix_po_audit_log_purchase_order_id on public.po_audit_log(purchase_order_id);
create index if not exists ix_po_audit_log_account_id on public.po_audit_log(account_id);
