-- InAudit RLS Policies Migration - Part 2
-- Continued RLS policies for invoices and related tables

-- Invoices - core functionality (continued)
create policy "invoices_insert" on public.invoices 
for insert to authenticated with check (
    public.has_permission(auth.uid(), account_id, 'invoices.process'::app_permissions) or
    public.is_account_owner(account_id)
);

create policy "invoices_update" on public.invoices 
for update to authenticated using (
    public.has_permission(auth.uid(), account_id, 'invoices.process'::app_permissions) or
    public.has_permission(auth.uid(), account_id, 'invoices.approve'::app_permissions) or
    public.has_permission(auth.uid(), account_id, 'invoices.admin'::app_permissions) or
    public.is_account_owner(account_id)
) with check (
    public.has_permission(auth.uid(), account_id, 'invoices.process'::app_permissions) or
    public.has_permission(auth.uid(), account_id, 'invoices.approve'::app_permissions) or
    public.has_permission(auth.uid(), account_id, 'invoices.admin'::app_permissions) or
    public.is_account_owner(account_id)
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
        and (
            public.has_permission(auth.uid(), i.account_id, 'invoices.process'::app_permissions) or
            public.has_permission(auth.uid(), i.account_id, 'invoices.approve'::app_permissions) or
            public.has_permission(auth.uid(), i.account_id, 'invoices.admin'::app_permissions) or
            public.is_account_owner(i.account_id)
        )
    )
);

create policy "invoice_line_items_update" on public.invoice_line_items 
for update to authenticated using (
    exists (
        select 1 from public.invoices i 
        where i.id = invoice_line_items.invoice_id 
        and (
            public.has_permission(auth.uid(), i.account_id, 'invoices.process'::app_permissions) or
            public.has_permission(auth.uid(), i.account_id, 'invoices.approve'::app_permissions) or
            public.has_permission(auth.uid(), i.account_id, 'invoices.admin'::app_permissions) or
            public.is_account_owner(i.account_id)
        )
    )
);

create policy "invoice_line_items_delete" on public.invoice_line_items 
for delete to authenticated using (
    exists (
        select 1 from public.invoices i 
        where i.id = invoice_line_items.invoice_id 
        and (
            public.has_permission(auth.uid(), i.account_id, 'invoices.process'::app_permissions) or
            public.has_permission(auth.uid(), i.account_id, 'invoices.approve'::app_permissions) or
            public.has_permission(auth.uid(), i.account_id, 'invoices.admin'::app_permissions) or
            public.is_account_owner(i.account_id)
        )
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
        and (
            public.has_permission(auth.uid(), i.account_id, 'invoices.process'::app_permissions) or
            public.has_permission(auth.uid(), i.account_id, 'invoices.approve'::app_permissions) or
            public.has_permission(auth.uid(), i.account_id, 'invoices.admin'::app_permissions) or
            public.is_account_owner(i.account_id)
        )
    )
);

create policy "invoice_validations_update" on public.invoice_validations 
for update to authenticated using (
    exists (
        select 1 from public.invoices i 
        where i.id = invoice_validations.invoice_id 
        and (
            public.has_permission(auth.uid(), i.account_id, 'invoices.process'::app_permissions) or
            public.has_permission(auth.uid(), i.account_id, 'invoices.approve'::app_permissions) or
            public.has_permission(auth.uid(), i.account_id, 'invoices.admin'::app_permissions) or
            public.is_account_owner(i.account_id)
        )
    )
);

create policy "invoice_validations_delete" on public.invoice_validations 
for delete to authenticated using (
    exists (
        select 1 from public.invoices i 
        where i.id = invoice_validations.invoice_id 
        and (
            public.has_permission(auth.uid(), i.account_id, 'invoices.process'::app_permissions) or
            public.has_permission(auth.uid(), i.account_id, 'invoices.approve'::app_permissions) or
            public.has_permission(auth.uid(), i.account_id, 'invoices.admin'::app_permissions) or
            public.is_account_owner(i.account_id)
        )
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

-- Create indexes for performance
create index if not exists idx_carriers_account_id on public.carriers(account_id);
create index if not exists idx_service_types_account_id on public.service_types(account_id);
create index if not exists idx_organizations_account_id on public.organizations(account_id);
create index if not exists idx_activities_account_id on public.activities(account_id);
create index if not exists idx_agreement_types_account_id on public.agreement_types(account_id);
create index if not exists idx_lane_pairs_account_id on public.lane_pairs(account_id);
create index if not exists idx_rate_cards_account_id on public.rate_cards(account_id);
create index if not exists idx_rate_cards_carrier_lane on public.rate_cards(carrier_id, lane_pair_id);
create index if not exists idx_invoices_account_id on public.invoices(account_id);
create index if not exists idx_invoices_status on public.invoices(status);
create index if not exists idx_invoices_carrier_id on public.invoices(carrier_id);
create index if not exists idx_invoices_bol_number on public.invoices(bol_number);
create index if not exists idx_invoice_line_items_invoice_id on public.invoice_line_items(invoice_id);
create index if not exists idx_invoice_validations_invoice_id on public.invoice_validations(invoice_id);
create index if not exists idx_invoice_validations_discrepancy on public.invoice_validations(is_discrepancy);
create index if not exists idx_invoice_audit_trail_invoice_id on public.invoice_audit_trail(invoice_id);
create index if not exists idx_email_settings_account_id on public.email_settings(account_id);
create index if not exists idx_transport_modes_transport_mode on public.transport_modes(transport_mode);
create index if not exists idx_container_types_container_type on public.container_types(container_type);
create index if not exists idx_rate_cards_dates on public.rate_cards(created_at);
create index if not exists idx_invoices_dates on public.invoices(invoice_date, bol_date, booking_date);
create index if not exists idx_invoice_validations_discrepancy_invoice on public.invoice_validations(is_discrepancy, invoice_id);
