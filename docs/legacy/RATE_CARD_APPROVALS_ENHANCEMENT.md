# Rate Card Approvals Enhancement

## Overview
Enhanced the rate card approval system to make pending approvals more accessible for shipper team members who need to approve rate cards.

## Problem
- Team members who dismissed approval notification emails couldn't find pending rate cards
- No central place to view all pending approvals
- Users with approval permissions couldn't override approvals for absent team members

## Solution Implemented

### 1. Enhanced Pending Approvals Function
Updated `getPendingApprovals` in `/apps/web/app/home/[account]/rate-cards/_lib/server/rate-card-vendor-actions.ts`:
- Now accepts `accountId` parameter
- Checks if user has `rate_cards.approve` permission
- Shows all pending approvals for the account if user has permission
- Otherwise shows only approvals assigned to the user

### 2. New Pending Approvals Component
Created `/apps/web/app/home/[account]/rate-cards/_components/pending-approvals-list.tsx`:
- Table view of all pending approvals
- Shows vendor name, validity period, currency, assigned approver
- Quick approve/reject actions with confirmation dialog
- Full review link to see complete rate card details
- Handles both vendor-created and LSP-created rate cards
- Shows override capability message for users with approval permissions

### 3. Updated Rate Cards Page
Modified `/apps/web/app/home/[account]/rate-cards/page.tsx`:
- Added "Pending Approvals" tab for shippers
- Tab shows if user has `rate_cards.approve` permission OR has pending approvals
- Shows count in tab label when there are pending approvals
- Integrated new PendingApprovalsList component

### 4. Fixed Navigation
Updated `/apps/web/config/team-account-navigation-enhanced.config.tsx`:
- Changed shipper "Active Rate Cards" link from `/customer-rates` to `/rate-cards`
- This ensures users can access the rate cards page with pending approvals tab

## Features

### For Users with Pending Approvals
- See rate cards assigned to them for approval
- Quick approve/reject actions without leaving the list
- Full review option to see complete rate card details

### For Users with rate_cards.approve Permission
- See ALL pending approvals for the organization
- Override approvals even if not directly assigned
- Helps handle approvals when assigned approver is unavailable
- Clear indication of override capability

### Approval Actions
- Quick approve with optional comments
- Quick reject with required comments
- Confirmation dialog to prevent accidental actions
- Toast notifications for success/failure
- Page refreshes after successful action

## Permissions
The following roles have `rate_cards.approve` permission by default:
- owner
- shipper_account_manager
- shipper_procurement_manager
- lsp_owner
- lsp_account_manager

## Usage

1. Navigate to "Active Rate Cards" from the sidebar
2. If you have pending approvals or approval permissions, you'll see a "Pending Approvals" tab
3. Click the tab to see all pending approvals
4. Use quick actions or review button to process approvals

## Technical Notes

- Uses RLS to ensure users only see rate cards for their account
- Handles both vendor_relationship and vendor_account (LSP) rate cards
- Real-time permission checking using Supabase RPC function
- Responsive table design with proper loading states
- Error handling with user-friendly messages