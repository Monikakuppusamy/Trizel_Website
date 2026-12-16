# Subscription Restrictions Implementation

## Overview

This document outlines the implementation of subscription restrictions for LSP accounts with "Pending Activation" status. When an LSP account has a pending subscription that needs activation (payment), they should not be able to access certain features until the subscription is activated.

## Business Requirements

- LSP accounts with subscription status "Pending Activation" should have restricted access to features
- Restricted features include:
  - Rate card creation and management
  - Customer management
  - Team member management
  - Rate card uploads
- Vendors and customers accessing an LSP account should not be affected by these restrictions
- A clear UI banner should inform users about the restriction and guide them to complete payment

## Implementation Details

### 1. Database Functions

Created two database functions in migration `20250731073551_add_subscription_restriction_functions.sql`:

```sql
-- Function to check if an account has access to features based on subscription status
CREATE OR REPLACE FUNCTION public.check_subscription_access(target_account_id uuid)
RETURNS TABLE (
  has_access boolean,
  subscription_status text,
  message text
)

-- Function to check if a feature should be restricted
CREATE OR REPLACE FUNCTION public.is_feature_restricted(
  target_account_id uuid,
  feature_name text DEFAULT NULL
)
RETURNS boolean
```

### 2. Server-Side Service

Created `subscription-status.ts` service that:
- Checks both active subscriptions and pending subscription requests
- Returns detailed status information including whether features can be accessed
- Provides helper functions for requiring active subscriptions

```typescript
export interface AccountSubscriptionStatus {
  status: SubscriptionStatus;
  canAccessFeatures: boolean;
  message?: string;
}
```

### 3. UI Component

Created `SubscriptionRequiredBanner` component that displays:
- Different messages based on subscription status (pending activation, pending approval, rejected, etc.)
- Call-to-action buttons to guide users to the billing page
- Can be displayed as a full-page blocker or inline alert

### 4. Integration Points

Added subscription checks to the following pages:

#### Rate Cards Pages
- `/home/[account]/rate-cards/page.tsx` - Main rate cards listing
- `/home/[account]/rate-cards/new/page.tsx` - Create new rate card
- `/home/[account]/rate-cards/upload/page.tsx` - Upload rate cards

#### Customer Management
- `/home/[account]/customers/_components/customers-list-view.tsx` - Customer listing

#### Team Management
- `/home/[account]/members/page.tsx` - Team members management

### 5. Implementation Pattern

Each protected page follows this pattern:

```typescript
// Check subscription status for LSP accounts
const accountType = account.account_type as 'lsp' | 'shipper';

if (accountType === 'lsp') {
  const authUser = await requireUserInServerComponent();
  const [isVendor, isCustomer, subscriptionStatus] = await Promise.all([
    checkIsVendor(authUser.id, account.id),
    checkIsCustomer(authUser.id, account.id),
    getAccountSubscriptionStatus(account.id)
  ]);
  
  // Restrict access if subscription is not active and user is not vendor/customer
  if (!subscriptionStatus.canAccessFeatures && !isCustomer && !isVendor) {
    return (
      <SubscriptionRequiredBanner
        status={subscriptionStatus.status}
        message={subscriptionStatus.message || ''}
        accountSlug={account.slug}
        isFullPage={true}
      />
    );
  }
}
```

## Subscription Status Types

- `active` - Subscription is active and paid
- `trialing` - Subscription is in trial period
- `pending_activation` - Subscription approved but awaiting payment
- `pending_approval` - Subscription request awaiting admin approval
- `rejected` - Subscription request was rejected
- `cancelled` - Subscription was cancelled
- `none` - No subscription exists

## Testing

To test the implementation:

1. Create an LSP account
2. Submit a subscription request
3. Have admin approve the request (status becomes "approved" with null activated_at)
4. Try accessing rate cards, customers, or members pages
5. Verify the subscription banner appears with appropriate message
6. Complete payment to activate subscription
7. Verify access is restored

## Future Enhancements

1. Add subscription checks to API endpoints for server-side validation
2. Implement grace period for expired subscriptions
3. Add more granular feature-level restrictions
4. Create admin override capabilities for special cases