# Partner Module Complete Implementation Guide

**Last Updated**: September 2, 2025  
**Module Status**: Fully Implemented and Stable  
**Original Name**: Subcontractor Module (renamed to Partner)

## 🎯 Executive Summary

The Partner Module enables LSP-to-LSP partnerships where one LSP (partner) provides services to another LSP (primary LSP) with granular markup management at the charge code level. Partners join as team members with restricted access, similar to the vendor model but for LSP relationships.

**Key Achievement**: Successfully implemented partner rate card system with charge-level markup that remains hidden from partners while allowing LSPs full pricing control.

## 📋 Table of Contents

1. [Module Overview](#module-overview)
2. [Business Model](#business-model)
3. [Implementation History](#implementation-history)
4. [Technical Architecture](#technical-architecture)
5. [Issues Encountered and Fixed](#issues-encountered-and-fixed)
6. [Charge-Level Markup System](#charge-level-markup-system)
7. [User Flows](#user-flows)
8. [UI Components](#ui-components)
9. [Testing Guide](#testing-guide)
10. [Future Enhancements](#future-enhancements)

## 🔍 Module Overview

### What are Partners?

Partners are LSPs that provide logistics services to other LSPs. They are the LSP equivalent of vendors in the shipper-vendor relationship.

### Key Characteristics

- **Free Access**: Partners join as team members (no paid account required)
- **Limited Permissions**: "partner" role with restricted access
- **Rate Card Management**: Create and submit rate cards to primary LSP
- **Hidden Markup**: Never see the markup applied by primary LSP
- **Data Isolation**: Cannot see primary LSP's customers or pricing

### Comparison Matrix

| Aspect | Vendor | Customer | Partner |
|--------|--------|----------|---------|
| **Relationship** | Shipper → LSP | LSP → Shipper | LSP → LSP |
| **Access Model** | Team member in shipper | Team member in LSP | Team member in LSP |
| **Account Required** | No (free role) | No (free role) | No (free role) |
| **Rate Cards** | Uploads to shipper | Views LSP rates | Uploads to LSP |
| **Can See Markup** | No | No | No |
| **Can See End Users** | Yes (shipper) | N/A | No (hidden) |

## 💼 Business Model

### Partnership Flow

```mermaid
graph LR
    P[Partner LSP] -->|Submits Base Rates| L[Primary LSP]
    L -->|Adds Markup| L
    L -->|Offers Marked-up Rates| C[Customer]
    C -->|Sees Only LSP Rates| C
```

### Pricing Strategy

1. **Partner Sets Base Rates**: e.g., Ocean Freight: $1,000
2. **LSP Adds Charge-Level Markup**: 
   - Ocean Freight: +15% → $1,150
   - Documentation: -$10 → $40 (can be lower than partner rate)
3. **Customer Sees Final Price**: Only sees $1,150 (no partner visibility)

### Growth Path

```
Free Partner → Gains Experience → Becomes Paying LSP → Has Own Partners
```

## 📚 Implementation History

### Phase 1: Initial Subcontractor Implementation (July 2025)

**Original Files Created**:
- `/supabase/migrations/20250722000001_create_subcontractor_relationships.sql`
- `/supabase/migrations/20250722000002_add_subcontractor_permissions.sql`
- `/supabase/migrations/20250722000003_create_subcontractor_role.sql`
- `/supabase/migrations/20250722000004_create_subcontractor_rate_card_aggregation.sql`

**Initial Features**:
- Subcontractor relationships between LSPs
- Basic invitation system
- Role-based access control
- Charge code markup tables

### Phase 2: Rename to Partner (August 20, 2025)

**Migration Applied**: `20250820213810_rename_subcontractor_to_partner.sql`

**Changes**:
- All "subcontractor" terminology → "partner"
- Tables renamed: `subcontractor_*` → `partner_*`
- Role renamed: `subcontractor` → `partner`
- Permissions updated: `subcontractors.manage` → `partners.manage`

### Phase 3: Partner Rate Cards (August 23, 2025)

**Migrations**:
- `20250823001053_add_partner_relationship_to_rate_cards.sql`
- `20250823011111_update_submit_rate_card_for_partners.sql`
- Multiple fixes for column mismatches

**Implementation**:
- Added `partner_relationship_id` to rate_cards table
- Created partner-specific rate card components
- Fixed approval submission workflow
- Implemented CSV bulk import for partners

### Phase 4: Visibility and Display Fixes (August 26-27, 2025)

**Issues Fixed**:
1. **RLS Policy Issues**: 
   - Partners were seeing LSP template rate cards
   - LSP was seeing partner draft rate cards
   - Multiple conflicting SELECT policies

2. **Display Issues**:
   - Partner rate cards showing as "Unknown" in pending approvals
   - Incorrect data joins for partner accounts

**Solutions Applied**:
- `20250826211244_fix_partner_rate_cards_visibility_and_approvals.sql`
- `20250827003908_fix_partner_draft_visibility.sql`
- `20250827010000_remove_duplicate_rate_card_policies.sql`

## 🏗 Technical Architecture

### Database Schema

#### Core Tables

```sql
-- Partner Relationships
partner_relationships
├── id (uuid, primary key)
├── primary_lsp_account_id (references accounts)
├── partner_user_id (references auth.users) -- User-based relationship
├── partner_account_id (nullable) -- Only if partner has LSP account
├── partner_code (unique, e.g., "PARTNER-001")
├── status (active/inactive/pending)
├── markup_percentage (default markup)
└── markup_type (percentage/fixed/tiered)

-- Partner Invitations
partner_invitations
├── id (uuid, primary key)
├── primary_lsp_account_id
├── partner_email
├── invitation_token (unique)
├── status (pending/accepted/declined)
└── expires_at

-- Partner Charge Code Markups (Granular Control)
partner_charge_code_markups
├── id (uuid, primary key)
├── partner_relationship_id (references partner_relationships)
├── charge_code_id (references charge_codes)
├── markup_percentage (-100 to 1000)
├── markup_type (percentage/fixed/none)
├── fixed_markup_amount
├── minimum_markup_amount
├── maximum_markup_amount
├── is_active
├── priority (for conflicting rules)
└── effective_from/to

-- Rate Cards (Extended for Partners)
rate_cards
├── [existing columns]
└── partner_relationship_id (references partner_relationships)
```

### RLS Policies

#### Current Working Policy Structure

```sql
-- Single SELECT policy for rate_cards (after removing duplicates)
"rate_cards_select" ON public.rate_cards
USING (
    -- Partners: See only their own rate cards
    (partner_relationship_id IS NOT NULL AND 
     partner_user_id = auth.uid())
    OR
    -- LSP Members: See non-partner cards + non-draft partner cards
    (is_lsp_member AND (
        partner_relationship_id IS NULL OR
        approval_status != 'draft'
    ))
    OR
    -- Vendors: See their rate cards
    (is_vendor_member)
)
```

**Critical Learning**: Multiple SELECT policies are OR'd together in Supabase, so having overlapping policies causes the most permissive to win.

### Key Functions

```sql
-- Check if user is a partner
checkIsPartner(userId, accountId) → boolean

-- Get partner relationship
getPartnerRelationship(userId, lspAccountId) → relationship

-- Accept partner invitation
accept_partner_invitation(token) → success

-- Calculate markup amount
calculate_partner_markup_amount(
    original_amount,
    markup_percentage,
    markup_type,
    fixed_amount,
    min_amount,
    max_amount
) → final_amount
```

## 🐛 Issues Encountered and Fixed

### Issue 1: Partner Draft Cards Visible to LSP

**Problem**: LSP users could see partner draft rate cards when they shouldn't.

**Root Cause**: Multiple overlapping RLS policies, with "Users can view rate cards for their accounts" being too permissive.

**Solution**: 
1. Dropped duplicate policies
2. Consolidated into single `rate_cards_select` policy
3. Added explicit draft filtering for partner cards

### Issue 2: "Unknown" Vendor Name in Pending Approvals

**Problem**: Partner rate cards showed "Unknown" in the pending approvals list.

**Root Cause**: 
1. Incorrect join syntax: `partner_account:partner_user_id`
2. Duplicate `getPendingApprovals` functions with outdated logic

**Solution**:
1. Fixed join to properly fetch partner accounts
2. Removed duplicate function in `rate-card-list-with-tabs.tsx`
3. Updated to use centralized function from `rate-card-vendor-actions.ts`
4. Modified UI to check view-provided vendor_name first

### Issue 3: Database Column Mismatches

**Problem**: Multiple column name errors during approval submission.

**Sequence of Fixes**:
1. `partner_name` → `partner_code`
2. `updated_at` → `last_modified`
3. Removed non-existent columns: `link_text`, `data`, `priority`
4. `message` → `body` in notifications
5. Added missing `account_id` to approvals

**Learning**: Always check current schema before creating migrations.

### Issue 4: Partners Not Redirected to Partner Pages

**Problem**: Partners accessing `/rate-cards` saw vendor view instead of partner view.

**Solution**: Added partner check in main rate cards page with redirect:
```typescript
if (isPartner) {
    redirect(`/home/${accountSlug}/partners/rate-cards`);
}
```

## 🔧 Recent Critical Fixes (September 2025)

### Issue 5: Partner Rate Card Assignment and Markup Issues

**Problem**: Multiple critical issues when assigning approved partner rate cards to customers:
- No markup dialog appearing for partner cards
- Assignment errors with missing charges/lanes  
- Wrong approval status on customer copies
- Template becoming archived after assignment

**Root Cause Analysis**:
1. **Column mapping mismatches** between code and actual database schema
2. **Wrong field targeting** - Using `parent_rate_card_id` instead of `source_rate_card_id`
3. **API route errors** - Using incorrect column names for fetching charges
4. **Markup application failures** - Field name mismatches in charge updates

**Solutions Implemented**:

#### Fix 1: Database Function Corrections (Migration: `20250901214301`)
```sql
-- Fixed partner assignment function with correct column mappings
-- Ensured customer copies get 'draft' status instead of 'approved'
-- Used source_rate_card_id instead of parent_rate_card_id to avoid versioning
```

#### Fix 2: API Route Column Fixes
```typescript
// Fixed /api/rate-cards/[id]/charges/route.ts
// Changed from incorrect port_of_loading_code to actual schema columns
.select(`
  id, origin_location_code, port_of_loading_code, port_of_discharge_code,
  charges: rate_card_charges(...)
`)
```

#### Fix 3: Markup Application Logic
```typescript
// Fixed lsp-rate-card-actions.ts
// Changed from 'amount' to 'charge_amount' to match database schema
await client.from('rate_card_charges').update({
  charge_amount: finalAmount,  // Was: amount: finalAmount
  template_snapshot: { original_amount, markup_type, markup_value }
})
```

#### Fix 4: Partner Card Detection
```typescript
// Enhanced rate card queries to include partner_relationship_id
// Improved markup flow detection for partner vs non-partner cards
```

### Issue 6: Validity Date Management System

**Problem**: Complex issues with rate card validity dates:
- Rate cards showing "01/01/1970" instead of actual dates
- Date picker opening to current date instead of existing field value
- Date saving causing timezone shifts (Sep 30 → Sep 29)
- Rate card list showing old dates while lane pairs showed correct dates

**Root Cause Analysis**:
1. **Date storage hierarchy** - Dates stored at lane pair level, not rate card level
2. **Timezone conversion issues** - `toISOString()` shifting dates by ±1 day
3. **Field mapping confusion** - Rate card vs lane pair date fields
4. **Missing date synchronization** - Lane pair updates not propagating to rate card level

**Solutions Implemented**:

#### Fix 1: Enhanced Date Picker UX
```typescript
// Added month/year dropdowns and proper initialization
<CalendarComponent
  defaultMonth={field.value ? new Date(field.value) : new Date()}
  captionLayout="dropdown"
  startMonth={new Date(2020, 0)}
  endMonth={new Date(2030, 11)}
/>
```

#### Fix 2: Timezone-Safe Date Handling
```typescript
// New helper functions for timezone-safe date operations
function formatDateForDatabase(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function parseDateFromDatabase(dateString: string): Date | undefined {
  if (dateString.match(/^\d{4}-\d{2}-\d{2}$/)) {
    const [year, month, day] = dateString.split('-').map(Number);
    return new Date(year, month - 1, day); // Local timezone
  }
  return new Date(dateString);
}
```

#### Fix 3: Date Field Mapping
```typescript
// Fixed form to update correct lane validity fields
onEffectiveFromChange={(date) => updateLanePair(index, 'lane_valid_from', date)}
onEffectiveToChange={(date) => updateLanePair(index, 'lane_valid_to', date)}
```

#### Fix 4: Rate Card Date Synchronization
```typescript
// Auto-sync rate card dates from lane pairs after updates
const earliestFrom = MIN(lane_valid_from OR effective_from);
const latestTo = MAX(lane_valid_to OR effective_to);
await supabase.from('rate_cards').update({
  effective_from: earliestFrom,
  effective_to: latestTo
}).eq('id', rateCardId);
```

#### Fix 5: Form Button Type Fixes
```typescript
// Fixed unintended form submissions causing redirects
<Button type="button" onClick={onAddCharge} size="sm">
  Add Charge
</Button>
```

### Issue 7: Date Migration and Initialization (Migration: `20250901223000`)

**Problem**: Existing rate cards with null dates not showing validity periods.

**Solution**: 
```sql
-- Sync existing rate card dates from lane pairs when rate card dates are null
UPDATE rate_cards rc SET 
  effective_from = COALESCE(rc.effective_from, lp.min_from),
  effective_to = COALESCE(rc.effective_to, lp.max_to)
FROM (
  SELECT rate_card_id,
    MIN(LEAST(lane_valid_from, effective_from)) as min_from,
    MAX(GREATEST(lane_valid_to, effective_to)) as max_to
  FROM rate_card_lane_pairs
  GROUP BY rate_card_id
) lp
WHERE rc.id = lp.rate_card_id AND rc.effective_from IS NULL;
```

### **Status**: ✅ All Issues Resolved

All partner rate card assignment and date management issues have been successfully resolved:
- ✅ Partner rate cards properly assigned with markup
- ✅ Charges and lane pairs correctly copied
- ✅ Validity dates display and save correctly
- ✅ Date picker provides proper UX with dropdowns
- ✅ No more timezone-related date shifts
- ✅ Rate card list shows synchronized validity periods

## 💰 Charge-Level Markup System

### Overview

The markup system operates at the **charge code level**, not the rate card level, providing granular pricing control.

### Features

1. **Bulk Application**: Apply same markup to all charges
2. **Individual Override**: Adjust specific charge codes
3. **Flexible Types**: 
   - Percentage (e.g., +15%)
   - Fixed amount (e.g., +$50)
   - Discount (e.g., -10% or -$20)
4. **Limits**: Min/max markup amounts
5. **Priority Rules**: Handle conflicts with priority levels

### Implementation Flow

```mermaid
graph TD
    A[Partner Rate Card] -->|LSP Assigns to Customer| B[Markup Dialog]
    B -->|Bulk Apply 10%| C[All Charges +10%]
    C -->|Override Specific| D[Ocean Freight +15%]
    D -->|Override Specific| E[Documentation -$10]
    E -->|Create| F[Customer Rate Card]
    F -->|Post-Creation| G[LSP Can Add More Charges]
```

### Markup Dialog UI Design

```
┌─────────────────────────────────────────────────────────────────┐
│  Apply Markup to Partner Rate Card                             │
├─────────────────────────────────────────────────────────────────┤
│  Quick Actions:                                                │
│  [Apply 10% to All] [Apply 15% to All] [Reset All]           │
│                                                                │
│  Individual Charge Markups:                                    │
│  ┌──────────────────────────────────────────────────────────┐ │
│  │ Charge         | Base  | Type      | Value | Final      │ │
│  ├──────────────────────────────────────────────────────────┤ │
│  │ Ocean Freight  | $1000 | Percent   | +15%  | $1150      │ │
│  │ Documentation  | $50   | Fixed     | -$10  | $40        │ │
│  │ Terminal       | $200  | Percent   | +10%  | $220       │ │
│  │ Customs        | $150  | None      | 0     | $150       │ │
│  └──────────────────────────────────────────────────────────┘ │
└─────────────────────────────────────────────────────────────────┘
```

### Post-Assignment Modifications

After creating the customer rate card with markup:
1. LSP can add additional charge codes from templates
2. LSP can modify any rates (becomes independent)
3. Changes don't affect original partner rate card
4. Partner never sees these modifications

## 👤 User Flows

### Partner Invitation and Acceptance

```mermaid
sequenceDiagram
    participant LSP
    participant System
    participant Partner
    
    LSP->>System: Send Partner Invitation
    System->>Partner: Email with Invitation Link
    Partner->>System: Click Link
    System->>System: Check if User Exists
    alt User Exists
        System->>System: Add as Team Member (partner role)
    else New User
        System->>Partner: Redirect to Sign Up
        Partner->>System: Create Account
        System->>System: Add as Team Member (partner role)
    end
    System->>Partner: Access to Partner Dashboard
```

### Rate Card Creation and Markup Flow

```mermaid
sequenceDiagram
    participant Partner
    participant LSP
    participant Customer
    
    Partner->>LSP: Submit Rate Card (Base Rates)
    LSP->>LSP: Review Rate Card
    LSP->>Partner: Approve Rate Card
    LSP->>LSP: Add Charge-Level Markups
    LSP->>Customer: Assign Marked-up Rate Card
    Customer->>Customer: See Only Final Prices
    Note over Partner: Never sees markup or customer info
```

## 🎨 UI Components

### Visual Differentiation System

Rate cards in lists are color-coded by source:

```typescript
// Color Coding Schema
const rateCardColors = {
  lsp: '',                    // Default (no color)
  partner: [                  // Rotating colors for partners
    'bg-blue-50',            // Partner A
    'bg-green-50',           // Partner B  
    'bg-purple-50',          // Partner C
    'bg-pink-50',            // Partner D
  ],
  vendor: 'bg-orange-50',    // All vendor cards
};

// Badge System
const badges = {
  lsp: { icon: '🏢', label: 'LSP' },
  partner: { icon: '🤝', label: 'Partner' },
  vendor: { icon: '📦', label: 'Vendor' },
};
```

### Component Structure

```
/home/[account]/partners/
├── rate-cards/
│   ├── page.tsx                    // Partner rate cards list
│   ├── new/page.tsx                // Create new rate card
│   └── _components/
│       ├── partner-rate-card-stats.tsx
│       ├── partner-excel-upload-wrapper.tsx
│       └── partner-rate-card-list.tsx
├── [id]/
│   ├── page.tsx                    // Partner profile
│   └── _components/
│       ├── partner-profile-view.tsx
│       ├── partner-metrics.tsx
│       ├── partner-rate-cards.tsx
│       └── charge-code-markups-manager.tsx
└── _components/
    ├── partners-list-view.tsx
    ├── invite-partner-dialog.tsx
    └── partner-dashboard-stats.tsx
```

## ✅ Testing Guide

### Test Scenarios

#### 1. Partner Invitation Flow
- [ ] LSP can send partner invitation
- [ ] Partner receives email with correct link
- [ ] New partner can sign up via invitation
- [ ] Existing user can accept invitation
- [ ] Partner added with correct role

#### 2. Rate Card Creation
- [ ] Partner can create rate card in LSP account
- [ ] Partner can upload CSV bulk rates
- [ ] Draft cards NOT visible to LSP
- [ ] Partner can submit for approval
- [ ] LSP receives notification

#### 3. Visibility Tests
- [ ] Partner sees only their own rate cards
- [ ] LSP doesn't see partner draft cards
- [ ] LSP sees submitted/approved partner cards
- [ ] Partner doesn't see LSP template cards
- [ ] Partner doesn't see other partners' cards

#### 4. Markup Application
- [ ] LSP can apply bulk markup to all charges
- [ ] LSP can override individual charges
- [ ] Negative markup (discount) works
- [ ] Customer sees only final prices
- [ ] Partner never sees markup values

#### 5. Post-Assignment
- [ ] LSP can add charges to customer rate card
- [ ] Modifications don't affect partner card
- [ ] Audit trail maintained

#### 6. Date Management (Recently Fixed)
- [ ] Rate card validity dates display correctly (no "01/01/1970")
- [ ] Date picker opens to existing field value, not current date
- [ ] Date picker shows month/year dropdowns for easy navigation
- [ ] Selected dates save without timezone shifts (Sep 30 stays Sep 30)
- [ ] Rate card list shows updated validity periods after lane pair changes
- [ ] Lane pair specific validity dates work independently

### Test Data Setup

```sql
-- Create test LSP accounts
INSERT INTO accounts (name, account_type) VALUES 
    ('Primary LSP Corp', 'lsp'),
    ('Partner Logistics Ltd', 'lsp');

-- Create partner relationship
INSERT INTO partner_relationships (
    primary_lsp_account_id,
    partner_user_id,
    partner_code,
    status
) VALUES (
    [primary_lsp_id],
    [partner_user_id],
    'PARTNER-001',
    'active'
);

-- Create test rate card
INSERT INTO rate_cards (
    account_id,
    partner_relationship_id,
    rate_card_name,
    approval_status
) VALUES (
    [primary_lsp_id],
    [relationship_id],
    'Test Partner Rate Card',
    'draft'
);
```

## 🚀 Future Enhancements

### Planned Features

1. **Multi-tier Partnerships**: LSP → LSP → LSP chains
2. **Dynamic Markup Rules**: Volume-based, season-based markups
3. **Markup Templates**: Save and reuse markup profiles
4. **Partner Performance Dashboard**: Metrics and analytics
5. **Automated Markup Adjustment**: Based on market conditions
6. **Partner Categories**: Exclusive partnerships by region/lane

### Known Limitations

1. **No Invoice Flow**: Billing happens outside platform
2. **No Performance Metrics**: Not tracking SLA/KPIs yet
3. **No Automated Reconciliation**: Manual process
4. **Single Currency Markup**: No multi-currency support yet

## 📝 Session Recovery Instructions

If you need to continue work in a new session, reference this guide:

```
"Continue from Partner Module documentation at /docs/PARTNER_MODULE_COMPLETE_GUIDE.md
Current status: 
- Partner module fully implemented
- Charge-level markup system designed but not built
- Visual differentiation planned but not implemented"
```

## 🔗 Related Documentation

- `/docs/LSP_PARTNER_INTEGRATION_ISSUES.md` - Original issues and fixes
- `/docs/LSP_SUBCONTRACTOR_IMPLEMENTATION.md` - Original implementation (before rename)
- `/docs/RATE_VALIDATION_ENGINE_GUIDE.md` - Rate card system
- `/docs/VENDOR_ONBOARDING_SYSTEM_ANALYSIS.md` - Similar vendor pattern

## 📊 Quick Reference

### Key Files Modified

```
Frontend:
- /app/home/[account]/partners/* - All partner pages
- /app/home/[account]/rate-cards/page.tsx - Added partner redirect
- /_lib/server/rate-card-vendor-actions.ts - Fixed getPendingApprovals
- /_components/pending-approvals-list.tsx - Fixed display
- /_components/assign-customers-with-markup-dialog.tsx - Enhanced partner detection
- /_components/charges-grid-editor.tsx - Fixed button types to prevent redirects
- /_components/lane-validity-fields.tsx - Enhanced date picker with dropdowns
- /_components/lane-validity-fields-simple.tsx - Enhanced edit form date picker
- /_lib/server/rate-card-actions.ts - Fixed date handling and synchronization
- /_lib/server/lsp-rate-card-actions.ts - Fixed markup application logic
- /[id]/edit/page.tsx - Fixed date field initialization

Backend:
- /supabase/migrations/*partner*.sql - All partner migrations
- /supabase/migrations/*fix_partner*.sql - Visibility fixes
- /supabase/migrations/20250901214301_fix_partner_rate_card_assignment_complete.sql
- /supabase/migrations/20250901220411_fix_partner_assignment_function_columns.sql
- /supabase/migrations/20250901223000_fix_rate_card_dates_from_lane_pairs.sql

API Routes:
- /api/rate-cards/[id]/charges/route.ts - Fixed column name mismatches

Utilities:
- /lib/utils/date-format.ts - Added timezone-safe date parsing functions
```

### Environment Variables

No special environment variables required. Partner module uses existing auth and database configuration.

### Permissions

```typescript
// Partner permissions
'partners.manage' - Create/manage partner relationships
'partners.view' - View partner information
'rate_cards.manage' - Manage rate cards (partners have this)
```

---

**Document Version**: 2.0 (Updated with September 2025 fixes)  
**Last Major Update**: August 27, 2025  
**Maintained By**: Development Team  
**Review Cycle**: After each major partner feature update