/*
 * -------------------------------------------------------
 * Section: InAudit Core Schema - Enhanced with proper RLS
 * Fixed version with all necessary RLS policies and corrections
 * -------------------------------------------------------
 */

-- First, fix the existing transport_mode enum reference issue
-- Drop and recreate the transport_mode column in rate_cards with proper reference
alter table if exists public.rate_cards 
drop column if exists transport_mode_id;

-- Create transport_mode reference table
create table if not exists public.transport_modes (
    id uuid default extensions.uuid_generate_v4() primary key,
    transport_mode public.transport_mode not null unique,
    description text,
    last_modified timestamptz default current_timestamp not null
);

comment on table public.transport_modes is 'Transport modes lookup table';

-- Add transport_mode_id back to rate_cards with proper foreign key
alter table public.rate_cards 
add column if not exists transport_mode_id uuid references public.transport_modes(id);

-- Insert default transport modes
insert into public.transport_modes (transport_mode, description) values
    ('air', 'Air freight transportation'),
    ('sea', 'Sea freight transportation'),
    ('road', 'Road freight transportation'),
    ('rail', 'Rail freight transportation'),
    ('multimodal', 'Multiple modes of transportation')
on conflict (transport_mode) do nothing;

-- Create container_types reference table
create table if not exists public.container_types (
    id uuid default extensions.uuid_generate_v4() primary key,
    container_type public.container_type not null unique,
    description text,
    last_modified timestamptz default current_timestamp not null
);

comment on table public.container_types is 'Container types lookup table';

-- Insert default container types
insert into public.container_types (container_type, description) values
    ('fcl', 'Full Container Load'),
    ('lcl', 'Less than Container Load'),
    ('air_cargo', 'Air cargo shipment'),
    ('break_bulk', 'Break bulk cargo'),
    ('ro_ro', 'Roll-on/Roll-off')
on conflict (container_type) do nothing;

-- Add missing audit trail triggers
-- NOTE: DELETE operations are skipped here and logged via system_audit_log instead
-- to avoid FK violations when the invoice row is being removed
create or replace function public.audit_invoice_changes()
returns trigger as $$
begin
    -- Skip audit trail if called by service_role (auth.uid() is null)
    -- This prevents issues when Edge Functions update invoices
    if auth.uid() is null then
        return coalesce(new, old);
    end if;

    -- Skip DELETE operations - these are tracked in system_audit_log instead
    -- This prevents FK violations when trying to insert audit records for deleted invoices
    if tg_op = 'DELETE' then
        return old;
    end if;

    -- Only audit INSERT and UPDATE operations
    insert into public.invoice_audit_trail (
        invoice_id,
        table_name,
        record_id,
        action,
        changed_data,
        user_id
    ) values (
        new.id,
        tg_table_name,
        new.id::text,
        tg_op,
        case
            when tg_op = 'UPDATE' then jsonb_build_object('old', to_jsonb(old), 'new', to_jsonb(new))
            else to_jsonb(new)
        end,
        coalesce(auth.uid(), '00000000-0000-0000-0000-000000000000'::uuid)
    );

    return new;
end;
$$ language plpgsql security definer
set search_path = '';

-- Create audit triggers for key tables (INSERT and UPDATE only, not DELETE)
drop trigger if exists audit_invoices_trigger on public.invoices;
create trigger audit_invoices_trigger
    after insert or update on public.invoices
    for each row execute function public.audit_invoice_changes();

drop trigger if exists audit_invoice_validations_trigger on public.invoice_validations;
create trigger audit_invoice_validations_trigger
    after insert or update on public.invoice_validations
    for each row execute function public.audit_invoice_changes();

-- Enable RLS on missing tables
alter table public.transport_modes enable row level security;
alter table public.container_types enable row level security;

-- Grant permissions on new tables
grant select, insert, update, delete on table public.transport_modes to authenticated, service_role;
grant select, insert, update, delete on table public.container_types to authenticated, service_role;

-- =====================================================
-- RLS POLICIES - CRITICAL FOR MULTI-TENANT SECURITY
-- =====================================================

-- Global/Reference tables (accessible to all authenticated users)
create policy "transport_modes_read" on public.transport_modes for select to authenticated using (true);
create policy "container_types_read" on public.container_types for select to authenticated using (true);
create policy "countries_read" on public.countries for select to authenticated using (true);
create policy "locations_read" on public.locations for select to authenticated using (true);
create policy "container_sizes_read" on public.container_sizes for select to authenticated using (true);
create policy "units_of_measurement_read" on public.units_of_measurement for select to authenticated using (true);
create policy "currencies_read" on public.currencies for select to authenticated using (true);
create policy "inco_terms_read" on public.inco_terms for select to authenticated using (true);

-- Account-specific tables (team/organization data)
-- Carriers - now global
create policy "carriers_select" on public.carriers 
for select to authenticated using (true);

create policy "carriers_insert" on public.carriers 
for insert to authenticated with check (
    public.is_super_admin()
);

create policy "carriers_update" on public.carriers 
for update to authenticated using (
    public.is_super_admin()
) with check (
    public.is_super_admin()
);

create policy "carriers_delete" on public.carriers 
for delete to authenticated using (
    public.is_super_admin()
);

-- Service Types - similar pattern
create policy "service_types_select" on public.service_types 
for select to authenticated using (public.has_role_on_account(account_id));

create policy "service_types_insert" on public.service_types 
for insert to authenticated with check (
    public.has_permission(auth.uid(), account_id, 'carriers.manage'::app_permissions) or
    public.is_account_owner(account_id)
);

create policy "service_types_update" on public.service_types 
for update to authenticated using (
    public.has_permission(auth.uid(), account_id, 'carriers.manage'::app_permissions) or
    public.is_account_owner(account_id)
);

create policy "service_types_delete" on public.service_types 
for delete to authenticated using (
    public.has_permission(auth.uid(), account_id, 'carriers.manage'::app_permissions) or
    public.is_account_owner(account_id)
);

-- Organizations - client organizations
create policy "organizations_select" on public.organizations 
for select to authenticated using (
    public.has_permission(auth.uid(), account_id, 'organizations.view'::app_permissions) or
    public.has_role_on_account(account_id)
);

create policy "organizations_insert" on public.organizations 
for insert to authenticated with check (
    public.has_permission(auth.uid(), account_id, 'organizations.manage'::app_permissions) or
    public.is_account_owner(account_id)
);

create policy "organizations_update" on public.organizations 
for update to authenticated using (
    public.has_permission(auth.uid(), account_id, 'organizations.manage'::app_permissions) or
    public.is_account_owner(account_id)
);

create policy "organizations_delete" on public.organizations 
for delete to authenticated using (
    public.has_permission(auth.uid(), account_id, 'organizations.manage'::app_permissions) or
    public.is_account_owner(account_id)
);

-- Activities - charge types
create policy "activities_select" on public.activities 
for select to authenticated using (public.has_role_on_account(account_id));

create policy "activities_insert" on public.activities 
for insert to authenticated with check (
    public.has_permission(auth.uid(), account_id, 'rate_cards.manage'::app_permissions) or
    public.is_account_owner(account_id)
);

create policy "activities_update" on public.activities 
for update to authenticated using (
    public.has_permission(auth.uid(), account_id, 'rate_cards.manage'::app_permissions) or
    public.is_account_owner(account_id)
);

create policy "activities_delete" on public.activities 
for delete to authenticated using (
    public.has_permission(auth.uid(), account_id, 'rate_cards.manage'::app_permissions) or
    public.is_account_owner(account_id)
);

-- Agreement Types
create policy "agreement_types_select" on public.agreement_types 
for select to authenticated using (public.has_role_on_account(account_id));

create policy "agreement_types_insert" on public.agreement_types 
for insert to authenticated with check (
    public.has_permission(auth.uid(), account_id, 'rate_cards.manage'::app_permissions) or
    public.is_account_owner(account_id)
);

create policy "agreement_types_update" on public.agreement_types 
for update to authenticated using (
    public.has_permission(auth.uid(), account_id, 'rate_cards.manage'::app_permissions) or
    public.is_account_owner(account_id)
);

create policy "agreement_types_delete" on public.agreement_types 
for delete to authenticated using (
    public.has_permission(auth.uid(), account_id, 'rate_cards.manage'::app_permissions) or
    public.is_account_owner(account_id)
);

-- Lane Pairs
create policy "lane_pairs_select" on public.lane_pairs 
for select to authenticated using (public.has_role_on_account(account_id));

create policy "lane_pairs_insert" on public.lane_pairs 
for insert to authenticated with check (
    public.has_permission(auth.uid(), account_id, 'rate_cards.manage'::app_permissions) or
    public.is_account_owner(account_id)
);

create policy "lane_pairs_update" on public.lane_pairs 
for update to authenticated using (
    public.has_permission(auth.uid(), account_id, 'rate_cards.manage'::app_permissions) or
    public.is_account_owner(account_id)
);

create policy "lane_pairs_delete" on public.lane_pairs 
for delete to authenticated using (
    public.has_permission(auth.uid(), account_id, 'rate_cards.manage'::app_permissions) or
    public.is_account_owner(account_id)
);

-- Rate Cards - most sensitive data
create policy "rate_cards_select" on public.rate_cards 
for select to authenticated using (
    public.has_permission(auth.uid(), account_id, 'rate_cards.view'::app_permissions) or
    public.has_role_on_account(account_id)
);

create policy "rate_cards_insert" on public.rate_cards 
for insert to authenticated with check (
    public.has_permission(auth.uid(), account_id, 'rate_cards.manage'::app_permissions) or
    public.is_account_owner(account_id)
);

create policy "rate_cards_update" on public.rate_cards 
for update to authenticated using (
    public.has_permission(auth.uid(), account_id, 'rate_cards.manage'::app_permissions) or
    public.is_account_owner(account_id)
);

create policy "rate_cards_delete" on public.rate_cards 
for delete to authenticated using (
    public.has_permission(auth.uid(), account_id, 'rate_cards.manage'::app_permissions) or
    public.is_account_owner(account_id)
);

-- Invoices - core functionality
create policy "invoices_select" on public.invoices 
for select to authenticated using (
    public.has_permission(auth.uid(), account_id, 'invoices.view'::app_permissions) or
    public.has_role_on_account(account_id)
);

create policy "invoices_insert" on public.invoices 
for insert to authenticated with check (
    public.has_permission(auth.uid(), account_id, 'invoices.process'::app_permissions) or
    public.is_account_owner(account_id)
);

create policy "invoices_update" on public.invoices 
for update to authenticated using (
    public.can_manage_invoices(account_id)
) with check (
    public.can_manage_invoices(account_id)
);

create policy "invoices_delete" on public.invoices 
for delete to authenticated using (
    public.has_permission(auth.uid(), account_id, 'invoices.admin'::app_permissions) or
    public.is_account_owner(account_id)
);

-- Invoice Line Items
create policy "invoice_line_items_select" on public.invoice_line_items 
for select to authenticated using (
    exists (
        select 1 from public.invoices i 
        where i.id = invoice_line_items.invoice_id 
        and (
            public.has_permission(auth.uid(), i.account_id, 'invoices.view'::app_permissions) or
            public.has_role_on_account(i.account_id)
        )
    )
);

create policy "invoice_line_items_insert" on public.invoice_line_items 
for insert to authenticated with check (
    exists (
        select 1 from public.invoices i 
        where i.id = invoice_line_items.invoice_id 
        and public.can_manage_invoices(i.account_id)
    )
);

create policy "invoice_line_items_update" on public.invoice_line_items 
for update to authenticated using (
    exists (
        select 1 from public.invoices i 
        where i.id = invoice_line_items.invoice_id 
        and public.can_manage_invoices(i.account_id)
    )
);

create policy "invoice_line_items_delete" on public.invoice_line_items 
for delete to authenticated using (
    exists (
        select 1 from public.invoices i 
        where i.id = invoice_line_items.invoice_id 
        and public.can_manage_invoices(i.account_id)
    )
);

-- Invoice Validations
create policy "invoice_validations_select" on public.invoice_validations 
for select to authenticated using (
    exists (
        select 1 from public.invoices i 
        where i.id = invoice_validations.invoice_id 
        and (
            public.has_permission(auth.uid(), i.account_id, 'invoices.view'::app_permissions) or
            public.has_role_on_account(i.account_id)
        )
    )
);

create policy "invoice_validations_insert" on public.invoice_validations 
for insert to authenticated with check (
    exists (
        select 1 from public.invoices i 
        where i.id = invoice_validations.invoice_id 
        and public.can_manage_invoices(i.account_id)
    )
);

create policy "invoice_validations_update" on public.invoice_validations 
for update to authenticated using (
    exists (
        select 1 from public.invoices i 
        where i.id = invoice_validations.invoice_id 
        and public.can_manage_invoices(i.account_id)
    )
);

create policy "invoice_validations_delete" on public.invoice_validations 
for delete to authenticated using (
    exists (
        select 1 from public.invoices i 
        where i.id = invoice_validations.invoice_id 
        and public.can_manage_invoices(i.account_id)
    )
);

-- Invoice Audit Trail - read-only for most users
create policy "invoice_audit_trail_select" on public.invoice_audit_trail 
for select to authenticated using (
    exists (
        select 1 from public.invoices i 
        where i.id = invoice_audit_trail.invoice_id 
        and (
            public.has_permission(auth.uid(), i.account_id, 'invoices.view'::app_permissions) or
            public.has_role_on_account(i.account_id)
        )
    )
);

create policy "invoice_audit_trail_insert" on public.invoice_audit_trail 
for insert to authenticated with check (true); -- Audit trail insertions are handled by triggers

-- Email Settings
create policy "email_settings_select" on public.email_settings 
for select to authenticated using (
    public.has_permission(auth.uid(), account_id, 'email_settings.view'::app_permissions) or
    public.has_role_on_account(account_id)
);

create policy "email_settings_insert" on public.email_settings 
for insert to authenticated with check (
    public.has_permission(auth.uid(), account_id, 'email_settings.manage'::app_permissions) or
    public.is_account_owner(account_id)
);

create policy "email_settings_update" on public.email_settings 
for update to authenticated using (
    public.has_permission(auth.uid(), account_id, 'email_settings.manage'::app_permissions) or
    public.is_account_owner(account_id)
);

create policy "email_settings_delete" on public.email_settings 
for delete to authenticated using (
    public.has_permission(auth.uid(), account_id, 'email_settings.manage'::app_permissions) or
    public.is_account_owner(account_id)
);

-- Add helpful indexes for performance
create index if not exists idx_transport_modes_transport_mode on public.transport_modes(transport_mode);
create index if not exists idx_container_types_container_type on public.container_types(container_type);
create index if not exists idx_rate_cards_dates on public.rate_cards(created_at);
create index if not exists idx_invoices_dates on public.invoices(invoice_date, bol_date, booking_date);
create index if not exists idx_invoice_validations_discrepancy on public.invoice_validations(is_discrepancy, invoice_id);
