-- Test the exact query with authentication context
-- Run this to verify the data is accessible

-- First, check if you're authenticated
SELECT auth.uid() as current_user_id;

-- Then test the exact query
SELECT 
  id, 
  charge_code, 
  charge_name, 
  segment, 
  category, 
  sub_category,
  is_active
FROM public.charge_codes 
WHERE is_active = true
ORDER BY charge_code
LIMIT 5;

-- Also check total count
SELECT COUNT(*) as total_active_charge_codes
FROM public.charge_codes 
WHERE is_active = true;
