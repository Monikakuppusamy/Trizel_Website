# Subscription Approval Notifications

## Overview
When admins approve or reject subscription requests, users now receive in-app notifications through the existing notification system.

## Implementation Details

### 1. Notification Creation
When a subscription request is reviewed:
- **Approved**: Creates an 'info' type notification with success message
- **Rejected**: Creates a 'warning' type notification with rejection reason (if provided)

### 2. Notification Structure
Uses the existing `notifications` table:
```sql
- account_id: The account that receives the notification
- type: 'info' for approved, 'warning' for rejected
- body: Detailed message about the approval/rejection
- link: Links to the billing page
- channel: 'in_app' (can be extended to 'email' later)
```

### 3. User Experience
- Notification appears in the notification bell icon in the header
- Clicking the notification takes user to their billing page
- Users can dismiss notifications once read

### 4. How It Works
1. Admin approves/rejects subscription request
2. System creates notification in database
3. Notification appears immediately in user's notification bell
4. User clicks notification to go to billing page
5. Billing page shows updated status

## Testing the Flow

### As Admin:
1. Go to Admin > Subscription Requests
2. Find a pending request
3. Click Approve or Reject
4. Add optional notes (especially for rejections)
5. Submit

### As User:
1. Look for red badge on notification bell icon
2. Click to see new notification
3. Click notification to go to billing page
4. See approved subscription or rejection message

## Future Enhancements

### Email Notifications
Currently only in-app notifications are sent. To add email:
1. Update notification creation to use `channel: 'email'`
2. Set up email templates
3. Configure email sending service

### Real-time Updates
To enable real-time notifications:
1. Set `NEXT_PUBLIC_REALTIME_NOTIFICATIONS=true` in environment
2. Notifications will appear instantly without page refresh

## Technical Notes
- Uses existing notification system from `@kit/notifications`
- Integrates with existing RLS policies
- Works with feature flags in `feature-flags.config.ts`
- Notifications are automatically enabled by default