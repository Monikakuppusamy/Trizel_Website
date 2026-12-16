# LSP Account Testing Guide

## Test Scenario 1: Create New LSP Account

1. **Login as Super Admin**
   - Go to http://localhost:3000
   - Login with your super admin credentials

2. **Create LSP Account**
   - Navigate to Teams/Accounts section
   - Click "Create Team Account"
   - Select **LSP** as account type
   - Enter account name (e.g., "ABC Logistics")
   - Submit

3. **Expected Behavior**
   - Account should be created
   - LSP profile should be auto-created (check in Supabase dashboard)
   - User should be redirected to `/onboarding/lsp`

## Test Scenario 2: Complete Onboarding

1. **Company Information Step**
   - Legal Name: ABC Logistics Pty Ltd
   - Trading Name: ABC Logistics
   - Tax ID: 12345678901
   - Company Size: Medium
   - Click Continue

2. **Services Step**
   - Select Freight Modes: Air, Sea
   - Select Services: Freight Forwarding, Customs Clearance
   - Select Special Capabilities: Cold Chain (optional)
   - Click Continue

3. **Coverage Step**
   - Select Asia Pacific region
   - Select countries: Australia, Singapore, Malaysia
   - Select primary ports: Singapore, Sydney
   - Click Continue

4. **Certifications Step**
   - Add one certification:
     - Type: ISO 9001:2015
     - Number: CERT-2025-001
     - Issuer: SGS
     - Expiry: 2026-12-31
   - Insurance (optional):
     - Type: General Liability
     - Amount: 5000000
     - Currency: USD
     - Expiry: 2026-01-01
   - Click Continue

5. **Banking Step**
   - Payment Terms: Net 30
   - Currency: USD
   - Banking Details (optional but recommended):
     - Bank Name: ABC Bank
     - Account Name: ABC Logistics Pty Ltd
     - Account Number: 123456789
     - SWIFT: ABCDUS33
   - Click Continue

6. **Completion**
   - Review summary
   - Click "Go to Dashboard"

## Test Scenario 3: Verify Profile Data

1. **Check Database** (Supabase Dashboard)
   ```sql
   -- Check profile creation
   SELECT * FROM lsp_profiles 
   WHERE legal_name LIKE '%ABC Logistics%';
   
   -- Check encryption worked
   SELECT 
     account_id,
     legal_name,
     profile_complete,
     banking_details IS NOT NULL as has_banking,
     last_modified
   FROM lsp_profiles;
   ```

2. **Check Navigation**
   - Should see "LSP Portal" menu
   - Should see: My Customers, Rate Cards, RFQs, etc.
   - Settings should show: Company Profile, Coverage Areas, etc.

## Test Scenario 4: Incomplete Profile Redirect

1. **Create Another LSP Account**
   - Don't complete onboarding
   - Try to access `/home/[account]`
   - Should redirect to `/onboarding/lsp`

## Test Scenario 5: Skip and Resume

1. **Start Onboarding**
   - Complete first 2 steps
   - Click "Skip for now"
   - Try to access account dashboard
   - Should redirect back to onboarding
   - Should resume from step 3

## Verification Checklist

- [ ] LSP account creation works
- [ ] Profile auto-created on account creation
- [ ] Onboarding wizard loads
- [ ] All steps save data correctly
- [ ] Banking details are encrypted
- [ ] Profile marked as complete after finishing
- [ ] LSP navigation shows correct menu items
- [ ] Incomplete profiles redirect to onboarding
- [ ] Skip and resume functionality works

## Common Issues

1. **Migration Errors**
   - Ensure pgsodium extension is enabled
   - Check vault.app_key is configured

2. **Onboarding Not Loading**
   - Check browser console for errors
   - Verify LSP profile was created
   - Check user has proper permissions

3. **Banking Encryption Fails**
   - Check Supabase Vault is configured
   - Verify encryption function exists
   - Check RLS policies

## SQL Queries for Debugging

```sql
-- Check all LSP accounts and profiles
SELECT 
  a.id,
  a.name,
  a.account_type,
  p.profile_complete,
  p.onboarding_step,
  p.created_at,
  p.last_modified
FROM accounts a
LEFT JOIN lsp_profiles p ON a.id = p.account_id
WHERE a.account_type = 'lsp';

-- Check if encryption function exists
SELECT routine_name 
FROM information_schema.routines 
WHERE routine_name = 'encrypt_banking_details';

-- Check if user can see decrypted view
SELECT * FROM lsp_profiles_decrypted LIMIT 1;
```