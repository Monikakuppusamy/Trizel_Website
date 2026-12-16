# Cancel Approval Request Feature

## Overview
You can now cancel pending approval requests directly from the invoice detail page.

## How It Works

### Visual Indicator
- Each pending approval request now shows an **X button** on the right side
- The X button appears when you hover over the approval request
- Only pending approvals can be cancelled

### Who Can Cancel
- **The person who created the approval request** can always cancel it
- **Users with invoice management permissions** can cancel any approval request for their team

### What Happens When Cancelled
1. The approval status changes from "pending" to "cancelled"
2. External approvers' magic links become invalid
3. Team members' notifications are marked as resolved
4. An audit trail entry is created showing who cancelled the approval

### UI Changes
- Cancelled approvals appear in gray with a "cancelled" badge
- They move to the "Completed" section of the approval list
- The cancellation is permanent and cannot be undone

## Usage

1. **Navigate to the invoice detail page**
2. **Look for the "Approval Requests" section**
3. **Find the pending approval you want to cancel**
4. **Click the X button** on the right side of the approval
5. **The approval will be cancelled immediately**

## Security
- Only authorized users can cancel approvals
- All cancellations are logged in the audit trail
- The system validates permissions before allowing cancellation