-- =====================================================================================================================
-- Invoice decisions need invoices.approve
--
-- WHAT. Approving, disputing, marking paid and rejecting an invoice are decisions, and the documented rule is that they
-- need invoices.approve, or invoices.admin, on the invoice's account (docs/business/01-accounts-rbac.md, "Approve /
-- dispute invoices"). public.can_approve_invoices(account) already states it: invoices.approve or invoices.admin or the
-- account's owner. This migration makes the database apply that rule to every update made by a signed-in user, and
-- makes the three decision functions use the same helper.
--
-- WHAT THIS DOES.
--   1. public.guard_invoice_decision(), a BEFORE UPDATE trigger on public.invoices. For a signed-in session
--      (current_user authenticated or anon) it refuses, with 42501, unless can_approve_invoices(account):
--        - status changing to approved, disputed or paid;
--        - status changing away from approved or paid (undoing a decision);
--        - approval_status, approved_by or approved_at changing.
--      Status changing away from disputed (reopening a dispute) needs can_approve_invoices or invoices.process, the
--      permission resolveDisputeAction checks.
--      The service role and definer functions running as their owner are not signed-in sessions and are not checked
--      here; each definer function checks its caller itself.
--   2. approve_invoice and reject_invoice check can_approve_invoices, and their search_path is pinned to '' (both
--      bodies already qualify every name). Nothing else in them changes.
--   3. dispute_invoice already checks can_approve_invoices, but could never run: its search_path is '' and it cast to
--      an unqualified invoice_status, so every call failed with "type invoice_status does not exist". The cast is now
--      public.invoice_status; nothing else in it changes.
--   4. approve_invoice could never complete either: its notification used the type 'success', which
--      public.notification_type does not have. It is now 'approval_response', the type for an answer to an approval.
--
-- NOT CHANGED, recorded: approve_invoice called with p_ignore_discrepancies = false counts
-- invoice_line_items.discrepancy_status, a column that does not exist (invoice_line_items has no discrepancy column),
-- so that call still fails. Which discrepancy rule it should apply is a separate decision. The app's approveInvoice passes argument names the function
-- does not have, so the app does not reach it today.
--
-- The existing rule trigger, enforce_invoice_status_rules (validated before approved, no unresolved discrepancies), is
-- untouched and still runs.
--
-- TEST: apps/web/supabase/tests/database/invoice-decision-permissions.test.sql
-- =====================================================================================================================

create or replace function public.guard_invoice_decision()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if current_user not in ('authenticated', 'anon') then
    return new;
  end if;

  if (new.status is distinct from old.status
        and (new.status::text in ('approved', 'disputed', 'paid') or old.status::text in ('approved', 'paid')))
     or new.approval_status is distinct from old.approval_status
     or new.approved_by is distinct from old.approved_by
     or new.approved_at is distinct from old.approved_at then
    if not public.can_approve_invoices(old.account_id) then
      raise exception 'You do not have permission to approve, dispute, reject or mark invoices paid on this account'
        using errcode = '42501';
    end if;
  elsif new.status is distinct from old.status and old.status::text = 'disputed' then
    if not (public.can_approve_invoices(old.account_id)
            or public.has_permission((select auth.uid()), old.account_id, 'invoices.process'::public.app_permissions)) then
      raise exception 'You do not have permission to reopen a disputed invoice on this account'
        using errcode = '42501';
    end if;
  end if;

  return new;
end;
$$;

revoke all on function public.guard_invoice_decision() from public, anon, authenticated;

comment on function public.guard_invoice_decision() is
  'BEFORE UPDATE guard on public.invoices for signed-in sessions: approving, disputing, marking paid, rejecting (approval_status) and undoing those need can_approve_invoices (invoices.approve, invoices.admin or the owner); reopening a disputed invoice needs that or invoices.process.';

drop trigger if exists guard_invoice_decision on public.invoices;
create trigger guard_invoice_decision
  before update on public.invoices
  for each row execute function public.guard_invoice_decision();

CREATE OR REPLACE FUNCTION public.approve_invoice(p_invoice_id uuid, p_comments text DEFAULT NULL::text, p_ignore_discrepancies boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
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

  -- invoices.approve or invoices.admin on the invoice's account, or its owner (can_approve_invoices), as
  -- dispute_invoice already checks. It used to be settings.manage.
  IF NOT public.can_approve_invoices(v_invoice.account_id) THEN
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
    'approval_response'::public.notification_type,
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
$function$;

CREATE OR REPLACE FUNCTION public.reject_invoice(p_invoice_id uuid, p_comments text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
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

  -- invoices.approve or invoices.admin on the invoice's account, or its owner (can_approve_invoices), as
  -- dispute_invoice already checks. It used to be settings.manage.
  IF NOT public.can_approve_invoices(v_invoice.account_id) THEN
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
$function$;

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
        status = 'disputed'::public.invoice_status,
        processing_notes = coalesce(processing_notes || ' | ', '') || 
                          'Disputed by user ' || auth.uid()::text || 
                          ' - ' || dispute_reason,
        updated_by = auth.uid(),
        last_modified = current_timestamp
    where id = target_invoice_id;

    return true;
end;
$function$;
