-- Add blurred validation view support for non-paying customers
-- This modifies existing invoice validation to provide limited visibility for free tier users

-- 1. Create function to check if account has active paid subscription
CREATE OR REPLACE FUNCTION public.has_paid_subscription(p_account_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_has_paid boolean;
BEGIN
  -- Check if account has active subscription with a paid tier
  SELECT EXISTS(
    SELECT 1
    FROM account_subscriptions sub
    JOIN pricing_tiers pt ON pt.id = sub.pricing_tier_id
    WHERE sub.account_id = p_account_id
      AND sub.status = 'active'
      AND pt.tier_name != 'Free'
      AND pt.monthly_price > 0
  ) INTO v_has_paid;
  
  RETURN v_has_paid;
END;
$$;

-- 2. Modify the existing get_validation_result function to check subscription
CREATE OR REPLACE FUNCTION public.get_validation_result_with_blur(
  p_invoice_id uuid,
  p_account_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_has_paid boolean;
  v_result jsonb;
  v_basic_result jsonb;
  v_validation_summary record;
BEGIN
  -- Check subscription status
  v_has_paid := public.has_paid_subscription(p_account_id);
  
  -- Get basic validation summary (always visible)
  SELECT 
    validation_status,
    total_discrepancies,
    total_savings_amount as total_savings,
    overall_confidence_score as confidence_score,
    validation_completed_at as last_validated,
    total_line_items,
    matched_line_items,
    unmatched_line_items
  INTO v_validation_summary
  FROM invoice_validation_results
  WHERE invoice_id = p_invoice_id
  ORDER BY created_at DESC
  LIMIT 1;
  
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;
  
  -- Build basic result that's always visible
  v_basic_result := jsonb_build_object(
    'validation_status', v_validation_summary.validation_status,
    'total_discrepancies', v_validation_summary.total_discrepancies,
    'total_line_items', v_validation_summary.total_line_items,
    'matched_line_items', v_validation_summary.matched_line_items,
    'unmatched_line_items', v_validation_summary.unmatched_line_items,
    'last_validated', v_validation_summary.last_validated,
    'has_paid_access', v_has_paid
  );
  
  IF v_has_paid THEN
    -- Full access for paid users - include all details
    SELECT 
      row_to_json(vr.*)::jsonb || jsonb_build_object(
        'line_item_validations', (
          SELECT jsonb_agg(
            row_to_json(liv.*)::jsonb || jsonb_build_object(
              'line_item', row_to_json(li.*),
              'matched_rate_card', row_to_json(rc.*)
            )
          )
          FROM line_item_validations liv
          LEFT JOIN invoice_line_items li ON li.id = liv.line_item_id
          LEFT JOIN rate_cards rc ON rc.id = liv.matched_rate_card_id
          WHERE liv.validation_result_id = vr.id
        ),
        'has_paid_access', true
      )
    INTO v_result
    FROM invoice_validation_results vr
    WHERE vr.invoice_id = p_invoice_id
    ORDER BY vr.created_at DESC
    LIMIT 1;
    
    RETURN v_result;
  ELSE
    -- Limited access for free users
    -- Show basic info but blur detailed line items
    SELECT jsonb_build_object(
      'id', vr.id,
      'invoice_id', vr.invoice_id,
      'validation_status', vr.validation_status,
      'total_discrepancies', v_validation_summary.total_discrepancies,
      'total_savings', CASE 
        WHEN v_validation_summary.total_discrepancies > 0 THEN 
          'Potential savings detected - upgrade to see amount'
        ELSE 
          v_validation_summary.total_savings
      END,
      'confidence_score', v_validation_summary.confidence_score,
      'has_paid_access', false,
      'preview_data', CASE 
        WHEN v_validation_summary.total_discrepancies > 0 THEN
          jsonb_build_object(
            'discrepancy_count', v_validation_summary.total_discrepancies,
            'has_savings', v_validation_summary.total_savings > 0,
            'message', format('%s discrepancies found. Upgrade to see detailed line-by-line analysis.', v_validation_summary.total_discrepancies)
          )
        ELSE NULL
      END,
      'line_item_validations', CASE
        WHEN v_validation_summary.total_discrepancies > 0 THEN
          jsonb_build_array(
            jsonb_build_object(
              'message', 'Line item details available with paid subscription',
              'total_items', v_validation_summary.total_line_items,
              'items_with_issues', v_validation_summary.total_discrepancies
            )
          )
        ELSE 
          -- Show basic success for passed validations
          jsonb_build_array()
      END,
      'upgrade_benefits', jsonb_build_array(
        'See line-by-line validation results',
        'Access exact discrepancy amounts',
        'Get rate card matching details',
        'Download detailed validation reports'
      )
    ) INTO v_result
    FROM invoice_validation_results vr
    WHERE vr.invoice_id = p_invoice_id
    ORDER BY vr.created_at DESC
    LIMIT 1;
    
    RETURN v_result;
  END IF;
END;
$$;

-- 3. Create a wrapper function for the validation summary with blur
CREATE OR REPLACE FUNCTION public.get_validation_summary_with_blur(
  p_invoice_id uuid,
  p_account_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_has_paid boolean;
  v_summary record;
  v_result jsonb;
BEGIN
  -- Check subscription status
  v_has_paid := public.has_paid_subscription(p_account_id);
  
  -- Get validation summary
  SELECT 
    validation_status,
    total_discrepancies,
    total_savings_amount as total_savings,
    overall_confidence_score as confidence_score,
    validation_completed_at as last_validated,
    total_line_items,
    matched_line_items,
    unmatched_line_items
  INTO v_summary
  FROM invoice_validation_results
  WHERE invoice_id = p_invoice_id
  ORDER BY created_at DESC
  LIMIT 1;
  
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;
  
  IF v_has_paid THEN
    -- Full access for paid users
    v_result := row_to_json(v_summary)::jsonb || jsonb_build_object('has_paid_access', true);
  ELSE
    -- Limited access for free users
    v_result := jsonb_build_object(
      'validation_status', v_summary.validation_status,
      'total_discrepancies', v_summary.total_discrepancies,
      'total_savings', CASE 
        WHEN v_summary.total_discrepancies > 0 THEN NULL
        ELSE v_summary.total_savings
      END,
      'confidence_score', CASE
        WHEN v_summary.validation_status = 'completed' THEN v_summary.confidence_score
        ELSE NULL
      END,
      'last_validated', v_summary.last_validated,
      'total_line_items', v_summary.total_line_items,
      'matched_line_items', CASE
        WHEN v_summary.validation_status = 'completed' THEN v_summary.matched_line_items
        ELSE NULL
      END,
      'unmatched_line_items', CASE
        WHEN v_summary.validation_status = 'completed' THEN v_summary.unmatched_line_items  
        ELSE NULL
      END,
      'has_paid_access', false,
      'blur_message', CASE
        WHEN v_summary.total_discrepancies > 0 THEN
          'Discrepancies detected! Upgrade to see detailed savings and line-by-line analysis.'
        ELSE NULL
      END
    );
  END IF;
  
  RETURN v_result;
END;
$$;

-- 4. Create view for aggregated validation metrics with blur
CREATE OR REPLACE VIEW public.account_validation_metrics AS
WITH subscription_status AS (
  SELECT 
    a.id as account_id,
    public.has_paid_subscription(a.id) as has_paid_access
  FROM accounts a
)
, validation_data AS (
  -- Get the latest validation result for each invoice
  SELECT DISTINCT ON (invoice_id)
    account_id,
    invoice_id,
    validation_status,
    total_discrepancies,
    total_savings_amount,
    overall_confidence_score,
    validation_completed_at
  FROM invoice_validation_results
  ORDER BY invoice_id, created_at DESC
)
SELECT 
  vd.account_id,
  ss.has_paid_access,
  COUNT(DISTINCT vd.invoice_id) as total_validations,
  COUNT(DISTINCT vd.invoice_id) FILTER (WHERE vd.validation_status = 'completed') as completed_validations,
  COUNT(DISTINCT vd.invoice_id) FILTER (WHERE vd.total_discrepancies > 0) as validations_with_issues,
  CASE 
    WHEN ss.has_paid_access THEN SUM(vd.total_savings_amount)
    ELSE NULL
  END as total_savings_found,
  CASE
    WHEN ss.has_paid_access THEN AVG(vd.overall_confidence_score)
    ELSE NULL
  END as average_confidence_score,
  CASE
    WHEN ss.has_paid_access THEN SUM(vd.total_discrepancies)
    ELSE NULL
  END as total_discrepancies_found,
  MAX(vd.validation_completed_at) as last_validation_date
FROM validation_data vd
JOIN subscription_status ss ON ss.account_id = vd.account_id
GROUP BY vd.account_id, ss.has_paid_access;

-- 5. Add helper function to check if specific validation details should be shown
CREATE OR REPLACE FUNCTION public.should_blur_validation_details(
  p_account_id uuid,
  p_validation_status text,
  p_discrepancy_count integer
)
RETURNS boolean
LANGUAGE plpgsql
STABLE
AS $$
DECLARE
  v_has_paid boolean;
BEGIN
  -- Check subscription
  v_has_paid := public.has_paid_subscription(p_account_id);
  
  -- Don't blur for paid users
  IF v_has_paid THEN
    RETURN false;
  END IF;
  
  -- Don't blur if validation passed with no issues
  IF p_validation_status = 'completed' AND COALESCE(p_discrepancy_count, 0) = 0 THEN
    RETURN false;
  END IF;
  
  -- Blur in all other cases for free users
  RETURN true;
END;
$$;

-- 6. Permissions
GRANT EXECUTE ON FUNCTION public.has_paid_subscription(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_validation_result_with_blur(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_validation_summary_with_blur(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.should_blur_validation_details(uuid, text, integer) TO authenticated;
GRANT SELECT ON public.account_validation_metrics TO authenticated;

-- 7. Create RLS policy for the metrics view
ALTER VIEW public.account_validation_metrics SET (security_invoker = true);

-- Comments
COMMENT ON FUNCTION public.has_paid_subscription IS 'Check if account has active paid subscription';
COMMENT ON FUNCTION public.get_validation_result_with_blur IS 'Get validation results with conditional blurring for free tier';
COMMENT ON FUNCTION public.get_validation_summary_with_blur IS 'Get validation summary with blur effect for free users';
COMMENT ON FUNCTION public.should_blur_validation_details IS 'Determine if validation details should be blurred';
COMMENT ON VIEW public.account_validation_metrics IS 'Account-level validation metrics with subscription-based access';