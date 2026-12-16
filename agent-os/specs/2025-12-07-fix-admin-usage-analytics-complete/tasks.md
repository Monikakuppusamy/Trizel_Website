# Task Breakdown: Fix Super Admin Usage and Analytics Dashboard Security

## Overview
Total Tasks: 13
Estimated Complexity: Medium
Primary Focus: Database security (RLS policies) and RPC function authorization

## Task List

### Database Layer

#### Task Group 1: Super Admin RLS Policies for Usage Tables
**Dependencies:** None

- [x] 1.0 Complete super admin RLS policies for usage tables
  - [x] 1.1 Write 2 focused tests for super admin access verification
    - Test 1: Verify super admin can SELECT from `usage_tracking` table
    - Test 2: Verify super admin can SELECT from `usage_alerts` table
    - Tests should mock `is_super_admin()` returning true/false
  - [x] 1.2 Update schema file `/apps/web/supabase/schemas/14-super-admin.sql`
    - Add policy for `usage_tracking` table following existing pattern
    - Add policy for `usage_alerts` table following existing pattern
    - Use naming convention: `super_admins_access_[table_name]`
    - Policy type: `as permissive for select to authenticated using (public.is_super_admin())`
  - [x] 1.3 Create migration file for RLS policies
    - Ask user to run: `pnpm --filter web supabase migration new add_super_admin_usage_policies`
    - Use DROP POLICY IF EXISTS before CREATE to ensure idempotency
    - Include both `usage_tracking` and `usage_alerts` policies
  - [ ] 1.4 Apply migration and verify
    - Ask user to run: `pnpm --filter web supabase db push`
    - Verify policies are created in database

**SQL Pattern for Migration:**
```sql
-- Super Admin policy for usage_tracking
DROP POLICY IF EXISTS "super_admins_access_usage_tracking" ON public.usage_tracking;
CREATE POLICY super_admins_access_usage_tracking
    ON public.usage_tracking
    AS PERMISSIVE
    FOR SELECT
    TO authenticated
    USING (public.is_super_admin());

-- Super Admin policy for usage_alerts
DROP POLICY IF EXISTS "super_admins_access_usage_alerts" ON public.usage_alerts;
CREATE POLICY super_admins_access_usage_alerts
    ON public.usage_alerts
    AS PERMISSIVE
    FOR SELECT
    TO authenticated
    USING (public.is_super_admin());
```

**Acceptance Criteria:**
- Schema file `14-super-admin.sql` updated with both policies
- Migration file created and applied successfully
- Super admin users can SELECT from `usage_tracking` and `usage_alerts` tables
- Regular users still restricted by existing row-based policies

---

#### Task Group 2: Secure RPC Analytics Functions
**Dependencies:** Task Group 1

- [x] 2.0 Complete RPC function security hardening
  - [x] 2.1 Write 3 focused tests for RPC function authorization
    - Test 1: Verify `get_usage_analytics` raises exception for non-super-admin
    - Test 2: Verify `get_usage_comparison` raises exception for non-super-admin
    - Test 3: Verify `get_revenue_analytics` raises exception for non-super-admin
    - All tests should verify the error message: 'Access denied: Super admin privileges required'
  - [x] 2.2 Create migration file to update RPC functions
    - Ask user to run: `pnpm --filter web supabase migration new secure_usage_analytics_functions`
    - Add `is_super_admin()` check at the START of each function body (before any data access)
    - Use RAISE EXCEPTION for unauthorized access
    - Preserve existing GRANT to authenticated (function self-authorizes)
  - [x] 2.3 Update `get_usage_analytics` function
    - Add authorization check immediately after BEGIN
    - Check: `IF NOT public.is_super_admin() THEN RAISE EXCEPTION 'Access denied: Super admin privileges required'; END IF;`
  - [x] 2.4 Update `get_usage_comparison` function
    - Same authorization pattern as `get_usage_analytics`
  - [x] 2.5 Update `get_revenue_analytics` function
    - Same authorization pattern as `get_usage_analytics`
  - [ ] 2.6 Apply migration and verify
    - Ask user to run: `pnpm --filter web supabase db push`
    - Ask user to run: `pnpm supabase:web:typegen`
    - Test that non-super-admin calls fail with proper error

**SQL Pattern for RPC Functions:**
```sql
CREATE OR REPLACE FUNCTION public.get_usage_analytics(
  p_start_date DATE DEFAULT (CURRENT_DATE - INTERVAL '30 days')::DATE,
  p_end_date DATE DEFAULT CURRENT_DATE
)
RETURNS TABLE (...) -- existing return type
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  -- existing declarations
BEGIN
  -- Authorization check - MUST be first
  IF NOT public.is_super_admin() THEN
    RAISE EXCEPTION 'Access denied: Super admin privileges required';
  END IF;

  -- Rest of existing function logic...
END;
$$;
```

**Acceptance Criteria:**
- All three RPC functions include super admin check at function start
- Non-super-admin users receive 'Access denied' error when calling functions
- Super admin users can successfully execute functions
- TypeScript types regenerated

---

### Frontend Components

#### Task Group 3: Frontend Error Handling
**Dependencies:** Task Group 2

- [x] 3.0 Complete frontend error handling for unauthorized access
  - [x] 3.1 Write 2 focused tests for error handling UI
    - Test 1: Verify error Alert displays when RPC call fails with access denied
    - Test 2: Verify user-friendly message shown instead of technical error
  - [x] 3.2 Update usage-analytics-dashboard.tsx with error state handling
    - Add `isError` and `error` destructuring from useQuery hooks
    - Handle all three queries: analytics, comparison, revenue
  - [x] 3.3 Add error UI component rendering
    - Use Alert component with `variant="destructive"`
    - Use `ExclamationTriangleIcon` from `@radix-ui/react-icons`
    - Display message: "Access denied. You need super admin privileges to view this data."
    - Add early return if any query has error
  - [x] 3.4 Ensure graceful degradation
    - Show error state rather than crashing
    - Preserve existing loading state handling

**Component Pattern:**
```tsx
import { ExclamationTriangleIcon } from '@radix-ui/react-icons';
import { Alert, AlertDescription, AlertTitle } from '@kit/ui/alert';

// In component:
const { data: analytics, isLoading: analyticsLoading, isError: analyticsError, error: analyticsErrorObj } = useQuery({...});

// Error handling:
if (analyticsError || comparisonError || revenueError) {
  return (
    <Alert variant="destructive">
      <ExclamationTriangleIcon className="h-4 w-4" />
      <AlertTitle>Access Denied</AlertTitle>
      <AlertDescription>
        You need super admin privileges to view this data.
      </AlertDescription>
    </Alert>
  );
}
```

**Acceptance Criteria:**
- Error states extracted from all useQuery hooks
- Alert component displays for access denied errors
- User sees clear message about needing super admin privileges
- Component does not crash on RPC errors

---

### Testing & Verification

#### Task Group 4: Integration Testing and Verification
**Dependencies:** Task Groups 1-3

- [ ] 4.0 Verify complete implementation
  - [ ] 4.1 Review tests from Task Groups 1-3
    - Confirm RLS policy tests pass (2 tests)
    - Confirm RPC function authorization tests pass (3 tests)
    - Confirm frontend error handling tests pass (2 tests)
    - Total: approximately 7 tests
  - [ ] 4.2 Manual verification checklist
    - Log in as super admin user (with MFA enabled)
    - Navigate to `/admin/usage` - verify Usage Overview displays data
    - Navigate to `/admin/usage/analytics` - verify Analytics Dashboard displays data
    - Navigate to `/admin/usage/realtime` - verify Realtime Monitor works
  - [ ] 4.3 Security verification
    - Log in as regular authenticated user (non-super-admin)
    - Attempt to call RPC functions directly via Supabase client
    - Verify error: 'Access denied: Super admin privileges required'
    - Verify frontend shows proper error message
  - [ ] 4.4 Run feature-specific tests only
    - Run ONLY tests related to this spec's feature
    - Do NOT run the entire application test suite
    - Verify all security-related tests pass

**Acceptance Criteria:**
- All 7 feature-specific tests pass
- Super admin can access all three usage admin pages
- Non-super-admin receives access denied error
- No security vulnerabilities remain

---

## Execution Order

Recommended implementation sequence:

1. **Task Group 1: Super Admin RLS Policies** (Database foundation)
   - Enables direct table access for super admins
   - Required for any direct queries to usage tables

2. **Task Group 2: Secure RPC Functions** (Security hardening)
   - Closes security vulnerability in analytics functions
   - Ensures only super admins can see system-wide data

3. **Task Group 3: Frontend Error Handling** (User experience)
   - Handles new authorization errors gracefully
   - Provides clear feedback when access denied

4. **Task Group 4: Integration Testing** (Verification)
   - Confirms all components work together
   - Validates security requirements met

---

## Key Files Modified

### Database Files
- `/apps/web/supabase/schemas/14-super-admin.sql` - Updated with `usage_alerts` and `usage_tracking` policies
- `/apps/web/supabase/migrations/20251207120000_fix_admin_usage_analytics_security.sql` - New migration with RLS policies and secured RPC functions

### Frontend Files
- `/apps/web/app/admin/usage/analytics/_components/usage-analytics-dashboard.tsx` - Added error handling for access denied

---

## Notes

- **NEVER run `pnpm supabase:web:reset`** - This destroys all data
- All migrations use DROP IF EXISTS + CREATE pattern for idempotency
- RPC functions keep GRANT to authenticated - the function itself handles authorization
- The `is_super_admin()` function already exists and checks MFA + JWT role
- Follow existing patterns in `14-super-admin.sql` for consistency

## Next Steps for User

To apply the migration, run:
```bash
pnpm --filter web supabase db push
pnpm supabase:web:typegen
```
