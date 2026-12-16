-- Fix check_subscription_access function:
-- 1. Prefer active subscriptions when multiple exist (ORDER BY active DESC)
-- 2. Handle 'activated' status from subscription_requests as having access

CREATE OR REPLACE FUNCTION public.check_subscription_access(target_account_id uuid)
 RETURNS TABLE(has_access boolean, subscription_status text, message text)
 LANGUAGE plpgsql
 STABLE
 SET search_path = ''
AS $function$
DECLARE
  v_subscription record;
  v_request record;
BEGIN
  -- First check for active subscriptions
  -- Order by active DESC to prefer active subscriptions when multiple exist
  SELECT
    s.status,
    s.active
  INTO v_subscription
  FROM public.subscriptions s
  WHERE s.account_id = target_account_id
  ORDER BY s.active DESC, s.created_at DESC
  LIMIT 1;

  -- If there's an active subscription, grant access
  IF v_subscription.active = true THEN
    RETURN QUERY
    SELECT
      true::boolean as has_access,
      v_subscription.status::text as subscription_status,
      'Active subscription'::text as message;
    RETURN;
  END IF;

  -- Check for pending subscription requests
  SELECT
    sr.status,
    sr.activated_at
  INTO v_request
  FROM public.subscription_requests sr
  WHERE sr.account_id = target_account_id
  ORDER BY sr.created_at DESC
  LIMIT 1;

  -- If request exists, check its status
  IF v_request IS NOT NULL THEN
    -- Handle activated status: subscription was approved and activated
    IF v_request.status = 'activated' AND v_request.activated_at IS NOT NULL THEN
      RETURN QUERY
      SELECT
        true::boolean as has_access,
        'active'::text as subscription_status,
        'Active subscription'::text as message;
      RETURN;
    ELSIF v_request.status = 'approved' AND v_request.activated_at IS NULL THEN
      RETURN QUERY
      SELECT
        false::boolean as has_access,
        'pending_activation'::text as subscription_status,
        'Your subscription is approved but pending activation. Please complete payment to access all features.'::text as message;
      RETURN;
    ELSIF v_request.status = 'pending' THEN
      RETURN QUERY
      SELECT
        false::boolean as has_access,
        'pending_approval'::text as subscription_status,
        'Your subscription request is pending admin approval.'::text as message;
      RETURN;
    ELSIF v_request.status = 'rejected' THEN
      RETURN QUERY
      SELECT
        false::boolean as has_access,
        'rejected'::text as subscription_status,
        'Your subscription request was rejected. Please contact support.'::text as message;
      RETURN;
    END IF;
  END IF;

  -- No subscription or request found
  RETURN QUERY
  SELECT
    false::boolean as has_access,
    'none'::text as subscription_status,
    'No active subscription. Please subscribe to access all features.'::text as message;
END;
$function$;
