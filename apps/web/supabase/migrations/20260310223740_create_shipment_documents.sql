-- Migration: create_shipment_documents
-- Phase 14: Document Schema & Storage for R2 Document Management
-- Combines schemas 67, 68, 69

-- ========================================================
-- ENUM TYPES
-- ========================================================

create type public.shipment_document_type as enum (
  'bill_of_lading',
  'packing_list',
  'commercial_invoice',
  'arrival_notice',
  'delivery_order',
  'customs_entry',
  'certificate_of_origin',
  'dg_declaration',
  'insurance_certificate',
  'fumigation_certificate',
  'other'
);

create type public.document_entity_type as enum (
  'hbl',
  'container'
);

create type public.shipment_document_status as enum (
  'active',
  'superseded',
  'deleted'
);

-- ========================================================
-- TABLE
-- ========================================================

create table if not exists public.shipment_documents (
    id uuid default extensions.uuid_generate_v4() primary key,

    -- Tenant scoping
    account_id uuid references public.accounts(id) on delete cascade not null,

    -- Polymorphic entity link (HBL shipment or container)
    entity_id   uuid not null,
    entity_type public.document_entity_type not null,

    -- Document classification
    document_type      public.shipment_document_type not null,
    custom_type_label  varchar(100),

    -- Version control
    version_number  integer not null default 1,
    status          public.shipment_document_status not null default 'active',
    superseded_at   timestamptz,
    superseded_by_id uuid references public.shipment_documents(id),

    -- Storage metadata
    file_name  varchar(500) not null,
    file_path  text not null,
    file_size  bigint not null,
    mime_type  varchar(100) not null,

    -- Audit
    uploaded_by uuid references auth.users not null default auth.uid(),
    deleted_at  timestamptz,
    deleted_by  uuid references auth.users,

    created_at  timestamptz default current_timestamp not null,
    updated_at  timestamptz default current_timestamp not null,

    -- Constraints
    constraint chk_custom_type_label
        check (
            (document_type = 'other' and custom_type_label is not null) or
            (document_type != 'other' and custom_type_label is null)
        ),

    constraint chk_version_number
        check (version_number >= 1),

    constraint chk_superseded_at_consistency
        check (
            (status = 'superseded' and superseded_at is not null) or
            (status != 'superseded' and superseded_at is null)
        ),

    constraint chk_deleted_at_consistency
        check (
            (status = 'deleted' and deleted_at is not null) or
            (status != 'deleted' and deleted_at is null)
        )
);

comment on table public.shipment_documents is 'Stores file metadata for documents uploaded against HBL shipments or containers. Supports versioning with supersede-on-upload semantics.';

comment on column public.shipment_documents.entity_id is 'Polymorphic FK — references shipments.id (when entity_type=hbl) or shipment_containers.id (when entity_type=container).';
comment on column public.shipment_documents.entity_type is 'Discriminator for the polymorphic entity_id column.';
comment on column public.shipment_documents.custom_type_label is 'Free-text label required when document_type = ''other''. Must be NULL for all other document types.';
comment on column public.shipment_documents.version_number is 'Monotonically increasing version counter per entity+document_type combination. Starts at 1.';
comment on column public.shipment_documents.status is 'active = current version; superseded = replaced by a newer upload; deleted = soft-deleted by super admin.';
comment on column public.shipment_documents.superseded_at is 'Timestamp when this document was replaced by a newer version. Required when status = superseded.';
comment on column public.shipment_documents.superseded_by_id is 'Self-referential FK pointing to the document that replaced this one.';
comment on column public.shipment_documents.file_path is 'Full Supabase Storage path: {account_id}/{entity_type}/{entity_id}/{timestamp}_{original_filename}';
comment on column public.shipment_documents.deleted_at is 'Soft-delete timestamp. Only super admin can set this field. Required when status = deleted.';

-- ========================================================
-- INDEXES
-- ========================================================

create index if not exists idx_shipment_documents_account_id
    on public.shipment_documents(account_id);

create index if not exists idx_shipment_documents_entity
    on public.shipment_documents(entity_id, entity_type);

create index if not exists idx_shipment_documents_entity_type_status
    on public.shipment_documents(entity_id, entity_type, document_type, status);

create index if not exists idx_shipment_documents_status
    on public.shipment_documents(account_id, status)
    where status = 'active';

create unique index if not exists idx_shipment_documents_active_unique
    on public.shipment_documents(entity_id, entity_type, document_type)
    where status = 'active';

-- ========================================================
-- TRIGGERS
-- ========================================================

create or replace function public.update_shipment_document_timestamps()
    returns trigger as $$
    begin
        new.updated_at = current_timestamp;
        return new;
    end;
$$ language plpgsql;

create trigger shipment_documents_update_timestamps
    before update on public.shipment_documents
    for each row execute function public.update_shipment_document_timestamps();

-- ========================================================
-- RLS — ENABLE & GRANTS
-- ========================================================

alter table public.shipment_documents enable row level security;

revoke all on public.shipment_documents from authenticated, service_role;
grant select, insert, update, delete on table public.shipment_documents to authenticated, service_role;

-- ========================================================
-- RLS POLICIES
-- ========================================================

create policy "shipment_documents_select" on public.shipment_documents
  for select to authenticated using (
    (deleted_at is null and public.can_view_shipments(account_id))
    or public.is_super_admin()
  );

create policy "shipment_documents_insert" on public.shipment_documents
  for insert to authenticated with check (
    public.can_manage_shipments(account_id)
  );

create policy "shipment_documents_update" on public.shipment_documents
  for update to authenticated using (
    (deleted_at is null and public.can_manage_shipments(account_id))
    or public.is_super_admin()
  ) with check (
    public.can_manage_shipments(account_id)
    or public.is_super_admin()
  );

create policy "shipment_documents_delete" on public.shipment_documents
  for delete to authenticated using (
    public.is_super_admin()
  );

-- ========================================================
-- STORAGE BUCKET
-- ========================================================

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'shipment-documents',
  'shipment-documents',
  false,
  20971520,
  array['application/pdf', 'image/jpeg', 'image/png', 'image/tiff']
);

-- Function: extract account_id from storage path
create or replace function kit.get_storage_path_account_id(path text)
returns uuid
set search_path = '' as $$
begin
  return split_part(path, '/', 1)::uuid;
exception
  when invalid_text_representation then
    return null;
end;
$$ language plpgsql;

grant execute on function kit.get_storage_path_account_id(text)
  to authenticated, service_role;

-- ========================================================
-- STORAGE RLS POLICIES
-- ========================================================

create policy "shipment_documents_storage_select"
  on storage.objects for select using (
    bucket_id = 'shipment-documents'
    and public.can_view_shipments(kit.get_storage_path_account_id(name))
  );

create policy "shipment_documents_storage_insert"
  on storage.objects for insert with check (
    bucket_id = 'shipment-documents'
    and public.can_manage_shipments(kit.get_storage_path_account_id(name))
  );

create policy "shipment_documents_storage_update"
  on storage.objects for update using (
    bucket_id = 'shipment-documents'
    and public.can_manage_shipments(kit.get_storage_path_account_id(name))
  ) with check (
    bucket_id = 'shipment-documents'
    and public.can_manage_shipments(kit.get_storage_path_account_id(name))
  );

create policy "shipment_documents_storage_delete"
  on storage.objects for delete using (
    bucket_id = 'shipment-documents'
    and public.is_super_admin()
  );
