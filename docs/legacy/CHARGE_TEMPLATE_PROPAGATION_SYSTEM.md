# Charge Template Propagation System

## Overview
This document describes the charge template system that allows LSPs to create reusable charge templates and automatically propagate updates to all linked rate cards.

## Key Features

### 1. Charge Template Creation
- LSPs can create charge templates with predefined values
- Templates include: name, charge code, amount, currency, description
- Templates can be linked to charges in rate cards

### 2. Template Linking
When rate cards are assigned to customers:
- `charge_template_id` is preserved from the parent rate card
- `is_template_linked` flag is set to maintain the connection
- This allows automatic updates when templates change

### 3. Automatic Update Propagation

#### For Draft Rate Cards
When a charge template is updated:
1. The `update_linked_charges_on_template_change` trigger fires
2. All linked charges in **draft** rate cards are automatically updated
3. Updates include: amount, currency, charge code changes
4. Only affects charges where `is_template_linked = true`

#### For Approved Rate Cards (Current Behavior)
- The existing `check_rate_card_charges_changed` trigger resets the rate card to draft
- This happens when any charge is modified
- **Note**: This may not be ideal for template updates affecting multiple rate cards

## Technical Implementation

### Database Schema
```sql
-- charge_templates table
- id: UUID
- template_code: TEXT
- name: TEXT
- charge_code: TEXT
- amount: NUMERIC
- currency: TEXT
- is_active: BOOLEAN

-- rate_card_charges table additions
- charge_template_id: UUID (references charge_templates)
- is_template_linked: BOOLEAN
```

### Triggers

#### 1. `update_linked_charges_trigger`
- Fires AFTER UPDATE on charge_templates
- Updates all linked charges in draft rate cards
- Preserves exchange rates and other charge-specific data

#### 2. `check_rate_card_charges_changed_trigger`
- Fires AFTER UPDATE on rate_card_charges
- Resets approved rate cards to draft when charges change
- **Limitation**: Doesn't create new versions

### Code Changes (August 3, 2025)

Fixed in `assignRateCardsToCustomersAction`:
```typescript
// Explicitly preserve template linking
charge_template_id: charge.charge_template_id || null,
is_template_linked: charge.is_template_linked || false,
```

## Usage Flow

### 1. Create Template
1. LSP creates a charge template (e.g., "Ocean Freight Handling" - $300)
2. Template gets unique ID and code

### 2. Use in Rate Card
1. LSP creates rate card and adds charges
2. Links charge to template
3. Sets `is_template_linked = true`

### 3. Assign to Customers
1. LSP assigns rate card to multiple customers
2. System creates copies preserving template links
3. Each customer gets their own rate card instance

### 4. Update Template
1. LSP updates template (e.g., $300 → $350)
2. All draft rate cards automatically update
3. Approved rate cards get new versions created automatically
4. Original approved versions remain intact
5. New versions start as draft for re-approval

## Current Limitations & Future Enhancements

### ✅ Implemented Enhancements (August 3, 2025)

#### 1. Rate Card Versioning
When a template updates affecting approved rate cards:
- ✅ Automatically creates new version instead of resetting to draft
- ✅ Maintains complete approval history
- ✅ Preserves the original approved version
- ✅ New version starts as draft for re-approval

#### 2. Batch Processing
- ✅ Batch processing for multiple rate cards affected by same template
- ✅ Tracking of success/skip/fail status for each card
- ✅ Skip rate cards with local modifications
- ✅ Comprehensive logging and history

#### 3. Local Modifications Tracking
- ✅ `has_local_modifications` flag on rate cards
- ✅ Automatically set when charges are unlinked from templates
- ✅ Protected from automatic template updates
- ✅ View to identify modified rate cards

### Remaining Enhancements to Implement

#### 1. Bulk Approval Workflow
- Generate approval requests for all new versions
- Track approval status per customer
- Send batch notifications to approvers

#### 2. Template Update Preview
- Show list of affected rate cards before update
- Display current vs. new values
- Allow selective updates

#### 3. Approval Rules Configuration
- Auto-approve minor changes (< X% change)
- Require approval for major changes
- Different rules for different customer types

## Testing the System

### Manual Test Steps
1. Create a charge template
2. Create a rate card using the template
3. Assign rate card to customer
4. Verify template link is preserved
5. Update template amount
6. Verify draft rate cards update automatically
7. Verify approved rate cards behavior

### SQL Verification Queries
```sql
-- Check template links
SELECT 
  rc.rate_card_id,
  rc.approval_status,
  c.charge_amount,
  c.charge_template_id,
  c.is_template_linked,
  ct.amount as template_amount
FROM rate_card_charges c
JOIN charge_templates ct ON ct.id = c.charge_template_id
JOIN rate_card_lane_pairs lp ON lp.id = c.lane_pair_id
JOIN rate_cards rc ON rc.id = lp.rate_card_id
WHERE c.is_template_linked = true;

-- Check rate cards with local modifications
SELECT * FROM rate_cards_with_local_modifications;

-- View template update history
SELECT * FROM template_update_history ORDER BY created_at DESC;

-- Check batch processing results
SELECT 
  tub.*,
  tuac.rate_card_id,
  tuac.status,
  tuac.skip_reason
FROM template_update_batches tub
JOIN template_update_affected_cards tuac ON tuac.batch_id = tub.id
WHERE tub.template_id = '[your_template_id]';
```

## New Versioning System Architecture (August 3, 2025)

### Key Components

1. **Batch Processing Tables**
   - `template_update_batches`: Tracks template update operations
   - `template_update_affected_cards`: Records affected rate cards per batch

2. **Local Modifications Tracking**
   - `has_local_modifications` column on rate_cards
   - Automatically set when charges are unlinked from templates
   - Protects rate cards from automatic updates

3. **Versioning Functions**
   - `create_rate_card_version_from_template_update()`: Creates new versions
   - `process_template_update_batch()`: Handles batch processing
   - `mark_rate_card_modified()`: Tracks local modifications

4. **Enhanced Trigger**
   - `update_linked_charges_trigger`: Now creates versions for approved cards
   - Updates draft cards immediately
   - Creates batch for approved cards requiring versioning

### Process Flow

1. **Template Update Initiated**
   ```
   Template Update → Trigger Fires → Check Affected Rate Cards
   ```

2. **Draft Rate Cards**
   ```
   Direct Update → Charges Updated → No Version Created
   ```

3. **Approved Rate Cards**
   ```
   Create Batch → Check Local Mods → Create Version → Copy Data → Update Links
   ```

4. **Skip Conditions**
   - Rate card has `has_local_modifications = true`
   - Rate card is not the latest version
   - Charge is not template-linked

## Related Documentation
- [Rate Card Template System Guide](./RATE_CARD_TEMPLATE_SYSTEM_GUIDE.md)
- [LSP Rate Card Multi-Customer Design](./LSP_RATE_CARD_MULTI_CUSTOMER_DESIGN.md)
- [Rate Card Other Charges Implementation](./RATE_CARD_OTHER_CHARGES_IMPLEMENTATION.md)