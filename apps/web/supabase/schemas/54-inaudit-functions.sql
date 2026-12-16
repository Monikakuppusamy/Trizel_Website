/*
 * -------------------------------------------------------
 * Section: InAudit Utility Functions
 * Helper functions for invoice processing workflows
 * -------------------------------------------------------
 */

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

-- Function to validate an invoice against rate cards
create or replace function public.validate_invoice_against_rate_cards(target_invoice_id uuid)
returns table (
    line_item_id uuid,
    validation_id uuid,
    is_discrepancy boolean,
    discrepancy_type public.discrepancy_type,
    expected_rate numeric,
    invoiced_rate numeric,
    rate_difference numeric,
    expected_amount numeric,
    invoiced_amount numeric,
    amount_difference numeric
)
language plpgsql
security definer
set search_path = ''
as $$
declare
    invoice_record record;
    line_item_record record;
    rate_card_record record;
    validation_record record;
begin
    -- Get invoice details and verify permissions
    select i.*, a.id as account_id into invoice_record
    from public.invoices i
    join public.accounts a on a.id = i.account_id
    where i.id = target_invoice_id;

    if not found then
        raise exception 'Invoice not found';
    end if;

    -- Verify user can manage invoices for this account
    if not public.can_manage_invoices(invoice_record.account_id) then
        raise exception 'Access denied: insufficient permissions to validate invoices';
    end if;

    -- Process each line item
    for line_item_record in
        select * from public.invoice_line_items 
        where invoice_id = target_invoice_id
    loop
        -- Find matching rate card
        select rc.* into rate_card_record
        from public.rate_cards rc
        where rc.account_id = invoice_record.account_id
        and rc.carrier_id = invoice_record.carrier_id
        and rc.activity_id = line_item_record.activity_id
        and rc.service_type_id = line_item_record.service_type_id
        -- Add date range validation here if rate cards have effective dates
        order by rc.created_at desc
        limit 1;

        if found then
            -- Calculate differences
            declare
                expected_rate_val numeric := rate_card_record.charge;
                invoiced_rate_val numeric := line_item_record.unit_rate;
                rate_diff numeric := invoiced_rate_val - expected_rate_val;
                expected_amt numeric := expected_rate_val * line_item_record.quantity;
                invoiced_amt numeric := line_item_record.total_amount;
                amount_diff numeric := invoiced_amt - expected_amt;
                is_disc boolean := abs(rate_diff) > 0.01; -- Allow for small rounding differences
                disc_type public.discrepancy_type := case 
                    when abs(rate_diff) > 0.01 then 'rate_mismatch'::discrepancy_type
                    else null
                end;
            begin
                -- Insert or update validation record
                insert into public.invoice_validations (
                    invoice_id,
                    line_item_id,
                    rate_card_id,
                    expected_rate,
                    invoiced_rate,
                    rate_difference,
                    expected_amount,
                    invoiced_amount,
                    amount_difference,
                    discrepancy_type,
                    is_discrepancy
                ) values (
                    target_invoice_id,
                    line_item_record.id,
                    rate_card_record.id,
                    expected_rate_val,
                    invoiced_rate_val,
                    rate_diff,
                    expected_amt,
                    invoiced_amt,
                    amount_diff,
                    disc_type,
                    is_disc
                )
                on conflict (invoice_id, line_item_id) 
                do update set
                    rate_card_id = excluded.rate_card_id,
                    expected_rate = excluded.expected_rate,
                    invoiced_rate = excluded.invoiced_rate,
                    rate_difference = excluded.rate_difference,
                    expected_amount = excluded.expected_amount,
                    invoiced_amount = excluded.invoiced_amount,
                    amount_difference = excluded.amount_difference,
                    discrepancy_type = excluded.discrepancy_type,
                    is_discrepancy = excluded.is_discrepancy,
                    last_modified = current_timestamp
                returning * into validation_record;

                -- Return validation result
                line_item_id := line_item_record.id;
                validation_id := validation_record.id;
                is_discrepancy := is_disc;
                discrepancy_type := disc_type;
                expected_rate := expected_rate_val;
                invoiced_rate := invoiced_rate_val;
                rate_difference := rate_diff;
                expected_amount := expected_amt;
                invoiced_amount := invoiced_amt;
                amount_difference := amount_diff;
                
                return next;
            end;
        end if;
    end loop;

    -- Update invoice status based on validation results
    update public.invoices 
    set status = case 
        when exists (
            select 1 from public.invoice_validations iv 
            where iv.invoice_id = target_invoice_id and iv.is_discrepancy = true
        ) then 'discrepancy_found'::invoice_status
        else 'validated'::invoice_status
    end
    where id = target_invoice_id;
end;
$$;

grant execute on function public.validate_invoice_against_rate_cards(uuid) to authenticated;

-- Function to approve/dispute an invoice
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

-- Function to get account team members with their invoice-related roles
create or replace function public.get_account_invoice_team(target_account_id uuid)
returns table (
    user_id uuid,
    email varchar,
    name varchar,
    role varchar,
    can_view_invoices boolean,
    can_process_invoices boolean,
    can_approve_invoices boolean,
    can_manage_rate_cards boolean,
    can_export_reports boolean
)
language plpgsql
security definer
set search_path = ''
as $$
begin
    -- Verify user has access to this account
    if not public.has_role_on_account(target_account_id) then
        raise exception 'Access denied: not a member of this account';
    end if;

    return query
    select 
        am.user_id,
        au.email,
        acc.name,
        am.account_role as role,
        (public.has_permission(am.user_id, target_account_id, 'invoices.view'::app_permissions) or 
         public.is_account_owner(target_account_id)) as can_view_invoices,
        (public.has_permission(am.user_id, target_account_id, 'invoices.process'::app_permissions) or 
         public.is_account_owner(target_account_id)) as can_process_invoices,
        (public.has_permission(am.user_id, target_account_id, 'invoices.approve'::app_permissions) or 
         public.is_account_owner(target_account_id)) as can_approve_invoices,
        (public.has_permission(am.user_id, target_account_id, 'rate_cards.manage'::app_permissions) or 
         public.is_account_owner(target_account_id)) as can_manage_rate_cards,
        (public.has_permission(am.user_id, target_account_id, 'reports.export'::app_permissions) or 
         public.is_account_owner(target_account_id)) as can_export_reports
    from public.accounts_memberships am
    join auth.users au on au.id = am.user_id
    join public.accounts acc on acc.id = am.user_id
    where am.account_id = target_account_id
    order by 
        case am.account_role
            when 'owner' then 1
            when 'invoice_admin' then 2
            when 'invoice_approver' then 3
            when 'invoice_processor' then 4
            when 'invoice_viewer' then 5
            else 6
        end,
        acc.name;
end;
$$;

grant execute on function public.get_account_invoice_team(uuid) to authenticated;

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
        public.has_permission(auth.uid(), target_account_id, 'email_settings.manage'::public.app_permissions) or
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
