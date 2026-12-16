/*
 * Fix: queue_batch_validation, setup_email_ingestion, and update_lsp_banking_details
 * fail at runtime on remote because SECURITY DEFINER + SET search_path = '' means
 * bare ::app_permissions casts cannot resolve the type.
 * Fix: qualify with ::public.app_permissions.
 */

-- 1. public.queue_batch_validation — also fix search_path from 'public' to '' and qualify calls
CREATE OR REPLACE FUNCTION public.queue_batch_validation(
    p_account_id UUID,
    p_invoice_ids UUID[]
)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_queued INTEGER := 0;
    v_invoice_id UUID;
BEGIN
    -- Verify user has permission on the account
    IF NOT public.has_permission(auth.uid(), p_account_id, 'invoices.manage'::public.app_permissions) THEN
        RAISE EXCEPTION 'Insufficient permissions to queue validations';
    END IF;

    -- Queue validation for each invoice
    FOREACH v_invoice_id IN ARRAY p_invoice_ids
    LOOP
        -- Verify invoice belongs to account
        IF EXISTS (
            SELECT 1 FROM public.invoices
            WHERE id = v_invoice_id AND account_id = p_account_id
        ) THEN
            INSERT INTO public.invoice_validation_results (
                invoice_id,
                account_id,
                validation_status,
                validation_method,
                created_by
            ) VALUES (
                v_invoice_id,
                p_account_id,
                'pending',
                'manual',
                auth.uid()
            )
            ON CONFLICT (invoice_id) DO UPDATE
            SET
                validation_status = 'pending',
                validation_method = 'manual',
                updated_at = NOW(),
                updated_by = auth.uid();

            v_queued := v_queued + 1;
        END IF;
    END LOOP;

    RETURN v_queued;
END;
$$;

GRANT EXECUTE ON FUNCTION public.queue_batch_validation(UUID, UUID[]) TO authenticated;

-- 2. public.setup_email_ingestion — qualify bare ::app_permissions cast
CREATE OR REPLACE FUNCTION public.setup_email_ingestion(
    target_account_id uuid,
    base_email varchar default null
)
RETURNS varchar
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    account_slug varchar;
    email_address varchar;
BEGIN
    -- Verify user can manage email settings
    IF NOT (
        public.has_permission(auth.uid(), target_account_id, 'email_settings.manage'::public.app_permissions) OR
        public.is_account_owner(target_account_id)
    ) THEN
        RAISE EXCEPTION 'Access denied: insufficient permissions to manage email settings';
    END IF;

    -- Get account slug
    SELECT slug INTO account_slug
    FROM public.accounts
    WHERE id = target_account_id AND is_personal_account = false;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Account not found or is personal account';
    END IF;

    -- Generate email address
    IF base_email IS NULL THEN
        email_address := 'invoices+' || account_slug || '@trizel.ai';
    ELSE
        email_address := base_email;
    END IF;

    -- Insert or update email settings
    INSERT INTO public.email_settings (
        account_id,
        email_address,
        is_active,
        auto_process,
        created_by
    ) VALUES (
        target_account_id,
        email_address,
        true,
        true,
        auth.uid()
    )
    ON CONFLICT (account_id)
    DO UPDATE SET
        email_address = excluded.email_address,
        is_active = true,
        updated_by = auth.uid(),
        last_modified = current_timestamp;

    RETURN email_address;
END;
$$;

GRANT EXECUTE ON FUNCTION public.setup_email_ingestion(uuid, varchar) TO authenticated;

-- 3. public.update_lsp_banking_details — qualify bare ::app_permissions cast
CREATE OR REPLACE FUNCTION public.update_lsp_banking_details(
  p_account_id uuid,
  p_banking_details jsonb
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  -- Check if user has permission
  IF NOT public.has_permission(auth.uid(), p_account_id, 'settings.manage'::public.app_permissions) THEN
    RAISE EXCEPTION 'Unauthorized: You do not have permission to update banking details';
  END IF;

  -- Update with encrypted data
  UPDATE public.lsp_profiles
  SET
    banking_details = public.encrypt_banking_details(p_banking_details, p_account_id),
    last_modified = now(),
    updated_by = auth.uid()
  WHERE account_id = p_account_id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.update_lsp_banking_details(uuid, jsonb) TO authenticated;
