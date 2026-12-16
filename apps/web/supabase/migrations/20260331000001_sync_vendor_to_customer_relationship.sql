-- =====================================================
-- SYNC VENDOR RELATIONSHIPS TO CUSTOMER RELATIONSHIPS
-- When a shipper creates a vendor_relationship with an LSP,
-- automatically create a corresponding customer_relationship
-- so the shipper appears in the LSP's customer dropdown.
-- =====================================================

-- Trigger function: auto-create customer_relationship on vendor_relationship insert
CREATE OR REPLACE FUNCTION kit.sync_vendor_to_customer_relationship()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_shipper_account record;
    v_customer_code text;
    v_lsp_account_type text;
BEGIN
    RAISE LOG '[sync_vendor_to_customer] New vendor_relationship created: shipper=%, vendor=%',
        NEW.shipper_account_id, NEW.vendor_account_id;

    -- Only proceed if the vendor account is an LSP (team account with account_type = 'lsp')
    SELECT account_type INTO v_lsp_account_type
    FROM public.accounts
    WHERE id = NEW.vendor_account_id
    AND is_personal_account = false;

    IF v_lsp_account_type IS NULL OR v_lsp_account_type != 'lsp' THEN
        RAISE LOG '[sync_vendor_to_customer] vendor_account_id % is not an LSP team account (type=%); skipping',
            NEW.vendor_account_id, COALESCE(v_lsp_account_type, 'NULL');
        RETURN NEW;
    END IF;

    -- Check if a customer_relationship already exists for this pair
    IF EXISTS (
        SELECT 1
        FROM public.customer_relationships
        WHERE lsp_account_id = NEW.vendor_account_id
        AND customer_account_id = NEW.shipper_account_id
    ) THEN
        RAISE LOG '[sync_vendor_to_customer] customer_relationship already exists for lsp=% customer=%; updating status to active',
            NEW.vendor_account_id, NEW.shipper_account_id;

        -- Reactivate if it was previously deactivated
        UPDATE public.customer_relationships
        SET customer_status = 'active',
            updated_at = now()
        WHERE lsp_account_id = NEW.vendor_account_id
        AND customer_account_id = NEW.shipper_account_id
        AND customer_status != 'active';

        RETURN NEW;
    END IF;

    -- Get shipper account details (name and email)
    SELECT name, email
    INTO v_shipper_account
    FROM public.accounts
    WHERE id = NEW.shipper_account_id;

    IF v_shipper_account IS NULL THEN
        RAISE LOG '[sync_vendor_to_customer] Could not find shipper account %', NEW.shipper_account_id;
        RETURN NEW;
    END IF;

    -- Generate a customer code for this LSP
    v_customer_code := public.generate_customer_code(NEW.vendor_account_id);

    RAISE LOG '[sync_vendor_to_customer] Creating customer_relationship: lsp=%, customer=%, name=%, code=%',
        NEW.vendor_account_id, NEW.shipper_account_id, v_shipper_account.name, v_customer_code;

    -- Insert the customer relationship
    INSERT INTO public.customer_relationships (
        lsp_account_id,
        customer_account_id,
        customer_name,
        customer_code,
        customer_status,
        primary_contact_email,
        customer_data,
        created_by
    ) VALUES (
        NEW.vendor_account_id,
        NEW.shipper_account_id,
        v_shipper_account.name,
        v_customer_code,
        'active',
        v_shipper_account.email,
        jsonb_build_object(
            'source', 'vendor_relationship_sync',
            'vendor_relationship_id', NEW.id,
            'synced_at', now()
        ),
        NEW.created_by
    )
    ON CONFLICT (lsp_account_id, customer_account_id)
    DO UPDATE SET
        customer_status = 'active',
        updated_at = now();

    RAISE LOG '[sync_vendor_to_customer] Successfully created customer_relationship for lsp=% customer=%',
        NEW.vendor_account_id, NEW.shipper_account_id;

    RETURN NEW;
END;
$$;

-- Create the trigger on vendor_relationships
DROP TRIGGER IF EXISTS sync_vendor_to_customer_on_insert ON public.vendor_relationships;

CREATE TRIGGER sync_vendor_to_customer_on_insert
    AFTER INSERT ON public.vendor_relationships
    FOR EACH ROW
    EXECUTE FUNCTION kit.sync_vendor_to_customer_relationship();

-- Comment
COMMENT ON FUNCTION kit.sync_vendor_to_customer_relationship() IS
    'Automatically creates a customer_relationship record when a vendor_relationship is created, so the shipper appears in the LSP customer dropdown';
