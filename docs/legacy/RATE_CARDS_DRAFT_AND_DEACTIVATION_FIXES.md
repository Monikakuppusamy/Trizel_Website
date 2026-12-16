# Rate Cards Draft and Deactivation Fixes

## Overview
This document summarizes the fixes implemented to:
1. Hide draft rate cards from shippers (only show to vendors/LSPs who created them)
2. Enable deactivation/archiving of approved rate cards
3. Fix rate card stats to reflect correct counts

## Changes Made

### 1. Hide Draft Rate Cards from Shippers

**Problem**: Shippers were seeing draft rate cards that vendors/LSPs hadn't submitted yet.

**Solution**: Added filter to exclude draft status for shipper accounts in:
- Rate card list query (`getRateCardsWithVendorInfo`)
- Rate card stats query (`getRateCardStats`)

**Files Modified**:
- `/apps/web/app/home/[account]/rate-cards/_lib/server/rate-card-vendor-actions.ts`
  ```typescript
  // For shipper accounts, exclude draft status
  query = query
    .eq('account_id', accountId)
    .neq('approval_status', 'draft');
  ```

- `/apps/web/app/home/[account]/rate-cards/_lib/server/rate-card-actions.ts`
  ```typescript
  if (account?.account_type === 'shipper') {
    // Exclude draft cards for shippers
    query = query
      .eq('account_id', accountId)
      .neq('approval_status', 'draft');
  }
  ```

### 2. Enable Rate Card Deactivation

**Problem**: No way to deactivate/archive approved rate cards.

**Solution**: Fixed the archive button to show for approved rate cards (was incorrectly checking for 'archived' status).

**Files Modified**:
- `/apps/web/app/home/[account]/rate-cards/[id]/page.tsx`
  ```typescript
  // Changed from approval_status === 'archived' to:
  {canEdit && ((rate_card as any).approval_status === 'approved' && (
    <ArchiveRateCardDialog
      rateCardId={rate_card.id}
      rateCardName={(rate_card as any).rate_card_name || rate_card.rate_card_id}
      isActive={(rate_card as any).is_active !== false}
      versionNumber={(rate_card as any).version_number}
      hasNewerVersion={(rate_card as any).version_number > 1}
    />
  ))}
  ```

**Archive Functionality**:
- Uses existing `ArchiveRateCardDialog` component
- Toggles `is_active` field on rate card
- Adds optional notes as internal comment
- Shows "Archive" button for active cards, "Reactivate" for inactive

### 3. Fixed Rate Card Stats

**Problem**: Stats were showing incorrect counts:
- Active was counting all non-draft, non-inactive cards
- Pending wasn't including 'pending_approval' status
- Rejected cards weren't being counted

**Solution**: Updated stats logic to properly categorize:
- **Active**: Only approved cards that are currently effective and not deactivated
- **Pending**: Draft, pending_approval, submitted, under_review, or future-dated approved cards
- **Inactive**: Rejected, expired, or manually deactivated cards

**Files Modified**:
- `/apps/web/app/home/[account]/rate-cards/_lib/server/rate-card-actions.ts` (getRateCardStats function)
- `/apps/web/app/home/[account]/rate-cards/_components/rate-card-stats-cards.tsx` (updated labels)

## User Experience Improvements

### For Vendors/LSPs:
- Can work on draft rate cards without shippers seeing them
- Can archive/deactivate approved rate cards when needed
- Stats show all their rate cards including drafts

### For Shippers:
- Only see rate cards that have been submitted for review or approved
- Don't see vendor's work-in-progress (draft) rate cards
- Stats only count visible rate cards (excluding drafts)

## Testing Checklist

1. **Draft Visibility**:
   - [ ] Vendors can see their own draft rate cards
   - [ ] Shippers cannot see draft rate cards
   - [ ] Draft cards don't appear in shipper's stats

2. **Archive/Deactivate**:
   - [ ] Archive button appears for approved rate cards
   - [ ] Vendors/LSPs can archive their approved rate cards
   - [ ] Archived cards show as inactive
   - [ ] Can reactivate archived cards

3. **Stats Accuracy**:
   - [ ] Total count is correct (excluding drafts for shippers)
   - [ ] Active shows only approved & currently effective cards
   - [ ] Pending includes all review states and future cards
   - [ ] Inactive shows rejected, expired, and deactivated cards

## Database Impact

No schema changes required. Uses existing fields:
- `approval_status`: To filter out drafts
- `is_active`: To mark cards as archived/deactivated
- `effective_from/effective_to`: To determine if card is current