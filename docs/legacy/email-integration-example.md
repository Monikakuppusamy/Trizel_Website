# Email Integration Examples for Trizel AI

## Sending Welcome Email When Adding Team Members

Update your team member addition action to send a welcome email:

```typescript
// In your team member addition server action
import { renderTeamWelcomeEmail } from '@kit/email-templates';
import { getMailer } from '@kit/mailers';

export const addTeamMemberAction = enhanceAction(
  async function addTeamMember(data, user) {
    const client = getSupabaseServerClient();
    
    // Add member to the team
    const { data: membership, error } = await client
      .from('accounts_memberships')
      .insert({
        user_id: data.userId,
        account_id: data.accountId,
        account_role: data.role,
      })
      .select()
      .single();

    if (error) throw error;

    // Send welcome email
    try {
      const { html, subject } = await renderTeamWelcomeEmail({
        userEmail: data.userEmail,
        userName: data.userName,
        teamName: data.teamName,
        role: data.role,
        dashboardLink: `${process.env.NEXT_PUBLIC_APP_URL}/home/${data.teamSlug}`,
        productName: process.env.NEXT_PUBLIC_PRODUCT_NAME || 'Trizel AI',
        language: 'en',
      });

      const mailer = await getMailer();
      await mailer.sendEmail({
        to: data.userEmail,
        from: process.env.EMAIL_SENDER || 'noreply@trizel.ai',
        subject,
        html,
      });
    } catch (error) {
      // Log error but don't fail the member addition
      console.error('Failed to send welcome email:', error);
    }

    return { success: true, membership };
  },
  {
    auth: true,
    schema: AddTeamMemberSchema,
  }
);
```

## Sending Status Update Emails

When invoice status changes, notify relevant stakeholders:

```typescript
// In your invoice status update action
import { renderInvoiceStatusUpdateEmail } from '@kit/email-templates';
import { getMailer } from '@kit/mailers';

async function notifyInvoiceStatusChange({
  invoice,
  previousStatus,
  newStatus,
  updatedBy,
  comments,
  accountName,
}) {
  // Get stakeholders to notify
  const stakeholders = await getInvoiceStakeholders(invoice.id);
  
  const mailer = await getMailer();
  
  // Send emails to all stakeholders
  await Promise.all(
    stakeholders.map(async (stakeholder) => {
      try {
        const { html, subject } = await renderInvoiceStatusUpdateEmail({
          recipientEmail: stakeholder.email,
          recipientName: stakeholder.name,
          invoiceNumber: invoice.invoice_number,
          invoiceAmount: invoice.total_amount,
          currency: invoice.currency,
          previousStatus,
          newStatus,
          updatedBy: updatedBy.name,
          updatedByEmail: updatedBy.email,
          comments,
          invoiceLink: `${process.env.NEXT_PUBLIC_APP_URL}/home/${accountSlug}/invoices/${invoice.id}`,
          accountName,
          productName: 'Trizel AI',
        });

        await mailer.sendEmail({
          to: stakeholder.email,
          from: process.env.EMAIL_SENDER,
          subject,
          html,
        });
      } catch (error) {
        console.error(`Failed to notify ${stakeholder.email}:`, error);
      }
    })
  );
}
```

## Sending Validation Summary Emails

After invoice validation completes:

```typescript
// In your validation completion handler
import { renderValidationSummaryEmail } from '@kit/email-templates';

async function sendValidationSummary({
  invoice,
  validationResult,
  recipients,
}) {
  const validationSummary = {
    totalDiscrepancies: validationResult.total_discrepancies,
    totalAmountDifference: validationResult.total_amount_difference,
    rateDiscrepancies: validationResult.rate_discrepancies,
    surchargeDiscrepancies: validationResult.surcharge_discrepancies,
    taxDiscrepancies: validationResult.tax_discrepancies,
    currency: invoice.currency,
  };

  const validationStatus = validationResult.total_discrepancies > 0 
    ? 'discrepancies_found' 
    : 'clean';

  // Send to each recipient
  for (const recipient of recipients) {
    const { html, subject } = await renderValidationSummaryEmail({
      recipientEmail: recipient.email,
      recipientName: recipient.name,
      invoiceNumber: invoice.invoice_number,
      invoiceAmount: invoice.total_amount,
      vendorName: invoice.vendor_name,
      validationSummary,
      validationStatus,
      invoiceLink: `${process.env.NEXT_PUBLIC_APP_URL}/invoices/${invoice.id}`,
      accountName: invoice.account_name,
      productName: 'Trizel AI',
    });

    await mailer.sendEmail({
      to: recipient.email,
      from: process.env.EMAIL_SENDER,
      subject,
      html,
    });
  }
}
```

## Best Practices

1. **Error Handling**: Always wrap email sending in try-catch blocks to prevent email failures from breaking core functionality
2. **Async Processing**: For bulk emails, consider using a queue system
3. **Rate Limiting**: Be aware of your email provider's rate limits
4. **Testing**: Use development mode logging to test emails without sending
5. **Personalization**: Always include recipient names when available
6. **Tracking**: Log email sends for audit trails

## Email Provider Configuration

Trizel AI supports multiple email providers. Configure in your environment:

```env
# For Resend
MAILER_PROVIDER=resend
RESEND_API_KEY=your-api-key
EMAIL_SENDER=noreply@trizel.ai

# For Nodemailer (development)
MAILER_PROVIDER=nodemailer
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_USER=your-email@gmail.com
SMTP_PASS=your-app-password
EMAIL_SENDER=noreply@trizel.ai
```