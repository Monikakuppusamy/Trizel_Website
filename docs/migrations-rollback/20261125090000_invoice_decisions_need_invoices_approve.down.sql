-- Rollback of 20261125090000_invoice_decisions_need_invoices_approve.sql: removes the guard and restores the three
-- functions exactly as they were before it.

drop trigger if exists guard_invoice_decision on public.invoices;
drop function if exists public.guard_invoice_decision();

CREATE OR REPLACE FUNCTION public.approve_invoice(p_invoice_id uuid, p_comments text DEFAULT NULL::text, p_ignore_discrepancies boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
DECLARE
  v_invoice record;
  v_result jsonb;
  v_discrepancy_count int;
  v_unresolved_count int;
BEGIN
  -- Get invoice details
  SELECT * INTO v_invoice
  FROM public.invoices
  WHERE id = p_invoice_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invoice not found';
  END IF;
  -- Check permission (use settings.manage until invoice permissions are added)
  IF NOT public.has_permission(auth.uid(), v_invoice.account_id, 'settings.manage') THEN
    RAISE EXCEPTION 'You do not have permission to approve invoices';
  END IF;
  -- Check if already processed
  IF v_invoice.approval_status IN ('approved', 'rejected') THEN
    RAISE EXCEPTION 'Invoice has already been %', v_invoice.approval_status;
  END IF;
  -- Check for discrepancies if not ignoring
  IF NOT p_ignore_discrepancies THEN
    SELECT 
      COUNT(*) FILTER (WHERE discrepancy_status IS NOT NULL),
      COUNT(*) FILTER (WHERE discrepancy_status = 'unresolved')
    INTO v_discrepancy_count, v_unresolved_count
    FROM public.invoice_line_items
    WHERE invoice_id = p_invoice_id;
    IF v_unresolved_count > 0 THEN
      RAISE EXCEPTION 'Cannot approve invoice with % unresolved discrepancies', v_unresolved_count;
    END IF;
  END IF;
  -- Update invoice
  UPDATE public.invoices
  SET 
    approval_status = 'approved',
    approval_comments = p_comments,
    approved_by = auth.uid(),
    approved_at = NOW(),
    updated_at = NOW()
  WHERE id = p_invoice_id;
  -- Create audit entry
  INSERT INTO public.invoice_approval_audit (
    invoice_id,
    account_id,
    action,
    action_by,
    previous_status,
    new_status,
    comments,
    metadata
  ) VALUES (
    p_invoice_id,
    v_invoice.account_id,
    'approved',
    auth.uid(),
    v_invoice.approval_status,
    'approved',
    p_comments,
    jsonb_build_object(
      'ignore_discrepancies', p_ignore_discrepancies,
      'discrepancy_count', v_discrepancy_count
    )
  );
  -- Send notification to invoice creator
  INSERT INTO public.notifications (
    user_id,
    account_id,
    type,
    channel,
    title,
    body,
    related_entity,
    related_entity_id
  ) VALUES (
    v_invoice.created_by,
    v_invoice.account_id,
    'success'::public.notification_type,
    'in_app'::public.notification_channel,
    'Invoice Approved',
    format('Invoice %s has been approved', v_invoice.invoice_number),
    'invoices',
    p_invoice_id
  );
  v_result := jsonb_build_object(
    'success', true,
    'invoice_id', p_invoice_id,
    'status', 'approved',
    'approved_by', auth.uid(),
    'approved_at', NOW()
  );
  RETURN v_result;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.reject_invoice(p_invoice_id uuid, p_comments text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
DECLARE
  v_invoice record;
  v_result jsonb;
BEGIN
  -- Comments are required for rejection
  IF p_comments IS NULL OR trim(p_comments) = '' THEN
    RAISE EXCEPTION 'Comments are required when rejecting an invoice';
  END IF;
  -- Get invoice details
  SELECT * INTO v_invoice
  FROM public.invoices
  WHERE id = p_invoice_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invoice not found';
  END IF;
  -- Check permission (use settings.manage until invoice permissions are added)
  IF NOT public.has_permission(auth.uid(), v_invoice.account_id, 'settings.manage') THEN
    RAISE EXCEPTION 'You do not have permission to reject invoices';
  END IF;
  -- Check if already processed
  IF v_invoice.approval_status IN ('approved', 'rejected') THEN
    RAISE EXCEPTION 'Invoice has already been %', v_invoice.approval_status;
  END IF;
  -- Update invoice
  UPDATE public.invoices
  SET 
    approval_status = 'rejected',
    approval_comments = p_comments,
    approved_by = auth.uid(),
    approved_at = NOW(),
    updated_at = NOW()
  WHERE id = p_invoice_id;
  -- Create audit entry
  INSERT INTO public.invoice_approval_audit (
    invoice_id,
    account_id,
    action,
    action_by,
    previous_status,
    new_status,
    comments
  ) VALUES (
    p_invoice_id,
    v_invoice.account_id,
    'rejected',
    auth.uid(),
    v_invoice.approval_status,
    'rejected',
    p_comments
  );
  -- Send notification to invoice creator
  INSERT INTO public.notifications (
    user_id,
    account_id,
    type,
    channel,
    title,
    body,
    related_entity,
    related_entity_id
  ) VALUES (
    v_invoice.created_by,
    v_invoice.account_id,
    'error'::public.notification_type,
    'in_app'::public.notification_channel,
    'Invoice Rejected',
    format('Invoice %s has been rejected: %s', v_invoice.invoice_number, p_comments),
    'invoices',
    p_invoice_id
  );
  v_result := jsonb_build_object(
    'success', true,
    'invoice_id', p_invoice_id,
    'status', 'rejected',
    'rejected_by', auth.uid(),
    'rejected_at', NOW()
  );
  RETURN v_result;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.dispute_invoice(target_invoice_id uuid, dispute_reason text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
$function$
;

