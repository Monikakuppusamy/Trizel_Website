-- Create a function to check if an account has access to features based on subscription status
CREATE OR REPLACE FUNCTION public.check_subscription_access(target_account_id uuid)
RETURNS TABLE (
  has_access boolean,
  subscription_status text,
  message text
)
LANGUAGE plpgsql
STABLE
AS $$
DECLARE
  v_subscription record;
  v_request record;
BEGIN
  -- First check for active subscriptions
  SELECT 
    status, 
    active 
  INTO v_subscription
  FROM public.subscriptions
  WHERE account_id = target_account_id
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
    status,
    activated_at
  INTO v_request
  FROM public.subscription_requests
  WHERE account_id = target_account_id
  ORDER BY created_at DESC
  LIMIT 1;

  -- If request exists, check its status
  IF v_request IS NOT NULL THEN
    IF v_request.status = 'approved' AND v_request.activated_at IS NULL THEN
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
$$;

-- Create a function to check if a feature should be restricted
CREATE OR REPLACE FUNCTION public.is_feature_restricted(
  target_account_id uuid,
  feature_name text DEFAULT NULL
)
RETURNS boolean
LANGUAGE sql
STABLE
AS $$
  SELECT NOT (
    SELECT has_access 
    FROM public.check_subscription_access(target_account_id)
  );
$$;

-- We'll add RLS policy updates in a separate migration after verifying table structures

-- Grant permissions
GRANT EXECUTE ON FUNCTION public.check_subscription_access(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_feature_restricted(uuid, text) TO authenticated;

-- Add comments
COMMENT ON FUNCTION public.check_subscription_access(uuid) IS 'Checks if an account has access to features based on subscription status';
COMMENT ON FUNCTION public.is_feature_restricted(uuid, text) IS 'Returns true if features should be restricted for the account due to subscription status';