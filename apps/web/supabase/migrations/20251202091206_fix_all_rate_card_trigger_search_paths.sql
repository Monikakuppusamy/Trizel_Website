-- Fix all rate_card trigger functions to use proper schema-qualified table names
-- When a SECURITY DEFINER function with SET search_path = '' does an INSERT/UPDATE,
-- any triggers that fire inherit that empty search path.
-- This causes "relation does not exist" errors.

-- 1. Fix validate_rate_card_ownership - references rate_cards without public. prefix
CREATE OR REPLACE FUNCTION public.validate_rate_card_ownership()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $function$
DECLARE
    v_parent_card RECORD;
BEGIN
    -- Only check for versions (not original rate cards)
    IF NEW.parent_rate_card_id IS NOT NULL AND NEW.vendor_account_id IS NOT NULL THEN
        -- Get the parent card
        SELECT * INTO v_parent_card
        FROM public.rate_cards
        WHERE id = NEW.parent_rate_card_id;

        -- Ensure vendor_account_id is preserved from parent
        IF v_parent_card.vendor_account_id IS NOT NULL AND NEW.vendor_account_id != v_parent_card.vendor_account_id THEN
            NEW.vendor_account_id := v_parent_card.vendor_account_id;
            RAISE NOTICE 'Corrected vendor_account_id for version to match parent';
        END IF;
    END IF;

    RETURN NEW;
END;
$function$;

-- 2. Fix update_versioned_at - no schema qualification
CREATE OR REPLACE FUNCTION public.update_versioned_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $function$
BEGIN
  -- When a rate card is no longer the latest version, set versioned_at
  IF OLD.is_latest_version = true AND NEW.is_latest_version = false THEN
    NEW.versioned_at = NOW();
  END IF;
  RETURN NEW;
END;
$function$;

-- 3. Fix deactivate_versions_after_approval
CREATE OR REPLACE FUNCTION public.deactivate_versions_after_approval()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $function$
BEGIN
    -- Only proceed if status changed to approved
    IF NEW.approval_status = 'approved' AND OLD.approval_status != 'approved' THEN
        -- If this is a version (has parent_rate_card_id)
        IF NEW.parent_rate_card_id IS NOT NULL THEN
            -- Deactivate all other versions of the same parent
            UPDATE public.rate_cards
            SET is_active = false
            WHERE (parent_rate_card_id = NEW.parent_rate_card_id
                   OR id = NEW.parent_rate_card_id)
            AND id != NEW.id;

            -- Ensure the newly approved version is active
            NEW.is_active := true;
        END IF;
    END IF;

    RETURN NEW;
END;
$function$;

-- 4. Fix dismiss_rate_card_notifications
CREATE OR REPLACE FUNCTION public.dismiss_rate_card_notifications()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  -- When a rate card's approval status changes, dismiss related notifications
  IF TG_OP = 'UPDATE' AND OLD.approval_status != NEW.approval_status THEN
    -- Dismiss notifications for the rate card
    UPDATE public.notifications
    SET
      dismissed = true
    WHERE related_entity = 'rate_cards'
    AND related_entity_id = NEW.id
    AND dismissed = false;
  END IF;

  RETURN NEW;
END;
$function$;

-- 5. Fix notify_rate_card_approval
CREATE OR REPLACE FUNCTION public.notify_rate_card_approval()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  -- Notify the rate card creator when their rate card is approved/rejected
  IF NEW.approval_status IN ('approved', 'rejected') AND OLD.approval_status = 'pending_approval' THEN
    INSERT INTO public.notifications (
      user_id,
      account_id,
      type,
      channel,
      title,
      body,
      link,
      related_entity,
      related_entity_id
    )
    VALUES (
      NEW.created_by,
      NEW.account_id,
      'approval_response'::public.notification_type,
      'in_app'::public.notification_channel,
      CASE
        WHEN NEW.approval_status = 'approved' THEN 'Rate Card Approved'
        ELSE 'Rate Card Rejected'
      END,
      format('Your rate card "%s" has been %s',
        NEW.rate_card_name,
        NEW.approval_status
      ),
      format('/home/%s/rate-cards/%s',
        (SELECT slug FROM public.accounts WHERE id = NEW.account_id),
        NEW.id
      ),
      'rate_cards',
      NEW.id
    );
  END IF;

  RETURN NEW;
END;
$function$;
