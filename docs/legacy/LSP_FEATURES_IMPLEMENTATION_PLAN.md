# LSP Features Implementation Plan
*Last Updated: July 17, 2025*

## Overview

The LSP (Logistics Service Provider) account type has been created with basic functionality, but key operational features remain as placeholders. This document outlines the implementation plan for completing the LSP portal.

## Current State

### ✅ Completed
- LSP account type and database schema
- LSP onboarding wizard
- LSP profile management
- Rate card upload and management
- Multi-customer rate card assignment
- Basic navigation structure

### 🚧 Placeholder Pages (Need Implementation)
1. **My Customers** - `/home/[account]/customers`
2. **RFQs** - `/home/[account]/rfqs`
3. **Shipments** - `/home/[account]/shipments`
4. **Analytics** - `/home/[account]/analytics` (shared with shippers)

## Implementation Roadmap

### Phase 1: My Customers (1-2 weeks)

#### Purpose
Enable LSPs to manage their shipper relationships and view connected customers.

#### Features
1. **Customer List View**
   - Table of connected shippers with status
   - Customer since date
   - Number of active rate cards
   - Last activity/shipment
   - Quick actions (view rates, send message)

2. **Customer Invitation System**
   - Invite new shippers to connect
   - Pending invitation tracking
   - Invitation reminders
   - Bulk invitation upload

3. **Customer Details Page**
   - Customer profile information
   - Assigned rate cards
   - Shipment history
   - Revenue metrics
   - Communication log

4. **Customer-Specific Pricing**
   - View/edit customer-specific rates
   - Bulk rate updates
   - Rate expiry notifications
   - Rate comparison tools

#### Database Requirements
```sql
-- Already exists: vendor_relationships table links LSPs to shippers
-- Need to add:
- customer_invitations (for pending invites)
- customer_communication_log
- customer_preferences
```

#### UI Components Needed
- CustomerListTable
- CustomerInviteModal
- CustomerDetailsCard
- CustomerRateCardsView
- CustomerMetricsCard

### Phase 2: RFQ Management (2-3 weeks)

#### Purpose
Enable shippers to request quotes and LSPs to respond with competitive bids.

#### Features
1. **RFQ Inbox**
   - List of incoming RFQs
   - Filter by status (new, responded, won, lost)
   - Sort by urgency/value
   - Quick response actions

2. **RFQ Details & Response**
   - Shipment requirements display
   - Auto-match with rate cards
   - Custom quote builder
   - Validity period setting
   - Terms and conditions

3. **Bid Management**
   - Track submitted bids
   - Win/loss notifications
   - Competitor analysis (anonymized)
   - Success rate metrics

4. **RFQ Analytics**
   - Response rate tracking
   - Win rate by lane/customer
   - Average response time
   - Price competitiveness

#### Database Schema
```sql
CREATE TABLE rfqs (
  id UUID PRIMARY KEY,
  shipper_account_id UUID REFERENCES accounts(id),
  status TEXT, -- draft, published, closed, awarded
  shipment_details JSONB,
  required_by_date DATE,
  expires_at TIMESTAMP,
  created_at TIMESTAMP
);

CREATE TABLE rfq_responses (
  id UUID PRIMARY KEY,
  rfq_id UUID REFERENCES rfqs(id),
  lsp_account_id UUID REFERENCES accounts(id),
  quoted_amount DECIMAL,
  validity_period INTEGER,
  terms JSONB,
  status TEXT, -- draft, submitted, won, lost
  created_at TIMESTAMP
);
```

#### Workflow
1. Shipper creates RFQ with requirements
2. System notifies relevant LSPs
3. LSPs submit quotes
4. Shipper reviews and selects winner
5. Convert to booking (future phase)

### Phase 3: Shipment Management (3-4 weeks)

#### Purpose
Track and manage active shipments from booking to delivery.

#### Features
1. **Shipment Dashboard**
   - Active shipments overview
   - Status distribution chart
   - Delayed shipments alerts
   - Today's milestones

2. **Shipment List**
   - Comprehensive shipment table
   - Advanced filtering
   - Bulk status updates
   - Export functionality

3. **Shipment Details**
   - Full shipment timeline
   - Document management
   - Milestone tracking
   - Communication thread
   - Invoice linkage

4. **Booking Creation**
   - Convert RFQ to booking
   - Manual booking entry
   - Rate card validation
   - Booking confirmation

#### Database Schema
```sql
CREATE TABLE shipments (
  id UUID PRIMARY KEY,
  booking_number TEXT UNIQUE,
  lsp_account_id UUID,
  shipper_account_id UUID,
  rfq_id UUID REFERENCES rfqs(id),
  rate_card_id UUID,
  status TEXT,
  origin_location TEXT,
  destination_location TEXT,
  cargo_details JSONB,
  milestones JSONB[],
  created_at TIMESTAMP
);

CREATE TABLE shipment_documents (
  id UUID PRIMARY KEY,
  shipment_id UUID REFERENCES shipments(id),
  document_type TEXT,
  document_url TEXT,
  uploaded_by UUID,
  uploaded_at TIMESTAMP
);
```

#### Integration Points
- Link to invoice validation
- Connect with rate cards
- RFQ conversion flow
- Email notifications

### Phase 4: LSP Analytics (2 weeks)

#### Purpose
Provide LSPs with insights into their business performance.

#### Features
1. **Revenue Analytics**
   - Revenue by customer
   - Revenue by lane
   - Growth trends
   - Forecast projections

2. **Operational Metrics**
   - On-time delivery rate
   - Volume utilization
   - Lane performance
   - Service level achievements

3. **Customer Analytics**
   - Customer lifetime value
   - Retention metrics
   - Growth opportunities
   - Satisfaction scores

4. **Competitive Intelligence**
   - Market share by lane (anonymized)
   - Price positioning
   - Win/loss analysis
   - Bid success factors

#### Components
- Reuse existing chart components
- Create LSP-specific metric cards
- Build comparative dashboards
- Add export/reporting tools

## Technical Considerations

### State Management
- Use React Query for data fetching
- Implement optimistic updates
- Add real-time updates for RFQs

### Performance
- Pagination for large datasets
- Virtual scrolling for lists
- Dashboard widget lazy loading
- Cache frequently accessed data

### Security
- RLS policies for multi-tenancy
- Customer data isolation
- Audit trails for all actions
- Role-based feature access

## Implementation Priority

### Quick Wins (Can start immediately)
1. **My Customers - Basic List** (3-5 days)
   - Display connected shippers
   - Show basic metrics
   - Link to rate cards

2. **Simple RFQ Inbox** (5-7 days)
   - Basic RFQ creation
   - Simple response form
   - Status tracking

### Core Features (Next sprint)
1. Complete customer management
2. Full RFQ workflow
3. Basic shipment tracking

### Advanced Features (Future)
1. Analytics dashboards
2. Automated notifications
3. Mobile app support
4. API integrations

## Success Metrics

1. **Customer Management**
   - Number of connected customers
   - Invitation conversion rate
   - Customer engagement score

2. **RFQ Module**
   - Average response time
   - Bid win rate
   - Quote accuracy

3. **Shipments**
   - On-time delivery rate
   - Document completion rate
   - Issue resolution time

4. **Overall Platform**
   - LSP user retention
   - Feature adoption rate
   - Revenue per LSP

## Conclusion

The LSP features are essential for creating a true two-sided marketplace. Starting with customer management provides immediate value, while RFQ and shipment features complete the operational workflow. The phased approach allows for iterative development and user feedback incorporation.