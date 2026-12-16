-- Debug script to check partner relationship and understand 404 issue
-- Run this to check if the partner relationship exists and what might be causing the 404

-- Check if the partner relationship exists
SELECT 
    pr.id,
    pr.primary_lsp_account_id,
    pr.partner_user_id,
    pr.status,
    pr.partner_code,
    a.name as lsp_account_name,
    a.slug as lsp_account_slug,
    au.email as partner_email,
    au.raw_user_meta_data->>'name' as partner_name
FROM partner_relationships pr
LEFT JOIN accounts a ON a.id = pr.primary_lsp_account_id
LEFT JOIN auth.users au ON au.id = pr.partner_user_id
WHERE pr.id = '10fee04d-7f64-4074-b1f6-78438f56dbb1';

-- Check if there are any partner relationships at all
SELECT 
    pr.id,
    pr.primary_lsp_account_id,
    pr.partner_user_id,
    pr.status,
    a.name as lsp_account_name,
    a.slug as lsp_account_slug
FROM partner_relationships pr
LEFT JOIN accounts a ON a.id = pr.primary_lsp_account_id
LIMIT 10;

-- Check if the LSP account exists
SELECT 
    id,
    name,
    slug,
    account_type
FROM accounts 
WHERE slug = 'abc-logistics';

-- Check if there are any accounts with 'abc' in the slug
SELECT 
    id,
    name,
    slug,
    account_type
FROM accounts 
WHERE slug LIKE '%abc%' OR name LIKE '%abc%';

-- Check partner relationships for any LSP account
SELECT 
    pr.id,
    pr.primary_lsp_account_id,
    pr.partner_user_id,
    pr.status,
    a.name as lsp_account_name,
    a.slug as lsp_account_slug
FROM partner_relationships pr
LEFT JOIN accounts a ON a.id = pr.primary_lsp_account_id
WHERE a.account_type = 'lsp'
LIMIT 10;
