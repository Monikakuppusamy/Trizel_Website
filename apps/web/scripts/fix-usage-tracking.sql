-- Fix usage tracking for Malvin SCM account

-- 1. First, find the Malvin SCM account
SELECT id, name, account_type, is_personal_account 
FROM accounts 
WHERE name LIKE '%Malvin%';

-- 2. Check if it has a billing cycle
SELECT bc.*, pt.tier_name, pt.display_name
FROM billing_cycles bc
LEFT JOIN pricing_tiers pt ON pt.id = bc.pricing_tier_id
WHERE bc.account_id IN (
  SELECT id FROM accounts WHERE name LIKE '%Malvin%'
);

-- 3. If no billing cycle exists, create one (replace account_id and pricing_tier_id)
-- First get a suitable pricing tier
SELECT id, tier_name, display_name, account_type, monthly_price 
FROM pricing_tiers 
WHERE account_type = 'shipper'
ORDER BY monthly_price;

-- Then create billing cycle for Malvin SCM (uncomment and fill in the values)
/*
INSERT INTO billing_cycles (
  account_id,
  pricing_tier_id,
  billing_period,
  period_start,
  period_end,
  base_amount,
  status
) VALUES (
  'YOUR_MALVIN_ACCOUNT_ID_HERE'::uuid,  -- Replace with actual account ID
  'YOUR_PRICING_TIER_ID_HERE'::uuid,    -- Replace with actual pricing tier ID
  'monthly',
  date_trunc('month', CURRENT_DATE)::DATE,
  (date_trunc('month', CURRENT_DATE) + interval '1 month' - interval '1 day')::DATE,
  0,  -- or the monthly price from pricing tier
  'active'
);
*/

-- 4. Now test tracking usage (replace account_id)
DO $$
DECLARE
  v_account_id UUID;
  v_result TEXT;
BEGIN
  -- Get Malvin SCM account ID
  SELECT id INTO v_account_id 
  FROM accounts 
  WHERE name LIKE '%Malvin%' 
  LIMIT 1;
  
  IF v_account_id IS NULL THEN
    RAISE NOTICE 'Malvin SCM account not found';
  ELSE
    RAISE NOTICE 'Found account ID: %', v_account_id;
    
    -- Track some test usage
    PERFORM track_usage(
      v_account_id,
      'invoices_processed'::usage_metric_type,
      5,
      'count',
      '{"test": true}'::jsonb
    );
    
    PERFORM track_usage(
      v_account_id,
      'storage_gb'::usage_metric_type,
      2.5,
      'gb',
      '{"test": true}'::jsonb
    );
    
    PERFORM track_usage(
      v_account_id,
      'users_active'::usage_metric_type,
      3,
      'count',
      '{"test": true}'::jsonb
    );
    
    PERFORM track_usage(
      v_account_id,
      'rate_cards_active'::usage_metric_type,
      2,
      'count',
      '{"test": true}'::jsonb
    );
    
    RAISE NOTICE 'Usage tracked successfully';
  END IF;
END $$;

-- 5. Check the usage data
SELECT * FROM usage_tracking 
WHERE account_id IN (
  SELECT id FROM accounts WHERE name LIKE '%Malvin%'
)
ORDER BY created_at DESC;

-- 6. Check the usage summary
SELECT * FROM get_usage_summary(
  (SELECT id FROM accounts WHERE name LIKE '%Malvin%' LIMIT 1)
);

-- 7. If you need to see all billing cycles
SELECT 
  bc.*,
  a.name as account_name,
  pt.display_name as tier_name
FROM billing_cycles bc
JOIN accounts a ON a.id = bc.account_id
LEFT JOIN pricing_tiers pt ON pt.id = bc.pricing_tier_id
ORDER BY bc.created_at DESC;

-- 8. Check usage limits for the account's pricing tier
SELECT 
  ul.*,
  pt.display_name as tier_name
FROM usage_limits ul
JOIN pricing_tiers pt ON pt.id = ul.pricing_tier_id
WHERE ul.pricing_tier_id IN (
  SELECT pricing_tier_id 
  FROM billing_cycles 
  WHERE account_id IN (SELECT id FROM accounts WHERE name LIKE '%Malvin%')
    AND status = 'active'
);