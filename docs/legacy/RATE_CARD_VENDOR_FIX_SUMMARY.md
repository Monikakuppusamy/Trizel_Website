# Rate Card Vendor Account Fix Summary

## Date: January 14, 2025

### Critical Issues Fixed

#### 1. Duplicate Lane Pairs on Edit
**Problem**: Editing rate cards was creating duplicate lane pairs instead of updating existing ones.
**Root Cause**: The update logic was using a destructive pattern - deleting all lane pairs and recreating them.
**Solution**: Implemented smart update logic that:
- Updates existing lane pairs (when ID exists)
- Creates new lane pairs (when no ID)
- Deletes only removed lane pairs
- Properly syncs charges for each lane pair

#### 2. Transport Mode Not Saving
**Problem**: Transport mode selection was not being saved to the database (showing null).
**Root Cause**: The `updateRateCard` function was using incorrect account ID filtering for vendor rate cards.
**Solution**: Fixed account ID filtering logic:
```typescript
// For LSP accounts, check vendor_account_id; for others, check account_id
if (account?.account_type === 'lsp') {
  updateQuery = updateQuery.eq('vendor_account_id', accountId);
} else {
  updateQuery = updateQuery.eq('account_id', accountId);
}
```

#### 3. Lane Pairs Not Loading in Edit Form
**Problem**: When editing a rate card with 2 lane pairs, the form showed 0 lane pairs.
**Root Cause**: The `getRateCardById` function was filtering lane pairs by the wrong account ID for vendor rate cards.
**Solution**: Updated to use vendor_account_id for vendor rate cards when querying lane pairs.

### Key Technical Insights

#### Account ID Architecture for Vendor Rate Cards
When an LSP creates a rate card for a vendor:
- `account_id`: The LSP's account ID (owner of the rate card)
- `vendor_account_id`: The vendor's account ID (who submitted it)

This dual-account structure requires careful handling in queries:
1. Rate card queries must check the appropriate field based on account type
2. Lane pair operations must use the correct account ID
3. Charge operations must follow the same pattern

#### Files Modified
1. `/apps/web/app/home/[account]/rate-cards/_lib/server/rate-card-actions.ts`
   - Fixed `updateRateCard` account filtering
   - Fixed `getRateCardById` lane pair filtering
   - Added comprehensive logging
   - Implemented smart update logic

2. `/apps/web/app/home/[account]/rate-cards/_components/delete-rate-card-dialog.tsx`
   - Created new component for deleting draft rate cards

3. `/apps/web/app/home/[account]/rate-cards/_components/rate-card-list-with-selection.tsx`
   - Integrated delete functionality for draft rate cards

### Database Schema Notes
- `transport_mode_id` column exists in rate_cards table (UUID, nullable)
- Created by migration: `20250713120000_rate_card_transport_mode_phase1.sql`
- All rate cards should now properly save transport mode selection

### Testing Checklist
- [x] Create new rate card with transport mode
- [x] Edit existing rate card and verify transport mode saves
- [x] Edit rate card with multiple lane pairs
- [x] Delete draft rate card
- [x] Verify vendor can edit their own rate cards
- [x] Verify LSP can edit vendor-submitted rate cards