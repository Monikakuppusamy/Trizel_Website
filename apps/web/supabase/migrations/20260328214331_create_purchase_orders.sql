/*
 * -------------------------------------------------------
 * Section: Purchase Orders Permissions (71)
 * -------------------------------------------------------
 */

-- Add PO permissions to the app_permissions enum
alter type public.app_permissions add value if not exists 'purchase_orders.view';
alter type public.app_permissions add value if not exists 'purchase_orders.manage';

-- Function to check if user can view purchase orders
create or replace function public.can_view_purchase_orders(target_account_id uuid)
  returns boolean
  set search_path = '' as $$
  begin
    return (
      public.has_permission(auth.uid(), target_account_id, 'purchase_orders.view'::app_permissions) or
      public.has_permission(auth.uid(), target_account_id, 'purchase_orders.manage'::app_permissions) or
      public.is_account_owner(target_account_id)
    );
  end;
$$ language plpgsql security definer;

grant execute on function public.can_view_purchase_orders(uuid)
  to authenticated, service_role;

-- Function to check if user can manage purchase orders (upload, edit)
create or replace function public.can_manage_purchase_orders(target_account_id uuid)
  returns boolean
  set search_path = '' as $$
  begin
    return (
      public.has_permission(auth.uid(), target_account_id, 'purchase_orders.manage'::app_permissions) or
      public.is_account_owner(target_account_id)
    );
  end;
$$ language plpgsql security definer;

grant execute on function public.can_manage_purchase_orders(uuid)
  to authenticated, service_role;


/*
 * -------------------------------------------------------
 * Section: Purchase Orders Core Schema (70)
 * -------------------------------------------------------
 */

-- ENUM TYPES
create type public.po_status as enum ('draft', 'active', 'shipped', 'closed');
create type public.po_type as enum ('ex_china', 'local_pick');

-- 1. Purchase Orders — Primary entity
create table if not exists public.purchase_orders (
    id uuid unique not null default extensions.uuid_generate_v4(),
    account_id uuid references public.accounts(id) on delete cascade not null,

    -- Identifiers
    po_number varchar(50) not null,
    revision varchar(20),
    store_name varchar(255),
    store_number varchar(50),
    country varchar(100),

    -- Classification
    po_type public.po_type not null default 'ex_china',
    status public.po_status not null default 'draft',

    -- File reference (raw Excel retained per DATA-03)
    raw_file_url text,
    raw_file_name varchar(500),

    -- Audit
    created_by uuid references auth.users,
    updated_by uuid references auth.users,
    created_at timestamptz default current_timestamp not null,
    last_modified timestamptz default current_timestamp not null,

    primary key (id),

    -- D-18: same PO number with different revisions are separate records
    unique(account_id, po_number, revision)
);

comment on table public.purchase_orders is 'Purchase orders scoped to an account. One PO per store fitout.';
comment on column public.purchase_orders.po_number is 'PO number e.g. LOV32306';
comment on column public.purchase_orders.revision is 'Revision identifier; NULL for the original, alphanumeric for revisions';
comment on column public.purchase_orders.store_name is 'Target store name for this fitout';
comment on column public.purchase_orders.store_number is 'Store number identifier';
comment on column public.purchase_orders.country is 'Country where store is located';
comment on column public.purchase_orders.po_type is 'ex_china = factory order; local_pick = local warehouse pick-up';
comment on column public.purchase_orders.status is 'Lifecycle status: draft → active → shipped → closed';
comment on column public.purchase_orders.raw_file_url is 'Supabase Storage URL for the original uploaded Excel file';
comment on column public.purchase_orders.raw_file_name is 'Original filename of the uploaded Excel file';


-- 2. Purchase Order Line Items — Detail rows within a PO
create table if not exists public.purchase_order_line_items (
    id uuid unique not null default extensions.uuid_generate_v4(),
    purchase_order_id uuid references public.purchase_orders(id) on delete cascade not null,
    account_id uuid references public.accounts(id) on delete cascade not null,

    -- Item identifiers
    lovisa_item_no varchar(100),
    supplier_item_no varchar(100),
    description text,

    -- Quantities and pricing
    qty integer default 0,
    pick_warehouse varchar(255),
    supplier varchar(255),
    price_per_unit numeric(12,2),
    total_price numeric(12,2),

    -- Classification
    section varchar(100),

    -- Sort order (preserve Excel row order)
    sort_order integer default 0,

    -- Audit
    created_by uuid references auth.users,
    updated_by uuid references auth.users,
    created_at timestamptz default current_timestamp not null,
    last_modified timestamptz default current_timestamp not null,

    primary key (id)
);

comment on table public.purchase_order_line_items is 'Line items within a purchase order. 50-150+ items per PO.';
comment on column public.purchase_order_line_items.lovisa_item_no is 'Lovisa internal item number';
comment on column public.purchase_order_line_items.supplier_item_no is 'Supplier''s own item/SKU reference';
comment on column public.purchase_order_line_items.qty is 'Quantity ordered';
comment on column public.purchase_order_line_items.pick_warehouse is 'Warehouse location for local picks';
comment on column public.purchase_order_line_items.supplier is 'Supplier name e.g. Chan Iang, Wuxi Longma';
comment on column public.purchase_order_line_items.section is 'Section free text e.g. Joinery, Logo/Signage, Tiling';
comment on column public.purchase_order_line_items.sort_order is 'Row order from original Excel file';


-- INDEXES
create index if not exists ix_purchase_orders_account_id on public.purchase_orders(account_id);
create index if not exists ix_purchase_orders_status on public.purchase_orders(status);
create index if not exists ix_purchase_orders_po_type on public.purchase_orders(po_type);
create index if not exists ix_purchase_order_line_items_purchase_order_id on public.purchase_order_line_items(purchase_order_id);
create index if not exists ix_purchase_order_line_items_account_id on public.purchase_order_line_items(account_id);


-- TRIGGERS
create or replace function public.update_purchase_order_last_modified()
returns trigger as $$
begin
    new.last_modified = current_timestamp;
    return new;
end;
$$ language plpgsql;

create trigger purchase_orders_update_last_modified
  before update on public.purchase_orders
  for each row execute function public.update_purchase_order_last_modified();

create trigger purchase_orders_set_user_tracking
  before insert or update on public.purchase_orders
  for each row execute function public.trigger_set_user_tracking();

create trigger purchase_order_line_items_update_last_modified
  before update on public.purchase_order_line_items
  for each row execute function public.update_purchase_order_last_modified();

create trigger purchase_order_line_items_set_user_tracking
  before insert or update on public.purchase_order_line_items
  for each row execute function public.trigger_set_user_tracking();


/*
 * -------------------------------------------------------
 * Section: Purchase Orders RLS Policies (72)
 * -------------------------------------------------------
 */

-- Enable RLS
alter table public.purchase_orders enable row level security;
alter table public.purchase_order_line_items enable row level security;

-- Grant permissions
revoke all on public.purchase_orders from authenticated, service_role;
revoke all on public.purchase_order_line_items from authenticated, service_role;

grant select, insert, update, delete on table public.purchase_orders to authenticated, service_role;
grant select, insert, update, delete on table public.purchase_order_line_items to authenticated, service_role;


-- purchase_orders policies
create policy "purchase_orders_select" on public.purchase_orders
  for select to authenticated using (
    public.can_view_purchase_orders(account_id)
  );

create policy "purchase_orders_insert" on public.purchase_orders
  for insert to authenticated with check (
    public.can_manage_purchase_orders(account_id)
  );

create policy "purchase_orders_update" on public.purchase_orders
  for update to authenticated using (
    public.can_manage_purchase_orders(account_id)
  ) with check (
    public.can_manage_purchase_orders(account_id)
  );

create policy "purchase_orders_delete" on public.purchase_orders
  for delete to authenticated using (
    public.is_account_owner(account_id)
  );


-- purchase_order_line_items policies
create policy "po_line_items_select" on public.purchase_order_line_items
  for select to authenticated using (
    public.can_view_purchase_orders(account_id)
  );

create policy "po_line_items_insert" on public.purchase_order_line_items
  for insert to authenticated with check (
    public.can_manage_purchase_orders(account_id)
  );

create policy "po_line_items_update" on public.purchase_order_line_items
  for update to authenticated using (
    public.can_manage_purchase_orders(account_id)
  ) with check (
    public.can_manage_purchase_orders(account_id)
  );

create policy "po_line_items_delete" on public.purchase_order_line_items
  for delete to authenticated using (
    public.is_account_owner(account_id)
  );


/*
 * -------------------------------------------------------
 * Section: PO Documents Storage (73)
 * -------------------------------------------------------
 */

-- Bucket creation: private, 10MB limit, Excel only
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'po-documents',
  'po-documents',
  false,
  10485760,
  array[
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.ms-excel'
  ]
);

-- SELECT policy: users with purchase_orders.view can download
create policy "po_documents_storage_select"
  on storage.objects for select using (
    bucket_id = 'po-documents'
    and public.can_view_purchase_orders(kit.get_storage_path_account_id(name))
  );

-- INSERT policy: users with purchase_orders.manage can upload
create policy "po_documents_storage_insert"
  on storage.objects for insert with check (
    bucket_id = 'po-documents'
    and public.can_manage_purchase_orders(kit.get_storage_path_account_id(name))
  );

-- UPDATE policy: users with purchase_orders.manage can update metadata
create policy "po_documents_storage_update"
  on storage.objects for update using (
    bucket_id = 'po-documents'
    and public.can_manage_purchase_orders(kit.get_storage_path_account_id(name))
  ) with check (
    bucket_id = 'po-documents'
    and public.can_manage_purchase_orders(kit.get_storage_path_account_id(name))
  );

-- DELETE policy: account owner only
create policy "po_documents_storage_delete"
  on storage.objects for delete using (
    bucket_id = 'po-documents'
    and public.is_account_owner(kit.get_storage_path_account_id(name))
  );
