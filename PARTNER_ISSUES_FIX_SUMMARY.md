# Partner Issues Fix Summary

## Issues Identified and Fixed

### 1. Rate Card Versioning Permission Error ✅ FIXED

**Problem**: Partners were getting permission errors when trying to create new versions of approved rate cards they owned.

**Error**: 
```
Failed to extract new rate card ID from response: {
  error: 'You do not have permission to create versions of this rate card',
  success: false
}
```

**Root Cause**: The `create_rate_card_version` function only checked for `rate_cards.manage` permission on the account or vendor account, but didn't handle partner relationships.

**Solution**: Updated the `create_rate_card_version` function to include partner relationship checks:

```sql
-- Allow if this is a partner rate card and the user is the partner
ELSIF v_partner_relationship_id IS NOT NULL THEN
  SELECT EXISTS(
    SELECT 1 FROM partner_relationships pr
    WHERE pr.id = v_partner_relationship_id
    AND pr.partner_user_id = auth.uid()
    AND pr.status = 'active'
  ) INTO v_has_permission;
```

**Migration Applied**: `20250102000000_fix_partner_rate_card_versioning.sql`

### 2. Partner Profile 404 Error 🔍 INVESTIGATION NEEDED

**Problem**: Getting 404 when trying to access partner profile at:
`http://localhost:3000/home/abc-logistics/partners/10fee04d-7f64-4074-b1f6-78438f56dbb1`

**Root Cause Analysis**: The partner profile page exists at `/home/[account]/partners/[id]/page.tsx` and queries:
```typescript
const { data: relationship, error } = await client
  .from('partner_relationships')
  .select(`
    *,
    partner_user:partner_user_id (
      id,
      name,
      slug,
      email,
      picture_url
    )
  `)
  .eq('id', relationshipId)
  .eq('primary_lsp_account_id', workspace.account.id)
  .single();

if (error || !relationship) {
  notFound();
}
```

**Possible Causes**:
1. Partner relationship with ID `10fee04d-7f64-4074-b1f6-78438f56dbb1` doesn't exist
2. LSP account with slug `abc-logistics` doesn't exist
3. The relationship exists but doesn't belong to the `abc-logistics` account
4. RLS policies are blocking access

## Files Created for Debugging

### 1. `debug_partner_profile_404.sql`
Script to check if the partner relationship exists and debug the 404 issue.

### 2. `create_test_partner_relationship.sql`
Script to create a test partner relationship for testing purposes.

## Testing Instructions

### Test Rate Card Versioning Fix

1. **Create a partner relationship** (if none exists):
   ```sql
   -- Run the create_test_partner_relationship.sql script
   ```

2. **Create a partner rate card**:
   - Log in as a partner user
   - Create a rate card in the LSP account
   - Submit it for approval
   - Have an LSP user approve it

3. **Test versioning**:
   - Log back in as the partner
   - Try to create a new version of the approved rate card
   - Should now work without permission errors

### Test Partner Profile 404 Fix

1. **Check if relationship exists**:
   ```sql
   -- Run debug_partner_profile_404.sql to check the database
   ```

2. **If relationship doesn't exist**:
   - Create one using the test script
   - Or create one through the UI (invite partner flow)

3. **Test the URL**:
   - Navigate to: `http://localhost:3000/home/abc-logistics/partners/{relationship-id}`
   - Should load the partner profile page

## Database Queries for Verification

### Check Partner Relationships
```sql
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
```

### Check LSP Accounts
```sql
SELECT 
    id,
    name,
    slug,
    account_type
FROM accounts 
WHERE account_type = 'lsp';
```

### Check Rate Card Versioning Function
```sql
-- Test the function with a partner rate card
SELECT public.create_rate_card_version('{rate_card_id}', 'Test version');
```

## Next Steps

1. **Test the rate card versioning fix** - This should be working now
2. **Investigate the 404 issue** - Run the debug scripts to understand why the partner profile isn't loading
3. **Create test data** if needed to reproduce and test both scenarios
4. **Verify RLS policies** are correctly configured for partner relationships

## Files Modified

- `apps/web/supabase/migrations/20250102000000_fix_partner_rate_card_versioning.sql` - New migration
- `debug_partner_profile_404.sql` - Debug script
- `create_test_partner_relationship.sql` - Test data script

The rate card versioning issue should now be resolved. The partner profile 404 issue requires further investigation using the debug scripts provided.
