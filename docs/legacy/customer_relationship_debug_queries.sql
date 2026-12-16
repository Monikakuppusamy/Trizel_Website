-- Debug Queries for Customer Relationship Issue
-- Run these queries to understand why customers aren't showing in dropdown

-- 1. Check all pending customer invitations
SELECT 
    ci.id,
    ci.lsp_account_id,
    ci.customer_email,
    ci.customer_name,
    ci.status,
    ci.created_at,
    a.name as lsp_name,
    a.slug as lsp_slug
FROM customer_invitations ci
JOIN accounts a ON a.id = ci.lsp_account_id
ORDER BY ci.created_at DESC
LIMIT 10;

-- 2. Check all team members with customer role
SELECT 
    am.user_id,
    am.account_id,
    am.account_role,
    am.created_at as membership_created,
    u.email as user_email,
    a.name as lsp_account_name,
    a.slug as lsp_account_slug,
    pa.id as personal_account_id,
    pa.name as personal_account_name,
    pa.email as personal_account_email
FROM accounts_memberships am
JOIN auth.users u ON u.id = am.user_id
JOIN accounts a ON a.id = am.account_id
LEFT JOIN accounts pa ON pa.primary_owner_user_id = am.user_id AND pa.is_personal_account = true
WHERE am.account_role = 'customer'
ORDER BY am.created_at DESC
LIMIT 10;

-- 3. Check existing customer relationships
SELECT 
    cr.id,
    cr.lsp_account_id,
    cr.customer_account_id,
    cr.customer_name,
    cr.customer_status,
    cr.created_at,
    la.name as lsp_name,
    ca.name as customer_account_name,
    ca.email as customer_account_email
FROM customer_relationships cr
JOIN accounts la ON la.id = cr.lsp_account_id
JOIN accounts ca ON ca.id = cr.customer_account_id
ORDER BY cr.created_at DESC
LIMIT 10;

-- 4. Find customer members WITHOUT relationships (this is the key query)
SELECT 
    am.user_id,
    am.account_id as lsp_account_id,
    am.created_at as membership_created,
    u.email as user_email,
    a.name as lsp_name,
    pa.id as customer_account_id,
    pa.email as account_email,
    ci.id as invitation_id,
    ci.status as invitation_status,
    ci.customer_email as invitation_email,
    CASE 
        WHEN pa.id IS NULL THEN 'No personal account created'
        WHEN ci.id IS NULL THEN 'No invitation record found'
        WHEN ci.status != 'pending' THEN 'Invitation status: ' || ci.status
        WHEN ci.customer_email != u.email THEN 'Email mismatch: user=' || u.email || ', invite=' || ci.customer_email
        WHEN ci.customer_email != pa.email THEN 'Account email mismatch: account=' || pa.email || ', invite=' || ci.customer_email
        ELSE 'Unknown issue'
    END as issue_reason
FROM accounts_memberships am
JOIN auth.users u ON u.id = am.user_id
JOIN accounts a ON a.id = am.account_id
LEFT JOIN accounts pa ON pa.primary_owner_user_id = am.user_id AND pa.is_personal_account = true
LEFT JOIN customer_invitations ci ON ci.lsp_account_id = am.account_id 
    AND (ci.customer_email = u.email OR ci.customer_email = pa.email)
WHERE am.account_role = 'customer'
AND NOT EXISTS (
    SELECT 1 FROM customer_relationships cr
    WHERE cr.lsp_account_id = am.account_id
    AND cr.customer_account_id = pa.id
)
ORDER BY am.created_at DESC;

-- 5. Check what the lsp_customers_view is returning for a specific LSP
-- Replace 'YOUR_LSP_ACCOUNT_ID' with an actual LSP account ID
SELECT 
    customer_account_id,
    customer_name,
    account_slug,
    customer_status
FROM lsp_customers_view
WHERE lsp_account_id = 'YOUR_LSP_ACCOUNT_ID'
ORDER BY customer_name;

-- 6. Check if there are any team invitations that might be related
SELECT 
    i.id,
    i.account_id,
    i.email,
    i.created_at,
    i.expires_at,
    a.name as account_name,
    a.account_type
FROM invitations i
JOIN accounts a ON a.id = i.account_id
WHERE i.email IN (
    SELECT customer_email FROM customer_invitations WHERE status = 'pending'
)
ORDER BY i.created_at DESC
LIMIT 10;