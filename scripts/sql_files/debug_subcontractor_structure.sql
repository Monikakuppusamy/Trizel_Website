-- Check the structure of existing subcontractor tables
SELECT 
    column_name,
    data_type,
    is_nullable
FROM information_schema.columns
WHERE table_schema = 'public' 
    AND table_name = 'subcontractor_relationships'
ORDER BY ordinal_position;