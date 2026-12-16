# Role Filtering Implementation

## Overview
Implemented role filtering based on account type to ensure LSP accounts only see LSP-specific roles and shipper accounts only see shipper-specific roles. Backend/system roles are hidden from client views.

## Changes Made

### 1. Role Filtering Logic
Created `/apps/web/app/home/[account]/settings/roles/_lib/role-filters.ts`:
- Defines hidden backend roles (owner, member, invoice_*, customer, vendor)
- Defines LSP-specific roles (lsp_account_manager, lsp_owner, etc.)
- Defines shipper-specific roles (shipper_account_manager, shipper_procurement_manager, etc.)
- `filterRolesByAccountType()` function filters roles based on account type

### 2. Updated Components

#### Roles List Page
Updated `/apps/web/app/home/[account]/settings/roles/page.tsx`:
- Fetches account type from database
- Passes account type to RolesList component

#### Roles List Component  
Updated `/apps/web/app/home/[account]/settings/roles/_components/roles-list.tsx`:
- Accepts accountType prop
- Filters roles using `filterRolesByAccountType()` before display
- Shows only relevant roles based on account context

#### Roles Data Provider
Updated `/packages/features/team-accounts/src/components/members/roles-data-provider.tsx`:
- Changed from using vendor_relationships to account_type for determining account type
- Filters available roles for member assignment based on account type
- LSP accounts see LSP roles + customer role
- Shipper accounts see shipper roles + vendor role

### 3. Role Display Labels
Updated `/packages/features/team-accounts/src/lib/role-helpers.ts`:
- Removed redundant prefixes from role labels
- "LSP Account Manager" → "Account Manager"
- "Shipper Account Manager" → "Account Manager"
- Labels are now concise since they only show in their respective contexts

## Testing

### LSP Account View
When accessing Roles & Permissions in an LSP account:
- Should see: Account Manager, LSP Owner, Operations Manager, Billing Specialist, Viewer
- Should NOT see: owner, member, invoice roles, shipper roles

### Shipper Account View  
When accessing Roles & Permissions in a shipper account:
- Should see: Account Manager, Procurement Manager, Operations Coordinator, Finance Controller, Auditor
- Should NOT see: owner, member, invoice roles, LSP roles

### Member Management
When adding/updating team members:
- LSP accounts can assign LSP roles and customer role
- Shipper accounts can assign shipper roles and vendor role
- Hidden backend roles are never shown in the UI

## Implementation Details

### Account Type Detection
```typescript
// Get account type from database
const { data: accountData } = await supabase
  .from('accounts')
  .select('account_type')
  .eq('id', accountId)
  .single();
```

### Role Filtering
```typescript
// Filter roles based on account type
const filteredRoles = filterRolesByAccountType(roles, accountType);
```

### Backwards Compatibility
- If account_type is not set, defaults to shipper behavior
- Ensures existing functionality continues to work

## Benefits
1. **Cleaner UI**: Users only see roles relevant to their account type
2. **Reduced Confusion**: No more seeing internal/backend roles
3. **Better UX**: Role labels are concise and context-appropriate
4. **Security**: Backend roles remain hidden from client views