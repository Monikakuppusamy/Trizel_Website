# Super Admin Billing Management Guide

## How to Access Billing Management

There are **three ways** to access the billing management for an account:

### 1. From the Accounts List Page (`/admin/accounts`)
- Go to Admin → Accounts
- Find the account you want to manage
- Click the three dots menu (⋮) on the right
- Select **"Manage Billing"** or **"View Usage"**

### 2. From the Account Detail Page (`/admin/accounts/[id]`)
- Go to Admin → Accounts
- Click on the account name to view details
- You'll see two buttons:
  - **"Manage Billing"** button with credit card icon
  - **"View Usage"** button with activity icon
- Click "Manage Billing" to assign/change pricing tiers

### 3. Direct URL
- Navigate directly to `/admin/accounts/[account-id]/billing`
- Replace `[account-id]` with the actual account ID

## What You Can Do in Billing Management

### View Current Status
- See the current pricing tier (if any)
- View billing period (monthly/annual)
- Check current billing cycle dates
- See base amount being charged

### Create/Update Billing
- **Select Pricing Tier**: Choose from available tiers for that account type (LSP/Shipper)
- **Choose Billing Period**: Monthly or Annual (annual saves 15%)
- **See Tier Details**: View what's included in each tier
- **Update/Create**: Click the button to save changes

### Important Notes
1. **Personal Accounts**: Billing management is not available for personal accounts
2. **Account Types**: Only team/business accounts (LSP/Shipper) can have billing
3. **Immediate Effect**: Changes take effect immediately
4. **Usage Tracking**: Once billing is set up, usage tracking begins automatically

## Common Scenarios

### New Account Without Billing
1. Navigate to the account's billing page
2. You'll see "No Active Billing Cycle" alert
3. Select a pricing tier
4. Choose billing period
5. Click "Create Billing Cycle"

### Changing Existing Tier
1. Navigate to the account's billing page
2. Current tier is shown at the top
3. Select a new tier from the dropdown
4. Click "Update Billing"

### Viewing Usage
1. Click "View Usage" to see:
   - Current month's usage metrics
   - Progress bars showing usage vs limits
   - Overage warnings if limits exceeded
   - Historical usage data

## Testing
To test the feature:
1. Find an account without billing (like Malvin SCM)
2. Go to its billing page
3. Assign a pricing tier
4. Check the usage page to confirm it's working