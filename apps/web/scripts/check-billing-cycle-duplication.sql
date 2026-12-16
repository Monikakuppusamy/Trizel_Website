-- 1. Check all billing cycles for the account
SELECT 
  bc.id,
  bc.account_id,
  a.name as account_name,
  bc.pricing_tier_id,
  pt.display_name as tier_name,
  bc.billing_period,
  bc.period_start,
  bc.period_end,
  bc.status,
  bc.created_at,
  bc.created_by,
  bc.subscription_id
FROM billing_cycles bc
JOIN accounts a ON bc.account_id = a.id
LEFT JOIN pricing_tiers pt ON bc.pricing_tier_id = pt.id
WHERE a.name LIKE '%' -- Change this to filter by specific account
ORDER BY bc.created_at DESC;

-- 2. Check for the specific duplicate that's causing the error
SELECT 
  bc.*,
  a.name as account_name,
  'Duplicate Entry' as issue
FROM billing_cycles bc
JOIN accounts a ON bc.account_id = a.id
WHERE bc.account_id = '60eb87e4-bcac-484f-8b2a-5115bfb1d8bd'
AND bc.period_start = '2025-07-27'
AND bc.period_end = '2025-08-26';

-- 3. Check subscription requests for this account
SELECT 
  sr.id,
  sr.account_id,
  a.name as account_name,
  sr.pricing_tier_id,
  pt.display_name as tier_name,
  sr.status,
  sr.subscription_id,
  sr.created_at,
  sr.reviewed_at,
  sr.metadata
FROM subscription_requests sr
JOIN accounts a ON sr.account_id = a.id
LEFT JOIN pricing_tiers pt ON sr.pricing_tier_id = pt.id
WHERE a.name LIKE '%' -- Change this to filter
ORDER BY sr.created_at DESC;

-- 4. Check if billing cycle is created during account approval
-- Look for billing cycles created around the same time as account creation
SELECT 
  a.id as account_id,
  a.name,
  a.created_at as account_created,
  bc.id as billing_cycle_id,
  bc.created_at as billing_cycle_created,
  bc.period_start,
  bc.period_end,
  bc.status,
  CASE 
    WHEN bc.created_at IS NOT NULL AND 
         ABS(EXTRACT(EPOCH FROM (bc.created_at - a.created_at))) < 60 
    THEN 'Created with account approval'
    ELSE 'Created separately'
  END as creation_timing
FROM accounts a
LEFT JOIN billing_cycles bc ON a.id = bc.account_id
WHERE a.is_personal_account = false
AND a.account_type = 'shipper'
ORDER BY a.created_at DESC
LIMIT 10;

-- 5. Check the create account from application function
-- Let's see what's in the application data
SELECT 
  saa.id,
  saa.company_name,
  saa.selected_tier_id,
  saa.billing_cycle,
  saa.application_status,
  saa.application_data,
  a.id as created_account_id,
  a.name as created_account_name
FROM shipper_account_applications saa
LEFT JOIN accounts a ON a.name = saa.company_name AND a.account_type = 'shipper'
WHERE saa.application_status = 'approved'
ORDER BY saa.updated_at DESC;

-- 6. Check for any triggers that might create billing cycles
SELECT 
  tgname as trigger_name,
  tgrelid::regclass as table_name,
  tgenabled as enabled,
  proname as function_name
FROM pg_trigger t
JOIN pg_proc p ON t.tgfoid = p.oid
WHERE tgrelid IN ('public.accounts'::regclass, 'public.subscription_requests'::regclass, 'public.billing_cycles'::regclass)
OR proname LIKE '%billing%'
ORDER BY table_name, trigger_name;