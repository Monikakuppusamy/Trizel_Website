-- Fix LSP rate card counting to include cards where LSP is the vendor
-- This addresses the issue where LSPs serving as vendors don't see their rate cards in billing

-- 1. Create an improved rate card tracking function that counts both owned and vendor cards for LSPs
CREATE OR REPLACE FUNCTION public.track_rate_card_usage_lsp()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_affected_accounts UUID[];
  v_account_id UUID;
  v_is_lsp BOOLEAN;
BEGIN
  -- Determine which accounts are affected by this change
  v_affected_accounts := ARRAY[]::UUID[];
  
  -- Always include the owner account
  IF NEW IS NOT NULL THEN
    v_affected_accounts := array_append(v_affected_accounts, NEW.account_id);
    -- If there's a vendor account and it's different from owner, include it
    IF NEW.vendor_account_id IS NOT NULL AND NEW.vendor_account_id != NEW.account_id THEN
      v_affected_accounts := array_append(v_affected_accounts, NEW.vendor_account_id);
    END IF;
  END IF;
  
  -- For updates/deletes, also check OLD record
  IF OLD IS NOT NULL THEN
    v_affected_accounts := array_append(v_affected_accounts, OLD.account_id);
    IF OLD.vendor_account_id IS NOT NULL AND OLD.vendor_account_id != OLD.account_id THEN
      v_affected_accounts := array_append(v_affected_accounts, OLD.vendor_account_id);
    END IF;
  END IF;
  
  -- Remove duplicates
  v_affected_accounts := ARRAY(SELECT DISTINCT unnest(v_affected_accounts));
  
  -- Track usage changes for each affected account
  FOREACH v_account_id IN ARRAY v_affected_accounts
  LOOP
    -- Check if this account is an LSP
    SELECT (account_type = 'lsp') INTO v_is_lsp
    FROM public.accounts
    WHERE id = v_account_id;
    
    -- Only track if it's an LSP account or the owner of the rate card
    IF v_is_lsp OR 
       (NEW IS NOT NULL AND NEW.account_id = v_account_id) OR 
       (OLD IS NOT NULL AND OLD.account_id = v_account_id) THEN
      
      -- Handle different trigger operations
      IF TG_OP = 'INSERT' THEN
        -- Only track if the new card is approved and active
        IF NEW.approval_status = 'approved' AND NEW.is_active = true THEN
          -- Track for owner or vendor (if LSP)
          IF NEW.account_id = v_account_id OR 
             (v_is_lsp AND NEW.vendor_account_id = v_account_id) THEN
            PERFORM track_usage(
              v_account_id,
              'rate_cards_active'::usage_metric_type,
              1,
              'count',
              jsonb_build_object(
                'rate_card_id', NEW.id,
                'rate_card_name', NEW.rate_card_name,
                'trigger_reason', 'rate_card_approved_and_active',
                'relationship', CASE 
                  WHEN NEW.account_id = v_account_id THEN 'owner'
                  ELSE 'vendor'
                END,
                'approval_status', NEW.approval_status
              )
            );
          END IF;
        END IF;
        
      ELSIF TG_OP = 'UPDATE' THEN
        -- Check if the card's active/approved status changed
        IF (OLD.approval_status = 'approved' AND OLD.is_active = true) != 
           (NEW.approval_status = 'approved' AND NEW.is_active = true) THEN
          
          -- Card was active and approved, now it's not
          IF OLD.approval_status = 'approved' AND OLD.is_active = true AND
             (NEW.approval_status != 'approved' OR NEW.is_active = false) THEN
            
            IF OLD.account_id = v_account_id OR 
               (v_is_lsp AND OLD.vendor_account_id = v_account_id) THEN
              PERFORM track_usage(
                v_account_id,
                'rate_cards_active'::usage_metric_type,
                -1,
                'count',
                jsonb_build_object(
                  'rate_card_id', NEW.id,
                  'rate_card_name', NEW.rate_card_name,
                  'trigger_reason', 'rate_card_deactivated_or_unapproved',
                  'relationship', CASE 
                    WHEN OLD.account_id = v_account_id THEN 'owner'
                    ELSE 'vendor'
                  END,
                  'approval_status', NEW.approval_status,
                  'is_active', NEW.is_active
                )
              );
            END IF;
            
          -- Card wasn't active/approved, now it is
          ELSIF (OLD.approval_status != 'approved' OR OLD.is_active = false) AND
                NEW.approval_status = 'approved' AND NEW.is_active = true THEN
            
            IF NEW.account_id = v_account_id OR 
               (v_is_lsp AND NEW.vendor_account_id = v_account_id) THEN
              PERFORM track_usage(
                v_account_id,
                'rate_cards_active'::usage_metric_type,
                1,
                'count',
                jsonb_build_object(
                  'rate_card_id', NEW.id,
                  'rate_card_name', NEW.rate_card_name,
                  'trigger_reason', 'rate_card_approved_and_active',
                  'relationship', CASE 
                    WHEN NEW.account_id = v_account_id THEN 'owner'
                    ELSE 'vendor'
                  END,
                  'approval_status', NEW.approval_status
                )
              );
            END IF;
          END IF;
        END IF;
        
      ELSIF TG_OP = 'DELETE' THEN
        -- Only track if the deleted card was active
        IF OLD.is_active = true AND OLD.approval_status = 'approved' THEN
          IF OLD.account_id = v_account_id OR 
             (v_is_lsp AND OLD.vendor_account_id = v_account_id) THEN
            PERFORM track_usage(
              v_account_id,
              'rate_cards_active'::usage_metric_type,
              -1,
              'count',
              jsonb_build_object(
                'rate_card_id', OLD.id,
                'rate_card_name', OLD.rate_card_name,
                'trigger_reason', 'rate_card_deleted',
                'relationship', CASE 
                  WHEN OLD.account_id = v_account_id THEN 'owner'
                  ELSE 'vendor'
                END,
                'approval_status', OLD.approval_status
              )
            );
          END IF;
        END IF;
      END IF;
    END IF;
  END LOOP;
  
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  ELSE
    RETURN NEW;
  END IF;
END;
$$;

-- 2. Replace existing triggers with the new LSP-aware function
DROP TRIGGER IF EXISTS track_rate_card_usage_trigger ON public.rate_cards;
DROP TRIGGER IF EXISTS track_rate_card_deletion_trigger ON public.rate_cards;

CREATE TRIGGER track_rate_card_usage_trigger
AFTER INSERT OR UPDATE OR DELETE ON public.rate_cards
FOR EACH ROW
EXECUTE FUNCTION track_rate_card_usage_lsp();

-- 3. Create function to recalculate LSP rate card usage
CREATE OR REPLACE FUNCTION public.recalculate_lsp_rate_card_usage(p_account_id UUID)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actual_count INTEGER;
  v_current_tracked DECIMAL;
  v_period_start DATE;
  v_period_end DATE;
  v_is_lsp BOOLEAN;
  v_account_type TEXT;
BEGIN
  -- Get current period
  v_period_start := date_trunc('month', CURRENT_DATE)::DATE;
  v_period_end := (date_trunc('month', CURRENT_DATE) + interval '1 month - 1 day')::DATE;
  
  -- Check if account is an LSP
  SELECT account_type INTO v_account_type
  FROM public.accounts
  WHERE id = p_account_id;
  
  v_is_lsp := (v_account_type = 'lsp');
  
  -- Count actual approved and active rate cards
  -- For LSPs, count both owned cards AND cards where they are the vendor
  IF v_is_lsp THEN
    SELECT COUNT(*)
    INTO v_actual_count
    FROM public.rate_cards
    WHERE (account_id = p_account_id OR vendor_account_id = p_account_id)
      AND approval_status = 'approved'
      AND is_active = true;
  ELSE
    -- For non-LSPs, only count owned cards
    SELECT COUNT(*)
    INTO v_actual_count
    FROM public.rate_cards
    WHERE account_id = p_account_id
      AND approval_status = 'approved'
      AND is_active = true;
  END IF;
  
  -- Get current tracked value
  SELECT COALESCE(SUM(quantity), 0)
  INTO v_current_tracked
  FROM public.usage_tracking
  WHERE account_id = p_account_id
    AND metric_type = 'rate_cards_active'
    AND period_start = v_period_start;
  
  -- If there's a mismatch, update to correct value
  IF v_current_tracked != v_actual_count THEN
    -- Delete existing tracking for this period
    DELETE FROM public.usage_tracking
    WHERE account_id = p_account_id
      AND metric_type = 'rate_cards_active'
      AND period_start = v_period_start;
    
    -- Insert correct value
    IF v_actual_count > 0 THEN
      INSERT INTO public.usage_tracking (
        account_id,
        metric_type,
        quantity,
        unit,
        period_start,
        period_end,
        metadata
      ) VALUES (
        p_account_id,
        'rate_cards_active',
        v_actual_count,
        'count',
        v_period_start,
        v_period_end,
        jsonb_build_object(
          'trigger_reason', 'recalculated_lsp',
          'account_type', v_account_type,
          'previous_value', v_current_tracked,
          'corrected_at', NOW()
        )
      );
    END IF;
    
    RAISE NOTICE 'Corrected rate_cards_active for % account %: was %, now %', 
                 v_account_type, p_account_id, v_current_tracked, v_actual_count;
  END IF;
END;
$$;

-- 4. Function to recalculate all LSP accounts
CREATE OR REPLACE FUNCTION public.recalculate_all_lsp_rate_card_usage()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_account RECORD;
  v_corrected_count INTEGER := 0;
BEGIN
  -- Focus on LSP accounts first
  FOR v_account IN 
    SELECT DISTINCT id, account_type, name
    FROM public.accounts
    WHERE account_type = 'lsp'
  LOOP
    PERFORM recalculate_lsp_rate_card_usage(v_account.id);
    v_corrected_count := v_corrected_count + 1;
    RAISE NOTICE 'Recalculated LSP account: % (%)', v_account.name, v_account.id;
  END LOOP;
  
  -- Also recalculate any shipper accounts that might have rate cards
  FOR v_account IN 
    SELECT DISTINCT a.id, a.account_type, a.name
    FROM public.accounts a
    INNER JOIN public.rate_cards rc ON rc.account_id = a.id
    WHERE a.account_type != 'lsp'
  LOOP
    PERFORM recalculate_lsp_rate_card_usage(v_account.id);
    v_corrected_count := v_corrected_count + 1;
  END LOOP;
  
  RAISE NOTICE 'Recalculated % accounts total', v_corrected_count;
END;
$$;

-- 5. Run the recalculation for all accounts
DO $$
BEGIN
  -- Recalculate for all accounts
  PERFORM public.recalculate_all_lsp_rate_card_usage();
  
  RAISE NOTICE 'LSP rate card usage tracking has been corrected to include vendor relationships';
END;
$$;

-- 6. Grant necessary permissions
GRANT EXECUTE ON FUNCTION public.track_rate_card_usage_lsp() TO authenticated;
GRANT EXECUTE ON FUNCTION public.recalculate_lsp_rate_card_usage(UUID) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.recalculate_all_lsp_rate_card_usage() TO service_role;

-- 7. Add helpful comments
COMMENT ON FUNCTION public.track_rate_card_usage_lsp() IS 
'Tracks rate card usage for billing, including LSP vendor relationships. For LSPs, counts both owned cards and cards where they are the vendor.';

COMMENT ON FUNCTION public.recalculate_lsp_rate_card_usage(UUID) IS 
'Recalculates rate card usage from actual data, handling LSP vendor relationships correctly';

COMMENT ON FUNCTION public.recalculate_all_lsp_rate_card_usage() IS 
'Recalculates rate card usage for all LSP accounts to correct vendor relationship tracking';