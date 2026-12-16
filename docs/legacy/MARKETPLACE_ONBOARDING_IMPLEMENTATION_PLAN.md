# Trizel Marketplace Onboarding Implementation Plan

## Overview
This document outlines the complete implementation plan for transforming Trizel into a two-sided marketplace with distinct onboarding flows for LSPs (Logistics Service Providers) and Shippers.

---

## 1. User Roles & Permissions

### LSP (Vendor) Roles
1. **LSP Owner** (Highest)
   - Full control over LSP account
   - Manage rate cards and pricing
   - Approve/reject customer connections
   - View all financial data
   - Manage team members

2. **LSP Operations Manager**
   - Create/edit rate cards (pending owner approval)
   - Process customer RFQs
   - Manage operational settings
   - View performance metrics

3. **LSP Account Manager**
   - Manage customer relationships
   - View/respond to customer inquiries
   - Access customer-specific rate cards
   - Generate reports

4. **LSP Billing Specialist**
   - Process invoices
   - Handle billing disputes
   - View payment history
   - Generate billing reports

5. **LSP Viewer**
   - Read-only access to approved data
   - View assigned customer accounts
   - Access limited reports

### Shipper (Customer) Roles
1. **Shipper Owner** (Highest)
   - Full control over shipper account
   - Approve LSP connections
   - Set spending limits
   - Manage team access

2. **Shipper Procurement Manager**
   - Send RFQs to LSPs
   - Negotiate rates
   - Approve new LSP connections
   - Manage contracts

3. **Shipper Operations Coordinator**
   - Create shipment requests
   - Track shipments
   - Communicate with LSPs
   - Manage day-to-day operations

4. **Shipper Finance Controller**
   - Approve invoices
   - Set budget limits
   - View spend analytics
   - Manage payment approvals

5. **Shipper Auditor**
   - Review invoices
   - Flag discrepancies
   - Access audit trails
   - Generate compliance reports

---

## 2. Database Schema Design

### Account Type System
```sql
-- Add account_type to accounts table
ALTER TABLE public.accounts 
ADD COLUMN account_type text NOT NULL DEFAULT 'shipper' 
CHECK (account_type IN ('lsp', 'shipper'));

-- Create index for efficient filtering
CREATE INDEX idx_accounts_type ON public.accounts(account_type);

-- Add account type to account creation function
CREATE OR REPLACE FUNCTION public.create_team_account(
  account_name text,
  account_type text DEFAULT 'shipper'
) RETURNS public.accounts
```

### Business Profiles
```sql
-- LSP Business Profile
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
  banking_details jsonb, -- Encrypted: {bank_name, account_name, account_number, swift_code}
  payment_terms text,
  preferred_currency text DEFAULT 'USD',
  
  -- Status
  verification_status text DEFAULT 'pending' CHECK (
    verification_status IN ('pending', 'verified', 'suspended', 'rejected')
  ),
  verified_at timestamptz,
  verified_by uuid REFERENCES auth.users(id),
  
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

-- Shipper Business Profile
CREATE TABLE public.shipper_profiles (
  id uuid PRIMARY KEY DEFAULT extensions.uuid_generate_v4(),
  account_id uuid REFERENCES public.accounts(id) ON DELETE CASCADE,
  
  -- Company Information
  legal_name text NOT NULL,
  trading_name text,
  tax_id text NOT NULL,
  industry_type text NOT NULL,
  annual_shipping_volume text,
  company_size text CHECK (company_size IN ('small', 'medium', 'large', 'enterprise')),
  
  -- Shipping Requirements
  primary_commodities text[],
  typical_destinations jsonb, -- {domestic: [], international: []}
  shipping_frequency text CHECK (shipping_frequency IN ('daily', 'weekly', 'monthly', 'quarterly')),
  special_requirements text[],
  
  -- Compliance
  compliance_certifications jsonb,
  preferred_incoterms text[],
  
  -- Financial
  credit_terms_requested text,
  estimated_monthly_spend numeric,
  preferred_currency text DEFAULT 'USD',
  
  -- Contacts
  primary_contact jsonb NOT NULL, -- {name, title, email, phone}
  finance_contact jsonb,
  operations_contact jsonb,
  
  -- Status
  verification_status text DEFAULT 'pending' CHECK (
    verification_status IN ('pending', 'verified', 'suspended', 'rejected')
  ),
  verified_at timestamptz,
  verified_by uuid REFERENCES auth.users(id),
  
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

-- RLS Policies
ALTER TABLE public.lsp_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shipper_profiles ENABLE ROW LEVEL SECURITY;

-- LSP profiles visible to team members and connected shippers
CREATE POLICY "lsp_profiles_select" ON public.lsp_profiles FOR SELECT
TO authenticated USING (
  account_id = auth.uid() 
  OR public.has_role_on_account(account_id)
  OR EXISTS (
    SELECT 1 FROM public.account_connections ac
    WHERE ac.lsp_account_id = account_id
    AND ac.shipper_account_id = auth.uid()
    AND ac.status = 'active'
  )
);

-- Similar policies for shipper_profiles
```

### Connection Management
```sql
-- Account connections between LSPs and Shippers
CREATE TABLE public.account_connections (
  id uuid PRIMARY KEY DEFAULT extensions.uuid_generate_v4(),
  lsp_account_id uuid REFERENCES public.accounts(id) ON DELETE CASCADE,
  shipper_account_id uuid REFERENCES public.accounts(id) ON DELETE CASCADE,
  
  -- Connection details
  connection_type text DEFAULT 'standard' CHECK (
    connection_type IN ('standard', 'preferred', 'strategic')
  ),
  status text DEFAULT 'pending' CHECK (
    status IN ('pending', 'active', 'suspended', 'terminated')
  ),
  
  -- Invitation tracking
  invited_by_type text CHECK (invited_by_type IN ('lsp', 'shipper')),
  invited_by uuid REFERENCES auth.users(id),
  invitation_message text,
  
  -- Approval tracking
  approved_by_lsp uuid REFERENCES auth.users(id),
  approved_by_shipper uuid REFERENCES auth.users(id),
  approved_at timestamptz,
  
  -- Rate cards
  assigned_rate_cards uuid[], -- Array of rate_card IDs this shipper can use
  custom_pricing_enabled boolean DEFAULT false,
  
  -- Terms
  payment_terms text,
  credit_limit numeric,
  contract_start_date date,
  contract_end_date date,
  auto_renew boolean DEFAULT true,
  
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now(),
  
  UNIQUE(lsp_account_id, shipper_account_id)
);

-- Connection invitations (reuse existing invitation system)
-- Extend the existing invitations table with connection context
ALTER TABLE public.invitations 
ADD COLUMN invitation_type text DEFAULT 'team_member' CHECK (
  invitation_type IN ('team_member', 'lsp_connection', 'shipper_connection')
),
ADD COLUMN connection_context jsonb; -- {account_type, message, proposed_terms}
```

### Usage Tracking
```sql
-- Usage metrics tracking
CREATE TABLE public.account_usage_metrics (
  id uuid PRIMARY KEY DEFAULT extensions.uuid_generate_v4(),
  account_id uuid REFERENCES public.accounts(id) ON DELETE CASCADE,
  metric_date date NOT NULL,
  
  -- Common metrics
  active_users integer DEFAULT 0,
  api_calls integer DEFAULT 0,
  
  -- LSP-specific metrics
  invoices_created integer DEFAULT 0,
  rate_cards_active integer DEFAULT 0,
  connected_shippers integer DEFAULT 0,
  
  -- Shipper-specific metrics
  invoices_processed integer DEFAULT 0,
  rfqs_sent integer DEFAULT 0,
  connected_lsps integer DEFAULT 0,
  lane_pairs_used integer DEFAULT 0,
  
  created_at timestamptz DEFAULT now(),
  
  UNIQUE(account_id, metric_date)
);

-- Real-time usage tracking
CREATE TABLE public.usage_events (
  id uuid PRIMARY KEY DEFAULT extensions.uuid_generate_v4(),
  account_id uuid REFERENCES public.accounts(id) ON DELETE CASCADE,
  event_type text NOT NULL,
  event_data jsonb,
  created_at timestamptz DEFAULT now()
);

-- Indexes for efficient querying
CREATE INDEX idx_usage_metrics_account_date ON public.account_usage_metrics(account_id, metric_date DESC);
CREATE INDEX idx_usage_events_account_created ON public.usage_events(account_id, created_at DESC);
```

### Pricing & Limits
```sql
-- Account pricing tiers and overrides
CREATE TABLE public.account_pricing (
  id uuid PRIMARY KEY DEFAULT extensions.uuid_generate_v4(),
  account_id uuid REFERENCES public.accounts(id) ON DELETE CASCADE UNIQUE,
  
  -- Tier assignment
  pricing_tier text NOT NULL,
  tier_start_date date DEFAULT CURRENT_DATE,
  tier_end_date date,
  
  -- Custom limits (NULL means use tier defaults)
  custom_user_limit integer,
  custom_invoice_limit integer,
  custom_connection_limit integer,
  custom_lane_pair_limit integer,
  
  -- Overage settings
  overage_rate_multiplier numeric DEFAULT 1.0, -- Multiply standard overage rates
  hard_limit_enabled boolean DEFAULT false, -- Stop at limit vs allow overage
  
  -- Billing
  billing_cycle text DEFAULT 'monthly' CHECK (billing_cycle IN ('monthly', 'annual')),
  next_billing_date date,
  
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

-- Tier definitions (populated via seed data)
CREATE TABLE public.pricing_tiers (
  id uuid PRIMARY KEY DEFAULT extensions.uuid_generate_v4(),
  account_type text NOT NULL CHECK (account_type IN ('lsp', 'shipper')),
  tier_name text NOT NULL,
  tier_level integer NOT NULL, -- 1=starter, 2=professional, etc.
  
  -- Pricing
  monthly_price numeric NOT NULL,
  annual_price numeric NOT NULL,
  
  -- Included limits
  included_users integer NOT NULL,
  included_invoices integer NOT NULL,
  included_connections integer NOT NULL,
  included_lane_pairs integer,
  
  -- Overage rates
  overage_user_rate numeric NOT NULL,
  overage_invoice_rate numeric NOT NULL,
  overage_connection_rate numeric,
  
  -- Features
  features jsonb NOT NULL,
  
  is_active boolean DEFAULT true,
  created_at timestamptz DEFAULT now(),
  
  UNIQUE(account_type, tier_name)
);
```

---

## 3. Customer Onboarding Form

```html
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Shipper Customer Onboarding Form</title>
  <style>
    body {
      font-family: Arial, sans-serif;
      padding: 20px;
      background-color: #f4f4f4;
    }
    h2 {
      background-color: #e0e0e0;
      padding: 10px;
    }
    form {
      background-color: #fff;
      padding: 20px;
      border-radius: 5px;
    }
    .form-group {
      margin-bottom: 15px;
    }
    label {
      display: block;
      margin-bottom: 5px;
      font-weight: bold;
    }
    input[type="text"], input[type="email"], input[type="tel"], input[type="date"], select {
      width: 100%;
      padding: 8px;
      box-sizing: border-box;
    }
    textarea {
      width: 100%;
      padding: 8px;
      box-sizing: border-box;
    }
    .section {
      margin-top: 30px;
    }
    .checkbox-group {
      display: flex;
      flex-wrap: wrap;
      gap: 15px;
      margin-top: 5px;
    }
    .checkbox-group label {
      font-weight: normal;
      display: flex;
      align-items: center;
      gap: 5px;
    }
  </style>
</head>
<body>
  <form>
    <h2>1. Company Information</h2>
    <div class="form-group">
      <label>Legal Business Name *</label>
      <input type="text" name="legal_name" required>
    </div>
    <div class="form-group">
      <label>Trading Name (DBA)</label>
      <input type="text" name="trading_name">
    </div>
    <div class="form-group">
      <label>Tax ID / EIN *</label>
      <input type="text" name="tax_id" required>
    </div>
    <div class="form-group">
      <label>Industry Type *</label>
      <select name="industry_type" required>
        <option value="">Select Industry</option>
        <option value="manufacturing">Manufacturing</option>
        <option value="retail">Retail</option>
        <option value="wholesale">Wholesale Distribution</option>
        <option value="automotive">Automotive</option>
        <option value="technology">Technology</option>
        <option value="healthcare">Healthcare</option>
        <option value="food_beverage">Food & Beverage</option>
        <option value="chemicals">Chemicals</option>
        <option value="other">Other</option>
      </select>
    </div>
    <div class="form-group">
      <label>Company Size *</label>
      <select name="company_size" required>
        <option value="">Select Size</option>
        <option value="small">Small (1-50 employees)</option>
        <option value="medium">Medium (51-500 employees)</option>
        <option value="large">Large (501-5000 employees)</option>
        <option value="enterprise">Enterprise (5000+ employees)</option>
      </select>
    </div>
    <div class="form-group">
      <label>Website URL</label>
      <input type="text" name="website_url">
    </div>

    <h2>2. Primary Contact Information</h2>
    <div class="form-group">
      <label>Contact Name *</label>
      <input type="text" name="primary_contact_name" required>
    </div>
    <div class="form-group">
      <label>Job Title *</label>
      <input type="text" name="primary_contact_title" required>
    </div>
    <div class="form-group">
      <label>Email Address *</label>
      <input type="email" name="primary_contact_email" required>
    </div>
    <div class="form-group">
      <label>Phone Number *</label>
      <input type="tel" name="primary_contact_phone" required>
    </div>

    <h2>3. Operations Contact</h2>
    <div class="form-group">
      <label>Operations Contact Name</label>
      <input type="text" name="ops_contact_name">
    </div>
    <div class="form-group">
      <label>Email Address</label>
      <input type="email" name="ops_contact_email">
    </div>
    <div class="form-group">
      <label>Phone Number</label>
      <input type="tel" name="ops_contact_phone">
    </div>

    <h2>4. Finance Contact</h2>
    <div class="form-group">
      <label>Finance Contact Name</label>
      <input type="text" name="finance_contact_name">
    </div>
    <div class="form-group">
      <label>Email Address</label>
      <input type="email" name="finance_contact_email">
    </div>
    <div class="form-group">
      <label>Phone Number</label>
      <input type="tel" name="finance_contact_phone">
    </div>

    <h2>5. Shipping Profile</h2>
    <div class="form-group">
      <label>Annual Shipping Volume</label>
      <select name="annual_volume">
        <option value="">Select Volume</option>
        <option value="small">Less than 100 shipments/year</option>
        <option value="medium">100-500 shipments/year</option>
        <option value="large">500-2000 shipments/year</option>
        <option value="enterprise">2000+ shipments/year</option>
      </select>
    </div>
    <div class="form-group">
      <label>Estimated Monthly Logistics Spend (USD)</label>
      <input type="text" name="monthly_spend">
    </div>
    <div class="form-group">
      <label>Shipping Frequency</label>
      <select name="shipping_frequency">
        <option value="daily">Daily</option>
        <option value="weekly">Weekly</option>
        <option value="monthly">Monthly</option>
        <option value="quarterly">Quarterly</option>
      </select>
    </div>
    <div class="form-group">
      <label>Primary Commodities Shipped</label>
      <textarea name="commodities" rows="3" placeholder="e.g., Electronics, Textiles, Auto Parts"></textarea>
    </div>

    <h2>6. Shipping Lanes & Geography</h2>
    <div class="form-group">
      <label>Primary Origin Countries</label>
      <textarea name="origin_countries" rows="2" placeholder="e.g., China, Vietnam, India"></textarea>
    </div>
    <div class="form-group">
      <label>Primary Destination Countries</label>
      <textarea name="destination_countries" rows="2" placeholder="e.g., USA, Canada, Mexico"></textarea>
    </div>
    <div class="form-group">
      <label>Key Ports/Airports Used</label>
      <textarea name="key_ports" rows="2" placeholder="e.g., Shanghai, Los Angeles, JFK"></textarea>
    </div>

    <h2>7. Service Requirements</h2>
    <div class="form-group">
      <label>Transportation Modes Required</label>
      <div class="checkbox-group">
        <label><input type="checkbox" name="modes[]" value="ocean_fcl"> Ocean FCL</label>
        <label><input type="checkbox" name="modes[]" value="ocean_lcl"> Ocean LCL</label>
        <label><input type="checkbox" name="modes[]" value="air_freight"> Air Freight</label>
        <label><input type="checkbox" name="modes[]" value="road_ftl"> Road FTL</label>
        <label><input type="checkbox" name="modes[]" value="road_ltl"> Road LTL</label>
        <label><input type="checkbox" name="modes[]" value="rail"> Rail</label>
      </div>
    </div>
    <div class="form-group">
      <label>Additional Services Needed</label>
      <div class="checkbox-group">
        <label><input type="checkbox" name="services[]" value="customs_clearance"> Customs Clearance</label>
        <label><input type="checkbox" name="services[]" value="warehousing"> Warehousing</label>
        <label><input type="checkbox" name="services[]" value="distribution"> Distribution</label>
        <label><input type="checkbox" name="services[]" value="insurance"> Cargo Insurance</label>
        <label><input type="checkbox" name="services[]" value="tracking"> Real-time Tracking</label>
      </div>
    </div>
    <div class="form-group">
      <label>Special Requirements</label>
      <div class="checkbox-group">
        <label><input type="checkbox" name="special[]" value="dangerous_goods"> Dangerous Goods</label>
        <label><input type="checkbox" name="special[]" value="temperature_controlled"> Temperature Controlled</label>
        <label><input type="checkbox" name="special[]" value="oversized"> Oversized/Heavy Cargo</label>
        <label><input type="checkbox" name="special[]" value="high_value"> High Value Goods</label>
      </div>
    </div>

    <h2>8. Preferred Terms</h2>
    <div class="form-group">
      <label>Preferred INCOTERMS</label>
      <div class="checkbox-group">
        <label><input type="checkbox" name="incoterms[]" value="EXW"> EXW</label>
        <label><input type="checkbox" name="incoterms[]" value="FOB"> FOB</label>
        <label><input type="checkbox" name="incoterms[]" value="CIF"> CIF</label>
        <label><input type="checkbox" name="incoterms[]" value="DDP"> DDP</label>
        <label><input type="checkbox" name="incoterms[]" value="DAP"> DAP</label>
      </div>
    </div>
    <div class="form-group">
      <label>Preferred Payment Terms</label>
      <select name="payment_terms">
        <option value="net_30">Net 30 days</option>
        <option value="net_45">Net 45 days</option>
        <option value="net_60">Net 60 days</option>
        <option value="prepaid">Prepaid</option>
      </select>
    </div>
    <div class="form-group">
      <label>Preferred Currency</label>
      <select name="currency">
        <option value="USD">USD - US Dollar</option>
        <option value="EUR">EUR - Euro</option>
        <option value="GBP">GBP - British Pound</option>
        <option value="CNY">CNY - Chinese Yuan</option>
      </select>
    </div>

    <h2>9. Current Logistics Providers</h2>
    <div class="form-group">
      <label>Do you currently work with logistics providers?</label>
      <select name="has_current_providers">
        <option value="yes">Yes</option>
        <option value="no">No</option>
      </select>
    </div>
    <div class="form-group">
      <label>If yes, please list your main providers</label>
      <textarea name="current_providers" rows="3"></textarea>
    </div>
    <div class="form-group">
      <label>What are you looking to improve?</label>
      <textarea name="improvement_areas" rows="3" placeholder="e.g., Better rates, improved visibility, faster transit times"></textarea>
    </div>

    <h2>10. Compliance & Documentation</h2>
    <div class="form-group">
      <label>Compliance Certifications (if any)</label>
      <textarea name="certifications" rows="2" placeholder="e.g., C-TPAT, AEO, ISO"></textarea>
    </div>
    <div class="form-group">
      <label>Special Documentation Requirements</label>
      <textarea name="documentation_requirements" rows="2"></textarea>
    </div>

    <h2>11. Platform Usage</h2>
    <div class="form-group">
      <label>Expected Number of Users</label>
      <input type="number" name="expected_users" min="1">
    </div>
    <div class="form-group">
      <label>Primary Use Cases</label>
      <div class="checkbox-group">
        <label><input type="checkbox" name="use_cases[]" value="rfq"> RFQ Management</label>
        <label><input type="checkbox" name="use_cases[]" value="booking"> Shipment Booking</label>
        <label><input type="checkbox" name="use_cases[]" value="tracking"> Shipment Tracking</label>
        <label><input type="checkbox" name="use_cases[]" value="invoice"> Invoice Management</label>
        <label><input type="checkbox" name="use_cases[]" value="analytics"> Analytics & Reporting</label>
      </div>
    </div>

    <h2>12. Acknowledgement</h2>
    <p>By submitting this form, you confirm that:</p>
    <ul>
      <li>The information provided is accurate and complete</li>
      <li>You are authorized to enter into business agreements on behalf of your company</li>
      <li>You agree to Trizel's Terms of Service and Privacy Policy</li>
      <li>You understand that account activation is subject to verification</li>
    </ul>
    <div class="form-group">
      <label>
        <input type="checkbox" name="agreement" required>
        I agree to the above terms and conditions *
      </label>
    </div>
    <div class="form-group">
      <label>Authorized Signature (Full Name) *</label>
      <input type="text" name="signature" required>
    </div>
    <div class="form-group">
      <label>Date *</label>
      <input type="date" name="date" required>
    </div>
  </form>
</body>
</html>
```

---

## 4. Rate Card Change Approval Workflow

### Workflow Design
```typescript
// When LSP updates a rate card that affects multiple shippers:

1. LSP initiates rate card change
2. System identifies all affected shippers using this rate card
3. Creates approval requests for each affected shipper
4. Notifies shippers of pending rate changes
5. Shippers can:
   - Approve the changes
   - Reject with feedback
   - Negotiate alternatives
6. LSP can:
   - View approval status
   - Modify proposal based on feedback
   - Set effective dates per shipper
7. System tracks:
   - Original vs proposed rates
   - Approval timeline
   - Historical changes
```

### Database Schema for Approvals
```sql
-- Rate card change proposals
CREATE TABLE public.rate_card_change_proposals (
  id uuid PRIMARY KEY DEFAULT extensions.uuid_generate_v4(),
  rate_card_id uuid REFERENCES public.rate_cards(id),
  lsp_account_id uuid REFERENCES public.accounts(id),
  
  -- Change details
  proposed_changes jsonb NOT NULL, -- Detailed diff of changes
  change_summary text NOT NULL,
  justification text,
  
  -- Timing
  proposed_effective_date date NOT NULL,
  created_at timestamptz DEFAULT now(),
  created_by uuid REFERENCES auth.users(id),
  
  -- Status
  status text DEFAULT 'draft' CHECK (
    status IN ('draft', 'pending_approval', 'partially_approved', 'approved', 'rejected', 'withdrawn')
  )
);

-- Approval requests per affected shipper
CREATE TABLE public.rate_card_approval_requests (
  id uuid PRIMARY KEY DEFAULT extensions.uuid_generate_v4(),
  proposal_id uuid REFERENCES public.rate_card_change_proposals(id),
  shipper_account_id uuid REFERENCES public.accounts(id),
  
  -- Approval details
  status text DEFAULT 'pending' CHECK (
    status IN ('pending', 'approved', 'rejected', 'negotiating')
  ),
  
  -- Response
  responded_at timestamptz,
  responded_by uuid REFERENCES auth.users(id),
  response_notes text,
  
  -- Negotiation
  counter_proposal jsonb,
  negotiated_effective_date date,
  
  -- Notifications
  notification_sent_at timestamptz,
  reminder_sent_at timestamptz,
  
  created_at timestamptz DEFAULT now(),
  
  UNIQUE(proposal_id, shipper_account_id)
);
```

---

## 5. Implementation Tasks

### Phase 1: Foundation (Week 1-2)
1. **Database Setup**
   - [ ] Create account_type field and update existing accounts
   - [ ] Create business profile tables (lsp_profiles, shipper_profiles)
   - [ ] Create connection management tables
   - [ ] Create usage tracking tables
   - [ ] Create pricing tables
   - [ ] Implement RLS policies

2. **Account Type System**
   - [ ] Update account creation flow to include type selection
   - [ ] Create type-specific dashboards
   - [ ] Update navigation based on account type
   - [ ] Implement type-specific permissions

3. **Role Implementation**
   - [ ] Add new roles to roles table
   - [ ] Create role-permission mappings
   - [ ] Update RBAC helper functions
   - [ ] Update UI to show role-specific features

### Phase 2: Onboarding Forms (Week 2-3)
1. **Form Development**
   - [ ] Create LSP onboarding form component
   - [ ] Create Shipper onboarding form component
   - [ ] Implement form validation with Zod
   - [ ] Create server actions for form submission
   - [ ] Store data in profile tables

2. **Verification Flow**
   - [ ] Create admin verification dashboard
   - [ ] Implement verification workflow
   - [ ] Add status tracking and notifications
   - [ ] Create approval/rejection actions

### Phase 3: Connection Management (Week 3-4)
1. **Invitation System**
   - [ ] Extend existing invitation system for connections
   - [ ] Create connection invitation UI
   - [ ] Implement invitation acceptance flow
   - [ ] Add connection approval workflow

2. **Connection Dashboard**
   - [ ] Create LSP connection management page
   - [ ] Create Shipper LSP directory
   - [ ] Implement connection status management
   - [ ] Add rate card assignment UI

### Phase 4: Usage & Pricing (Week 4-5)
1. **Usage Tracking**
   - [ ] Implement usage event tracking
   - [ ] Create usage aggregation jobs
   - [ ] Build usage dashboard
   - [ ] Add usage alerts for limits

2. **Pricing Integration**
   - [ ] Create pricing tier management
   - [ ] Implement tier assignment flow
   - [ ] Add manual override UI for admins
   - [ ] Create billing preview dashboard

### Phase 5: Rate Card Approvals (Week 5-6)
1. **Approval Workflow**
   - [ ] Create rate card change proposal system
   - [ ] Build approval request UI
   - [ ] Implement notification system
   - [ ] Add approval tracking dashboard

2. **Testing & Refinement**
   - [ ] End-to-end testing of all flows
   - [ ] Performance optimization
   - [ ] Security audit
   - [ ] User acceptance testing

---

## 6. Technical Implementation Details

### API Routes Structure
```
/api/
  /onboarding/
    /lsp/           # LSP onboarding endpoints
    /shipper/       # Shipper onboarding endpoints
    /verify/        # Verification endpoints
  /connections/
    /invite/        # Send connection invitations
    /accept/        # Accept invitations
    /manage/        # Update connection status
  /usage/
    /track/         # Track usage events
    /report/        # Get usage reports
  /pricing/
    /tiers/         # Get available tiers
    /assign/        # Assign tier to account
    /override/      # Set custom limits
```

### Component Structure
```
/app/
  /onboarding/
    /lsp/
      /_components/
        /lsp-form.tsx
        /lsp-profile-wizard.tsx
    /shipper/
      /_components/
        /shipper-form.tsx
        /shipper-profile-wizard.tsx
  /home/
    /[account]/
      /connections/
        /_components/
          /connection-list.tsx
          /invite-modal.tsx
          /connection-details.tsx
      /usage/
        /_components/
          /usage-dashboard.tsx
          /usage-chart.tsx
      /settings/
        /pricing/
          /_components/
            /pricing-tier-selector.tsx
            /usage-limits.tsx
```

---

## 7. Migration Strategy

### Existing Account Migration
```sql
-- Set all existing accounts as shippers (current customer focus)
UPDATE public.accounts 
SET account_type = 'shipper' 
WHERE account_type IS NULL;

-- Create shipper profiles for existing accounts
INSERT INTO public.shipper_profiles (account_id, legal_name, verification_status)
SELECT id, name, 'verified'
FROM public.accounts
WHERE account_type = 'shipper';
```

### Gradual Feature Rollout
1. **Week 1**: Enable account type selection for new accounts
2. **Week 2**: Roll out onboarding forms to select beta users
3. **Week 3**: Enable connection invitations
4. **Week 4**: Activate usage tracking
5. **Week 5**: Implement pricing limits
6. **Week 6**: Full platform launch

---

## 8. Success Metrics

### Technical Metrics
- Onboarding completion rate > 80%
- Verification turnaround < 24 hours
- Connection acceptance rate > 60%
- System uptime > 99.9%

### Business Metrics
- LSP acquisition: 20+ in first month
- Shipper acquisition: 50+ in first month
- Active connections: 100+ in first month
- Platform usage: 500+ invoices/month

---

## Next Steps
1. Review and approve this implementation plan
2. Set up development environment for new features
3. Begin Phase 1 database implementation
4. Create UI mockups for key screens
5. Schedule weekly progress reviews

---

*Document Version: 1.0*
*Created: January 2025*
*Last Updated: January 2025*