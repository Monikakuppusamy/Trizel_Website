# Subscription Approval Workflow Documentation

## Overview
This document describes the subscription approval workflow implemented in the Trizel platform. The system replaces direct Stripe checkout with an admin approval process for better control over billing.

## Architecture

### Database Schema

#### subscription_requests
Stores subscription requests from users awaiting admin approval.

```sql
- id: UUID (Primary Key)
- account_id: UUID (Foreign Key to accounts)
- pricing_tier_id: UUID (Foreign Key to pricing_tiers)
- plan_interval: TEXT ('month' | 'year')
- status: TEXT ('pending' | 'approved' | 'rejected' | 'cancelled' | 'activated')
- requested_by: UUID (User who requested)
- requested_at: TIMESTAMPTZ
- reviewed_by: UUID (Admin who reviewed)
- reviewed_at: TIMESTAMPTZ
- review_notes: TEXT
- activated_by: UUID (Admin who activated)
- activated_at: TIMESTAMPTZ
- subscription_id: TEXT (Billing provider subscription ID)
- metadata: JSONB
```

### Workflow States

1. **Pending** - Initial state when user submits subscription request
2. **Approved** - Admin has approved but billing not yet activated
3. **Activated** - Subscription is active with billing provider
4. **Rejected** - Admin rejected the request
5. **Cancelled** - User cancelled their request

## User Flow

### 1. Subscription Request Submission
- User navigates to billing page (`/home/[account]/billing`)
- Selects pricing plan (database-driven based on account type)
- Clicks "Proceed to Payment"
- System creates subscription request with 'pending' status
- User sees "Pending Review" card
- Admin receives notification (future: email)

### 2. Admin Review Process
- Admin navigates to `/admin/subscription-requests`
- Views pending requests with account details
- Can approve or reject with notes
- System updates request status
- User receives in-app notification

### 3. Subscription Activation
- Admin sees approved requests awaiting activation
- Clicks "Activate" to process billing
- System creates:
  - billing_customers record (if needed)
  - subscriptions record
  - subscription_items record
- User receives success notification
- Billing page shows active subscription

## Implementation Details

### Key Files

#### Server Actions
- `/apps/web/app/home/[account]/billing/_lib/server/subscription-request-actions.ts`
  - `createSubscriptionRequest` - Creates new request
  - `getPendingSubscriptionRequests` - Admin fetches pending
  - `getApprovedSubscriptionRequests` - Admin fetches approved
  - `reviewSubscriptionRequest` - Admin approves/rejects
  - `activateSubscriptionRequest` - Admin activates billing

#### UI Components
- `/apps/web/app/home/[account]/billing/_components/pending-subscription-request.tsx`
- `/apps/web/app/home/[account]/billing/_components/approved-subscription-card.tsx`
- `/apps/web/app/home/[account]/billing/_components/activated-subscription-card.tsx`
- `/apps/web/app/admin/subscription-requests/_components/subscription-requests-list.tsx`

#### Pages
- `/apps/web/app/home/[account]/billing/page.tsx` - User billing page
- `/apps/web/app/admin/subscription-requests/page.tsx` - Admin review page

### Database-Driven Pricing

The system fetches pricing from the `pricing_tiers` table based on account type:
- Shipper accounts see shipper-specific pricing
- LSP accounts see LSP-specific pricing

Helper function: `/apps/web/lib/billing/get-database-billing-config.ts`

## Admin Features

### Account Creation with Pricing
Admins can pre-assign pricing tiers when creating accounts:
1. Navigate to `/admin/accounts/create`
2. Select account type (Shipper/LSP)
3. Pricing tiers load automatically
4. Optional: Select pricing plan
5. System creates auto-approved subscription request

### Manual Billing Management
- Uses 'stripe' as placeholder billing provider
- Subscription IDs generated as `sub_manual_${timestamp}`
- Allows backend team to process payments separately

## Security Considerations

1. **Authorization**
   - Only account members with 'billing.manage' permission can request subscriptions
   - Only super admins can review/approve/activate requests
   - RLS policies protect data access

2. **Validation**
   - Zod schemas validate all inputs
   - Server actions use `enhanceAction` for auth checks
   - Admin operations verify super admin status

## Future Enhancements

1. **Email Notifications** (In Progress)
   - Request submitted confirmation
   - Admin notification of new requests
   - Approval/rejection notifications
   - Activation confirmations

2. **Stripe Integration**
   - Webhook endpoints for real billing
   - Automatic activation on payment
   - Subscription sync with Stripe

3. **User Features**
   - Subscription status page
   - Billing history
   - Plan changes (upgrade/downgrade)
   - Cancellation workflow

## Configuration

### Environment Variables
```bash
# Enable team account billing
NEXT_PUBLIC_ENABLE_TEAM_ACCOUNTS_BILLING=true

# Enable pricing page
NEXT_PUBLIC_ENABLE_PRICING=true
```

### Feature Flags
Located in `/apps/web/config/feature-flags.config.ts`

## Troubleshooting

### Common Issues

1. **"Cannot read properties of null"**
   - Fixed in billing page with proper null checking
   - Use render prop pattern with `If` component

2. **Subscription not activating**
   - Check if 'activated' status is in database constraint
   - Ensure billing_customers record exists
   - Verify subscription_items has required fields

3. **Pricing not showing**
   - Verify pricing_tiers has active records
   - Check account_type matches pricing tier
   - Ensure feature flags are enabled

## Testing

### Manual Test Flow
1. Create account (admin or regular signup)
2. Navigate to billing page
3. Submit subscription request
4. Switch to admin account
5. Review and approve request
6. Activate subscription
7. Verify user sees active subscription

### Database Queries
```sql
-- Check subscription requests
SELECT * FROM subscription_requests WHERE account_id = 'YOUR_ACCOUNT_ID';

-- Check active subscriptions
SELECT * FROM subscriptions WHERE account_id = 'YOUR_ACCOUNT_ID';

-- Reset request for testing
UPDATE subscription_requests 
SET status = 'approved', activated_at = NULL, subscription_id = NULL
WHERE id = 'REQUEST_ID';
```