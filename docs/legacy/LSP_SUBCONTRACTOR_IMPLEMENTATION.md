# LSP Subcontractor Implementation Guide

## Overview

This document describes the implementation of LSP-to-LSP subcontractor relationships, allowing LSPs to outsource services to other LSPs with markup management and rate card aggregation.

## Architecture

### Database Schema

1. **subcontractor_invitations**: Tracks invitation process from primary LSP to subcontractor
2. **subcontractor_relationships**: Manages active relationships between LSPs
3. **subcontractor role**: Team member role with limited access (hierarchy level 9)

### Key Differences from Vendor/Customer Relationships

| Aspect | Vendor | Customer | Subcontractor |
|--------|--------|----------|---------------|
| Direction | Shipper → LSP | LSP → Shipper | LSP → LSP |
| Access Model | Team member in shipper | Team member in LSP | Team member in primary LSP |
| Rate Cards | Uploads to shipper | Views LSP rates | Uploads to own account |
| Visibility | Full shipper access | Limited LSP access | Limited primary LSP access |
| Pricing | Direct rates | Direct rates | Base rates + markup |

## Implementation Details

### 1. Database Migrations

Three migrations created:
- `20250722000001_create_subcontractor_relationships.sql`: Core tables and RLS
- `20250722000002_add_subcontractor_permissions.sql`: Permissions and views
- `20250722000003_create_subcontractor_role.sql`: Role and triggers

### 2. Permission Structure

- **New Permission**: `subcontractors.manage` - Added to owner and admin roles
- **Subcontractor Role**: Hierarchy level 9, basic settings access only
- **RLS Policies**: Both primary LSP and subcontractor can view relationships

### 3. Invitation Flow

1. Primary LSP sends invitation with optional message
2. Subcontractor LSP receives email with invitation link
3. Subcontractor accepts → creates team membership with 'subcontractor' role
4. Trigger automatically creates subcontractor_relationship record
5. Subcontractor can now access limited primary LSP features

### 4. Markup Management

- **markup_percentage**: 0-100% markup on subcontractor rates
- **markup_type**: percentage, fixed, or tiered
- **Applied during**: Rate card aggregation (to be implemented)

### 5. Key Functions

- `generate_subcontractor_code()`: Creates unique codes (SUB-001, SUB-002)
- `accept_subcontractor_invitation()`: Handles invitation acceptance
- `is_subcontractor()`: Checks if LSP is subcontractor of another
- `is_user_subcontractor()`: Checks user's subcontractor status

## UI Implementation Plan

### 1. Navigation Updates

Add to LSP account navigation:
```typescript
{
  label: 'Subcontractors',
  path: '/home/[account]/subcontractors',
  Icon: Users,
  roles: ['owner', 'admin'],
  accountTypes: ['lsp']
}
```

### 2. Subcontractors Management Page

Similar to vendors page:
- List of active subcontractors
- Pending invitations
- Performance metrics
- Invite new subcontractor button

### 3. Invitation Dialog

Fields:
- Subcontractor email (required)
- Company name (required)
- Invitation message (optional)
- Initial markup percentage

### 4. Subcontractor Dashboard

When accessing as subcontractor:
- Limited navigation (Dashboard, Rate Cards)
- Upload rate cards to own LSP account
- View relationship details and markup
- No access to primary LSP's customers

## Rate Card Aggregation

### Concept

When primary LSP has subcontractors:
1. Subcontractor uploads base rate cards
2. Primary LSP sets markup (e.g., 15%)
3. System creates aggregated rate cards
4. Customers see only aggregated rates

### Implementation Strategy

1. **Virtual Rate Cards**: Don't duplicate data, calculate on-demand
2. **Caching**: Cache aggregated rates for performance
3. **Updates**: Refresh when base rates or markup changes
4. **Visibility**: Hide subcontractor identity from end customers

## Security Considerations

1. **Data Isolation**: Subcontractors can't see primary LSP's customers
2. **Rate Protection**: Base rates hidden from customers
3. **Audit Trail**: All markup changes logged
4. **Access Control**: Limited features for subcontractor role

## Testing Checklist

- [ ] Create LSP account A (primary)
- [ ] Create LSP account B (subcontractor)
- [ ] A invites B as subcontractor
- [ ] B accepts invitation
- [ ] B uploads rate cards
- [ ] A sets 15% markup
- [ ] Customer sees aggregated rates
- [ ] Invoice flows correctly through chain

## Future Enhancements

1. **Multi-tier Support**: LSP → LSP → LSP chains
2. **Dynamic Markup**: Different markup per lane/service
3. **Performance Tracking**: SLA monitoring between LSPs
4. **Automated Reconciliation**: Invoice matching across tiers
5. **Subcontractor Portal**: Dedicated UI for subcontractors

## Related Documentation

- `/docs/VENDOR_ONBOARDING_SYSTEM_ANALYSIS.md` - Vendor pattern reference
- `/docs/LSP_CUSTOMER_RELATIONSHIPS_IMPLEMENTATION.md` - Customer pattern
- `/docs/CURRENT_WORK_CONTEXT.md` - Overall implementation status