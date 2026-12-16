# Dynamic Pricing Limits Implementation

## Overview

This document describes the implementation of a dynamic pricing limits system that allows super admins to add new limit types without code changes.

## What's Been Implemented

### 1. Database Schema

#### New Tables:
- **`pricing_limit_definitions`** - Defines available limit types
  - `limit_key` - Unique identifier (e.g., 'shipments', 'rfqs_sent')
  - `display_name` - UI display name
  - `account_types` - Which account types this applies to (lsp, shipper, both)
  - `sort_order` - Display order in UI
  
- **`pricing_tier_dynamic_limits`** - Stores actual limit values per tier
  - Links to pricing tier and limit definition
  - Stores the numeric limit value

#### Migration:
- Migrates existing hardcoded limits to the new dynamic system
- Updates `metered_pricing_rules` to use consistent resource type names

### 2. API Endpoints

- **`/api/admin/pricing-limits`** - Manage limit definitions
  - GET: List all limit definitions
  - POST: Create new limit definition
  
- **`/api/admin/pricing-limits/[limitId]`**
  - PUT: Update limit definition
  - DELETE: Soft delete (set inactive)
  
- **`/api/admin/pricing-tiers/[tierId]/limits`**
  - GET: Get all limits for a pricing tier
  - PUT: Update limit values for a tier

### 3. Admin UI Components

- **`LimitDefinitionsManager`** - Main component for managing limit types
- **`CreateLimitDefinitionDialog`** - Dialog for creating/editing limit definitions
- **`DynamicLimitsEditor`** - Component for editing limit values in pricing tiers

### 4. Fixed Issues

- Fixed overage rules not displaying (RLS issue - now uses admin client)
- Updated resource types to be consistent (plural forms)
- Added "Limit Definitions" tab to pricing management page

## How to Use

### Adding a New Limit Type

1. Go to `/admin/pricing`
2. Click on "Limit Definitions" tab
3. Click "Add Limit Type"
4. Fill in:
   - **Limit Key**: e.g., `customs_declarations`
   - **Display Name**: e.g., "Customs Declarations"
   - **Unit Name**: e.g., "declarations"
   - **Applies To**: Select LSP, Shipper, or both
   - **Sort Order**: Lower numbers appear first

### Setting Limit Values

1. Go to "Pricing Tiers" tab
2. Edit any pricing tier
3. Go to "Limits & Resources" tab
4. You'll see all applicable limits for that account type
5. Enter values (-1 for unlimited)

### Configuring Overage Pricing

1. Go to "Overage Rules" tab
2. Create rules for your new limit type
3. The resource type should match the limit_key

## Example: Adding "Warehouses" Limit

1. **Create Limit Definition**:
   ```
   Limit Key: warehouses
   Display Name: Active Warehouses
   Unit: warehouses
   Applies To: LSP
   ```

2. **Set Tier Limits**:
   - Starter: 2 warehouses
   - Professional: 5 warehouses
   - Enterprise: Unlimited (-1)

3. **Add Overage Pricing**:
   - Resource Type: warehouses
   - 3-5 warehouses: $500/warehouse
   - 6+ warehouses: $400/warehouse

## Benefits

- **No Code Changes**: Add new limit types through the UI
- **Account Type Specific**: Different limits for LSPs vs Shippers
- **Flexible Pricing**: Each limit can have its own overage structure
- **Backward Compatible**: Existing limits migrated automatically

## Future Enhancements

1. **Icon Selection**: Add icon picker for limit definitions
2. **Limit Categories**: Group related limits together
3. **Conditional Limits**: Show/hide based on other features
4. **Usage Tracking Integration**: Automatically track new limit types
5. **Bulk Import/Export**: CSV upload for limit definitions