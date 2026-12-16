# LSP Rate Card Multi-Customer Assignment Design

## Overview

This document outlines the design for allowing LSPs to:
1. Assign rate cards to multiple customers at once
2. Update rates centrally with approval workflows for all affected customers

## Current State

- LSPs can create rate cards without initial customer assignment
- Rate cards are tied to a single customer through vendor_relationships
- Updates require manual editing per customer

## Proposed Solution

### 1. Rate Card Templates (Master Rate Cards)

Create a concept of "Master Rate Cards" or "Rate Card Templates" that LSPs maintain:

```sql
-- New table: rate_card_templates
CREATE TABLE rate_card_templates (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  lsp_account_id uuid REFERENCES accounts(id),
  template_name text NOT NULL,
  template_code text UNIQUE,
  base_currency text,
  is_active boolean DEFAULT true,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

-- Link rate cards to templates
ALTER TABLE rate_cards 
ADD COLUMN template_id uuid REFERENCES rate_card_templates(id),
ADD COLUMN is_template_based boolean DEFAULT false;
```

### 2. Multi-Customer Assignment

#### Option A: Junction Table Approach
```sql
-- New table: rate_card_customer_assignments
CREATE TABLE rate_card_customer_assignments (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  rate_card_id uuid REFERENCES rate_cards(id),
  customer_account_id uuid REFERENCES accounts(id),
  assigned_at timestamptz DEFAULT now(),
  assigned_by uuid REFERENCES auth.users(id),
  is_active boolean DEFAULT true,
  UNIQUE(rate_card_id, customer_account_id)
);
```

#### Option B: Template Instantiation Approach (Recommended)
- LSP creates a master rate card template
- When assigning to customers, create instances (copies) for each customer
- Link instances back to the template for centralized updates

### 3. UI Components

#### A. Rate Card Assignment Dialog
```tsx
interface RateCardAssignmentDialogProps {
  rateCardIds: string[];
  lspAccountId: string;
}

// Features:
// - Multi-select customer list
// - Bulk assignment
// - Assignment preview
// - Confirmation with customer count
```

#### B. Template Management Dashboard
```tsx
// Features:
// - List all rate card templates
// - Show customer assignments per template
// - Bulk update actions
// - Version history
```

### 4. Centralized Rate Updates

#### Workflow:
1. LSP selects a template to update
2. Makes changes to rates/charges
3. System identifies all affected customer rate cards
4. Creates approval requests for each customer
5. Tracks approval status per customer
6. Updates approved rate cards, maintains old version for rejected ones

#### Implementation:
```sql
-- New table: rate_card_bulk_updates
CREATE TABLE rate_card_bulk_updates (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  template_id uuid REFERENCES rate_card_templates(id),
  update_description text,
  changes jsonb, -- Store what changed
  created_by uuid REFERENCES auth.users(id),
  created_at timestamptz DEFAULT now(),
  status text DEFAULT 'pending' -- pending, in_progress, completed
);

-- Track individual customer approvals
CREATE TABLE rate_card_bulk_update_approvals (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  bulk_update_id uuid REFERENCES rate_card_bulk_updates(id),
  rate_card_id uuid REFERENCES rate_cards(id),
  customer_account_id uuid REFERENCES accounts(id),
  approval_status text DEFAULT 'pending', -- pending, approved, rejected
  approved_by uuid REFERENCES auth.users(id),
  approved_at timestamptz,
  rejection_reason text
);
```

### 5. Features to Implement

#### Phase 1: Multi-Customer Assignment
1. **Bulk Assignment UI**
   - Select multiple rate cards
   - Choose multiple customers
   - Preview assignments
   - Execute bulk creation

2. **Assignment Management**
   - View all customers using a rate card
   - Add/remove customer assignments
   - Track assignment history

#### Phase 2: Centralized Updates
1. **Template-Based Updates**
   - Edit master template
   - Preview impact (affected customers)
   - Generate approval requests
   - Track approval progress

2. **Differential Updates**
   - Only update changed fields
   - Maintain customer-specific overrides
   - Version control for audit trail

3. **Approval Dashboard**
   - LSP view: Track approval status across customers
   - Customer view: Review and approve/reject changes
   - Notification system for updates

### 6. Database Schema Changes

```sql
-- Add template support to rate_cards
ALTER TABLE rate_cards ADD COLUMN IF NOT EXISTS template_id uuid REFERENCES rate_card_templates(id);
ALTER TABLE rate_cards ADD COLUMN IF NOT EXISTS is_template_based boolean DEFAULT false;
ALTER TABLE rate_cards ADD COLUMN IF NOT EXISTS template_version integer DEFAULT 1;

-- Add indexing for performance
CREATE INDEX idx_rate_cards_template_id ON rate_cards(template_id);
CREATE INDEX idx_rate_card_customer_assignments_rate_card ON rate_card_customer_assignments(rate_card_id);
CREATE INDEX idx_rate_card_customer_assignments_customer ON rate_card_customer_assignments(customer_account_id);
```

### 7. API Endpoints

```typescript
// Assign rate cards to multiple customers
POST /api/rate-cards/bulk-assign
{
  rateCardIds: string[],
  customerAccountIds: string[],
  effectiveFrom?: string
}

// Update template and propagate to customers
POST /api/rate-card-templates/{templateId}/bulk-update
{
  updates: {
    charges?: ChargeUpdate[],
    validity?: ValidityUpdate
  },
  affectedCustomerIds?: string[] // Optional: specific customers
}

// Get assignment status
GET /api/rate-cards/{rateCardId}/assignments

// Track bulk update progress
GET /api/rate-card-updates/{updateId}/status
```

### 8. UI Mockups

#### Multi-Customer Assignment Flow:
1. LSP selects rate cards from list (checkbox selection)
2. Clicks "Assign to Customers" button
3. Modal opens with:
   - Selected rate cards summary
   - Customer multi-select dropdown
   - Effective date picker
   - Assignment preview table
4. Confirmation and execution

#### Centralized Update Flow:
1. LSP views rate card template
2. Clicks "Update Rates" button
3. Edit form with:
   - Current vs New rate comparison
   - Affected customers list
   - Update description field
4. Review and submit for approval
5. Dashboard shows approval progress

### 9. Benefits

1. **Efficiency**: Assign rate cards to multiple customers in one action
2. **Consistency**: Maintain standardized rates across customers
3. **Flexibility**: Allow customer-specific overrides when needed
4. **Transparency**: Clear approval workflows for all parties
5. **Scalability**: Handle hundreds of customer assignments efficiently

### 10. Implementation Priority

1. **Phase 1** (High Priority):
   - Multi-customer assignment UI
   - Basic bulk operations
   - Assignment tracking

2. **Phase 2** (Medium Priority):
   - Template system
   - Centralized updates
   - Approval workflows

3. **Phase 3** (Future):
   - Advanced features like conditional rates
   - Automated approval rules
   - Rate optimization suggestions