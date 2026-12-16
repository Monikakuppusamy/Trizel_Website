/*
 * Per-document LSP visibility for shipment documents.
 *
 * Adds shipment_documents.visible_to_lsp (default true). The shipper can hide a
 * document it uploaded from the linked LSP; documents uploaded by the LSP stay
 * visible to the shipper (owner sees everything).
 *
 * "Uploaded side" is derived from the existing shipment_documents.account_id
 * (the upload action stores the uploader's workspace account):
 *   - account_id == shipment owner            -> shipper-uploaded
 *   - account_id == relationship vendor acct   -> LSP-uploaded
 *
 * RLS: the cross-account SELECT policies (table + storage) are REPLACED with a
 * visibility-aware version. Permissive RLS policies OR together, so a hidden
 * doc must not be granted by ANY select policy:
 *   - the base policy (shipment_documents_select) only grants same-account, so
 *     it never exposes the owner's docs to the vendor;
 *   - the party policy below grants the owner everything and grants the vendor
 *     only rows where visible_to_lsp = true.
 *
 * Rollback: docs/migrations-rollback/20260623055641_shipment_document_lsp_visibility.down.sql
 */

-- 1. Visibility flag (existing rows default to visible -> no behavior change).
alter table public.shipment_documents
  add column if not exists visible_to_lsp boolean not null default true;

comment on column public.shipment_documents.visible_to_lsp is
  'When false, a shipper-uploaded document is hidden from the linked LSP. '
  'LSP-uploaded documents are always visible to the shipper (owner). Default true.';

-- 2. Side-scoped party predicates (split of is_shipment_party by side).
create or replace function public.is_shipment_document_owner_party(
  p_entity_type text,
  p_entity_id uuid
) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_owner uuid;
begin
  if p_entity_id is null then
    return false;
  end if;

  if p_entity_type = 'hbl' then
    select s.account_id into v_owner
      from public.shipments s where s.id = p_entity_id;
  elsif p_entity_type = 'container' then
    select s.account_id into v_owner
      from public.shipment_containers c
      join public.shipments s on s.id = c.shipment_id
      where c.id = p_entity_id;
  else
    return false;
  end if;

  if v_owner is null then
    return false;
  end if;

  return public.can_view_shipments(v_owner);
end;
$$;

create or replace function public.is_shipment_document_vendor_party(
  p_entity_type text,
  p_entity_id uuid
) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_rel uuid;
  v_vendor uuid;
begin
  if p_entity_id is null then
    return false;
  end if;

  if p_entity_type = 'hbl' then
    select s.vendor_relationship_id into v_rel
      from public.shipments s where s.id = p_entity_id;
  elsif p_entity_type = 'container' then
    select s.vendor_relationship_id into v_rel
      from public.shipment_containers c
      join public.shipments s on s.id = c.shipment_id
      where c.id = p_entity_id;
  else
    return false;
  end if;

  if v_rel is null then
    return false;
  end if;

  select vendor_account_id into v_vendor
    from public.vendor_relationships where id = v_rel;

  if v_vendor is null then
    return false;
  end if;

  return public.can_view_shipments(v_vendor);
end;
$$;

grant execute on function public.is_shipment_document_owner_party(text, uuid)
  to authenticated, service_role;
grant execute on function public.is_shipment_document_vendor_party(text, uuid)
  to authenticated, service_role;

-- 3. Replace the cross-account TABLE select policy with a visibility-aware one.
drop policy if exists "shipment_documents_select_party" on public.shipment_documents;
create policy "shipment_documents_select_party" on public.shipment_documents
  for select to authenticated using (
    deleted_at is null
    and (
      public.is_shipment_document_owner_party(entity_type::text, entity_id)
      or (
        public.is_shipment_document_vendor_party(entity_type::text, entity_id)
        and visible_to_lsp
      )
    )
  );

-- 4. Replace the cross-account STORAGE select (download) policy. Resolve the
--    document row by path so the same visibility rule applies to downloads.
drop policy if exists "shipment_documents_storage_select_party" on storage.objects;
create policy "shipment_documents_storage_select_party" on storage.objects
  for select to authenticated using (
    bucket_id = 'shipment-documents'
    and exists (
      select 1
      from public.shipment_documents d
      where d.file_path = name
        and d.deleted_at is null
        and (
          public.is_shipment_document_owner_party(d.entity_type::text, d.entity_id)
          or (
            public.is_shipment_document_vendor_party(d.entity_type::text, d.entity_id)
            and d.visible_to_lsp
          )
        )
    )
  );
