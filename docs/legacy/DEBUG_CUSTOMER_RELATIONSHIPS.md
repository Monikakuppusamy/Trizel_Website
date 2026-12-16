# Debug Customer Relationships Issue

## Problem
Newly invited customers are not showing up in the rate card approval dropdown. The `lsp_customers_view` is not showing recently invited customers.

## Existing Implementation
1. **customer_invitations** table stores invitation records
2. **Trigger**: `on_customer_team_member_added` should create customer_relationships when customer accepts
3. **View**: `lsp_customers_view` shows customers for the dropdown

## Debug Queries

### 1. Check if customer invitations exist
```sql
SELECT 
    ci.*,
    a.name as lsp_name,
    a.slug as lsp_slug
FROM customer_invitations ci
JOIN accounts a ON a.id = ci.lsp_account_id
WHERE ci.status = 'pending'
ORDER BY ci.created_at DESC;
```

### 2. Check team members with customer role
```sql
SELECT 
    am.*,
    u.email as user_email,
    a.name as account_name,
    a.slug as account_slug,
    pa.id as personal_account_id,
    pa.name as personal_account_name
FROM accounts_memberships am
JOIN auth.users u ON u.id = am.user_id
JOIN accounts a ON a.id = am.account_id
LEFT JOIN accounts pa ON pa.primary_owner_user_id = am.user_id AND pa.is_personal_account = true
WHERE am.account_role = 'customer'
ORDER BY am.created_at DESC;
```

### 3. Check existing customer relationships
```sql
SELECT 
    cr.*,
    la.name as lsp_name,
    ca.name as customer_name
FROM customer_relationships cr
JOIN accounts la ON la.id = cr.lsp_account_id
JOIN accounts ca ON ca.id = cr.customer_account_id
ORDER BY cr.created_at DESC;
```

### 4. Debug why trigger might be failing
```sql
-- Find customer members without relationships
SELECT 
    am.user_id,
    am.account_id as lsp_account_id,
    u.email,
    a.name as lsp_name,
    pa.id as customer_account_id,
    ci.id as invitation_id,
    ci.status as invitation_status,
    CASE 
        WHEN pa.id IS NULL THEN 'No personal account'
        WHEN ci.id IS NULL THEN 'No invitation found'
        WHEN ci.status != 'pending' THEN 'Invitation not pending'
        ELSE 'Unknown issue'
    END as issue
FROM accounts_memberships am
JOIN auth.users u ON u.id = am.user_id
JOIN accounts a ON a.id = am.account_id
LEFT JOIN accounts pa ON pa.primary_owner_user_id = am.user_id AND pa.is_personal_account = true
LEFT JOIN customer_invitations ci ON ci.lsp_account_id = am.account_id AND ci.customer_email = u.email
WHERE am.account_role = 'customer'
AND NOT EXISTS (
    SELECT 1 FROM customer_relationships cr
    WHERE cr.lsp_account_id = am.account_id
    AND cr.customer_account_id = pa.id
);
```

## Potential Issues

1. **Email Mismatch**: The trigger looks for `v_customer_account.email` but the account email might be different from the user email
2. **No Personal Account**: Customer might not have a personal account when they accept the invitation
3. **Invitation Status**: The invitation might not be in 'pending' status when the trigger runs

## Fix Approach

The trigger currently does:
```sql
-- Check if there's a pending customer invitation for this email
SELECT ci.* INTO v_customer_invitation
FROM public.customer_invitations ci
WHERE ci.lsp_account_id = NEW.account_id
AND ci.customer_email = v_customer_account.email  -- THIS MIGHT BE THE ISSUE
AND ci.status = 'pending'
```

Should probably be:
```sql
-- Get user email from auth.users
SELECT email INTO v_user_email
FROM auth.users
WHERE id = NEW.user_id;

-- Then check invitation with user email
SELECT ci.* INTO v_customer_invitation
FROM public.customer_invitations ci
WHERE ci.lsp_account_id = NEW.account_id
AND ci.customer_email = v_user_email  -- Use user email instead
AND ci.status = 'pending'
```