# Fix: LSP Account Creation Aggregate Functions Error

## Issue Description

When vendor users try to create an LSP account at `/teams/new-lsp`, they encounter the following PostgreSQL error:

```
aggregate functions are not allowed in RETURNING
Code: 42803
```

## Root Cause

The error occurs in the `create_lsp_account` function within the UPDATE statement for `lsp_profiles`. The problematic code was using aggregate functions like `ARRAY(SELECT jsonb_array_elements_text(...))` directly within the UPDATE statement:

```sql
-- Problematic code
freight_modes = CASE 
  WHEN jsonb_typeof(v_vendor_data->'freight_modes') = 'array' 
  THEN ARRAY(SELECT jsonb_array_elements_text(v_vendor_data->'freight_modes'))
  ELSE '{}'::text[]
END
```

PostgreSQL doesn't allow aggregate functions in contexts where a RETURNING clause is used, which happens when the INSERT statement uses `RETURNING * INTO v_new_account`.

## Solution

The fix involves pre-converting the JSONB arrays to PostgreSQL arrays before the UPDATE statement:

1. **Declare array variables** at the beginning of the function:
   ```sql
   v_freight_modes text[];
   v_service_types text[];
   v_special_capabilities text[];
   ```

2. **Pre-convert arrays** after fetching vendor data:
   ```sql
   IF jsonb_typeof(v_vendor_data->'freight_modes') = 'array' THEN
     SELECT ARRAY(SELECT jsonb_array_elements_text(v_vendor_data->'freight_modes'))
     INTO v_freight_modes;
   END IF;
   ```

3. **Use pre-converted arrays** in the UPDATE statement:
   ```sql
   freight_modes = COALESCE(v_freight_modes, '{}'::text[])
   ```

## Migration File

The fix is implemented in migration file: `20250714000001_fix_create_lsp_account_aggregate_error.sql`

This migration:
- Drops and recreates the `create_lsp_account` function with the fix
- Also fixes the `migrate_vendor_data_to_lsp` helper function with the same approach
- Maintains all existing functionality while resolving the aggregate function error

## Testing

After applying the migration:

1. Reset the database: `pnpm supabase:web:reset`
2. Test vendor user creating an LSP account at `/teams/new-lsp`
3. Verify vendor data is properly migrated to the LSP profile

## Related Files

- **Function Definition**: `/apps/web/supabase/migrations/20250714000001_fix_create_lsp_account_aggregate_error.sql`
- **Server Action**: `/apps/web/app/(auth)/onboarding/lsp/_lib/server/create-lsp-account-action.ts`
- **Client Component**: `/apps/web/app/teams/new-lsp/create-lsp-account-client.tsx`
- **Page Route**: `/apps/web/app/teams/new-lsp/page.tsx`