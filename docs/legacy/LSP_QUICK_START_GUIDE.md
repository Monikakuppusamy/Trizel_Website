# LSP Account Creation - Quick Start Guide

## Current State Summary

### ✅ What's Already Done
1. **LSP Roles** - All 5 LSP-specific roles created with proper hierarchy
2. **Account Types** - Database supports LSP/Shipper distinction
3. **Basic Onboarding** - Vendor onboarding flow exists at `/vendor-onboarding`
4. **Navigation Config** - Structure exists but needs LSP-specific routes

### ❌ What's Missing
1. **LSP Business Profile** - No dedicated profile table/schema
2. **Enhanced Onboarding** - Current flow is minimal
3. **LSP Dashboard** - Using default routes, no LSP-specific pages
4. **Bi-directional Invites** - Only Shipper→LSP works currently

## Immediate Implementation Steps

### Step 1: Create LSP Profile Schema (Day 1)

```sql
-- Create the migration file
-- File: /apps/web/supabase/migrations/20250711195000_lsp_profiles.sql

CREATE TABLE public.lsp_profiles (
  id uuid PRIMARY KEY DEFAULT extensions.uuid_generate_v4(),
  account_id uuid REFERENCES public.accounts(id) ON DELETE CASCADE UNIQUE,
  
  -- Company Information
  legal_name text NOT NULL,
  trading_name text,
  tax_id text NOT NULL,
  website_url text,
  
  -- Services
  freight_modes text[] NOT NULL DEFAULT '{}',
  service_types text[] NOT NULL DEFAULT '{}',
  
  -- Status
  profile_complete boolean DEFAULT false,
  onboarding_step text DEFAULT 'company_info',
  
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

-- Enable RLS
ALTER TABLE public.lsp_profiles ENABLE ROW LEVEL SECURITY;

-- RLS Policies
CREATE POLICY "LSP can view own profile" ON public.lsp_profiles
  FOR SELECT TO authenticated
  USING (account_id IN (
    SELECT account_id FROM public.accounts_memberships
    WHERE user_id = auth.uid()
  ));

CREATE POLICY "LSP can update own profile" ON public.lsp_profiles
  FOR UPDATE TO authenticated
  USING (public.has_permission(auth.uid(), account_id, 'settings.manage'));
```

### Step 2: Update Navigation for LSP (Day 1)

```typescript
// Update: /apps/web/config/team-account-navigation-enhanced.config.tsx

const getLSPRoutes = (account: string) => [
  {
    label: 'LSP Portal',
    children: [
      {
        label: 'Dashboard',
        path: `/home/${account}`,
        Icon: <LayoutDashboard className={iconClasses} />,
        end: true,
      },
      {
        label: 'My Customers',
        path: `/home/${account}/customers`,
        Icon: <Building2 className={iconClasses} />,
      },
      {
        label: 'Rate Cards',
        path: `/home/${account}/rate-cards`,
        Icon: <DollarSign className={iconClasses} />,
      },
      {
        label: 'RFQs',
        path: `/home/${account}/rfqs`,
        Icon: <FileText className={iconClasses} />,
      },
    ],
  },
  {
    label: 'Settings',
    children: [
      {
        label: 'Company Profile',
        path: `/home/${account}/settings/profile`,
        Icon: <Building2 className={iconClasses} />,
      },
      {
        label: 'Team Members',
        path: `/home/${account}/settings/members`,
        Icon: <Users className={iconClasses} />,
      },
    ],
  },
];
```

### Step 3: Create Onboarding Wizard (Day 2-3)

```typescript
// File: /apps/web/app/onboarding/lsp/page.tsx

import { redirect } from 'next/navigation';
import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { LSPOnboardingWizard } from './_components/lsp-onboarding-wizard';

export default async function LSPOnboardingPage() {
  const client = getSupabaseServerClient();
  const { data: { user } } = await client.auth.getUser();
  
  if (!user) {
    redirect('/auth/sign-in');
  }
  
  // Check if profile exists
  const { data: profile } = await client
    .from('lsp_profiles')
    .select('*')
    .single();
    
  if (profile?.profile_complete) {
    redirect('/home');
  }
  
  return <LSPOnboardingWizard initialStep={profile?.onboarding_step} />;
}
```

### Step 4: Redirect After LSP Account Creation (Day 2)

```typescript
// Update: /apps/web/app/home/[account]/page.tsx

// Add to TeamAccountHomePage
const { data: lspProfile } = await client
  .from('lsp_profiles')
  .select('profile_complete')
  .eq('account_id', account.id)
  .single();

if (account.account_type === 'lsp' && !lspProfile?.profile_complete) {
  redirect('/onboarding/lsp');
}
```

## Testing the Implementation

### 1. Create New LSP Account
```bash
# Test flow:
1. Sign up → Choose "LSP" account type
2. Should redirect to /onboarding/lsp
3. Complete multi-step wizard
4. Access full LSP dashboard
```

### 2. Existing LSP Without Profile
```sql
-- Check existing LSPs without profiles
SELECT a.id, a.name, a.created_at
FROM public.accounts a
LEFT JOIN public.lsp_profiles p ON a.id = p.account_id
WHERE a.account_type = 'lsp' AND p.id IS NULL;
```

### 3. Test LSP-Specific Navigation
```bash
# After implementation:
1. Login as LSP account
2. Should see "My Customers" instead of "Vendor Management"
3. Should see "Company Profile" in settings
```

## Common Issues & Solutions

### Issue 1: LSP Can't Access Their Profile
**Solution**: Check RLS policies and ensure LSP role has 'settings.manage' permission

### Issue 2: Navigation Not Updating
**Solution**: Clear Next.js cache and check account_type is properly set

### Issue 3: Onboarding Loop
**Solution**: Ensure profile_complete flag is set after wizard completion

## Next Week's Tasks

1. **Week 2**: Build customer management page
2. **Week 3**: Implement bi-directional invitations
3. **Week 4**: Add verification workflow

---

*Quick Start Guide Version: 1.0*
*Created: January 11, 2025*
*For: LSP Account Implementation Sprint*