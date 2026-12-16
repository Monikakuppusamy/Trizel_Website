-- InAudit Helper Functions Migration
-- Create utility functions for invoice processing workflows

-- Function to check if user has specific invoice permission
create or replace function public.has_invoice_permission(
  target_account_id uuid,
  permission_name public.app_permissions
) returns boolean
set search_path = '' as $$
begin
    -- Check if user has the specific permission
    return public.has_permission(auth.uid(), target_account_id, permission_name);
end;
$$ language plpgsql security definer;

grant execute on function public.has_invoice_permission(uuid, public.app_permissions) 
to authenticated, service_role;

-- Function to check if user can manage invoices (either processor, approver, or admin)
create or replace function public.can_manage_invoices(target_account_id uuid) 
returns boolean
set search_path = '' as $$
begin
    return (
        public.has_permission(auth.uid(), target_account_id, 'invoices.process'::app_permissions) or
        public.has_permission(auth.uid(), target_account_id, 'invoices.approve'::app_permissions) or
        public.has_permission(auth.uid(), target_account_id, 'invoices.admin'::app_permissions) or
        public.is_account_owner(target_account_id)
    );
end;
$$ language plpgsql security definer;

grant execute on function public.can_manage_invoices(uuid) 
to authenticated, service_role;

-- Function to check if user can approve invoices
create or replace function public.can_approve_invoices(target_account_id uuid) 
returns boolean
set search_path = '' as $$
begin
    return (
        public.has_permission(auth.uid(), target_account_id, 'invoices.approve'::app_permissions) or
        public.has_permission(auth.uid(), target_account_id, 'invoices.admin'::app_permissions) or
        public.is_account_owner(target_account_id)
    );
end;
$$ language plpgsql security definer;

grant execute on function public.can_approve_invoices(uuid) 
to authenticated, service_role;

-- Function to check if user can manage rate cards
create or replace function public.can_manage_rate_cards(target_account_id uuid) 
returns boolean
set search_path = '' as $$
begin
    return (
        public.has_permission(auth.uid(), target_account_id, 'rate_cards.manage'::app_permissions) or
        public.has_permission(auth.uid(), target_account_id, 'invoices.admin'::app_permissions) or
        public.is_account_owner(target_account_id)
    );
end;
$$ language plpgsql security definer;

grant execute on function public.can_manage_rate_cards(uuid) 
to authenticated, service_role;

-- Function to check if user can export reports
create or replace function public.can_export_reports(target_account_id uuid) 
returns boolean
set search_path = '' as $$
begin
    return (
        public.has_permission(auth.uid(), target_account_id, 'reports.export'::app_permissions) or
        public.has_permission(auth.uid(), target_account_id, 'invoices.approve'::app_permissions) or
        public.has_permission(auth.uid(), target_account_id, 'invoices.admin'::app_permissions) or
        public.is_account_owner(target_account_id)
    );
end;
$$ language plpgsql security definer;

grant execute on function public.can_export_reports(uuid) 
to authenticated, service_role;

-- Function to get invoice dashboard summary for an account
create or replace function public.get_invoice_dashboard_summary(target_account_id uuid)
returns table (
    total_invoices bigint,
    pending_invoices bigint,
    processed_invoices bigint,
    disputed_invoices bigint,
    approved_invoices bigint,
    total_amount numeric,
    discrepancy_count bigint,
    discrepancy_amount numeric
)
language plpgsql
security definer
set search_path = ''
as $$
begin
    -- Verify user has access to this account
    if not (
        public.has_permission(auth.uid(), target_account_id, 'invoices.view'::app_permissions) or
        public.has_role_on_account(target_account_id)
    ) then
        raise exception 'Access denied: insufficient permissions to view invoice dashboard';
    end if;

    return query
    select 
        count(*)::bigint as total_invoices,
        count(*) filter (where status in ('received', 'processing'))::bigint as pending_invoices,
        count(*) filter (where status = 'validated')::bigint as processed_invoices,
        count(*) filter (where status = 'disputed')::bigint as disputed_invoices,
        count(*) filter (where status = 'approved')::bigint as approved_invoices,
        coalesce(sum(total_amount), 0) as total_amount,
        coalesce(sum((
            select count(*) from public.invoice_validations iv 
            where iv.invoice_id = i.id and iv.is_discrepancy = true
        )), 0)::bigint as discrepancy_count,
        coalesce(sum((
            select sum(abs(amount_difference)) from public.invoice_validations iv 
            where iv.invoice_id = i.id and iv.is_discrepancy = true
        )), 0) as discrepancy_amount
    from public.invoices i
    where i.account_id = target_account_id;
end;
$$;

grant execute on function public.get_invoice_dashboard_summary(uuid) to authenticated;

-- Function to approve an invoice
create or replace function public.approve_invoice(
    target_invoice_id uuid,
    approval_notes text default null,
    override_discrepancies boolean default false
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
    invoice_record record;
    has_discrepancies boolean;
begin
    -- Get invoice and verify permissions
    select i.*, a.id as account_id into invoice_record
    from public.invoices i
    join public.accounts a on a.id = i.account_id
    where i.id = target_invoice_id;

    if not found then
        raise exception 'Invoice not found';
    end if;

    -- Verify user can approve invoices
    if not public.can_approve_invoices(invoice_record.account_id) then
        raise exception 'Access denied: insufficient permissions to approve invoices';
    end if;

    -- Check for unresolved discrepancies
    select exists (
        select 1 from public.invoice_validations 
        where invoice_id = target_invoice_id 
        and is_discrepancy = true 
        and approved_rate is null
    ) into has_discrepancies;

    if has_discrepancies and not override_discrepancies then
        raise exception 'Cannot approve invoice with unresolved discrepancies. Use override_discrepancies = true to force approval.';
    end if;

    -- Update invoice status
    update public.invoices 
    set 
        status = 'approved'::invoice_status,
        processing_notes = coalesce(processing_notes || ' | ', '') || 
                          'Approved by user ' || auth.uid()::text || 
                          coalesce(' - ' || approval_notes, ''),
        updated_by = auth.uid(),
        last_modified = current_timestamp
    where id = target_invoice_id;

    -- Update validation records
    update public.invoice_validations
    set 
        reviewed_by = auth.uid(),
        reviewed_at = current_timestamp,
        approval_notes = approve_invoice.approval_notes
    where invoice_id = target_invoice_id;

    return true;
end;
$$;

grant execute on function public.approve_invoice(uuid, text, boolean) to authenticated;

-- Function to dispute an invoice
create or replace function public.dispute_invoice(
    target_invoice_id uuid,
    dispute_reason text
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
    invoice_record record;
begin
    -- Get invoice and verify permissions
    select i.*, a.id as account_id into invoice_record
    from public.invoices i
    join public.accounts a on a.id = i.account_id
    where i.id = target_invoice_id;

    if not found then
        raise exception 'Invoice not found';
    end if;

    -- Verify user can approve invoices (same permission for disputing)
    if not public.can_approve_invoices(invoice_record.account_id) then
        raise exception 'Access denied: insufficient permissions to dispute invoices';
    end if;

    -- Update invoice status
    update public.invoices 
    set 
        status = 'disputed'::invoice_status,
        processing_notes = coalesce(processing_notes || ' | ', '') || 
                          'Disputed by user ' || auth.uid()::text || 
                          ' - ' || dispute_reason,
        updated_by = auth.uid(),
        last_modified = current_timestamp
    where id = target_invoice_id;

    return true;
end;
$$;

grant execute on function public.dispute_invoice(uuid, text) to authenticated;

-- Function to create email ingestion address for an account
create or replace function public.setup_email_ingestion(
    target_account_id uuid,
    base_email varchar default null
)
returns varchar
language plpgsql
security definer
set search_path = ''
as $$
declare
    account_slug varchar;
    email_address varchar;
begin
    -- Verify user can manage email settings
    if not (
        public.has_permission(auth.uid(), target_account_id, 'email_settings.manage'::app_permissions) or
        public.is_account_owner(target_account_id)
    ) then
        raise exception 'Access denied: insufficient permissions to manage email settings';
    end if;

    -- Get account slug
    select slug into account_slug
    from public.accounts
    where id = target_account_id and is_personal_account = false;

    if not found then
        raise exception 'Account not found or is personal account';
    end if;

    -- Generate email address
    if base_email is null then
        email_address := 'invoices+' || account_slug || '@trizel.ai';
    else
        email_address := base_email;
    end if;

    -- Insert or update email settings
    insert into public.email_settings (
        account_id,
        email_address,
        is_active,
        auto_process,
        created_by
    ) values (
        target_account_id,
        email_address,
        true,
        true,
        auth.uid()
    )
    on conflict (account_id) 
    do update set
        email_address = excluded.email_address,
        is_active = true,
        updated_by = auth.uid(),
        last_modified = current_timestamp;

    return email_address;
end;
$$;

grant execute on function public.setup_email_ingestion(uuid, varchar) to authenticated;

-- Add audit trail triggers
create or replace function public.audit_invoice_changes()
returns trigger as $$
begin
    insert into public.invoice_audit_trail (
        invoice_id,
        table_name,
        record_id,
        action,
        changed_data,
        user_id
    ) values (
        coalesce(new.id, old.id),
        tg_table_name,
        coalesce(new.id::text, old.id::text),
        tg_op,
        case 
            when tg_op = 'DELETE' then to_jsonb(old)
            when tg_op = 'UPDATE' then jsonb_build_object('old', to_jsonb(old), 'new', to_jsonb(new))
            else to_jsonb(new)
        end,
        auth.uid()
    );
    return coalesce(new, old);
end;
$$ language plpgsql security definer
set search_path = '';

-- Create audit triggers for key tables
drop trigger if exists audit_invoices_trigger on public.invoices;
create trigger audit_invoices_trigger
    after insert or update or delete on public.invoices
    for each row execute function public.audit_invoice_changes();

drop trigger if exists audit_invoice_validations_trigger on public.invoice_validations;
create trigger audit_invoice_validations_trigger
    after insert or update or delete on public.invoice_validations
    for each row execute function public.audit_invoice_changes();
