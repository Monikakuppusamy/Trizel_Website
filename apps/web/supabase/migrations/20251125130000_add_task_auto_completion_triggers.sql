-- ================================================
-- TASK AUTO-COMPLETION TRIGGERS
-- ================================================
-- This migration adds database triggers to auto-complete tasks
-- when relevant data changes occur (line item updates, discrepancy resolutions)

-- ================================================
-- FUNCTION: auto_complete_line_item_tasks
-- ================================================

-- Function to auto-complete tasks when line item data changes
CREATE OR REPLACE FUNCTION public.auto_complete_line_item_tasks()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_task RECORD;
    v_category_name TEXT;
    v_change_description TEXT;
BEGIN
    -- Only proceed if there are actual changes to relevant fields
    IF OLD.activity_id IS DISTINCT FROM NEW.activity_id THEN
        v_change_description := 'charge code';
    ELSIF OLD.total_amount IS DISTINCT FROM NEW.total_amount THEN
        v_change_description := 'amount';
    ELSIF OLD.description IS DISTINCT FROM NEW.description THEN
        v_change_description := 'description';
    ELSE
        -- No relevant changes, exit early
        RETURN NEW;
    END IF;

    -- Find and auto-complete relevant open tasks
    FOR v_task IN
        SELECT ic.id, ic.invoice_id, ic.line_item_id, tc.name as category_name
        FROM public.invoice_comments ic
        LEFT JOIN public.task_categories tc ON tc.id = ic.task_category_id
        WHERE ic.line_item_id = NEW.id
        AND ic.is_action_item = true
        AND ic.task_status IN ('open', 'in_progress')
        AND (
            -- Auto-complete charge code tasks when activity_id changes
            (tc.name = 'Incorrect charge code' AND OLD.activity_id IS DISTINCT FROM NEW.activity_id)
            OR
            -- Auto-complete amount tasks when total_amount changes
            (tc.name = 'Wrong amount' AND OLD.total_amount IS DISTINCT FROM NEW.total_amount)
        )
    LOOP
        -- Update the task to resolved
        UPDATE public.invoice_comments
        SET
            task_status = 'resolved',
            resolved_by = COALESCE(NEW.updated_by, auth.uid()),
            resolved_at = CURRENT_TIMESTAMP,
            updated_at = CURRENT_TIMESTAMP,
            updated_by = COALESCE(NEW.updated_by, auth.uid())
        WHERE id = v_task.id;

        -- Add system comment documenting auto-completion
        INSERT INTO public.invoice_comments (
            invoice_id,
            line_item_id,
            comment_type,
            content,
            is_action_item,
            is_pinned,
            created_by,
            created_at
        ) VALUES (
            v_task.invoice_id,
            v_task.line_item_id,
            'system',
            format('Task "%s" auto-completed: Line item %s was updated', v_task.category_name, v_change_description),
            false,
            false,
            COALESCE(NEW.updated_by, auth.uid()),
            CURRENT_TIMESTAMP
        );

        -- Add audit trail entry
        INSERT INTO public.invoice_audit_trail (
            invoice_id,
            table_name,
            record_id,
            action,
            changed_data,
            user_id,
            timestamp
        ) VALUES (
            v_task.invoice_id,
            'invoice_comments',
            v_task.id,
            'AUTO_COMPLETE',
            jsonb_build_object(
                'type', 'task_auto_completed',
                'trigger', 'line_item_change',
                'changed_field', v_change_description,
                'task_category', v_task.category_name
            ),
            COALESCE(NEW.updated_by, auth.uid()),
            CURRENT_TIMESTAMP
        );
    END LOOP;

    RETURN NEW;
END;
$$;

COMMENT ON FUNCTION public.auto_complete_line_item_tasks() IS 'Auto-complete tasks when relevant line item data changes';

-- Create trigger on invoice_line_items
DROP TRIGGER IF EXISTS auto_complete_tasks_on_line_item_update ON public.invoice_line_items;

CREATE TRIGGER auto_complete_tasks_on_line_item_update
    AFTER UPDATE ON public.invoice_line_items
    FOR EACH ROW
    EXECUTE FUNCTION public.auto_complete_line_item_tasks();

-- ================================================
-- FUNCTION: auto_complete_discrepancy_tasks
-- ================================================

-- Function to auto-complete tasks when discrepancy resolution is approved
CREATE OR REPLACE FUNCTION public.auto_complete_discrepancy_tasks()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_task RECORD;
BEGIN
    -- Only proceed if resolution is being approved
    IF NEW.status != 'approved' THEN
        RETURN NEW;
    END IF;

    -- Only trigger on INSERT or when status changes to approved
    IF TG_OP = 'UPDATE' AND OLD.status = 'approved' THEN
        RETURN NEW;
    END IF;

    -- Find and auto-complete relevant open tasks linked to the same line item
    FOR v_task IN
        SELECT ic.id, ic.invoice_id, ic.line_item_id, tc.name as category_name
        FROM public.invoice_comments ic
        LEFT JOIN public.task_categories tc ON tc.id = ic.task_category_id
        WHERE ic.line_item_id = NEW.line_item_id
        AND ic.is_action_item = true
        AND ic.task_status IN ('open', 'in_progress')
        AND tc.name IN ('Wrong amount', 'Incorrect charge code')
    LOOP
        -- Update the task to resolved
        UPDATE public.invoice_comments
        SET
            task_status = 'resolved',
            resolved_by = NEW.created_by,
            resolved_at = CURRENT_TIMESTAMP,
            updated_at = CURRENT_TIMESTAMP,
            updated_by = NEW.created_by
        WHERE id = v_task.id;

        -- Add system comment documenting auto-completion
        INSERT INTO public.invoice_comments (
            invoice_id,
            line_item_id,
            comment_type,
            content,
            is_action_item,
            is_pinned,
            created_by,
            created_at
        ) VALUES (
            v_task.invoice_id,
            v_task.line_item_id,
            'system',
            format('Task "%s" auto-completed: Discrepancy resolution approved (%s)', v_task.category_name, NEW.resolution_type),
            false,
            false,
            NEW.created_by,
            CURRENT_TIMESTAMP
        );

        -- Add audit trail entry
        INSERT INTO public.invoice_audit_trail (
            invoice_id,
            table_name,
            record_id,
            action,
            changed_data,
            user_id,
            timestamp
        ) VALUES (
            v_task.invoice_id,
            'invoice_comments',
            v_task.id,
            'AUTO_COMPLETE',
            jsonb_build_object(
                'type', 'task_auto_completed',
                'trigger', 'discrepancy_resolution',
                'resolution_type', NEW.resolution_type,
                'resolution_id', NEW.id,
                'task_category', v_task.category_name
            ),
            NEW.created_by,
            CURRENT_TIMESTAMP
        );
    END LOOP;

    RETURN NEW;
END;
$$;

COMMENT ON FUNCTION public.auto_complete_discrepancy_tasks() IS 'Auto-complete tasks when discrepancy resolution is approved';

-- Create trigger on discrepancy_resolutions
DROP TRIGGER IF EXISTS auto_complete_tasks_on_resolution ON public.discrepancy_resolutions;

CREATE TRIGGER auto_complete_tasks_on_resolution
    AFTER INSERT OR UPDATE OF status ON public.discrepancy_resolutions
    FOR EACH ROW
    EXECUTE FUNCTION public.auto_complete_discrepancy_tasks();

-- ================================================
-- FUNCTION: check_approval_blocking_with_tasks
-- ================================================

-- Enhanced function to check if invoice approval is blocked by open tasks
CREATE OR REPLACE FUNCTION public.check_approval_blocking_with_tasks(
    p_invoice_id uuid,
    p_user_id uuid DEFAULT NULL
)
RETURNS TABLE (
    blocked boolean,
    open_task_count integer,
    can_override boolean,
    reasons text[]
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_user_id uuid;
    v_account_id uuid;
    v_has_open_tasks boolean;
    v_open_task_count integer;
    v_can_override boolean;
    v_reasons text[];
BEGIN
    -- Get the user ID (default to current user if not provided)
    v_user_id := COALESCE(p_user_id, auth.uid());

    -- Get the invoice's account_id
    SELECT account_id INTO v_account_id
    FROM public.invoices
    WHERE id = p_invoice_id;

    IF v_account_id IS NULL THEN
        RETURN QUERY SELECT true, 0, false, ARRAY['Invoice not found']::text[];
        RETURN;
    END IF;

    -- Check for open tasks
    SELECT public.has_open_tasks(p_invoice_id) INTO v_has_open_tasks;
    SELECT public.get_open_task_count(p_invoice_id) INTO v_open_task_count;

    -- Initialize reasons array
    v_reasons := ARRAY[]::text[];

    IF v_has_open_tasks THEN
        v_reasons := array_append(v_reasons, format('%s open task(s) require resolution', v_open_task_count));
    END IF;

    -- Check if user can override (has invoices.admin permission or is account owner)
    v_can_override := (
        public.has_permission(v_user_id, v_account_id, 'invoices.admin'::public.app_permissions)
        OR public.is_account_owner(v_account_id)
    );

    RETURN QUERY SELECT
        v_has_open_tasks AS blocked,
        v_open_task_count AS open_task_count,
        v_can_override AS can_override,
        v_reasons AS reasons;
END;
$$;

COMMENT ON FUNCTION public.check_approval_blocking_with_tasks(uuid, uuid) IS 'Check if invoice approval is blocked by open tasks with override capability check';

GRANT EXECUTE ON FUNCTION public.check_approval_blocking_with_tasks(uuid, uuid) TO authenticated, service_role;
