-- InAudit Core Schema Migration
-- Create all InAudit freight management tables with RBAC and RLS

-- First, add InAudit-specific permissions to the existing enum
alter type public.app_permissions add value if not exists 'invoices.view';
alter type public.app_permissions add value if not exists 'invoices.process';
alter type public.app_permissions add value if not exists 'invoices.approve';
alter type public.app_permissions add value if not exists 'invoices.admin';
alter type public.app_permissions add value if not exists 'rate_cards.view';
alter type public.app_permissions add value if not exists 'rate_cards.manage';
alter type public.app_permissions add value if not exists 'carriers.view';
alter type public.app_permissions add value if not exists 'carriers.manage';
alter type public.app_permissions add value if not exists 'organizations.view';
alter type public.app_permissions add value if not exists 'organizations.manage';
alter type public.app_permissions add value if not exists 'email_settings.view';
alter type public.app_permissions add value if not exists 'email_settings.manage';
alter type public.app_permissions add value if not exists 'reports.view';
alter type public.app_permissions add value if not exists 'reports.export';
alter table public.roles add column if not exists description text;

-- Create ENUM types for InAudit
create type public.transport_mode as enum ('air', 'sea', 'road', 'rail', 'multimodal');
create type public.container_type as enum ('fcl', 'lcl', 'air_cargo', 'break_bulk', 'ro_ro');
create type public.invoice_status as enum ('received', 'processing', 'validated', 'discrepancy_found', 'approved', 'disputed', 'paid');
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

-- Transport modes reference table
create table if not exists public.transport_modes (
    id uuid default extensions.uuid_generate_v4() primary key,
    transport_mode public.transport_mode not null unique,
    description text,
    last_modified timestamptz default current_timestamp not null
);

comment on table public.transport_modes is 'Transport modes lookup table';

-- Container types reference table
create table if not exists public.container_types (
    id uuid default extensions.uuid_generate_v4() primary key,
    container_type public.container_type not null unique,
    description text,
    last_modified timestamptz default current_timestamp not null
);

comment on table public.container_types is 'Container types lookup table';

-- Carriers (shipping lines, airlines, trucking companies)
create table if not exists public.carriers (
    id uuid default extensions.uuid_generate_v4() primary key,
    account_id uuid references public.accounts(id) on delete cascade not null,
    carrier_name varchar(100) not null,
    description text,
    last_modified timestamptz default current_timestamp not null,
    created_at timestamptz default current_timestamp not null,
    created_by uuid references auth.users,
    updated_by uuid references auth.users
);

comment on table public.carriers is 'Freight carriers (shipping lines, airlines, trucking companies) per organization';

-- Service types (FCL, LCL, Air Freight, etc.)
create table if not exists public.service_types (
    id uuid default extensions.uuid_generate_v4() primary key,
    account_id uuid references public.accounts(id) on delete cascade not null,
    service_type varchar(50) not null,
    description text,
    last_modified timestamptz default current_timestamp not null,
    created_at timestamptz default current_timestamp not null,
    created_by uuid references auth.users,
    updated_by uuid references auth.users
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
    created_by uuid references auth.users,
    updated_by uuid references auth.users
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
    created_by uuid references auth.users,
    updated_by uuid references auth.users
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
    created_by uuid references auth.users,
    updated_by uuid references auth.users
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

-- Incoterms
create table if not exists public.inco_terms (
    id uuid default extensions.uuid_generate_v4() primary key,
    incoterm_code varchar(10) unique not null, -- FOB, CIF, EXW, etc.
    description text,
    last_modified timestamptz default current_timestamp not null
);

comment on table public.inco_terms is 'International commercial terms (Incoterms)';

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
    created_by uuid references auth.users,
    updated_by uuid references auth.users
);

comment on table public.lane_pairs is 'Origin-destination lane combinations per organization';

-- Rate cards (master pricing)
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
    carrier_id uuid references public.carriers(id),
    transport_mode_id uuid references public.transport_modes(id),
    activity_id uuid references public.activities(id),
    service_type_id uuid references public.service_types(id),
    inco_terms_id uuid references public.inco_terms(id),
    agreement_type_id uuid references public.agreement_types(id),
    unit_of_measurement_id uuid references public.units_of_measurement(id),
    created_at timestamptz default current_timestamp not null,
    created_by uuid references auth.users,
    updated_by uuid references auth.users,
    unique(account_id, rate_card_id)
);

comment on table public.rate_cards is 'Master rate cards for freight pricing per organization';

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
    created_by uuid references auth.users,
    updated_by uuid references auth.users,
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
    reviewed_by uuid references auth.users,
    reviewed_at timestamptz,
    approved_rate decimal(10,2),
    approval_notes text,
    last_modified timestamptz default current_timestamp not null,
    created_at timestamptz default current_timestamp not null,
    unique(invoice_id, line_item_id)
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
    user_id uuid references auth.users not null
);

comment on table public.invoice_audit_trail is 'Audit trail for all invoice-related operations';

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
    created_by uuid references auth.users,
    updated_by uuid references auth.users
);

comment on table public.email_settings is 'Email ingestion configuration per organization';

-- Insert default data for reference tables
insert into public.transport_modes (transport_mode, description) values
    ('air', 'Air freight transportation'),
    ('sea', 'Sea freight transportation'),
    ('road', 'Road freight transportation'),
    ('rail', 'Rail freight transportation'),
    ('multimodal', 'Multiple modes of transportation')
on conflict (transport_mode) do nothing;

insert into public.container_types (container_type, description) values
    ('fcl', 'Full Container Load'),
    ('lcl', 'Less than Container Load'),
    ('air_cargo', 'Air cargo shipment'),
    ('break_bulk', 'Break bulk cargo'),
    ('ro_ro', 'Roll-on/Roll-off')
on conflict (container_type) do nothing;

-- Sample countries
insert into public.countries (country_code, country_name) values
    ('USA', 'United States'),
    ('CHN', 'China'),
    ('GER', 'Germany'),
    ('GBR', 'United Kingdom'),
    ('JPN', 'Japan'),
    ('AUS', 'Australia'),
    ('CAN', 'Canada'),
    ('IND', 'India'),
    ('SGP', 'Singapore'),
    ('UAE', 'United Arab Emirates')
on conflict (country_code) do nothing;

-- Sample currencies
insert into public.currencies (currency_code, description) values
    ('USD', 'US Dollar'),
    ('EUR', 'Euro'),
    ('GBP', 'British Pound'),
    ('JPY', 'Japanese Yen'),
    ('AUD', 'Australian Dollar'),
    ('CAD', 'Canadian Dollar'),
    ('SGD', 'Singapore Dollar'),
    ('CNY', 'Chinese Yuan')
on conflict (currency_code) do nothing;

-- Sample container sizes
insert into public.container_sizes (container_size, description) values
    ('20GP', '20-foot General Purpose container'),
    ('40GP', '40-foot General Purpose container'),
    ('40HC', '40-foot High Cube container'),
    ('45HC', '45-foot High Cube container'),
    ('20RF', '20-foot Refrigerated container'),
    ('40RF', '40-foot Refrigerated container')
on conflict (container_size) do nothing;

-- Sample units of measurement
insert into public.units_of_measurement (unit_of_measurement, description) values
    ('TEU', 'Twenty-foot Equivalent Unit'),
    ('CBM', 'Cubic Meter'),
    ('KG', 'Kilogram'),
    ('LB', 'Pound'),
    ('TON', 'Metric Ton'),
    ('EACH', 'Each/Per Unit'),
    ('PALLET', 'Per Pallet')
on conflict (unit_of_measurement) do nothing;

-- Sample Incoterms
insert into public.inco_terms (incoterm_code, description) values
    ('EXW', 'Ex Works'),
    ('FCA', 'Free Carrier'),
    ('CPT', 'Carriage Paid To'),
    ('CIP', 'Carriage and Insurance Paid To'),
    ('DAP', 'Delivered at Place'),
    ('DPU', 'Delivered at Place Unloaded'),
    ('DDP', 'Delivered Duty Paid'),
    ('FAS', 'Free Alongside Ship'),
    ('FOB', 'Free on Board'),
    ('CFR', 'Cost and Freight'),
    ('CIF', 'Cost, Insurance and Freight')
on conflict (incoterm_code) do nothing;
