# Trizel AI Email Templates - @kit/email-templates

This package contains all email templates for the Trizel AI platform. All templates are built using React Email and support internationalization.

## Available Templates

### 1. Invoice Approval Email
Used when requesting approval for invoices from team members or external approvers.

```typescript
import { renderInvoiceApprovalEmail } from '@kit/email-templates';
import { getMailer } from '@kit/mailers';

const { html, subject } = await renderInvoiceApprovalEmail({
  approverEmail: 'approver@example.com',
  approverName: 'John Doe',
  invoiceNumber: 'INV-2024-001',
  invoiceAmount: 15000,
  currency: 'USD',
  approvalType: 'discrepancy_resolution',
  message: 'Please review the freight charges',
  magicLink: 'https://trizel.ai/approve?token=...',
  expiresAt: '2024-01-01T12:00:00Z',
  requesterName: 'Jane Smith',
  requesterEmail: 'jane@company.com',
  accountName: 'Acme Corp',
  productName: 'Trizel AI',
  language: 'en'
});

const mailer = await getMailer();
await mailer.sendEmail({
  to: 'approver@example.com',
  from: 'noreply@trizel.ai',
  subject,
  html
});
```

### 2. Team Welcome Email
Sent to new team members when they join a team account.

```typescript
import { renderTeamWelcomeEmail } from '@kit/email-templates';

const { html, subject } = await renderTeamWelcomeEmail({
  userEmail: 'newmember@example.com',
  userName: 'John Doe',
  teamName: 'Acme Logistics',
  role: 'Validator',
  dashboardLink: 'https://trizel.ai/home/acme-logistics',
  productName: 'Trizel AI',
  language: 'en'
});
```

### 3. Invoice Status Update Email
Notifies relevant stakeholders when an invoice status changes.

```typescript
import { renderInvoiceStatusUpdateEmail } from '@kit/email-templates';

const { html, subject } = await renderInvoiceStatusUpdateEmail({
  recipientEmail: 'stakeholder@example.com',
  recipientName: 'Jane Smith',
  invoiceNumber: 'INV-2024-001',
  invoiceAmount: 15000,
  currency: 'USD',
  previousStatus: 'processing',
  newStatus: 'validated',
  updatedBy: 'John Validator',
  updatedByEmail: 'john@company.com',
  comments: 'All charges verified against rate card',
  invoiceLink: 'https://trizel.ai/invoices/123',
  accountName: 'Acme Corp',
  productName: 'Trizel AI',
  language: 'en'
});
```

### 4. Validation Summary Email
Sends a summary of validation results after invoice validation completes.

```typescript
import { renderValidationSummaryEmail } from '@kit/email-templates';

const { html, subject } = await renderValidationSummaryEmail({
  recipientEmail: 'manager@example.com',
  recipientName: 'Manager Name',
  invoiceNumber: 'INV-2024-001',
  invoiceAmount: 15000,
  vendorName: 'Global Freight Co',
  validationSummary: {
    totalDiscrepancies: 3,
    totalAmountDifference: -500,
    rateDiscrepancies: 2,
    surchargeDiscrepancies: 1,
    taxDiscrepancies: 0,
    currency: 'USD'
  },
  validationStatus: 'discrepancies_found',
  invoiceLink: 'https://trizel.ai/invoices/123',
  accountName: 'Acme Corp',
  productName: 'Trizel AI',
  language: 'en'
});
```

### 5. Other Available Templates
- **Invite Email**: Team invitation emails
- **OTP Email**: One-time password emails for verification
- **Account Delete Email**: Confirmation emails for account deletion
- **Invoice Validation Email**: General invoice validation notifications

## Adding New Templates

1. Create a new template file in `src/emails/[template-name].email.tsx`
2. Add translations in `src/locales/[language]/[template-name]-email.json`
3. Export the template from `src/index.ts`
4. Follow the existing template structure using React Email components

## Styling Guidelines

- Use Tailwind CSS classes for styling
- Keep emails responsive and mobile-friendly
- Use the provided components (EmailWrapper, EmailHeader, etc.) for consistency
- Always include a text version for better deliverability
- Test emails across different email clients

## Trizel Branding

All emails automatically include:
- Trizel AI branding in the footer
- Consistent color scheme (blue primary, amber for warnings, green for success)
- Professional typography and spacing
- Mobile-responsive design

## Environment Variables

Make sure these are set in your environment:
- `NEXT_PUBLIC_PRODUCT_NAME` - Product name (default: "Trizel AI")
- `EMAIL_SENDER` - Sender email address
- `MAILER_PROVIDER` - Email provider (resend, nodemailer, etc.)