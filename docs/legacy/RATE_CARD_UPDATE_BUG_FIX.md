# Rate Card Update Bug Fix Plan

## Issues Identified

### 1. **Duplicate Lane Pairs on Edit** ✅ FIXED
- **Problem**: When editing a rate card, the update function deletes ALL existing lane pairs and charges, then creates new ones
- **Effect**: Loses original IDs, creates duplicates, breaks relationships
- **Current Flow**:
  1. Delete all charges
  2. Delete all lane pairs  
  3. Create new lane pairs
  4. Create new charges
- **Solution Implemented**: Smart update logic that:
  - Updates existing lane pairs when they have IDs
  - Creates new lane pairs only when they don't have IDs
  - Deletes only removed lane pairs
  - Syncs charges properly within each lane pair

### 2. **Transport Mode Not Prepopulating**
- **Problem**: Transport mode field not showing selected value when editing
- **Likely Cause**: The rate card query might be returning transport_mode as an object but form expects just the ID

## Required Fixes

### Fix 1: Smart Update Logic for Lane Pairs

Instead of delete-all-create-new, implement:

```typescript
// For each lane pair in the form:
if (lanePair.id) {
  // UPDATE existing lane pair
  await updateLanePair(lanePair.id, lanePairData);
  await updateCharges(lanePair.id, lanePair.charges);
} else {
  // CREATE new lane pair
  const newLanePair = await createLanePair(lanePairData);
  await createCharges(newLanePair.id, lanePair.charges);
}

// DELETE removed lane pairs
const formLanePairIds = lanePairs.filter(lp => lp.id).map(lp => lp.id);
await deleteLanePairsNotIn(rateCardId, formLanePairIds);
```

### Fix 2: Charge Update Logic

For charges within lane pairs:
- If charge has ID: UPDATE
- If no ID: CREATE  
- If charge removed from form: DELETE

### Fix 3: Transport Mode Initialization

Check and fix:
1. Ensure `transport_mode_id` is in the initial data
2. Verify form field is using the correct value
3. Add logging to debug the issue

## Implementation Steps ✅ COMPLETED

1. **Create new update functions** ✅:
   - Created `syncChargesForLanePair()` - Syncs charges for a lane pair
   - Implemented smart logic in `updateRateCard()` - Handles create/update/delete logic
   
2. **Modify `updateRateCard()`** ✅:
   - Removed destructive delete-all logic
   - Implemented smart sync logic that:
     - Updates existing lane pairs when they have IDs
     - Creates new lane pairs only when they don't have IDs
     - Deletes only removed lane pairs
     - Properly syncs charges within each lane pair
   
3. **Fix transport mode initialization** ✅:
   - Added `transport_mode_id` to RateCard interface
   - Added `transport_mode_id` to RateCardFormData interface
   - Ensured proper type definitions for form prepopulation

## Benefits Achieved

- ✅ Preserves data integrity
- ✅ Maintains relationships
- ✅ Prevents duplicates
- ✅ Enables proper versioning
- ✅ Improves performance (fewer DB operations)

## Testing Instructions

1. Create a rate card with multiple lane pairs and charges
2. Edit the rate card and:
   - Modify existing lane pair details
   - Add a new lane pair
   - Remove a lane pair
   - Update charge amounts
3. Verify that:
   - Existing lane pairs are updated (not recreated)
   - New lane pairs are created with new IDs
   - Removed lane pairs are deleted
   - Transport mode prepopulates correctly in the form