# Rate Card Versioning Fixes

## Issues Fixed

### 1. Lane Pair Validity Check Error
**Problem**: When creating a new version of a rate card, the system threw error "Lane valid from date cannot be before rate card effective from date" for lane pairs with dates like 01/01/2025 to 31/12/2025.

**Root Cause**: The database trigger `check_lane_validity_within_rate_card` was enforcing that lane pair dates must be within the rate card's effective dates.

**Fix**: Modified the trigger to only check that lane_valid_from < lane_valid_to, removing the restrictive check against rate card dates.

### 2. Missing Data When Creating Versions
**Problem**: When creating a new version, the following fields were not being copied:
- Container type
- Container size  
- Carrier
- Incoterms
- Demurrage and Detention values
- Service type
- Transport mode
- Notes

**Root Cause**: The `create_rate_card_version` function was missing these fields in its INSERT statements.

**Fix**: Updated the function to copy all missing fields from both rate_cards and rate_card_lane_pairs tables.

### 3. Version History Not Showing
**Problem**: The version history tab was not displaying previous versions.

**Root Cause**: The `rate_card_version_history` view was not created in the database.

**Fix**: Created the view to show version history with proper joins to display all necessary information.

### 4. UI Component Fix
**Problem**: The `LaneValidityFields` component was automatically setting lane validity dates to match rate card dates, causing issues when editing versioned rate cards.

**Fix**: Updated the component to:
- Only set default dates for new lane pairs (not when editing)
- Remove date restrictions that prevented lane dates from being outside rate card dates
- Update form descriptions to reflect that lane dates are now independent

## Migration File

Created migration: `20250716000001_fix_rate_card_versioning_issues.sql`

This migration:
1. Drops and recreates the lane validity trigger with less restrictive validation
2. Updates the version creation function to copy all fields
3. Creates the version history view
4. Adds proper indexes and permissions

## How to Apply

1. **Apply the database migration**:
   ```bash
   pnpm supabase:web:reset
   # or in production:
   # Apply the migration file through Supabase dashboard
   ```

2. **UI Changes**: The `LaneValidityFields` component has been updated in place. No code changes needed in forms.

## Testing

After applying the fixes:

1. **Test Version Creation**:
   - Create a rate card with lane pairs having dates outside the rate card period
   - Verify all fields are copied to the new version
   - Check that D&D values, container info, and other fields are preserved

2. **Test Version History**:
   - Navigate to a versioned rate card
   - Check the version history tab shows all versions
   - Verify version details are displayed correctly

3. **Test Lane Date Independence**:
   - Create/edit rate cards with lane dates before or after rate card dates
   - Verify no validation errors occur
   - Confirm dates are saved correctly

## Benefits

1. **More Flexible Dating**: Lane pairs can now have validity periods that extend beyond the rate card's effective dates, useful for long-term contracts
2. **Complete Version Copying**: All rate card details are preserved when creating new versions
3. **Version Tracking**: Users can now see the complete history of rate card versions
4. **Better UX**: The UI no longer forces lane dates to match rate card dates when editing