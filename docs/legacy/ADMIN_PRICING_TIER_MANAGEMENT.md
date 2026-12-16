# Admin Pricing Tier Management

## Overview

The admin pricing tier management system provides a comprehensive UI for super admins to create, edit, and manage pricing tiers for both LSP and Shipper accounts. The system is fully editable and supports different pricing structures for different account types.

## Features

### 1. Pricing Tier Management

- **View Pricing Tiers**: Browse all pricing tiers for LSP and Shipper accounts in separate tabs
- **Create New Tiers**: Add new pricing tiers with custom pricing and features
- **Edit Existing Tiers**: Modify all aspects of existing pricing tiers
- **Toggle Active Status**: Enable/disable tiers without deletion
- **Delete Tiers**: Remove obsolete pricing tiers

### 2. Tier Configuration

Each pricing tier includes:

#### Basic Information
- **Display Name**: User-friendly name shown to customers
- **Tier Name**: Internal identifier (auto-generated or custom)
- **Monthly Price**: Base monthly subscription cost
- **Annual Price**: Yearly price with optional discount (auto-calculated at 15% off)
- **Sort Order**: Controls display order on pricing pages
- **Active Status**: Whether the tier is available for selection
- **Popular Badge**: Highlights recommended tiers

#### Resource Limits
- **Included Users**: Number of team members included
- **Monthly Invoices**: Invoice processing limit per month
- **Customer Accounts** (LSP only): Number of customer relationships
- **Lane Pairs** (LSP only): Number of shipping lanes
- **LSP Connections** (Shipper only): Number of LSP integrations

#### Features
Comprehensive feature toggles including:
- Support levels (email, phone, 24/7, priority, dedicated CSM)
- Platform features (dashboards, reporting, analytics, API access)
- Advanced capabilities (custom integrations, white labeling, SLAs)
- Shipper-specific features (invoice validation, spend analytics, ERP integrations)

### 3. Overage Pricing Rules

- **Tiered Pricing**: Configure volume-based pricing for resources exceeding plan limits
- **Resource Types**: Set different overage rates for:
  - Additional invoices
  - Extra users
  - Customer accounts (LSP)
  - Lane pairs (LSP)
  - LSP connections (Shipper)
- **Price Tiers**: Create multiple price brackets (e.g., 0-100, 101-500, 500+)

### 4. Email Sequences

- **Usage Notifications**: Configure automated emails for usage milestones
- **Limit Warnings**: Set up alerts when approaching plan limits
- **Upgrade Prompts**: Automated marketing for plan upgrades

## Implementation Details

### Database Schema

```sql
-- Main pricing tier table
pricing_tiers:
- id: UUID
- account_type: 'lsp' | 'shipper'
- tier_name: Unique identifier
- display_name: Customer-facing name
- monthly_price: Decimal
- annual_price: Decimal
- included_users: Integer
- included_monthly_invoices: Integer
- included_customer_accounts: Integer (LSP only)
- included_lane_pairs: Integer (LSP only)
- included_lsp_connections: Integer (Shipper only)
- features: JSONB (feature flags)
- sort_order: Integer
- is_active: Boolean
- is_popular: Boolean

-- Overage pricing rules
metered_pricing_rules:
- id: UUID
- pricing_tier_id: Foreign key (optional)
- resource_type: Text
- from_quantity: Integer
- to_quantity: Integer (null = unlimited)
- price_per_unit: Decimal
```

### API Endpoints

All endpoints require super admin authentication:

#### Pricing Tiers
- `GET /api/admin/pricing-tiers?type={lsp|shipper}` - List tiers
- `POST /api/admin/pricing-tiers` - Create new tier
- `PUT /api/admin/pricing-tiers/[id]` - Update tier
- `DELETE /api/admin/pricing-tiers/[id]` - Delete tier
- `PATCH /api/admin/pricing-tiers/[id]/toggle` - Toggle active status

#### Overage Rules
- `GET /api/admin/overage-rules` - List all rules
- `POST /api/admin/overage-rules` - Create rule
- `PUT /api/admin/overage-rules/[id]` - Update rule
- `DELETE /api/admin/overage-rules/[id]` - Delete rule

## Usage Instructions

### Creating a New Pricing Tier

1. Navigate to Admin > Pricing Management
2. Select the account type tab (LSP or Shipper)
3. Click "Add Tier" button
4. Fill in the basic information:
   - Enter a display name (e.g., "Professional")
   - Set monthly price (annual price auto-calculates)
   - Configure sort order for display position
5. Set resource limits appropriate for the tier
6. Toggle features based on tier capabilities
7. Click "Create Tier" to save

### Editing Existing Tiers

1. Find the tier in the appropriate tab
2. Click the menu (⋮) and select "Edit"
3. Modify any fields across the three tabs:
   - Basic Info
   - Limits & Resources
   - Features
4. Click "Update Tier" to save changes

### Managing Overage Rules

1. Go to the "Overage Rules" tab
2. Click "Add Rule" for a resource type
3. Set the quantity range and price per unit
4. Rules are automatically sorted by quantity ranges

## Best Practices

1. **Pricing Strategy**
   - Keep tier names consistent and descriptive
   - Use sort_order to position tiers logically
   - Mark one tier as "popular" to guide users

2. **Feature Management**
   - Enable features progressively across tiers
   - Ensure enterprise tiers have all lower-tier features
   - Document feature implications clearly

3. **Resource Limits**
   - Set realistic limits based on usage data
   - Consider overage pricing for flexibility
   - Monitor usage patterns to adjust limits

4. **Testing**
   - Test pricing changes in development first
   - Verify subscription flows with new tiers
   - Check impact on existing subscriptions

## Security Considerations

- Only super admins can access pricing management
- All API endpoints verify admin status
- Changes are logged for audit purposes
- Use admin client for database operations

## Future Enhancements

1. **A/B Testing**: Test different pricing structures
2. **Regional Pricing**: Location-based pricing
3. **Promotional Codes**: Discount management
4. **Usage Analytics**: Insights into tier performance
5. **Bulk Operations**: Update multiple tiers at once
6. **Version History**: Track pricing changes over time