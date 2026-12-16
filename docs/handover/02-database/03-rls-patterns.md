# RLS Patterns

Row Level Security (RLS) is the primary data isolation mechanism in Trizel. Every table containing tenant data has RLS enabled. This document covers the patterns, helper functions, and security rules.

---

## Fundamental Rule

**Every table with an `account_id` column must have RLS enabled.**

```sql
ALTER TABLE "public"."my_table" ENABLE ROW LEVEL SECURITY;
```

After enabling RLS, all queries return zero rows unless a policy explicitly grants access. This is a deny-by-default model.

---

## RLS Helper Functions

These functions are defined in the schema files and used throughout all RLS policies. They are the building blocks -- never write raw membership checks in policies.

### has_role_on_account(account_id, role?)

**File**: `05-memberships.sql`
**Signature**: `public.has_role_on_account(account_id uuid, account_role varchar(50) DEFAULT NULL) RETURNS boolean`
**Type**: `SECURITY DEFINER` (bypasses RLS on `accounts_memberships` to avoid circular dependency)

Checks if `auth.uid()` is a member of the given account. Optionally checks for a specific role.

```sql
-- Any role on the account
public.has_role_on_account(account_id)

-- Specific role
public.has_role_on_account(account_id, 'admin')
```

### has_permission(user_id, account_id, permission)

**File**: `06-roles-permissions.sql`
**Signature**: `public.has_permission(user_id uuid, account_id uuid, permission_name app_permissions) RETURNS boolean`

Joins `accounts_memberships` with `role_permissions` to check if the user's role on the account grants the specified permission.

```sql
public.has_permission(auth.uid(), account_id, 'invoices.manage'::app_permissions)
```

### is_account_owner(account_id)

**File**: `03-accounts.sql`
**Signature**: `public.is_account_owner(account_id uuid) RETURNS boolean`

Checks if `auth.uid()` is the `primary_owner_user_id` of the account.

### is_team_member(account_id, user_id)

**File**: `05-memberships.sql`
**Signature**: `public.is_team_member(account_id uuid, user_id uuid) RETURNS boolean`
**Type**: `SECURITY DEFINER`

Checks if `user_id` is a member of `account_id`, but only if the caller (`auth.uid()`) also has access to the account. Prevents one user from probing another user's memberships.

### can_action_account_member(target_account_id, target_user_id)

**File**: `05-memberships.sql`
**Signature**: `public.can_action_account_member(target_team_account_id uuid, target_user_id uuid) RETURNS boolean`

Complex permission check for member management:
1. Prevents self-modification
2. Account owner can action anyone
3. Cannot action the primary owner
4. Requires `members.manage` permission
5. Caller must have a higher hierarchy level than the target

### is_super_admin()

**File**: `14-super-admin.sql`
**Signature**: `public.is_super_admin() RETURNS boolean`

Checks if `auth.jwt() -> user_metadata -> role = 'super-admin'`.

### is_account_team_member(target_account_id)

**File**: `05-memberships.sql`
**Signature**: `public.is_account_team_member(target_account_id uuid) RETURNS boolean`

Checks if the target account ID belongs to a team the caller is also a member of. Used for the accounts read policy to allow team members to see each other's personal account records.

---

## Standard Policy Patterns

### Pattern 1: Account Member Read Access

The most common pattern. Members of an account can read its data.

```sql
CREATE POLICY "table_read" ON public.my_table
FOR SELECT TO authenticated
USING (
    public.has_role_on_account(account_id)
);
```

### Pattern 2: Owner or Member Read

For the `accounts` table itself, where both the owner and members need access:

```sql
CREATE POLICY "accounts_read" ON public.accounts
FOR SELECT TO authenticated
USING (
    (SELECT auth.uid()) = primary_owner_user_id
    OR public.has_role_on_account(id)
    OR public.is_account_team_member(id)
);
```

### Pattern 3: Permission-Based Write Access

For mutations requiring a specific permission:

```sql
CREATE POLICY "invoices_manage" ON public.invoices
FOR ALL TO authenticated
USING (
    public.has_permission(auth.uid(), account_id, 'invoices.process'::app_permissions)
);
```

### Pattern 4: Cross-Account Vendor Access

Invoices are readable by both the owning account and the vendor account:

```sql
CREATE POLICY "invoices_read" ON public.invoices
FOR SELECT TO authenticated
USING (
    public.has_role_on_account(account_id)
    OR (
        vendor_account_id IS NOT NULL
        AND public.has_role_on_account(vendor_account_id)
    )
);
```

### Pattern 5: Self-Only Update

For the accounts table, only the owner can update:

```sql
CREATE POLICY "accounts_self_update" ON public.accounts
FOR UPDATE TO authenticated
USING ((SELECT auth.uid()) = primary_owner_user_id)
WITH CHECK ((SELECT auth.uid()) = primary_owner_user_id);
```

### Pattern 6: Global Read Tables

Some reference tables are readable by all authenticated users:

```sql
CREATE POLICY "carriers_read" ON public.carriers
FOR SELECT TO authenticated
USING (true);
```

---

## SECURITY DEFINER Functions

Functions marked `SECURITY DEFINER` execute with the privileges of the function creator (typically `postgres`), bypassing all RLS. They are extremely dangerous if not properly guarded.

### Safe Usage Rules

1. **Always validate access explicitly** before performing any operation
2. **Always set `search_path = ''`** to prevent search path injection attacks
3. **Document why SECURITY DEFINER is needed** (usually: avoiding circular RLS dependencies)

### Safe Pattern

```sql
CREATE OR REPLACE FUNCTION public.safe_function(target_account_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = '' AS $$
BEGIN
    -- MUST validate caller has permission FIRST
    IF NOT public.is_account_owner(target_account_id) THEN
        RAISE EXCEPTION 'Access denied: insufficient permissions';
    END IF;

    -- Now safe to proceed with elevated privileges
    UPDATE public.some_table SET ... WHERE account_id = target_account_id;
END;
$$;
```

### Dangerous Pattern (Never Do This)

```sql
-- NEVER: No access check, any authenticated user can call this
CREATE OR REPLACE FUNCTION public.dangerous_function()
RETURNS void LANGUAGE plpgsql SECURITY DEFINER AS $$
BEGIN
    DELETE FROM public.sensitive_table;  -- Anyone can trigger this!
END;
$$;
GRANT EXECUTE ON FUNCTION public.dangerous_function() TO authenticated;
```

---

## Admin Client (Bypassing RLS)

The Supabase admin client uses the `service_role` key, which bypasses all RLS policies. It is available server-side only.

```typescript
import { getSupabaseServerAdminClient } from '@kit/supabase/server-admin-client';

const adminClient = getSupabaseServerAdminClient();
// This client ignores ALL RLS policies
```

### When to Use Admin Client

- Super admin operations (managing all accounts)
- System operations (cron jobs, webhooks)
- Reading invitation data before a user has joined (no membership yet)
- Cross-account operations that cannot be expressed in RLS

### Required Safeguards

When using the admin client, you must manually validate:
1. The caller is authenticated
2. The caller has the required permissions (e.g., is super admin)
3. The operation is appropriate for the context

```typescript
async function adminOperation(userId: string) {
    const adminClient = getSupabaseServerAdminClient();

    // MANUAL AUTH CHECK - required because RLS is bypassed
    const currentUser = await getCurrentUser();
    if (!currentUser || !isSuperAdmin(currentUser)) {
        throw new Error('Unauthorized');
    }

    // Now safe to use adminClient
    const { data } = await adminClient.from('accounts').select('*');
}
```

---

## Views and Security

All database views must use `security_invoker=true`:

```sql
CREATE VIEW public.my_view
WITH (security_invoker = true)
AS SELECT ...
```

This ensures RLS policies are evaluated against the calling user, not the view creator. Without this, views would bypass RLS -- a critical security vulnerability.

---

## Storage RLS

Storage buckets have their own RLS policies on `storage.objects`. The pattern uses `kit.get_storage_filename_as_uuid()` to extract the account ID from the file path:

```sql
CREATE POLICY "account_image" ON storage.objects FOR ALL
USING (
    bucket_id = 'account_image'
    AND (
        kit.get_storage_filename_as_uuid(name) = auth.uid()
        OR public.has_role_on_account(kit.get_storage_filename_as_uuid(name))
    )
);
```

File paths must include the account ID so RLS can validate access. Convention: `bucket_name/account_id/filename.ext`.
