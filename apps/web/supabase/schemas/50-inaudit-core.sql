/*
 * -------------------------------------------------------
 * Section: InAudit Core Schema
 * Core tables for the InAudit freight invoice management system
 * Integrates with Makerkit's team account architecture
 * -------------------------------------------------------
 */

-- Create ENUM types for InAudit
create type public.transport_mode as enum ('air', 'sea', 'road', 'rail', 'multimodal');
create type public.container_type as enum ('fcl', 'lcl', 'air_cargo', 'break_bulk', 'ro_ro');
create type public.invoice_status as enum ('received', 'processing', 'validated', 'discrepancy_found', 'approved', 'disputed', 'paid', 'extracted');
create type public.discrepancy_type as enum ('rate_mismatch', 'quantity_mismatch', 'service_mismatch', 'surcharge_mismatch', 'currency_mismatch');
create type public.agreement_type as enum ('contract', 'spot_rate', 'tender', 'master_agreement');

-- Countries reference table
create table if not exists public.countries (
    id uuid default extensions.uuid_generate_v4() primary key,
    country_code varchar(3) unique not null, -- ISO 3166-1 alpha-3
    country_name varchar(100) not null,
    last_modified timestamptz default current_timestamp not null
);

comment on table public.countries is 'ISO country codes and names for freight origin/destination';

-- Locations (ports, airports, cities)
create table if not exists public.locations (
    id uuid default extensions.uuid_generate_v4() primary key,
    location_code varchar(10) unique not null, -- IATA/ICAO/UN-LOCODE
    description text not null,
    country_id uuid references public.countries(id) not null,
    last_modified timestamptz default current_timestamp not null
);

comment on table public.locations is 'Ports, airports and cities for freight shipments';

-- Carriers (shipping lines, airlines, trucking companies) - now global
create table if not exists public.carriers (
    id uuid default extensions.uuid_generate_v4() primary key,
    carrier_code varchar(50) unique not null,
    carrier_name varchar(100) not null,
    description text,
    last_modified timestamptz default current_timestamp not null,
    created_at timestamptz default current_timestamp not null,
    created_by uuid references auth.users on delete set null,
    updated_by uuid references auth.users on delete set null
);

comment on table public.carriers is 'Freight carriers (shipping lines, airlines, trucking companies) - global list';

-- Service types (FCL, LCL, Air Freight, etc.)
create table if not exists public.service_types (
    id uuid default extensions.uuid_generate_v4() primary key,
    account_id uuid references public.accounts(id) on delete cascade not null,
    service_type varchar(50) not null,
    description text,
    last_modified timestamptz default current_timestamp not null,
    created_at timestamptz default current_timestamp not null,
    created_by uuid references auth.users on delete set null,
    updated_by uuid references auth.users on delete set null
);

comment on table public.service_types is 'Service types (FCL, LCL, Air Freight, etc.) per organization';

-- Organizations (customers/clients for whom invoices are processed)
create table if not exists public.organizations (
    id uuid default extensions.uuid_generate_v4() primary key,
    account_id uuid references public.accounts(id) on delete cascade not null,
    org_name varchar(100) not null,
    org_street_address_1 varchar(255),
    org_street_address_2 varchar(255),
    city varchar(50),
    state varchar(50),
    country varchar(50),
    contact_first_name varchar(255),
    contact_last_name varchar(255),
    email_address varchar(100),
    phone_number varchar(25),
    last_modified timestamptz default current_timestamp not null,
    created_at timestamptz default current_timestamp not null,
    created_by uuid references auth.users on delete set null,
    updated_by uuid references auth.users on delete set null
);

comment on table public.organizations is 'Client organizations whose freight invoices are being audited';

-- Container/Equipment sizes
create table if not exists public.container_sizes (
    id uuid default extensions.uuid_generate_v4() primary key,
    container_size varchar(20) unique not null, -- 20GP, 40GP, 40HC, etc.
    description text,
    last_modified timestamptz default current_timestamp not null
);

comment on table public.container_sizes is 'Standard container and equipment sizes';

-- Units of measurement  
create table if not exists public.units_of_measurement (
    id uuid default extensions.uuid_generate_v4() primary key,
    unit_of_measurement varchar(20) unique not null, -- TEU, CBM, KG, LB, etc.
    description text,
    last_modified timestamptz default current_timestamp not null
);

comment on table public.units_of_measurement is 'Units of measurement for freight charges';

-- Activities (charge types like Ocean Freight, Documentation, etc.)
create table if not exists public.activities (
    id uuid default extensions.uuid_generate_v4() primary key,
    account_id uuid references public.accounts(id) on delete cascade not null,
    activity_name varchar(50) not null,
    description text,
    category varchar(100),
    sub_category varchar(100),
    rate decimal(10,2),
    last_modified timestamptz default current_timestamp not null,
    created_at timestamptz default current_timestamp not null,
    created_by uuid references auth.users on delete set null,
    updated_by uuid references auth.users on delete set null
);

comment on table public.activities is 'Freight activities and charge types per organization';

-- Agreement types (contracts, spot rates, etc.)
create table if not exists public.agreement_types (
    id uuid default extensions.uuid_generate_v4() primary key,
    account_id uuid references public.accounts(id) on delete cascade not null,
    agreement_type public.agreement_type not null,
    description text,
    last_modified timestamptz default current_timestamp not null,
    created_at timestamptz default current_timestamp not null,
    created_by uuid references auth.users on delete set null,
    updated_by uuid references auth.users on delete set null
);

comment on table public.agreement_types is 'Types of freight agreements per organization';

-- Currencies
create table if not exists public.currencies (
    id uuid default extensions.uuid_generate_v4() primary key,
    currency_code varchar(3) unique not null, -- USD, EUR, etc.
    description text,
    last_modified timestamptz default current_timestamp not null
);

comment on table public.currencies is 'Currency codes for freight charges';

-- Lane pairs (origin-destination combinations)
create table if not exists public.lane_pairs (
    id uuid default extensions.uuid_generate_v4() primary key,
    account_id uuid references public.accounts(id) on delete cascade not null,
    origin_country_id uuid references public.countries(id),
    origin_city_id uuid references public.locations(id),
    origin_port_id uuid references public.locations(id),
    delivery_country_id uuid references public.countries(id),
    delivery_city_id uuid references public.locations(id),
    delivery_port_id uuid references public.locations(id),
    last_modified timestamptz default current_timestamp not null,
    created_at timestamptz default current_timestamp not null,
    created_by uuid references auth.users on delete set null,
    updated_by uuid references auth.users on delete set null
);

comment on table public.lane_pairs is 'Origin-destination lane combinations per organization';

-- Rate cards (master pricing) - account-specific except for carrier_id (now global)
create table if not exists public.rate_cards (
    id uuid default extensions.uuid_generate_v4() primary key,
    account_id uuid references public.accounts(id) on delete cascade not null,
    rate_card_id varchar(50) not null,
    transit_time_days int4,
    demurrage_origin_days int4,
    detention_origin_days int4,
    demurrage_destination_days int4,
    detention_destination_days int4,
    last_modified timestamptz default current_timestamp not null,
    comments text,
    charge decimal(10,2),
    currency_id uuid references public.currencies(id),
    lane_pair_id uuid references public.lane_pairs(id),
    carrier_id uuid references public.carriers(id), -- now references global carriers
    transport_mode_id uuid references public.transport_mode,
    activity_id uuid references public.activities(id),
    service_type_id uuid references public.service_types(id),
    inco_terms_id uuid references public.inco_terms(id),
    agreement_type_id uuid references public.agreement_types(id),
    unit_of_measurement_id uuid references public.units_of_measurement(id),
    created_at timestamptz default current_timestamp not null,
    created_by uuid references auth.users on delete set null,
    updated_by uuid references auth.users on delete set null,
    unique(account_id, rate_card_id)
);

comment on table public.rate_cards is 'Master rate cards for freight pricing per organization, now referencing global carriers';

-- Incoterms
create table if not exists public.inco_terms (
    id uuid default extensions.uuid_generate_v4() primary key,
    incoterm_code varchar(10) unique not null, -- FOB, CIF, EXW, etc.
    description text,
    last_modified timestamptz default current_timestamp not null
);

comment on table public.inco_terms is 'International commercial terms (Incoterms)';

-- Invoice documents (main invoice table)
create table if not exists public.invoices (
    id uuid default extensions.uuid_generate_v4() primary key,
    account_id uuid references public.accounts(id) on delete cascade not null,
    invoice_number varchar(100) not null,
    bol_number varchar(100),
    awb_number varchar(100),
    booking_date date,
    bol_date date,
    invoice_date date,
    carrier_id uuid references public.carriers(id),
    organization_id uuid references public.organizations(id),
    currency_id uuid references public.currencies(id),
    total_amount decimal(15,2),
    status public.invoice_status default 'received' not null,
    email_subject text,
    email_sender varchar(320),
    email_received_at timestamptz,
    file_name varchar(500),
    file_path text,
    file_size bigint,
    file_type varchar(50),
    extracted_data jsonb default '{}'::jsonb,
    processing_notes text,
    last_modified timestamptz default current_timestamp not null,
    created_at timestamptz default current_timestamp not null,
    created_by uuid references auth.users on delete set null,
    updated_by uuid references auth.users on delete set null,
    unique(account_id, invoice_number)
);

comment on table public.invoices is 'Freight invoices received for auditing per organization';

-- Invoice line items (detailed charges)
create table if not exists public.invoice_line_items (
    id uuid default extensions.uuid_generate_v4() primary key,
    invoice_id uuid references public.invoices(id) on delete cascade not null,
    line_number int not null,
    activity_id uuid references public.activities(id),
    description text,
    quantity decimal(10,2),
    unit_rate decimal(10,2),
    total_amount decimal(15,2),
    currency_id uuid references public.currencies(id),
    unit_of_measurement_id uuid references public.units_of_measurement(id),
    container_size_id uuid references public.container_sizes(id),
    service_type_id uuid references public.service_types(id),
    last_modified timestamptz default current_timestamp not null,
    created_at timestamptz default current_timestamp not null,
    unique(invoice_id, line_number)
);

comment on table public.invoice_line_items is 'Individual line items from freight invoices';

-- Invoice validation results (comparison against rate cards)
create table if not exists public.invoice_validations (
    id uuid default extensions.uuid_generate_v4() primary key,
    invoice_id uuid references public.invoices(id) on delete cascade not null,
    line_item_id uuid references public.invoice_line_items(id) on delete cascade not null,
    rate_card_id uuid references public.rate_cards(id),
    expected_rate decimal(10,2),
    invoiced_rate decimal(10,2),
    rate_difference decimal(10,2),
    expected_amount decimal(15,2),
    invoiced_amount decimal(15,2),
    amount_difference decimal(15,2),
    discrepancy_type public.discrepancy_type,
    is_discrepancy boolean default false not null,
    validation_notes text,
    reviewed_by uuid references auth.users on delete set null,
    reviewed_at timestamptz,
    approved_rate decimal(10,2),
    approval_notes text,
    last_modified timestamptz default current_timestamp not null,
    created_at timestamptz default current_timestamp not null
);

comment on table public.invoice_validations is 'Results of invoice validation against rate cards';

-- Audit trail for all invoice operations
create table if not exists public.invoice_audit_trail (
    id uuid default extensions.uuid_generate_v4() primary key,
    invoice_id uuid references public.invoices(id) on delete cascade not null,
    table_name varchar(255) not null,
    record_id varchar(50) not null,
    action varchar(10) not null, -- INSERT, UPDATE, DELETE
    changed_data jsonb,
    timestamp timestamptz default current_timestamp not null,
    user_id uuid references auth.users on delete set null,
    is_user_correction boolean default false not null
);

comment on table public.invoice_audit_trail is 'Audit trail for all invoice-related operations';
comment on column public.invoice_audit_trail.is_user_correction is 'Phase 50 D-05: true when the row originates from a user inline-edit correction (vs system-driven writes from validation, approval, status changes). Used to derive the "corrected" badge per field on the invoice detail view.';

-- Email ingestion settings per organization
create table if not exists public.email_settings (
    id uuid default extensions.uuid_generate_v4() primary key,
    account_id uuid references public.accounts(id) on delete cascade not null,
    email_address varchar(320) unique not null,
    is_active boolean default true not null,
    allowed_senders text[], -- Array of allowed sender emails/domains
    auto_process boolean default true not null,
    last_processed timestamptz,
    created_at timestamptz default current_timestamp not null,
    created_by uuid references auth.users on delete set null,
    updated_by uuid references auth.users on delete set null
);

comment on table public.email_settings is 'Email ingestion configuration per organization';

-- Enable RLS on all tables
alter table public.countries enable row level security;
alter table public.locations enable row level security;
alter table public.carriers enable row level security;
alter table public.service_types enable row level security;
alter table public.organizations enable row level security;
alter table public.container_sizes enable row level security;
alter table public.units_of_measurement enable row level security;
alter table public.activities enable row level security;
alter table public.agreement_types enable row level security;
alter table public.currencies enable row level security;
alter table public.lane_pairs enable row level security;
alter table public.rate_cards enable row level security;
alter table public.inco_terms enable row level security;
alter table public.invoices enable row level security;
alter table public.invoice_line_items enable row level security;
alter table public.invoice_validations enable row level security;
alter table public.invoice_audit_trail enable row level security;
alter table public.email_settings enable row level security;

-- Grant permissions
grant select, insert, update, delete on table public.countries to authenticated, service_role;
grant select, insert, update, delete on table public.locations to authenticated, service_role;
grant select, insert, update, delete on table public.carriers to authenticated, service_role;
grant select, insert, update, delete on table public.service_types to authenticated, service_role;
grant select, insert, update, delete on table public.organizations to authenticated, service_role;
grant select, insert, update, delete on table public.container_sizes to authenticated, service_role;
grant select, insert, update, delete on table public.units_of_measurement to authenticated, service_role;
grant select, insert, update, delete on table public.activities to authenticated, service_role;
grant select, insert, update, delete on table public.agreement_types to authenticated, service_role;
grant select, insert, update, delete on table public.currencies to authenticated, service_role;
grant select, insert, update, delete on table public.lane_pairs to authenticated, service_role;
grant select, insert, update, delete on table public.rate_cards to authenticated, service_role;
grant select, insert, update, delete on table public.inco_terms to authenticated, service_role;
grant select, insert, update, delete on table public.invoices to authenticated, service_role;
grant select, insert, update, delete on table public.invoice_line_items to authenticated, service_role;
grant select, insert, update, delete on table public.invoice_validations to authenticated, service_role;
grant select, insert, update, delete on table public.invoice_audit_trail to authenticated, service_role;
grant select, insert, update, delete on table public.email_settings to authenticated, service_role;

-- Create indexes for performance
create index idx_carriers_account_id on public.carriers(account_id);
create index idx_service_types_account_id on public.service_types(account_id);
create index idx_organizations_account_id on public.organizations(account_id);
create index idx_activities_account_id on public.activities(account_id);
create index idx_agreement_types_account_id on public.agreement_types(account_id);
create index idx_lane_pairs_account_id on public.lane_pairs(account_id);
create index idx_rate_cards_account_id on public.rate_cards(account_id);
create index idx_rate_cards_carrier_lane on public.rate_cards(carrier_id, lane_pair_id);
create index idx_invoices_account_id on public.invoices(account_id);
create index idx_invoices_status on public.invoices(status);
create index idx_invoices_carrier_id on public.invoices(carrier_id);
create index idx_invoices_bol_number on public.invoices(bol_number);
create index idx_invoice_line_items_invoice_id on public.invoice_line_items(invoice_id);
create index idx_invoice_validations_invoice_id on public.invoice_validations(invoice_id);
create index idx_invoice_validations_discrepancy on public.invoice_validations(is_discrepancy);
create index idx_invoice_audit_trail_invoice_id on public.invoice_audit_trail(invoice_id);
-- Phase 50 D-05: partial index supports the "corrected" badge query (filters rows WHERE is_user_correction = true)
create index if not exists idx_invoice_audit_trail_user_correction
    on public.invoice_audit_trail(invoice_id, is_user_correction)
    where is_user_correction = true;
create index idx_email_settings_account_id on public.email_settings(account_id);
