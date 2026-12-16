-- Fix: Handle customer_code unique constraint collisions in sync trigger
-- The generate_customer_code function can produce duplicate codes, causing
-- the sync_vendor_to_customer_relationship trigger to fail silently.
-- This adds a retry loop with random fallback codes.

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
    v_retry_count int := 0;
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
        RAISE LOG '[sync_vendor_to_customer] customer_relationship already exists; updating status to active';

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

    -- Try to insert with retries for customer_code unique constraint collisions
    LOOP
        v_retry_count := v_retry_count + 1;

        IF v_retry_count = 1 THEN
            v_customer_code := public.generate_customer_code(NEW.vendor_account_id);
        ELSE
            -- Generate a unique code with random suffix on retry
            v_customer_code := 'CUST-' || to_char(now(), 'MMDD') || '-' || substring(md5(random()::text) from 1 for 6);
        END IF;

        BEGIN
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
            );

            RAISE LOG '[sync_vendor_to_customer] Created customer_relationship: lsp=%, customer=%, code=%',
                NEW.vendor_account_id, NEW.shipper_account_id, v_customer_code;

            EXIT;

        EXCEPTION WHEN unique_violation THEN
            IF v_retry_count >= 5 THEN
                RAISE LOG '[sync_vendor_to_customer] Failed after 5 retries due to customer_code collisions';
                RETURN NEW;
            END IF;
            RAISE LOG '[sync_vendor_to_customer] customer_code collision on attempt %, retrying...', v_retry_count;
        END;
    END LOOP;

    RETURN NEW;

EXCEPTION WHEN OTHERS THEN
    RAISE LOG '[sync_vendor_to_customer] Unexpected error: % (SQLSTATE: %)', SQLERRM, SQLSTATE;
    RETURN NEW;
END;
$$;
