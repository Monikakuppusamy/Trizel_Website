-- Create a test partner relationship for debugging
-- This script creates a test LSP account and partner relationship

-- First, create a test LSP account if it doesn't exist
INSERT INTO accounts (
    id,
    name,
    slug,
    account_type,
    created_at,
    updated_at
) VALUES (
    gen_random_uuid(),
    'ABC Logistics',
    'abc-logistics',
    'lsp',
    now(),
    now()
) ON CONFLICT (slug) DO NOTHING;

-- Get the LSP account ID
DO $$
DECLARE
    lsp_account_id uuid;
    test_user_id uuid;
    partner_relationship_id uuid;
BEGIN
    -- Get the LSP account ID
    SELECT id INTO lsp_account_id
    FROM accounts
    WHERE slug = 'abc-logistics';
    
    IF lsp_account_id IS NULL THEN
        RAISE NOTICE 'LSP account not found';
        RETURN;
    END IF;
    
    RAISE NOTICE 'LSP Account ID: %', lsp_account_id;
    
    -- Create a test user if needed (this would normally be done through auth)
    -- For testing, we'll use a dummy user ID
    test_user_id := '10fee04d-7f64-4074-b1f6-78438f56dbb1'::uuid;
    
    -- Create a partner relationship
    INSERT INTO partner_relationships (
        id,
        primary_lsp_account_id,
        partner_user_id,
        partner_code,
        status,
        markup_percentage,
        markup_type,
        created_at,
        updated_at
    ) VALUES (
        test_user_id, -- Using the same ID as the user for simplicity
        lsp_account_id,
        test_user_id,
        'PARTNER-001',
        'active',
        0.05,
        'percentage',
        now(),
        now()
    ) ON CONFLICT (id) DO UPDATE SET
        status = 'active',
        updated_at = now()
    RETURNING id INTO partner_relationship_id;
    
    RAISE NOTICE 'Partner Relationship ID: %', partner_relationship_id;
    
    -- Add the user as a team member with partner role
    INSERT INTO accounts_memberships (
        account_id,
        user_id,
        account_role,
        created_at,
        updated_at
    ) VALUES (
        lsp_account_id,
        test_user_id,
        'partner',
        now(),
        now()
    ) ON CONFLICT (account_id, user_id) DO UPDATE SET
        account_role = 'partner',
        updated_at = now();
    
    RAISE NOTICE 'Test partner relationship created successfully';
END $$;
