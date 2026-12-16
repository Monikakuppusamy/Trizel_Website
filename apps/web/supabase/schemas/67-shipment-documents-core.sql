/*
 * -------------------------------------------------------
 * Section: Shipment Documents Core Schema
 * Core table, enums, indexes, and triggers for the Document Management module
 * (Trizel v1.3 — R2 Document Management)
 * Integrates with Phase 14's shipment tracking architecture
 * -------------------------------------------------------
 */


-- ========================================================
-- ENUM TYPES
-- ========================================================

-- Document type classification (11 values covering standard freight documents)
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

-- Polymorphic entity type — document can belong to an HBL shipment or a specific container
create type public.document_entity_type as enum (
  'hbl',
  'container'
);

-- Document lifecycle status
create type public.shipment_document_status as enum (
  'active',
  'superseded',
  'deleted'
);


-- ========================================================
-- TABLE
-- ========================================================

-- Shipment Documents — stores metadata for uploaded freight documents
create table if not exists public.shipment_documents (
    id uuid default extensions.uuid_generate_v4() primary key,

    -- Tenant scoping
    account_id uuid references public.accounts(id) on delete cascade not null,

    -- Polymorphic entity link (HBL shipment or container)
    entity_id   uuid not null,
    entity_type public.document_entity_type not null,

    -- Document classification
    document_type      public.shipment_document_type not null,
    custom_type_label  varchar(100),   -- Only populated when document_type = 'other'

    -- Version control
    version_number  integer not null default 1,
    status          public.shipment_document_status not null default 'active',
    superseded_at   timestamptz,       -- Set when status changes to 'superseded'
    superseded_by_id uuid references public.shipment_documents(id),  -- Points to the replacing document

    -- Storage metadata
    file_name  varchar(500) not null,  -- Original filename as uploaded
    file_path  text not null,          -- Full storage path: {account_id}/{entity_type_path}/{entity_id}/{timestamp}_{filename}
    file_size  bigint not null,        -- File size in bytes
    mime_type  varchar(100) not null,

    -- Audit
    uploaded_by uuid references auth.users on delete set null default auth.uid(),
    deleted_at  timestamptz,           -- Soft delete; only super admin can set this
    deleted_by  uuid references auth.users on delete set null,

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

-- Account-level lookups
create index if not exists idx_shipment_documents_account_id
    on public.shipment_documents(account_id);

-- Entity lookups (list all documents for a shipment or container)
create index if not exists idx_shipment_documents_entity
    on public.shipment_documents(entity_id, entity_type);

-- Filtered lookups by document type and status
create index if not exists idx_shipment_documents_entity_type_status
    on public.shipment_documents(entity_id, entity_type, document_type, status);

-- Active document count per account (partial index for fast active-only queries)
create index if not exists idx_shipment_documents_status
    on public.shipment_documents(account_id, status)
    where status = 'active';

-- Partial unique index: enforce only one active document per entity + document_type
-- When a new version is uploaded the previous one must be superseded before inserting
create unique index if not exists idx_shipment_documents_active_unique
    on public.shipment_documents(entity_id, entity_type, document_type)
    where status = 'active';


-- ========================================================
-- TRIGGERS
-- ========================================================

-- Function to keep updated_at current on every row update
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
