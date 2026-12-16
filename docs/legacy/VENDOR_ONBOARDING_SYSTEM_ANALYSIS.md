# Vendor Onboarding System Analysis

## Overview
This document analyzes the existing vendor onboarding system in Trizel, which can serve as a template for designing the LSP customer onboarding flow.

## System Architecture

### 1. Database Structure

#### vendor_invitations table
```sql
- id (uuid)
- shipper_account_id (references accounts)
- vendor_email (varchar)
- vendor_name (varchar)
- invitation_token (uuid)
- status (pending, accepted, rejected, expired, cancelled)
- expires_at (timestamptz - 30 days default)
- responded_at (timestamptz)
- vendor_account_id (uuid - set when accepted)
- invitation_message (text)
- created_at, created_by, updated_at, updated_by
```

#### vendor_relationships table
```sql
- id (uuid)
- shipper_account_id (references accounts)
- vendor_account_id (references accounts - LSP's account)
- vendor_name
- vendor_code (unique identifier)
- vendor_status (active, inactive, pending, suspended)
- vendor_category, vendor_tier
- primary_contact_name, email, phone
- performance_score, on_time_delivery_rate, billing_accuracy_rate
- vendor_data (jsonb - flexible metadata)
```

### 2. Invitation Flow

#### Step 1: Shipper Invites Vendor
1. Shipper user opens vendor management page
2. Clicks "Invite Vendor" button
3. Fills out invitation form:
   - Vendor email (required)
   - Vendor company name (required)
   - Personal message (optional)
4. System creates:
   - `vendor_invitations` record with `pending` status
   - `invitations` record (team invitation) with role='vendor'
   - Generates unique invitation token

#### Step 2: Vendor Receives Invitation
1. Email sent to vendor with invitation link
2. Link format: `/join?invite={invitation_token}`
3. In development, link is logged to console

#### Step 3: Vendor Accepts Invitation
1. Vendor clicks invitation link
2. If not authenticated, redirected to sign-up/sign-in
3. After authentication, checks performed:
   - Invitation must be valid and not expired
4. If LSP without complete profile, redirected to onboarding form
5. If existing LSP with profile, automatic acceptance

#### Step 4: Vendor Onboarding (New LSPs)
1. Multi-step form collects:
   - Company information (name, registration, tax ID)
   - Contact details (primary contact, phone, email, website)
   - Business address
   - Services offered (checkboxes)
   - Coverage regions (checkboxes)
   - Certifications (optional)
2. Data stored in account's `public_data` jsonb field
3. Terms acceptance required

#### Step 5: Relationship Creation
1. `vendor_relationships` record created
2. Vendor code generated (e.g., "ABC-1234")
3. `vendor_invitations` status updated to 'accepted'
4. User added to shipper's team with 'vendor' role
5. Notification sent to shipper

### 3. Permissions and Access Control

#### Vendor Role
- Hierarchy level: 10 (lowest)
- Base permission: `settings.manage` only
- Access controlled via:
  - Team membership with vendor role
  - Vendor relationship existence
  - RLS policies

#### Key Access Patterns
1. **Direct vendor account access**: User is member of vendor account (LSP)
2. **Shipper team vendor access**: User has vendor role in shipper account AND their LSP account matches the vendor relationship

### 4. UI Components

#### For Shippers
1. **Vendors List Page** (`/home/[account]/vendors`)
   - Shows active vendors, pending invitations
   - Stats cards (total vendors, performance metrics)
   - Actions: invite, resend, cancel invitations

2. **Invite Vendor Dialog**
   - Simple form: email, company name, message
   - Clear explanation of process
   - Success feedback

#### For Vendors
1. **Join Page** (`/join`)
   - Handles invitation acceptance
   - Routes to onboarding if needed

2. **Vendor Onboarding Page** (`/auth/vendor-onboarding`)
   - 4-step wizard with progress bar
   - Company info → Contact info → Services → Review
   - Professional design with validations

### 5. Key Features

1. **Invitation Management**
   - Resend invitations
   - Cancel pending invitations
   - 30-day expiration
   - Unique constraint: one pending invitation per email/shipper

2. **Automatic Relationship Creation**
   - Database trigger on team member addition
   - Checks for pending vendor invitation
   - Creates relationship automatically

3. **Flexible Data Storage**
   - Core fields in vendor_relationships
   - Extended data in jsonb fields
   - Company info in account.public_data

## Insights for LSP Customer Onboarding

### Similarities
1. Cross-account invitation system (LSP invites Shipper)
2. Role-based access (customer role in LSP account)
3. Relationship tracking table
4. Onboarding flow for new accounts

### Key Differences
1. **Direction**: LSPs invite Shippers (reverse of vendor flow)
2. **Permissions**: Customers need different access (view rates, request quotes)
3. **Onboarding**: Shippers may need simpler onboarding
4. **Relationship Type**: customer_relationships instead of vendor_relationships

### Recommended Approach
1. Create `customer_invitations` table (similar structure)
2. Create `customer_relationships` table
3. Add 'customer' role with appropriate permissions
4. Build invitation UI in LSP account pages
5. Create customer onboarding flow (simplified)
6. Implement join/acceptance flow
7. Set up appropriate RLS policies

### Technical Considerations
1. Use existing invitation system patterns
2. Leverage team membership for access control
3. Store flexible data in jsonb fields
4. Implement proper email notifications
5. Add customer-specific dashboards/views