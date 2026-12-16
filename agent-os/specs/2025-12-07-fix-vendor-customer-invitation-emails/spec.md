# Specification: Fix Vendor and Customer Invitation Emails

## Goal

Enable proper email delivery for vendor invitations (from shippers) and customer invitations (from LSPs) by replacing the broken magic link approach with the standard mailer service and adding missing email logic to customer invitations.

## User Stories

- As a shipper, I want my vendor invitations to send proper emails so that vendors receive branded invitation emails with clear onboarding instructions
- As an LSP, I want my customer invitations to send emails so that customers are notified about their platform access and can complete onboarding

## Specific Requirements

**Fix Vendor Invitation Email Sending**
- Replace `adminClient.auth.admin.generateLink({ type: 'magiclink' })` approach in `send-vendor-invitation-email-simple.ts`
- Use `getMailer()` from `@kit/mailers` for email delivery (same pattern as webhook service)
- Use existing `renderVendorInviteEmail()` from `@kit/email-templates` for template rendering
- Construct invitation link using format: `${NEXT_PUBLIC_SITE_URL}/vendor-onboarding?token=${invitation_token}`
- Log errors but do not fail the invitation if email sending fails (graceful degradation)

**Create Customer Invitation Email Template**
- Create new file: `packages/email-templates/src/emails/customer-invite.email.tsx`
- Export async function `renderCustomerInviteEmail(props: CustomerInviteEmailProps)` returning `{ html, subject }`
- Props interface: `lspName`, `customerName`, `customerEmail`, `message?`, `link`, `productName`
- Use email template components: `BodyStyle`, `EmailContent`, `CtaButton`, `EmailFooter`, `EmailHeader`, `EmailHeading`, `EmailWrapper`
- Subject line: `Customer Invitation from ${lspName}`

**Customer Email Template Content**
- Heading: `Join ${lspName} as a Customer`
- Greeting: `Hello ${customerName},`
- Introduction: `${lspName} has invited you to join their customer portal on ${productName}.`
- Benefits list: "Access your shipment tracking", "View and approve invoices", "Manage your logistics partnership with {lspName}"
- Optional message section if `message` prop is provided
- CTA button: "Accept Customer Invitation" linking to `/join?invite_token=...` (uses existing team join flow)
- Expiration notice: "This invitation will expire in 30 days"

**Customer Invitation Flow (Using Existing /join Route)**
- Customer invitations will use the existing MakerKit `/join` flow
- When a customer invitation is created, also create a team invitation in the `invitations` table
- The customer email links to `/join?invite_token=...` which handles account creation/joining
- The `customer_invitations` table tracks customer-specific metadata while `invitations` handles auth

**Add Email Sending to Customer Invitation Action**
- Modify `inviteCustomerAction` in `apps/web/app/home/[account]/customers/_lib/server/customer-actions.ts`
- After successfully inserting into `customer_invitations` table (after line 90):
  1. Create a team invitation in the `invitations` table using the existing RPC `add_invitations_to_account`
  2. Send customer-specific email using `renderCustomerInviteEmail` template
  3. Construct invitation link: `${NEXT_PUBLIC_SITE_URL}/join?invite_token=${team_invitation.invite_token}`
- Get LSP account name from already-fetched `lspAccount.name`
- Wrap email sending in try-catch; log errors but do not fail the invitation creation

**Export Customer Email Template**
- Add export to `packages/email-templates/src/index.ts`: `export * from './emails/customer-invite.email';`

**Environment Variable Validation**
- Validate required environment variables using Zod: `NEXT_PUBLIC_SITE_URL`, `NEXT_PUBLIC_PRODUCT_NAME`, `EMAIL_SENDER`
- Follow the validation pattern from `vendor-invitations-webhook.service.ts`
- Use fallback values where appropriate (e.g., `productName` defaults to 'Trizel')

## Existing Code to Leverage

**Vendor Invite Email Template (`packages/email-templates/src/emails/vendor-invite.email.tsx`)**
- Use as structural template for customer email
- Reuse import pattern for all email components (BodyStyle, EmailContent, CtaButton, etc.)
- Follow same async render pattern returning `{ html, subject }`
- Copy styling classes for consistent look and feel

**Vendor Invitations Webhook Service (`packages/features/team-accounts/src/server/services/webhooks/vendor-invitations-webhook.service.ts`)**
- Copy the mailer usage pattern: `const mailer = await getMailer(); await mailer.sendEmail({...})`
- Reuse environment variable validation with Zod schema
- Follow the logging pattern with structured context object
- Use the `getInvitationLink()` helper pattern for constructing URLs

**Email Template Components (`packages/email-templates/src/components/`)**
- Reuse all existing components: `BodyStyle`, `EmailContent`, `CtaButton`, `EmailFooter`, `EmailHeader`, `EmailHeading`, `EmailWrapper`
- These provide consistent branding and styling across all platform emails

**Customer Actions File (`apps/web/app/home/[account]/customers/_lib/server/customer-actions.ts`)**
- Already has logger setup via `getLogger()`
- Has access to `lspAccount.name` which is needed for email personalization
- Returns `invitation.invitation_token` which is needed for the email link

## Out of Scope

- Changes to the vendor onboarding page (`/vendor-onboarding`)
- Creating a new customer onboarding page (using existing `/join` flow instead)
- Webhook-based email sending (using direct approach instead)
- Changes to `vendor_invitations` or `customer_invitations` database tables
- Changes to team member invitation emails (already working)
- Email template styling changes beyond what's needed for customer content
- Adding new email template components
- Rate limiting or throttling for email sending
- Email delivery tracking or analytics
