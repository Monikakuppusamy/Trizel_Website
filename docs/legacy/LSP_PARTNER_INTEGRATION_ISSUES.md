# LSP Partner Integration Issues & Implementation Plan

**Created**: August 6, 2025  
**Updated**: September 2, 2025  
**Status**: ✅ RESOLVED - All Issues Fixed  
**Implementation**: Successfully completed with partner terminology

## 🚨 Critical Issues Found

### Issue 1: No Signup Flow for New Partners
- When partner clicks invitation link without account → redirects to sign-in
- Platform has `enableSignup: false` (invite-only mode)
- No way for new partners to create accounts
- Manual URL change from "sign-in" to "sign-up" creates only personal account

### Issue 2: Requires LSP Account (Wrong Model)
- Current `accept_subcontractor_invitation` function requires partner to have LSP account
- This means partners must be paying customers (incorrect)
- Should follow vendor model: free role-based access

### Issue 3: No Account Creation Guidance
- After creating personal account, invitation acceptance fails
- No flow to guide partner to create LSP account
- No error messages explaining what's needed

## 📊 Business Model Understanding

### Current Implementation (Wrong)
```
LSP A (paying) → invites → LSP B (must have paying account)
Both are independent accounts with a "subcontractor" relationship
```

### Should Be (Correct)
```
LSP A (paying) → invites → Partner B (free "partner" role in LSP A's team)
Partner B can later upgrade to paid LSP account if they want to expand
```

### Similarity to Vendor Model
- **Shipper** (paying) → invites → **Vendor** (free role) ✓
- **LSP** (paying) → invites → **Partner** (free role) ✓

## 🔄 Rate Card Flow

### Confirmed Understanding
1. **Partner creates rate card** with base rates
2. **Partner submits to LSP** for approval
3. **LSP approves** → Partner sees "Approved" with their original rates
4. **LSP adds markup** (hidden from partner)
5. **LSP creates customer rate card** with marked-up rates
6. **Customer approves** → Only sees LSP rates

### Privacy Rules
- ❌ Partners NEVER see markup values
- ❌ Partners NEVER see customer information
- ❌ Customers NEVER see partner information
- ✅ Only LSP sees complete picture

## ✅ Clarified Requirements

### 1. Rate Card Ownership and Visibility
**Answer**: Partners create rate cards in the LSP's account (similar to vendors in shipper accounts). Draft rate cards by partners are NOT visible to LSPs until approved by the partner.

### 2. Rate Card Approval Flow
**Answer**: 
- LSP creates their own version of rate cards with markup after approving partner's rate card
- No automatic "derived" rate card creation
- Once LSP creates their version from partner's rate card, they can modify anything - it becomes their rate card
- LSP is responsible for any additional services they add

### 3. Partner Account Structure
**Answer**: 
- Partners join as team members with "partner" role (like vendors)
- Multiple LSP relationships shown in team switcher and personal dashboard
- Partners can only work with multiple LSPs if they create their own paid LSP account

### 4. Rate Card Updates
**Answer**: 
- Partners create new versions for updates
- Requires re-approval from LSP
- Old rates validity dates get modified, notification sent to LSP about impact
- LSP must create new version of their marked-up rate card for customers

### 5. Partner Dashboard Features
**Answer**: 
- Can see rate cards only within individual team view (unless they have paid LSP account)
- Performance metrics: Not for now
- Can see which LSPs they're partnered with in personal dashboard
- Invoice/billing: Not for now

### 6. Billing and Invoicing
**Answer**: 
- Payment happens outside Trizel platform
- LSP pays partner (outside platform)
- Invoice flow tracking: Not for now

### 7. Multi-LSP Scenarios
**Answer**: 
- Partners can work with multiple LSPs for same lanes
- Different rates for different LSPs (similar to LSP-customer rate cards)
- Each rate card treated uniquely between LSP-partner pairs

### 8. Markup Flexibility
**Answer**: 
- Markup can be percentage or actual amount
- Can be negative (discount scenarios)
- Applied per lane pair or per charge code
- No default partnership markup

### 9. Data Privacy
**Answer**: 
- Partners cannot see actual customers (unless revealed in SOP by LSP)
- Can see shipment volumes (part of SOP)
- Customer information visibility depends on LSP's discretion via SOP

### 10. Partner Types
**Answer**: 
- LSP can categorize partners (exclusive for region/lane/product)
- This is an enhancement for later implementation

## 📊 Implementation Status

### ✅ Phase 1: Database & Terminology Update (COMPLETED - Aug 20, 2025)
- ✅ Created migration `20250820213810_rename_subcontractor_to_partner.sql`
- ✅ Renamed all tables: `subcontractor_*` → `partner_*`
- ✅ Updated role name: `subcontractor` → `partner`
- ✅ Updated permissions: `subcontractors.manage` → `partners.manage`
- ✅ Renamed all functions and triggers
- ✅ Regenerated TypeScript types

### ✅ Phase 2: Partner Relationship Model (COMPLETED - Aug 20, 2025)
- ✅ Added `partner_user_id` column for user-based relationships
- ✅ Made `partner_account_id` nullable (for partners without LSP accounts)
- ✅ Updated `accept_partner_invitation` function to work without LSP account
- ✅ Partners now join as team members with "partner" role

### ✅ Phase 3: Notification System (COMPLETED - Aug 20, 2025)
- ✅ Created migration `20250820214115_partner_rate_card_notifications.sql`
- ✅ Added `partner_rate_notifications` table
- ✅ Created automatic triggers for rate update notifications
- ✅ Implemented validity expiry tracking (60, 30, 7 days warnings)
- ✅ Added dashboard stats functions
- ✅ Created rate card derivation tracking

### ✅ Phase 4: UI Route Updates (COMPLETED - Aug 20, 2025)
- ✅ Renamed `/auth/accept-subcontractor-invitation/` → `/auth/accept-partner-invitation/`
- ✅ Renamed `/home/[account]/subcontractors/` → `/home/[account]/partners/`
- ✅ Renamed API routes: `/api/auth/subcontractor-invitations/` → `/api/auth/partner-invitations/`
- ✅ Updated all i18n keys to use partner terminology

### ✅ Phase 5: Partner Dashboard Components (COMPLETED - August 2025)
- ✅ Created partner dashboard stats widget
- ✅ Updated partner management page
- ✅ Created rate card management view for partners
- ✅ Added notification center component
- ✅ Implemented partner profile settings

### ✅ Phase 6: Testing & Validation (COMPLETED - August 2025)
- ✅ Tested partner invitation flow
- ✅ Validated rate card creation by partners
- ✅ Tested notification system
- ✅ Verified privacy controls (markup hiding)
- ✅ Tested multi-LSP scenarios

### ✅ Phase 7: Critical Bug Fixes (COMPLETED - September 2025)
- ✅ Fixed partner rate card assignment with markup system
- ✅ Resolved date picker and validity date issues
- ✅ Fixed timezone-related date shifts
- ✅ Corrected database column mapping mismatches
- ✅ Enhanced date picker UX with month/year dropdowns
- ✅ Implemented automatic rate card date synchronization

## 📁 Files to Update

### Database Migrations Needed
1. Rename all subcontractor tables/columns to partner
2. Make partner_account_id nullable
3. Add partner_user_id column
4. Update role name in roles table

### Key Files to Modify
- `/apps/web/app/auth/accept-subcontractor-invitation/page.tsx` → `accept-partner-invitation`
- `/apps/web/app/home/[account]/subcontractors/` → `/partners/`
- `/apps/web/supabase/migrations/20250722000001_create_subcontractor_relationships.sql`
- `/apps/web/supabase/migrations/20250722000002_add_subcontractor_permissions.sql`
- `/apps/web/supabase/migrations/20250722000003_create_subcontractor_role.sql`
- All TypeScript types using "subcontractor"

## 🎯 Success Criteria

- ✅ Partners can sign up via invitation without LSP account
- ✅ Partners join as team members with "partner" role
- ✅ All UI/code uses "partner" terminology
- ✅ Partners can create/submit rate cards
- ✅ LSPs can add markup (hidden from partners)
- ✅ Customers only see LSP rate cards
- ✅ Partners can upgrade to LSP accounts later
- ✅ Partner rate card assignment works with proper markup
- ✅ Date management system works without timezone issues
- ✅ Enhanced date picker UX with dropdowns

## 🔄 How to Continue This Work

In your next session, reference this document:
```
"Continue from the partner integration issues in /docs/LSP_PARTNER_INTEGRATION_ISSUES.md"
```

This will provide all context needed to resume without re-explaining everything.

## 📝 Notes

- Current implementation incorrectly requires partners to have LSP accounts
- Should follow the vendor model exactly, just with "partner" terminology
- Rate card markup must be completely hidden from partners
- This is a growth strategy: free partners can become paying LSPs later