-- 1. Check the problematic account details
SELECT 
  a.id,
  a.name,
  a.account_type,
  a.created_at as account_created
FROM accounts a
WHERE a.id = '60eb87e4-bcac-484f-8b2a-5115bfb1d8bd';

-- 2. Check all billing cycles for this specific account
SELECT 
  bc.id,
  bc.period_start,
  bc.period_end,
  bc.base_amount,
  bc.status,
  bc.subscription_id,
  bc.created_at,
  pt.display_name as tier_name
FROM billing_cycles bc
LEFT JOIN pricing_tiers pt ON bc.pricing_tier_id = pt.id
WHERE bc.account_id = '60eb87e4-bcac-484f-8b2a-5115bfb1d8bd'
ORDER BY bc.created_at;

-- 3. Check subscription requests for this account
SELECT 
  sr.id,
  sr.status,
  sr.pricing_tier_id,
  sr.plan_interval,
  sr.subscription_id,
  sr.created_at,
  sr.reviewed_at,
  pt.display_name as tier_name
FROM subscription_requests sr
LEFT JOIN pricing_tiers pt ON sr.pricing_tier_id = pt.id
WHERE sr.account_id = '60eb87e4-bcac-484f-8b2a-5115bfb1d8bd'
ORDER BY sr.created_at DESC;

-- 4. Check if this account was created from an application
SELECT 
  saa.id as application_id,
  saa.company_name,
  saa.selected_tier_id,
  saa.billing_cycle,
  saa.application_status,
  saa.application_data->>'created_account_id' as created_account_id,
  saa.updated_at as application_updated
FROM shipper_account_applications saa
WHERE saa.application_data->>'created_account_id' = '60eb87e4-bcac-484f-8b2a-5115bfb1d8bd'
   OR saa.company_name IN (
     SELECT name FROM accounts WHERE id = '60eb87e4-bcac-484f-8b2a-5115bfb1d8bd'
   );