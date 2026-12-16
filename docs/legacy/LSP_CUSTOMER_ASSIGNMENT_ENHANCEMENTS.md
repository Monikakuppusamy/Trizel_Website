# LSP Customer Assignment UI Enhancements

## Overview
Enhanced the rate card assignment system to provide better visibility of customer information and enable centralized updates for assigned rate cards.

## Features Implemented

### 1. Customer Information Display
- **Rate Card List**: Shows customer names instead of "Not Assigned" for assigned rate cards
- **Rate Card Edit Page**: Displays customer assignment info with clear badge when editing
- **Rate Card Details**: Updates both the overview card and service information section to show customer details

### 2. Enhanced Rate Card Details View
- **Dynamic Labels**: Changes "Vendor/LSP" to "Customer" when rate card is assigned to a customer
- **Service Information**: Shows customer name and indicates it's "Assigned from LSP rate card"
- **Overview Cards**: Customer name prominently displayed with "Assigned Customer" description

### 3. Centralized Update Functionality
- **New Action**: `applyChangesToAssignedRateCardsAction` enables updating all assigned rate cards from parent
- **Flexible Updates**: Choose to update all changes, lane pairs only, or charges only
- **Batch Processing**: Updates all assigned rate cards in a single operation

### 4. Assignment Dialog Component
- **Apply Changes Dialog**: UI component to trigger centralized updates
- **Progress Tracking**: Shows success/failure count for each assigned rate card
- **Safety Warnings**: Alerts about overwriting existing data

## Code Changes

### 1. Database Query Updates
```typescript
// Added customer join to rate card queries
customer:account_id (
  id,
  name,
  slug
),
```

### 2. UI Component Updates
```typescript
// Dynamic customer display
{rateCard.customer?.name || 
 rateCard.vendor_relationship?.shipper_account?.name || 
 'Not Assigned'}
```

### 3. Edit Form Enhancement
```typescript
// Customer assignment display in edit form
{isEditing && initialData?.customer && (
  <div className="space-y-2">
    <Label>Assigned Customer</Label>
    <div className="flex items-center space-x-2 p-3 border rounded-md bg-muted/50">
      <Badge variant="outline" className="bg-blue-50 text-blue-700">
        Customer
      </Badge>
      <span className="font-medium">{initialData.customer.name}</span>
    </div>
  </div>
)}
```

### 4. Centralized Update Action
```typescript
export const applyChangesToAssignedRateCardsAction = enhanceAction(
  async function (data, user) {
    // Find all assigned rate cards
    // Update lane pairs and charges
    // Sync metadata changes
    // Return detailed results
  }
);
```

## Usage Instructions

### For LSP Users
1. **Viewing Assignments**: Customer names now appear clearly in the rate card list
2. **Editing Assigned Rate Cards**: See which customer the rate card belongs to
3. **Applying Updates**: Use the "Apply to Assigned" button to push changes to all customers

### For Customers
1. **Viewing Rate Cards**: See rate cards assigned from LSPs with clear customer labeling
2. **Understanding Source**: Rate card details show it's "Assigned from LSP rate card"

## Database Schema Dependencies
- `rate_cards.parent_rate_card_id`: Links assigned rate cards to their parent
- `rate_cards.account_id`: Links rate cards to customer accounts
- `rate_cards.vendor_account_id`: Links rate cards to LSP accounts

## Future Enhancements
1. **Approval Workflow**: Require customer approval for centralized updates
2. **Selective Updates**: Allow updating specific lane pairs or charges
3. **Change History**: Track what changes were applied when
4. **Notification System**: Notify customers when rate cards are updated
5. **Conflict Resolution**: Handle cases where customers have modified assigned rate cards

## Testing Scenarios
1. Upload rate card from LSP account
2. Assign to multiple customers
3. Verify customer names appear in list
4. Edit original LSP rate card
5. Apply changes to assigned rate cards
6. Verify all customer rate cards are updated
7. Check edit pages show customer information correctly