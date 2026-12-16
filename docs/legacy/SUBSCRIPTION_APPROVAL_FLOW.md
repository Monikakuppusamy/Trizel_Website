# Subscription Approval Flow Implementation

## Overview
Instead of processing payments through Stripe immediately, subscription requests now go through an admin approval process. This allows the backend team to handle billing manually until the marketplace is ready for automated payments.

## Implementation Details

### 1. Database Schema
Created `subscription_requests` table to store pending subscription requests:
- Links to account, pricing tier, and requesting user
- Tracks status: pending, approved, rejected, cancelled
- Stores metadata like plan interval and pricing details
- Includes review fields for admin notes and timestamps

### 2. User Flow
1. User selects a plan on billing page
2. Clicks "Proceed to Payment"
3. Instead of Stripe checkout, a subscription request is created
4. User sees success message and pending request status
5. Billing page shows pending request alert

### 3. Admin Flow
1. Admin navigates to `/admin/subscription-requests`
2. Sees list of pending requests with account details
3. Can approve or reject with optional notes
4. Status updates are saved to database

### 4. Modified Components
- **TeamAccountCheckoutForm**: Removed Stripe integration, calls `createSubscriptionRequest`
- **Billing Page**: Shows pending request status if one exists
- **Admin Sidebar**: Added "Subscription Requests" menu item

### 5. New Components
- `subscription-request-actions.ts`: Server actions for creating and managing requests
- `pending-subscription-request.tsx`: Alert component for pending requests
- `subscription-requests-list.tsx`: Admin interface for managing requests

## Future Enhancements

### When Stripe Integration is Ready
1. Update `reviewSubscriptionRequest` to create actual Stripe subscription on approval
2. Add webhook handler for Stripe events
3. Update subscription_requests table with stripe_subscription_id

### Notifications (TODO)
1. Email user when request is submitted
2. Email user when request is approved/rejected
3. Dashboard notifications for admins when new requests arrive

## Security
- Only users with `billing.manage` permission can create requests
- Only super admins can approve/reject requests
- RLS policies ensure users can only see their own requests

## Usage

### For Users
1. Navigate to billing page
2. Select desired plan
3. Click proceed - request is submitted
4. Wait for admin approval

### For Admins
1. Go to Admin > Subscription Requests
2. Review pending requests
3. Click Approve/Reject with optional notes
4. System tracks who reviewed and when

## Migration
Run this migration to create the necessary table:
```bash
cd apps/web
pnpm supabase migration up
```

This will create:
- `20250723000005_create_subscription_requests.sql`