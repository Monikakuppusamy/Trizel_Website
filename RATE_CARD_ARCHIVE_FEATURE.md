# Rate Card Archive Feature Implementation

## Overview
Implemented a manual archive/reactivate functionality for rate cards that allows users to control when rate cards become inactive, without automatic deactivation when new versions are approved.

## Key Features

### 1. Archive/Reactivate Functionality
- Added an "Archive" button in the rate card detail page that toggles the `is_active` status
- When a rate card is archived:
  - The `is_active` field is set to `false`
  - It won't appear in active rate card lists
  - New shipments cannot use this rate card
  - Existing shipments continue unaffected
  - An optional archive note can be added as a comment
- Archived rate cards can be reactivated anytime by toggling the status back

### 2. Status Badge Component
- Created `RateCardStatusBadge` component that shows:
  - **Archived**: When `is_active` is false
  - **Active**: When within effective dates and active
  - **Upcoming**: When effective date is in the future
  - **Expired**: When effective date has passed
- The badge considers both the `is_active` flag and date ranges

### 3. Archive Dialog Component
- Created `ArchiveRateCardDialog` component with:
  - Clear explanation of what archiving does
  - Optional notes field for documenting the reason
  - Warning if newer versions exist
  - Confirmation before archiving
  - Different UI for archive vs reactivate actions

### 4. Server Action
- Added `archiveRateCardAction` that:
  - Updates the `is_active` status
  - Optionally adds a comment with the archive notes
  - Revalidates the rate cards pages

### 5. Database Support
- The `is_active` field already exists in the rate_cards table
- Created a migration to add:
  - A view for rate card approvals with status
  - An index on `is_active` for performance
  - A function to check if a rate card can be used for shipments
  - Comments on the `is_active` column

## Usage

### To Archive a Rate Card:
1. Navigate to the rate card detail page
2. Click the "Archive" button
3. Optionally add notes explaining why
4. Confirm the action

### To Reactivate a Rate Card:
1. Navigate to the archived rate card detail page
2. Click the "Reactivate" button
3. Optionally add notes
4. Confirm the action

## Important Notes

1. **No Automatic Archiving**: When a new version is approved, older versions remain active until manually archived
2. **Existing Shipments**: Archiving does not affect shipments already using the rate card
3. **Version Independence**: Each version can be archived/reactivated independently
4. **Approval Status**: Only approved rate cards show the archive option (draft/submitted cards can be edited/deleted instead)

## Files Modified/Created

1. **Components**:
   - `/apps/web/app/home/[account]/rate-cards/_components/archive-rate-card-dialog.tsx` (new)
   - `/apps/web/app/home/[account]/rate-cards/_components/rate-card-status-badge.tsx` (new)
   - `/apps/web/app/home/[account]/rate-cards/_components/rate-card-list-with-vendor-client.tsx` (updated)
   - `/apps/web/app/home/[account]/rate-cards/_components/rate-card-list.tsx` (updated)
   - `/apps/web/app/home/[account]/rate-cards/[id]/page.tsx` (updated)

2. **Server Actions**:
   - `/apps/web/app/home/[account]/rate-cards/_lib/server/rate-card-vendor-actions.ts` (added archiveRateCardAction)

3. **Migrations**:
   - `/apps/web/supabase/migrations/20250711210000_rate_card_archive_status.sql` (new)

## Testing

1. Create and approve a rate card
2. Archive it using the Archive button
3. Verify it shows as "Archived" in lists
4. Reactivate it
5. Verify it shows as "Active" again
6. Create a new version and verify both can be independently archived