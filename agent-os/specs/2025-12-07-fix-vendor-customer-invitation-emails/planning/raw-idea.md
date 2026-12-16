# Raw Idea: Fix Vendor and Customer Invitation Emails

## Problem
Vendor invites from shipper accounts and customer invites from LSP accounts are not sending emails, while team invites work fine.

## Root Cause Analysis

### Vendor Invitations
The `sendVendorInvitationEmail` function in `apps/web/app/home/[account]/vendors/_lib/server/send-vendor-invitation-email-simple.ts` is using Supabase Auth magic link (`adminClient.auth.admin.generateLink({ type: 'magiclink' })`) instead of sending a proper email through the mailer service. This approach:
1. Uses Supabase Auth's email system, not our custom mailer
2. May be rate-limited or configured differently in production
3. Sends default Supabase "magic link" template instead of custom vendor invitation template

### Customer Invitations
The `inviteCustomerAction` in `apps/web/app/home/[account]/customers/_lib/server/customer-actions.ts`:
1. Creates a record in `customer_invitations` table
2. Has NO email sending logic whatsoever
3. There's no webhook handler for `customer_invitations` table
4. Emails only get sent on **resend** via the team `invitations` table

## Solution Required

1. **For vendor invitations**: Replace the magic link approach with proper email sending using `getMailer()` and `renderVendorInviteEmail()` (similar to the webhook service at `packages/features/team-accounts/src/server/services/webhooks/vendor-invitations-webhook.service.ts`)

2. **For customer invitations**: Add email sending logic to `inviteCustomerAction` using the mailer service and a proper customer invitation email template

## Reference Files
- Working webhook service example: `packages/features/team-accounts/src/server/services/webhooks/vendor-invitations-webhook.service.ts`
- Vendor actions (needs fix): `apps/web/app/home/[account]/vendors/_lib/server/vendor-actions.ts`
- Broken email function: `apps/web/app/home/[account]/vendors/_lib/server/send-vendor-invitation-email-simple.ts`
- Customer actions (needs email): `apps/web/app/home/[account]/customers/_lib/server/customer-actions.ts`
- Email templates package: `@kit/email-templates`
- Mailer service: `@kit/mailers`
