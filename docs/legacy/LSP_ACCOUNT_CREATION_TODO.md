# LSP Account Creation & Onboarding - TODO List

## Current State Analysis

### What's Already Implemented ✅

1. **Account Type System**
   - Database has `account_type` field (LSP/Shipper)
   - Team creation dialog allows selecting between LSP and Shipper
   - Account type specific navigation configured
   - LSP accounts currently use default routes (same as general accounts)

2. **LSP-Specific Roles**
   - LSP Account Manager (hierarchy: 11) - Acts as owner
   - LSP Owner (hierarchy: 12) - Legacy compatibility
   - LSP Operations Manager (hierarchy: 13)
   - LSP Billing Specialist (hierarchy: 14)
   - LSP Viewer (hierarchy: 15)
   - All with appropriate permission mappings

3. **Vendor Management (From Shipper Perspective)**
   - Vendor relationships table linking LSPs to Shippers
   - Vendor invitation system using team invites
   - Rate card submission workflow
   - Approval chains and notifications
   - LSPs can join shipper teams as vendors

4. **Navigation Configuration**
   - Separate navigation configs for Shipper, LSP, and Vendor routes
   - LSP routes currently fallback to default routes
   - Vendor routes show limited portal access when viewing shipper accounts

5. **Vendor Onboarding Flow** 
   - Basic vendor onboarding form exists at `/vendor-onboarding`
   - Handles vendor invitations from shippers
   - Prompts for LSP account creation if not logged in
   - Basic company information collection

### What's Missing for Complete LSP Account Creation ❌

## 1. Enhanced LSP Business Profile & Onboarding

### Database Schema Required
```sql
-- LSP Business Profile (from marketplace plan)
CREATE TABLE public.lsp_profiles (
  id uuid PRIMARY KEY DEFAULT extensions.uuid_generate_v4(),
  account_id uuid REFERENCES public.accounts(id) ON DELETE CASCADE,
  
  -- Company Information
  legal_name text NOT NULL,
  trading_name text,
  tax_id text NOT NULL,
  date_established date,
  website_url text,
  company_size text CHECK (company_size IN ('small', 'medium', 'large', 'enterprise')),
  
  -- Services
  freight_modes text[] NOT NULL, -- ['air', 'sea', 'road', 'rail']
  service_types text[] NOT NULL, -- ['freight_forwarding', 'customs_clearance', 'warehousing']
  special_capabilities text[], -- ['dangerous_goods', 'cold_chain', 'oversized']
  
  -- Geographic Coverage
  regions_covered jsonb NOT NULL, -- {regions: [{name, countries: []}]}
  primary_ports text[],
  
  -- Certifications
  certifications jsonb, -- [{type, number, expiry_date, issuer}]
  insurance_coverage jsonb, -- {type, amount, currency, expiry}
  
  -- Banking
  banking_details jsonb, -- Encrypted
  payment_terms text,
  preferred_currency text DEFAULT 'USD',
  
  -- Status
  verification_status text DEFAULT 'pending',
  verified_at timestamptz,
  verified_by uuid REFERENCES auth.users(id),
  
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);
```

### Implementation Tasks

#### Phase 1: LSP Onboarding Form (Priority: HIGH)
1. **Create LSP onboarding flow after account creation**
   - [ ] Design multi-step onboarding wizard
   - [ ] Company information form
   - [ ] Service capabilities selection
   - [ ] Geographic coverage configuration
   - [ ] Certifications upload
   - [ ] Banking details (encrypted storage)

2. **Files to create/modify**:
   ```
   /apps/web/app/onboarding/
     /lsp/
       /page.tsx                          # Main onboarding page
       /_components/
         /lsp-onboarding-wizard.tsx       # Multi-step wizard
         /company-info-step.tsx           # Company details
         /services-step.tsx               # Service capabilities
         /coverage-step.tsx               # Geographic coverage
         /certifications-step.tsx         # Certificates upload
         /banking-step.tsx                # Payment details
       /_lib/
         /server/
           /lsp-onboarding-actions.ts     # Server actions
   ```

3. **Onboarding flow**:
   - After LSP account creation, redirect to `/onboarding/lsp`
   - Prevent access to main app until onboarding complete
   - Save progress between steps
   - Validate each step before proceeding

## 2. LSP-Specific Roles & Permissions ✅ ALREADY IMPLEMENTED

### Existing LSP Roles in System
1. **LSP Account Manager** (hierarchy: 11)
   - Acts as owner for LSP accounts
   - Full control permissions
   - Can manage roles, billing, settings, members, invites

2. **LSP Owner** (hierarchy: 12)
   - Legacy role kept for compatibility
   - Same permissions as LSP Account Manager

3. **LSP Operations Manager** (hierarchy: 13)
   - Can manage settings
   - Create/edit rate cards
   - Process operations

4. **LSP Billing Specialist** (hierarchy: 14)
   - Can manage billing
   - Process invoices
   - Handle payments

5. **LSP Viewer** (hierarchy: 15)
   - Read-only access
   - No specific permissions

### Implementation Tasks
- [x] LSP-specific roles already in database ✅
- [x] Role-permission mappings created ✅
- [ ] Update UI to show LSP role options during member invitation
- [ ] Add role descriptions in UI for clarity
- [ ] Test role-based access for LSP features

## 3. LSP Dashboard & Features

### LSP-Specific Pages Needed
1. **Dashboard** (`/home/[account]/dashboard`)
   - [ ] Overview of all customers
   - [ ] Pending rate card approvals
   - [ ] Recent RFQs
   - [ ] Performance metrics

2. **Customer Management** (`/home/[account]/customers`)
   - [ ] List of connected shippers
   - [ ] Customer details and history
   - [ ] Rate cards per customer
   - [ ] Performance by customer

3. **Rate Card Management** (`/home/[account]/rate-cards`)
   - [ ] Already exists but needs LSP view
   - [ ] Bulk rate card management
   - [ ] Rate card templates
   - [ ] Version control view

4. **RFQ Management** (`/home/[account]/rfqs`)
   - [ ] Incoming RFQ list
   - [ ] Bid submission interface
   - [ ] RFQ history
   - [ ] Win/loss analytics

5. **Reports & Analytics** (`/home/[account]/reports`)
   - [ ] Revenue reports
   - [ ] Customer analytics
   - [ ] Lane performance
   - [ ] Invoice summary

## 4. Connection Management (LSP → Shipper)

### Current State
- Only shippers can invite LSPs
- LSPs join as "vendors" in shipper accounts

### Required Enhancement
- LSPs should be able to invite shippers
- Bi-directional connection system
- Connection status management

### Implementation Tasks
1. **Database changes**:
   - [ ] Update vendor_invitations to support LSP→Shipper flow
   - [ ] Add connection status tracking
   - [ ] Create connection approval workflow

2. **UI Components**:
   - [ ] LSP customer invitation dialog
   - [ ] Connection request management
   - [ ] Approval/rejection flow

## 5. LSP Settings & Configuration

### Required Settings Pages
1. **Company Profile** (`/home/[account]/settings/profile`)
   - [ ] Edit company information
   - [ ] Update service capabilities
   - [ ] Manage certifications

2. **Coverage Areas** (`/home/[account]/settings/coverage`)
   - [ ] Add/remove service regions
   - [ ] Configure lane preferences
   - [ ] Set capacity limits

3. **Pricing Templates** (`/home/[account]/settings/pricing`)
   - [ ] Create rate card templates
   - [ ] Set default markups
   - [ ] Configure surcharges

4. **Integration Settings** (`/home/[account]/settings/integrations`)
   - [ ] API keys management
   - [ ] Webhook configuration
   - [ ] Third-party connections

## 6. Verification & Compliance

### Admin Verification Flow
1. **Verification Dashboard** (`/admin/lsp-verification`)
   - [ ] List of pending LSP accounts
   - [ ] Document review interface
   - [ ] Approval/rejection actions
   - [ ] Verification history

2. **Verification Process**:
   - [ ] Document validation
   - [ ] Business registration check
   - [ ] Insurance verification
   - [ ] Certification validation

## Implementation Priority Order

### Week 1: Foundation
1. Create LSP profile database schema
2. Build onboarding wizard UI
3. Implement company info and services steps
4. Create server actions for data storage

### Week 2: Onboarding Completion
1. Complete remaining onboarding steps
2. Add file upload for certifications
3. Implement encrypted banking details
4. Create onboarding completion flow

### Week 3: LSP Dashboard
1. Build LSP-specific dashboard
2. Create customer management page
3. Enhance rate card page for LSP view
4. Add basic analytics widgets

### Week 4: Features & Polish
1. Implement bi-directional connections
2. Add LSP settings pages
3. Create verification workflow
4. Testing and bug fixes

## Migration Considerations

### For Existing LSP Accounts
1. Check which accounts are type 'lsp' without profiles
2. Create migration flow to complete profiles
3. Show onboarding prompt for incomplete profiles
4. Grandfather existing verified accounts

### SQL Migration Needed
```sql
-- Check LSP accounts without profiles
SELECT a.id, a.name, a.created_at
FROM public.accounts a
LEFT JOIN public.lsp_profiles p ON a.id = p.account_id
WHERE a.account_type = 'lsp' AND p.id IS NULL;

-- Create default profiles for existing LSPs
INSERT INTO public.lsp_profiles (
  account_id, 
  legal_name, 
  verification_status
)
SELECT 
  id, 
  name, 
  'pending'
FROM public.accounts
WHERE account_type = 'lsp'
AND id NOT IN (SELECT account_id FROM public.lsp_profiles);
```

## Success Criteria

1. **Onboarding Completion Rate**: > 80% of LSPs complete full profile
2. **Time to Onboard**: < 15 minutes average
3. **Verification Turnaround**: < 24 hours
4. **Feature Adoption**: LSPs use at least 3 features daily
5. **Connection Success**: > 60% of invitations accepted

## Technical Implementation Notes

### Existing Infrastructure to Leverage

1. **Account Type System**
   - `account_type` field already in accounts table
   - Team creation dialog supports LSP/Shipper selection
   - Navigation configuration exists but needs LSP-specific routes

2. **Role System**
   - LSP roles already created in migration `20250708230000_implement_planned_roles_system.sql`
   - Hierarchy levels properly set (11-15 for LSP roles)
   - Permission mappings complete

3. **Vendor Onboarding**
   - Basic flow exists at `/vendor-onboarding`
   - Handles LSP account creation prompts
   - Can be enhanced for full LSP onboarding

### Key Implementation Priorities

1. **LSP Profile Schema** (Week 1)
   - Create migration for `lsp_profiles` table
   - Add RLS policies for LSP profile access
   - Create profile management UI

2. **Enhanced Onboarding** (Week 1-2)
   - Extend existing vendor onboarding flow
   - Add multi-step wizard for complete profile
   - Integrate with existing account creation

3. **LSP Dashboard** (Week 2-3)
   - Create LSP-specific routes in navigation config
   - Build customer management interface
   - Adapt existing rate card views for LSP perspective

4. **Bi-directional Connections** (Week 3-4)
   - Extend vendor_relationships for LSP→Shipper invites
   - Create connection request UI
   - Implement approval workflow

## Next Steps

### Immediate Actions (This Week)

1. **Create LSP Profile Migration**
   ```bash
   pnpm --filter web supabase:db:diff -f lsp_profiles
   ```

2. **Update Navigation Config**
   - Modify `team-account-navigation-enhanced.config.tsx`
   - Add LSP-specific routes instead of fallback

3. **Extend Vendor Onboarding**
   - Use existing `/vendor-onboarding` as base
   - Add profile completion steps

### Development Sequence

1. **Day 1-2**: Database schema and migrations
2. **Day 3-5**: Onboarding wizard UI
3. **Week 2**: LSP dashboard and customer management
4. **Week 3**: Bi-directional connections
5. **Week 4**: Settings, verification, and polish

### Testing Scenarios

1. **New LSP Registration**
   - Sign up → Choose LSP → Complete profile → Verification

2. **Existing LSP Enhancement**
   - Login → Profile incomplete prompt → Complete profile

3. **Connection Flows**
   - LSP invites Shipper → Shipper accepts → Rate card submission
   - Shipper invites LSP → LSP accepts → Profile visible

### Success Metrics

1. **Onboarding**: < 15 minutes to complete
2. **Profile Completion**: > 80% fill rate
3. **Connection Success**: > 60% acceptance rate
4. **Feature Adoption**: 3+ features used daily

---

*Created: January 11, 2025*
*Updated: January 11, 2025*
*Priority: HIGH - Core marketplace functionality*
*Estimated Effort: 4 weeks with focused development*
*Dependencies: Existing vendor management system*