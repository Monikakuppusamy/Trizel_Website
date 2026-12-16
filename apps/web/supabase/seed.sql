-- =====================================================
-- TRIZEL AI - MAIN SEED DATA
-- =====================================================
-- This seed file creates auth users, personal accounts (via trigger),
-- team accounts, memberships, and MFA factors.
-- All passwords are: testingpassword
-- Password hash: $2a$10$gzxQw3vaVni8Ke9UVcn6ueWh674.6xImf6/yWYNc23BSeYdE9wmki

-- =====================================================
-- STABLE UUIDs (reproducible across reseeds)
-- =====================================================
-- Users:
--   admin@trizel.ai             = a1000000-0000-0000-0000-000000000001
--   shipper@trizel.ai           = a2000000-0000-0000-0000-000000000002
--   lsp@trizel.ai               = a3000000-0000-0000-0000-000000000003
--   vendor@trizel.ai            = a4000000-0000-0000-0000-000000000004
--   member@trizel.ai            = a5000000-0000-0000-0000-000000000005
--   lovisa@trizel.ai            = a6000000-0000-0000-0000-000000000006
--   sekologistics@trizel.ai     = a7000000-0000-0000-0000-000000000007
--   cimc@trizel.ai              = a8000000-0000-0000-0000-000000000008
--   dpworld@trizel.ai           = a9000000-0000-0000-0000-000000000009
--   yusen@trizel.ai             = aa000000-0000-0000-0000-00000000000a
--   test@trizel.ai              = 83D3DDC0-1A19-44D7-ACC1-4631A05D330F (existing)
--   superadmin@trizel.ai        = 8DF84965-3D90-42D6-B8C5-A1B8BF35C672 (existing)
--
-- Team Accounts:
--   ACME Logistics        = b1000000-0000-0000-0000-000000000001
--   Global Trade Co       = b2000000-0000-0000-0000-000000000002
--   Pacific Imports       = b3000000-0000-0000-0000-000000000003
--   Lovisa Corp           = b4000000-0000-0000-0000-000000000004
--   Seko Logistics        = b5000000-0000-0000-0000-000000000005
--   CIMC Logistics        = b6000000-0000-0000-0000-000000000006
--   DP World              = b7000000-0000-0000-0000-000000000007
--   Yusen Logistics       = b8000000-0000-0000-0000-000000000008

-- =====================================================
-- 1. AUTH USERS
-- =====================================================

INSERT INTO "auth"."users" (
    "instance_id", "id", "aud", "role", "email", "encrypted_password",
    "email_confirmed_at", "invited_at", "confirmation_token", "confirmation_sent_at",
    "recovery_token", "recovery_sent_at", "email_change_token_new", "email_change",
    "email_change_sent_at", "last_sign_in_at", "raw_app_meta_data", "raw_user_meta_data",
    "is_super_admin", "created_at", "updated_at", "phone", "phone_confirmed_at",
    "phone_change", "phone_change_token", "phone_change_sent_at",
    "email_change_token_current", "email_change_confirm_status", "banned_until",
    "reauthentication_token", "reauthentication_sent_at", "is_sso_user", "deleted_at", "is_anonymous"
) VALUES
    -- admin@trizel.ai (Super Admin with MFA)
    ('00000000-0000-0000-0000-000000000000', 'a1000000-0000-0000-0000-000000000001',
     'authenticated', 'authenticated', 'admin@trizel.ai',
     '$2a$10$gzxQw3vaVni8Ke9UVcn6ueWh674.6xImf6/yWYNc23BSeYdE9wmki',
     NOW(), NULL, '', NOW(), '', NULL, '', '', NULL, NOW(),
     '{"provider": "email", "providers": ["email"], "role": "super-admin"}',
     '{"sub": "a1000000-0000-0000-0000-000000000001", "name": "Admin User", "email": "admin@trizel.ai", "email_verified": true, "phone_verified": false}',
     NULL, NOW(), NOW(), NULL, NULL, '', '', NULL, '', 0, NULL, '', NULL, false, NULL, false),

    -- shipper@trizel.ai (Shipper Owner)
    ('00000000-0000-0000-0000-000000000000', 'a2000000-0000-0000-0000-000000000002',
     'authenticated', 'authenticated', 'shipper@trizel.ai',
     '$2a$10$gzxQw3vaVni8Ke9UVcn6ueWh674.6xImf6/yWYNc23BSeYdE9wmki',
     NOW(), NULL, '', NOW(), '', NULL, '', '', NULL, NOW(),
     '{"provider": "email", "providers": ["email"]}',
     '{"sub": "a2000000-0000-0000-0000-000000000002", "name": "Shipper User", "email": "shipper@trizel.ai", "email_verified": true, "phone_verified": false}',
     NULL, NOW(), NOW(), NULL, NULL, '', '', NULL, '', 0, NULL, '', NULL, false, NULL, false),

    -- lsp@trizel.ai (LSP Owner)
    ('00000000-0000-0000-0000-000000000000', 'a3000000-0000-0000-0000-000000000003',
     'authenticated', 'authenticated', 'lsp@trizel.ai',
     '$2a$10$gzxQw3vaVni8Ke9UVcn6ueWh674.6xImf6/yWYNc23BSeYdE9wmki',
     NOW(), NULL, '', NOW(), '', NULL, '', '', NULL, NOW(),
     '{"provider": "email", "providers": ["email"]}',
     '{"sub": "a3000000-0000-0000-0000-000000000003", "name": "LSP User", "email": "lsp@trizel.ai", "email_verified": true, "phone_verified": false}',
     NULL, NOW(), NOW(), NULL, NULL, '', '', NULL, '', 0, NULL, '', NULL, false, NULL, false),

    -- vendor@trizel.ai (Vendor user)
    ('00000000-0000-0000-0000-000000000000', 'a4000000-0000-0000-0000-000000000004',
     'authenticated', 'authenticated', 'vendor@trizel.ai',
     '$2a$10$gzxQw3vaVni8Ke9UVcn6ueWh674.6xImf6/yWYNc23BSeYdE9wmki',
     NOW(), NULL, '', NOW(), '', NULL, '', '', NULL, NOW(),
     '{"provider": "email", "providers": ["email"]}',
     '{"sub": "a4000000-0000-0000-0000-000000000004", "name": "Vendor User", "email": "vendor@trizel.ai", "email_verified": true, "phone_verified": false}',
     NULL, NOW(), NOW(), NULL, NULL, '', '', NULL, '', 0, NULL, '', NULL, false, NULL, false),

    -- member@trizel.ai (Team Member)
    ('00000000-0000-0000-0000-000000000000', 'a5000000-0000-0000-0000-000000000005',
     'authenticated', 'authenticated', 'member@trizel.ai',
     '$2a$10$gzxQw3vaVni8Ke9UVcn6ueWh674.6xImf6/yWYNc23BSeYdE9wmki',
     NOW(), NULL, '', NOW(), '', NULL, '', '', NULL, NOW(),
     '{"provider": "email", "providers": ["email"]}',
     '{"sub": "a5000000-0000-0000-0000-000000000005", "name": "Member User", "email": "member@trizel.ai", "email_verified": true, "phone_verified": false}',
     NULL, NOW(), NOW(), NULL, NULL, '', '', NULL, '', 0, NULL, '', NULL, false, NULL, false),

    -- test@trizel.ai (existing - keep for backward compat)
    ('00000000-0000-0000-0000-000000000000', '83D3DDC0-1A19-44D7-ACC1-4631A05D330F',
     'authenticated', 'authenticated', 'test@trizel.ai',
     '$2a$10$gzxQw3vaVni8Ke9UVcn6ueWh674.6xImf6/yWYNc23BSeYdE9wmki',
     NOW(), NULL, '', NOW(), '', NULL, '', '', NULL, NOW(),
     '{"provider": "email", "providers": ["email"]}',
     '{"sub": "83D3DDC0-1A19-44D7-ACC1-4631A05D330F", "name": "Test User", "email": "test@trizel.ai", "email_verified": true, "phone_verified": false}',
     NULL, NOW(), NOW(), NULL, NULL, '', '', NULL, '', 0, NULL, '', NULL, false, NULL, false),

    -- superadmin@trizel.ai (existing - secondary super admin)
    ('00000000-0000-0000-0000-000000000000', '8DF84965-3D90-42D6-B8C5-A1B8BF35C672',
     'authenticated', 'authenticated', 'superadmin@trizel.ai',
     '$2a$10$gzxQw3vaVni8Ke9UVcn6ueWh674.6xImf6/yWYNc23BSeYdE9wmki',
     NOW(), NULL, '', NOW(), '', NULL, '', '', NULL, NOW(),
     '{"provider": "email", "providers": ["email"], "role": "super-admin"}',
     '{"sub": "8DF84965-3D90-42D6-B8C5-A1B8BF35C672", "name": "Super Admin", "email": "superadmin@trizel.ai", "email_verified": true, "phone_verified": false}',
     NULL, NOW(), NOW(), NULL, NULL, '', '', NULL, '', 0, NULL, '', NULL, false, NULL, false),

    -- lovisa@trizel.ai (Shipper Owner - Lovisa Corp)
    ('00000000-0000-0000-0000-000000000000', 'a6000000-0000-0000-0000-000000000006',
     'authenticated', 'authenticated', 'lovisa@trizel.ai',
     '$2a$10$gzxQw3vaVni8Ke9UVcn6ueWh674.6xImf6/yWYNc23BSeYdE9wmki',
     NOW(), NULL, '', NOW(), '', NULL, '', '', NULL, NOW(),
     '{"provider": "email", "providers": ["email"]}',
     '{"sub": "a6000000-0000-0000-0000-000000000006", "name": "Lovisa User", "email": "lovisa@trizel.ai", "email_verified": true, "phone_verified": false}',
     NULL, NOW(), NOW(), NULL, NULL, '', '', NULL, '', 0, NULL, '', NULL, false, NULL, false),

    -- sekologistics@trizel.ai (LSP Owner - Seko Logistics)
    ('00000000-0000-0000-0000-000000000000', 'a7000000-0000-0000-0000-000000000007',
     'authenticated', 'authenticated', 'sekologistics@trizel.ai',
     '$2a$10$gzxQw3vaVni8Ke9UVcn6ueWh674.6xImf6/yWYNc23BSeYdE9wmki',
     NOW(), NULL, '', NOW(), '', NULL, '', '', NULL, NOW(),
     '{"provider": "email", "providers": ["email"]}',
     '{"sub": "a7000000-0000-0000-0000-000000000007", "name": "Seko Logistics User", "email": "sekologistics@trizel.ai", "email_verified": true, "phone_verified": false}',
     NULL, NOW(), NOW(), NULL, NULL, '', '', NULL, '', 0, NULL, '', NULL, false, NULL, false),

    -- cimc@trizel.ai (LSP Owner - CIMC Logistics)
    ('00000000-0000-0000-0000-000000000000', 'a8000000-0000-0000-0000-000000000008',
     'authenticated', 'authenticated', 'cimc@trizel.ai',
     '$2a$10$gzxQw3vaVni8Ke9UVcn6ueWh674.6xImf6/yWYNc23BSeYdE9wmki',
     NOW(), NULL, '', NOW(), '', NULL, '', '', NULL, NOW(),
     '{"provider": "email", "providers": ["email"]}',
     '{"sub": "a8000000-0000-0000-0000-000000000008", "name": "CIMC User", "email": "cimc@trizel.ai", "email_verified": true, "phone_verified": false}',
     NULL, NOW(), NOW(), NULL, NULL, '', '', NULL, '', 0, NULL, '', NULL, false, NULL, false),

    -- dpworld@trizel.ai (LSP Owner - DP World)
    ('00000000-0000-0000-0000-000000000000', 'a9000000-0000-0000-0000-000000000009',
     'authenticated', 'authenticated', 'dpworld@trizel.ai',
     '$2a$10$gzxQw3vaVni8Ke9UVcn6ueWh674.6xImf6/yWYNc23BSeYdE9wmki',
     NOW(), NULL, '', NOW(), '', NULL, '', '', NULL, NOW(),
     '{"provider": "email", "providers": ["email"]}',
     '{"sub": "a9000000-0000-0000-0000-000000000009", "name": "DP World User", "email": "dpworld@trizel.ai", "email_verified": true, "phone_verified": false}',
     NULL, NOW(), NOW(), NULL, NULL, '', '', NULL, '', 0, NULL, '', NULL, false, NULL, false),

    -- yusen@trizel.ai (LSP Owner - Yusen Logistics)
    ('00000000-0000-0000-0000-000000000000', 'aa000000-0000-0000-0000-00000000000a',
     'authenticated', 'authenticated', 'yusen@trizel.ai',
     '$2a$10$gzxQw3vaVni8Ke9UVcn6ueWh674.6xImf6/yWYNc23BSeYdE9wmki',
     NOW(), NULL, '', NOW(), '', NULL, '', '', NULL, NOW(),
     '{"provider": "email", "providers": ["email"]}',
     '{"sub": "aa000000-0000-0000-0000-00000000000a", "name": "Yusen User", "email": "yusen@trizel.ai", "email_verified": true, "phone_verified": false}',
     NULL, NOW(), NOW(), NULL, NULL, '', '', NULL, '', 0, NULL, '', NULL, false, NULL, false)
ON CONFLICT (id) DO NOTHING;

-- =====================================================
-- 2. AUTH IDENTITIES
-- =====================================================

INSERT INTO "auth"."identities" ("provider_id", "user_id", "identity_data", "provider", "last_sign_in_at", "created_at", "updated_at", "id")
VALUES
    ('a1000000-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000001',
     '{"sub": "a1000000-0000-0000-0000-000000000001", "email": "admin@trizel.ai", "email_verified": true, "phone_verified": false}',
     'email', NOW(), NOW(), NOW(), 'a1000000-0000-0000-0000-000000000001'),

    ('a2000000-0000-0000-0000-000000000002', 'a2000000-0000-0000-0000-000000000002',
     '{"sub": "a2000000-0000-0000-0000-000000000002", "email": "shipper@trizel.ai", "email_verified": true, "phone_verified": false}',
     'email', NOW(), NOW(), NOW(), 'a2000000-0000-0000-0000-000000000002'),

    ('a3000000-0000-0000-0000-000000000003', 'a3000000-0000-0000-0000-000000000003',
     '{"sub": "a3000000-0000-0000-0000-000000000003", "email": "lsp@trizel.ai", "email_verified": true, "phone_verified": false}',
     'email', NOW(), NOW(), NOW(), 'a3000000-0000-0000-0000-000000000003'),

    ('a4000000-0000-0000-0000-000000000004', 'a4000000-0000-0000-0000-000000000004',
     '{"sub": "a4000000-0000-0000-0000-000000000004", "email": "vendor@trizel.ai", "email_verified": true, "phone_verified": false}',
     'email', NOW(), NOW(), NOW(), 'a4000000-0000-0000-0000-000000000004'),

    ('a5000000-0000-0000-0000-000000000005', 'a5000000-0000-0000-0000-000000000005',
     '{"sub": "a5000000-0000-0000-0000-000000000005", "email": "member@trizel.ai", "email_verified": true, "phone_verified": false}',
     'email', NOW(), NOW(), NOW(), 'a5000000-0000-0000-0000-000000000005'),

    ('83D3DDC0-1A19-44D7-ACC1-4631A05D330F', '83D3DDC0-1A19-44D7-ACC1-4631A05D330F',
     '{"sub": "83D3DDC0-1A19-44D7-ACC1-4631A05D330F", "email": "test@trizel.ai", "email_verified": true, "phone_verified": false}',
     'email', NOW(), NOW(), NOW(), '83D3DDC0-1A19-44D7-ACC1-4631A05D330F'),

    ('8DF84965-3D90-42D6-B8C5-A1B8BF35C672', '8DF84965-3D90-42D6-B8C5-A1B8BF35C672',
     '{"sub": "8DF84965-3D90-42D6-B8C5-A1B8BF35C672", "email": "superadmin@trizel.ai", "email_verified": true, "phone_verified": false}',
     'email', NOW(), NOW(), NOW(), '8DF84965-3D90-42D6-B8C5-A1B8BF35C672'),

    ('a6000000-0000-0000-0000-000000000006', 'a6000000-0000-0000-0000-000000000006',
     '{"sub": "a6000000-0000-0000-0000-000000000006", "email": "lovisa@trizel.ai", "email_verified": true, "phone_verified": false}',
     'email', NOW(), NOW(), NOW(), 'a6000000-0000-0000-0000-000000000006'),

    ('a7000000-0000-0000-0000-000000000007', 'a7000000-0000-0000-0000-000000000007',
     '{"sub": "a7000000-0000-0000-0000-000000000007", "email": "sekologistics@trizel.ai", "email_verified": true, "phone_verified": false}',
     'email', NOW(), NOW(), NOW(), 'a7000000-0000-0000-0000-000000000007'),

    ('a8000000-0000-0000-0000-000000000008', 'a8000000-0000-0000-0000-000000000008',
     '{"sub": "a8000000-0000-0000-0000-000000000008", "email": "cimc@trizel.ai", "email_verified": true, "phone_verified": false}',
     'email', NOW(), NOW(), NOW(), 'a8000000-0000-0000-0000-000000000008'),

    ('a9000000-0000-0000-0000-000000000009', 'a9000000-0000-0000-0000-000000000009',
     '{"sub": "a9000000-0000-0000-0000-000000000009", "email": "dpworld@trizel.ai", "email_verified": true, "phone_verified": false}',
     'email', NOW(), NOW(), NOW(), 'a9000000-0000-0000-0000-000000000009'),

    ('aa000000-0000-0000-0000-00000000000a', 'aa000000-0000-0000-0000-00000000000a',
     '{"sub": "aa000000-0000-0000-0000-00000000000a", "email": "yusen@trizel.ai", "email_verified": true, "phone_verified": false}',
     'email', NOW(), NOW(), NOW(), 'aa000000-0000-0000-0000-00000000000a')
ON CONFLICT (id) DO NOTHING;

-- =====================================================
-- 3. MFA FACTORS (for super admin users)
-- =====================================================

INSERT INTO "auth"."mfa_factors" ("id", "user_id", "friendly_name", "factor_type", "status", "created_at", "updated_at", "secret")
VALUES
    -- admin@trizel.ai MFA
    ('f1000000-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000001',
     'Primary Device', 'totp', 'verified', NOW(), NOW(), 'NHOHJVGPO3R3LKVPRMNIYLCDMBHUM2SE'),
    -- superadmin@trizel.ai MFA
    ('F2F6D952-11BA-46C5-B1E5-33ACF19F7BC7', '8DF84965-3D90-42D6-B8C5-A1B8BF35C672',
     'Primary Device', 'totp', 'verified', NOW(), NOW(), 'NHOHJVGPO3R3LKVPRMNIYLCDMBHUM2SE')
ON CONFLICT (id) DO NOTHING;

-- =====================================================
-- 4. TEAM ACCOUNTS
-- =====================================================
-- Note: Personal accounts are auto-created by the kit.setup_new_user() trigger
-- when auth users are inserted above. We only need to create team accounts.

INSERT INTO "public"."accounts" (
    "id", "primary_owner_user_id", "name", "slug", "email",
    "is_personal_account", "account_type", "updated_at", "created_at",
    "created_by", "updated_by", "picture_url", "public_data"
) VALUES
    -- ACME Logistics (LSP) - owned by lsp@trizel.ai
    ('b1000000-0000-0000-0000-000000000001', 'a3000000-0000-0000-0000-000000000003',
     'ACME Logistics', 'acme-logistics', NULL, false, 'lsp',
     NOW(), NOW(), NULL, NULL, NULL, '{}'),

    -- Global Trade Co (Shipper) - owned by shipper@trizel.ai
    ('b2000000-0000-0000-0000-000000000002', 'a2000000-0000-0000-0000-000000000002',
     'Global Trade Co', 'global-trade-co', NULL, false, 'shipper',
     NOW(), NOW(), NULL, NULL, NULL, '{}'),

    -- Pacific Imports (Shipper) - owned by shipper@trizel.ai
    ('b3000000-0000-0000-0000-000000000003', 'a2000000-0000-0000-0000-000000000002',
     'Pacific Imports', 'pacific-imports', NULL, false, 'shipper',
     NOW(), NOW(), NULL, NULL, NULL, '{}'),

    -- Lovisa Corp (Shipper) - owned by lovisa@trizel.ai
    ('b4000000-0000-0000-0000-000000000004', 'a6000000-0000-0000-0000-000000000006',
     'Lovisa Corp', 'lovisa-corp', NULL, false, 'shipper',
     NOW(), NOW(), NULL, NULL, NULL, '{}'),

    -- Seko Logistics (LSP) - owned by sekologistics@trizel.ai
    ('b5000000-0000-0000-0000-000000000005', 'a7000000-0000-0000-0000-000000000007',
     'Seko Logistics', 'seko-logistics', NULL, false, 'lsp',
     NOW(), NOW(), NULL, NULL, NULL, '{}'),

    -- CIMC Logistics (LSP) - owned by cimc@trizel.ai
    ('b6000000-0000-0000-0000-000000000006', 'a8000000-0000-0000-0000-000000000008',
     'CIMC Logistics', 'cimc-logistics', NULL, false, 'lsp',
     NOW(), NOW(), NULL, NULL, NULL, '{}'),

    -- DP World (LSP) - owned by dpworld@trizel.ai
    ('b7000000-0000-0000-0000-000000000007', 'a9000000-0000-0000-0000-000000000009',
     'DP World', 'dp-world', NULL, false, 'lsp',
     NOW(), NOW(), NULL, NULL, NULL, '{}'),

    -- Yusen Logistics (LSP) - owned by yusen@trizel.ai
    ('b8000000-0000-0000-0000-000000000008', 'aa000000-0000-0000-0000-00000000000a',
     'Yusen Logistics', 'yusen-logistics', NULL, false, 'lsp',
     NOW(), NOW(), NULL, NULL, NULL, '{}')
ON CONFLICT (id) DO NOTHING;

-- =====================================================
-- 5. TEAM MEMBERSHIPS
-- =====================================================

INSERT INTO "public"."accounts_memberships" (
    "user_id", "account_id", "account_role", "created_at", "updated_at", "created_by", "updated_by"
) VALUES
    -- ACME Logistics members
    ('a3000000-0000-0000-0000-000000000003', 'b1000000-0000-0000-0000-000000000001', 'owner', NOW(), NOW(), NULL, NULL),
    ('a5000000-0000-0000-0000-000000000005', 'b1000000-0000-0000-0000-000000000001', 'member', NOW(), NOW(), NULL, NULL),

    -- Global Trade Co members
    ('a2000000-0000-0000-0000-000000000002', 'b2000000-0000-0000-0000-000000000002', 'owner', NOW(), NOW(), NULL, NULL),
    ('a4000000-0000-0000-0000-000000000004', 'b2000000-0000-0000-0000-000000000002', 'vendor', NOW(), NOW(), NULL, NULL),

    -- Pacific Imports members
    ('a2000000-0000-0000-0000-000000000002', 'b3000000-0000-0000-0000-000000000003', 'owner', NOW(), NOW(), NULL, NULL),

    -- Lovisa Corp members
    ('a6000000-0000-0000-0000-000000000006', 'b4000000-0000-0000-0000-000000000004', 'owner', NOW(), NOW(), NULL, NULL),

    -- Seko Logistics members
    ('a7000000-0000-0000-0000-000000000007', 'b5000000-0000-0000-0000-000000000005', 'owner', NOW(), NOW(), NULL, NULL),

    -- CIMC Logistics members
    ('a8000000-0000-0000-0000-000000000008', 'b6000000-0000-0000-0000-000000000006', 'owner', NOW(), NOW(), NULL, NULL),

    -- DP World members
    ('a9000000-0000-0000-0000-000000000009', 'b7000000-0000-0000-0000-000000000007', 'owner', NOW(), NOW(), NULL, NULL),

    -- Yusen Logistics members
    ('aa000000-0000-0000-0000-00000000000a', 'b8000000-0000-0000-0000-000000000008', 'owner', NOW(), NOW(), NULL, NULL)
ON CONFLICT (user_id, account_id) DO NOTHING;

-- =====================================================
-- 6. SUBSCRIPTIONS FOR ALL TEAM ACCOUNTS
-- =====================================================

-- Billing customers for all team accounts
INSERT INTO "public"."billing_customers" ("account_id", "customer_id", "provider", "email")
VALUES
    ('b1000000-0000-0000-0000-000000000001', 'manual_acme_logistics', 'manual', 'lsp@trizel.ai'),
    ('b2000000-0000-0000-0000-000000000002', 'manual_global_trade', 'manual', 'shipper@trizel.ai'),
    ('b3000000-0000-0000-0000-000000000003', 'manual_pacific_imports', 'manual', 'shipper@trizel.ai'),
    ('b4000000-0000-0000-0000-000000000004', 'manual_lovisa_corp', 'manual', 'lovisa@trizel.ai'),
    ('b5000000-0000-0000-0000-000000000005', 'manual_seko_logistics', 'manual', 'sekologistics@trizel.ai'),
    ('b6000000-0000-0000-0000-000000000006', 'manual_cimc_logistics', 'manual', 'cimc@trizel.ai'),
    ('b7000000-0000-0000-0000-000000000007', 'manual_dp_world', 'manual', 'dpworld@trizel.ai'),
    ('b8000000-0000-0000-0000-000000000008', 'manual_yusen_logistics', 'manual', 'yusen@trizel.ai')
ON CONFLICT (account_id, customer_id, provider) DO NOTHING;

-- Active subscriptions for all team accounts
INSERT INTO "public"."subscriptions" (
    "id", "account_id", "billing_customer_id", "status", "active",
    "billing_provider", "cancel_at_period_end", "currency",
    "created_at", "updated_at", "period_starts_at", "period_ends_at"
) VALUES
    ('sub_acme_logistics_001',
     'b1000000-0000-0000-0000-000000000001',
     (SELECT id FROM public.billing_customers WHERE account_id = 'b1000000-0000-0000-0000-000000000001' LIMIT 1),
     'active', true, 'manual', false, 'AUD',
     NOW(), NOW(), NOW(), NOW() + INTERVAL '1 year'),

    ('sub_global_trade_001',
     'b2000000-0000-0000-0000-000000000002',
     (SELECT id FROM public.billing_customers WHERE account_id = 'b2000000-0000-0000-0000-000000000002' LIMIT 1),
     'active', true, 'manual', false, 'AUD',
     NOW(), NOW(), NOW(), NOW() + INTERVAL '1 year'),

    ('sub_pacific_imports_001',
     'b3000000-0000-0000-0000-000000000003',
     (SELECT id FROM public.billing_customers WHERE account_id = 'b3000000-0000-0000-0000-000000000003' LIMIT 1),
     'active', true, 'manual', false, 'AUD',
     NOW(), NOW(), NOW(), NOW() + INTERVAL '1 year'),

    ('sub_lovisa_corp_001',
     'b4000000-0000-0000-0000-000000000004',
     (SELECT id FROM public.billing_customers WHERE account_id = 'b4000000-0000-0000-0000-000000000004' LIMIT 1),
     'active', true, 'manual', false, 'AUD',
     NOW(), NOW(), NOW(), NOW() + INTERVAL '1 year'),

    ('sub_seko_logistics_001',
     'b5000000-0000-0000-0000-000000000005',
     (SELECT id FROM public.billing_customers WHERE account_id = 'b5000000-0000-0000-0000-000000000005' LIMIT 1),
     'active', true, 'manual', false, 'AUD',
     NOW(), NOW(), NOW(), NOW() + INTERVAL '1 year'),

    ('sub_cimc_logistics_001',
     'b6000000-0000-0000-0000-000000000006',
     (SELECT id FROM public.billing_customers WHERE account_id = 'b6000000-0000-0000-0000-000000000006' LIMIT 1),
     'active', true, 'manual', false, 'AUD',
     NOW(), NOW(), NOW(), NOW() + INTERVAL '1 year'),

    ('sub_dp_world_001',
     'b7000000-0000-0000-0000-000000000007',
     (SELECT id FROM public.billing_customers WHERE account_id = 'b7000000-0000-0000-0000-000000000007' LIMIT 1),
     'active', true, 'manual', false, 'AUD',
     NOW(), NOW(), NOW(), NOW() + INTERVAL '1 year'),

    ('sub_yusen_logistics_001',
     'b8000000-0000-0000-0000-000000000008',
     (SELECT id FROM public.billing_customers WHERE account_id = 'b8000000-0000-0000-0000-000000000008' LIMIT 1),
     'active', true, 'manual', false, 'AUD',
     NOW(), NOW(), NOW(), NOW() + INTERVAL '1 year')
ON CONFLICT (id) DO NOTHING;

-- Subscription items for all team accounts
INSERT INTO "public"."subscription_items" (
    "id", "subscription_id", "product_id", "variant_id", "type",
    "price_amount", "quantity", "interval", "interval_count",
    "created_at", "updated_at"
) VALUES
    ('si_acme_logistics_001', 'sub_acme_logistics_001',
     'trizel-lsp-plan', 'trizel-lsp-monthly', 'flat',
     0, 1, 'month', 1, NOW(), NOW()),

    ('si_global_trade_001', 'sub_global_trade_001',
     'trizel-shipper-plan', 'trizel-shipper-monthly', 'flat',
     0, 1, 'month', 1, NOW(), NOW()),

    ('si_pacific_imports_001', 'sub_pacific_imports_001',
     'trizel-shipper-plan', 'trizel-shipper-monthly', 'flat',
     0, 1, 'month', 1, NOW(), NOW()),

    ('si_lovisa_corp_001', 'sub_lovisa_corp_001',
     'trizel-shipper-plan', 'trizel-shipper-monthly', 'flat',
     0, 1, 'month', 1, NOW(), NOW()),

    ('si_seko_logistics_001', 'sub_seko_logistics_001',
     'trizel-lsp-plan', 'trizel-lsp-monthly', 'flat',
     0, 1, 'month', 1, NOW(), NOW()),

    ('si_cimc_logistics_001', 'sub_cimc_logistics_001',
     'trizel-lsp-plan', 'trizel-lsp-monthly', 'flat',
     0, 1, 'month', 1, NOW(), NOW()),

    ('si_dp_world_001', 'sub_dp_world_001',
     'trizel-lsp-plan', 'trizel-lsp-monthly', 'flat',
     0, 1, 'month', 1, NOW(), NOW()),

    ('si_yusen_logistics_001', 'sub_yusen_logistics_001',
     'trizel-lsp-plan', 'trizel-lsp-monthly', 'flat',
     0, 1, 'month', 1, NOW(), NOW())
ON CONFLICT (id) DO NOTHING;

-- =====================================================
-- 7. LSP PROFILE (prevents onboarding redirect)
-- =====================================================

INSERT INTO "public"."lsp_profiles" (
    "id", "account_id", "legal_name", "trading_name", "tax_id",
    "date_established", "website_url", "company_size",
    "freight_modes", "service_types", "special_capabilities",
    "regions_covered", "primary_ports", "certifications",
    "payment_terms", "preferred_currency",
    "profile_complete", "onboarding_step", "onboarding_completed_at",
    "verification_status", "verified_at",
    "address_line_1", "city", "state_province", "postal_code", "country",
    "primary_contact_name", "primary_contact_email", "primary_contact_phone",
    "company_description", "country_code"
) VALUES (
    'c1000000-0000-0000-0000-000000000001',
    'b1000000-0000-0000-0000-000000000001',
    'ACME Logistics Pty Ltd',
    'ACME Logistics',
    'ABN 12 345 678 901',
    '2015-03-15',
    'https://acmelogistics.example.com',
    'medium',
    ARRAY['ocean', 'air', 'road'],
    ARRAY['freight_forwarding', 'customs_brokerage', 'warehousing'],
    ARRAY['dangerous_goods', 'temperature_controlled'],
    '[{"region": "APAC", "countries": ["AU", "NZ", "SG", "MY"]}, {"region": "EMEA", "countries": ["GB", "DE", "NL"]}]'::jsonb,
    ARRAY['AUSYD', 'AUMEL', 'SGSIN', 'GBFXT'],
    '[{"name": "ISO 9001:2015", "valid_until": "2027-06-30"}, {"name": "AEO Certified", "valid_until": "2028-12-31"}]'::jsonb,
    'Net 30',
    'AUD',
    true,
    'complete',
    NOW() - INTERVAL '30 days',
    'verified',
    NOW() - INTERVAL '25 days',
    '100 Logistics Way',
    'Sydney',
    'NSW',
    '2000',
    'Australia',
    'Jane Smith',
    'lsp@trizel.ai',
    '+61 2 9876 5432',
    'ACME Logistics is a leading freight forwarder specialising in Asia-Pacific trade lanes with customs brokerage and warehousing capabilities.',
    'AU'
)
ON CONFLICT (account_id) DO UPDATE SET
    legal_name = EXCLUDED.legal_name,
    trading_name = EXCLUDED.trading_name,
    tax_id = EXCLUDED.tax_id,
    date_established = EXCLUDED.date_established,
    website_url = EXCLUDED.website_url,
    company_size = EXCLUDED.company_size,
    freight_modes = EXCLUDED.freight_modes,
    service_types = EXCLUDED.service_types,
    special_capabilities = EXCLUDED.special_capabilities,
    regions_covered = EXCLUDED.regions_covered,
    primary_ports = EXCLUDED.primary_ports,
    certifications = EXCLUDED.certifications,
    payment_terms = EXCLUDED.payment_terms,
    preferred_currency = EXCLUDED.preferred_currency,
    profile_complete = EXCLUDED.profile_complete,
    onboarding_step = EXCLUDED.onboarding_step,
    onboarding_completed_at = EXCLUDED.onboarding_completed_at,
    verification_status = EXCLUDED.verification_status,
    verified_at = EXCLUDED.verified_at,
    address_line_1 = EXCLUDED.address_line_1,
    city = EXCLUDED.city,
    state_province = EXCLUDED.state_province,
    postal_code = EXCLUDED.postal_code,
    country = EXCLUDED.country,
    primary_contact_name = EXCLUDED.primary_contact_name,
    primary_contact_email = EXCLUDED.primary_contact_email,
    primary_contact_phone = EXCLUDED.primary_contact_phone,
    company_description = EXCLUDED.company_description,
    country_code = EXCLUDED.country_code;

-- LSP Profile for Seko Logistics
INSERT INTO "public"."lsp_profiles" (
    "id", "account_id", "legal_name", "trading_name", "tax_id",
    "date_established", "website_url", "company_size",
    "freight_modes", "service_types", "special_capabilities",
    "regions_covered", "primary_ports", "certifications",
    "payment_terms", "preferred_currency",
    "profile_complete", "onboarding_step", "onboarding_completed_at",
    "verification_status", "verified_at",
    "address_line_1", "city", "state_province", "postal_code", "country",
    "primary_contact_name", "primary_contact_email", "primary_contact_phone",
    "company_description", "country_code"
) VALUES (
    'c2000000-0000-0000-0000-000000000002',
    'b5000000-0000-0000-0000-000000000005',
    'Seko Logistics Pty Ltd',
    'Seko Logistics',
    'ABN 22 333 444 555',
    '2002-06-10',
    'https://sekologistics.example.com',
    'large',
    ARRAY['ocean', 'air', 'road'],
    ARRAY['freight_forwarding', 'customs_brokerage'],
    ARRAY['ecommerce_fulfillment'],
    '[{"region": "APAC", "countries": ["AU", "NZ", "CN", "JP"]}, {"region": "NA", "countries": ["US", "CA"]}]'::jsonb,
    ARRAY['AUSYD', 'USLAX', 'CNSHA'],
    '[{"name": "ISO 9001:2015", "valid_until": "2027-12-31"}]'::jsonb,
    'Net 30',
    'AUD',
    true, 'complete', NOW() - INTERVAL '20 days',
    'verified', NOW() - INTERVAL '15 days',
    '200 Logistics Drive', 'Melbourne', 'VIC', '3000', 'Australia',
    'Seko Admin', 'sekologistics@trizel.ai', '+61 3 9876 1234',
    'Seko Logistics provides end-to-end supply chain solutions with specialization in ecommerce fulfillment and cross-border logistics.',
    'AU'
)
ON CONFLICT (account_id) DO UPDATE SET
    legal_name = EXCLUDED.legal_name,
    trading_name = EXCLUDED.trading_name,
    profile_complete = EXCLUDED.profile_complete,
    onboarding_step = EXCLUDED.onboarding_step,
    onboarding_completed_at = EXCLUDED.onboarding_completed_at,
    verification_status = EXCLUDED.verification_status,
    verified_at = EXCLUDED.verified_at;

-- LSP Profile for CIMC Logistics
INSERT INTO "public"."lsp_profiles" (
    "id", "account_id", "legal_name", "trading_name", "tax_id",
    "date_established", "website_url", "company_size",
    "freight_modes", "service_types", "special_capabilities",
    "regions_covered", "primary_ports", "certifications",
    "payment_terms", "preferred_currency",
    "profile_complete", "onboarding_step", "onboarding_completed_at",
    "verification_status", "verified_at",
    "address_line_1", "city", "state_province", "postal_code", "country",
    "primary_contact_name", "primary_contact_email", "primary_contact_phone",
    "company_description", "country_code"
) VALUES (
    'c3000000-0000-0000-0000-000000000003',
    'b6000000-0000-0000-0000-000000000006',
    'CIMC Logistics Co Ltd',
    'CIMC Logistics',
    'USI 91-1234567',
    '1980-01-15',
    'https://cimclogistics.example.com',
    'large',
    ARRAY['ocean', 'road', 'rail'],
    ARRAY['freight_forwarding', 'warehousing', 'customs_brokerage'],
    ARRAY['dangerous_goods', 'project_cargo'],
    '[{"region": "APAC", "countries": ["CN", "SG", "MY", "TH"]}, {"region": "EMEA", "countries": ["DE", "NL", "GB"]}]'::jsonb,
    ARRAY['CNSHA', 'CNSZX', 'SGSIN', 'NLRTM'],
    '[{"name": "ISO 9001:2015", "valid_until": "2028-06-30"}, {"name": "C-TPAT Certified", "valid_until": "2027-12-31"}]'::jsonb,
    'Net 45',
    'USD',
    true, 'complete', NOW() - INTERVAL '25 days',
    'verified', NOW() - INTERVAL '20 days',
    '88 Container Road', 'Shenzhen', 'Guangdong', '518000', 'China',
    'CIMC Admin', 'cimc@trizel.ai', '+86 755 1234 5678',
    'CIMC Logistics is a global intermodal logistics provider specializing in container shipping, dangerous goods handling, and project cargo.',
    'CN'
)
ON CONFLICT (account_id) DO UPDATE SET
    legal_name = EXCLUDED.legal_name,
    trading_name = EXCLUDED.trading_name,
    profile_complete = EXCLUDED.profile_complete,
    onboarding_step = EXCLUDED.onboarding_step,
    onboarding_completed_at = EXCLUDED.onboarding_completed_at,
    verification_status = EXCLUDED.verification_status,
    verified_at = EXCLUDED.verified_at;

-- LSP Profile for DP World
INSERT INTO "public"."lsp_profiles" (
    "id", "account_id", "legal_name", "trading_name", "tax_id",
    "date_established", "website_url", "company_size",
    "freight_modes", "service_types", "special_capabilities",
    "regions_covered", "primary_ports", "certifications",
    "payment_terms", "preferred_currency",
    "profile_complete", "onboarding_step", "onboarding_completed_at",
    "verification_status", "verified_at",
    "address_line_1", "city", "state_province", "postal_code", "country",
    "primary_contact_name", "primary_contact_email", "primary_contact_phone",
    "company_description", "country_code"
) VALUES (
    'c4000000-0000-0000-0000-000000000004',
    'b7000000-0000-0000-0000-000000000007',
    'DP World Logistics FZE',
    'DP World',
    'TRN 100-234-567',
    '1972-09-01',
    'https://dpworld.example.com',
    'large',
    ARRAY['ocean', 'air', 'road', 'rail'],
    ARRAY['freight_forwarding', 'customs_brokerage', 'warehousing'],
    ARRAY['temperature_controlled', 'project_cargo'],
    '[{"region": "MEA", "countries": ["AE", "SA", "IN"]}, {"region": "APAC", "countries": ["AU", "SG", "KR"]}, {"region": "EU", "countries": ["GB", "NL", "BE"]}]'::jsonb,
    ARRAY['AEJEA', 'SGSIN', 'GBFXT', 'AUSYD'],
    '[{"name": "ISO 9001:2015", "valid_until": "2028-03-31"}, {"name": "AEO Certified", "valid_until": "2027-09-30"}]'::jsonb,
    'Net 30',
    'USD',
    true, 'complete', NOW() - INTERVAL '30 days',
    'verified', NOW() - INTERVAL '25 days',
    'Jebel Ali Free Zone', 'Dubai', 'Dubai', '17000', 'United Arab Emirates',
    'DP World Admin', 'dpworld@trizel.ai', '+971 4 881 5555',
    'DP World is a leading global port operator and logistics provider with operations across six continents.',
    'AE'
)
ON CONFLICT (account_id) DO UPDATE SET
    legal_name = EXCLUDED.legal_name,
    trading_name = EXCLUDED.trading_name,
    profile_complete = EXCLUDED.profile_complete,
    onboarding_step = EXCLUDED.onboarding_step,
    onboarding_completed_at = EXCLUDED.onboarding_completed_at,
    verification_status = EXCLUDED.verification_status,
    verified_at = EXCLUDED.verified_at;

-- LSP Profile for Yusen Logistics
INSERT INTO "public"."lsp_profiles" (
    "id", "account_id", "legal_name", "trading_name", "tax_id",
    "date_established", "website_url", "company_size",
    "freight_modes", "service_types", "special_capabilities",
    "regions_covered", "primary_ports", "certifications",
    "payment_terms", "preferred_currency",
    "profile_complete", "onboarding_step", "onboarding_completed_at",
    "verification_status", "verified_at",
    "address_line_1", "city", "state_province", "postal_code", "country",
    "primary_contact_name", "primary_contact_email", "primary_contact_phone",
    "company_description", "country_code"
) VALUES (
    'c5000000-0000-0000-0000-000000000005',
    'b8000000-0000-0000-0000-000000000008',
    'Yusen Logistics Co Ltd',
    'Yusen Logistics',
    'JP 1234-5678-9012',
    '1955-04-01',
    'https://yusenlogistics.example.com',
    'large',
    ARRAY['ocean', 'air'],
    ARRAY['freight_forwarding', 'customs_brokerage', 'warehousing'],
    ARRAY['automotive_logistics', 'temperature_controlled'],
    '[{"region": "APAC", "countries": ["JP", "CN", "TH", "VN", "AU"]}, {"region": "NA", "countries": ["US", "MX"]}]'::jsonb,
    ARRAY['JPTOK', 'CNSHA', 'USLAX', 'AUSYD'],
    '[{"name": "ISO 14001:2015", "valid_until": "2028-12-31"}, {"name": "AEO Certified", "valid_until": "2027-06-30"}]'::jsonb,
    'Net 30',
    'JPY',
    true, 'complete', NOW() - INTERVAL '15 days',
    'verified', NOW() - INTERVAL '10 days',
    '2-3-18 Higashishinagawa', 'Tokyo', 'Shinagawa-ku', '140-0002', 'Japan',
    'Yusen Admin', 'yusen@trizel.ai', '+81 3 6895 6000',
    'Yusen Logistics is a Japanese logistics company providing air, ocean, and contract logistics services globally with expertise in automotive supply chains.',
    'JP'
)
ON CONFLICT (account_id) DO UPDATE SET
    legal_name = EXCLUDED.legal_name,
    trading_name = EXCLUDED.trading_name,
    profile_complete = EXCLUDED.profile_complete,
    onboarding_step = EXCLUDED.onboarding_step,
    onboarding_completed_at = EXCLUDED.onboarding_completed_at,
    verification_status = EXCLUDED.verification_status,
    verified_at = EXCLUDED.verified_at;

-- =====================================================
-- 8. SUBSCRIPTION REQUESTS (for super admin panel)
-- =====================================================
-- These appear in Admin > Subscription Requests

-- Pending request: test@trizel.ai wants to create a new shipper account subscription
INSERT INTO "public"."subscription_requests" (
    "id", "account_id", "pricing_tier_id", "plan_interval",
    "requested_by", "status", "requested_at", "metadata"
) VALUES (
    'd1000000-0000-0000-0000-000000000001',
    'b2000000-0000-0000-0000-000000000002',
    (SELECT id FROM public.pricing_tiers WHERE tier_name = 'shipper_professional' LIMIT 1),
    'month',
    'a2000000-0000-0000-0000-000000000002',
    'pending',
    NOW() - INTERVAL '2 days',
    '{"planName": "Professional", "price": 3500, "reason": "Upgrade from Starter to Professional for additional lane pairs and user seats"}'::jsonb
)
ON CONFLICT (id) DO NOTHING;

-- Approved request awaiting activation: LSP account requesting plan upgrade
INSERT INTO "public"."subscription_requests" (
    "id", "account_id", "pricing_tier_id", "plan_interval",
    "requested_by", "status", "requested_at",
    "reviewed_by", "reviewed_at", "review_notes", "metadata"
) VALUES (
    'd2000000-0000-0000-0000-000000000002',
    'b1000000-0000-0000-0000-000000000001',
    (SELECT id FROM public.pricing_tiers WHERE tier_name = 'lsp_professional' LIMIT 1),
    'year',
    'a3000000-0000-0000-0000-000000000003',
    'approved',
    NOW() - INTERVAL '5 days',
    'a1000000-0000-0000-0000-000000000001',
    NOW() - INTERVAL '3 days',
    'Approved - ACME Logistics qualifies for Professional tier based on volume',
    '{"planName": "Professional", "price": 2500, "reason": "Upgrading to Professional for expanded customer management"}'::jsonb
)
ON CONFLICT (id) DO NOTHING;

-- =====================================================
-- 9. ACCOUNT APPLICATIONS (for super admin panel)
-- =====================================================
-- These appear in Admin > Account Applications

-- Pending shipper application
INSERT INTO "public"."shipper_account_applications" (
    "id", "user_id", "company_name", "company_email", "company_phone",
    "company_address", "tax_id", "company_description",
    "business_registration_number", "contact_phone", "contact_address",
    "selected_tier_id", "billing_cycle",
    "status", "application_status", "submitted_at"
) VALUES (
    'e1000000-0000-0000-0000-000000000001',
    '83D3DDC0-1A19-44D7-ACC1-4631A05D330F',
    'Oceanic Traders Ltd',
    'info@oceanictraders.example.com',
    '+61 3 9123 4567',
    '42 Harbour Road, Melbourne VIC 3000, Australia',
    'ABN 98 765 432 109',
    'Oceanic Traders is a mid-sized importer/exporter specializing in consumer electronics and automotive parts across the Asia-Pacific region.',
    'ACN 765 432 109',
    '+61 3 9123 4567',
    '42 Harbour Road, Melbourne VIC 3000, Australia',
    (SELECT id FROM public.pricing_tiers WHERE tier_name = 'shipper_starter' LIMIT 1),
    'monthly',
    'submitted', 'submitted',
    NOW() - INTERVAL '1 day'
)
ON CONFLICT (id) DO NOTHING;

-- Pending LSP application
INSERT INTO "public"."lsp_account_applications" (
    "id", "applicant_user_id", "company_name", "company_email",
    "company_phone", "company_address", "tax_id",
    "service_types", "coverage_regions", "certifications",
    "requested_pricing_tier_id",
    "status", "submitted_at"
) VALUES (
    'e2000000-0000-0000-0000-000000000002',
    'a5000000-0000-0000-0000-000000000005',
    'FastTrack Freight Solutions',
    'operations@fasttrackfreight.example.com',
    '+61 7 3456 7890',
    '88 Freight Lane, Brisbane QLD 4000, Australia',
    'ABN 11 222 333 444',
    ARRAY['ocean', 'air'],
    ARRAY['APAC', 'EMEA'],
    ARRAY['ISO9001', 'AEO'],
    (SELECT id FROM public.pricing_tiers WHERE tier_name = 'lsp_starter' LIMIT 1),
    'submitted',
    NOW() - INTERVAL '3 days'
)
ON CONFLICT (id) DO NOTHING;

-- =====================================================
-- 10. SEQUENCE RESETS
-- =====================================================

SELECT pg_catalog.setval('"auth"."refresh_tokens_id_seq"', 10, true);
SELECT pg_catalog.setval('"public"."billing_customers_id_seq"', 10, true);
SELECT pg_catalog.setval('"public"."invitations_id_seq"', 19, true);
SELECT pg_catalog.setval('"public"."role_permissions_id_seq"', 7, true);
SELECT pg_catalog.setval('"supabase_functions"."hooks_id_seq"', 19, true);
