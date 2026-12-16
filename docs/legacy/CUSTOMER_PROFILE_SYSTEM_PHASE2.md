# Customer Profile System - Phase 2 Implementation

## Overview
Implemented a comprehensive customer profile system for LSPs with proper RBAC (Role-Based Access Control) to ensure LSPs can only see and manage their own customers.

## Key Features

### 1. Customer Details Page
- **Route**: `/home/[account]/customers/[id]`
- **Components**:
  - Overview tab with metrics and contact information
  - Profile tab for detailed business information
  - Rate Cards tab showing all rate cards for the customer
  - Activity tab tracking changes and interactions

### 2. Customer Profile Structure
Stored in `customer_data` JSONB field:
```json
{
  "company_info": {
    "legal_name": "",
    "tax_number": "",
    "registration_number": "",
    "year_established": ""
  },
  "address": {
    "street": "",
    "city": "",
    "state": "",
    "country": "",
    "postal_code": ""
  },
  "business_details": {
    "industry": "",
    "company_size": "",
    "annual_shipping_volume": "",
    "primary_commodities": []
  },
  "shipping_requirements": {
    "preferred_transport_modes": [],
    "typical_routes": [],
    "special_handling_requirements": "",
    "compliance_requirements": []
  },
  "billing_preferences": {
    "payment_terms": "",
    "currency": "",
    "billing_cycle": "",
    "invoice_delivery_method": ""
  }
}
```

### 3. RBAC Implementation

#### Database Level (RLS Policies)
- **SELECT**: LSPs can only see customers where they are members of the LSP account
- **INSERT**: LSP members can create customer relationships
- **UPDATE**: LSP members can update their own customer relationships
- **DELETE**: Only LSP owners/admins can delete customer relationships

#### Application Level
- `can_view_customer_details()` function validates access
- Customer details page checks LSP membership before displaying data
- Unified view respects RLS policies from underlying tables

### 4. Security Features
- **Isolation**: LSPs cannot see each other's customers
- **Vendor Relationships**: Properly mapped to LSP accounts through membership
- **Activity Tracking**: All changes are logged with user attribution
- **Profile Access**: Only direct customer relationships can be edited

## Implementation Details

### Files Created/Modified

#### 1. Customer Details Page
- `/app/home/[account]/customers/[id]/page.tsx` - Main page component
- `/app/home/[account]/customers/[id]/_components/customer-details-view.tsx` - Details view
- `/app/home/[account]/customers/[id]/_components/customer-profile-card.tsx` - Profile display
- `/app/home/[account]/customers/[id]/_components/customer-metrics-cards.tsx` - Metrics
- `/app/home/[account]/customers/[id]/_components/edit-customer-profile-dialog.tsx` - Edit dialog
- `/app/home/[account]/customers/[id]/_components/customer-rate-cards-tab.tsx` - Rate cards
- `/app/home/[account]/customers/[id]/_components/customer-activity-tab.tsx` - Activity

#### 2. Server Functions
- `/app/home/[account]/customers/_lib/server/get-customer-details.ts` - Fetch with RBAC
- `/app/home/[account]/customers/_lib/server/customer-profile-actions.ts` - Update actions

#### 3. Database Migrations
- `20250720000001_copy_vendor_to_customer_relationships.sql` - Copy function
- `20250720000002_create_unified_customers_view.sql` - Unified view
- `20250720000003_fix_copy_vendor_relationships_function.sql` - Function fixes
- `20250720000004_customer_details_rbac_and_indexes.sql` - RBAC and performance

### How RBAC Works

1. **Database Level**:
   - RLS policies on `customer_relationships` table
   - Only members of the LSP account can see/modify relationships
   - Vendor relationships mapped through account membership

2. **Application Level**:
   - `getCustomerDetails()` validates LSP membership
   - For vendor relationships, checks if vendor's personal account owner is LSP member
   - Profile updates restricted to direct customer relationships only

3. **View Level**:
   - Unified view uses `security_invoker = true`
   - Respects RLS policies from underlying tables
   - Automatically filters based on user's permissions

## Testing RBAC

1. **As LSP Owner**:
   - Can view all customers (direct and vendor relationships)
   - Can edit customer profiles for direct relationships
   - Can delete customer relationships

2. **As Different LSP**:
   - Cannot see first LSP's customers
   - Cannot access customer details URLs from other LSPs
   - Gets 404 error when trying to access unauthorized customers

3. **As Customer**:
   - Cannot see LSP's customer management pages
   - Future: Can complete own profile when invited

## Future Enhancements

1. **Customer Self-Service**:
   - Allow customers to complete their own profiles
   - Customer portal for viewing their LSP relationships

2. **Bulk Operations**:
   - Import/export customer profiles
   - Bulk status updates

3. **Advanced Analytics**:
   - Customer performance metrics
   - Shipping volume trends
   - Revenue analytics

4. **Integration**:
   - API endpoints for customer data
   - Webhook notifications for profile changes