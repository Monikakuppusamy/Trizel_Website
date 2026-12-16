# Task Breakdown: Fix Vendor and Customer Invitation Emails

## Overview
Total Tasks: 5 Task Groups with 17 Sub-tasks

## Summary
This implementation fixes broken vendor invitation emails (from shippers) and adds missing email sending logic to customer invitations (from LSPs). The current vendor invitation uses a broken magic link approach that needs to be replaced with the standard mailer service. Customer invitations currently create database records but do not send any emails.

## Task List

### Email Templates Layer

#### Task Group 1: Create Customer Invitation Email Template
**Dependencies:** None

- [x] 1.0 Complete customer email template
  - [x] 1.1 Create customer invitation email template file
    - Create file: `packages/email-templates/src/emails/customer-invite.email.tsx`
    - Follow the structure of `vendor-invite.email.tsx`
    - Define `CustomerInviteEmailProps` interface with: `lspName`, `customerName`, `customerEmail`, `message?`, `link`, `productName`
    - Export async function `renderCustomerInviteEmail(props: CustomerInviteEmailProps)` returning `{ html, subject }`
  - [x] 1.2 Implement email template content
    - Subject: `Customer Invitation from ${lspName}`
    - Preview text: `${lspName} invites you to become their customer on ${productName}`
    - Heading: `Join ${lspName} as a Customer`
    - Greeting: `Hello ${customerName},`
    - Introduction: `${lspName} has invited you to join their customer portal on ${productName}.`
    - Benefits list using Section component:
      - "Access your shipment tracking"
      - "View and approve invoices"
      - "Manage your logistics partnership with {lspName}"
    - Optional message section if `message` prop is provided (use same pattern as vendor email)
    - CTA button: "Accept Customer Invitation" linking to the `link` prop
    - Expiration notice: "This invitation will expire in 30 days"
    - Footer link for manual URL copying
  - [x] 1.3 Use existing email template components
    - Import from `../components/`: `BodyStyle`, `EmailContent`, `CtaButton`, `EmailFooter`, `EmailHeader`, `EmailHeading`, `EmailWrapper`
    - Import from `@react-email/components`: `Body`, `Head`, `Hr`, `Html`, `Link`, `Preview`, `Section`, `Tailwind`, `Text`, `render`
    - Apply same styling classes as `vendor-invite.email.tsx` for consistency

**Acceptance Criteria:**
- `customer-invite.email.tsx` file exists at the specified path
- `renderCustomerInviteEmail` function is exported and returns `{ html, subject }`
- Email content matches specification (heading, greeting, benefits, CTA, expiration notice)
- Styling is consistent with vendor invitation email
- Optional message section renders correctly when provided

---

#### Task Group 2: Export Customer Email Template
**Dependencies:** Task Group 1

- [x] 2.0 Complete export configuration
  - [x] 2.1 Update email-templates package exports
    - Modify file: `packages/email-templates/src/index.ts`
    - Add export statement: `export * from './emails/customer-invite.email';`
    - Verify export is accessible via `@kit/email-templates`

**Acceptance Criteria:**
- Export statement added to `packages/email-templates/src/index.ts`
- `renderCustomerInviteEmail` can be imported from `@kit/email-templates`
- TypeScript compilation passes without errors

---

### Backend Email Sending Layer

#### Task Group 3: Fix Vendor Invitation Email Function
**Dependencies:** None (can run in parallel with Task Groups 1-2)

- [x] 3.0 Complete vendor email sending fix
  - [x] 3.1 Add environment variable validation
    - Modify file: `apps/web/app/home/[account]/vendors/_lib/server/send-vendor-invitation-email-simple.ts`
    - Add Zod schema for environment validation following pattern from `vendor-invitations-webhook.service.ts`
    - Validate: `NEXT_PUBLIC_SITE_URL`, `NEXT_PUBLIC_PRODUCT_NAME` (default: 'Trizel'), `EMAIL_SENDER`
    - Define `invitePath` constant as `/vendor-onboarding`
  - [x] 3.2 Replace magic link approach with mailer service
    - Remove `getSupabaseServerAdminClient` import (no longer needed)
    - Add imports: `getMailer` from `@kit/mailers`, `renderVendorInviteEmail` from `@kit/email-templates`, `getLogger` from `@kit/shared/logger`
    - Remove magic link generation code (`adminClient.auth.admin.generateLink`)
    - Implement mailer pattern from webhook service:
      ```typescript
      const mailer = await getMailer();
      const { html, subject } = await renderVendorInviteEmail({...});
      await mailer.sendEmail({ from, to, subject, html });
      ```
  - [x] 3.3 Construct proper invitation link
    - Use helper function pattern: `getInvitationLink(token: string)`
    - Build URL: `${NEXT_PUBLIC_SITE_URL}/vendor-onboarding?token=${token}`
    - Use `URLSearchParams` and `URL` constructors as in webhook service
  - [x] 3.4 Implement structured logging
    - Add logger context object with: `name`, `invitationId`, `vendorEmail`, `shipperName`
    - Log info on email send attempt
    - Log success on successful send
    - Log warning on failure (but do not throw - graceful degradation)
  - [x] 3.5 Handle errors gracefully
    - Wrap email sending in try-catch
    - On error: log the error but return success (email failure should not fail invitation)
    - Always return `{ success: true, invitationUrl }` to maintain invitation functionality

**Acceptance Criteria:**
- Magic link approach is completely removed
- Environment variables are validated using Zod
- Email is sent using `getMailer()` and `renderVendorInviteEmail()`
- Invitation link uses format: `${NEXT_PUBLIC_SITE_URL}/vendor-onboarding?token=${token}`
- Errors are logged but do not cause invitation creation to fail
- Structured logging follows existing patterns

---

#### Task Group 4: Add Email Sending to Customer Invitation Action
**Dependencies:** Task Groups 1, 2

- [x] 4.0 Complete customer email sending integration
  - [x] 4.1 Add imports and environment validation
    - Modify file: `apps/web/app/home/[account]/customers/_lib/server/customer-actions.ts`
    - Add import for `getMailer` from `@kit/mailers`
    - Add import for `renderCustomerInviteEmail` from `@kit/email-templates`
    - Add Zod environment validation for: `NEXT_PUBLIC_SITE_URL`, `NEXT_PUBLIC_PRODUCT_NAME` (default: 'Trizel'), `EMAIL_SENDER`
    - Define `customerInvitePath` constant as `/join` (uses existing team join flow)
  - [x] 4.2 Create helper function for sending customer invitation emails
    - Create function: `sendCustomerInvitationEmail(params: {...})` at the end of the file
    - Parameters: `invitation` (with invite_token, email, name, message), `lspName`, `logger`
    - Construct link: `${NEXT_PUBLIC_SITE_URL}/join?invite_token=${invite_token}` (uses existing /join route)
    - Render email using `renderCustomerInviteEmail()`
    - Send email using `mailer.sendEmail()`
    - Log success/failure with structured context
    - Return `{ success: boolean, error?: string }`
  - [x] 4.3 Integrate email sending in inviteCustomerAction
    - After successful invitation creation (after line 97: `logger.info({ ...ctx, invitationId: invitation.id }, 'Customer invitation created');`)
    - First, create a team invitation in the `invitations` table using `add_invitations_to_account` RPC (similar to resendCustomerInvitationAction)
    - Then send customer-specific email using `sendCustomerInvitationEmail()` with the team invitation token
    - Pass: invitation object with team invite_token, `lspAccount.name`, logger
    - Log any email sending errors but do not modify the return value (graceful degradation)
    - Email failure should not prevent successful invitation response
  - [x] 4.4 Update resendCustomerInvitationAction to use proper customer email template
    - The current implementation already creates team invitations via `add_invitations_to_account`
    - After creating the team invitation, call `sendCustomerInvitationEmail()` instead of relying on team invitation webhook
    - Use `lspAccount.name` already fetched at line 161
    - Handle errors gracefully (log but don't fail)

**Acceptance Criteria:**
- Email is sent after customer invitation record is created in `inviteCustomerAction`
- Email is sent after resend in `resendCustomerInvitationAction`
- Email uses `renderCustomerInviteEmail` template with correct props (customer-specific content)
- Email link uses format: `${NEXT_PUBLIC_SITE_URL}/join?invite_token=${token}` (existing join flow)
- Team invitation is created in `invitations` table for auth flow
- Environment variables are validated using Zod
- Email failures are logged but do not cause invitation actions to fail
- Return values remain unchanged (email is "fire and forget")

---

### Testing Layer

#### Task Group 5: Integration Testing
**Dependencies:** Task Groups 1-4

- [ ] 5.0 Complete testing verification
  - [ ] 5.1 Verify vendor invitation email sending
    - Trigger a vendor invitation from a shipper account
    - Check email inbox (Mailpit for local dev, actual inbox for staging)
    - Verify email contains: shipper name, vendor name, correct invitation link, branded content
    - Verify invitation link format: `${SITE_URL}/vendor-onboarding?token=...`
    - Test error scenario: verify invitation still succeeds if email service is unavailable
  - [ ] 5.2 Verify customer invitation email sending
    - Trigger a customer invitation from an LSP account
    - Check email inbox
    - Verify email contains: LSP name, customer name, correct invitation link, branded content
    - Verify invitation link format: `${SITE_URL}/join?invite_token=...` (uses existing join flow)
    - Verify clicking link leads to the /join page which handles account creation/joining
    - Test error scenario: verify invitation still succeeds if email service is unavailable
  - [ ] 5.3 Verify resend functionality
    - Resend a vendor invitation and verify new email is received
    - Resend a customer invitation and verify new email is received
    - Verify new tokens are generated and old links are invalidated

**Acceptance Criteria:**
- Vendor invitation emails are received with correct content and branding
- Customer invitation emails are received with correct content and branding
- Invitation links use correct format and tokens
- Resend actions trigger new emails
- Invitation creation succeeds even if email sending fails (graceful degradation)
- Console logs show structured logging for email operations

---

## Execution Order

Recommended implementation sequence:

1. **Task Group 1** (Customer Email Template) - No dependencies, creates the new template
2. **Task Group 2** (Export Template) - Depends on Task Group 1, quick configuration change
3. **Task Group 3** (Fix Vendor Email) - No dependencies, can run in parallel with 1-2
4. **Task Group 4** (Customer Email Integration) - Depends on Task Groups 1-2, integrates the template
5. **Task Group 5** (Testing) - Depends on all previous groups, validates the implementation

**Parallel Execution Opportunity:** Task Groups 1-2 and Task Group 3 can be developed in parallel as they have no dependencies on each other.

---

## Files to Create

| File Path | Description |
|-----------|-------------|
| `packages/email-templates/src/emails/customer-invite.email.tsx` | Customer invitation email template |

## Files to Modify

| File Path | Description |
|-----------|-------------|
| `packages/email-templates/src/index.ts` | Add export for customer email template |
| `apps/web/app/home/[account]/vendors/_lib/server/send-vendor-invitation-email-simple.ts` | Replace magic link with mailer service |
| `apps/web/app/home/[account]/customers/_lib/server/customer-actions.ts` | Add email sending to invitation actions |

## Reference Files (Do Not Modify)

| File Path | Purpose |
|-----------|---------|
| `packages/email-templates/src/emails/vendor-invite.email.tsx` | Template structure reference |
| `packages/features/team-accounts/src/server/services/webhooks/vendor-invitations-webhook.service.ts` | Mailer pattern reference |
| `packages/email-templates/src/components/` | Reusable email components |
