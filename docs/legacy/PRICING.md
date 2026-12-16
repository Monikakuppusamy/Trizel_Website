# Trizel Pricing Strategy & Customer Limits

## Overview

Trizel serves two distinct customer segments in the freight and logistics industry:
- **LSPs (Logistics Service Providers)**: Freight forwarders, 3PLs, carriers
- **Shippers**: Import/export companies, manufacturers, retailers

## Frontend Display Strategy

While we maintain multiple enterprise tiers in the backend for internal management and flexibility, the frontend consolidates all enterprise options into a single "Enterprise" tier showing "Custom" pricing. This creates a cleaner user experience with only 3 visible tiers per customer type:

- **Visible to Users**: Starter, Professional, Enterprise (Custom)
- **Backend Structure**: Starter, Professional, Enterprise Standard, Enterprise Plus, Enterprise Custom

This approach allows us to:
1. Simplify the decision-making process for customers
2. Encourage direct sales conversations for enterprise needs
3. Maintain flexibility in enterprise pricing without UI complexity
4. A/B test different enterprise tier structures internally

## Pricing Tiers & Limits

### LSP (Logistics Service Provider) Pricing

#### Starter Tier - $800/month
**Target**: Small freight forwarders, regional carriers
- **Accounts**: 3 included
- **Lane Pairs**: 15 included (5 per account)
- **Users**: Up to 8 users
- **Monthly Invoice Processing**: Up to 500 invoices
- **Support**: Email support (48h response)
- **Features**: Basic dashboard, standard reporting

**Overages**:
- Additional accounts: $50/account (includes 5 lane pairs)
- Additional users: $25/user
- Additional invoices: Tiered pricing
  - 501-1,000: $2/invoice
  - 1,001-2,500: $1.50/invoice
  - 2,501+: $1/invoice

#### Professional Tier - $2,500/month
**Target**: Mid-market LSPs, growing freight forwarders
- **Accounts**: 10 included
- **Lane Pairs**: 50 included (5 per account)
- **Users**: Up to 25 users
- **Monthly Invoice Processing**: Up to 2,000 invoices
- **Support**: Priority email + phone (24h response)
- **Features**: Advanced reporting, API access, bulk processing

**Overages**:
- Additional accounts: $40/account (includes 5 lane pairs)
- Additional users: $20/user
- Additional invoices: Tiered pricing
  - 2,001-4,000: $1.50/invoice
  - 4,001-8,000: $1/invoice
  - 8,001+: $0.75/invoice

#### Enterprise Standard - $8,000/month
**Target**: Large freight forwarders, established 3PLs
- **Accounts**: 25 included
- **Lane Pairs**: 200 included
- **Users**: Up to 20 users
- **Monthly Invoice Processing**: Up to 5,000 invoices
- **Support**: Dedicated CSM, phone support (4h response)
- **Features**: Custom integrations, advanced analytics, white-labeling

#### Enterprise Plus - $15,000/month
**Target**: Major logistics companies, global 3PLs
- **Accounts**: 50 included
- **Lane Pairs**: 500 included
- **Users**: Up to 50 users
- **Monthly Invoice Processing**: Up to 12,000 invoices
- **Support**: Dedicated CSM, 24/7 phone support (2h response)
- **Features**: Full API access, custom workflows, dedicated infrastructure

#### Enterprise Custom - Starting $25,000/month
**Target**: Enterprise logistics companies, major carriers
- **Accounts**: Unlimited
- **Lane Pairs**: Unlimited
- **Users**: Unlimited
- **Monthly Invoice Processing**: Unlimited
- **Support**: Dedicated team, 24/7 priority support (1h response)
- **Features**: Custom development, on-premise deployment options, SLA guarantees

---

### Shipper (Import/Export Company) Pricing

#### Starter Tier - $1,200/month
**Target**: Small-medium importers, regional manufacturers
- **Users**: 3 included
- **Monthly Invoice Processing**: 200 invoices
- **LSP Connections**: Up to 5 LSPs
- **Support**: Email support (48h response)
- **Features**: Basic dashboard, standard reporting, invoice validation

**Overages**:
- Additional users: $300/user
- Additional invoices: Tiered pricing
  - 201-500: $3/invoice
  - 501-1,000: $2.50/invoice
  - 1,001+: $2/invoice
- Additional LSP connections: $100/LSP

#### Professional Tier - $3,500/month
**Target**: Mid-market shippers, growing manufacturers
- **Users**: 8 included
- **Monthly Invoice Processing**: 800 invoices
- **LSP Connections**: Up to 15 LSPs
- **Support**: Priority email + phone (24h response)
- **Features**: Advanced analytics, cost optimization insights, API access

**Overages**:
- Additional users: $250/user
- Additional invoices: Tiered pricing
  - 801-2,000: $2.50/invoice
  - 2,001-5,000: $2/invoice
  - 5,001+: $1.50/invoice
- Additional LSP connections: $75/LSP

#### Enterprise Standard - $12,000/month
**Target**: Large shippers, major manufacturers
- **Users**: Up to 15 users
- **Monthly Invoice Processing**: Up to 3,000 invoices
- **LSP Connections**: Up to 25 LSPs
- **Support**: Dedicated CSM, phone support (4h response)
- **Features**: Custom reporting, ERP integrations, spend analytics

#### Enterprise Plus - $20,000/month
**Target**: Global shippers, Fortune 500 companies
- **Users**: Up to 30 users
- **Monthly Invoice Processing**: Up to 8,000 invoices
- **LSP Connections**: Up to 50 LSPs
- **Support**: Dedicated CSM, 24/7 phone support (2h response)
- **Features**: Advanced spend analytics, predictive insights, custom dashboards

#### Enterprise Custom - Starting $35,000/month
**Target**: Global enterprises, major retailers
- **Users**: Unlimited
- **Monthly Invoice Processing**: Unlimited
- **LSP Connections**: Unlimited
- **Support**: Dedicated team, 24/7 priority support (1h response)
- **Features**: Custom development, enterprise SSO, compliance reporting

---

## Enterprise Customer Profiles

### LSP Enterprise Typical Usage
- **Large Freight Forwarders**: 15-50 users, 100-500 lane pairs, 2,000-10,000 invoices/month
- **Global 3PLs**: 25-75 users, 200-1,000 lane pairs, 5,000-25,000 invoices/month
- **Major Carriers**: 10-40 users, 50-300 lane pairs, 1,000-8,000 invoices/month

### Shipper Enterprise Typical Usage
- **Large Manufacturers**: 8-25 users, 1,500-8,000 invoices/month, 10-30 LSP relationships
- **Global Retailers**: 15-40 users, 3,000-15,000 invoices/month, 20-50 LSP relationships
- **Fortune 500 Companies**: 20-60 users, 5,000-30,000 invoices/month, 30-100 LSP relationships

---

## Annual Contract Incentives

### Discount Structure
- **Annual Payment**: 15% discount on all tiers
- **Multi-year Enterprise**: 20% discount (2+ year commitment)
- **Volume Commitment Bonus**: Additional 5-10% for guaranteed minimums

### Enterprise Contract Features
- **Service Level Agreements**: 99.9% uptime guarantee
- **Data Security**: SOC 2 compliance, custom security requirements
- **Integration Support**: Dedicated technical team for custom integrations
- **Training & Onboarding**: Comprehensive user training and change management

---

## Revenue Projections for $1M Target

### Recommended Customer Mix for $1M Annual Revenue

**Scenario 1: Balanced Enterprise Focus**
- LSPs: 5 Starter + 8 Professional + 5 Enterprise Standard/Plus
- Shippers: 5 Starter + 5 Professional + 3 Enterprise Standard/Plus
- **Monthly Revenue**: ~$83,500
- **Annual Revenue**: ~$1,000,000
- **Total Customers**: 31

**Scenario 2: High-Volume Professional**
- LSPs: 8 Starter + 12 Professional + 3 Enterprise
- Shippers: 10 Starter + 8 Professional + 2 Enterprise
- **Monthly Revenue**: ~$83,400
- **Annual Revenue**: ~$1,000,000
- **Total Customers**: 43

---

## Value Proposition & ROI

### Manual Invoice Auditing Costs
- **Industry Standard**: $100 per invoice for manual auditing
- **Average Invoice Value**: $200 - $20,000
- **Error Rate**: 15-25% in manual processes

### Trizel ROI Examples
- **Enterprise Shipper** (3,000 invoices/month):
  - Manual cost: $300,000/month
  - Trizel cost: $12,000/month
  - **Monthly savings**: $288,000 (2,400% ROI)

- **Professional LSP** (2,000 invoices/month):
  - Manual cost: $200,000/month
  - Trizel cost: $2,500/month
  - **Monthly savings**: $197,500 (7,900% ROI)

---

## Implementation Notes

### Phase 1: SMB Foundation (Months 1-6)
- Focus on Starter and Professional tiers
- Self-service onboarding
- Prove product-market fit

### Phase 2: Enterprise Development (Months 7-12)
- Build enterprise features and integrations
- Develop enterprise sales capabilities
- Target key enterprise accounts

### Phase 3: Scale & Optimize (Year 2+)
- Platform integrations and partnerships
- Geographic expansion
- Advanced analytics and AI features

---

## Implementation Details

### Account Creation & Approval Process

#### For Customers Creating Shipper Accounts
1. **Initial State**: Customer has "customer" role in LSP account (free, limited access)
2. **Upgrade Path**: Can create full shipper account for invoice validation
3. **Approval Required**: Super admin approval with document verification
4. **Documents Required**:
   - Company registration certificate
   - Tax ID / VAT certificate
   - Recent bank statement
5. **Payment**: Required before activation

#### For Vendors Creating LSP Accounts
1. **Initial State**: Vendor has "vendor" role in shipper account (free, limited access)
2. **Upgrade Path**: Can create full LSP account for complete functionality
3. **Same approval and document process as above

### Customer Access Without Paid Account

**Customer Role in LSP Account (Free)**:
- View rate cards assigned to them
- View invoices (without validation details)
- See blurred validation results with upgrade prompts
- Basic shipment tracking
- Cannot create or validate invoices

**Upgrade Incentives**:
- Validation results show potential savings (blurred)
- "You could save $X,XXX on this invoice" messages
- Limited to viewing only, no action capabilities

### Metered Billing System

#### How Overages Work
1. **Base Plan**: Includes set number of invoices/users/connections
2. **Usage Tracking**: Real-time monitoring of resource usage
3. **Tiered Overage Pricing**: Lower per-unit cost at higher volumes
4. **Automatic Billing**: Overages charged at end of billing cycle

#### Example: LSP Starter ($800/month)
- Processes 750 invoices in a month (500 included + 250 overage)
- Overage calculation:
  - First 500: Included ($0)
  - Next 250 (501-750): 250 × $2 = $500
- Total bill: $800 + $500 = $1,300

#### Example: Shipper Professional ($3,500/month)
- Processes 2,500 invoices in a month (800 included + 1,700 overage)
- Overage calculation:
  - First 800: Included ($0)
  - Next 1,200 (801-2,000): 1,200 × $2.50 = $3,000
  - Next 500 (2,001-2,500): 500 × $2 = $1,000
- Total bill: $3,500 + $3,000 + $1,000 = $7,500

### Usage Notifications & Limits

#### Warning Thresholds
- **80% Usage**: Email warning about approaching limits
- **100% Usage**: Notification about overage charges applying
- **150% Usage**: Urgent upgrade recommendation

#### Email Sequences (Configurable by Admin)
1. **Approaching Limit** (80%):
   - Immediate: "You've used 80% of your invoice limit"
   - 24 hours: "Upgrade to avoid overage charges"

2. **Limit Exceeded** (100%+):
   - Immediate: "You've exceeded your plan limits"
   - 2 hours: "Overage charges now apply"
   - 24 hours: "Consider upgrading to save on overages"

### Feature Access by Tier

#### LSP Account Features
| Feature | Customer Role | Starter | Professional | Enterprise |
|---------|--------------|---------|--------------|------------|
| View Rate Cards | ✓ | ✓ | ✓ | ✓ |
| Create Rate Cards | ✗ | ✓ | ✓ | ✓ |
| View Invoices | ✓ (Limited) | ✓ | ✓ | ✓ |
| Invoice Validation | ✗ (Blurred) | ✓ | ✓ | ✓ |
| Basic Analytics | ✗ | ✓ | ✓ | ✓ |
| Advanced Analytics | ✗ | ✗ | ✓ | ✓ |
| API Access | ✗ | ✗ | ✓ | ✓ |

#### Shipper Account Features
| Feature | Vendor Role | Starter | Professional | Enterprise |
|---------|------------|---------|--------------|------------|
| Submit Rate Cards | ✓ | N/A | N/A | N/A |
| Invoice Validation | ✗ | ✓ | ✓ | ✓ |
| Spend Analytics | ✗ | ✓ (Basic) | ✓ | ✓ |
| Cost Optimization | ✗ | ✗ | ✓ | ✓ |
| ERP Integration | ✗ | ✗ | ✗ | ✓ |

### No Free Tier Policy

- **No free shipper or LSP accounts** (only free roles within accounts)
- All account creation requires super admin approval
- Payment verification before account activation
- Document verification required for compliance

---

*Last Updated: July 2025*
*Version: 3.0*