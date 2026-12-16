-- Check the structure of rate_card_customer_assignments table
SELECT 
    column_name, 
    data_type, 
    is_nullable,
    column_default
FROM information_schema.columns 
WHERE table_schema = 'public' 
AND table_name = 'rate_card_customer_assignments'
ORDER BY ordinal_position;