# Spec Requirements: Fix Vendor and Customer Invitation Emails

## Initial Description

Vendor invites from shipper accounts and customer invites from LSP accounts are not sending emails, while team invites work fine.

### Root Cause Analysis

**Vendor Invitations:**
The `sendVendorInvitationEmail` function in `apps/web/app/home/[account]/vendors/_lib/server/send-vendor-invitation-email-simple.ts` is using Supabase Auth magic link (`adminClient.auth.admin.generateLink({ type: 'magiclink' })`) instead of sending a proper email through the mailer service. This approach:
1. Uses Supabase Auth's email system, not the custom mailer
2. May be rate-limited or configured differently in production
3. Sends default Supabase "magic link" template instead of custom vendor invitation template

**Customer Invitations:**
The `inviteCustomerAction` in `apps/web/app/home/[account]/customers/_lib/server/customer-actions.ts`:
1. Creates a record in `customer_invitations` table
2. Has NO email sending logic whatsoever
3. There's no webhook handler for `customer_invitations` table
4. Emails only get sent on **resend** via the team `invitations` table

## Requirements Discussion

### First Round Questions

**Q1:** For the vendor invitation fix, should we replace the magic link approach with proper email sending using `getMailer()` and `renderVendorInviteEmail()` (similar to the webhook service pattern), or would you prefer a different approach?
**Answer:** Yes, use `getMailer()` and `renderVendorInviteEmail()` - the proper mailer pattern. Replace the magic link approach.

**Q2:** For the customer invitation email, should we create a new email template similar to `vendor-invite.email.tsx` with customer-specific messaging, or reuse the existing vendor template with different content?
**Answer:** Create a new `renderCustomerInviteEmail` template in `packages/email-templates/src/emails/` (similar to vendor-invite.email.tsx but with customer-specific messaging).

**Q3:** For the vendor email flow, should we keep the direct email sending in the action (simpler) or rely on database webhooks like the existing `vendor-invitations-webhook.service.ts`?
**Answer:** Keep direct email sending in the action (simpler approach). Don't rely on webhooks - send immediately when invitation is created.

**Q4:** For the customer invitation email, should we send the email directly in the `inviteCustomerAction` function when the `customer_invitations` record is created, or set up a webhook handler similar to vendor invitations?
**Answer:** Send email directly when `customer_invitations` record is created, in the `inviteCustomerAction` function (same pattern as vendor).

**Q5:** What should be the customer onboarding path for the email link? Should it follow the vendor pattern (`/vendor-onboarding?token=...`) with a similar `/customer-onboarding?token=...` path?
**Answer:** Use `/customer-onboarding?token=...` for consistency with vendor pattern.

**Q6:** What key benefits should the customer invitation email communicate? For vendors we have "Submit competitive rate cards", "Receive shipment requests and RFQs", etc.
**Answer:** Should communicate "Access your shipment tracking, View and approve invoices, Manage your logistics partnership with [LSP Name]"

**Q7:** If the email sending fails, should we fail the invitation creation or log the error and continue (invitation still created but email needs manual resend)?
**Answer:** Log error but don't fail the invitation creation. The invitation record is still useful even if email fails.

### Existing Code to Reference

**Similar Features Identified:**
- Feature: Vendor Invite Email Template - Path: `packages/email-templates/src/emails/vendor-invite.email.tsx`
- Feature: Vendor Invitations Webhook Service (mailer pattern) - Path: `packages/features/team-accounts/src/server/services/webhooks/vendor-invitations-webhook.service.ts`
- Components to potentially reuse: Email template components from `packages/email-templates/src/components/`
- Backend logic to reference: Mailer service pattern from webhook service

**Current Implementation Files (to be modified):**
- Vendor actions: `apps/web/app/home/[account]/vendors/_lib/server/vendor-actions.ts`
- Broken email function: `apps/web/app/home/[account]/vendors/_lib/server/send-vendor-invitation-email-simple.ts`
- Customer actions: `apps/web/app/home/[account]/customers/_lib/server/customer-actions.ts`

### Follow-up Questions

No follow-up questions needed - all requirements are clear.

## Visual Assets

### Files Provided:
No visual assets provided.

### Visual Insights:
N/A - This is backend email functionality with no UI changes required.

## Requirements Summary

### Functional Requirements

**Vendor Invitation Email Fix:**
- Replace magic link approach in `sendVendorInvitationEmail` with proper mailer pattern
- Use `getMailer()` from `@kit/mailers` for email sending
- Use existing `renderVendorInviteEmail()` from `@kit/email-templates` for template rendering
- Send email directly in the action when invitation is created (not via webhook)
- Link should use `/vendor-onboarding?token=...` path (already implemented)
- Log error but continue if email sending fails

**Customer Invitation Email Implementation:**
- Create new `renderCustomerInviteEmail` template in `packages/email-templates/src/emails/`
- Template should be similar to `vendor-invite.email.tsx` but with customer-specific messaging
- Add email sending logic to `inviteCustomerAction` function
- Use `getMailer()` and the new template for sending
- Link should use `/customer-onboarding?token=...` path
- Log error but continue if email sending fails

**Customer Email Template Content:**
- Greeting: "Hello {customerName}"
- Introduction: "{LSP Name} has invited you to join their customer portal on {productName}"
- Benefits list:
  - Access your shipment tracking
  - View and approve invoices
  - Manage your logistics partnership with {LSP Name}
- Optional personalized message section (if provided)
- CTA button: "Accept Customer Invitation"
- Expiration notice (30 days)
- Fallback URL link

### Reusability Opportunities

- Reuse email template components from `packages/email-templates/src/components/`:
  - `BodyStyle`
  - `EmailContent`
  - `CtaButton`
  - `EmailFooter`
  - `EmailHeader`
  - `EmailHeading`
  - `EmailWrapper`
- Follow the exact mailer pattern from `vendor-invitations-webhook.service.ts`
- Environment variable validation pattern can be reused

### Scope Boundaries

**In Scope:**
- Fix vendor invitation email to use proper mailer service
- Create customer invitation email template
- Add email sending to customer invitation action
- Both should send emails immediately when invitation is created
- Graceful error handling (log and continue)

**Out of Scope:**
- Changes to the vendor onboarding page
- Changes to the customer onboarding page (must already exist for `/customer-onboarding?token=...`)
- Webhook-based email sending (using direct approach instead)
- Changes to invitation database tables
- Changes to resend invitation functionality (should inherit the fix automatically)

### Technical Considerations

**Integration Points:**
- `@kit/mailers` - Email sending service
- `@kit/email-templates` - Email template rendering
- `@kit/shared/logger` - Logging for error handling
- Environment variables: `NEXT_PUBLIC_SITE_URL`, `NEXT_PUBLIC_PRODUCT_NAME`, `EMAIL_SENDER`

**Existing System Constraints:**
- Must use the existing mailer infrastructure (getMailer pattern)
- Must follow existing email template structure using @react-email/components
- Must not break existing invitation creation flows
- Resend actions should continue to work (they call the same email function)

**Technology Requirements:**
- React Email for template rendering
- Zod for environment validation
- Proper TypeScript typing for all interfaces

**Similar Code Patterns to Follow:**
- `packages/features/team-accounts/src/server/services/webhooks/vendor-invitations-webhook.service.ts` for mailer usage pattern
- `packages/email-templates/src/emails/vendor-invite.email.tsx` for template structure
- Environment variable validation with Zod as shown in webhook service

**Files to Create:**
- `packages/email-templates/src/emails/customer-invite.email.tsx` - New customer email template

**Files to Modify:**
- `apps/web/app/home/[account]/vendors/_lib/server/send-vendor-invitation-email-simple.ts` - Replace with proper mailer
- `apps/web/app/home/[account]/customers/_lib/server/customer-actions.ts` - Add email sending
- `packages/email-templates/src/index.ts` - Export new customer template (if not auto-exported)
