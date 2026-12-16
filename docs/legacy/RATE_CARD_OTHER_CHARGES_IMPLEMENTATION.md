# Rate Card "Other" Charges Implementation Guide

## Overview
This document outlines the implementation of "Other" charges (charge code 9999) in the rate card system, including database changes, UI updates, and impact mitigation strategies.

## Problem Statement
- Need to support custom charges not in the standard charge codes list
- Must handle invoice validation for custom charges
- Need to maintain backward compatibility with existing rate cards
- Must properly display and edit both standard and custom charges

## Solution Architecture

### 1. Database Design
```sql
-- rate_card_charges table now includes:
- charge_code_id: UUID (nullable) - Reference to charge_codes table
- charge_name: TEXT (not null) - Actual display name of the charge
- charge_description: TEXT (nullable) - Additional notes/description
```

### 2. Data Flow

#### Creating Charges:
1. **Standard Charges**: 
   - User selects from charge_codes dropdown
   - charge_name is auto-populated from charge_codes.charge_name
   - charge_code_id is set to the selected charge code
   - charge_description can be used for additional notes

2. **"Other" Charges** (code 9999):
   - User selects "Other" from dropdown
   - charge_name field becomes editable for custom name entry
   - charge_code_id is set to the "Other" charge code ID
   - charge_description is auto-synced with charge_name for consistency

#### Displaying/Editing Charges:
1. **Standard Charges**:
   - Display charge_name from rate_card_charges (not charge_codes)
   - Name field is read-only
   - Can change to different charge code

2. **"Other" Charges**:
   - Display charge_name from rate_card_charges
   - Name field is editable
   - Can modify the custom name

### 3. Invoice Validation

The new `match_invoice_charge_to_rate_card` function handles both standard and "Other" charges:

```sql
-- Matches by charge_code_id + UOM for standard charges
-- Matches by charge_name + UOM for "Other" charges
```

### 4. Migration Strategy

1. **Add charge_name column** to rate_card_charges
2. **Populate existing data**:
   - Standard charges: Copy name from charge_codes
   - Null charge_code_id: Use charge_description or "Custom Charge"
3. **Update validation logic** to handle "Other" charges uniqueness
4. **Create helper view** for easy display

### 5. UI Implementation

#### Form Changes:
```typescript
// When "Other" charge is selected:
if (isOtherCharge) {
  // Make charge_name field editable
  // Sync charge_name to charge_description
  updateCharge(index, 'charge_description', value);
}
```

#### Display Logic:
```typescript
// Always show charge_name from database
// For "Other" charges, allow editing
const displayName = charge.charge_name; // Always populated
const isEditable = isOtherCharge(charge.charge_code_id);
```

## Impact Mitigation

### 1. Backward Compatibility
- Existing charges without charge_name will be populated during migration
- Charges with null charge_code_id are treated as custom charges
- No breaking changes to existing API contracts

### 2. Invoice Validation
- Updated to match by charge_name for "Other" charges
- Standard charges continue to match by charge_code_id
- Maintains accuracy in rate validation

### 3. Performance
- Added index on charge_name for faster queries
- View created for optimized display queries
- Validation function optimized for both charge types

## Testing Checklist

1. **Creation Tests**:
   - [ ] Create standard charge with specific UOM
   - [ ] Create "Other" charge with custom name
   - [ ] Create multiple "Other" charges with different names
   - [ ] Verify same charge code + different UOM works

2. **Edit Tests**:
   - [ ] Edit existing standard charge
   - [ ] Edit existing "Other" charge name
   - [ ] Change from standard to "Other" charge
   - [ ] Change from "Other" to standard charge

3. **Validation Tests**:
   - [ ] Duplicate standard charge + UOM rejected
   - [ ] Duplicate "Other" charge name + UOM rejected
   - [ ] Different "Other" charges with same UOM allowed

4. **Invoice Tests**:
   - [ ] Standard charges match correctly
   - [ ] "Other" charges match by name
   - [ ] Mixed standard and "Other" charges validate properly

## Rollback Plan

If issues arise:
1. Keep the charge_name column (harmless)
2. Revert to using charge_description for "Other" charges
3. Update UI to hide charge_name field
4. No data loss as all information is preserved

## Future Enhancements

1. **Charge Templates**: Save frequently used "Other" charges
2. **Charge Categories**: Group "Other" charges by type
3. **Validation Rules**: Custom validation for specific "Other" charges
4. **Reporting**: Analytics on "Other" charge usage