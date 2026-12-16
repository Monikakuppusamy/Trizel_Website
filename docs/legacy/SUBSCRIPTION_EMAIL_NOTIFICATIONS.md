# Subscription Email Notifications Documentation

## Overview
This document describes the email notification system for subscription requests in the Trizel platform. Email notifications are sent at each stage of the subscription approval workflow.

## Email Templates Created

### 1. Subscription Request Submitted
**File**: `/packages/email-templates/src/emails/subscription-request-submitted.tsx`
**Triggered**: When a user submits a subscription request
**Recipients**: The user who submitted the request
**Content**:
- Confirmation of request submission
- Request details (plan, price, billing cycle)
- What happens next information

### 2. Admin Notification - New Request
**File**: `/packages/email-templates/src/emails/subscription-request-admin-notification.tsx`
**Triggered**: When a new subscription request is submitted
**Recipients**: Admin emails (configured via `ADMIN_NOTIFICATION_EMAILS` env variable)
**Content**:
- Account information
- Subscription details
- Link to admin dashboard to review

### 3. Subscription Request Approved
**File**: `/packages/email-templates/src/emails/subscription-request-approved.tsx`
**Triggered**: When admin approves a subscription request
**Recipients**: The user who submitted the request
**Content**:
- Approval confirmation
- Plan details
- Admin notes (if any)
- Next steps for activation

### 4. Subscription Activated
**File**: `/packages/email-templates/src/emails/subscription-activated.tsx`
**Triggered**: When admin activates the subscription
**Recipients**: The user/account owner
**Content**:
- Activation confirmation
- Subscription ID
- Next billing date
- Link to manage subscription

### 5. Subscription Request Rejected
**File**: `/packages/email-templates/src/emails/subscription-request-rejected.tsx`
**Triggered**: When admin rejects a subscription request
**Recipients**: The user who submitted the request
**Content**:
- Polite rejection message
- Rejection reason (if provided)
- Next steps and support contact

## Email System Architecture

### Email Template Structure
All email templates follow a consistent pattern:
- React components using `@react-email/components`
- Internationalization support
- Responsive design with Tailwind CSS
- Consistent branding and styling

### Key Components Used
- `EmailWrapper` - Main container
- `EmailHeader` - Logo and branding
- `EmailContent` - Main content area
- `CtaButton` - Call-to-action buttons
- `EmailFooter` - Footer with product name

### Translation Files
Each email has a corresponding translation file:
- `/packages/email-templates/src/locales/en/subscription_request_submitted.json`
- `/packages/email-templates/src/locales/en/subscription_request_admin.json`
- `/packages/email-templates/src/locales/en/subscription_request_approved.json`
- `/packages/email-templates/src/locales/en/subscription_activated.json`
- `/packages/email-templates/src/locales/en/subscription_request_rejected.json`

## Implementation Details

### Email Sending Integration
Emails are sent from the subscription request actions:
- **Create Request**: Sends confirmation to user and notification to admins
- **Review Request**: Sends approval/rejection email to user
- **Activate Subscription**: Sends activation confirmation to user

### Error Handling
- Email failures don't block the main action
- Errors are logged but not thrown
- System continues to work even if email service is down

## Configuration

### Environment Variables
```bash
# Email Configuration
EMAIL_SENDER=noreply@trizel.ai
EMAIL_FROM=Trizel AI <noreply@trizel.ai>

# Admin Notification Recipients (comma-separated)
ADMIN_NOTIFICATION_EMAILS=admin@trizel.ai,billing@trizel.ai

# Support Email for Contact
SUPPORT_EMAIL=support@trizel.ai

# Site URL for Links
NEXT_PUBLIC_SITE_URL=https://app.trizel.ai
```

### Adding New Languages
1. Create translation files in `/packages/email-templates/src/locales/[language]/`
2. Copy English translations and translate
3. Email system will automatically use the user's language preference

## Testing Email Templates

### Local Development
1. Configure email provider in `.env` (Resend, SendGrid, etc.)
2. Set test email addresses
3. Submit subscription requests to trigger emails

### Preview Templates
You can preview email templates using React Email's preview server:
```bash
cd packages/email-templates
pnpm email:dev
```

## Best Practices

### Content Guidelines
1. **Clear Subject Lines**: Indicate action required or status update
2. **Personalization**: Use recipient name when available
3. **Action-Oriented**: Include clear CTAs for next steps
4. **Mobile-Friendly**: Test on mobile devices
5. **Accessibility**: Use semantic HTML and alt text

### Design Consistency
- Use brand colors and logo
- Maintain consistent spacing
- Keep email width at 600px max
- Use system fonts for better compatibility

## Troubleshooting

### Emails Not Sending
1. Check email provider configuration
2. Verify environment variables are set
3. Check logs for email errors
4. Ensure email addresses are valid

### Incorrect Content
1. Check translation files for typos
2. Verify data is passed correctly
3. Test with different account types
4. Check for null/undefined values

## Future Enhancements

1. **Email Preferences**
   - Allow users to opt-out of certain notifications
   - Digest emails for admins

2. **Rich Content**
   - Add invoice previews
   - Include usage statistics
   - Show feature comparisons

3. **Tracking**
   - Email open rates
   - Click tracking for CTAs
   - Delivery status monitoring

4. **Templates**
   - Subscription renewal reminders
   - Payment failure notifications
   - Usage limit alerts